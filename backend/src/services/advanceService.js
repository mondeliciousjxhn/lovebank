// Phase 14: advance contributions.
//
// A member may pay ahead for the current cycle. The amount is split over the member's next
// cutoffs that are not yet due (earliest first): each cutoff gets an ordinary contribution
// payment with its own receipt and cash-ledger row, so it is "Paid" straight away. A cutoff
// can never be paid more than its expected amount, so the cycle total can never exceed
// Heads x head value x the cycle's cutoffs (2 cutoffs x 12 months = 24 for a full year).
// Cutoffs that are already past due are not paid from an advance: record those as usual.
// Phase 18: with pay_for = 'december' the amount pays only December's two cutoffs, so each
// member chooses the month in which they pay December early.
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { getToday } = require('../utils/dbTime');
const { toCents, fromCents, formatPeso } = require('../utils/money');
const { cutoffDate, openDate, dueDate, cycleYearOf } = require('../utils/dates');
const memberModel = require('../models/memberModel');
const settingsModel = require('../models/settingsModel');
const contributionModel = require('../models/contributionModel');
const cashModel = require('../models/cashModel');
const { assertCycleOpen } = require('./cycleGuard');
const { recompute } = require('./contributionService');
const { ensureGenerated } = require('./contributionGenerationService');
const { logAudit } = require('./auditService');

const GENERATION_LOCK = 412001;

// The cycle that payments made today belong to (never before the first cycle).
async function cycleYearFor(client, today) {
  const first = Number(await settingsModel.getValue('cycle_start_year', client)) || 2027;
  return Math.max(cycleYearOf(today), first);
}

// What can still be paid in advance for these cutoffs.
const roomIn = (cutoffs) => cutoffs.filter((c) => c.open_for_advance).reduce((s, c) => s + c.expected - c.paid, 0);

// Every cutoff of the cycle that the member takes part in (from their start date), with the
// member's record when it already exists.
async function memberCycle(client, member, year, today) {
  const headValueCents = toCents(await settingsModel.getValue('head_value', client));
  const perCutoffCents = member.number_of_heads * headValueCents;
  const { rows } = await client.query(
    `SELECT c.id, c.expected_amount, c.actual_amount, p.month, p.cutoff_number
       FROM contributions c JOIN contribution_periods p ON p.id = c.contribution_period_id
      WHERE c.member_id = $1 AND p.year = $2`,
    [member.id, year]
  );
  const existing = new Map(rows.map((r) => [`${r.month}-${r.cutoff_number}`, r]));
  const start = String(member.contribution_start_date).slice(0, 10);
  const cutoffs = [];
  for (let month = 1; month <= 12; month += 1) {
    for (const n of [1, 2]) {
      const date = cutoffDate(year, month, n);
      const rec = existing.get(`${month}-${n}`);
      if (!rec && date < start) continue;
      const expected = rec ? toCents(rec.expected_amount) : perCutoffCents;
      const paid = rec ? toCents(rec.actual_amount) : 0;
      cutoffs.push({
        month, cutoff_number: n, cutoff_date: date, due_date: dueDate(year, month, n),
        contribution_id: rec ? rec.id : null, expected, paid,
        // Only cutoffs that are not yet due can be paid from an advance.
        open_for_advance: dueDate(year, month, n) >= today && paid < expected,
      });
    }
  }
  const total = cutoffs.reduce((s, c) => s + c.expected, 0);
  const paid = cutoffs.reduce((s, c) => s + c.paid, 0);
  const room = roomIn(cutoffs);
  // The last cutoff that is fully paid without a gap from the first one (for "paid up to").
  let paidUpTo = null;
  for (const c of cutoffs) {
    if (c.paid < c.expected) break;
    paidUpTo = c.cutoff_date;
  }
  return { perCutoffCents, cutoffs, total, paid, room, paidUpTo };
}

