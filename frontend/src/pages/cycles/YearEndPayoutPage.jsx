import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { getCyclePayouts, closeCycle, voidPayout, exportPayouts } from '../../services/cycleApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, formatDateTime, todayManila } from '../../utils/format';
import { primaryButton, secondaryButton } from '../../utils/styles';
import useAuth from '../../hooks/useAuth';
import Notice from '../../components/common/Notice.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import ReasonModal from '../../components/common/ReasonModal.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import ExportButtons from '../../components/reports/ExportButtons.jsx';
import VoucherButton from '../../components/cycles/VoucherButton.jsx';
import { SkeletonLines } from '../../components/common/Skeleton.jsx';

const th = 'px-3 py-3';
const td = 'px-3 py-2.5';
const num = 'text-right tabular-nums';

// Year-end payout (Admin and Moderator view; only an Admin closes a cycle or voids a voucher).
// Before closing it is a preview; after closing it lists the recorded payouts and vouchers.
export default function YearEndPayoutPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || Number(todayManila().slice(0, 4));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState('');
  const [voiding, setVoiding] = useState(null);

  const goTo = useCallback((y) => setParams({ year: String(y) }, { replace: true }), [setParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await getCyclePayouts(year);
      // Before the first cycle there is nothing to show: open the first cycle instead.
      if (d.cycle_year < d.first_cycle_year) { goTo(d.first_cycle_year); return; }
      setData(d);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [year, goTo]);

  useEffect(() => { load(); }, [load]);

  const doClose = async () => {
    setClosing(true);
    setCloseError('');
    try {
      const d = await closeCycle(year);
      setData(d);
      setConfirming(false);
      setNotice(d.message);
    } catch (err) {
      setCloseError(getErrorMessage(err));
    } finally {
      setClosing(false);
    }
  };

  if (error && !data) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-900/25 dark:text-red-200">{error}</p>;
  if (!data) return <SkeletonLines />;

  const f = data.figures;
  const t = data.totals;
  const closed = data.status === 'closed';
  const loansSettled = data.members.filter((m) => Number(m.loan_deduction) > 0).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl">Year-end Payout</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {data.cycle_year} cycle: {formatDate(f.start_date)} to {formatDate(f.end_date)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={secondaryButton} disabled={loading || year <= data.first_cycle_year}
            onClick={() => goTo(year - 1)} aria-label="Previous cycle">
            <ChevronLeft className="h-4 w-4" /> {year - 1}
          </button>
          <button type="button" className={secondaryButton} disabled={loading || year >= data.current_cycle_year}
            onClick={() => goTo(year + 1)} aria-label="Next cycle">
            {year + 1} <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <Notice message={notice} onClose={() => setNotice('')} />

      {closed ? (
        <p role="status" data-testid="cycle-status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
          <Lock className="h-4 w-4" /> Closed on {formatDateTime(data.closed_at)} by {data.closed_by_username}.
          The {data.cycle_year} contributions are locked. Download each member&apos;s voucher below.
        </p>
      ) : (
        <p role="status" data-testid="cycle-status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          Preview. The figures can still change until the cycle is closed.
          {data.close_blocker ? ` ${data.close_blocker}` : ' The cycle is ready to close.'}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Total Contributions" value={formatPeso(f.total_contributions)} />
        <SummaryCard label="Total Income Interest" value={formatPeso(f.total_interest)} />
        <SummaryCard label="Dividend per Head" value={formatPeso(f.dividend_per_head)} hint={`${f.total_heads} head(s)`} accent="brand" />
        {closed
          ? <SummaryCard label="Total Paid Out" value={formatPeso(t.net_payout)} hint={`After ${formatPeso(t.loan_deduction)} of loans`} />
          : <SummaryCard label="Payouts vs Cash on Hand" value={formatPeso(t.net_payout)}
              hint={`Cash on hand ${formatPeso(f.cash_on_hand)}`} accent={data.cash_enough ? 'gold' : 'red'} />}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-xs text-slate-500 dark:text-slate-400">
          Dividend per head = total income interest ÷ total heads. Dividend = dividend per head × the member&apos;s heads
          (heads on their last cutoff of the cycle). Payout = contributed + dividend − what the member still owes on loans.
          The loan balance is settled from the payout.
        </p>
        <div className="flex flex-wrap items-start gap-2">
          <ExportButtons onExport={(format) => exportPayouts(year, format)} />
          {isAdmin && !closed && (
            <button type="button" className={primaryButton} disabled={!data.can_close} onClick={() => setConfirming(true)}>
              <Lock className="h-4 w-4" /> Close cycle
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                {closed && <th className={th}>Voucher</th>}
                <th className={th}>Member</th><th className={`${th} ${num}`}>Heads</th>
                <th className={`${th} ${num}`}>Contributed</th><th className={`${th} ${num}`}>Dividend</th>
                <th className={`${th} ${num}`}>Loan deducted</th><th className={`${th} ${num}`}>Payout</th>
                <th className={`${th} ${num}`}>Loan left</th>
                {closed && isAdmin && <th className={th} />}
              </tr>
            </thead>
            <tbody>
              {data.members.length === 0 ? (
                <tr><td colSpan={9} className="p-6 text-center text-slate-500 dark:text-slate-400">No contribution records in this cycle.</td></tr>
              ) : data.members.map((m) => (
                <tr key={m.member_id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${m.is_void ? 'opacity-60' : ''}`}>
                  {closed && <td className={td}><VoucherButton payout={m} />{m.is_void && <span className="ml-1 text-xs font-semibold text-red-600">VOID</span>}</td>}
                  <td className={td}>
                    <Link to={`/members/${m.member_id}`} className="text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{m.member_name}</Link>
                    <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{m.member_number}</p>
                  </td>
                  <td className={`${td} ${num}`}>{m.heads}</td>
                  <td className={`${td} ${num}`}>{formatPeso(m.contributed)}</td>
                  <td className={`${td} ${num}`}>{formatPeso(m.interest_share)}</td>
                  <td className={`${td} ${num}`}>{Number(m.loan_deduction) > 0 ? `− ${formatPeso(m.loan_deduction)}` : '—'}</td>
                  <td className={`${td} ${num} font-semibold`}>{formatPeso(m.net_payout)}</td>
                  <td className={`${td} ${num} ${Number(m.loan_left) > 0 ? 'text-red-600' : ''}`}>{Number(m.loan_left) > 0 ? formatPeso(m.loan_left) : '—'}</td>
                  {closed && isAdmin && (
                    <td className={`${td} text-right`}>
                      {!m.is_void && (
                        <button type="button" className="text-sm font-medium text-red-600 hover:underline"
                          aria-label={`Void voucher ${m.voucher_number}`} onClick={() => setVoiding(m)}>Void</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {data.members.length > 0 && (
              <tfoot className="border-t-2 border-slate-200 font-semibold dark:border-slate-600">
                <tr>
                  {closed && <td className={td} />}
                  <td className={td}>Total{closed ? ' (not voided)' : ''}</td>
                  <td className={`${td} ${num}`}>{t.heads}</td>
                  <td className={`${td} ${num}`}>{formatPeso(t.contributed)}</td>
                  <td className={`${td} ${num}`}>{formatPeso(t.interest_share)}</td>
                  <td className={`${td} ${num}`}>{formatPeso(t.loan_deduction)}</td>
                  <td className={`${td} ${num}`} data-testid="total-payout">{formatPeso(t.net_payout)}</td>
                  <td className={`${td} ${num}`}>{formatPeso(t.loan_left)}</td>
                  {closed && isAdmin && <td className={td} />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title={`Close the ${data.cycle_year} cycle`}
        message={`This pays out ${formatPeso(t.net_payout)} from cash to ${data.members.filter((m) => Number(m.contributed) + Number(m.interest_share) > 0).length} member(s), settles ${formatPeso(t.loan_deduction)} of loans from ${loansSettled} member(s)' payouts, issues the vouchers, and locks the ${data.cycle_year} contributions. This cannot be undone.`}
        confirmLabel="Close cycle"
        danger
        loading={closing}
        error={closeError}
        onConfirm={doClose}
        onCancel={() => { setConfirming(false); setCloseError(''); }}
      />
      {voiding && (
        <ReasonModal title={`Void voucher ${voiding.voucher_number}`} confirmLabel="Void voucher"
          message={`${voiding.member_name}: ${formatPeso(voiding.net_payout)} goes back into the cash ledger. The loan settlement (${formatPeso(voiding.loan_deduction)}) stays. This cannot be undone.`}
          onClose={() => setVoiding(null)}
          onSubmit={async (reason) => {
            const d = await voidPayout(voiding.id, reason);
            setVoiding(null);
            setData(d);
            setNotice(d.message);
          }} />
      )}
    </div>
  );
}
