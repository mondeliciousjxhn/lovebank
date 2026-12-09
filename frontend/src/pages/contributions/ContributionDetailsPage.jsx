import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Wallet, Ban, Undo2 } from 'lucide-react';
import { getContribution, clearNoContributionMark } from '../../services/contributionApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, formatDateTime, fullName, periodLabel, METHOD_LABELS } from '../../utils/format';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import RecordPaymentModal from '../../components/contributions/RecordPaymentModal.jsx';
import VoidPaymentModal from '../../components/contributions/VoidPaymentModal.jsx';
import MarkNoContributionModal from '../../components/contributions/MarkNoContributionModal.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';
import ReceiptButton from '../../components/documents/ReceiptButton.jsx';

const actionButton =
  'inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700';

export default function ContributionDetailsPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null); // 'pay' | 'mark' | { void: payment }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await getContribution(id));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const finish = (message) => (updated) => {
    setModal(null);
    setNotice(message);
    setDetail(updated);
  };

  const clearMark = async () => {
    setBusy(true);
    try {
      setDetail(await clearNoContributionMark(id));
      setNotice('The No Contribution mark was cleared.');
    } catch (err) {
      setNotice(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !detail) {
    return (
      <div className="space-y-3">
        <p className="text-red-600">{error || 'Record not found.'}</p>
        <Link to="/contributions" className="text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">Back to monitoring</Link>
      </div>
    );
  }

  const { contribution: c, payments } = detail;
  const hasBalance = Number(c.balance) > 0;
  const canMark = Number(c.actual_amount) === 0 && !c.status_overridden;

  return (
    <div className="space-y-6">
      <Link to="/contributions" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to monitoring
      </Link>

      {notice && (
        <div className="flex items-start justify-between gap-3 av-toast rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-200">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss" className="font-bold">×</button>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl">{periodLabel(c)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Link to={`/members/${c.member_id}`} className="font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">
              {fullName(c)}
            </Link>
            <span className="font-mono">{c.member_number}</span>
            <StatusBadge status={c.status} />
            {c.paid_late && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Paid late</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasBalance && (
            <button className={`${actionButton} bg-brand-800 text-white hover:bg-brand-900 dark:bg-brand-600 dark:hover:bg-brand-500 dark:border-brand-600`} onClick={() => setModal('pay')}>
              <Wallet className="h-4 w-4" /> Record payment
            </button>
          )}
          {canMark && (
            <button className={actionButton} onClick={() => setModal('mark')}>
              <Ban className="h-4 w-4" /> Mark No Contribution
            </button>
          )}
          {c.status_overridden && (
            <button className={actionButton} onClick={clearMark} disabled={busy}>
              <Undo2 className="h-4 w-4" /> Clear mark
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Expected</p>
          <p className="mt-1 text-xl font-bold">{formatPeso(c.expected_amount)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {c.number_of_heads_snapshot} {c.number_of_heads_snapshot === 1 ? 'Head' : 'Heads'} × {formatPeso(c.head_value_snapshot)}
          </p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Paid</p>
          <p className="mt-1 text-xl font-bold">{formatPeso(c.actual_amount)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Last payment: {formatDate(c.last_payment_date)}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow dark:bg-slate-800">
          <p className="text-xs uppercase text-slate-500 dark:text-slate-400">Balance</p>
          <p className="mt-1 text-xl font-bold">{formatPeso(c.balance)}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Original cutoff: {formatDate(c.cutoff_date)}
            {c.due_date && c.due_date !== c.cutoff_date && <> · due {formatDate(c.due_date)}</>}
          </p>
        </div>
      </div>

      {c.remarks && (
        <p className="rounded-xl bg-white p-4 text-sm shadow dark:bg-slate-800">
          <span className="font-semibold">Remarks: </span>{c.remarks}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Payments</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-6 py-2">Paid on</th>
                <th className="px-6 py-2">Amount</th>
                <th className="px-6 py-2">Method</th>
                <th className="px-6 py-2">Reference</th>
                <th className="px-6 py-2">Receipt</th>
                <th className="px-6 py-2">Recorded by</th>
                <th className="px-6 py-2">Status</th>
                <th className="px-6 py-2" />
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr><td colSpan={8} className="px-6 py-4 text-slate-500 dark:text-slate-400">No payments recorded yet.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${p.is_void ? 'opacity-60' : ''}`}>
                    <td className="px-6 py-2">
                      {formatDate(p.payment_date)}
                      {p.is_late && !p.is_void && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Late</span>}
                    </td>
                    <td className={`px-6 py-2 font-semibold ${p.is_void ? 'line-through' : ''}`}>{formatPeso(p.amount)}</td>
                    <td className="px-6 py-2">{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                    <td className="px-6 py-2">{p.reference_number || '—'}</td>
                    <td className="px-6 py-2"><ReceiptButton kind="contribution" payment={p} /></td>
                    <td className="px-6 py-2">{p.recorded_by_username}</td>
                    <td className="px-6 py-2">
                      {p.is_void ? (
                        <span className="text-xs text-red-600">
                          Voided by {p.voided_by_username} on {formatDateTime(p.voided_at)}: {p.void_reason}
                        </span>
                      ) : (
                        <span className="text-xs text-emerald-700 dark:text-emerald-400">Valid</span>
                      )}
                    </td>
                    <td className="px-6 py-2 text-right">
                      {!p.is_void && (
                        <button onClick={() => setModal({ void: p })} className="text-xs font-medium text-red-600 hover:underline">
                          Void
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modal === 'pay' && (
        <RecordPaymentModal contribution={c} onClose={() => setModal(null)}
          onSaved={(updated) => finish('Payment recorded.')(updated)} />
      )}
      {modal === 'mark' && (
        <MarkNoContributionModal contribution={c} onClose={() => setModal(null)}
          onSaved={finish('Marked as No Contribution.')} />
      )}
      {modal && modal.void && (
        <VoidPaymentModal payment={modal.void} onClose={() => setModal(null)}
          onVoided={finish('Payment voided. The cash ledger was reversed.')} />
      )}
    </div>
  );
}