function summaryFields(year, member, cyc, closed) {
  const december = cyc.cutoffs.filter((c) => c.month === 12);
  return {
    cycle_year: year,
    heads: member.number_of_heads,
    per_cutoff: fromCents(cyc.perCutoffCents),
    cutoffs: cyc.cutoffs.length,
    cycle_total: fromCents(cyc.total),
    paid: fromCents(cyc.paid),
    remaining: fromCents(cyc.total - cyc.paid),
    max_advance: closed ? '0.00' : fromCents(cyc.room),
    paid_up_to: cyc.paidUpTo,
    december: {
      total: fromCents(december.reduce((s, c) => s + c.expected, 0)),
      paid: fromCents(december.reduce((s, c) => s + c.paid, 0)),
      max_advance: closed ? '0.00' : fromCents(roomIn(december)),
    },
    cycle_closed: closed,
  };
}

async function loadSummary(client, member) {
  const today = await getToday(client);
  const year = await cycleYearFor(client, today);
  const closed = (await client.query('SELECT 1 FROM cycles WHERE cycle_year = $1', [year])).rows.length > 0;
  const cyc = await memberCycle(client, member, year, today);
  return summaryFields(year, member, cyc, closed);
}

// For the "Record advance payment" form (staff).
async function summaryForMember(memberId) {
  await ensureGenerated();
  const member = await memberModel.findById(memberId);
  if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
  const summary = await loadSummary(pool, member);
  const { rows } = await pool.query(
    `SELECT a.id, a.amount, a.payment_date, a.payment_method, a.reference_number, a.created_at,
            COALESCE(SUM(cp.amount) FILTER (WHERE cp.is_void = FALSE), 0) AS still_valid,
            COUNT(cp.id)::int AS cutoffs
       FROM contribution_advances a LEFT JOIN contribution_payments cp ON cp.advance_id = a.id
      WHERE a.member_id = $1 AND a.cycle_year = $2
      GROUP BY a.id ORDER BY a.id DESC`,
    [memberId, summary.cycle_year]
  );
  return { ...summary, member_status: member.status, advances: rows };
}

// The member's own progress for the current cycle (their dashboard).
async function progressForMember(member) {
  return loadSummary(pool, member);
}

