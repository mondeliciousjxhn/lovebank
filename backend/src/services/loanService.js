const AppError = require('../utils/AppError');
const { getToday } = require('../utils/dbTime');

const { toCents, fromCents, formatPeso, isValidAmount } = require('../utils/money');
const { withTransaction } = require('../utils/transaction');
const {
  idOrNull, dateOrNull, textOrEmpty, readPaging, withPagination, intOrNull,
} = require('../utils/queryReaders');
const loanMath = require('../utils/loanMath');
const loanModel = require('../models/loanModel');
const memberModel = require('../models/memberModel');
const cashModel = require('../models/cashModel');
const settingsModel = require('../models/settingsModel');
const { logAudit } = require('./auditService');

// Phase 19: the only methods for new payments. Old records may still say maya or other.
const PAYMENT_METHODS = ['cash', 'gcash', 'maribank', 'bank_transfer'];
const INTEREST_METHODS = ['none', 'flat'];
const LIST_STATUSES = [
  'pending', 'approved', 'released', 'partially_paid', 'overdue', 'fully_paid', 'cancelled', 'active',
];
const MAX_TERM_MONTHS = 60;

// ---------------------------------------------------------------------------------------
// Settings and quotes
// ---------------------------------------------------------------------------------------

async function getLoanDefaults(client) {
  const [rate, method, maxActive] = await Promise.all([
    settingsModel.getValue('default_interest_rate', client),
    settingsModel.getValue('default_interest_method', client),
    settingsModel.getValue('max_active_loans_per_member', client),
  ]);
  return {
    rate: loanMath.isValidRate(rate) ? rate : '0',
    method: INTEREST_METHODS.includes(method) ? method : 'flat',
    maxActive: parseInt(maxActive, 10) || 3,
  };
}

// Phase 12: when on, a loan must be approved (by an Admin or Moderator) before it is released.
async function approvalRequired(client) {
  return (await settingsModel.getValue('loan_approval_required', client)) === 'true';
}

// Every instalment must be at least ₱1.00.
function assertTermFits(principalCents, termMonths) {
  if (principalCents < termMonths * 100) {
    throw new AppError(
      `The amount is too small for ${termMonths} monthly instalments (each must be at least ₱1.00).`,
      400,
      'AMOUNT_TOO_SMALL'
    );
  }
}

// Plain JSON for the screens: amounts as 2-decimal strings.
function formatQuote(q) {
  return {
    principal: fromCents(q.principalCents),
    interest: fromCents(q.interestCents),
    total: fromCents(q.totalCents),
    rate: q.rate,
    method: q.method,
    termMonths: q.termMonths,
    dueDate: q.dueDate,
    monthlyAmount: fromCents(q.installments[0].amountCents),
    installments: q.installments.map((i) => ({
      installment_number: i.installmentNumber,
      due_date: i.dueDate,
      principal_due: fromCents(i.principalCents),
      interest_due: fromCents(i.interestCents),
      amount_due: fromCents(i.amountCents),
    })),
  };
}

// A preview of interest, total and instalments. Members always get the default rate.
async function quote(query, user) {
  if (!isValidAmount(query.principal)) {
    throw new AppError('Enter a valid amount, for example 5000 or 2500.50.', 400, 'INVALID_AMOUNT');
  }
  const termMonths = intOrNull(query.term_months, 1, MAX_TERM_MONTHS);
  if (!termMonths) {
    throw new AppError(`The term must be 1 to ${MAX_TERM_MONTHS} months.`, 400, 'INVALID_TERM');
  }
  const defaults = await getLoanDefaults();
  let { method, rate } = defaults;
  if (user.role !== 'member') {
    if (INTEREST_METHODS.includes(query.interest_method)) method = query.interest_method;
    if (query.interest_rate !== undefined && query.interest_rate !== '') {
      if (!loanMath.isValidRate(query.interest_rate)) {
        throw new AppError('The interest rate must be 0 to 100 with at most 3 decimals.', 400, 'INVALID_RATE');
      }
      rate = query.interest_rate;
    }
  }
  const principalCents = toCents(query.principal);
  assertTermFits(principalCents, termMonths);
  const startDate = dateOrNull(query.start_date) || (await getToday());
  return formatQuote(loanMath.buildQuote({ principalCents, rate, termMonths, method, startDate }));
}

// ---------------------------------------------------------------------------------------
// Status (the one place that recalculates a loan's status)
// ---------------------------------------------------------------------------------------

