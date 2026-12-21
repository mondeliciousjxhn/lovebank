const express = require('express');
const controller = require('../controllers/settingsController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const v = require('../validators/contributionValidators');
const loanRules = require('../validators/loanValidators');

const router = express.Router();

router.use(authenticate, requireRole('admin', 'moderator'));

router.get('/contribution', controller.getContribution);
// The service checks whether a Moderator has been allowed to do this.
router.put('/head-value', v.headValueRules, validate, controller.changeHeadValue);
// Only an Admin decides whether Moderators may change the value per Head.
router.put(
  '/moderator-head-value',
  requireRole('admin'),
  v.moderatorPermissionRules,
  validate,
  controller.setModeratorPermission
);

// Only an Admin chooses the month in which December's cutoffs are paid.
router.put('/december-month', requireRole('admin'), v.decemberMonthRules, validate, controller.setDecemberMonth);

// Loan settings: staff can read them, only an Admin can change them.
router.get('/loan', controller.getLoan);
router.put('/loan', requireRole('admin'), loanRules.loanSettingsRules, validate, controller.updateLoan);

module.exports = router;
