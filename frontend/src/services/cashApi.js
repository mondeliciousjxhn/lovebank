import api from './api';

export const getCashSummary = () => api.get('/cash/summary').then((r) => r.data);
export const listCashEntries = (params) => api.get('/cash/entries', { params }).then((r) => r.data);
export const createCashEntry = (payload) => api.post('/cash/entries', payload).then((r) => r.data);
export const voidCashEntry = (id, reason) =>
  api.post(`/cash/entries/${id}/void`, { reason }).then((r) => r.data);
