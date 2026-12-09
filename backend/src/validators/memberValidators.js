const { body, param } = require('express-validator');
const { passwordRule } = require('./authValidators');

const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid member id.');

const optionalText = (field, max, label) =>
  body(field)
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max }).withMessage(`${label} must be at most ${max} characters.`);

const contactRule = body('contact_number')
  .optional({ values: 'falsy' })
  .isString().trim()
  .matches(/^[0-9+()\-\s]{7,20}$/).withMessage('Contact number may only contain digits, spaces, + ( ) and -.');

const emailRule = body('email')
  .optional({ values: 'falsy' })
  .isString().trim()
  .isEmail().withMessage('Email address is not valid.')
  .isLength({ max: 150 }).withMessage('Email must be at most 150 characters.');

const registerMemberRules = [
  body('first_name').isString().trim().notEmpty().withMessage('First name is required.')
    .isLength({ max: 100 }).withMessage('First name must be at most 100 characters.'),
  optionalText('middle_name', 100, 'Middle name'),
  body('last_name').isString().trim().notEmpty().withMessage('Last name is required.')
    .isLength({ max: 100 }).withMessage('Last name must be at most 100 characters.'),
  contactRule,
  emailRule,
  optionalText('address', 500, 'Address'),
  body('number_of_heads').isInt({ min: 1, max: 100 }).withMessage('Number of Heads must be a whole number from 1 to 100.').toInt(),
  body('username')
    .isString().trim()
    .isLength({ min: 3, max: 50 }).withMessage('Username must be 3 to 50 characters.')
    .matches(/^[A-Za-z0-9._-]+$/).withMessage('Username may only contain letters, numbers, dots, dashes and underscores.'),
  passwordRule('password'),
];

const updateMemberRules = [
  idParam,
  body('first_name').optional().isString().trim().notEmpty().withMessage('First name cannot be empty.')
    .isLength({ max: 100 }).withMessage('First name must be at most 100 characters.'),
  optionalText('middle_name', 100, 'Middle name'),
  body('last_name').optional().isString().trim().notEmpty().withMessage('Last name cannot be empty.')
    .isLength({ max: 100 }).withMessage('Last name must be at most 100 characters.'),
  contactRule,
  emailRule,
  optionalText('address', 500, 'Address'),
];

const changeHeadsRules = [
  idParam,
  body('number_of_heads').isInt({ min: 1, max: 100 }).withMessage('Number of Heads must be a whole number from 1 to 100.').toInt(),
  optionalText('reason', 300, 'Reason'),
];

const statusRules = [
  idParam,
  body('status').isIn(['active', 'inactive']).withMessage('Status must be active or inactive.'),
];

const resetPasswordRules = [idParam, passwordRule('password')];

const selfUpdateRules = [contactRule, emailRule, optionalText('address', 500, 'Address')];

module.exports = {
  idParam,
  registerMemberRules,
  updateMemberRules,
  changeHeadsRules,
  statusRules,
  resetPasswordRules,
  selfUpdateRules,
};
