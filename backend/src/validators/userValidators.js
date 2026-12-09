const { body, param } = require('express-validator');
const { passwordRule } = require('./authValidators');

const createUserRules = [
  body('username')
    .isString().trim()
    .isLength({ min: 3, max: 50 }).withMessage('Username must be 3 to 50 characters.')
    .matches(/^[A-Za-z0-9._-]+$/).withMessage('Username may only contain letters, numbers, dots, dashes and underscores.'),
  passwordRule('password'),
  body('role').isIn(['admin', 'moderator']).withMessage('Role must be admin or moderator.'),
];

const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid account.');
const resetPasswordRules = [idParam, passwordRule('password')];
const statusRules = [idParam];

module.exports = { createUserRules, resetPasswordRules, statusRules };
