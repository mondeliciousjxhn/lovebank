// AMITY VELORA shared control styles. Pages use these strings, so changing them here restyles
// every form and button in the app at once.

const control =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-[0_1px_0_rgb(37_16_71/0.03)] outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-brand-600 focus:ring-4 focus:ring-gold-300/35 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 aria-[invalid=true]:border-red-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-500 dark:focus:border-brand-400 dark:disabled:bg-slate-800';

export const inputClass = control;

const buttonBase =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold tracking-[0.01em] transition duration-150 select-none disabled:cursor-not-allowed disabled:opacity-55 active:translate-y-px';

export const primaryButton =
  `${buttonBase} bg-brand-800 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(37_16_71/0.3)] hover:bg-brand-900 dark:bg-brand-600 dark:hover:bg-brand-500`;

export const secondaryButton =
  `${buttonBase} border border-slate-300 bg-white font-medium text-slate-800 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 dark:border-slate-600 dark:bg-transparent dark:text-slate-100 dark:hover:border-brand-400 dark:hover:bg-slate-700`;

export const dangerButton =
  `${buttonBase} bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500`;

export const ghostButton =
  `${buttonBase} font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700`;

export const cardClass = 'rounded-2xl bg-white p-5 shadow dark:bg-slate-800';

export const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200';

export const linkClass =
  'font-medium text-brand-600 underline-offset-4 transition hover:text-brand-800 hover:underline dark:text-brand-300 dark:hover:text-brand-200';
