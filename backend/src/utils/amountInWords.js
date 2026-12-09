// Writes a peso amount in words for receipts, e.g. "1234.50" ->
// "One thousand two hundred thirty-four pesos and 50/100".
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function underThousand(n) {
  const parts = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

function wholeNumberInWords(n) {
  if (n === 0) return 'zero';
  const groups = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  const parts = [];
  for (const [size, name] of groups) {
    if (n >= size) {
      parts.push(`${underThousand(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0) parts.push(underThousand(n));
  return parts.join(' ');
}

function amountInWords(value) {
  const cents = Math.round(parseFloat(value) * 100);
  if (!Number.isFinite(cents) || cents < 0) return '';
  const pesos = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, '0');
  const words = wholeNumberInWords(pesos);
  const text = `${words} ${pesos === 1 ? 'peso' : 'pesos'} and ${centavos}/100`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

module.exports = { amountInWords, wholeNumberInWords };
