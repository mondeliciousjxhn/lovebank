const express = require('express');
const controller = require('../controllers/contributionController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const v = require('../validators/contributionValidators');

const router = express.Router();

router.use(authenticate);

// ---- Members: only their own records (no ids in the URL, so nothing to tamper with) ----
router.get('/mine', requireRole('member'), controller.mine);
router.get('/mine/payments', requireRole('member'), controller.minePayments);

// ---- Everything below: Admin and Moderator only ----
router.use(requireRole('admin', 'moderator'));

router.get('/periods', controller.periods);
router.get('/payments', controller.listPayments);
router.post('/generate', requireRole('admin'), controller.generate);
router.post('/payments/:paymentId/void', v.voidRules, validate, controller.voidPayment);

router.get('/', controller.list);
router.get('/:id', v.idParam, validate, controller.getOne);
router.post('/:id/payments', v.recordPaymentRules, validate, controller.recordPayment);
router.post('/:id/mark-no-contribution', v.markRules, validate, controller.markNoContribution);
router.post('/:id/clear-mark', v.idParam, validate, controller.clearMark);

module.exports = router;
