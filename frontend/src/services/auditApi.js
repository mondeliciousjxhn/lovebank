import api from './api';

export const listAuditLogs = (params) => api.get('/audit-logs', { params }).then((r) => r.data);
export const getAuditOptions = () => api.get('/audit-logs/options').then((r) => r.data);
