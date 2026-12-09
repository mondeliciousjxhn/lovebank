const { body } = require('express-validator');

const passwordRule = (field) =>
  body(field)
    .isString().withMessage('Password is required.')
    .isLength({ min: 8, max: 72 }).withMessage('Password must be 8 to 72 characters.')
    .matches(/[A-Za-z]/).withMessage('Password must contain at least one letter.')
    .matches(/\d/).withMessage('Password must contain at least one number.');

const loginRules = [
  body('username').isString().trim().notEmpty().withMessage('Username is required.'),
  body('password').isString().notEmpty().withMessage('Password is required.'),
];

const changePasswordRules = [
  body('currentPassword').isString().notEmpty().withMessage('Current password is required.'),
  passwordRule('newPassword'),
  body('newPassword')
    .custom((value, { req }) => value !== req.body.currentPassword)
    .withMessage('New password must be different from the current password.'),
];

module.exports = { passwordRule, loginRules, changePasswordRules };
