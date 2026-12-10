import api from './api';

// Fresh Start (Admin only).
export const getFreshStartPreview = () => api.get('/system/fresh-start').then((r) => r.data);
export const runFreshStart = ({ phrase, password, clearAuditLogs }) =>
  api.post('/system/fresh-start', { phrase, password, clear_audit_logs: clearAuditLogs }).then((r) => r.data);
