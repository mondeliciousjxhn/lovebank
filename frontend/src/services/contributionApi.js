import api from './api';

export const listPeriods = () => api.get('/contributions/periods').then((r) => r.data.periods);

export const listContributions = (params) =>
  api.get('/contributions', { params }).then((r) => r.data);

export const getContribution = (id) => api.get(`/contributions/${id}`).then((r) => r.data);

export const recordPayment = (id, payload) =>
  api.post(`/contributions/${id}/payments`, payload).then((r) => r.data);

export const voidPayment = (paymentId, reason) =>
  api.post(`/contributions/payments/${paymentId}/void`, { reason }).then((r) => r.data);

export const markNoContribution = (id, remarks) =>
  api.post(`/contributions/${id}/mark-no-contribution`, { remarks }).then((r) => r.data);

export const clearNoContributionMark = (id) =>
  api.post(`/contributions/${id}/clear-mark`).then((r) => r.data);

export const listPayments = (params) =>
  api.get('/contributions/payments', { params }).then((r) => r.data);

export const generateCutoffs = () => api.post('/contributions/generate').then((r) => r.data);

// A member's own records
export const listMyContributions = (params) =>
  api.get('/contributions/mine', { params }).then((r) => r.data);

export const listMyPayments = (params) =>
  api.get('/contributions/mine/payments', { params }).then((r) => r.data);
