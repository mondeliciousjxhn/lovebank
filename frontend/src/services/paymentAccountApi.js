import api from './api';

// The "Pay by QR" cards. Reading: anyone signed in. Changing: Admin only, with their password.
export const listPaymentAccounts = () => api.get('/payment-accounts').then((r) => r.data.accounts);
export const savePaymentAccount = (id, data) =>
  (id ? api.put(`/payment-accounts/${id}`, data) : api.post('/payment-accounts', data)).then((r) => r.data.account);
export const deletePaymentAccount = (id, password) =>
  api.post(`/payment-accounts/${id}/delete`, { password }).then((r) => r.data);
