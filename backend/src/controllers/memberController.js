const asyncHandler = require('../utils/asyncHandler');
const memberService = require('../services/memberService');

exports.list = asyncHandler(async (req, res) => {
  res.json(await memberService.listMembers(req.query));
});

exports.getOne = asyncHandler(async (req, res) => {
  res.json(await memberService.getMemberDetail(req.params.id));
});

exports.create = asyncHandler(async (req, res) => {
  const member = await memberService.registerMember(req.body, req.user, req.ip);
  res.status(201).json({ member });
});

exports.update = asyncHandler(async (req, res) => {
  const changes = {};
  ['first_name', 'middle_name', 'last_name', 'contact_number', 'email', 'address'].forEach((key) => {
    if (req.body[key] !== undefined) changes[key] = req.body[key];
  });
  const member = await memberService.updateMember(req.params.id, changes, req.user, req.ip);
  res.json({ member });
});

exports.changeHeads = asyncHandler(async (req, res) => {
  const member = await memberService.changeHeads(
    req.params.id,
    req.body.number_of_heads,
    req.body.reason,
    req.user,
    req.ip
  );
  res.json({ member });
});

exports.setStatus = asyncHandler(async (req, res) => {
  const member = await memberService.setStatus(req.params.id, req.body.status, req.user, req.ip);
  res.json({ member });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  await memberService.resetPassword(req.params.id, req.body.password, req.user, req.ip);
  res.json({ message: 'Password reset. The member must change it at next login.' });
});

// ---- Member viewing / editing their own profile ----

exports.getMine = asyncHandler(async (req, res) => {
  res.json(await memberService.getOwnProfile(req.user.id));
});

exports.updateMine = asyncHandler(async (req, res) => {
  const member = await memberService.updateOwnProfile(req.user.id, req.body, req.ip);
  res.json({ member });
});
