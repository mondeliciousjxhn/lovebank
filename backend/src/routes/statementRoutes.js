const express = require('express');
const { param } = require('express-validator');
const controller = require('../controllers/documentController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { exportLimiter } = require('../middleware/exportLimiter');

const router = express.Router();
router.use(authenticate);

// Query string: ?from=YYYY-MM-DD&to=YYYY-MM-DD&format=pdf|xlsx|json (json = on-screen preview).
// Members: their own statement only (member from the login token, never from the URL).
router.get('/mine', requireRole('member'), exportLimiter, controller.myStatement);

// Admin and Moderator: any member.
router.get(
  '/members/:memberId',
  requireRole('admin', 'moderator'),
  param('memberId').isInt({ min: 1 }).withMessage('Invalid member id.'),
  validate,
  exportLimiter,
  controller.memberStatement
);

module.exports = router;
