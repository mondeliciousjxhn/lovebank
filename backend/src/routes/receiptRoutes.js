const express = require('express');
const controller = require('../controllers/documentController');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { receiptLimiter } = require('../middleware/exportLimiter');

const router = express.Router();
router.use(authenticate);

// :kind is "contribution" or "loan"; :paymentId is the payment's id.
// Members: only their own payments (checked against the member in the login token).
router.get('/mine/:kind/:paymentId', requireRole('member'), receiptLimiter, controller.myReceipt);

// Admin and Moderator: any payment.
router.get('/:kind/:paymentId', requireRole('admin', 'moderator'), receiptLimiter, controller.receipt);

module.exports = router;
