import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { updateMember } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { inputClass, primaryButton } from '../../utils/styles';

export default function EditMemberModal({ member, onClose, onSaved }) {
  const [form, setForm] = useState({
    first_name: member.first_name || '',
    middle_name: member.middle_name || '',
    last_name: member.last_name || '',
    contact_number: member.contact_number || '',
    email: member.email || '',
    address: member.address || '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const setField = (name) => (event) => setForm((f) => ({ ...f, [name]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const saved = await updateMember(member.id, form);
      onSaved(saved);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal open title="Edit member information" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</p>}
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="e-first">First name</label>
          <input id="e-first" className={inputClass} value={form.first_name} onChange={setField('first_name')} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="e-middle">Middle name</label>
          <input id="e-middle" className={inputClass} value={form.middle_name} onChange={setField('middle_name')} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="e-last">Last name</label>
          <input id="e-last" className={inputClass} value={form.last_name} onChange={setField('last_name')} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="e-contact">Contact number</label>
          <input id="e-contact" className={inputClass} value={form.contact_number} onChange={setField('contact_number')} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="e-email">Email address</label>
          <input id="e-email" type="email" className={inputClass} value={form.email} onChange={setField('email')} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="e-address">Address</label>
          <textarea id="e-address" rows={2} className={inputClass} value={form.address} onChange={setField('address')} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  );
}
