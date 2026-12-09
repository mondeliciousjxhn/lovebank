import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, KeyRound } from 'lucide-react';
import { getMyProfile, updateMyProfile } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { formatDate, fullName } from '../../utils/format';
import { inputClass, primaryButton } from '../../utils/styles';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ContributionSummary from '../../components/members/ContributionSummary.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';

export default function MyProfilePage() {
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ contact_number: '', email: '', address: '' });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    getMyProfile()
      .then((data) => {
        setProfile(data);
        setForm({
          contact_number: data.member.contact_number || '',
          email: data.member.email || '',
          address: data.member.address || '',
        });
      })
      .catch((err) => setLoadError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const setField = (name) => (event) => setForm((f) => ({ ...f, [name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSuccess('');
    setSaving(true);
    try {
      const member = await updateMyProfile(form);
      setProfile((p) => ({ ...p, member }));
      setSuccess('Your profile was updated.');
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (loadError) return <p className="text-red-600">{loadError}</p>;

  const { member, contribution } = profile;
  const label = 'mb-1 block text-sm font-medium';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl">{fullName(member)}</h1>
        <p className="mt-1 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span className="font-mono">{member.member_number}</span>
          <StatusBadge status={member.status} />
          <span>· Member since {formatDate(member.date_registered)}</span>
        </p>
      </div>

      <section className="rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        <h2 className="mb-4 font-semibold">My contribution</h2>
        <ContributionSummary contribution={contribution} />
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Your Heads and the value per Head are set by the administrators.
        </p>
      </section>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
        <h2 className="font-semibold">My details</h2>
        {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{formError}</p>}
        {success && <p className="av-toast rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-200">{success}</p>}
        <div>
          <label className={label} htmlFor="p-contact">Contact number</label>
          <input id="p-contact" className={inputClass} value={form.contact_number} onChange={setField('contact_number')} />
        </div>
        <div>
          <label className={label} htmlFor="p-email">Email address</label>
          <input id="p-email" type="email" className={inputClass} value={form.email} onChange={setField('email')} />
        </div>
        <div>
          <label className={label} htmlFor="p-address">Address</label>
          <textarea id="p-address" rows={2} className={inputClass} value={form.address} onChange={setField('address')} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/change-password" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
            <KeyRound className="h-4 w-4" /> Change password
          </Link>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          To change your name, please ask a moderator.
        </p>
      </form>
    </div>
  );
}
