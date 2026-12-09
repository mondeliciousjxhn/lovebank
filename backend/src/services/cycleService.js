// Yearly cycles (1 January to 15 December) and the year-end payout.
//
//   interest share = total interest of the cycle's loans / total Heads x the member's Heads
//   payout         = what the member contributed in the cycle + interest share
//                    - what they still owe on loans (settled from the payout)
//   dividend/head  = (total contributions + total interest) / total Heads
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { getToday } = require('../utils/dbTime');
const { toCents, fromCents, formatPeso } = require('../utils/money');
const { cycleYearOf, cycleRange } = require('../utils/dates');
const L = require('../utils/labels');
const cycleModel = require('../models/cycleModel');
const cashModel = require('../models/cashModel');
const loanModel = require('../models/loanModel');
const memberModel = require('../models/memberModel');
const settingsModel = require('../models/settingsModel');
const loanService = require('./loanService');
const { ensureGenerated } = require('./contributionGenerationService');
const { logAudit } = require('./auditService');

const { CYCLE_LOCK } = require('./cycleGuard');

const peso = (cents) => fromCents(cents);
const fullName = (r) => [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' ');

async function firstCycleYear(client) {
  return Number(await settingsModel.getValue('cycle_start_year', client)) || 2027;
}

// The cycle that today belongs to (never before the first cycle).
async function currentCycleYear(client) {
  const [today, first] = await Promise.all([getToday(client), firstCycleYear(client)]);
  return { today, first, year: Math.max(cycleYearOf(today), first) };
}

function readYear(value) {
  const year = Number(value);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new AppError('Cycle not found.', 404, 'NOT_FOUND');
  }
  return year;
}

// Works out every member's payout from the figures (all in centavos, then back to pesos).
function compute(fig, rows) {
  const interestCents = toCents(fig.total_interest);
  const contributionCents = toCents(fig.total_contributions);
  const totalHeads = rows.reduce((s, r) => s + Number(r.heads), 0);
  const members = rows.map((r) => {
    const heads = Number(r.heads);
    const contributed = toCents(r.contributed);
    const share = totalHeads ? Math.round((interestCents * heads) / totalHeads) : 0;
    const gross = contributed + share;
    const balance = toCents(r.loan_balance);
    const deduction = Math.min(balance, gross);
    return {
      member_id: r.member_id,
      member_number: r.member_number,
      member_name: fullName(r),
      heads,
      contributed: peso(contributed),
      interest_share: peso(share),
      gross: peso(gross),
      loan_balance: peso(balance),
      loan_deduction: peso(deduction),
      net_payout: peso(gross - deduction),
      loan_left: peso(balance - deduction),
    };
  });
  const sum = (k) => members.reduce((s, m) => s + toCents(m[k]), 0);
  return {
    totalHeads,
    dividendPerHead: totalHeads ? Math.round((contributionCents + interestCents) / totalHeads) : 0,
    members,
    totals: {
      heads: totalHeads,
      contributed: peso(sum('contributed')),
      interest_share: peso(sum('interest_share')),
      gross: peso(sum('gross')),
      loan_balance: peso(sum('loan_balance')),
      loan_deduction: peso(sum('loan_deduction')),
      net_payout: peso(sum('net_payout')),
      loan_left: peso(sum('loan_left')),
    },
  };
}

function figureFields(year, fig, computed) {
  const { start, end } = cycleRange(year);
  const totalLoans = toCents(fig.total_loans);
  const totalInterest = toCents(fig.total_interest);
  return {
    cycle_year: year,
    start_date: start,
    end_date: end,
    loans_from: `${year - 1}-12-16`,
    loans_count: fig.loans_count,
    total_loans: peso(totalLoans),
    total_interest: peso(totalInterest),
    total_loans_interest: peso(totalLoans + totalInterest),
    loan_balance: peso(toCents(fig.loan_balance)),
    loans_paid: peso(toCents(fig.loans_paid)),
    cash_on_hand: peso(toCents(fig.cash_on_hand)),
    total_contributions: peso(toCents(fig.total_contributions)),
    total_heads: computed.totalHeads,
    dividend_per_head: peso(computed.dividendPerHead),
  };
}

// Figures for the staff dashboard: the current cycle.
async function summary() {
  const { year } = await currentCycleYear();
  const [fig, rows] = await Promise.all([cycleModel.figures(year), cycleModel.memberRows(year)]);
  return figureFields(year, fig, compute(fig, rows));
}

