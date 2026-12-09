// Turns an API error into a message people can read.
export function getErrorMessage(error) {
  const data = error.response?.data;
  if (data?.errors?.length) return data.errors.map((e) => e.message).join(' ');
  if (data?.message) return data.message;
  if (error.request) return 'Cannot reach the server. Please check your connection.';
  return 'Something went wrong. Please try again.';
}
