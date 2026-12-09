import { useEffect, useState } from 'react';
import { Loader2, Search, RotateCcw } from 'lucide-react';
import { listAuditLogs, getAuditOptions } from '../../services/auditApi';
import { getErrorMessage } from '../../utils/errors';
import { formatDateTime } from '../../utils/format';
import { inputClass, primaryButton, secondaryButton } from '../../utils/styles';
import Pagination from '../../components/common/Pagination.jsx';

// 'void_loan_payment' -> 'Void loan payment'
export const humanize = (text) => {
  const s = String(text || '').replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const show = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

// Old and new values as readable lines: "field: old → new".
export function changeLines(oldValues, newValues) {
  const o = oldValues || {};
  const n = newValues || {};
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])];
  return keys.map((k) => {
    if (k in o && k in n) return `${humanize(k)}: ${show(o[k])} → ${show(n[k])}`;
    if (k in n) return `${humanize(k)}: ${show(n[k])}`;
    return `${humanize(k)} (before): ${show(o[k])}`;
  });
}

const EMPTY = { user_id: '', module: '', action: '', from: '', to: '', record_id: '' };

// Admin and Moderator: read-only history of everything done in the system.
export default function AuditLogsPage() {
  const [options, setOptions] = useState({ modules: [], actions: [], users: [] });
  const [form, setForm] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { getAuditOptions().then(setOptions).catch(() => {}); }, []);
  useEffect(() => {
    const params = { page, limit: 25 };
    Object.entries(applied).forEach(([k, v]) => { if (v) params[k] = v; });
    listAuditLogs(params).then((d) => { setData(d); setError(''); }).catch((err) => setError(getErrorMessage(err)));
  }, [applied, page]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value, ...(field === 'module' ? { action: '' } : {}) }));
  const actions = options.actions.filter((a) => !form.module || a.module === form.module);
  const uniqueActions = [...new Set(actions.map((a) => a.action))];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl">Audit Logs</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Every change and sign-in, newest first. Audit logs can never be edited or deleted.</p>
      </div>

      <form className="grid gap-3 rounded-2xl bg-white p-4 shadow dark:bg-slate-800 sm:grid-cols-2 xl:grid-cols-6"
        onSubmit={(e) => { e.preventDefault(); setPage(1); setApplied(form); }}>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="audit-user">User</label>
          <select id="audit-user" className={inputClass} value={form.user_id} onChange={set('user_id')}>
            <option value="">Everyone</option>
            {options.users.map((u) => <option key={u.id} value={u.id}>{u.username} ({u.role})</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="audit-module">Module</label>
          <select id="audit-module" className={inputClass} value={form.module} onChange={set('module')}>
            <option value="">All modules</option>
            {options.modules.map((m) => <option key={m} value={m}>{humanize(m)}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="audit-action">Action</label>
          <select id="audit-action" className={inputClass} value={form.action} onChange={set('action')}>
            <option value="">All actions</option>
            {uniqueActions.map((a) => <option key={a} value={a}>{humanize(a)}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="audit-from">From</label>
          <input id="audit-from" type="date" className={inputClass} value={form.from} onChange={set('from')} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="audit-to">To</label>
          <input id="audit-to" type="date" className={inputClass} value={form.to} onChange={set('to')} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="audit-record">Record ID</label>
          <input id="audit-record" inputMode="numeric" className={inputClass} value={form.record_id} onChange={set('record_id')} />
        </div>
        <div className="flex gap-2 sm:col-span-2 xl:col-span-6">
          <button type="submit" className={primaryButton}><Search className="h-4 w-4" /> Filter</button>
          <button type="button" className={secondaryButton} onClick={() => { setForm(EMPTY); setApplied(EMPTY); setPage(1); }}>
            <RotateCcw className="h-4 w-4" /> Clear
          </button>
        </div>
      </form>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!data ? (
        <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow dark:bg-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Record</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">IP address</th>
              </tr>
            </thead>
            <tbody>
              {data.logs.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">No audit logs match these filters.</td></tr>
              )}
              {data.logs.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 align-top last:border-0 dark:border-slate-700">
                  <td className="whitespace-nowrap px-4 py-3">{formatDateTime(log.created_at)}</td>
                  <td className="px-4 py-3">{log.username || <span className="text-slate-400">—</span>}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{humanize(log.action)}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{humanize(log.module)}</p>
                  </td>
                  <td className="px-4 py-3">{log.record_id ?? '—'}</td>
                  <td className="px-4 py-3">
                    <ul className="space-y-0.5 text-xs">
                      {changeLines(log.old_values, log.new_values).map((line) => <li key={line} className="min-w-48 break-words">{line}</li>)}
                      {log.reason && <li className="italic">Reason: {log.reason}</li>}
                    </ul>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{log.ip_address || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 pb-3">
            <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages} total={data.pagination.total}
              limit={data.pagination.limit} onPageChange={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
