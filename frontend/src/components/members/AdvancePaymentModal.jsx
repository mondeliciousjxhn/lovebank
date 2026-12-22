import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import ReceiptButton from '../documents/ReceiptButton.jsx';
import CycleProgress from '../contributions/CycleProgress.jsx';
import { getAdvanceSummary, recordAdvance } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, fullName, todayManila, METHOD_LABELS, PAYMENT_METHODS } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';

// Phase 14: pay ahead for the current cycle. The amount is split over the next cutoffs, or
// (Phase 18) pays only December's two cutoffs, in whichever month the member chooses.
export default function AdvancePaymentModal({ member, onClose, onSaved }) {
  const [summary, setSummary] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [payFor, setPayFor] = useState('next');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayManila());
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    getAdvanceSummary(member.id).then(setSummary).catch((err) => setLoadError(getErrorMessage(err)));
  }, [member.id]);

  const forDecember = payFor === 'december';
  const maxNow = summary ? (forDecember ? summary.december.max_advance : summary.max_advance) : '0.00';
  const choose = (value) => {
    setPayFor(value);
    setAmount(value === 'december' ? summary.december.max_advance : '');
  };
  const perCutoff = summary ? Number(summary.per_cutoff) : 0;
  const cutoffsCovered = perCutoff > 0 && Number(amount) > 0 ? Number(amount) / perCutoff : 0;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      setResult(await recordAdvance(member.id, {
        amount: String(amount).trim(), payment_date: paymentDate, payment_method: method, reference_number: reference, remarks, pay_for: payFor,
      }));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';
  const cancel = 'rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700';

  if (result) {
    return (
      <Modal open title="Advance payment recorded" onClose={() => onSaved(result.message)}>
        <div className="space-y-3 text-sm">
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">{result.message}</p>
          <table className="w-full text-left" aria-label="Cutoffs paid">
            <thead className="text-xs uppercase text-slate-500 dark:text-slate-400">
              <tr><th className="py-1">Cutoff</th><th className="py-1 text-right">Amount</th><th className="py-1 pl-4">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {result.allocations.map((a) => (
                <tr key={a.payment_id}>
                  <td className="py-1">{formatDate(a.cutoff_date)}</td>
                  <td className="py-1 text-right tabular">{formatPeso(a.amount)}</td>
                  <td className="py-1 pl-4">{a.status === 'paid' ? 'Paid' : 'Partly paid'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="flex flex-wrap items-center gap-x-1">
            One receipt for all of it:
            {/* Any payment of the advance opens the advance's receipt. */}
            <ReceiptButton kind="contribution" payment={{ id: result.allocations[0].payment_id, receipt_number: result.receipt_number }} />
          </p>
          <div className="flex justify-end pt-2">
            <button type="button" className={primaryButton} onClick={() => onSaved(result.message)}>Done</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open title="Record advance payment" onClose={onClose}>
      {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{loadError}</p>}
      {!summary && !loadError && <p className="text-sm text-slate-500">Loading…</p>}
      {summary && (
        <form onSubmit={handleSubmit} className="space-y-3">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900">
            <p className="font-semibold">{fullName(member)} <span className="font-mono text-xs font-normal">({member.member_number})</span></p>
            <CycleProgress progress={summary} today={todayManila()} />
            <p>
              {summary.heads} Head(s) × {formatPeso(Number(summary.per_cutoff) / summary.heads)} × {summary.cutoffs} cutoffs ={' '}
              <span className="font-semibold">{formatPeso(summary.cycle_total)}</span> for the cycle.
            </p>
            <p data-testid="advance-max">
              Most that can be paid in advance now: <span className="font-semibold">{formatPeso(maxNow)}</span>
            </p>
            <p data-testid="december-paid">
              December contribution: <span className="font-semibold">{formatPeso(summary.december.paid)}</span> of {formatPeso(summary.december.total)} paid
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {forDecember
                ? 'The amount pays only the two December cutoffs, with one receipt. '
                : 'The amount pays the next cutoffs that are not yet due, earliest first, with one receipt for all of them. '}
              Cutoffs already past due are not covered: record those with the normal payment.
            </p>
          </div>

          {summary.cycle_closed || Number(summary.max_advance) <= 0 ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
              {summary.cycle_closed ? `The ${summary.cycle_year} cycle is closed.` : 'All remaining cutoffs of this cycle are already paid.'}
            </p>
          ) : (
            <>
              <div>
                <label className={label} htmlFor="adv-for">This payment is for</label>
                <select id="adv-for" className={inputClass} value={payFor} onChange={(e) => choose(e.target.value)}>
                  <option value="next">Next cutoffs</option>
                  <option value="december" disabled={Number(summary.december.max_advance) <= 0}>
                    December contribution{Number(summary.december.max_advance) <= 0 ? ' (nothing left to pay early)' : ''}
                  </option>
                </select>
              </div>
              <div>
                <label className={label} htmlFor="adv-amount">Amount received (₱)</label>
                <div className="flex gap-2">
                  <input id="adv-amount" inputMode="decimal" className={inputClass} value={amount}
                    onChange={(e) => setAmount(e.target.value)} required />
                  <button type="button" onClick={() => setAmount(maxNow)}
                    className="whitespace-nowrap rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700">
                    {forDecember ? 'All of December' : 'Whole cycle'}
                  </button>
                </div>
                {cutoffsCovered > 0 && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Covers about {Math.floor(cutoffsCovered)} cutoff(s){cutoffsCovered % 1 ? ' and part of the next' : ''}.
                  </p>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={label} htmlFor="adv-date">Actual payment date</label>
                  <input id="adv-date" type="date" className={inputClass} value={paymentDate}
                    max={todayManila()} onChange={(e) => setPaymentDate(e.target.value)} required />
                </div>
                <div>
                  <label className={label} htmlFor="adv-method">Payment method</label>
                  <select id="adv-method" className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((value) => <option key={value} value={value}>{METHOD_LABELS[value]}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className={label} htmlFor="adv-ref">Reference number (optional)</label>
                <input id="adv-ref" className={inputClass} value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} />
              </div>
              <div>
                <label className={label} htmlFor="adv-remarks">Remarks (optional)</label>
                <input id="adv-remarks" className={inputClass} value={remarks} maxLength={500} onChange={(e) => setRemarks(e.target.value)} />
              </div>
            </>
          )}

          {summary.advances.length > 0 && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              <p className="font-medium">Earlier advance payments this cycle</p>
              <ul className="mt-1 space-y-0.5">
                {summary.advances.map((a) => (
                  <li key={a.id}>
                    {formatDate(a.payment_date)} · {formatPeso(a.amount)} · {a.cutoffs} cutoff(s)
                    {Number(a.still_valid) < Number(a.amount) && ` · ${formatPeso(Number(a.amount) - Number(a.still_valid))} voided`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={cancel}>Cancel</button>
            {!summary.cycle_closed && Number(summary.max_advance) > 0 && (
              <button type="submit" className={primaryButton} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save advance payment
              </button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
