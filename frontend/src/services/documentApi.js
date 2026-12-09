import { download } from './reportApi';

// kind: 'contribution' or 'loan'. Members use the "mine" address: the server checks the payment
// belongs to the logged-in member.
export const downloadReceipt = (kind, paymentId, { mine = false } = {}) =>
  download(`/receipts/${mine ? 'mine/' : ''}${kind}/${paymentId}`, { format: 'pdf' });

// Statement of account for a date range. memberId for staff; nothing for "my statement".
export const downloadStatement = ({ memberId = null, from, to }, format) =>
  download(memberId ? `/statements/members/${memberId}` : '/statements/mine', { from, to, format });
