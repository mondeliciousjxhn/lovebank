import { useEffect, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { getMyTransactions, exportMyTransactions } from '../../services/reportApi';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, primaryButton, cardClass } from '../../utils/styles';
import ReportSection from '../../components/reports/ReportSection.jsx';
import ExportButtons from '../../components/reports/ExportButtons.jsx';
import StatementCard from '../../components/documents/StatementCard.jsx';

// Members: their own contributions, loans received and loan payments in one list.
export default function MyTransactionsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const params = () => ({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setReport(await getMyTransactions(params()));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <h1 className="text-3xl">My Transactions</h1>
      <StatementCard />
      <form className={`${cardClass} flex flex-wrap items-end gap-3`} onSubmit={(e) => { e.preventDefault(); load(); }}>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="tx-from">From</label>
          <input id="tx-from" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="tx-to">To</label>
          <input id="tx-to" type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button type="submit" className={primaryButton} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Show
        </button>
        <div className="ml-auto">
          <ExportButtons disabled={!report || report.truncated} onExport={(format) => exportMyTransactions(params(), format)} />
        </div>
      </form>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {report?.truncated && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          Only the latest {report.maxRows.toLocaleString('en-PH')} records are shown. Choose a shorter date range to see the rest.
        </p>
      )}
      {report && <ReportSection section={report.sections[0]} />}
    </div>
  );
}
