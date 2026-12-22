const rateLimit = require('express-rate-limit');

const limiter = (limit, message) => rateLimit({
  windowMs: 10 * 60 * 1000,
  limit,
  keyGenerator: (req) => `user-${req.user.id}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message, code: 'TOO_MANY_EXPORTS' },
});

// Making files is heavy work. Reports and statements share one limit: by default at most
// 30 files per 10 minutes per user.
const exportLimiter = limiter(
  Number(process.env.EXPORT_LIMIT_PER_10_MIN) || 30,
  'Too many exports. Please wait a few minutes and try again.'
);

// Receipts are small, and a treasurer may print many in a row: 120 per 10 minutes.
const receiptLimiter = limiter(
  Number(process.env.RECEIPT_LIMIT_PER_10_MIN) || 120,
  'Too many receipts printed. Please wait a few minutes and try again.'
);

// A backup reads the whole database and checks the Admin's password: 10 tries per 10 minutes.
const backupLimiter = limiter(10, 'Too many backup tries. Please wait a few minutes and try again.');

// Changing a "Pay by QR" card also checks the Admin's password.
const paymentAccountLimiter = limiter(20, 'Too many tries. Please wait a few minutes and try again.');

module.exports = { exportLimiter, receiptLimiter, backupLimiter, paymentAccountLimiter };
