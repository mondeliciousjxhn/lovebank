const { body, param } = require('express-validator');
const { isValidIsoDate } = require('../utils/dates');
const { isValidAmount } = require('../utils/money');

const createEntryRules = [
  body('direction').isIn(['in', 'out']).withMessage('Choose "Cash in" or "Cash out".'),
  body('amount')
    .custom((value) => isValidAmount(value))
    .withMessage('Amount must be a positive number with at most 2 decimals.'),
  body('entry_date')
    .custom((value) => isValidIsoDate(value))
    .withMessage('Date must be a valid date (YYYY-MM-DD).'),
  body('reason')
    .isString().withMessage('Please give a reason (3 to 300 characters).')
    .trim()
    .isLength({ min: 3, max: 300 }).withMessage('Please give a reason (3 to 300 characters).'),
];

const voidEntryRules = [
  param('id').isInt({ min: 1 }).withMessage('Invalid record id.'),
  body('reason')
    .isString().withMessage('Please give a reason (3 to 300 characters).')
    .trim()
    .isLength({ min: 3, max: 300 }).withMessage('Please give a reason (3 to 300 characters).'),
];

module.exports = { createEntryRules, voidEntryRules };
