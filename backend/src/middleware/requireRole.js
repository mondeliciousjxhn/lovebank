const AppError = require('../utils/AppError');

// Usage: requireRole('admin')  or  requireRole('admin', 'moderator')
module.exports = (...allowedRoles) => (req, res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    return next(new AppError('You do not have permission to do this.', 403, 'FORBIDDEN'));
  }
  return next();
};
