import api from './api';
import { saveFile } from './reportApi';

// Backups (Admin only).
export const getLastBackup = () => api.get('/system/backup').then((r) => r.data);
export const downloadBackup = (password) =>
  saveFile(api.post('/system/backup', { password }, { responseType: 'blob' }), 'amity-velora-backup.zip');

// Fresh Start (Admin only).
export const getFreshStartPreview = () => api.get('/system/fresh-start').then((r) => r.data);
export const runFreshStart = ({ phrase, password, clearAuditLogs }) =>
  api.post('/system/fresh-start', { phrase, password, clear_audit_logs: clearAuditLogs }).then((r) => r.data);
