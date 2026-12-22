import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { savePaymentAccount } from '../../services/paymentAccountApi';
import { getErrorMessage } from '../../utils/errors';
import { METHOD_LABELS, PAYMENT_METHODS } from '../../utils/format';
import { ghostButton, inputClass, labelClass, primaryButton } from '../../utils/styles';

const MAX_IMAGE_BYTES = 1024 * 1024;
const EMPTY = { method: 'gcash', account_name: '', account_number: '', for_contribution: true, for_loan: true, note: '', is_active: true };

// Admin: add or edit one card. The backend checks the role, the password and the image again.
export default function PaymentAccountModal({ account, onClose, onSaved }) {
  const [form, setForm] = useState(() => (account
    ? Object.fromEntries(Object.keys(EMPTY).map((key) => [key, account[key] ?? '']))
    : EMPTY));
  const [image, setImage] = useState(''); // a new picture, as a data URL
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const chooseImage = (e) => {
    const file = e.target.files[0];
    setError('');
    setImage('');
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      e.target.value = '';
      setError('The QR image must be a PNG or JPG picture of 1 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result);
    reader.onerror = () => setError('The picture could not be read. Please choose it again.');
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!form.for_contribution && !form.for_loan) {
      setError('Choose Contribution, Loan or both.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await savePaymentAccount(account?.id, { ...form, password, ...(image ? { image: image.split(',')[1] } : {}) });
      onSaved(account ? 'Card updated.' : 'Card added.');
    } catch (err) {
      setError(getErrorMessage(err));
      setPassword('');
      setSaving(false);
    }
  };

  const preview = image || account?.image;
  const check = 'h-4 w-4 accent-brand-700';
  return (
    <Modal open title={account ? 'Edit card' : 'Add a card'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="pa-method">Payment method</label>
          <select id="pa-method" className={inputClass} value={form.method} onChange={set('method')}>
            {PAYMENT_METHODS.filter((m) => m !== 'cash').map((m) => <option key={m} value={m}>{METHOD_LABELS[m]}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="pa-name">Account name</label>
          <input id="pa-name" className={inputClass} value={form.account_name} maxLength={100} onChange={set('account_name')} required />
        </div>
        <div>
          <label className={labelClass} htmlFor="pa-number">Account number</label>
          <input id="pa-number" className={inputClass} value={form.account_number} maxLength={50} onChange={set('account_number')} autoComplete="off" required />
        </div>
        <fieldset>
          <legend className={labelClass}>Used for</legend>
          <div className="flex gap-5 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className={check} checked={form.for_contribution} onChange={set('for_contribution')} /> Contribution</label>
            <label className="flex items-center gap-2"><input type="checkbox" className={check} checked={form.for_loan} onChange={set('for_loan')} /> Loan</label>
          </div>
        </fieldset>
        <div>
          <label className={labelClass} htmlFor="pa-note">Note (optional)</label>
          <input id="pa-note" className={inputClass} value={form.note} maxLength={300} onChange={set('note')} placeholder="For a bank transfer, write the bank's name" />
        </div>
        <div>
          <label className={labelClass} htmlFor="pa-image">{account ? 'New QR image (leave empty to keep this one)' : 'QR image'}</label>
          <input id="pa-image" type="file" accept="image/png,image/jpeg" className={inputClass} onChange={chooseImage} required={!account} />
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">PNG or JPG, at most 1 MB. Scan it with your phone first and check the name.</p>
          {preview && <img src={preview} alt="The QR code on this card" className="mt-3 h-40 w-40 rounded-xl border border-slate-200 bg-white object-contain p-2" />}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className={check} checked={form.is_active} onChange={set('is_active')} /> Show this card to members
        </label>
        <div>
          <label className={labelClass} htmlFor="pa-password">Your password</label>
          <input id="pa-password" type="password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save card
          </button>
        </div>
      </form>
    </Modal>
  );
}
