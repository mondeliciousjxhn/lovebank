import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, RefreshCw, ArrowLeft } from 'lucide-react';
import { registerMember } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { generateTempPassword } from '../../utils/password';
import { inputClass, primaryButton } from '../../utils/styles';

export default function RegisterMemberPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    first_name: '',
    middle_name: '',
    last_name: '',
    contact_number: '',
    email: '',
    address: '',
    number_of_heads: '1',
    username: '',
    password: generateTempPassword(),
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const setField = (name) => (event) => setForm((f) => ({ ...f, [name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const member = await registerMember({ ...form, number_of_heads: Number(form.number_of_heads) });
      navigate(`/members/${member.id}`, {
        state: {
          notice: `Member registered. Give ${member.first_name} the username "${member.username}" and the temporary password "${form.password}". It will not be shown again, and they must change it at first login.`,
        },
      });
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const label = 'mb-1 block text-sm font-medium';

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to="/members" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to members
      </Link>
      <h1 className="text-3xl">Register Member</h1>

      <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>
        )}

        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">Personal information</legend>
          <div>
            <label className={label} htmlFor="first_name">First name *</label>
            <input id="first_name" className={inputClass} value={form.first_name} onChange={setField('first_name')} required />
          </div>
          <div>
            <label className={label} htmlFor="middle_name">Middle name</label>
            <input id="middle_name" className={inputClass} value={form.middle_name} onChange={setField('middle_name')} />
          </div>
          <div>
            <label className={label} htmlFor="last_name">Last name *</label>
            <input id="last_name" className={inputClass} value={form.last_name} onChange={setField('last_name')} required />
          </div>
          <div>
            <label className={label} htmlFor="contact_number">Contact number</label>
            <input id="contact_number" className={inputClass} value={form.contact_number} onChange={setField('contact_number')} />
          </div>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="email">Email address</label>
            <input id="email" type="email" className={inputClass} value={form.email} onChange={setField('email')} />
          </div>
          <div className="sm:col-span-3">
            <label className={label} htmlFor="address">Address</label>
            <textarea id="address" rows={2} className={inputClass} value={form.address} onChange={setField('address')} />
          </div>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">Contribution</legend>
          <div>
            <label className={label} htmlFor="number_of_heads">Number of Heads *</label>
            <input id="number_of_heads" type="number" min="1" max="100" step="1" className={inputClass}
              value={form.number_of_heads} onChange={setField('number_of_heads')} required />
          </div>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-slate-500 dark:text-slate-400">Login account</legend>
          <div>
            <label className={label} htmlFor="username">Username *</label>
            <input id="username" className={inputClass} value={form.username} onChange={setField('username')}
              autoComplete="off" required />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Letters, numbers, dots, dashes, underscores.</p>
          </div>
          <div>
            <label className={label} htmlFor="password">Temporary password *</label>
            <div className="flex gap-2">
              <input id="password" className={inputClass} value={form.password} onChange={setField('password')}
                autoComplete="off" required />
              <button type="button" onClick={() => setForm((f) => ({ ...f, password: generateTempPassword() }))}
                className="rounded-lg border border-slate-300 px-3 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700"
                aria-label="Generate a password" title="Generate a password">
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">The member must change it at first login.</p>
          </div>
        </fieldset>

        <div className="flex justify-end gap-2">
          <Link to="/members" className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </Link>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Register member
          </button>
        </div>
      </form>
    </div>
  );
}
