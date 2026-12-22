const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const { getToday } = require('../utils/dbTime');
const { isValidIsoDate } = require('../utils/dates');
const { toCents, fromCents, formatPeso } = require('../utils/money');
const { deriveStatus } = require('../utils/contributionStatus');
const contributionModel = require('../models/contributionModel');
const memberModel = require('../models/memberModel');
const cashModel = require('../models/cashModel');
const { logAudit } = require('./auditService');
const { ensureGenerated } = require('./contributionGenerationService');
const { assertCycleOpen } = require('./cycleGuard');

// Phase 19: the only methods for new payments. Old records may still say maya or other.
const PAYMENT_METHODS = ['cash', 'gcash', 'maribank', 'bank_transfer'];
const STATUSES = ['paid', 'partial', 'pending', 'no_contribution'];

async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ---- helpers for reading query-string filters safely ----
const intOrNull = (value, min, max) => {
  const n = parseInt(value, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

function readPaging(query, defaultLimit = 10) {
  return {
    page: Math.max(parseInt(query.page, 10) || 1, 1),
    limit: Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), 100),
    sort: query.sort,
    order: query.order,
  };
}

function readContributionFilters(query, forcedMemberId = null) {
  return {
    memberId: forcedMemberId || intOrNull(query.member_id, 1, Number.MAX_SAFE_INTEGER),
    periodId: intOrNull(query.period_id, 1, Number.MAX_SAFE_INTEGER),
    year: intOrNull(query.year, 2000, 2100),
    month: intOrNull(query.month, 1, 12),
    cutoff: intOrNull(query.cutoff, 1, 2),
    status: STATUSES.includes(query.status) ? query.status : null,
    q: forcedMemberId ? '' : (query.q || '').toString().trim().slice(0, 100),
  };
}

function readPaymentFilters(query, forcedMemberId = null) {
  return {
    memberId: forcedMemberId || intOrNull(query.member_id, 1, Number.MAX_SAFE_INTEGER),
    year: intOrNull(query.year, 2000, 2100),
    month: intOrNull(query.month, 1, 12),
    cutoff: intOrNull(query.cutoff, 1, 2),
    from: isValidIsoDate(query.from) ? query.from : null,
    to: isValidIsoDate(query.to) ? query.to : null,
    includeVoid: query.include_void === 'true',
    q: forcedMemberId ? '' : (query.q || '').toString().trim().slice(0, 100),
  };
}

const withPagination = (total, { page, limit }) => ({
  page,
  limit,
  total,
  totalPages: Math.max(Math.ceil(total / limit), 1),
});

// ---- reading ----

async function getPeriods() {
  await ensureGenerated();
  return contributionModel.listPeriods();
}

async function listContributions(query, forcedMemberId = null) {
  await ensureGenerated();
  const filters = readContributionFilters(query, forcedMemberId);
  const paging = readPaging(query);
  const [{ rows, total }, totals] = await Promise.all([
    contributionModel.list(filters, paging),
    contributionModel.summary({ ...filters, status: null }), // cards ignore the status filter
  ]);
  return { contributions: rows, summary: totals, pagination: withPagination(total, paging) };
}

async function listPayments(query, forcedMemberId = null) {
  const filters = readPaymentFilters(query, forcedMemberId);
  const paging = readPaging(query);
  const { rows, total, totalCollected } = await contributionModel.listPayments(filters, paging);
  return { payments: rows, totalCollected, pagination: withPagination(total, paging) };
}

async function getDetail(id) {
  const contribution = await contributionModel.findById(id);
  if (!contribution) throw new AppError('Contribution record not found.', 404, 'NOT_FOUND');
  const payments = await contributionModel.listPaymentsForContribution(id);
  return { contribution, payments };
}

async function getOwnMemberId(userId) {
  const member = await memberModel.findByUserId(userId);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  return member.id;
}

// ---- writing ----