const installmentRowsToCents = (rows) =>
  rows.map((r) => ({
    id: r.id,
    installmentNumber: r.installment_number,
    dueDate: r.due_date,
    principalCents: toCents(r.principal_due),
    interestCents: toCents(r.interest_due),
    amountCents: toCents(r.amount_due),
  }));

async function loanPosition(client, loan, today) {
  const t = await loanModel.totals(loan.id, client);
  const paidCents = toCents(t.paid);
  const reductionCents = toCents(t.reductions);
  const chargeCents = toCents(t.charges);
  const creditCents = paidCents + reductionCents;
  const balanceCents = toCents(loan.total_payable) - creditCents + chargeCents;
  const installments = installmentRowsToCents(await loanModel.listInstallments(loan.id, client));
  const allocated = loanMath.allocate(installments, { creditCents, chargeCents, today });
  return { paidCents, reductionCents, chargeCents, creditCents, balanceCents, allocated };
}

// Call only with the loan row locked (inside a transaction).
async function recalcStatus(client, loan, today) {
  if (!['released', 'partially_paid', 'overdue', 'fully_paid'].includes(loan.status)) {
    return loan.status;
  }
  const position = await loanPosition(client, loan, today);
  const status = loanMath.deriveLoanStatus(position);
  if (status !== loan.status) await loanModel.setStatus(client, loan.id, status);
  return status;
}

// Refreshes the Overdue status of every open loan (dates move on even when nobody records
// anything). Runs at start-up, every hour, and (at most once a minute) when loan lists open.
let lastRefresh = 0;
async function ensureLoanStatuses({ force = false } = {}) {
  if (!force && Date.now() - lastRefresh < 60 * 1000) return { checked: 0, changed: 0 };
  lastRefresh = Date.now();
  const ids = await loanModel.listOpenReleasedIds();
  let changed = 0;
  for (const id of ids) {
    changed += await refreshOne(id);
  }
  return { checked: ids.length, changed };
}

async function refreshOne(id) {
  return withTransaction(async (client) => {
    const loan = await loanModel.lockById(client, id);
    if (!loan) return 0;
    const today = await getToday(client);
    const status = await recalcStatus(client, loan, today);
    return status !== loan.status ? 1 : 0;
  });
}

// ---------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------

function readLoanFilters(query, forcedMemberId = null) {
  return {
    memberId: forcedMemberId || idOrNull(query.member_id),
    status: LIST_STATUSES.includes(query.status) ? query.status : null,
    from: dateOrNull(query.from),
    to: dateOrNull(query.to),
    q: forcedMemberId ? '' : textOrEmpty(query.q),
  };
}

async function listLoans(query, forcedMemberId = null) {
  await ensureLoanStatuses();
  const filters = readLoanFilters(query, forcedMemberId);
  const paging = readPaging(query);
  const [{ rows, total }, summary] = await Promise.all([
    loanModel.list(filters, paging),
    loanModel.summary({ ...filters, status: null }), // the cards ignore the status filter
  ]);
  return { loans: rows, summary, pagination: withPagination(total, paging) };
}

function readPaymentFilters(query, forcedMemberId = null) {
  return {
    memberId: forcedMemberId || idOrNull(query.member_id),
    loanId: idOrNull(query.loan_id),
    from: dateOrNull(query.from),
    to: dateOrNull(query.to),
    includeVoid: query.include_void === 'true',
    q: forcedMemberId ? '' : textOrEmpty(query.q),
  };
}

async function listPayments(query, forcedMemberId = null) {
  const filters = readPaymentFilters(query, forcedMemberId);
  const paging = readPaging(query);
  const { rows, total, totalCollected } = await loanModel.listPayments(filters, paging);
  return { payments: rows, totalCollected, pagination: withPagination(total, paging) };
}

