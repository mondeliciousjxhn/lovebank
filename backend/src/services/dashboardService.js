const AppError = require('../utils/AppError');
const { getToday } = require('../utils/dbTime');
const { toCents, fromCents } = require('../utils/money');
const { cutoffDate, lastDayOfMonth } = require('../utils/dates');
const dashboardModel = require('../models/dashboardModel');
const memberModel = require('../models/memberModel');
const settingsModel = require('../models/settingsModel');
const loanService = require('./loanService');
const { ensureGenerated } = require('./contributionGenerationService');
const cycleService = require('./cycleService');
const advanceService = require('./advanceService');
const { decemberMonths } = require('./decemberService');

const pad = (n) => String(n).padStart(2, '0');

// First and last day of the Manila month that contains `today`.
function monthRange(today) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return {
    monthStart: `${year}-${pad(month)}-01`,
    monthEnd: `${year}-${pad(month)}-${pad(lastDayOfMonth(year, month))}`,
  };
}

// The next contribution due date on or after today: the 15th, or the last day of the month.
// December's cutoffs are due in an earlier month (Phase 16), so in December the next due
// date is 15 January.
function nextCutoff(today) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (month === 12) return { date: cutoffDate(year + 1, 1, 1), cutoffNumber: 1 };
  const first = cutoffDate(year, month, 1);
  if (today <= first) return { date: first, cutoffNumber: 1 };
  return { date: cutoffDate(year, month, 2), cutoffNumber: 2 };
}

// Money fields as 2-decimal strings everywhere.
const money = (value) => fromCents(toCents(value));
const moneyFields = (row, fields) => {
  const out = { ...row };
  fields.forEach((f) => { out[f] = money(row[f]); });
  return out;
};

async function staff() {
  await Promise.all([ensureGenerated(), loanService.ensureLoanStatuses()]);
  const today = await getToday();
  const range = monthRange(today);
  const [cards, trends, performance, contributionStatus, loanStatus, recent, cycle, behind] = await Promise.all([
    dashboardModel.staffCards(range),
    dashboardModel.monthlyTrends(today),
    dashboardModel.collectionPerformance(today),
    dashboardModel.contributionStatusBreakdown(today),
    dashboardModel.loanStatusBreakdown(),
    dashboardModel.recentActivity(),
    cycleService.summary(),
    dashboardModel.membersBehind(today),
  ]);
  return {
    today,
    month: range,
    cycle,
    cards: moneyFields(cards, [
      'contributions_collected', 'loans_released', 'outstanding_loans', 'repayments_collected',
      'cash_balance', 'contributions_this_month', 'loans_released_this_month',
    ]),
    charts: {
      monthly: trends.map((r) => moneyFields(r, ['contributions', 'loan_releases', 'loan_repayments', 'cash_on_hand'])),
      collectionPerformance: performance.map((r) => moneyFields(r, ['expected', 'actual'])),
      contributionStatus,
      loanStatus,
    },
    recent,
    // Phase 14: members with missed cutoffs or overdue loans, most owed first.
    behind: {
      total: behind.total,
      rows: behind.rows.map((r) => moneyFields(r, ['contribution_owed', 'loan_overdue_balance'])),
    },
  };
}

async function member(userId) {
  const profile = await memberModel.findByUserId(userId);
  if (!profile) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  await Promise.all([ensureGenerated(), loanService.ensureLoanStatuses()]);
  const today = await getToday();
  const range = monthRange(today);
  const headValue = (await settingsModel.getValue('head_value')) || '0';
  const perCutoffCents = profile.number_of_heads * toCents(headValue);

  const [cards, monthly, performance, statusBreakdown, balanceHistory, loanIds, cycleProgress] = await Promise.all([
    dashboardModel.memberCards(profile.id, range),
    dashboardModel.memberMonthlyContributions(profile.id, today),
    dashboardModel.collectionPerformance(today, profile.id),
    dashboardModel.contributionStatusBreakdown(today, profile.id),
    dashboardModel.memberLoanBalanceHistory(profile.id, today),
    dashboardModel.memberActiveLoanIds(profile.id),
    advanceService.progressForMember(profile),
  ]);

  const cutoff = nextCutoff(today);
  const cutoffRecord = await dashboardModel.memberCutoffOn(profile.id, cutoff.date);
  // In the month chosen for December, each due date has two cutoffs: that month's and December's.
  const decemberMonth = (await decemberMonths())(Number(cutoff.date.slice(0, 4)));
  const cutoffsDue = Number(cutoff.date.slice(5, 7)) === decemberMonth ? 2 : 1;
  // In December, 15 January is not open yet: an advance may have created only one of its records.
  const notCreated = cutoffRecord && today.slice(5, 7) === '12' ? Math.max(0, cutoffsDue - cutoffRecord.cutoffs) : 0;

  // Earliest unpaid instalment across the member's active loans.
  let nextInstallment = null;
  for (const id of loanIds) {
    const detail = await loanService.getDetail(id, { memberId: profile.id, includeLedger: false });
    const due = detail.schedule.nextDue;
    if (due && (!nextInstallment || due.due_date < nextInstallment.due_date)) {
      nextInstallment = { ...due, loan_id: id, loan_reference: detail.loan.loan_reference };
    }
  }

  return {
    today,
    member: {
      id: profile.id,
      member_number: profile.member_number,
      first_name: profile.first_name,
      middle_name: profile.middle_name,
      last_name: profile.last_name,
      number_of_heads: profile.number_of_heads,
      status: profile.status,
    },
    contribution: {
      headValue: money(headValue),
      perCutoff: fromCents(perCutoffCents),
      monthly: fromCents(perCutoffCents * 2),
    },
    cards: moneyFields(cards, [
      'total_contributed', 'contributed_this_month', 'total_loan_received', 'total_loan_paid', 'outstanding_balance',
    ]),
    nextCutoff: {
      date: cutoff.date,
      cutoff_number: cutoff.cutoffNumber,
      cutoffs_due: cutoffRecord ? cutoffRecord.cutoffs + notCreated : cutoffsDue,
      expected: cutoffRecord ? fromCents(toCents(cutoffRecord.expected_amount) + perCutoffCents * notCreated) : fromCents(perCutoffCents * cutoffsDue),
      paid: cutoffRecord ? money(cutoffRecord.actual_amount) : '0.00',
      status: cutoffRecord && notCreated && cutoffRecord.status === 'paid' ? 'partial' : cutoffRecord ? cutoffRecord.status : null,
    },
    nextInstallment,
    // Phase 14: how much of this cycle's contributions the member has paid (advance included).
    cycleProgress,
    charts: {
      monthly: monthly.map((r) => moneyFields(r, ['paid', 'expected', 'actual'])),
      collectionPerformance: performance.map((r) => moneyFields(r, ['expected', 'actual'])),
      contributionStatus: statusBreakdown,
      loanBalance: balanceHistory.map((r) => moneyFields(r, ['balance'])),
    },
  };
}

module.exports = { staff, member, monthRange, nextCutoff };
