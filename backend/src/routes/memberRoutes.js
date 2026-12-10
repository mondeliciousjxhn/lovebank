const express = require('express');
const controller = require('../controllers/memberController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const v = require('../validators/memberValidators');
const cv = require('../validators/contributionValidators');
const advanceController = require('../controllers/advanceController');

const router = express.Router();

router.use(authenticate);

// ---- Members: their own profile only (no id in the URL, so nothing to tamper with) ----
router.get('/me', requireRole('member'), controller.getMine);
router.patch('/me', requireRole('member'), v.selfUpdateRules, validate, controller.updateMine);

// ---- Everything below: Admin and Moderator only ----
router.use(requireRole('admin', 'moderator'));

router.get('/', controller.list);
router.post('/', v.registerMemberRules, validate, controller.create);
router.get('/:id', v.idParam, validate, controller.getOne);
router.patch('/:id', v.updateMemberRules, validate, controller.update);
router.patch('/:id/heads', v.changeHeadsRules, validate, controller.changeHeads);
// Phase 14: advance contributions for the current cycle.
router.get('/:id/advance', v.idParam, validate, advanceController.summary);
router.post('/:id/advance', cv.advanceRules, validate, advanceController.record);
router.patch('/:id/status', v.statusRules, validate, controller.setStatus);
router.post('/:id/reset-password', v.resetPasswordRules, validate, controller.resetPassword);

module.exports = router;