// Full loan details. For a member, only their own loan (otherwise "not found").
async function getDetail(id, { memberId = null, includeLedger = true } = {}) {
  let loan = await loanModel.findById(id);
  if (!loan || (memberId && String(loan.member_id) !== String(memberId))) {
    throw new AppError('Loan not found.', 404, 'NOT_FOUND');
  }
  if (loanModel.ACTIVE_STATUSES.includes(loan.status)) {
    if (await refreshOne(id)) loan = await loanModel.findById(id);
  }

  const today = await getToday();
  let installments;
  let projected = false;
  if (loan.release_date) {
    const position = await loanPosition(null, loan, today);
    installments = position.allocated;
  } else {
    // Not released yet: show the expected schedule counted from the loan date.
    projected = true;
    installments = loanMath.buildQuote({
      principalCents: toCents(loan.principal_amount),
      rate: loan.interest_rate,
      termMonths: loan.loan_term_months,
      method: loan.interest_method,
      startDate: loan.loan_date,
    }).installments.map((i) => ({ ...i, dueCents: i.amountCents, paidCents: 0, remainingCents: i.amountCents, status: 'pending' }));
  }

  const [payments, adjustments, ledger] = await Promise.all([
    loanModel.listPaymentsForLoan(id),
    loanModel.listAdjustmentsForLoan(id),
    includeLedger ? loanModel.ledgerForLoan(id) : Promise.resolve(undefined),
  ]);

  const next = installments.find((i) => i.remainingCents > 0);
  const result = {
    loan,
    schedule: {
      projected,
      nextDue: !projected && next && loanModel.ACTIVE_STATUSES.includes(loan.status)
        ? { installment_number: next.installmentNumber, due_date: next.dueDate, amount: fromCents(next.remainingCents) }
        : null,
      installments: installments.map((i) => ({
        installment_number: i.installmentNumber,
        due_date: i.dueDate,
        principal_due: fromCents(i.principalCents),
        interest_due: fromCents(i.interestCents),
        amount_due: fromCents(i.dueCents),
        paid: fromCents(i.paidCents),
        remaining: fromCents(i.remainingCents),
        status: loan.status === 'cancelled' ? 'cancelled' : i.status,
      })),
    },
    payments,
    adjustments,
  };
  if (includeLedger) result.ledger = ledger;
  if (!memberId) result.approvalRequired = await approvalRequired();
  return result;
}

async function getOwnMemberId(userId) {
  const member = await memberModel.findByUserId(userId);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  return member.id;
}

// ---------------------------------------------------------------------------------------
// Writing (all inside transactions, with the loan row locked)
// ---------------------------------------------------------------------------------------

// Reads and checks the loan terms from a form. Returns cents and normalised values.
async function readTerms(data, client) {
  const defaults = await getLoanDefaults(client);
  const method = data.interest_method || defaults.method;
  if (!INTEREST_METHODS.includes(method)) {
    throw new AppError('Interest method must be "none" or "flat".', 400, 'INVALID_METHOD');
  }
  let rate = data.interest_rate === undefined || data.interest_rate === null || data.interest_rate === ''
    ? defaults.rate
    : String(data.interest_rate);
  if (!loanMath.isValidRate(rate)) {
    throw new AppError('The interest rate must be 0 to 100 with at most 3 decimals.', 400, 'INVALID_RATE');
  }
  if (method === 'none') rate = '0';
  const termMonths = Number(data.term_months);
  const principalCents = toCents(data.principal);
  assertTermFits(principalCents, termMonths);
  return { method, rate, termMonths, principalCents, maxActive: defaults.maxActive };
}

// Creates a Pending loan. Used by "Register loan" and by approving a member's application.
async function createLoanTx(client, data, actor, ip, { applicationId = null } = {}) {
  const today = await getToday(client);
  const member = await memberModel.findById(data.member_id, client, { lock: true });
  if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
  if (member.status !== 'active') {
    throw new AppError('Loans can only be given to active members.', 400, 'MEMBER_INACTIVE');
  }
  const loanDate = data.loan_date || today;
  if (loanDate > today) {
    throw new AppError('The loan date cannot be in the future.', 400, 'FUTURE_DATE');
  }

  const terms = await readTerms(data, client);
  const unpaid = await loanModel.countUnpaidForMember(client, member.id);
  if (unpaid >= terms.maxActive) {
    throw new AppError(
      `This member already has ${unpaid} unpaid loan(s). The limit is ${terms.maxActive}.`,
      409,
      'LOAN_LIMIT'
    );
  }

  const q = loanMath.buildQuote({
    principalCents: terms.principalCents,
    rate: terms.rate,
    termMonths: terms.termMonths,
    method: terms.method,
    startDate: loanDate,
  });
  const reference = await loanModel.nextReference(client);
  const remarks = data.remarks ? String(data.remarks).trim() : null;
  const loanId = await loanModel.insertLoan(client, {
    memberId: member.id,
    reference,
    principal: fromCents(q.principalCents),
    rate: q.rate,
    method: q.method,
    interest: fromCents(q.interestCents),
    total: fromCents(q.totalCents),
    termMonths: q.termMonths,
    loanDate,
    dueDate: q.dueDate,
    remarks,
    registeredBy: actor.id,
    applicationId,
  });

  await logAudit(
    {
      userId: actor.id,
      action: 'register_loan',
      module: 'loans',
      recordId: loanId,
      newValues: {
        loan_reference: reference,
        member_number: member.member_number,
        principal_amount: fromCents(q.principalCents),
        interest_method: q.method,
        interest_rate: q.rate,
        loan_term_months: q.termMonths,
        interest_amount: fromCents(q.interestCents),
        total_payable: fromCents(q.totalCents),
        loan_date: loanDate,
        application_id: applicationId,
        status: 'pending',
      },
      ip,
    },
    client
  );
  return loanId;
}

