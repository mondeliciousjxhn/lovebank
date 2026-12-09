// Money is handled in whole centavos (integers) so there are no floating point surprises.
const toCents = (value) => Math.round(parseFloat(value) * 100);
const fromCents = (cents) => (cents / 100).toFixed(2);
const formatPeso = (value) =>
  `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Accepts 1 to 10,000,000 with at most 2 decimals, e.g. "500", "1234.5", "1,000.00" is NOT accepted.
const isValidAmount = (value) => {
  const text = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return false;
  const cents = toCents(text);
  return cents >= 1 && cents <= 1000000000;
};

module.exports = { toCents, fromCents, formatPeso, isValidAmount };