// Recalculates the paid total and status from the valid payments. Used after every change.
async function recompute(client, contributionId, actorId, today, { remarks } = {}) {
  const c = await contributionModel.lockById(client, contributionId);
  const paid = await contributionModel.paidTotal(client, contributionId);
  const paidCents = toCents(paid);
  const lastDate = await contributionModel.lastPaymentDate(client, contributionId);
  // Once something has been paid, the "marked as no contribution" flag no longer applies.
  const overridden = paidCents > 0 ? false : c.status_overridden;
  const status = deriveStatus({
    expectedCents: toCents(c.expected_amount),
    paidCents,
    cutoffDate: c.due_date,
    today,
    markedNoContribution: overridden,
  });
  await contributionModel.updateTotals(client, contributionId, {
    actualAmount: paid,
    status,
    lastPaymentDate: lastDate,
    overridden,
    updatedBy: actorId,
    remarks,
  });
  return { status, paid };
}

async function recordPayment(contributionId, data, actor, ip) {
  const id = await withTransaction(async (client) => {
    const c = await contributionModel.lockById(client, contributionId);
    if (!c) throw new AppError('Contribution record not found.', 404, 'NOT_FOUND');
    await assertCycleOpen(client, c.year);

    const today = await getToday(client);
    if (data.payment_date > today) {
      throw new AppError('The payment date cannot be in the future.', 400, 'FUTURE_DATE');
    }

    const expectedCents = toCents(c.expected_amount);
    const paidCents = toCents(await contributionModel.paidTotal(client, contributionId));
    const remainingCents = expectedCents - paidCents;
    if (remainingCents <= 0) {
      throw new AppError('This cutoff is already fully paid.', 409, 'ALREADY_PAID');
    }
    const amountCents = toCents(data.amount);
    if (amountCents > remainingCents) {
      throw new AppError(
        `The amount is more than the remaining balance of ${formatPeso(fromCents(remainingCents))}.`,
        400,
        'OVERPAYMENT'
      );
    }

    const amount = fromCents(amountCents);
    const reference = data.reference_number ? String(data.reference_number).trim() : null;
    const remarks = data.remarks ? String(data.remarks).trim() : null;

    const duplicate = await contributionModel.findRecentDuplicate(client, {
      contributionId,
      amount,
      paymentDate: data.payment_date,
      method: data.payment_method,
      reference,
    });
    if (duplicate) {
      throw new AppError(
        'An identical payment was just recorded. If this is a different payment, change the amount, date or reference number.',
        409,
        'DUPLICATE_PAYMENT'
      );
    }

    let paymentId;
    try {
      paymentId = await contributionModel.insertPayment(client, {
        contributionId,
        amount,
        paymentDate: data.payment_date,
        method: data.payment_method,
        reference,
        remarks,
        recordedBy: actor.id,
      });
    } catch (err) {
      if (err.code === '23505') {
        throw new AppError('That reference number has already been used.', 409, 'DUPLICATE_REFERENCE');
      }
      throw err;
    }

    await cashModel.insert(client, {
      type: 'contribution_in',
      direction: 'in',
      amount,
      date: data.payment_date,
      sourceTable: 'contribution_payments',
      sourceId: paymentId,
      memberId: c.member_id,
      description: `Contribution ${c.member_number} cutoff ${c.cutoff_date}`,
      recordedBy: actor.id,
    });

    const result = await recompute(client, contributionId, actor.id, today, { remarks });

    await logAudit(
      {
        userId: actor.id,
        action: 'record_contribution_payment',
        module: 'contributions',
        recordId: contributionId,
        oldValues: { status: c.status },
        newValues: {
          payment_id: paymentId,
          amount,
          payment_date: data.payment_date,
          payment_method: data.payment_method,
          reference_number: reference,
          status: result.status,
          cutoff_date: c.cutoff_date,
        },
        ip,
      },
      client
    );
    return contributionId;
  });
  return getDetail(id);
}