async function recordAdvance(memberId, data, actor, ip) {
  return withTransaction(async (client) => {
    // The same lock as the automatic generation, so records are never created twice at once.
    await client.query('SELECT pg_advisory_xact_lock($1)', [GENERATION_LOCK]);
    const member = await memberModel.findById(memberId, client, { lock: true });
    if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
    if (member.status !== 'active' || member.deleted_at) {
      throw new AppError('Advance payments can only be recorded for active members.', 409, 'MEMBER_INACTIVE');
    }
    const today = await getToday(client);
    if (data.payment_date > today) {
      throw new AppError('The payment date cannot be in the future.', 400, 'FUTURE_DATE');
    }
    const year = await cycleYearFor(client, today);
    await assertCycleOpen(client, year);

    const cyc = await memberCycle(client, member, year, today);
    const amountCents = toCents(data.amount);
    const forDecember = data.pay_for === 'december';
    if (forDecember) {
      const december = cyc.cutoffs.filter((c) => c.month === 12);
      const room = roomIn(december);
      if (room <= 0) {
        throw new AppError(
          december.some((c) => c.paid < c.expected)
            ? `December ${year} was due on 30 November. Record it as a normal payment.`
            : `This member's December ${year} contribution is already paid.`,
          409, 'ADVANCE_FULL'
        );
      }
      if (amountCents > room) {
        throw new AppError(
          `The most this member can still pay for December ${year} is ${formatPeso(fromCents(room))}.`, 400, 'ADVANCE_LIMIT'
        );
      }
    }
    if (cyc.room <= 0) {
      throw new AppError(`All of this member's remaining cutoffs in the ${year} cycle are already paid.`, 409, 'ADVANCE_FULL');
    }
    if (amountCents > cyc.room) {
      throw new AppError(
        `The most this member can pay in advance for the ${year} cycle is ${formatPeso(fromCents(cyc.room))} `
        + `(${member.number_of_heads} Head(s) x ${formatPeso(fromCents(cyc.perCutoffCents / member.number_of_heads))} `
        + `x ${cyc.cutoffs.length} cutoffs = ${formatPeso(fromCents(cyc.total))} for the cycle).`,
        400,
        'ADVANCE_LIMIT'
      );
    }

    const reference = data.reference_number ? String(data.reference_number).trim() : null;
    const remarks = data.remarks ? String(data.remarks).trim() : null;
    const { rows: [advance] } = await client.query(
      `INSERT INTO contribution_advances
         (member_id, cycle_year, amount, payment_date, payment_method, reference_number, remarks, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [member.id, year, fromCents(amountCents), data.payment_date, data.payment_method, reference, remarks, actor.id]
    );

    // One receipt for the whole advance, issued by the database trigger (migration 016).
    const { rows: [receipt] } = await client.query(
      "SELECT receipt_number FROM receipts WHERE source_table = 'contribution_advances' AND payment_id = $1",
      [advance.id]
    );

    const headValue = await settingsModel.getValue('head_value', client);
    let left = amountCents;
    const allocations = [];
    for (const c of cyc.cutoffs.filter((x) => x.open_for_advance && (!forDecember || x.month === 12))) {
      if (left <= 0) break;
      let contributionId = c.contribution_id;
      if (!contributionId) {
        // A future cutoff: create its period (if needed) and this member's record now.
        const { rows: [period] } = await client.query(
          `INSERT INTO contribution_periods (year, month, cutoff_number, cutoff_date, due_date, opens_on)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (year, month, cutoff_number) DO UPDATE SET year = EXCLUDED.year
           RETURNING id`,
          [year, c.month, c.cutoff_number, c.cutoff_date, c.due_date, openDate(year, c.month, c.cutoff_number)]
        );
        const { rows: [rec] } = await client.query(
          `INSERT INTO contributions
             (member_id, contribution_period_id, number_of_heads_snapshot, head_value_snapshot, expected_amount, status)
           VALUES ($1, $2, $3::int, $4::numeric, $3::int * $4::numeric, 'pending')
           RETURNING id`,
          [member.id, period.id, member.number_of_heads, headValue]
        );
        contributionId = rec.id;
      }
      const part = Math.min(left, c.expected - c.paid);
      const amount = fromCents(part);
      let paymentId;
      try {
        const { rows: [p] } = await client.query(
          `INSERT INTO contribution_payments
             (contribution_id, amount, payment_date, payment_method, reference_number, remarks, recorded_by, advance_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          // The reference number is kept once, on the first cutoff paid.
          [contributionId, amount, data.payment_date, data.payment_method, allocations.length ? null : reference,
            `Advance payment #${advance.id}${remarks ? ` - ${remarks}` : ''}`, actor.id, advance.id]
        );
        paymentId = p.id;
      } catch (err) {
        if (err.code === '23505') throw new AppError('That reference number has already been used.', 409, 'DUPLICATE_REFERENCE');
        throw err;
      }
      await cashModel.insert(client, {
        type: 'contribution_in',
        direction: 'in',
        amount,
        date: data.payment_date,
        sourceTable: 'contribution_payments',
        sourceId: paymentId,
        memberId: member.id,
        description: `Advance contribution ${member.member_number} cutoff ${c.cutoff_date}`,
        recordedBy: actor.id,
      });
      const result = await recompute(client, contributionId, actor.id, today);
      allocations.push({
        contribution_id: contributionId, payment_id: paymentId, cutoff_date: c.cutoff_date, due_date: c.due_date,
        amount, status: result.status,
      });
      left -= part;
    }

    await logAudit(
      {
        userId: actor.id,
        action: 'record_advance_payment',
        module: 'contributions',
        recordId: member.id,
        newValues: {
          advance_id: advance.id,
          receipt_number: receipt.receipt_number,
          cycle_year: year,
          amount: fromCents(amountCents),
          payment_date: data.payment_date,
          payment_method: data.payment_method,
          reference_number: reference,
          pay_for: forDecember ? 'december' : 'next',
          cutoffs: allocations.map((a) => ({ cutoff_date: a.cutoff_date, amount: a.amount })),
        },
        ip,
      },
      client
    );

    const summary = await loadSummary(client, await memberModel.findById(member.id, client));
    return {
      message: `Advance payment of ${formatPeso(fromCents(amountCents))} recorded: ${allocations.length} cutoff(s) paid ahead.`,
      advance_id: advance.id,
      receipt_number: receipt.receipt_number,
      allocations,
      summary,
    };
  });
}

module.exports = { summaryForMember, progressForMember, recordAdvance, memberCycle };
