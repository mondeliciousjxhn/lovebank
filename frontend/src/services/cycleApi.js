import api from './api';
import { download } from './reportApi';

// Yearly cycles and the year-end payout (Phase 13).
export const getCyclePayouts = (year) => api.get(`/cycles/${year}/payouts`).then((r) => r.data);
export const closeCycle = (year) => api.post(`/cycles/${year}/close`, { confirm: true }).then((r) => r.data);
export const voidPayout = (id, reason) => api.post(`/cycles/payouts/${id}/void`, { reason }).then((r) => r.data);
export const exportPayouts = (year, format) => download(`/cycles/${year}/payouts/export`, { format });

// Year-end payouts are for Admin and Moderator only.
export const downloadVoucher = (id) => download(`/cycles/payouts/${id}/voucher`, { format: 'pdf' });
