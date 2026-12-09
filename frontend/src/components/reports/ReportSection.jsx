import { useState } from 'react';
import { formatPeso, formatDate } from '../../utils/format';
import Pagination from '../common/Pagination.jsx';

const PAGE = 50;

export function formatCell(value, type) {
  if (value === null || value === undefined || value === '') return '';
  switch (type) {
    case 'money': return formatPeso(value);
    case 'date': return formatDate(value);
    case 'percent': return `${Number(value).toFixed(1)}%`;
    case 'int': return Number(value).toLocaleString('en-PH');
    default: return String(value);
  }
}
const right = (type) => ['money', 'int', 'percent'].includes(type);
// Long text columns may wrap; everything else stays on one line.
const WRAP = new Set(['member_name', 'description', 'reason', 'void_reason', 'details', 'item', 'note']);

// One table of a report: header, rows (50 per page), and a totals row.
export default function ReportSection({ section }) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(section.rows.length / PAGE));
  const rows = section.rows.slice((page - 1) * PAGE, page * PAGE);
  return (
    <section className="rounded-2xl bg-white shadow dark:bg-slate-800" aria-label={section.title}>
      <div className="px-4 pt-4">
        <h2 className="font-semibold">{section.title}</h2>
        {section.note && <p className="text-xs text-slate-500 dark:text-slate-400">{section.note}</p>}
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
            <tr>
              {section.columns.map((c) => (
                <th key={c.key} className={`whitespace-nowrap px-4 py-2 ${right(c.type) ? 'text-right' : ''}`}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={section.columns.length} className="px-4 py-6 text-center text-slate-500">No records for these filters.</td></tr>
            )}
            {rows.map((r, i) => (
              <tr key={i} className={`border-b border-slate-100 last:border-0 dark:border-slate-700 ${r.state === 'voided' || r.state === 'Voided' || r.state === 'cancelled' ? 'text-slate-400 line-through decoration-slate-300' : ''}`}>
                {section.columns.map((c) => (
                  <td key={c.key} className={`px-4 py-2 ${WRAP.has(c.key) ? 'min-w-40' : 'whitespace-nowrap'} ${right(c.type) ? 'text-right tabular-nums' : ''} ${c.key === 'result' && r.result === 'MISMATCH' ? 'font-bold text-red-600' : ''}`}>
                    {formatCell(r[c.key], c.type)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {section.totals && rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold dark:border-slate-600" data-testid="totals-row">
                {section.columns.map((c, i) => (
                  <td key={c.key} className={`px-4 py-2 ${right(c.type) ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>
                    {c.key in section.totals ? formatCell(section.totals[c.key], c.type) : i === 0 ? 'Total' : ''}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {totalPages > 1 && (
        <div className="px-4 pb-3">
          <Pagination page={page} totalPages={totalPages} total={section.rows.length} limit={PAGE} onPageChange={setPage} />
        </div>
      )}
    </section>
  );
}
