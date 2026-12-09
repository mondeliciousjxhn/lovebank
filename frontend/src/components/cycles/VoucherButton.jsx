import { useState } from 'react';
import { Loader2, FileText } from 'lucide-react';
import { downloadVoucher } from '../../services/cycleApi';
import { getErrorMessage } from '../../utils/errors';
import useToast from '../../hooks/useToast';

// Shows a payout's voucher number; clicking it downloads the Payout Voucher (PDF).
export default function VoucherButton({ payout, mine = false }) {
  const [busy, setBusy] = useState(false);
  const { notify } = useToast();
  const run = async () => {
    setBusy(true);
    try {
      await downloadVoucher(payout.id, { mine });
      notify(`Voucher ${payout.voucher_number} downloaded.`);
    } catch (err) {
      notify(getErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={run} disabled={busy}
      title={`Download voucher ${payout.voucher_number} (PDF)${payout.is_void ? ' - marked VOID' : ''}`}
      aria-label={`Download voucher ${payout.voucher_number}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-1 font-mono text-xs font-medium text-brand-700 transition hover:bg-brand-50 hover:text-brand-900 disabled:opacity-60 dark:text-brand-300 dark:hover:bg-slate-700 dark:hover:text-brand-200">
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
      {payout.voucher_number}
    </button>
  );
}
