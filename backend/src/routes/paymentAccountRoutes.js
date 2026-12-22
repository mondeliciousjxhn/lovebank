const express = require('express');
const { body, param } = require('express-validator');
const controller = require('../controllers/paymentAccountController');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { paymentAccountLimiter } = require('../middleware/exportLimiter');

const router = express.Router();
router.use(authenticate);

// Everyone signed in may see the cards.
router.get('/', controller.list);

// Changes: Admin only. The larger body (a 1 MB image is about 1.4 MB as text) is read only after
// that check, so nobody else can send large requests.
router.use(requireRole('admin'), paymentAccountLimiter, express.json({ limit: '1500kb' }));

const id = param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Invalid card id.');
const password = body('password').isString().isLength({ min: 1, max: 200 }).withMessage('Please enter your password.');
const text = (field, label, max) => body(field).isString().withMessage(`${label} is required.`).trim()
  .isLength({ min: 1, max }).withMessage(`${label} is required, at most ${max} characters.`);
const flag = (field) => body(field).isBoolean({ strict: true }).withMessage(`${field} must be true or false.`);
const cardRules = [
  password,
  body('method').isIn(['gcash', 'maribank', 'bank_transfer']).withMessage('Choose GCash, MariBank or Bank Transfer.'),
  text('account_name', 'Account name', 100),
  text('account_number', 'Account number', 50),
  flag('for_contribution'),
  flag('for_loan').bail()
    .custom((value, { req }) => value || req.body.for_contribution === true)
    .withMessage('Choose Contribution, Loan or both.'),
  flag('is_active'),
  body('note').optional({ values: 'falsy' }).isString().trim()
    .isLength({ max: 300 }).withMessage('The note must be at most 300 characters.'),
  body('image').optional({ values: 'falsy' }).isString().isBase64().withMessage('The QR image could not be read.'),
  validate,
];

router.post('/', cardRules, controller.create);
router.put('/:id', id, cardRules, controller.update);
// POST, because the password goes in the body.
router.post('/:id/delete', id, password, validate, controller.remove);

module.exports = router;
