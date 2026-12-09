import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { submitApplication } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, primaryButton } from '../../utils/styles';
import QuotePreview from '../../components/loans/QuotePreview.jsx';

export default function ApplyLoanPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ amount: '', term_months: '6', purpose: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      await submitApplication({ amount: form.amount.trim(), term_months: Number(form.term_months), purpose: form.purpose.trim() });
      navigate('/my/loans', { state: { tab: 'applications', notice: 'Your application was sent. Staff will review it.' } });
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link to="/my/loans" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to my loans
      </Link>
      <h1 className="text-3xl">Apply for a Loan</h1>
      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="app-amount">Amount (₱)</label>
            <input id="app-amount" inputMode="decimal" className={inputClass} value={form.amount} onChange={set('amount')} required />
          </div>
          <div>
            <label className={label} htmlFor="app-term">Pay back over (months)</label>
            <input id="app-term" type="number" min={1} max={60} className={inputClass} value={form.term_months} onChange={set('term_months')} required />
          </div>
        </div>
        <div>
          <label className={label} htmlFor="app-purpose">Purpose</label>
          <textarea id="app-purpose" rows={3} className={inputClass} value={form.purpose} minLength={3} maxLength={500} onChange={set('purpose')} required />
        </div>
        <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
          <p className="mb-2 text-sm font-medium">Estimate (at the current default rate)</p>
          <QuotePreview principal={form.amount} termMonths={form.term_months} />
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            This is an estimate. Staff confirm the final amount, interest and dates when they approve and release the loan.
          </p>
        </div>
        <div className="flex justify-end">
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Send application
          </button>
        </div>
      </form>
    </div>
  );
}
