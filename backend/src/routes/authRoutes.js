const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('../controllers/authController');
const validate = require('../middleware/validate');
const { authenticateAllowPasswordChange } = require('../middleware/auth');
const { loginRules, changePasswordRules } = require('../validators/authValidators');

const router = express.Router();

// 10 failed attempts per 15 minutes per IP address
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
});

router.post('/login', loginLimiter, loginRules, validate, controller.login);
router.post('/logout', authenticateAllowPasswordChange, controller.logout);
router.get('/me', authenticateAllowPasswordChange, controller.me);
router.post(
  '/change-password',
  authenticateAllowPasswordChange,
  changePasswordRules,
  validate,
  controller.changePassword
);

module.exports = router;
