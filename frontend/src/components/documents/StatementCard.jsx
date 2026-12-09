import { useState } from 'react';
import { FileText } from 'lucide-react';
import ExportButtons from '../reports/ExportButtons';
import { downloadStatement } from '../../services/documentApi';
import { todayManila } from '../../utils/format';
import { cardClass, inputClass, labelClass } from '../../utils/styles';

// "Statement of account" download: a date range, then PDF or Excel.
// Staff pass memberId; members leave it out and always get their own statement.
export default function StatementCard({ memberId = null }) {
  const today = todayManila();
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today);
  const invalid = !from || !to || from > to;

  return (
    <section className={`${cardClass} min-w-0`} aria-labelledby="statement-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-slate-700 dark:text-brand-300">
            <FileText className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 id="statement-heading" className="font-semibold text-slate-900 dark:text-white">Statement of account</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Contributions, loans, payments and balances for the dates you choose, with receipt numbers.
            </p>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="statement-from" className={labelClass}>From</label>
          <input id="statement-from" type="date" className={inputClass} value={from} max={today}
            onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="statement-to" className={labelClass}>To</label>
          <input id="statement-to" type="date" className={inputClass} value={to} max={today}
            onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="ml-auto">
          <ExportButtons disabled={invalid} onExport={(format) => downloadStatement({ memberId, from, to }, format)} />
        </div>
      </div>
      {invalid && from && to && (
        <p className="mt-2 text-sm text-red-700 dark:text-red-300">The "From" date must be on or before the "To" date.</p>
      )}
    </section>
  );
}
