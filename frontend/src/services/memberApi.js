import api from './api';

export const listMembers = (params) => api.get('/members', { params }).then((r) => r.data);

export const getMember = (id) => api.get(`/members/${id}`).then((r) => r.data);

export const registerMember = (payload) =>
  api.post('/members', payload).then((r) => r.data.member);

export const updateMember = (id, payload) =>
  api.patch(`/members/${id}`, payload).then((r) => r.data.member);

export const changeHeads = (id, numberOfHeads, reason) =>
  api.patch(`/members/${id}/heads`, { number_of_heads: numberOfHeads, reason }).then((r) => r.data.member);

export const setMemberStatus = (id, status) =>
  api.patch(`/members/${id}/status`, { status }).then((r) => r.data.member);

export const resetMemberPassword = (id, password) =>
  api.post(`/members/${id}/reset-password`, { password }).then((r) => r.data);

// A member's own profile
export const getMyProfile = () => api.get('/members/me').then((r) => r.data);

export const updateMyProfile = (payload) =>
  api.patch('/members/me', payload).then((r) => r.data.member);

// Phase 14: advance contributions for the current cycle (staff).
export const getAdvanceSummary = (id) => api.get(`/members/${id}/advance`).then((r) => r.data);
export const recordAdvance = (id, payload) => api.post(`/members/${id}/advance`, payload).then((r) => r.data);