// Releases a Pending loan: cash goes out, the instalment schedule is created.
async function releaseTx(client, loanId, releaseDateInput, actor, ip) {
  const loan = await loanModel.lockById(client, loanId);
  if (!loan) throw new AppError('Loan not found.', 404, 'NOT_FOUND');
  if (!['pending', 'approved'].includes(loan.status)) {
    throw new AppError('Only a pending loan can be released.', 409, 'NOT_PENDING');
  }
  if (loan.status === 'pending' && await approvalRequired(client)) {
    throw new AppError('This loan must be approved before it can be released.', 409, 'APPROVAL_REQUIRED');
  }
  const today = await getToday(client);
  const releaseDate = releaseDateInput || today;
  if (releaseDate > today) {
    throw new AppError('The release date cannot be in the future.', 400, 'FUTURE_DATE');
  }
  if (releaseDate < loan.loan_date) {
    throw new AppError('The release date cannot be before the loan date.', 400, 'BEFORE_LOAN_DATE');
  }
  const member = await memberModel.findById(loan.member_id, client);
  if (!member || member.status !== 'active') {
    throw new AppError('Loans can only be released to active members.', 400, 'MEMBER_INACTIVE');
  }

  // Check the cash balance, one release at a time.
  await cashModel.lockForCashOut(client);
  const principalCents = toCents(loan.principal_amount);
  const cashCents = toCents(await cashModel.balance(client));
  if (principalCents > cashCents) {
    throw new AppError(
      `Not enough cash. The cash balance is ${formatPeso(fromCents(cashCents))} but the loan is ${formatPeso(loan.principal_amount)}.`,
      409,
      'INSUFFICIENT_CASH'
    );
  }

  const q = loanMath.buildQuote({
    principalCents,
    rate: loan.interest_rate,
    termMonths: loan.loan_term_months,
    method: loan.interest_method,
    startDate: releaseDate,
  });
  if (q.totalCents !== toCents(loan.total_payable)) {
    throw new AppError('The loan amounts do not add up. Please contact the Admin.', 500, 'LOAN_MISMATCH');
  }

  await loanModel.insertInstallments(
    client,
    loanId,
    q.installments.map((i) => ({
      installmentNumber: i.installmentNumber,
      dueDate: i.dueDate,
      principal: fromCents(i.principalCents),
      interest: fromCents(i.interestCents),
      amount: fromCents(i.amountCents),
    }))
  );
  await loanModel.markReleased(client, loanId, { releaseDate, releasedBy: actor.id, dueDate: q.dueDate });
  await cashModel.insert(client, {
    type: 'loan_release_out',
    direction: 'out',
    amount: loan.principal_amount,
    date: releaseDate,
    sourceTable: 'loans',
    sourceId: loanId,
    memberId: loan.member_id,
    description: `Loan release ${loan.loan_reference}`,
    recordedBy: actor.id,
  });
  // A back-dated release may already have instalments past due.
  const status = await recalcStatus(client, { ...loan, status: 'released' }, today);

  await logAudit(
    {
      userId: actor.id,
      action: 'release_loan',
      module: 'loans',
      recordId: loanId,
      oldValues: { status: loan.status },
      newValues: {
        status,
        release_date: releaseDate,
        due_date: q.dueDate,
        principal_amount: loan.principal_amount,
        installments: q.installments.length,
        cash_balance_before: fromCents(cashCents),
      },
      ip,
    },
    client
  );
}

