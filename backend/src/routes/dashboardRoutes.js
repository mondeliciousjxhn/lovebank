const express = require('express');
const controller = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');

const router = express.Router();

router.use(authenticate);
router.get('/staff', requireRole('admin', 'moderator'), controller.staff);
router.get('/member', requireRole('member'), controller.member);

module.exports = router;
