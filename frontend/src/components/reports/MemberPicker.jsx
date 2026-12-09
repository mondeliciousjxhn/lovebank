import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { listMembers } from '../../services/memberApi';
import { fullName } from '../../utils/format';
import { inputClass } from '../../utils/styles';

// Type at least 2 letters to find a member (active or inactive). value = member or null.
export default function MemberPicker({ value, onChange, label = 'Member' }) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (value || search.trim().length < 2) { setResults([]); return undefined; }
    const timer = setTimeout(() => {
      listMembers({ q: search.trim(), limit: 8 }).then((r) => setResults(r.members)).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [search, value]);

  return (
    <div className="relative">
      <label className="mb-1 block text-sm font-medium" htmlFor="member-picker">{label}</label>
      {value ? (
        <div className="flex items-center justify-between rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-600">
          <span>{fullName(value)} ({value.member_number})</span>
          <button type="button" aria-label="Clear member" onClick={() => { onChange(null); setSearch(''); }}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <input id="member-picker" className={inputClass} placeholder="All members (type a name to choose one)"
          value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
      )}
      {results.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800">
          {results.map((m) => (
            <li key={m.id}>
              <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-700"
                onClick={() => { onChange(m); setResults([]); }}>
                {fullName(m)} <span className="text-slate-500">({m.member_number})</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
