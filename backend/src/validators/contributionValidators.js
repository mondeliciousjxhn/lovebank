const { body, param } = require('express-validator');
const { isValidIsoDate } = require('../utils/dates');
const { isValidAmount } = require('../utils/money');

const PAYMENT_METHODS = ['cash', 'gcash', 'maya', 'bank_transfer', 'other'];

const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid record id.');
const paymentIdParam = param('paymentId').isInt({ min: 1 }).withMessage('Invalid payment id.');

const paymentFields = [
  body('amount')
    .custom((value) => isValidAmount(value))
    .withMessage('Amount must be a positive number with at most 2 decimals, for example 500 or 1250.50.'),
  body('payment_date')
    .custom((value) => isValidIsoDate(value))
    .withMessage('Payment date must be a valid date (YYYY-MM-DD).'),
  body('payment_method')
    .isIn(PAYMENT_METHODS)
    .withMessage(`Payment method must be one of: ${PAYMENT_METHODS.join(', ')}.`),
  body('reference_number')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 100 }).withMessage('Reference number must be at most 100 characters.'),
  body('remarks')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 500 }).withMessage('Remarks must be at most 500 characters.'),
];
const recordPaymentRules = [idParam, ...paymentFields];
// Phase 14: an advance payment for a member (the id is the member's).
const advanceRules = [param('id').isInt({ min: 1 }).withMessage('Invalid member id.'), ...paymentFields];

const voidRules = [
  paymentIdParam,
  body('reason')
    .isString().trim()
    .isLength({ min: 3, max: 300 }).withMessage('Please give a reason (3 to 300 characters).'),
];

const markRules = [
  idParam,
  body('remarks')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 500 }).withMessage('Remarks must be at most 500 characters.'),
];

const headValueRules = [
  body('value')
    .custom((value) => isValidAmount(value))
    .withMessage('Value per Head must be a positive number with at most 2 decimals.'),
  body('reason')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 300 }).withMessage('Reason must be at most 300 characters.'),
];

const moderatorPermissionRules = [
  body('enabled').isBoolean({ strict: true }).withMessage('"enabled" must be true or false.'),
];

const decemberMonthRules = [
  body('month').isInt({ min: 1, max: 11 }).withMessage('Choose a month from January to November.'),
];

module.exports = {
  idParam,
  paymentIdParam,
  recordPaymentRules,
  advanceRules,
  voidRules,
  markRules,
  headValueRules,
  moderatorPermissionRules,
  decemberMonthRules,
};
