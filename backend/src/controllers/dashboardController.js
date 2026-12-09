const asyncHandler = require('../utils/asyncHandler');
const dashboardService = require('../services/dashboardService');

exports.staff = asyncHandler(async (req, res) => {
  res.json(await dashboardService.staff());
});

// The member always comes from the login token.
exports.member = asyncHandler(async (req, res) => {
  res.json(await dashboardService.member(req.user.id));
});
