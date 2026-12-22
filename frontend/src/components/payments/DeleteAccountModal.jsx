import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { deletePaymentAccount } from '../../services/paymentAccountApi';
import { getErrorMessage } from '../../utils/errors';
import { METHOD_LABELS } from '../../utils/format';
import { dangerButton, ghostButton, inputClass, labelClass } from '../../utils/styles';

export default function DeleteAccountModal({ account, onClose, onDeleted }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await deletePaymentAccount(account.id, password);
      onDeleted('Card deleted.');
    } catch (err) {
      setError(getErrorMessage(err));
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <Modal open title="Delete this card?" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          The {METHOD_LABELS[account.method]} card of <strong>{account.account_name}</strong> and its QR code will be deleted. This
          cannot be undone. To take it away for a while, edit it and turn off &ldquo;Show this card to members&rdquo;.
        </p>
        <div>
          <label className={labelClass} htmlFor="pa-delete-password">Your password</label>
          <input id="pa-delete-password" type="password" className={inputClass} value={password}
            onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostButton} onClick={onClose}>Cancel</button>
          <button type="submit" className={dangerButton} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Delete card</button>
        </div>
      </form>
    </Modal>
  );
}
