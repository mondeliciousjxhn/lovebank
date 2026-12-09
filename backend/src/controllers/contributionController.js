const asyncHandler = require('../utils/asyncHandler');
const contributionService = require('../services/contributionService');

exports.periods = asyncHandler(async (req, res) => {
  res.json({ periods: await contributionService.getPeriods() });
});

exports.list = asyncHandler(async (req, res) => {
  res.json(await contributionService.listContributions(req.query));
});

exports.listPayments = asyncHandler(async (req, res) => {
  res.json(await contributionService.listPayments(req.query));
});

exports.getOne = asyncHandler(async (req, res) => {
  res.json(await contributionService.getDetail(req.params.id));
});

exports.recordPayment = asyncHandler(async (req, res) => {
  const detail = await contributionService.recordPayment(req.params.id, req.body, req.user, req.ip);
  res.status(201).json(detail);
});

exports.voidPayment = asyncHandler(async (req, res) => {
  res.json(
    await contributionService.voidPayment(req.params.paymentId, req.body.reason, req.user, req.ip)
  );
});

exports.markNoContribution = asyncHandler(async (req, res) => {
  res.json(
    await contributionService.markNoContribution(req.params.id, req.body.remarks, req.user, req.ip)
  );
});

exports.clearMark = asyncHandler(async (req, res) => {
  res.json(await contributionService.clearNoContributionMark(req.params.id, req.user, req.ip));
});

exports.generate = asyncHandler(async (req, res) => {
  res.json(await contributionService.generateNow(req.user, req.ip));
});

// ---- A member's own contributions (the member id always comes from the login token) ----

exports.mine = asyncHandler(async (req, res) => {
  const memberId = await contributionService.getOwnMemberId(req.user.id);
  res.json(await contributionService.listContributions(req.query, memberId));
});

exports.minePayments = asyncHandler(async (req, res) => {
  const memberId = await contributionService.getOwnMemberId(req.user.id);
  res.json(await contributionService.listPayments(req.query, memberId));
});
