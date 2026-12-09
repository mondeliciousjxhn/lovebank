import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getLoanQuote } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, interestLabel } from '../../utils/format';

const AMOUNT = /^\d+(\.\d{1,2})?$/;

// Asks the server for the exact interest, total and instalments (no maths in the browser).
export default function QuotePreview({ principal, termMonths, interestMethod, interestRate, startDate, showSchedule = true }) {
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const amount = String(principal || '').trim();
    const term = Number(termMonths);
    if (!AMOUNT.test(amount) || Number(amount) <= 0 || !Number.isInteger(term) || term < 1) {
      setQuote(null);
      setError('');
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      getLoanQuote({
        principal: amount,
        term_months: term,
        interest_method: interestMethod || undefined,
        interest_rate: interestRate === '' || interestRate === undefined ? undefined : interestRate,
        start_date: startDate || undefined,
      })
        .then((q) => { if (!cancelled) { setQuote(q); setError(''); } })
        .catch((err) => { if (!cancelled) { setQuote(null); setError(getErrorMessage(err)); } })
        .finally(() => !cancelled && setLoading(false));
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [principal, termMonths, interestMethod, interestRate, startDate]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!quote) {
    return loading ? <Loader2 className="h-5 w-5 animate-spin text-brand-600 dark:text-brand-300" /> : (
      <p className="text-sm text-slate-500 dark:text-slate-400">Enter an amount and a term to see the interest and instalments.</p>
    );
  }

  return (
    <div className="space-y-3" data-testid="quote-preview">
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs uppercase text-slate-500 dark:text-slate-400">Interest</dt><dd className="font-semibold">{formatPeso(quote.interest)}</dd><dd className="text-xs text-slate-500 dark:text-slate-400">{interestLabel(quote.method, quote.rate)}</dd></div>
        <div><dt className="text-xs uppercase text-slate-500 dark:text-slate-400">Total to repay</dt><dd className="font-semibold" data-testid="quote-total">{formatPeso(quote.total)}</dd></div>
        <div><dt className="text-xs uppercase text-slate-500 dark:text-slate-400">Monthly</dt><dd className="font-semibold">{formatPeso(quote.monthlyAmount)}</dd><dd className="text-xs text-slate-500 dark:text-slate-400">× {quote.termMonths} months</dd></div>
        <div><dt className="text-xs uppercase text-slate-500 dark:text-slate-400">Last due date</dt><dd className="font-semibold">{formatDate(quote.dueDate)}</dd></div>
      </dl>
      {showSchedule && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-brand-600 dark:text-brand-300">Show instalments</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {quote.installments.map((i) => (
              <li key={i.installment_number} className="flex justify-between rounded bg-slate-50 px-2 py-1 dark:bg-slate-900">
                <span>#{i.installment_number} · {formatDate(i.due_date)}</span>
                <span className="font-medium">{formatPeso(i.amount_due)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
