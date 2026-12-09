// Each status has a colour AND a written label (never colour alone). The dot repeats the colour.
const GREEN = 'bg-emerald-50 text-emerald-800 ring-emerald-600/20 before:bg-emerald-500 dark:bg-emerald-900/30 dark:text-emerald-200 dark:ring-emerald-400/25';
const GREY = 'bg-slate-100 text-slate-700 ring-slate-500/20 before:bg-slate-400 dark:bg-slate-700/60 dark:text-slate-200 dark:ring-slate-400/20';
const AMBER = 'bg-gold-50 text-gold-800 ring-gold-600/25 before:bg-gold-500 dark:bg-gold-700/25 dark:text-gold-200 dark:ring-gold-300/25';
const SKY = 'bg-sky-50 text-sky-800 ring-sky-600/20 before:bg-sky-500 dark:bg-sky-900/30 dark:text-sky-200 dark:ring-sky-400/25';
const RED = 'bg-red-50 text-red-800 ring-red-600/20 before:bg-red-500 dark:bg-red-900/30 dark:text-red-200 dark:ring-red-400/25';
const VIOLET = 'bg-brand-50 text-brand-800 ring-brand-600/20 before:bg-brand-500 dark:bg-brand-900/50 dark:text-brand-200 dark:ring-brand-400/25';

const STYLES = {
  active: GREEN,
  inactive: GREY,
  paid: GREEN,
  partial: AMBER,
  pending: SKY,
  no_contribution: RED,
  // loans
  approved: SKY,
  released: VIOLET,
  partially_paid: AMBER,
  fully_paid: GREEN,
  overdue: RED,
  cancelled: GREY,
  // loan applications
  submitted: SKY,
  rejected: RED,
  withdrawn: GREY,
};

const LABELS = {
  active: 'Active',
  inactive: 'Inactive',
  paid: 'Paid',
  partial: 'Partial',
  pending: 'Pending',
  no_contribution: 'No Contribution',
  approved: 'Approved',
  released: 'Released',
  partially_paid: 'Partially Paid',
  fully_paid: 'Fully Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
  submitted: 'Waiting for review',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const statusLabel = (status) => LABELS[status] || status;

export default function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset before:h-1.5 before:w-1.5 before:rounded-full before:content-[''] ${
        STYLES[status] || STYLES.inactive
      }`}
    >
      {LABELS[status] || status}
    </span>
  );
}
