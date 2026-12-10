import api from './api';

// Public: works before signing in.
export const getAbout = () => api.get('/about').then((r) => r.data);
