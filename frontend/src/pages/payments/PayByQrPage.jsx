import { useEffect, useState } from 'react';
import { Copy, Download, EyeOff, Info, Pencil, Plus, Trash2 } from 'lucide-react';
import useAuth from '../../hooks/useAuth';
import useToast from '../../hooks/useToast';
import { listPaymentAccounts } from '../../services/paymentAccountApi';
import { getErrorMessage } from '../../utils/errors';
import { METHOD_LABELS } from '../../utils/format';
import { cardClass, ghostButton, primaryButton, secondaryButton } from '../../utils/styles';
import Modal from '../../components/common/Modal.jsx';
import Notice from '../../components/common/Notice.jsx';
import PaymentAccountModal from '../../components/payments/PaymentAccountModal.jsx';
import DeleteAccountModal from '../../components/payments/DeleteAccountModal.jsx';

// Pay by QR: one card per account members can pay to. Admins manage the cards here.
export default function PayByQrPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const isAdmin = user?.role === 'admin';
  const [accounts, setAccounts] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(null); // { type: 'edit' | 'delete' | 'zoom', account }

  const load = () => listPaymentAccounts()
    .then((rows) => { setAccounts(rows); setError(''); })
    .catch((err) => setError(getErrorMessage(err)));
  useEffect(() => { load(); }, []);

  const close = () => setModal(null);
  const done = (message) => { close(); setNotice(message); load(); };
  const copy = async (number) => {
    try {
      await navigator.clipboard.writeText(number);
      notify('Account number copied.');
    } catch {
      notify('Could not copy. Please select the number and copy it yourself.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl">Pay by QR</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Pay your contribution or loan to one of these accounts.</p>
        </div>
        {isAdmin && (
          <button type="button" className={primaryButton} onClick={() => setModal({ type: 'edit' })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add a card
          </button>
        )}
      </div>
      <Notice message={notice} onClose={() => setNotice('')} />

      <div className={`${cardClass} flex gap-3 text-sm text-slate-700 dark:text-slate-200`}>
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand-700 dark:text-brand-300" aria-hidden="true" />
        <div className="space-y-1">
          <p><strong>After paying, send your proof of payment to an officer.</strong> Your payment shows here only after an officer records it.</p>
          <p className="text-slate-500 dark:text-slate-400">
            Using this phone to pay? Press Save QR, then upload the picture in your GCash or bank app. Check the account name before you send.
          </p>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
      {!accounts && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {accounts?.length === 0 && (
        <p className={`${cardClass} text-sm text-slate-600 dark:text-slate-300`}>
          {isAdmin ? 'No cards yet. Press Add a card to add the first one.' : 'No QR codes yet. Please ask an officer how to pay.'}
        </p>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {accounts?.map((a) => {
          const method = METHOD_LABELS[a.method];
          return (
            <section key={a.id} className={`${cardClass} flex flex-col gap-4`} aria-label={`${method}, ${a.account_name}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{method}</h2>
                <div className="flex flex-wrap gap-1.5 text-xs font-medium">
                  {[[a.for_contribution, 'Contribution'], [a.for_loan, 'Loan']].filter(([on]) => on).map(([, label]) => (
                    <span key={label} className="rounded-full bg-brand-50 px-2.5 py-1 text-brand-800 dark:bg-brand-900/50 dark:text-brand-100">{label}</span>
                  ))}
                  {!a.is_active && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                      <EyeOff className="h-3 w-3" aria-hidden="true" /> Hidden
                    </span>
                  )}
                </div>
              </div>
              {/* Always on white: many apps cannot scan a QR code on a dark background. */}
              <button type="button" onClick={() => setModal({ type: 'zoom', account: a })} aria-label={`Show the ${method} QR code larger`}
                className="mx-auto rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-brand-300">
                <img src={a.image} alt={`${method} QR code of ${a.account_name}`} className="h-52 w-52 object-contain" />
              </button>
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Account name</dt>
                  <dd className="break-words font-semibold">{a.account_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Account number</dt>
                  <dd className="tabular break-all font-semibold">{a.account_number}</dd>
                </div>
                {a.note && (
                  <div>
                    <dt className="text-xs text-slate-500 dark:text-slate-400">Note</dt>
                    <dd className="break-words">{a.note}</dd>
                  </div>
                )}
              </dl>
              <div className="mt-auto flex flex-wrap gap-2">
                <button type="button" className={secondaryButton} onClick={() => copy(a.account_number)}>
                  <Copy className="h-4 w-4" aria-hidden="true" /> Copy number
                </button>
                <a className={secondaryButton} href={a.image} download={`${a.method}-qr.${a.image.startsWith('data:image/png') ? 'png' : 'jpg'}`}>
                  <Download className="h-4 w-4" aria-hidden="true" /> Save QR
                </a>
              </div>
              {isAdmin && (
                <div className="flex gap-1 border-t border-slate-200 pt-3 dark:border-slate-700">
                  <button type="button" className={ghostButton} onClick={() => setModal({ type: 'edit', account: a })}>
                    <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                  </button>
                  <button type="button" className={ghostButton} onClick={() => setModal({ type: 'delete', account: a })}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {modal?.type === 'edit' && <PaymentAccountModal account={modal.account} onClose={close} onSaved={done} />}
      {modal?.type === 'delete' && <DeleteAccountModal account={modal.account} onClose={close} onDeleted={done} />}
      {modal?.type === 'zoom' && (
        <Modal open title={`${METHOD_LABELS[modal.account.method]} QR code`} onClose={close}>
          <img src={modal.account.image} alt={`${METHOD_LABELS[modal.account.method]} QR code of ${modal.account.account_name}`}
            className="w-full rounded-2xl bg-white object-contain p-3" />
          <p className="mt-3 text-center font-semibold">{modal.account.account_name}</p>
        </Modal>
      )}
    </div>
  );
}
