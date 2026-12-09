const asyncHandler = require('../utils/asyncHandler');
const userService = require('../services/userService');

exports.list = asyncHandler(async (req, res) => {
  const users = await userService.listAccounts();
  res.json({ users });
});

exports.create = asyncHandler(async (req, res) => {
  const user = await userService.createAccount(req.body, req.user, req.ip);
  res.status(201).json({ user });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  const user = await userService.resetStaffPassword(req.params.id, req.body.password, req.user, req.ip);
  res.json({ user, message: `Temporary password set for ${user.username}. They must change it at next login.` });
});

exports.deactivate = asyncHandler(async (req, res) => {
  const user = await userService.setStaffStatus(req.params.id, 'inactive', req.user, req.ip);
  res.json({ user, message: `${user.username} has been deactivated and signed out.` });
});

exports.activate = asyncHandler(async (req, res) => {
  const user = await userService.setStaffStatus(req.params.id, 'active', req.user, req.ip);
  res.json({ user, message: `${user.username} has been reactivated.` });
});
