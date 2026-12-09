const express = require('express');
const controller = require('../controllers/cashController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const v = require('../validators/cashValidators');

const router = express.Router();

router.use(authenticate);

// Staff can see the cash balance (it limits loan releases).
router.get('/summary', requireRole('admin', 'moderator'), controller.summary);

// Manual cash entries: Admin only.
router.get('/entries', requireRole('admin'), controller.listEntries);
router.post('/entries', requireRole('admin'), v.createEntryRules, validate, controller.createEntry);
router.post('/entries/:id/void', requireRole('admin'), v.voidEntryRules, validate, controller.voidEntry);

module.exports = router;
