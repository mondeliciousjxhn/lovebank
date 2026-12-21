import api from './api';

export const getContributionSettings = () =>
  api.get('/settings/contribution').then((r) => r.data);

export const changeHeadValue = (value, reason) =>
  api.put('/settings/head-value', { value, reason }).then((r) => r.data);

export const setModeratorHeadValuePermission = (enabled) =>
  api.put('/settings/moderator-head-value', { enabled }).then((r) => r.data);

export const setDecemberMonth = (month) =>
  api.put('/settings/december-month', { month }).then((r) => r.data);

export const getLoanSettings = () => api.get('/settings/loan').then((r) => r.data);

export const updateLoanSettings = (payload) => api.put('/settings/loan', payload).then((r) => r.data);
