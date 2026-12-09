const express = require('express');
const controller = require('../controllers/reportController');
const { authenticate } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');
const requireRole = require('../middleware/requireRole');

const router = express.Router();
const staff = requireRole('admin', 'moderator');

// Making files is heavy work: at most 30 exports per 10 minutes per user.
const exportLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: Number(process.env.EXPORT_LIMIT_PER_10_MIN) || 30,
  keyGenerator: (req) => `user-${req.user.id}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many exports. Please wait a few minutes and try again.', code: 'TOO_MANY_EXPORTS' },
});

router.use(authenticate);

// Members
router.get('/mine/transactions', requireRole('member'), controller.myTransactions);
router.get('/mine/transactions/export', requireRole('member'), exportLimiter, controller.exportMyTransactions);

// Staff (Admin and Moderator: view and export)
router.get('/', staff, controller.list);
router.get('/:key', staff, controller.run);
router.get('/:key/export', staff, exportLimiter, controller.exportReport);

module.exports = router;
