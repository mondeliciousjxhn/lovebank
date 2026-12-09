const AppError = require('../utils/AppError');
const { getToday } = require('../utils/dbTime');
const { toCents, fromCents } = require('../utils/money');
const { dateOrNull, idOrNull } = require('../utils/queryReaders');
const reportModel = require('../models/reportModel');
const memberModel = require('../models/memberModel');
const loanService = require('./loanService');
const { ensureGenerated } = require('./contributionGenerationService');
const L = require('../utils/labels');

// Reports and exports never return more rows than this (protects the server's memory).
// REPORT_MAX_ROWS can only lower the limit (the automated tests use a small one).
const MAX_ROWS = Math.min(Number(process.env.REPORT_MAX_ROWS) || 10000, 10000);
const LIMIT = MAX_ROWS + 1;

// Column helpers. type: text | date | money | int | percent
const col = (key, label, type = 'text') => ({ key, label, type });
const MEMBER_COLS = [col('member_number', 'Member No.'), col('member_name', 'Member')];
const cutoffText = (r) => `${L.cutoffLabel(r.cutoff_number)}`;

// Sums money/int columns over the rows (optionally only rows where `include(row)` is true).
function totalsFor(rows, columns, keys, include = () => true) {
  const out = {};
  keys.forEach((k) => {
    const type = (columns.find((c) => c.key === k) || {}).type;
    const picked = rows.filter(include).map((r) => r[k]).filter((v) => v !== null && v !== undefined);
    if (type === 'int') out[k] = picked.reduce((a, v) => a + Number(v), 0);
    else out[k] = fromCents(picked.reduce((a, v) => a + toCents(v), 0));
  });
  return out;
}

const money = (v) => (v === null || v === undefined ? null : fromCents(toCents(v)));
const pct = (v) => (v === null || v === undefined ? null : Number(v));

// One table of a report.
function section(title, columns, rows, { sum = [], include, note } = {}) {
  return { title, columns, rows, totals: sum.length ? totalsFor(rows, columns, sum, include) : null, note: note || null };
}