async function voidPayment(paymentId, reason, actor, ip) {
  const contributionId = await withTransaction(async (client) => {
    const found = await contributionModel.findPaymentWithContribution(client, paymentId);
    if (!found) throw new AppError('Payment not found.', 404, 'NOT_FOUND');

    // Lock the contribution first (same order as recording a payment), then the payment.
    const c = await contributionModel.lockById(client, found.contribution_id);
    await assertCycleOpen(client, c.year);
    const payment = await contributionModel.lockPayment(client, paymentId);
    if (payment.is_void) {
      throw new AppError('This payment has already been voided.', 409, 'ALREADY_VOID');
    }

    const today = await getToday(client);
    await contributionModel.voidPayment(client, paymentId, { voidedBy: actor.id, reason });

    // Reverse the cash ledger entry (the original row stays; a reversing row is added).
    const original = await cashModel.findOriginal(client, 'contribution_payments', paymentId);
    if (original) {
      await cashModel.insert(client, {
        type: original.transaction_type,
        direction: original.direction === 'in' ? 'out' : 'in',
        amount: original.amount,
        date: today,
        sourceTable: 'contribution_payments',
        sourceId: paymentId,
        memberId: original.member_id,
        reversesId: original.id,
        description: `Void: ${reason}`,
        recordedBy: actor.id,
      });
    }

    const result = await recompute(client, found.contribution_id, actor.id, today);

    await logAudit(
      {
        userId: actor.id,
        action: 'void_contribution_payment',
        module: 'contributions',
        recordId: found.contribution_id,
        oldValues: {
          payment_id: paymentId,
          amount: payment.amount,
          payment_date: payment.payment_date,
          status: c.status,
        },
        newValues: { payment_id: paymentId, is_void: true, status: result.status },
        reason,
        ip,
      },
      client
    );
    return found.contribution_id;
  });
  return getDetail(contributionId);
}

async function markNoContribution(contributionId, remarks, actor, ip) {
  await withTransaction(async (client) => {
    const c = await contributionModel.lockById(client, contributionId);
    if (!c) throw new AppError('Contribution record not found.', 404, 'NOT_FOUND');
    await assertCycleOpen(client, c.year);
    const paidCents = toCents(await contributionModel.paidTotal(client, contributionId));
    if (paidCents > 0) {
      throw new AppError(
        'This cutoff already has payments. Void them first if they were recorded by mistake.',
        400,
        'HAS_PAYMENTS'
      );
    }
    if (c.status_overridden) {
      throw new AppError('This cutoff is already marked as No Contribution.', 409, 'ALREADY_MARKED');
    }
    const note = remarks ? String(remarks).trim() : null;
    await contributionModel.setMark(client, contributionId, {
      overridden: true,
      status: 'no_contribution',
      remarks: note || c.remarks,
      updatedBy: actor.id,
    });
    await logAudit(
      {
        userId: actor.id,
        action: 'mark_no_contribution',
        module: 'contributions',
        recordId: contributionId,
        oldValues: { status: c.status },
        newValues: { status: 'no_contribution' },
        reason: note,
        ip,
      },
      client
    );
  });
  return getDetail(contributionId);
}

async function clearNoContributionMark(contributionId, actor, ip) {
  await withTransaction(async (client) => {
    const c = await contributionModel.lockById(client, contributionId);
    if (!c) throw new AppError('Contribution record not found.', 404, 'NOT_FOUND');
    await assertCycleOpen(client, c.year);
    if (!c.status_overridden) {
      throw new AppError('This cutoff is not marked as No Contribution.', 400, 'NOT_MARKED');
    }
    const today = await getToday(client);
    const status = deriveStatus({
      expectedCents: toCents(c.expected_amount),
      paidCents: 0,
      cutoffDate: c.due_date,
      today,
      markedNoContribution: false,
    });
    await contributionModel.setMark(client, contributionId, {
      overridden: false,
      status,
      remarks: c.remarks,
      updatedBy: actor.id,
    });
    await logAudit(
      {
        userId: actor.id,
        action: 'clear_no_contribution_mark',
        module: 'contributions',
        recordId: contributionId,
        oldValues: { status: c.status },
        newValues: { status },
        ip,
      },
      client
    );
  });
  return getDetail(contributionId);
}

async function generateNow(actor, ip) {
  const result = await ensureGenerated();
  await logAudit({
    userId: actor.id,
    action: 'generate_cutoffs',
    module: 'contributions',
    newValues: result,
    ip,
  });
  return result;
}

module.exports = {
  PAYMENT_METHODS,
  getPeriods,
  listContributions,
  listPayments,
  getDetail,
  getOwnMemberId,
  recordPayment,
  voidPayment,
  markNoContribution,
  clearNoContributionMark,
  generateNow,
  recompute,
};
