import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Play, CircleCheck, CircleAlert } from 'lucide-react';
import { listReports, runReport, exportReport } from '../../services/reportApi';
import { getErrorMessage } from '../../utils/errors';
import { todayManila, formatPeso } from '../../utils/format';
import { inputClass, primaryButton, cardClass } from '../../utils/styles';
import ReportSection from '../../components/reports/ReportSection.jsx';
import ExportButtons from '../../components/reports/ExportButtons.jsx';
import MemberPicker from '../../components/reports/MemberPicker.jsx';

const firstOfMonth = () => `${todayManila().slice(0, 8)}01`;

// Admin and Moderator: every report, with filters and PDF / Excel export.
export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState(null);
  const [key, setKey] = useState(params.get('report') || 'contributions-daily');
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayManila());
  const [member, setMember] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const def = catalog?.reports.find((r) => r.key === key);
  const has = (f) => def?.filters.includes(f);

  const filterParams = () => {
    const p = {};
    if (has('from') && from) p.from = from;
    if (has('to') && to) p.to = to;
    if (has('member') && member) p.member_id = member.id;
    return p;
  };

  const show = async () => {
    if (!def) return;
    if (def.requiresMember && !member) {
      setReport(null);
      setError('Please choose a member for this report.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      setReport(await runReport(key, filterParams()));
    } catch (err) {
      setReport(null);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    listReports().then(setCatalog).catch((err) => setError(getErrorMessage(err)));
  }, []);
  // Show the report as soon as one is picked.
  useEffect(() => { show(); }, [catalog, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (next) => {
    setKey(next);
    setReport(null);
    setParams({ report: next }, { replace: true });
  };

  if (!catalog) {
    return error
      ? <p className="text-sm text-red-600">{error}</p>
      : <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading reports…</p>;
  }
  const groups = [...new Set(catalog.reports.map((r) => r.group))];

  return (
    <div className="space-y-4">
      <h1 className="text-3xl">Reports</h1>

      <form className={`${cardClass} grid gap-3 md:grid-cols-2 xl:grid-cols-5`} onSubmit={(e) => { e.preventDefault(); show(); }}>
        <div className="xl:col-span-2">
          <label className="mb-1 block text-sm font-medium" htmlFor="report-key">Report</label>
          <select id="report-key" className={inputClass} value={key} onChange={(e) => pick(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {catalog.reports.filter((r) => r.group === g).map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}
              </optgroup>
            ))}
          </select>
          {def && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{def.description}</p>}
        </div>
        {has('from') && (
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="report-from">From</label>
            <input id="report-from" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
        )}
        {has('to') && (
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="report-to">To</label>
            <input id="report-to" type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        )}
        {has('member') && (
          <div className={has('from') ? '' : 'xl:col-span-2'}>
            <MemberPicker value={member} onChange={setMember} label={def.requiresMember ? 'Member (required)' : 'Member'} />
          </div>
        )}
        <div className="flex flex-wrap items-end justify-between gap-2 md:col-span-2 xl:col-span-5">
          <button type="submit" className={primaryButton} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Show report
          </button>
          <ExportButtons disabled={!report || report.truncated || loading} onExport={(format) => exportReport(key, filterParams(), format)} />
        </div>
      </form>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-200">{error}</p>}

      {report && (
        <div className="space-y-4" data-testid="report-result">
          <div>
            <h2 className="text-lg font-semibold">{report.title}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">{report.filterText}</p>
          </div>
          {report.truncated && (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
              This report has more than {report.maxRows.toLocaleString('en-PH')} rows, so only the first {report.maxRows.toLocaleString('en-PH')} are shown
              and it can&apos;t be exported. Please choose a shorter date range or one member.
            </p>
          )}
          {report.meta?.reconciliation && (
            <div data-testid="reconciliation" className={`flex items-start gap-2 rounded-lg p-3 text-sm ${report.meta.reconciliation === 'OK'
              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200'
              : 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200'}`}>
              {report.meta.reconciliation === 'OK' ? <CircleCheck className="h-5 w-5 shrink-0" /> : <CircleAlert className="h-5 w-5 shrink-0" />}
              <span>
                <strong>Reconciliation: {report.meta.reconciliation}.</strong>{' '}
                {report.meta.reconciliation === 'OK'
                  ? 'The cash ledger matches every valid payment, release and cash entry.'
                  : 'The cash ledger does not match the records. See the Difference column and contact the developer.'}
                {' '}Opening {formatPeso(report.meta.openingBalance)} → closing {formatPeso(report.meta.closingBalance)}.
              </span>
            </div>
          )}
          {report.sections.map((s) => <ReportSection key={`${report.generatedAt}-${s.title}`} section={s} />)}
        </div>
      )}
    </div>
  );
}