async function registerLoan(data, actor, ip) {
  const loanId = await withTransaction(async (client) => {
    const id = await createLoanTx(client, data, actor, ip);
    if (data.release_now === true) {
      await releaseTx(client, id, data.release_date || data.loan_date, actor, ip);
    }
    return id;
  });
  return getDetail(loanId);
}

// Approves a pending loan inside an open transaction. The person who registered the loan may
// approve it too (decided in Phase 12); the audit log notes when that happens.
async function approveTx(client, loanId, note, actor, ip, { fromApplication = null } = {}) {
  const loan = await loanModel.lockById(client, loanId);
  if (!loan) throw new AppError('Loan not found.', 404, 'NOT_FOUND');
  if (loan.status !== 'pending') {
    throw new AppError(
      loan.status === 'approved' ? 'This loan is already approved.' : 'Only a pending loan can be approved.',
      409, 'NOT_PENDING'
    );
  }
  await loanModel.markApproved(client, loanId, { approvedBy: actor.id });
  await logAudit(
    {
      userId: actor.id,
      action: 'approve_loan',
      module: 'loans',
      recordId: loanId,
      oldValues: { status: 'pending' },
      newValues: {
        status: 'approved',
        loan_reference: loan.loan_reference,
        principal_amount: loan.principal_amount,
        self_approved: String(loan.registered_by) === String(actor.id),
        from_application: fromApplication,
      },
      reason: note || null,
      ip,
    },
    client
  );
}

async function approveLoan(loanId, note, actor, ip) {
  await withTransaction((client) => approveTx(client, loanId, note ? String(note).trim() : null, actor, ip));
  return getDetail(loanId);
}

// Rejecting cancels a loan that was not released yet, with the reason.
async function rejectLoan(loanId, reason, actor, ip) {
  await withTransaction(async (client) => {
    const loan = await loanModel.lockById(client, loanId);
    if (!loan) throw new AppError('Loan not found.', 404, 'NOT_FOUND');
    if (!['pending', 'approved'].includes(loan.status)) {
      throw new AppError('Only a loan that is not released yet can be rejected.', 409, 'NOT_PENDING');
    }
    const text = String(reason).trim();
    await loanModel.markCancelled(client, loanId, { cancelledBy: actor.id, reason: text });
    await logAudit(
      {
        userId: actor.id,
        action: 'reject_loan',
        module: 'loans',
        recordId: loanId,
        oldValues: { status: loan.status },
        newValues: { status: 'cancelled', loan_reference: loan.loan_reference },
        reason: text,
        ip,
      },
      client
    );
  });
  return getDetail(loanId);
}

async function releaseLoan(loanId, releaseDate, actor, ip) {
  await withTransaction((client) => releaseTx(client, loanId, releaseDate, actor, ip));
  return getDetail(loanId);
}

async function lockOpenLoan(client, loanId) {
  const loan = await loanModel.lockById(client, loanId);
  if (!loan) throw new AppError('Loan not found.', 404, 'NOT_FOUND');
  if (loan.status === 'cancelled') throw new AppError('This loan was cancelled.', 409, 'CANCELLED');
  if (!loan.release_date) throw new AppError('This loan has not been released yet.', 409, 'NOT_RELEASED');
  return loan;
}

