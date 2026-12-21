const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/systemController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { exportLimiter, backupLimiter } = require('../middleware/exportLimiter');

const router = express.Router();
// Admin only.
router.use(authenticate, requireRole('admin'));

router.get('/fresh-start', controller.freshStartPreview);
// Rate-limited, because it checks the Admin's password.
router.post('/fresh-start', exportLimiter,
  body('phrase').isString().withMessage('Type FRESH START to confirm.'),
  body('password').isString().isLength({ min: 1, max: 200 }).withMessage('Please enter your password.'),
  body('clear_audit_logs').optional().isBoolean({ strict: true }).withMessage('clear_audit_logs must be true or false.'),
  validate, controller.freshStart);

router.get('/backup', controller.lastBackup);
// POST, so the password is never part of an address.
router.post('/backup', backupLimiter,
  body('password').isString().isLength({ min: 1, max: 200 }).withMessage('Please enter your password.'),
  validate, controller.downloadBackup);

module.exports = router;
