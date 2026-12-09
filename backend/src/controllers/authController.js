const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');

exports.login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body.username, req.body.password, req.ip);
  res.json(result);
});

exports.logout = asyncHandler(async (req, res) => {
  await authService.logout(req.user.id, req.ip);
  res.json({ message: 'Logged out.' });
});

exports.me = (req, res) => {
  res.json({ user: req.user });
};

exports.changePassword = asyncHandler(async (req, res) => {
  const { token, user } = await authService.changePassword(
    req.user.id, req.body.currentPassword, req.body.newPassword, req.ip
  );
  res.json({ message: 'Password changed successfully.', token, user });
});
