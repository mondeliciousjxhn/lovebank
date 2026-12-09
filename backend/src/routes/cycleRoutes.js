const express = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/cycleController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { exportLimiter, receiptLimiter } = require('../middleware/exportLimiter');

const router = express.Router();
router.use(authenticate);

const yearParam = param('year').isInt({ min: 2000, max: 2100 }).withMessage('Invalid cycle year.');
const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid payout id.');

// ---- Members: their own estimate and payouts (the member comes from the login token) ----
router.get('/mine', requireRole('member'), controller.mine);
router.get('/mine/payouts/:id/voucher', requireRole('member'), idParam, validate, receiptLimiter, controller.myVoucher);

// ---- Admin and Moderator: view ----
router.use(requireRole('admin', 'moderator'));
router.get('/current', controller.current);
router.get('/payouts/:id/voucher', idParam, validate, receiptLimiter, controller.voucher);
router.get('/:year/payouts', yearParam, validate, controller.payouts);
router.get('/:year/payouts/export', yearParam, validate, exportLimiter, controller.exportPayouts);

// ---- Admin only: close a cycle, void a voucher ----
router.post('/:year/close', requireRole('admin'), yearParam,
  body('confirm').equals('true').withMessage('Please confirm closing the cycle.'), validate, controller.close);
router.post('/payouts/:id/void', requireRole('admin'), idParam,
  body('reason').isString().withMessage('Please give a reason (3 to 300 characters).').trim()
    .isLength({ min: 3, max: 300 }).withMessage('Please give a reason (3 to 300 characters).'),
  validate, controller.voidPayout);

module.exports = router;
