import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { approveLoan, rejectLoan } from '../../services/loanApi';
import { getErrorMessage } from '../../utils/errors';
import { formatPeso, fullName } from '../../utils/format';
import { secondaryButton } from '../../utils/styles';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import ReasonModal from '../common/ReasonModal.jsx';

// Approve / Reject for a loan waiting for approval. onDone(detail, message) gets the updated loan.
// compact: small text buttons (for tables) instead of full buttons.
export default function LoanApprovalButtons({ loan, onDone, compact = false }) {
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const approve = async () => {
    setBusy(true);
    setError('');
    try {
      const detail = await approveLoan(loan.id);
      setModal(null);
      onDone(detail, `Loan ${loan.loan_reference} approved. It can now be released.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const summary = `${fullName(loan)} · ${formatPeso(loan.principal_amount)} for ${loan.loan_term_months} months (${loan.loan_reference})`;

  return (
    <>
      {compact ? (
        <>
          <button type="button" className="mr-3 text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300"
            onClick={() => setModal('approve')} aria-label={`Approve ${loan.loan_reference}`}>Approve</button>
          <button type="button" className="text-sm font-medium text-red-600 hover:underline"
            onClick={() => setModal('reject')} aria-label={`Reject ${loan.loan_reference}`}>Reject</button>
        </>
      ) : (
        <>
          <button type="button" className={secondaryButton} onClick={() => setModal('approve')}>
            <CheckCircle2 className="h-4 w-4" /> Approve
          </button>
          <button type="button" className={`${secondaryButton} text-red-600`} onClick={() => setModal('reject')}>
            <XCircle className="h-4 w-4" /> Reject
          </button>
        </>
      )}

      <ConfirmDialog
        open={modal === 'approve'}
        title="Approve loan"
        message={`${summary}. After approval the loan can be released and the money handed over.`}
        confirmLabel="Approve"
        loading={busy}
        error={error}
        onConfirm={approve}
        onCancel={() => { setModal(null); setError(''); }}
      />
      {modal === 'reject' && (
        <ReasonModal title="Reject loan" confirmLabel="Reject loan"
          message={`${summary}. Rejecting cancels the loan. This cannot be undone.`}
          onClose={() => setModal(null)}
          onSubmit={async (reason) => {
            const detail = await rejectLoan(loan.id, reason);
            setModal(null);
            onDone(detail, `Loan ${loan.loan_reference} rejected.`);
          }} />
      )}
    </>
  );
}
