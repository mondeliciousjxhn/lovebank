import api from './api';

export const loginRequest = (username, password) =>
  api.post('/auth/login', { username, password }).then((r) => r.data);

export const logoutRequest = () => api.post('/auth/logout');

export const getMe = () => api.get('/auth/me').then((r) => r.data.user);

export const changePasswordRequest = (currentPassword, newPassword) =>
  api.post('/auth/change-password', { currentPassword, newPassword }).then((r) => r.data);