async function recordPayment(loanId, data, actor, ip) {
  await withTransaction(async (client) => {
    const loan = await lockOpenLoan(client, loanId);
    const today = await getToday(client);
    if (data.payment_date > today) {
      throw new AppError('The payment date cannot be in the future.', 400, 'FUTURE_DATE');
    }
    if (data.payment_date < loan.release_date) {
      throw new AppError('The payment date cannot be before the release date.', 400, 'BEFORE_RELEASE');
    }
    const position = await loanPosition(client, loan, today);
    if (position.balanceCents <= 0) {
      throw new AppError('This loan is already fully paid.', 409, 'ALREADY_PAID');
    }
    const amountCents = toCents(data.amount);
    if (amountCents > position.balanceCents) {
      throw new AppError(
        `The amount is more than the remaining balance of ${formatPeso(fromCents(position.balanceCents))}.`,
        400,
        'OVERPAYMENT'
      );
    }
    const amount = fromCents(amountCents);
    const reference = data.reference_number ? String(data.reference_number).trim() : null;
    const remarks = data.remarks ? String(data.remarks).trim() : null;

    if (data.confirm_duplicate !== true) {
      const duplicate = await loanModel.findRecentDuplicate(client, {
        loanId, amount, paymentDate: data.payment_date, method: data.payment_method, reference,
      });
      if (duplicate) {
        throw new AppError(
          'The same payment (amount, date, method and reference) was recorded a few minutes ago. If this really is another payment, confirm to record it anyway.',
          409,
          'DUPLICATE_PAYMENT'
        );
      }
    }

    let paymentId;
    try {
      paymentId = await loanModel.insertPayment(client, {
        loanId, amount, paymentDate: data.payment_date, method: data.payment_method,
        reference, remarks, recordedBy: actor.id,
      });
    } catch (err) {
      if (err.code === '23505') {
        throw new AppError('That reference number has already been used.', 409, 'DUPLICATE_REFERENCE');
      }
      throw err;
    }
    await cashModel.insert(client, {
      type: 'loan_repayment_in',
      direction: 'in',
      amount,
      date: data.payment_date,
      sourceTable: 'loan_payments',
      sourceId: paymentId,
      memberId: loan.member_id,
      description: `Loan repayment ${loan.loan_reference}`,
      recordedBy: actor.id,
    });
    const status = await recalcStatus(client, loan, today);
    await logAudit(
      {
        userId: actor.id,
        action: 'record_loan_payment',
        module: 'loans',
        recordId: loanId,
        oldValues: { status: loan.status, balance: fromCents(position.balanceCents) },
        newValues: {
          payment_id: paymentId,
          amount,
          payment_date: data.payment_date,
          payment_method: data.payment_method,
          reference_number: reference,
          status,
          balance: fromCents(position.balanceCents - amountCents),
        },
        ip,
      },
      client
    );
  });
  return getDetail(loanId);
}

async function voidPayment(paymentId, reason, actor, ip) {
  const loanId = await withTransaction(async (client) => {
    const id = await loanModel.findPaymentLoanId(client, paymentId);
    if (!id) throw new AppError('Payment not found.', 404, 'NOT_FOUND');
    // Lock the loan first (same order as recording a payment), then the payment.
    const loan = await loanModel.lockById(client, id);
    const payment = await loanModel.lockPayment(client, paymentId);
    if (payment.is_void) throw new AppError('This payment has already been voided.', 409, 'ALREADY_VOID');
    // A loan balance settled from a year-end payout stays settled (it is part of a closed cycle).
    if (payment.payment_method === 'payout_deduction') {
      throw new AppError('This payment was deducted from a year-end payout and cannot be voided.', 409, 'PAYOUT_DEDUCTION');
    }

    const today = await getToday(client);
    await loanModel.voidPayment(client, paymentId, { voidedBy: actor.id, reason });
    const original = await cashModel.findOriginal(client, 'loan_payments', paymentId);
    if (original) {
      await cashModel.insert(client, {
        type: original.transaction_type,
        direction: original.direction === 'in' ? 'out' : 'in',
        amount: original.amount,
        date: today,
        sourceTable: 'loan_payments',
        sourceId: paymentId,
        memberId: original.member_id,
        reversesId: original.id,
        description: `Void: ${reason}`,
        recordedBy: actor.id,
      });
    }
    const status = await recalcStatus(client, loan, today);
    await logAudit(
      {
        userId: actor.id,
        action: 'void_loan_payment',
        module: 'loans',
        recordId: id,
        oldValues: {
          payment_id: paymentId, amount: payment.amount, payment_date: payment.payment_date, status: loan.status,
        },
        newValues: { payment_id: paymentId, is_void: true, status },
        reason,
        ip,
      },
      client
    );
    return id;
  });
  return getDetail(loanId);
}

// Positive amount = reduces the balance (waiver/discount). Negative = adds to the balance.
async function addAdjustment(loanId, data, actor, ip) {
  await withTransaction(async (client) => {
    const loan = await lockOpenLoan(client, loanId);
    const today = await getToday(client);
    const position = await loanPosition(client, loan, today);
    const amountCents = toCents(data.amount);
    if (position.balanceCents - amountCents < 0) {
      throw new AppError(
        `This adjustment would make the balance negative. The balance is ${formatPeso(fromCents(position.balanceCents))}.`,
        400,
        'BALANCE_BELOW_ZERO'
      );
    }
    const amount = fromCents(amountCents);
    const reason = String(data.reason).trim();
    const adjustmentId = await loanModel.insertAdjustment(client, {
      loanId, amount, reason, adjustedBy: actor.id,
    });
    const status = await recalcStatus(client, loan, today);
    await logAudit(
      {
        userId: actor.id,
        action: 'add_loan_adjustment',
        module: 'loans',
        recordId: loanId,
        oldValues: { status: loan.status, balance: fromCents(position.balanceCents) },
        newValues: {
          adjustment_id: adjustmentId,
          amount,
          status,
          balance: fromCents(position.balanceCents - amountCents),
        },
        reason,
        ip,
      },
      client
    );
  });
  return getDetail(loanId);
}

