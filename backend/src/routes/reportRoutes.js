const express = require('express');
const controller = require('../controllers/reportController');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
// Shared with statements, so both count towards the same limit (30 files per 10 minutes).
const { exportLimiter } = require('../middleware/exportLimiter');

const router = express.Router();
const staff = requireRole('admin', 'moderator');

router.use(authenticate);

// Members
router.get('/mine/transactions', requireRole('member'), controller.myTransactions);
router.get('/mine/transactions/export', requireRole('member'), exportLimiter, controller.exportMyTransactions);

// Staff (Admin and Moderator: view and export)
router.get('/', staff, controller.list);
router.get('/:key', staff, controller.run);
router.get('/:key/export', staff, exportLimiter, controller.exportReport);

module.exports = router;