// Why a cycle cannot be closed yet (null = it can be closed).
async function closeBlocker(year, client = pool) {
  const { today, first } = await currentCycleYear(client);
  const { end } = cycleRange(year);
  if (year < first) return `The first cycle is ${first}.`;
  if (await cycleModel.isClosed(client, year)) return `The ${year} cycle is already closed.`;
  if (today < end) return `The ${year} cycle can be closed from ${L.dateLabel(end)}.`;
  const closed = await cycleModel.closedYears(client);
  for (let y = first; y < year; y += 1) {
    if (!closed.includes(y)) return `Close the ${y} cycle first.`;
  }
  return null;
}

const payoutMoney = (p) => ({
  id: p.id,
  cycle_year: p.cycle_year,
  member_id: p.member_id,
  member_number: p.member_number,
  member_name: fullName(p),
  voucher_number: p.voucher_number,
  heads: p.number_of_heads,
  contributed: peso(toCents(p.contributed)),
  interest_share: peso(toCents(p.interest_share)),
  gross: peso(toCents(p.contributed) + toCents(p.interest_share)),
  loan_balance: peso(toCents(p.loan_balance)),
  loan_deduction: peso(toCents(p.loan_deduction)),
  net_payout: peso(toCents(p.net_payout)),
  loan_left: peso(toCents(p.loan_balance) - toCents(p.loan_deduction)),
  is_void: p.is_void,
  voided_at: p.voided_at,
  void_reason: p.void_reason,
  voided_by_username: p.voided_by_username,
  created_by_username: p.created_by_username,
  created_at: p.created_at,
});

// The Year-end payout page: a preview while the cycle is open, the recorded payouts once closed.
async function payoutPage(yearInput) {
  const year = readYear(yearInput);
  await ensureGenerated();
  const { year: current, first } = await currentCycleYear();
  const cycle = await cycleModel.findCycle(year);
  if (cycle) {
    const payouts = (await cycleModel.listPayouts(year)).map(payoutMoney);
    const sum = (k, rows) => peso(rows.reduce((s, p) => s + toCents(p[k]), 0));
    const valid = payouts.filter((p) => !p.is_void);
    return {
      cycle_year: year,
      first_cycle_year: first,
      current_cycle_year: current,
      status: 'closed',
      closed_at: cycle.closed_at,
      closed_by_username: cycle.closed_by_username,
      figures: {
        cycle_year: year,
        start_date: cycle.start_date,
        end_date: cycle.end_date,
        total_contributions: peso(toCents(cycle.total_contributions)),
        total_interest: peso(toCents(cycle.total_interest)),
        total_heads: cycle.total_heads,
        dividend_per_head: peso(toCents(cycle.dividend_per_head)),
      },
      members: payouts,
      totals: {
        heads: valid.reduce((s, p) => s + p.heads, 0),
        contributed: sum('contributed', valid),
        interest_share: sum('interest_share', valid),
        gross: sum('gross', valid),
        loan_balance: sum('loan_balance', valid),
        loan_deduction: sum('loan_deduction', valid),
        net_payout: sum('net_payout', valid),
        loan_left: sum('loan_left', valid),
      },
      can_close: false,
      close_blocker: `The ${year} cycle is closed.`,
    };
  }
  const [fig, rows] = await Promise.all([cycleModel.figures(year), cycleModel.memberRows(year)]);
  const computed = compute(fig, rows);
  const blocker = await closeBlocker(year);
  const cashShort = toCents(computed.totals.net_payout) > toCents(fig.cash_on_hand);
  return {
    cycle_year: year,
    first_cycle_year: first,
    current_cycle_year: current,
    status: 'open',
    figures: figureFields(year, fig, computed),
    members: computed.members,
    totals: computed.totals,
    cash_enough: !cashShort,
    can_close: !blocker && !cashShort && computed.members.length > 0,
    close_blocker: blocker
      || (computed.members.length === 0 ? 'There are no contribution records in this cycle.' : null)
      || (cashShort ? `Cash on hand (${formatPeso(fig.cash_on_hand)}) is less than the payouts (${formatPeso(computed.totals.net_payout)}).` : null),
  };
}

