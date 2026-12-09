// Statement of account: one member's contributions and loans over a date range, shaped like a
// report so the same PDF and Excel exporters can print it.
const AppError = require('../utils/AppError');
const { getToday } = require('../utils/dbTime');
const { isValidIsoDate } = require('../utils/dates');
const { toCents, fromCents, formatPeso } = require('../utils/money');
const L = require('../utils/labels');
const memberModel = require('../models/memberModel');
const statementModel = require('../models/statementModel');
const { ensureGenerated } = require('./contributionGenerationService');
const { MAX_ROWS } = require('./reportService');

const col = (key, label, type = 'text') => ({ key, label, type });
const peso = (cents) => fromCents(cents);
const fullName = (m) => [m.first_name, m.middle_name, m.last_name].filter(Boolean).join(' ');

function readRange(query, today) {
  const from = query.from ? String(query.from) : `${today.slice(0, 4)}-01-01`;
  let to = query.to ? String(query.to) : today;
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    throw new AppError('Dates must be in YYYY-MM-DD format.', 400, 'VALIDATION_ERROR');
  }
  if (to > today) to = today; // a statement can only show what has happened
  if (from > to) {
    throw new AppError('The "from" date must be on or before the "to" date (and not in the future).', 400, 'VALIDATION_ERROR');
  }
  return { from, to };
}

// One loan's running balance: opening balance (or the release), then each payment and
// adjustment in the range. Voided items are listed but do not change the balance.
function loanLedger(loan, events, from) {
  let balance = toCents(loan.total_payable);
  const before = events.filter((e) => e.event_date < from);
  const inRange = events.filter((e) => e.event_date >= from);
  const effect = (e) => (e.is_void ? 0 : -toCents(e.amount)); // payments and reductions lower it, charges (negative) raise it
  before.forEach((e) => { balance += effect(e); });

  const rows = [];
  let debit = 0;
  let credit = 0;
  if (loan.release_date < from) {
    rows.push({ date: from, description: 'Opening balance', receipt_number: '', debit: null, credit: null, balance: peso(balance) });
  } else {
    debit += toCents(loan.total_payable);
    rows.push({
      date: loan.release_date,
      description: 'Loan released',
      receipt_number: '',
      debit: peso(toCents(loan.total_payable)),
      credit: null,
      balance: peso(balance),
    });
  }

  inRange.forEach((e) => {
    const cents = toCents(e.amount);
    let description;
    let d = null;
    let c = null;
    if (e.kind === 'payment') {
      description = `Payment, ${L.method(e.payment_method)}`;
      if (!e.is_void) { c = cents; }
    } else if (cents > 0) {
      description = `Reduction: ${e.reason}`;
      if (!e.is_void) { c = cents; }
    } else {
      description = `Charge: ${e.reason}`;
      if (!e.is_void) { d = -cents; }
    }
    if (e.is_void) description += ' (voided)';
    balance += effect(e);
    if (d) debit += d;
    if (c) credit += c;
    rows.push({
      date: e.event_date,
      description,
      receipt_number: e.receipt_number || '',
      debit: d ? peso(d) : null,
      credit: c ? peso(c) : null,
      balance: peso(balance),
    });
  });

  return { rows, debit, credit, closing: balance, hadActivity: inRange.length > 0 || loan.release_date >= from };
}

