import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Search } from 'lucide-react';
import { listMembers, getMember } from '../../services/memberApi';
import { registerLoan } from '../../services/loanApi';
import { getLoanSettings } from '../../services/settingsApi';
import { getCashSummary } from '../../services/cashApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, fullName, todayManila } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import QuotePreview from '../../components/loans/QuotePreview.jsx';

export default function RegisterLoanPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [member, setMember] = useState(null);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [settings, setSettings] = useState(null);
  const [cash, setCash] = useState(null);
  const [form, setForm] = useState({
    principal: '', term_months: '6', loan_date: todayManila(), interest_method: 'flat', interest_rate: '', remarks: '',
  });
  const [releaseNow, setReleaseNow] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getLoanSettings()
      .then((s) => {
        setSettings(s);
        if (s.loanApprovalRequired) setReleaseNow(false);
        setForm((f) => ({ ...f, interest_method: s.defaultInterestMethod, interest_rate: s.defaultInterestRate }));
      })
      .catch((err) => setError(getErrorMessage(err)));
    getCashSummary().then((c) => setCash(c.balance)).catch(() => setCash(null));
    const preset = params.get('member_id');
    if (preset) getMember(preset).then((d) => setMember(d.member)).catch(() => {});
  }, [params]);

  useEffect(() => {
    if (member || search.trim().length < 2) { setResults([]); return undefined; }
    const timer = setTimeout(() => {
      listMembers({ q: search.trim(), status: 'active', limit: 8 })
        .then((d) => setResults(d.members))
        .catch(() => setResults([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, member]);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const notEnoughCash = releaseNow && cash !== null && Number(form.principal) > Number(cash);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!member) { setError('Please choose a member.'); return; }
    setError('');
    setSaving(true);
    try {
      const detail = await registerLoan({
        member_id: member.id,
        principal: form.principal.trim(),
        term_months: Number(form.term_months),
        loan_date: form.loan_date,
        interest_method: form.interest_method,
        interest_rate: form.interest_method === 'none' ? '0' : form.interest_rate,
        remarks: form.remarks,
        release_now: releaseNow,
      });
      navigate(`/loans/${detail.loan.id}`, {
        state: { notice: releaseNow ? `Loan ${detail.loan.loan_reference} registered and released.` : `Loan ${detail.loan.loan_reference} registered as Pending.` },
      });
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to="/loans" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to loans
      </Link>
      <h1 className="text-3xl">Register Loan</h1>

      <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}

        <div>
          <p className={label}>Member</p>
          {member ? (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
              <span><span className="font-semibold">{fullName(member)}</span> <span className="font-mono text-xs">({member.member_number})</span></span>
              <button type="button" onClick={() => { setMember(null); setSearch(''); }} className="text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">Change</button>
            </div>
          ) : (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input className={`${inputClass} pl-9`} placeholder="Type a name or member number (active members only)"
                value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find member" />
              {results.length > 0 && (
                <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
                  {results.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => setMember(m)}
                        className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-700">
                        {fullName(m)} <span className="font-mono text-xs text-slate-500">{m.member_number}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="ln-principal">Loan amount (₱)</label>
            <input id="ln-principal" inputMode="decimal" className={inputClass} value={form.principal} onChange={set('principal')} required />
          </div>
          <div>
            <label className={label} htmlFor="ln-term">Term (months)</label>
            <input id="ln-term" type="number" min={1} max={60} className={inputClass} value={form.term_months} onChange={set('term_months')} required />
          </div>
          <div>
            <label className={label} htmlFor="ln-date">Loan date</label>
            <input id="ln-date" type="date" className={inputClass} value={form.loan_date} max={todayManila()} onChange={set('loan_date')} required />
          </div>
          <div>
            <label className={label} htmlFor="ln-method">Interest</label>
            <select id="ln-method" className={inputClass} value={form.interest_method} onChange={set('interest_method')}>
              <option value="flat">Flat, per month</option>
              <option value="none">No interest</option>
            </select>
          </div>
          {form.interest_method === 'flat' && (
            <div>
              <label className={label} htmlFor="ln-rate">Rate (% per month)</label>
              <input id="ln-rate" inputMode="decimal" className={inputClass} value={form.interest_rate} onChange={set('interest_rate')} required />
            </div>
          )}
        </div>
        {settings && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Interest = amount × rate × months. Default rate {settings.defaultInterestRate}% per month. A member may have at most {settings.maxActiveLoansPerMember} unpaid loans.
          </p>
        )}

        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
          <QuotePreview principal={form.principal} termMonths={form.term_months}
            interestMethod={form.interest_method} interestRate={form.interest_method === 'none' ? '0' : form.interest_rate}
            startDate={form.loan_date} />
        </div>

        <div>
          <label className={label} htmlFor="ln-remarks">Remarks (optional)</label>
          <input id="ln-remarks" className={inputClass} value={form.remarks} maxLength={500} onChange={set('remarks')} />
        </div>

        {settings?.loanApprovalRequired ? (
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300" data-testid="approval-note">
            Approval is on: the loan will be saved as Pending and must be approved on the Loan Approvals page before it can be released.
          </p>
        ) : (
        <div className="space-y-1 border-t border-slate-200 pt-4 dark:border-slate-700">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={releaseNow} onChange={(e) => setReleaseNow(e.target.checked)} />
            Release now (the money is handed over today / on the loan date)
          </label>
          <p className={`text-xs ${notEnoughCash ? 'text-red-600' : 'text-slate-500 dark:text-slate-400'}`}>
            Cash balance: {cash === null ? '…' : formatPeso(cash)}
            {notEnoughCash ? ' — not enough cash to release this loan.' : ''}
            {!releaseNow && ' The loan will be saved as Pending. Release it later from the loan page.'}
          </p>
        </div>
        )}

        <div className="flex justify-end">
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {releaseNow ? 'Register and release' : 'Register as pending'}
          </button>
        </div>
      </form>
    </div>
  );
}
