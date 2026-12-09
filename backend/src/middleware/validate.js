const { validationResult } = require('express-validator');

// Place after a list of validation rules. Stops the request if any rule failed.
module.exports = (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  return res.status(422).json({
    message: 'Please check the form and try again.',
    errors: result.array().map((e) => ({ field: e.path, message: e.msg })),
  });
};
