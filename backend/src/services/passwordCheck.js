const AppError = require('../utils/AppError');
const { comparePassword } = require('../utils/password');
const userModel = require('../models/userModel');

// Asks an Admin for their password again before a sensitive action.
async function confirmPassword(userId, password, consequence) {
  const user = await userModel.findById(userId);
  // Not 401: a wrong password here must not log the Admin out.
  if (!user || user.role !== 'admin' || !(await comparePassword(String(password || ''), user.password_hash))) {
    throw new AppError(`Your password is not correct. ${consequence}`, 400, 'WRONG_PASSWORD');
  }
}

module.exports = { confirmPassword };
