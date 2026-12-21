const asyncHandler = require('../utils/asyncHandler');
const settingsService = require('../services/settingsService');

exports.getContribution = asyncHandler(async (req, res) => {
  res.json(await settingsService.getContributionSettings(req.user));
});

exports.changeHeadValue = asyncHandler(async (req, res) => {
  res.json(
    await settingsService.changeHeadValue(req.body.value, req.body.reason, req.user, req.ip)
  );
});

exports.setModeratorPermission = asyncHandler(async (req, res) => {
  res.json(await settingsService.setModeratorPermission(req.body.enabled, req.user, req.ip));
});

exports.setDecemberMonth = asyncHandler(async (req, res) => {
  res.json(await settingsService.setDecemberMonth(Number(req.body.month), req.user, req.ip));
});

exports.getLoan = asyncHandler(async (req, res) => {
  res.json(await settingsService.getLoanSettings(req.user));
});

exports.updateLoan = asyncHandler(async (req, res) => {
  res.json(await settingsService.updateLoanSettings(req.body, req.user, req.ip));
});
