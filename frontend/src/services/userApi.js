import api from './api';

export const listUsers = () => api.get('/users').then((r) => r.data.users);

export const createUser = (payload) => api.post('/users', payload).then((r) => r.data.user);

export const resetUserPassword = (id, password) =>
  api.post(`/users/${id}/reset-password`, { password }).then((r) => r.data);
export const deactivateUser = (id) => api.post(`/users/${id}/deactivate`).then((r) => r.data);
export const activateUser = (id) => api.post(`/users/${id}/activate`).then((r) => r.data);
