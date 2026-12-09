const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { verifyToken } = require('../utils/jwt');
const userModel = require('../models/userModel');

// Checks the token AND re-reads the user from the database on every request,
// so deactivating an account or changing a role takes effect immediately.
function buildAuthenticate(allowPendingPasswordChange) {
  return asyncHandler(async (req, res, next) => {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new AppError('Please log in.', 401, 'UNAUTHENTICATED');
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      throw new AppError('Your session has expired. Please log in again.', 401, 'UNAUTHENTICATED');
    }

    const user = await userModel.findById(payload.sub);
    if (!user || user.status !== 'active') {
      throw new AppError('Your account is not active.', 401, 'UNAUTHENTICATED');
    }
    // Logged out, password changed/reset or deactivated since this token was made.
    if ((payload.ver || 0) !== user.token_version) {
      throw new AppError('Your session has ended. Please log in again.', 401, 'SESSION_ENDED');
    }
    if (user.must_change_password && !allowPendingPasswordChange) {
      throw new AppError('You must change your password first.', 403, 'PASSWORD_CHANGE_REQUIRED');
    }

    req.user = {
      id: user.id,
      username: user.username,
      role: user.role, // role always comes from the database, never from the token
      status: user.status,
      mustChangePassword: user.must_change_password,
    };
    next();
  });
}

// Normal protected routes: blocked until the password has been changed.
const authenticate = buildAuthenticate(false);
// Only for /me, /logout and /change-password.
const authenticateAllowPasswordChange = buildAuthenticate(true);

module.exports = { authenticate, authenticateAllowPasswordChange };
