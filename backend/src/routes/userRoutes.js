const express = require('express');
const controller = require('../controllers/userController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { createUserRules, resetPasswordRules, statusRules } = require('../validators/userValidators');

const router = express.Router();

// Everything here is Admin only, enforced on the server.
router.use(authenticate, requireRole('admin'));

router.get('/', controller.list);
router.post('/', createUserRules, validate, controller.create);
router.post('/:id/reset-password', resetPasswordRules, validate, controller.resetPassword);
router.post('/:id/deactivate', statusRules, validate, controller.deactivate);
router.post('/:id/activate', statusRules, validate, controller.activate);

module.exports = router;