async function build(member, query) {
  await ensureGenerated();
  const today = await getToday();
  const { from, to } = readRange(query, today);

  const [payments, cutoffs, loans] = await Promise.all([
    statementModel.contributionPayments(member.id, from, to),
    statementModel.cutoffs(member.id, from, to),
    statementModel.loans(member.id, to),
  ]);
  const events = await statementModel.loanEvents(loans.map((l) => l.id), to);

  // ---- contributions
  const paymentRows = payments.map((p) => ({
    payment_date: p.payment_date,
    receipt_number: p.receipt_number || '',
    cutoff_date: p.cutoff_date,
    method: [L.method(p.payment_method), p.reference_number ? `ref ${p.reference_number}` : ''].filter(Boolean).join(', '),
    amount: peso(toCents(p.amount)),
    status: p.is_void ? 'Voided' : 'Valid',
  }));
  const paidCents = payments.filter((p) => !p.is_void).reduce((a, p) => a + toCents(p.amount), 0);

  let expected = 0;
  let paidForCutoffs = 0;
  const cutoffRows = cutoffs.map((c) => {
    const e = toCents(c.expected_amount);
    const p = toCents(c.paid);
    expected += e;
    paidForCutoffs += p;
    return {
      cutoff_date: c.cutoff_date, expected: peso(e), paid: peso(p), unpaid: peso(Math.max(0, e - p)), status: L.status(c.status),
    };
  });

  // ---- loans
  const loanSections = [];
  let released = 0;
  let loanPaid = 0;
  let outstanding = 0;
  loans.forEach((loan) => {
    const ledger = loanLedger(loan, events.filter((e) => String(e.loan_id) === String(loan.id)), from);
    outstanding += Math.max(0, ledger.closing);
    if (loan.release_date >= from) released += toCents(loan.principal_amount);
    loanPaid += events
      .filter((e) => String(e.loan_id) === String(loan.id) && e.kind === 'payment' && !e.is_void && e.event_date >= from)
      .reduce((a, e) => a + toCents(e.amount), 0);
    if (!ledger.hadActivity && ledger.closing <= 0) return; // finished before this period: leave it out
    loanSections.push({
      title: `Loan ${loan.loan_reference}`,
      note: `Released ${L.dateLabel(loan.release_date)}: principal ${formatPeso(loan.principal_amount)} + interest ${formatPeso(loan.interest_amount)} = ${formatPeso(loan.total_payable)} to pay. Voided items are listed but not counted.`,
      columns: [
        col('date', 'Date', 'date'), col('description', 'Description'), col('receipt_number', 'Receipt no.'),
        col('debit', 'Charged', 'money'), col('credit', 'Paid / reduced', 'money'), col('balance', 'Balance', 'money'),
      ],
      rows: ledger.rows,
      totals: { debit: peso(ledger.debit), credit: peso(ledger.credit), balance: peso(ledger.closing) },
    });
  });

  const sections = [
    {
      title: 'Summary',
      note: `Balances are as of ${L.dateLabel(to)}.`,
      columns: [col('item', 'Item'), col('amount', 'Amount', 'money')],
      rows: [
        { item: 'Contributions paid in this period', amount: peso(paidCents) },
        { item: `Contributions due for cutoffs in this period (${cutoffs.length})`, amount: peso(expected) },
        { item: 'Paid for those cutoffs', amount: peso(paidForCutoffs) },
        { item: 'Unpaid for those cutoffs', amount: peso(Math.max(0, expected - paidForCutoffs)) },
        { item: 'Loans released in this period (principal)', amount: peso(released) },
        { item: 'Loan payments in this period', amount: peso(loanPaid) },
        { item: 'Loan balance outstanding at the end of the period', amount: peso(outstanding) },
      ],
      totals: null,
    },
    {
      title: 'Contribution payments',
      note: 'Totals count valid payments only. Voided payments are shown but not counted.',
      columns: [
        col('payment_date', 'Date', 'date'), col('receipt_number', 'Receipt no.'), col('cutoff_date', 'For cutoff', 'date'),
        col('method', 'Method'), col('amount', 'Amount', 'money'), col('status', 'Status'),
      ],
      rows: paymentRows,
      totals: { amount: peso(paidCents) },
    },
    {
      title: 'Contribution cutoffs',
      note: 'Cutoffs that fell due in this period. "Paid" counts payments made up to the end date. Status is the current status.',
      columns: [
        col('cutoff_date', 'Cutoff', 'date'), col('expected', 'Expected', 'money'), col('paid', 'Paid', 'money'),
        col('unpaid', 'Unpaid', 'money'), col('status', 'Status'),
      ],
      rows: cutoffRows,
      totals: { expected: peso(expected), paid: peso(paidForCutoffs), unpaid: peso(Math.max(0, expected - paidForCutoffs)) },
    },
    ...loanSections,
  ];

  if (sections.some((s) => s.rows.length > MAX_ROWS)) {
    throw new AppError(
      `This statement has more than ${MAX_ROWS.toLocaleString('en-PH')} rows in one table. Please choose a shorter date range.`,
      400, 'TOO_MANY_ROWS'
    );
  }

  return {
    key: 'statement',
    brand: 'Amity Velora',
    brandColor: '#391c70',
    title: 'Statement of account',
    filterText: `${fullName(member)} (${member.member_number}) · ${L.dateLabel(from)} to ${L.dateLabel(to)}`,
    filters: { from, to, member_id: member.id },
    member: { id: member.id, member_number: member.member_number, name: fullName(member) },
    totals: {
      contributions_paid: peso(paidCents),
      loans_released: peso(released),
      loan_payments: peso(loanPaid),
      loan_balance: peso(outstanding),
    },
    generatedAt: new Date().toISOString(),
    sections,
  };
}

async function forMember(memberId, query) {
  const member = await memberModel.findById(memberId);
  if (!member) throw new AppError('Member not found.', 404, 'NOT_FOUND');
  return build(member, query);
}

// Members: always their own statement (the member comes from the login token).
async function forUser(userId, query) {
  const member = await memberModel.findByUserId(userId);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  return build(member, query);
}

module.exports = { forMember, forUser, loanLedger };
