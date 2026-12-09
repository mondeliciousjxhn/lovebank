import { useState } from 'react';
import { Loader2, ReceiptText } from 'lucide-react';
import { downloadReceipt } from '../../services/documentApi';
import { getErrorMessage } from '../../utils/errors';
import useToast from '../../hooks/useToast';

// Shows a payment's receipt number; clicking it downloads the printable receipt (PDF).
export default function ReceiptButton({ kind, payment, mine = false }) {
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  if (!payment?.receipt_number) return <span className="text-slate-400">—</span>;

  const run = async () => {
    setBusy(true);
    try {
      await downloadReceipt(kind, payment.id, { mine });
      notify(`Receipt ${payment.receipt_number} downloaded.`);
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={run}
      disabled={busy}
      title={`Download receipt ${payment.receipt_number} (PDF)${payment.is_void ? ' - marked VOID' : ''}`}
      aria-label={`Download receipt ${payment.receipt_number}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-1 font-mono text-xs font-medium text-brand-700 transition hover:bg-brand-50 hover:text-brand-900 disabled:opacity-60 dark:text-brand-300 dark:hover:bg-slate-700 dark:hover:text-brand-200"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ReceiptText className="h-3.5 w-3.5" />}
      {payment.receipt_number}
    </button>
  );
}