async function voidAdjustment(adjustmentId, reason, actor, ip) {
  const loanId = await withTransaction(async (client) => {
    const id = await loanModel.findAdjustmentLoanId(client, adjustmentId);
    if (!id) throw new AppError('Adjustment not found.', 404, 'NOT_FOUND');
    const loan = await loanModel.lockById(client, id);
    const adjustment = await loanModel.lockAdjustment(client, adjustmentId);
    if (adjustment.is_void) throw new AppError('This adjustment has already been voided.', 409, 'ALREADY_VOID');
    const today = await getToday(client);
    const position = await loanPosition(client, loan, today);
    const newBalance = position.balanceCents + toCents(adjustment.amount);
    if (newBalance < 0) {
      throw new AppError(
        'Voiding this adjustment would make the balance negative, because payments already cover it.',
        400,
        'BALANCE_BELOW_ZERO'
      );
    }
    await loanModel.voidAdjustment(client, adjustmentId, { voidedBy: actor.id, reason });
    const status = await recalcStatus(client, loan, today);
    await logAudit(
      {
        userId: actor.id,
        action: 'void_loan_adjustment',
        module: 'loans',
        recordId: id,
        oldValues: { adjustment_id: adjustmentId, amount: adjustment.amount, status: loan.status },
        newValues: { adjustment_id: adjustmentId, is_void: true, status, balance: fromCents(newBalance) },
        reason,
        ip,
      },
      client
    );
    return id;
  });
  return getDetail(loanId);
}

// Only a pending loan, or a released loan with no valid payments or adjustments.
async function cancelLoan(loanId, reason, actor, ip) {
  await withTransaction(async (client) => {
    const loan = await loanModel.lockById(client, loanId);
    if (!loan) throw new AppError('Loan not found.', 404, 'NOT_FOUND');
    if (loan.status === 'cancelled') throw new AppError('This loan is already cancelled.', 409, 'CANCELLED');

    let reversalId = null;
    if (loan.release_date) {
      const t = await loanModel.totals(loanId, client);
      if (toCents(t.paid) > 0 || toCents(t.reductions) > 0 || toCents(t.charges) > 0) {
        throw new AppError(
          'This loan has payments or adjustments. Void them first if they were recorded by mistake.',
          409,
          'HAS_PAYMENTS'
        );
      }
      const today = await getToday(client);
      const original = await cashModel.findOriginal(client, 'loans', loanId);
      if (original) {
        reversalId = await cashModel.insert(client, {
          type: original.transaction_type,
          direction: 'in',
          amount: original.amount,
          date: today,
          sourceTable: 'loans',
          sourceId: loanId,
          memberId: original.member_id,
          reversesId: original.id,
          description: `Cancelled: ${reason}`,
          recordedBy: actor.id,
        });
      }
    }
    await loanModel.markCancelled(client, loanId, { cancelledBy: actor.id, reason });
    await logAudit(
      {
        userId: actor.id,
        action: 'cancel_loan',
        module: 'loans',
        recordId: loanId,
        oldValues: { status: loan.status },
        newValues: { status: 'cancelled', ledger_reversal_id: reversalId },
        reason,
        ip,
      },
      client
    );
  });
  return getDetail(loanId);
}

module.exports = {
  PAYMENT_METHODS,
  loanPosition,
  recalcStatus,
  INTEREST_METHODS,
  MAX_TERM_MONTHS,
  getLoanDefaults,
  quote,
  ensureLoanStatuses,
  listLoans,
  listPayments,
  getDetail,
  getOwnMemberId,
  createLoanTx,
  releaseTx,
  approvalRequired,
  approveTx,
  approveLoan,
  rejectLoan,
  registerLoan,
  releaseLoan,
  recordPayment,
  voidPayment,
  addAdjustment,
  voidAdjustment,
  cancelLoan,
  assertTermFits,
};