// ------------------------------------------------------------------------------------
// Report definitions. `filters` lists which filters the screen shows.
// ------------------------------------------------------------------------------------
const REPORTS = {
  // ---------------- contributions
  'contributions-daily': {
    group: 'Contributions',
    title: 'Daily contribution records',
    description: 'Every valid contribution payment, by payment date, with totals per day.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.contributionPayments(f, LIMIT);
      const perDay = await reportModel.contributionPaymentsPerDay(f);
      return [
        section('Totals per day', [col('payment_date', 'Date', 'date'), col('payments', 'Payments', 'int'), col('amount', 'Amount', 'money')],
          perDay.map((r) => ({ ...r, amount: money(r.amount) })), { sum: ['payments', 'amount'] }),
        section('Payments', [
          col('payment_date', 'Date', 'date'), ...MEMBER_COLS, col('cutoff_date', 'Cutoff', 'date'),
          col('amount', 'Amount', 'money'), col('method', 'Method'), col('reference_number', 'Reference'), col('recorded_by', 'Recorded by'),
        ], rows.map((r) => ({ ...r, amount: money(r.amount), method: L.method(r.payment_method) })), { sum: ['amount'] }),
      ];
    },
  },
  'contributions-monthly': {
    group: 'Contributions',
    title: 'Monthly contribution summary',
    description: 'Money collected per month (by payment date).',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.contributionMonthly(f);
      return [section('Per month', [
        col('month_label', 'Month'), col('payments', 'Payments', 'int'), col('members', 'Members who paid', 'int'), col('amount', 'Collected', 'money'),
      ], rows.map((r) => ({ ...r, month_label: L.monthLabel(r.month), amount: money(r.amount) })), { sum: ['payments', 'amount'] })];
    },
  },
  'contributions-per-member': {
    group: 'Contributions',
    title: 'Contributions per member',
    description: 'Expected, paid and unpaid per member for cutoffs in the date range.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.contributionPerMember(f, LIMIT);
      return [section('Per member', [
        ...MEMBER_COLS, col('number_of_heads', 'Heads', 'int'), col('cutoffs', 'Cutoffs', 'int'),
        col('expected', 'Expected', 'money'), col('paid', 'Paid', 'money'), col('unpaid', 'Unpaid', 'money'),
        col('paid_count', 'Paid', 'int'), col('partial_count', 'Partial', 'int'),
        col('no_contribution_count', 'No Contribution', 'int'), col('pending_count', 'Pending', 'int'),
      ], rows.map((r) => ({ ...r, expected: money(r.expected), paid: money(r.paid), unpaid: money(r.unpaid) })),
      { sum: ['expected', 'paid', 'unpaid', 'paid_count', 'partial_count', 'no_contribution_count', 'pending_count'] })];
    },
  },
  'contributions-per-cutoff': {
    group: 'Contributions',
    title: 'Contributions per cutoff',
    description: 'Expected and collected for each cutoff, with status counts.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.contributionPerCutoff(f, LIMIT);
      return [section('Per cutoff', [
        col('cutoff_date', 'Cutoff', 'date'), col('cutoff', 'Which'), col('members', 'Members', 'int'),
        col('expected', 'Expected', 'money'), col('collected', 'Collected', 'money'), col('rate', 'Collected %', 'percent'),
        col('paid_count', 'Paid', 'int'), col('partial_count', 'Partial', 'int'), col('pending_count', 'Pending', 'int'),
        col('no_contribution_count', 'No Contribution', 'int'),
      ], rows.map((r) => ({ ...r, cutoff: cutoffText(r), expected: money(r.expected), collected: money(r.collected), rate: pct(r.rate) })),
      { sum: ['expected', 'collected', 'paid_count', 'partial_count', 'pending_count', 'no_contribution_count'] })];
    },
  },
  'contributions-no-contribution': {
    group: 'Contributions',
    title: 'No Contribution report',
    description: 'Cutoffs marked No Contribution, by cutoff date.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.contributionsWithStatus(f, 'no_contribution', LIMIT);
      return [section('No Contribution', [
        col('cutoff_date', 'Cutoff', 'date'), col('cutoff', 'Which'), ...MEMBER_COLS, col('heads', 'Heads', 'int'),
        col('expected', 'Expected', 'money'), col('marked', 'Marked'),
      ], rows.map((r) => ({
        ...r, cutoff: cutoffText(r), expected: money(r.expected), marked: r.status_overridden ? 'By staff' : 'Automatically',
      })), { sum: ['expected'] })];
    },
  },
  'contributions-partial': {
    group: 'Contributions',
    title: 'Partial contributions',
    description: 'Cutoffs that were only partly paid.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.contributionsWithStatus(f, 'partial', LIMIT);
      return [section('Partial', [
        col('cutoff_date', 'Cutoff', 'date'), col('cutoff', 'Which'), ...MEMBER_COLS,
        col('expected', 'Expected', 'money'), col('paid', 'Paid', 'money'), col('short', 'Short by', 'money'),
        col('last_payment_date', 'Last payment', 'date'),
      ], rows.map((r) => ({
        ...r, cutoff: cutoffText(r), expected: money(r.expected), paid: money(r.paid), short: money(r.short),
      })), { sum: ['expected', 'paid', 'short'] })];
    },
  },
  'contributions-late': {
    group: 'Contributions',
    title: 'Late contribution payments',
    description: 'Valid payments made after their cutoff date (date range = payment date).',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.latePayments(f, LIMIT);
      return [section('Late payments', [
        col('payment_date', 'Paid on', 'date'), col('cutoff_date', 'Due', 'date'), col('days_late', 'Days late', 'int'),
        ...MEMBER_COLS, col('amount', 'Amount', 'money'), col('method', 'Method'),
      ], rows.map((r) => ({ ...r, amount: money(r.amount), method: L.method(r.payment_method) })), { sum: ['amount'] })];
    },
  },
  'contributions-expected-vs-actual': {
    group: 'Contributions',
    title: 'Expected vs actual contributions',
    description: 'Per cutoff month: what was expected and what was collected.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.expectedVsActualMonthly(f);
      return [section('Per month', [
        col('month_label', 'Month'), col('expected', 'Expected', 'money'), col('collected', 'Collected', 'money'),
        col('difference', 'Difference', 'money'), col('rate', 'Collected %', 'percent'),
      ], rows.map((r) => ({
        ...r, month_label: L.monthLabel(r.month), expected: money(r.expected), collected: money(r.collected),
        difference: money(r.difference), rate: pct(r.rate),
      })), { sum: ['expected', 'collected', 'difference'] })];
    },
  },

  // ---------------- loans
  'loans-released': {
    group: 'Loans',
    title: 'Loans released',
    description: 'Loans released in the date range (cancelled loans are left out).',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.loansReleased(f, LIMIT);
      return [section('Released loans', [
        col('release_date', 'Released', 'date'), col('loan_reference', 'Loan'), ...MEMBER_COLS,
        col('principal_amount', 'Principal', 'money'), col('interest', 'Interest'), col('interest_amount', 'Interest amount', 'money'),
        col('total_payable', 'Total payable', 'money'), col('loan_term_months', 'Months', 'int'), col('due_date', 'Due', 'date'),
        col('status_label', 'Status'),
      ], rows.map((r) => ({
        ...r, principal_amount: money(r.principal_amount), interest_amount: money(r.interest_amount),
        total_payable: money(r.total_payable), interest: L.interest(r.interest_method, r.interest_rate),
        status_label: L.status(r.status),
      })), { sum: ['principal_amount', 'interest_amount', 'total_payable'] })];
    },
  },
  'loans-outstanding': {
    group: 'Loans',
    title: 'Outstanding loan balances',
    description: 'Every released loan that is not fully paid, as of today.',
    filters: ['member'],
    async build(f) {
      await loanService.ensureLoanStatuses();
      const rows = await reportModel.loansByStatus(f, ['released', 'partially_paid', 'overdue'], LIMIT);
      return [section('Outstanding loans', [
        col('loan_reference', 'Loan'), ...MEMBER_COLS, col('release_date', 'Released', 'date'), col('due_date', 'Due', 'date'),
        col('total_payable', 'Total payable', 'money'), col('paid', 'Paid', 'money'), col('adjustments', 'Adjustments', 'money'),
        col('balance', 'Balance', 'money'), col('status_label', 'Status'),
      ], rows.map(loanMoney), { sum: ['total_payable', 'paid', 'adjustments', 'balance'], note: ADJ_NOTE })];
    },
  },
  'loans-fully-paid': {
    group: 'Loans',
    title: 'Fully paid loans',
    description: 'Loans that are fully paid (date range = date of the last payment).',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.loansByStatus(f, ['fully_paid'], LIMIT, 'pay.last_payment_date');
      return [section('Fully paid loans', [
        col('loan_reference', 'Loan'), ...MEMBER_COLS, col('release_date', 'Released', 'date'),
        col('last_payment_date', 'Last payment', 'date'), col('principal_amount', 'Principal', 'money'),
        col('total_payable', 'Total payable', 'money'), col('paid', 'Paid', 'money'), col('adjustments', 'Adjustments', 'money'),
      ], rows.map(loanMoney), { sum: ['principal_amount', 'total_payable', 'paid', 'adjustments'], note: ADJ_NOTE })];
    },
  },
  'loans-overdue': {
    group: 'Loans',
    title: 'Overdue loans',
    description: 'Loans with an instalment past its due date, as of today.',
    filters: ['member'],
    async build(f) {
      await loanService.ensureLoanStatuses({ force: true });
      const today = await getToday();
      const loans = await reportModel.loansByStatus(f, ['overdue'], LIMIT);
      const rows = [];
      for (const loan of loans.slice(0, MAX_ROWS)) {
        const detail = await loanService.getDetail(loan.id, { includeLedger: false });
        const late = detail.schedule.installments.filter((i) => i.due_date < today && Number(i.remaining) > 0);
        const oldest = late[0];
        rows.push({
          ...loanMoney(loan),
          oldest_due_date: oldest ? oldest.due_date : null,
          days_overdue: oldest ? daysBetween(oldest.due_date, today) : 0,
          past_due: fromCents(late.reduce((s, i) => s + toCents(i.remaining), 0)),
          late_installments: late.length,
        });
      }
      if (loans.length > MAX_ROWS) rows.push(loans[MAX_ROWS]); // keeps the "too many rows" signal
      return [section('Overdue loans', [
        col('loan_reference', 'Loan'), ...MEMBER_COLS, col('contact_number', 'Contact'),
        col('oldest_due_date', 'Oldest unpaid due', 'date'), col('days_overdue', 'Days overdue', 'int'),
        col('late_installments', 'Late instalments', 'int'), col('past_due', 'Amount past due', 'money'),
        col('balance', 'Total balance', 'money'),
      ], rows, { sum: ['past_due', 'balance'] })];
    },
  },
  'loans-repayments': {
    group: 'Loans',
    title: 'Loan repayments',
    description: 'Valid loan payments by payment date.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.loanRepayments(f, LIMIT);
      return [section('Repayments', [
        col('payment_date', 'Date', 'date'), col('loan_reference', 'Loan'), ...MEMBER_COLS, col('amount', 'Amount', 'money'),
        col('method', 'Method'), col('reference_number', 'Reference'), col('recorded_by', 'Recorded by'),
      ], rows.map((r) => ({ ...r, amount: money(r.amount), method: L.method(r.payment_method) })), { sum: ['amount'] })];
    },
  },
  'loans-member-history': {
    group: 'Loans',
    title: 'Loan history per member',
    description: 'All loans and loan payments of one member.',
    filters: ['member'],
    requiresMember: true,
    async build(f) {
      const [loans, payments] = await Promise.all([
        reportModel.memberLoans(f.memberId, LIMIT),
        reportModel.memberLoanPayments(f.memberId, LIMIT),
      ]);
      return [
        section('Loans', [
          col('loan_reference', 'Loan'), col('loan_date', 'Loan date', 'date'), col('release_date', 'Released', 'date'),
          col('principal_amount', 'Principal', 'money'), col('total_payable', 'Total payable', 'money'), col('paid', 'Paid', 'money'),
          col('adjustments', 'Adjustments', 'money'), col('balance', 'Balance', 'money'), col('status_label', 'Status'),
        ], loans.map(loanMoney), {
          sum: ['principal_amount', 'total_payable', 'paid', 'adjustments', 'balance'],
          include: (r) => r.status !== 'cancelled' && r.status !== 'pending' && r.status !== 'approved',
          note: 'Totals leave out pending and cancelled loans. ' + ADJ_NOTE,
        }),
        section('Loan payments', [
          col('payment_date', 'Date', 'date'), col('loan_reference', 'Loan'), col('amount', 'Amount', 'money'),
          col('method', 'Method'), col('reference_number', 'Reference'), col('state', 'Status'), col('void_reason', 'Void reason'),
        ], payments.map((r) => ({
          ...r, amount: money(r.amount), method: L.method(r.payment_method), state: r.is_void ? 'Voided' : 'Valid',
        })), { sum: ['amount'], include: (r) => !r.is_void, note: 'Totals count valid payments only.' }),
      ];
    },
  },
  'loans-adjustments': {
    group: 'Loans',
    title: 'Loan adjustments and waivers',
    description: 'Waivers (reduce a balance) and extra charges (add to a balance), including voided ones.',
    filters: ['from', 'to', 'member'],
    async build(f) {
      const rows = await reportModel.loanAdjustments(f, LIMIT);
      return [section('Adjustments', [
        col('adjustment_date', 'Date', 'date'), col('loan_reference', 'Loan'), ...MEMBER_COLS,
        col('waiver', 'Waiver (reduces)', 'money'), col('charge', 'Charge (adds)', 'money'),
        col('reason', 'Reason'), col('adjusted_by', 'By'), col('state', 'Status'), col('void_reason', 'Void reason'),
      ], rows.map((r) => {
        const cents = toCents(r.amount);
        return {
          ...r,
          waiver: cents > 0 ? fromCents(cents) : null,
          charge: cents < 0 ? fromCents(-cents) : null,
          state: r.is_void ? 'Voided' : 'Valid',
        };
      }), { sum: ['waiver', 'charge'], include: (r) => !r.is_void, note: 'Totals count valid adjustments only.' })];
    },
  },

  // ---------------- financial
  'financial-summary': {
    group: 'Financial',
    title: 'Financial summary',
    description: 'Opening and closing cash, money in and out by type, and a reconciliation check.',
    filters: ['from', 'to'],
    async build(f) {
      return financialSummary(f);
    },
  },
};

