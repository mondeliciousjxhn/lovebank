// Makes an easy-to-read temporary password: 6 letters + 4 digits (no look-alike characters).
export function generateTempPassword() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const pick = (chars, count) =>
    Array.from(crypto.getRandomValues(new Uint32Array(count)), (n) => chars[n % chars.length]).join('');
  return pick(letters, 6) + pick(digits, 4);
}