// Closes a cycle (Admin): settles loans from payouts, pays out, issues vouchers, locks the cycle.
async function closeCycle(yearInput, actor, ip) {
  const year = readYear(yearInput);
  await ensureGenerated();
  await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [CYCLE_LOCK]);
    const blocker = await closeBlocker(year, client);
    if (blocker) throw new AppError(blocker, 409, 'CANNOT_CLOSE');

    // Lock the members' open loans first, then the cash box (the same order as a release).
    const before = await cycleModel.memberRows(year, client);
    if (!before.length) throw new AppError('There are no contribution records in this cycle.', 409, 'CANNOT_CLOSE');
    const loans = await cycleModel.lockOpenLoansForMembers(client, before.map((r) => r.member_id));
    await cashModel.lockForCashOut(client);

    const fig = await cycleModel.figures(year, client);
    const computed = compute(fig, await cycleModel.memberRows(year, client));
    if (toCents(computed.totals.net_payout) > toCents(fig.cash_on_hand)) {
      throw new AppError(
        `Cash on hand (${formatPeso(fig.cash_on_hand)}) is less than the payouts (${formatPeso(computed.totals.net_payout)}).`,
        409,
        'NOT_ENOUGH_CASH'
      );
    }

    const today = await getToday(client);
    const { start, end } = cycleRange(year);
    await cycleModel.insertCycle(client, {
      cycleYear: year,
      start,
      end,
      totalContributions: fig.total_contributions,
      totalInterest: fig.total_interest,
      totalHeads: computed.totalHeads,
      dividendPerHead: peso(computed.dividendPerHead),
      totalDeductions: computed.totals.loan_deduction,
      totalNetPayout: computed.totals.net_payout,
      closedBy: actor.id,
    });

    let vouchers = 0;
    for (const m of computed.members) {
      if (toCents(m.gross) === 0) continue; // nothing to pay and nothing to deduct from
      const voucherNumber = await cycleModel.nextVoucherNumber(client, year);

      // Settle the member's loans from the payout, oldest loan first.
      let remaining = toCents(m.loan_deduction);
      for (const loan of loans.filter((l) => String(l.member_id) === String(m.member_id))) {
        if (remaining <= 0) break;
        const position = await loanService.loanPosition(client, loan, today);
        const take = Math.min(position.balanceCents, remaining);
        if (take <= 0) continue;
        await loanModel.insertPayment(client, {
          loanId: loan.id,
          amount: peso(take),
          paymentDate: today,
          method: 'payout_deduction',
          reference: `${voucherNumber}/${loan.loan_reference}`,
          remarks: `Deducted from the ${year} year-end payout`,
          recordedBy: actor.id,
        });
        await loanService.recalcStatus(client, loan, today);
        remaining -= take;
      }
      if (remaining !== 0) throw new Error('Loan settlement did not add up.');

      const payoutId = await cycleModel.insertPayout(client, {
        cycleYear: year,
        memberId: m.member_id,
        voucherNumber,
        heads: m.heads,
        contributed: m.contributed,
        interestShare: m.interest_share,
        loanBalance: m.loan_balance,
        loanDeduction: m.loan_deduction,
        netPayout: m.net_payout,
        createdBy: actor.id,
      });
      if (toCents(m.net_payout) > 0) {
        await cashModel.insert(client, {
          type: 'payout_out',
          direction: 'out',
          amount: m.net_payout,
          date: today,
          sourceTable: 'cycle_payouts',
          sourceId: payoutId,
          memberId: m.member_id,
          description: `Year-end payout ${year} ${voucherNumber}`,
          recordedBy: actor.id,
        });
      }
      vouchers += 1;
    }

    await logAudit(
      {
        userId: actor.id,
        action: 'close_cycle',
        module: 'cycles',
        recordId: year,
        newValues: {
          cycle_year: year,
          members: computed.members.length,
          vouchers,
          total_contributions: fig.total_contributions,
          total_interest: fig.total_interest,
          total_heads: computed.totalHeads,
          dividend_per_head: peso(computed.dividendPerHead),
          loan_deductions: computed.totals.loan_deduction,
          net_payout: computed.totals.net_payout,
        },
        ip,
      },
      client
    );
  });
  return payoutPage(year);
}

// Voids a wrong voucher (Admin). The cash goes back; the loan settlement stays.
async function voidPayout(id, reason, actor, ip) {
  const payout = await withTransaction(async (client) => {
    const p = await cycleModel.lockPayout(client, id);
    if (!p) throw new AppError('Payout not found.', 404, 'NOT_FOUND');
    if (p.is_void) throw new AppError('This payout has already been voided.', 409, 'ALREADY_VOID');
    const today = await getToday(client);
    await cycleModel.voidPayout(client, id, { voidedBy: actor.id, reason });
    const original = await cashModel.findOriginal(client, 'cycle_payouts', id);
    if (original) {
      await cashModel.insert(client, {
        type: original.transaction_type,
        direction: 'in',
        amount: original.amount,
        date: today,
        sourceTable: 'cycle_payouts',
        sourceId: id,
        memberId: original.member_id,
        reversesId: original.id,
        description: `Void: ${reason}`,
        recordedBy: actor.id,
      });
    }
    await logAudit(
      {
        userId: actor.id,
        action: 'void_payout',
        module: 'cycles',
        recordId: id,
        oldValues: { voucher_number: p.voucher_number, net_payout: p.net_payout, cycle_year: p.cycle_year },
        newValues: { is_void: true },
        reason,
        ip,
      },
      client
    );
    return p;
  });
  return payoutPage(payout.cycle_year);
}

