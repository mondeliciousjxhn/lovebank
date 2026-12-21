import api from './api';

export const listReports = () => api.get('/reports').then((r) => r.data);
export const runReport = (key, params) => api.get(`/reports/${key}`, { params }).then((r) => r.data);
export const getMyTransactions = (params) => api.get('/reports/mine/transactions', { params }).then((r) => r.data);

// Saves a file made by the server (request: an API call with responseType 'blob') with the server's file name.
export async function saveFile(request, fallbackName) {
  let response;
  try {
    response = await request;
  } catch (err) {
    // Error bodies arrive as a Blob too: turn them back into JSON so the message can be shown.
    const blob = err.response?.data;
    if (blob instanceof Blob) {
      try { err.response.data = JSON.parse(await blob.text()); } catch { /* leave as is */ }
    }
    throw err;
  }
  const disposition = response.headers['content-disposition'] || '';
  const name = (disposition.match(/filename="([^"]+)"/) || [])[1] || fallbackName;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(response.data);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return name;
}

// Downloads a PDF or Excel file.
export const download = (url, params) =>
  saveFile(api.get(url, { params, responseType: 'blob' }), `lovebank-report.${params.format}`);

export const exportReport = (key, params, format) => download(`/reports/${key}/export`, { ...params, format });
export const exportMyTransactions = (params, format) => download('/reports/mine/transactions/export', { ...params, format });
