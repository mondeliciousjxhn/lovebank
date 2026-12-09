import api from './api';

export const getStaffDashboard = () => api.get('/dashboard/staff').then((r) => r.data);
export const getMemberDashboard = () => api.get('/dashboard/member').then((r) => r.data);
