const { body, param } = require('express-validator');
const { isValidIsoDate } = require('../utils/dates');
const { isValidAmount } = require('../utils/money');
const { isValidRate } = require('../utils/loanMath');

// Phase 19: the only methods for new payments. Old records may still say maya or other.
const PAYMENT_METHODS = ['cash', 'gcash', 'maribank', 'bank_transfer'];
const MAX_TERM = 60;

const idParam = param('id').isInt({ min: 1 }).withMessage('Invalid record id.');
const paymentIdParam = param('paymentId').isInt({ min: 1 }).withMessage('Invalid payment id.');
const adjustmentIdParam = param('adjustmentId').isInt({ min: 1 }).withMessage('Invalid adjustment id.');

const amountRule = (field, label) =>
  body(field)
    .custom((value) => isValidAmount(value))
    .withMessage(`${label} must be a positive number with at most 2 decimals, for example 5000 or 2500.50.`);

const optionalAmountRule = (field, label) =>
  body(field)
    .optional({ values: 'falsy' })
    .custom((value) => isValidAmount(value))
    .withMessage(`${label} must be a positive number with at most 2 decimals.`);

const dateRule = (field, label) =>
  body(field).custom((value) => isValidIsoDate(value)).withMessage(`${label} must be a valid date (YYYY-MM-DD).`);

const optionalDateRule = (field, label) =>
  body(field)
    .optional({ values: 'falsy' })
    .custom((value) => isValidIsoDate(value))
    .withMessage(`${label} must be a valid date (YYYY-MM-DD).`);

const termRule = (field, optional = false) => {
  const chain = optional ? body(field).optional({ values: 'falsy' }) : body(field);
  return chain.isInt({ min: 1, max: MAX_TERM }).withMessage(`Term must be 1 to ${MAX_TERM} months.`);
};

const interestRules = [
  body('interest_method')
    .optional({ values: 'falsy' })
    .isIn(['none', 'flat']).withMessage('Interest method must be "none" or "flat".'),
  body('interest_rate')
    .optional({ values: 'null' })
    .custom((value) => value === '' || isValidRate(value))
    .withMessage('Interest rate must be 0 to 100 (percent per month) with at most 3 decimals.'),
];

const releaseNowRules = [
  body('release_now').optional().isBoolean({ strict: true }).withMessage('"release_now" must be true or false.'),
  optionalDateRule('release_date', 'Release date'),
];

const remarksRule = (field = 'remarks', max = 500) =>
  body(field)
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max }).withMessage(`Remarks must be at most ${max} characters.`);

const reasonRule = (field = 'reason') =>
  body(field)
    .isString().withMessage('Please give a reason (3 to 300 characters).')
    .trim()
    .isLength({ min: 3, max: 300 }).withMessage('Please give a reason (3 to 300 characters).');

const registerLoanRules = [
  body('member_id').isInt({ min: 1 }).withMessage('Please choose a member.'),
  amountRule('principal', 'Loan amount'),
  dateRule('loan_date', 'Loan date'),
  termRule('term_months'),
  ...interestRules,
  remarksRule(),
  ...releaseNowRules,
];

const releaseRules = [idParam, optionalDateRule('release_date', 'Release date')];

const paymentRules = [
  idParam,
  amountRule('amount', 'Amount'),
  dateRule('payment_date', 'Payment date'),
  body('payment_method')
    .isIn(PAYMENT_METHODS)
    .withMessage(`Payment method must be one of: ${PAYMENT_METHODS.join(', ')}.`),
  body('reference_number')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 100 }).withMessage('Reference number must be at most 100 characters.'),
  remarksRule(),
  body('confirm_duplicate').optional().isBoolean({ strict: true }),
];

const voidPaymentRules = [paymentIdParam, reasonRule()];
const voidAdjustmentRules = [adjustmentIdParam, reasonRule()];
const cancelRules = [idParam, reasonRule()];

// Approving a loan: an optional note.
const approveLoanRules = [
  idParam,
  body('note')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 300 }).withMessage('Note must be at most 300 characters.'),
];

// Signed amount: "500" reduces the balance, "-500" adds to it.
const adjustmentRules = [
  idParam,
  body('amount')
    .custom((value) => {
      const text = String(value);
      if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return false;
      return isValidAmount(text.replace(/^-/, ''));
    })
    .withMessage('Amount must be a non-zero number with at most 2 decimals (use a minus sign to add to the balance).'),
  reasonRule(),
];

// ---- applications ----

const submitApplicationRules = [
  amountRule('amount', 'Amount'),
  termRule('term_months'),
  body('purpose')
    .isString().withMessage('Please describe the purpose of the loan (3 to 500 characters).')
    .trim()
    .isLength({ min: 3, max: 500 }).withMessage('Please describe the purpose of the loan (3 to 500 characters).'),
];

const approveApplicationRules = [
  idParam,
  optionalAmountRule('principal', 'Loan amount'),
  termRule('term_months', true),
  optionalDateRule('loan_date', 'Loan date'),
  ...interestRules,
  remarksRule(),
  remarksRule('note', 300),
  ...releaseNowRules,
];

const rejectApplicationRules = [idParam, reasonRule('note')];

// ---- settings ----

const loanSettingsRules = [
  body('default_interest_rate')
    .optional()
    .custom((value) => isValidRate(value))
    .withMessage('Interest rate must be 0 to 100 (percent per month) with at most 3 decimals.'),
  body('default_interest_method')
    .optional()
    .isIn(['none', 'flat']).withMessage('Interest method must be "none" or "flat".'),
  body('max_active_loans_per_member')
    .optional()
    .isInt({ min: 1, max: 20 }).withMessage('The loan limit must be 1 to 20.'),
  body('loan_approval_required')
    .optional()
    .isBoolean({ strict: true }).withMessage('"loan_approval_required" must be true or false.'),
  body('reason')
    .optional({ values: 'falsy' })
    .isString().trim()
    .isLength({ max: 300 }).withMessage('Reason must be at most 300 characters.'),
];

module.exports = {
  idParam,
  registerLoanRules,
  releaseRules,
  paymentRules,
  voidPaymentRules,
  adjustmentRules,
  voidAdjustmentRules,
  cancelRules,
  approveLoanRules,
  submitApplicationRules,
  approveApplicationRules,
  rejectApplicationRules,
  loanSettingsRules,
};
