const AppError = require('../utils/AppError');
const { hashPassword, comparePassword } = require('../utils/password');
const { signToken } = require('../utils/jwt');
const userModel = require('../models/userModel');
const { logAudit } = require('./auditService');

// Compared against when the username doesn't exist, so response time looks the same.
const dummyHashPromise = hashPassword('not-a-real-password-1');

const publicUser = (user) => ({
  id: user.id,
  username: user.username,
  role: user.role,
  status: user.status,
  mustChangePassword: user.must_change_password,
});

async function login(username, password, ip) {
  const user = await userModel.findByUsername(username);
  const hash = user ? user.password_hash : await dummyHashPromise;
  const passwordMatches = await comparePassword(password, hash);

  if (!user || !passwordMatches) {
    await logAudit({
      userId: user ? user.id : null,
      action: 'login_failed',
      module: 'auth',
      recordId: user ? user.id : null,
      // The typed name is kept only when it is a real account: people sometimes type their
      // password into the username box by mistake, and that must never be stored.
      newValues: user ? { username: user.username } : { unknown_username: true },
      ip,
    });
    throw new AppError('Invalid username or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'active') {
    throw new AppError('This account is inactive. Please contact the administrator.', 403, 'ACCOUNT_INACTIVE');
  }

  await userModel.touchLastLogin(user.id);
  await logAudit({ userId: user.id, action: 'login', module: 'auth', recordId: user.id, ip });

  return { token: signToken(user), user: publicUser(user) };
}

async function changePassword(userId, currentPassword, newPassword, ip) {
  const user = await userModel.findById(userId);
  const matches = await comparePassword(currentPassword, user.password_hash);
  if (!matches) {
    throw new AppError('Current password is incorrect.', 400, 'WRONG_PASSWORD');
  }
  const updated = await userModel.updatePassword(user.id, await hashPassword(newPassword));
  await logAudit({ userId: user.id, action: 'change_password', module: 'auth', recordId: user.id, ip });
  // Other devices are signed out; this device gets a fresh token so it stays signed in.
  return { token: signToken(updated), user: publicUser(updated) };
}

// Ends every session of the user, on every device.
async function logout(userId, ip) {
  await userModel.bumpTokenVersion(userId);
  await logAudit({ userId, action: 'logout', module: 'auth', recordId: userId, ip });
}

module.exports = { login, changePassword, logout };
