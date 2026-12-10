const asyncHandler = require('../utils/asyncHandler');
const advanceService = require('../services/advanceService');

exports.summary = asyncHandler(async (req, res) => {
  res.json(await advanceService.summaryForMember(Number(req.params.id)));
});

exports.record = asyncHandler(async (req, res) => {
  res.status(201).json(await advanceService.recordAdvance(Number(req.params.id), req.body, req.user, req.ip));
});
