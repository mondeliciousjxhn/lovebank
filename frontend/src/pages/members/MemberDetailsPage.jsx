import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Layers, KeyRound, Power, CalendarPlus } from 'lucide-react';
import { getMember, setMemberStatus } from '../../services/memberApi';
import { getErrorMessage } from '../../utils/errors';
import { formatDate, formatDateTime, fullName } from '../../utils/format';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import ContributionSummary from '../../components/members/ContributionSummary.jsx';
import EditMemberModal from '../../components/members/EditMemberModal.jsx';
import ChangeHeadsModal from '../../components/members/ChangeHeadsModal.jsx';
import ResetPasswordModal from '../../components/members/ResetPasswordModal.jsx';
import AdvancePaymentModal from '../../components/members/AdvancePaymentModal.jsx';
import MemberContributionsPanel from '../../components/contributions/MemberContributionsPanel.jsx';
import MemberLoansPanel from '../../components/loans/MemberLoansPanel.jsx';
import { PageSkeleton } from '../../components/common/Skeleton.jsx';
import StatementCard from '../../components/documents/StatementCard.jsx';

const actionButton =
  'inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:border-slate-600 dark:hover:bg-slate-700';

function Field({ label, children }) {
  return (
    <div>
      <dt className="text-xs uppercase text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm">{children || '—'}</dd>
    </div>
  );
}

export default function MemberDetailsPage() {
  const { id } = useParams();
  const location = useLocation();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');

  const [modal, setModal] = useState(null); // 'edit' | 'heads' | 'reset' | 'status' | 'advance'
  const [refreshKey, setRefreshKey] = useState(0);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState('');

  const load = useCallback(async () => {
    try {
      setDetail(await getMember(id));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const closeModal = () => {
    setModal(null);
    setStatusError('');
  };

  const afterSave = (message) => async () => {
    closeModal();
    setNotice(message);
    await load();
  };

  const confirmStatusChange = async () => {
    setStatusBusy(true);
    setStatusError('');
    try {
      const next = detail.member.status === 'active' ? 'inactive' : 'active';
      await setMemberStatus(id, next);
      closeModal();
      setNotice(next === 'active' ? 'Member activated.' : 'Member deactivated. They can no longer log in.');
      await load();
    } catch (err) {
      setStatusError(getErrorMessage(err));
    } finally {
      setStatusBusy(false);
    }
  };

  if (loading) {
    return <PageSkeleton />;
  }
  if (error || !detail) {
    return (
      <div className="space-y-3">
        <p className="text-red-600">{error || 'Member not found.'}</p>
        <Link to="/members" className="text-sm font-medium text-brand-600 underline-offset-4 hover:underline dark:text-brand-300">Back to members</Link>
      </div>
    );
  }

  const { member, contribution, headHistory, heads_locked: headsLocked } = detail;
  const isActive = member.status === 'active';

  return (
    <div className="space-y-6">
      <Link to="/members" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:underline dark:text-slate-400">
        <ArrowLeft className="h-4 w-4" /> Back to members
      </Link>

      {notice && (
        <div className="flex items-start justify-between gap-3 av-toast rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/30 dark:text-emerald-200">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss" className="font-bold">×</button>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl">{fullName(member)}</h1>
          <p className="mt-1 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <span className="font-mono">{member.member_number}</span>
            <StatusBadge status={member.status} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={actionButton} onClick={() => setModal('edit')}>
            <Pencil className="h-4 w-4" /> Edit info
          </button>
          {isActive && (
            <button className={actionButton} onClick={() => setModal('advance')}>
              <CalendarPlus className="h-4 w-4" /> Advance payment
            </button>
          )}
          <button className={actionButton} onClick={() => setModal('heads')} disabled={Boolean(headsLocked)}
            title={headsLocked || undefined}>
            <Layers className="h-4 w-4" /> Change Heads
          </button>
          <button className={actionButton} onClick={() => setModal('reset')}>
            <KeyRound className="h-4 w-4" /> Reset password
          </button>
          <button
            className={`${actionButton} ${isActive ? 'text-red-600' : 'text-emerald-700'}`}
            onClick={() => setModal('status')}
          >
            <Power className="h-4 w-4" /> {isActive ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
          <h2 className="mb-4 font-semibold">Member information</h2>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact number">{member.contact_number}</Field>
            <Field label="Email">{member.email}</Field>
            <div className="sm:col-span-2"><Field label="Address">{member.address}</Field></div>
            <Field label="Username">{member.username}</Field>
            <Field label="Date registered">{formatDate(member.date_registered)}</Field>
            <Field label="Registered by">{member.registered_by_username}</Field>
            <Field label="Last login">{member.last_login_at ? formatDateTime(member.last_login_at) : 'Never'}</Field>
          </dl>
        </section>

        <section className="rounded-2xl bg-white p-6 shadow dark:bg-slate-800">
          <h2 className="mb-4 font-semibold">Contribution</h2>
          <ContributionSummary contribution={contribution} />
          {headsLocked && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300" data-testid="heads-locked">
              {headsLocked}
            </p>
          )}
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl bg-white shadow dark:bg-slate-800">
        <h2 className="p-6 pb-3 font-semibold">Heads history</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
              <tr>
                <th className="px-6 py-2">Date</th>
                <th className="px-6 py-2">Change</th>
                <th className="px-6 py-2">Reason</th>
                <th className="px-6 py-2">Changed by</th>
              </tr>
            </thead>
            <tbody>
              {headHistory.map((h) => (
                <tr key={h.id} className="border-b border-slate-100 last:border-0 dark:border-slate-700">
                  <td className="px-6 py-2">{formatDate(h.effective_date)}</td>
                  <td className="px-6 py-2">
                    {h.old_heads === null ? `Started with ${h.new_heads}` : `${h.old_heads} → ${h.new_heads}`}
                  </td>
                  <td className="px-6 py-2">{h.reason || '—'}</td>
                  <td className="px-6 py-2">{h.changed_by_username || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <MemberContributionsPanel key={refreshKey} memberId={member.id} />

      <MemberLoansPanel memberId={member.id} memberActive={isActive} />

      <StatementCard memberId={member.id} />

      {modal === 'edit' && (
        <EditMemberModal member={member} onClose={closeModal} onSaved={afterSave('Member information updated.')} />
      )}
      {modal === 'advance' && (
        <AdvancePaymentModal member={member} onClose={closeModal}
          onSaved={async (message) => { closeModal(); setNotice(message); setRefreshKey((k) => k + 1); await load(); }} />
      )}
      {modal === 'heads' && (
        <ChangeHeadsModal
          member={member}
          headValue={contribution.headValue}
          onClose={closeModal}
          onSaved={afterSave('Number of Heads updated. It applies to future cutoffs only.')}
        />
      )}
      {modal === 'reset' && (
        <ResetPasswordModal member={member} onClose={closeModal} onDone={load} />
      )}
      <ConfirmDialog
        open={modal === 'status'}
        title={isActive ? 'Deactivate member?' : 'Activate member?'}
        message={
          isActive
            ? `${fullName(member)} will no longer be able to log in, and will not receive new contribution cutoffs. Their records are kept.`
            : `${fullName(member)} will be able to log in again.`
        }
        confirmLabel={isActive ? 'Deactivate' : 'Activate'}
        danger={isActive}
        loading={statusBusy}
        error={statusError}
        onConfirm={confirmStatusChange}
        onCancel={closeModal}
      />
    </div>
  );
}
