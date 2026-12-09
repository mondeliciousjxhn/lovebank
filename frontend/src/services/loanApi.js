import api from './api';

// ---- staff ----
export const listLoans = (params) => api.get('/loans', { params }).then((r) => r.data);
export const getLoan = (id) => api.get(`/loans/${id}`).then((r) => r.data);
export const registerLoan = (payload) => api.post('/loans', payload).then((r) => r.data);
export const releaseLoan = (id, releaseDate) =>
  api.post(`/loans/${id}/release`, { release_date: releaseDate || undefined }).then((r) => r.data);
export const recordLoanPayment = (id, payload) =>
  api.post(`/loans/${id}/payments`, payload).then((r) => r.data);
export const voidLoanPayment = (paymentId, reason) =>
  api.post(`/loans/payments/${paymentId}/void`, { reason }).then((r) => r.data);
export const addLoanAdjustment = (id, amount, reason) =>
  api.post(`/loans/${id}/adjustments`, { amount, reason }).then((r) => r.data);
export const voidLoanAdjustment = (adjustmentId, reason) =>
  api.post(`/loans/adjustments/${adjustmentId}/void`, { reason }).then((r) => r.data);
export const approveLoan = (id, note) => api.post(`/loans/${id}/approve`, { note: note || undefined }).then((r) => r.data);
export const rejectLoan = (id, reason) => api.post(`/loans/${id}/reject`, { reason }).then((r) => r.data);
export const cancelLoan = (id, reason) => api.post(`/loans/${id}/cancel`, { reason }).then((r) => r.data);
export const listLoanPayments = (params) => api.get('/loans/payments', { params }).then((r) => r.data);
export const getLoanQuote = (params) => api.get('/loans/quote', { params }).then((r) => r.data);

export const listApplications = (params) => api.get('/loans/applications', { params }).then((r) => r.data);
export const approveApplication = (id, payload) =>
  api.post(`/loans/applications/${id}/approve`, payload).then((r) => r.data);
export const rejectApplication = (id, note) =>
  api.post(`/loans/applications/${id}/reject`, { note }).then((r) => r.data);

// ---- a member's own loans ----
export const listMyLoans = (params) => api.get('/loans/mine', { params }).then((r) => r.data);
export const getMyLoan = (id) => api.get(`/loans/mine/${id}`).then((r) => r.data);
export const listMyLoanPayments = (params) => api.get('/loans/mine/payments', { params }).then((r) => r.data);
export const listMyApplications = (params) =>
  api.get('/loans/mine/applications', { params }).then((r) => r.data);
export const submitApplication = (payload) =>
  api.post('/loans/mine/applications', payload).then((r) => r.data);
export const withdrawApplication = (id) =>
  api.post(`/loans/mine/applications/${id}/withdraw`).then((r) => r.data);
