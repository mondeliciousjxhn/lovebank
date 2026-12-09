const express = require('express');
const controller = require('../controllers/loanController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const v = require('../validators/loanValidators');

const router = express.Router();

router.use(authenticate);

// ---- Anyone logged in: a preview of interest and instalments (members get the default rate) ----
router.get('/quote', controller.quote);

// ---- Members: only their own loans and applications (never an id from another member) ----
router.get('/mine', requireRole('member'), controller.mine);
router.get('/mine/payments', requireRole('member'), controller.minePayments);
router.get('/mine/applications', requireRole('member'), controller.myApplications);
router.post('/mine/applications', requireRole('member'), v.submitApplicationRules, validate, controller.submitApplication);
router.post('/mine/applications/:id/withdraw', requireRole('member'), v.idParam, validate, controller.withdrawApplication);
router.get('/mine/:id', requireRole('member'), v.idParam, validate, controller.mineOne);

// ---- Everything below: Admin and Moderator only ----
router.use(requireRole('admin', 'moderator'));

router.get('/', controller.list);
router.post('/', v.registerLoanRules, validate, controller.register);
router.get('/payments', controller.listPayments);
router.post('/payments/:paymentId/void', v.voidPaymentRules, validate, controller.voidPayment);
router.post('/adjustments/:adjustmentId/void', v.voidAdjustmentRules, validate, controller.voidAdjustment);

router.get('/applications', controller.listApplications);
router.get('/applications/:id', v.idParam, validate, controller.getApplication);
router.post('/applications/:id/approve', v.approveApplicationRules, validate, controller.approveApplication);
router.post('/applications/:id/reject', v.rejectApplicationRules, validate, controller.rejectApplication);

router.get('/:id', v.idParam, validate, controller.getOne);
router.post('/:id/approve', v.approveLoanRules, validate, controller.approve);
router.post('/:id/reject', v.cancelRules, validate, controller.reject);
router.post('/:id/release', v.releaseRules, validate, controller.release);
router.post('/:id/payments', v.paymentRules, validate, controller.recordPayment);
router.post('/:id/adjustments', v.adjustmentRules, validate, controller.addAdjustment);
router.post('/:id/cancel', v.cancelRules, validate, controller.cancel);

module.exports = router;
