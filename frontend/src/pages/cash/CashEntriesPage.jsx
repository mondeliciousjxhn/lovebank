import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getCashSummary, listCashEntries, createCashEntry, voidCashEntry } from '../../services/cashApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, todayManila } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';
import Notice from '../../components/common/Notice.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';

const TYPE_LABELS = {
  contribution_in: 'Contributions collected',
  loan_repayment_in: 'Loan repayments',
  loan_release_out: 'Loans released',
  manual_in: 'Manual cash in',
  manual_out: 'Manual cash out',
  payout_out: 'Year-end payout',
};

export default function CashEntriesPage() {
  const [summary, setSummary] = useState(null);
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [voiding, setVoiding] = useState(null);
  const [form, setForm] = useState({ direction: 'in', amount: '', entry_date: todayManila(), reason: '' });

  const load = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([getCashSummary(), listCashEntries({ page, limit: 15 })]);
      setSummary(s);
      setData(list);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      await createCashEntry({ ...form, amount: form.amount.trim(), reason: form.reason.trim() });
      setNotice(form.direction === 'in' ? 'Cash in recorded.' : 'Cash out recorded.');
      setForm({ direction: 'in', amount: '', entry_date: todayManila(), reason: '' });
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (error) return <p className="text-red-600">{error}</p>;
  if (!summary || !data) return <PageSkeleton />;

  const label = 'mb-1 block text-sm font-medium';
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-3xl">Cash Ledger</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          The cash balance comes only from the ledger: money in minus money out, including reversals.
        </p>
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <SummaryCard label="Cash balance" value={<span data-testid="cash-balance">{formatPeso(summary.balance)}</span>} tone="text-emerald-700 dark:text-emerald-400" />
        {Object.entries(TYPE_LABELS).map(([key, text]) => (
          <SummaryCard key={key} label={text} value={formatPeso(summary.byType[key])} />
        ))}
      </div>

      <section className="rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        <h2 className="mb-1 font-semibold">Manual cash entry</h2>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          Use this for the opening balance, or for money that is not a contribution or a loan (for example bank interest or an expense).
          Entries cannot be edited. To correct one, void it and enter it again.
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{formError}</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={label} htmlFor="ce-direction">Type</label>
              <select id="ce-direction" className={inputClass} value={form.direction} onChange={set('direction')}>
                <option value="in">Cash in</option>
                <option value="out">Cash out</option>
              </select>
            </div>
            <div>
              <label className={label} htmlFor="ce-amount">Amount (₱)</label>
              <input id="ce-amount" inputMode="decimal" className={inputClass} value={form.amount} onChange={set('amount')} required />
            </div>
            <div>
              <label className={label} htmlFor="ce-date">Date</label>
              <input id="ce-date" type="date" className={inputClass} value={form.entry_date} max={todayManila()} onChange={set('entry_date')} required />
            </div>
          </div>
          <div>
            <label className={label} htmlFor="ce-reason">Reason (required)</label>
            <input id="ce-reason" className={inputClass} value={form.reason} minLength={3} maxLength={300} onChange={set('reason')} required placeholder="e.g. Opening balance" />
          </div>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save entry
          </button>
        </form>
      </section>

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Manual entries</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr><th className="px-6 py-2">Date</th><th className="px-6 py-2">Type</th><th className="px-6 py-2">Amount</th><th className="px-6 py-2">Reason</th><th className="px-6 py-2">By</th><th className="px-6 py-2" /></tr>
            </thead>
            <tbody>
              {data.entries.length === 0 ? (
                <tr><td colSpan={6} className="px-6 py-4 text-slate-500 dark:text-slate-400">No manual entries yet.</td></tr>
              ) : data.entries.map((e) => (
                <tr key={e.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${e.is_void ? 'opacity-60' : ''}`}>
                  <td className="px-6 py-2">{formatDate(e.entry_date)}</td>
                  <td className={`px-6 py-2 font-medium ${e.direction === 'in' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}`}>{e.direction === 'in' ? 'Cash in' : 'Cash out'}</td>
                  <td className={`px-6 py-2 font-semibold ${e.is_void ? 'line-through' : ''}`}>{formatPeso(e.amount)}</td>
                  <td className="px-6 py-2">{e.reason}</td>
                  <td className="px-6 py-2">{e.recorded_by_username}</td>
                  <td className="px-6 py-2 text-right">
                    {e.is_void
                      ? <span className="text-xs text-red-600">Voided: {e.void_reason}</span>
                      : <button className="text-sm text-red-600 hover:underline" onClick={() => setVoiding(e)}>Void</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages}
          total={data.pagination.total} limit={data.pagination.limit} onPageChange={setPage} />
      </section>

      {voiding && (
        <ReasonModal title="Void cash entry" confirmLabel="Void entry"
          message={`Void the ${voiding.direction === 'in' ? 'cash in' : 'cash out'} of ${formatPeso(voiding.amount)}? A reversing ledger row is added today.`}
          onClose={() => setVoiding(null)}
          onSubmit={async (reason) => {
            await voidCashEntry(voiding.id, reason);
            setVoiding(null);
            setNotice('Entry voided.');
            await load();
          }} />
      )}
    </div>
  );
}