// ---- members

// The member's own estimate for the current cycle, and their past payouts.
async function forMember(memberId) {
  const { year } = await currentCycleYear();
  const [fig, all] = await Promise.all([cycleModel.figures(year), cycleModel.memberRows(year)]);
  const computed = compute(fig, all);
  const mine = computed.members.find((m) => String(m.member_id) === String(memberId)) || null;
  const payouts = (await cycleModel.listPayoutsForMember(memberId)).map(payoutMoney);
  return {
    cycle_year: year,
    start_date: cycleRange(year).start,
    end_date: cycleRange(year).end,
    dividend_per_head: peso(computed.dividendPerHead),
    estimate: mine && {
      heads: mine.heads,
      contributed: mine.contributed,
      interest_share: mine.interest_share,
      loan_balance: mine.loan_balance,
      loan_deduction: mine.loan_deduction,
      expected_payout: mine.net_payout,
    },
    payouts,
  };
}

async function forUser(userId) {
  const member = await memberModel.findByUserId(userId);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  return forMember(member.id);
}

// ---- documents

async function voucher(id, { userId = null } = {}) {
  let memberId = null;
  if (userId) {
    const member = await memberModel.findByUserId(userId);
    if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
    memberId = member.id;
  }
  const p = await cycleModel.findPayout(id, { memberId });
  if (!p) throw new AppError('Payout not found.', 404, 'NOT_FOUND');
  const deductions = await cycleModel.deductionsForPayout(p.voucher_number);
  return { ...payoutMoney(p), closed_at: p.closed_at, dividend_per_head: p.dividend_per_head, deductions };
}

const col = (key, label, type = 'text') => ({ key, label, type });

// The payout list as a report (PDF or Excel), before or after closing.
async function payoutReport(yearInput) {
  const page = await payoutPage(yearInput);
  const f = page.figures;
  const closed = page.status === 'closed';
  const summaryRows = [
    { item: 'Total contributions', amount: f.total_contributions },
    { item: 'Total income interest', amount: f.total_interest },
    { item: `Total heads (${f.total_heads})`, amount: null },
    { item: 'Dividend per head', amount: f.dividend_per_head },
    { item: 'Total loan deductions', amount: page.totals.loan_deduction },
    { item: 'Total net payout', amount: page.totals.net_payout },
  ];
  if (!closed) summaryRows.push({ item: 'Cash on hand now', amount: f.cash_on_hand });
  const columns = [
    ...(closed ? [col('voucher_number', 'Voucher')] : []),
    col('member_number', 'Member No.'), col('member_name', 'Member'), col('heads', 'Heads', 'int'),
    col('contributed', 'Contributed', 'money'), col('interest_share', 'Interest share', 'money'),
    col('loan_deduction', 'Loan deducted', 'money'), col('net_payout', 'Payout', 'money'),
    col('loan_left', 'Loan left', 'money'),
  ];
  return {
    key: 'year-end-payout',
    brand: 'Amity Velora',
    brandColor: '#391c70',
    title: `Year-end payout ${page.cycle_year}`,
    filterText: closed
      ? `Cycle ${L.dateLabel(f.start_date)} to ${L.dateLabel(f.end_date)} · closed ${new Date(page.closed_at).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila' })}`
      : `Cycle ${L.dateLabel(f.start_date)} to ${L.dateLabel(f.end_date)} · PREVIEW (not closed yet, figures can still change)`,
    filters: { year: page.cycle_year },
    generatedAt: new Date().toISOString(),
    sections: [
      {
        title: 'Summary',
        note: 'Interest share = total income interest / total heads x the member\'s heads. Payout = contributed + interest share - loan balance.',
        columns: [col('item', 'Item'), col('amount', 'Amount', 'money')],
        rows: summaryRows,
        totals: null,
      },
      {
        title: 'Members',
        note: closed ? 'Voided vouchers are listed but not counted in the totals.' : null,
        columns,
        rows: page.members.map((m) => ({ ...m, member_name: m.is_void ? `${m.member_name} (VOID)` : m.member_name })),
        totals: {
          heads: page.totals.heads,
          contributed: page.totals.contributed,
          interest_share: page.totals.interest_share,
          loan_deduction: page.totals.loan_deduction,
          net_payout: page.totals.net_payout,
          loan_left: page.totals.loan_left,
        },
      },
    ],
  };
}

module.exports = {
  firstCycleYear,
  currentCycleYear,
  compute,
  summary,
  payoutPage,
  closeCycle,
  voidPayout,
  forMember,
  forUser,
  voucher,
  payoutReport,
};
