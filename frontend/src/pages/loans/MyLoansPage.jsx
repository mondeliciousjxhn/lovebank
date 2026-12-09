import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { listMyLoans, listMyLoanPayments, listMyApplications, withdrawApplication } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, formatDate, formatDateTime, METHOD_LABELS } from '../../utils/format';
import { primaryButton } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import SummaryCard from '../../components/common/SummaryCard.jsx';
import Notice from '../../components/common/Notice.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';

const TABS = [
  { key: 'active', label: 'Active Loans' },
  { key: 'history', label: 'Loan History' },
  { key: 'payments', label: 'Loan Payments' },
  { key: 'applications', label: 'My Applications' },
];
const ACTIVE = ['pending', 'approved', 'released', 'partially_paid', 'overdue'];

const th = 'px-4 py-3';
const td = 'px-4 py-3';

export default function MyLoansPage() {
  const location = useLocation();
  const [tab, setTab] = useState(location.state?.tab || 'active');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [loans, setLoans] = useState(null);
  const [payments, setPayments] = useState(null);
  const [applications, setApplications] = useState(null);
  const [error, setError] = useState('');
  const [withdrawing, setWithdrawing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const loadAll = () =>
    Promise.all([
      listMyLoans({ limit: 100 }),
      listMyLoanPayments({ limit: 100, include_void: 'true' }),
      listMyApplications({ limit: 50 }),
    ])
      .then(([l, p, a]) => { setLoans(l); setPayments(p); setApplications(a); setError(''); })
      .catch((err) => setError(getErrorMessage(err)));

  useEffect(() => { loadAll(); }, []);

  const confirmWithdraw = async () => {
    setBusy(true);
    setDialogError('');
    try {
      await withdrawApplication(withdrawing.id);
      setWithdrawing(null);
      setNotice('Application withdrawn.');
      await loadAll();
    } catch (err) {
      setDialogError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-red-600">{error}</p>;
  if (!loans) return <PageSkeleton />;

  const active = loans.loans.filter((l) => ACTIVE.includes(l.status));
  const history = loans.loans.filter((l) => !ACTIVE.includes(l.status));
  const hasOpenApplication = applications?.applications.some((a) => a.status === 'submitted');

  const loanTable = (rows, empty) => (
    <table className="w-full text-left text-sm">
      <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <tr><th className={th}>Reference</th><th className={th}>Loan date</th><th className={th}>Amount</th><th className={th}>Total</th><th className={th}>Paid</th><th className={th}>Balance</th><th className={th}>Last due</th><th className={th}>Status</th></tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr><td colSpan={8} className="p-6 text-center text-slate-500 dark:text-slate-400">{empty}</td></tr>
        ) : rows.map((l) => (
          <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
            <td className={td}><Link to={`/my/loans/${l.id}`} className="font-mono text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{l.loan_reference}</Link></td>
            <td className={td}>{formatDate(l.loan_date)}</td>
            <td className={td}>{formatPeso(l.principal_amount)}</td>
            <td className={td}>{formatPeso(l.total_payable)}</td>
            <td className={td}>{formatPeso(l.amount_paid)}</td>
            <td className={`${td} font-semibold`}>{l.status === 'cancelled' ? '—' : formatPeso(l.balance)}</td>
            <td className={td}>{formatDate(l.due_date)}</td>
            <td className={td}><StatusBadge status={l.status} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl">My Loans</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Your loans, payments and loan applications.</p>
        </div>
        {!hasOpenApplication && (
          <Link to="/my/loans/apply" className={primaryButton}><Plus className="h-4 w-4" /> Apply for a loan</Link>
        )}
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard label="Outstanding balance" value={formatPeso(loans.summary.total_outstanding)} />
        <SummaryCard label="Total received" value={formatPeso(loans.summary.total_released)} />
        <SummaryCard label="Total repaid" value={formatPeso(loans.summary.total_repaid)} />
        <SummaryCard label="Overdue loans" value={loans.summary.overdue} tone={loans.summary.overdue ? 'text-red-600' : ''} />
      </div>

      <div role="tablist" className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-700">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.key ? 'border-gold-300 text-brand-800 dark:text-white' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <div className="overflow-x-auto">
          {tab === 'active' && loanTable(active, 'You have no active loans.')}
          {tab === 'history' && loanTable(history, 'No finished or cancelled loans yet.')}
          {tab === 'payments' && (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <tr><th className={th}>Paid on</th><th className={th}>Loan</th><th className={th}>Amount</th><th className={th}>Method</th><th className={th}>Reference</th></tr>
              </thead>
              <tbody>
                {payments.payments.length === 0 ? (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500 dark:text-slate-400">No loan payments yet.</td></tr>
                ) : payments.payments.map((p) => (
                  <tr key={p.id} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${p.is_void ? 'opacity-60' : ''}`}>
                    <td className={td}>{formatDate(p.payment_date)}{p.is_void && <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700 dark:bg-red-900/30 dark:text-red-300">Voided</span>}</td>
                    <td className={td}><Link to={`/my/loans/${p.loan_id}`} className="font-mono text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{p.loan_reference}</Link></td>
                    <td className={`${td} font-semibold ${p.is_void ? 'line-through' : ''}`}>{formatPeso(p.amount)}</td>
                    <td className={td}>{METHOD_LABELS[p.payment_method] || p.payment_method}</td>
                    <td className={td}>{p.reference_number || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'applications' && (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <tr><th className={th}>Sent</th><th className={th}>Amount</th><th className={th}>Term</th><th className={th}>Purpose</th><th className={th}>Status</th><th className={th} /></tr>
              </thead>
              <tbody>
                {applications.applications.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500 dark:text-slate-400">You have not applied for a loan yet.</td></tr>
                ) : applications.applications.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                    <td className={td}>{formatDateTime(a.created_at)}</td>
                    <td className={`${td} font-semibold`}>{formatPeso(a.requested_amount)}</td>
                    <td className={td}>{a.term_months} months</td>
                    <td className={td}>{a.purpose}</td>
                    <td className={td}>
                      <StatusBadge status={a.status} />
                      {a.review_note && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{a.review_note}</p>}
                      {a.loan_id && <Link to={`/my/loans/${a.loan_id}`} className="block text-xs text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">{a.loan_reference}</Link>}
                    </td>
                    <td className={`${td} text-right`}>
                      {a.status === 'submitted' && (
                        <button className="text-sm text-red-600 hover:underline" onClick={() => setWithdrawing(a)}>Withdraw</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(withdrawing)}
        title="Withdraw application?"
        message={withdrawing ? `Your request for ${formatPeso(withdrawing.requested_amount)} will be withdrawn. You can apply again later.` : ''}
        confirmLabel="Withdraw"
        danger
        loading={busy}
        error={dialogError}
        onConfirm={confirmWithdraw}
        onCancel={() => { setWithdrawing(null); setDialogError(''); }}
      />
    </div>
  );
}