const ADJ_NOTE = 'Adjustments: a positive amount is a waiver (reduces the balance); a negative amount is an extra charge.';

function loanMoney(r) {
  const out = { ...r, status_label: L.status(r.status) };
  ['principal_amount', 'total_payable', 'paid', 'adjustments', 'balance'].forEach((k) => {
    if (k in r) out[k] = money(r[k]);
  });
  return out;
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

// Ledger types in display order; `sign` turns a ledger net into a positive "in" or "out" amount.
const LEDGER_TYPES = [
  { type: 'contribution_in', label: 'Contributions received', sign: 1 },
  { type: 'loan_repayment_in', label: 'Loan repayments received', sign: 1 },
  { type: 'manual_in', label: 'Manual cash in', sign: 1 },
  { type: 'loan_release_out', label: 'Loans released', sign: -1 },
  { type: 'manual_out', label: 'Manual cash out', sign: -1 },
  { type: 'payout_out', label: 'Year-end payouts', sign: -1 },
];

async function financialSummary(f) {
  const byType = (rows) => Object.fromEntries(rows.map((r) => [r.transaction_type, toCents(r.net)]));
  const [opening, inRange, allTime, source, entries] = await Promise.all([
    f.from ? reportModel.ledgerNetByType({ before: f.from }) : Promise.resolve([]),
    reportModel.ledgerNetByType({ from: f.from, to: f.to }),
    reportModel.ledgerNetByType(),
    reportModel.sourceTotals(),
    reportModel.ledgerEntries(f, LIMIT),
  ]);
  const openingCents = Object.values(byType(opening)).reduce((a, b) => a + b, 0);
  const range = byType(inRange);
  let closingCents = openingCents;

  const movement = [{ item: 'Opening balance', money_in: null, money_out: null, balance: fromCents(openingCents) }];
  LEDGER_TYPES.forEach((t) => {
    const net = range[t.type] || 0;
    closingCents += net;
    movement.push({
      item: t.label,
      money_in: t.sign > 0 ? fromCents(net) : null,
      money_out: t.sign < 0 ? fromCents(-net) : null,
      balance: null,
    });
  });
  movement.push({ item: 'Closing balance', money_in: null, money_out: null, balance: fromCents(closingCents) });

  // Reconciliation: the ledger must equal the records it came from (all time).
  const ledger = byType(allTime);
  let ok = true;
  const recon = LEDGER_TYPES.map((t) => {
    const ledgerCents = (ledger[t.type] || 0) * t.sign;
    const recordCents = toCents(source[t.type]);
    const diff = ledgerCents - recordCents;
    if (diff !== 0) ok = false;
    return {
      item: t.label, ledger: fromCents(ledgerCents), records: fromCents(recordCents), difference: fromCents(diff),
      result: diff === 0 ? 'OK' : 'MISMATCH',
    };
  });
  const ledgerBalance = Object.values(ledger).reduce((a, b) => a + b, 0);
  const recordBalance = LEDGER_TYPES.reduce((s, t) => s + t.sign * toCents(source[t.type]), 0);
  if (ledgerBalance !== recordBalance) ok = false;
  recon.push({
    item: 'Cash balance', ledger: fromCents(ledgerBalance), records: fromCents(recordBalance),
    difference: fromCents(ledgerBalance - recordBalance), result: ledgerBalance === recordBalance ? 'OK' : 'MISMATCH',
  });

  return {
    meta: { reconciliation: ok ? 'OK' : 'MISMATCH', openingBalance: fromCents(openingCents), closingBalance: fromCents(closingCents) },
    sections: [
      section('Cash movement', [
        col('item', 'Item'), col('money_in', 'Money in', 'money'), col('money_out', 'Money out', 'money'), col('balance', 'Balance', 'money'),
      ], movement, { note: 'Voided payments and cancelled releases cancel out, so only valid money is counted.' }),
      section(`Reconciliation: ${ok ? 'OK' : 'MISMATCH'}`, [
        col('item', 'Item'), col('ledger', 'Cash ledger', 'money'), col('records', 'Source records', 'money'),
        col('difference', 'Difference', 'money'), col('result', 'Result'),
      ], recon, { note: 'All records up to now. The cash ledger must equal the valid payments, releases and cash entries it was made from.' }),
      section('Ledger entries', [
        col('transaction_date', 'Date', 'date'), col('type', 'Type'), col('money_in', 'In', 'money'), col('money_out', 'Out', 'money'),
        col('description', 'Description'), col('member_number', 'Member No.'), col('recorded_by', 'Recorded by'),
      ], entries.map((e) => ({
        ...e,
        type: `${L.ledgerType(e.transaction_type)}${e.reverses_id ? ' (reversal)' : ''}`,
        money_in: e.direction === 'in' ? money(e.amount) : null,
        money_out: e.direction === 'out' ? money(e.amount) : null,
      })), { sum: ['money_in', 'money_out'] }),
    ],
  };
}

// ------------------------------------------------------------------------------------

// Reads and checks the filters from the query string.
async function readFilters(def, query) {
  const f = { from: null, to: null, memberId: null, member: null };
  if (def.filters.includes('from')) f.from = query.from ? dateOrNull(query.from) : null;
  if (def.filters.includes('to')) f.to = query.to ? dateOrNull(query.to) : null;
  if ((query.from && def.filters.includes('from') && !f.from) || (query.to && def.filters.includes('to') && !f.to)) {
    throw new AppError('Dates must be in YYYY-MM-DD format.', 400, 'VALIDATION_ERROR');
  }
  if (f.from && f.to && f.from > f.to) {
    throw new AppError('The "from" date must be on or before the "to" date.', 400, 'VALIDATION_ERROR');
  }
  if (def.filters.includes('member') && query.member_id) {
    f.memberId = idOrNull(query.member_id);
    if (!f.memberId) throw new AppError('Invalid member.', 400, 'VALIDATION_ERROR');
    const member = await memberModel.findById(f.memberId);
    if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
    f.member = member;
  }
  if (def.requiresMember && !f.memberId) {
    throw new AppError('Please choose a member for this report.', 400, 'VALIDATION_ERROR');
  }
  return f;
}

function filterText(f, def) {
  const parts = [];
  if (def.filters.includes('from') || def.filters.includes('to')) {
    if (f.from && f.to) parts.push(`${L.dateLabel(f.from)} to ${L.dateLabel(f.to)}`);
    else if (f.from) parts.push(`From ${L.dateLabel(f.from)}`);
    else if (f.to) parts.push(`Up to ${L.dateLabel(f.to)}`);
    else parts.push('All dates');
  }
  if (f.member) {
    parts.push(`Member: ${[f.member.first_name, f.member.middle_name, f.member.last_name].filter(Boolean).join(' ')} (${f.member.member_number})`);
  } else if (def.filters.includes('member')) {
    parts.push('All members');
  }
  return parts.join(' · ');
}

function listReports() {
  return Object.entries(REPORTS).map(([key, d]) => ({
    key, group: d.group, title: d.title, description: d.description, filters: d.filters, requiresMember: !!d.requiresMember,
  }));
}

async function finish(def, key, f, built, today) {
  const result = Array.isArray(built) ? { sections: built, meta: null } : built;
  const truncated = result.sections.some((s) => s.rows.length > MAX_ROWS);
  result.sections.forEach((s) => { if (s.rows.length > MAX_ROWS) s.rows = s.rows.slice(0, MAX_ROWS); });
  return {
    key,
    title: def.title,
    description: def.description,
    filterText: filterText(f, def),
    filters: { from: f.from, to: f.to, member_id: f.memberId },
    today,
    generatedAt: new Date().toISOString(),
    truncated,
    maxRows: MAX_ROWS,
    meta: result.meta,
    sections: result.sections,
  };
}

async function runReport(key, query) {
  const def = REPORTS[key];
  if (!def) throw new AppError('Report not found.', 404, 'NOT_FOUND');
  const f = await readFilters(def, query);
  if (def.group === 'Contributions') await ensureGenerated();
  const today = await getToday();
  return finish(def, key, f, await def.build(f), today);
}

// ---------------------------------------------------------------- member: My Transactions

const MY_TRANSACTIONS = {
  title: 'My transactions',
  description: 'Your contributions, loans received and loan payments.',
  filters: ['from', 'to'],
};

const KIND_LABELS = { contribution: 'Contribution', loan_release: 'Loan received', loan_payment: 'Loan payment' };
const STATE_LABELS = { valid: 'Valid', voided: 'Voided', cancelled: 'Cancelled' };

async function myTransactions(userId, query) {
  const member = await memberModel.findByUserId(userId);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  const f = await readFilters(MY_TRANSACTIONS, query);
  f.member = member;
  const rows = await reportModel.memberTransactions(member.id, f, LIMIT);
  const today = await getToday();
  const mapped = rows.map((r) => ({
    txn_date: r.txn_date,
    kind: r.kind,
    type: KIND_LABELS[r.kind],
    details: r.kind === 'contribution' ? `Cutoff ${L.dateLabel(r.cutoff_date)}` : r.loan_reference,
    paid_by_you: r.kind === 'loan_release' ? null : money(r.amount),
    received_by_you: r.kind === 'loan_release' ? money(r.amount) : null,
    method: r.payment_method ? L.method(r.payment_method) : '',
    reference_number: r.reference_number,
    receipt_number: r.receipt_number,
    payment_id: r.kind === 'loan_release' ? null : r.id,
    state: r.state,
    status: STATE_LABELS[r.state],
  }));
  return finish({ ...MY_TRANSACTIONS, filters: ['from', 'to'] }, 'my-transactions', f, [
    section('Transactions', [
      col('txn_date', 'Date', 'date'), col('type', 'Type'), col('details', 'Details'),
      col('paid_by_you', 'Paid by you', 'money'), col('received_by_you', 'Received by you', 'money'),
      col('method', 'Method'), col('reference_number', 'Reference'), col('receipt_number', 'Receipt no.'),
      col('status', 'Status'),
    ], mapped, { sum: ['paid_by_you', 'received_by_you'], include: (r) => r.state === 'valid', note: 'Totals count valid records only. Voided and cancelled records are shown but not counted.' }),
  ], today).then((r) => ({
    ...r,
    filterText: `${member.member_number} · ${[member.first_name, member.last_name].join(' ')} · ${r.filterText}`,
  }));
}

module.exports = { listReports, runReport, myTransactions, MAX_ROWS, REPORTS };
