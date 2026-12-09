const asyncHandler = require('../utils/asyncHandler');
const loanService = require('../services/loanService');
const applicationService = require('../services/loanApplicationService');

// ---- staff ----

exports.list = asyncHandler(async (req, res) => {
  res.json(await loanService.listLoans(req.query));
});

exports.quote = asyncHandler(async (req, res) => {
  res.json(await loanService.quote(req.query, req.user));
});

exports.listPayments = asyncHandler(async (req, res) => {
  res.json(await loanService.listPayments(req.query));
});

exports.getOne = asyncHandler(async (req, res) => {
  res.json(await loanService.getDetail(req.params.id));
});

exports.register = asyncHandler(async (req, res) => {
  res.status(201).json(await loanService.registerLoan(req.body, req.user, req.ip));
});

exports.release = asyncHandler(async (req, res) => {
  res.json(await loanService.releaseLoan(req.params.id, req.body.release_date, req.user, req.ip));
});

exports.approve = asyncHandler(async (req, res) => {
  res.json(await loanService.approveLoan(req.params.id, req.body.note, req.user, req.ip));
});

exports.reject = asyncHandler(async (req, res) => {
  res.json(await loanService.rejectLoan(req.params.id, req.body.reason, req.user, req.ip));
});

exports.recordPayment = asyncHandler(async (req, res) => {
  res.status(201).json(await loanService.recordPayment(req.params.id, req.body, req.user, req.ip));
});

exports.voidPayment = asyncHandler(async (req, res) => {
  res.json(await loanService.voidPayment(req.params.paymentId, req.body.reason, req.user, req.ip));
});

exports.addAdjustment = asyncHandler(async (req, res) => {
  res.status(201).json(await loanService.addAdjustment(req.params.id, req.body, req.user, req.ip));
});

exports.voidAdjustment = asyncHandler(async (req, res) => {
  res.json(await loanService.voidAdjustment(req.params.adjustmentId, req.body.reason, req.user, req.ip));
});

exports.cancel = asyncHandler(async (req, res) => {
  res.json(await loanService.cancelLoan(req.params.id, req.body.reason, req.user, req.ip));
});

exports.listApplications = asyncHandler(async (req, res) => {
  res.json(await applicationService.list(req.query));
});

exports.getApplication = asyncHandler(async (req, res) => {
  res.json(await applicationService.getOne(req.params.id));
});

exports.approveApplication = asyncHandler(async (req, res) => {
  res.json(await applicationService.approve(req.params.id, req.body, req.user, req.ip));
});

exports.rejectApplication = asyncHandler(async (req, res) => {
  res.json(await applicationService.reject(req.params.id, req.body.note, req.user, req.ip));
});

// ---- a member's own loans (member id always comes from the login token) ----

exports.mine = asyncHandler(async (req, res) => {
  const memberId = await loanService.getOwnMemberId(req.user.id);
  res.json(await loanService.listLoans(req.query, memberId));
});

exports.minePayments = asyncHandler(async (req, res) => {
  const memberId = await loanService.getOwnMemberId(req.user.id);
  res.json(await loanService.listPayments(req.query, memberId));
});

exports.mineOne = asyncHandler(async (req, res) => {
  const memberId = await loanService.getOwnMemberId(req.user.id);
  res.json(await loanService.getDetail(req.params.id, { memberId, includeLedger: false }));
});

exports.myApplications = asyncHandler(async (req, res) => {
  const memberId = await loanService.getOwnMemberId(req.user.id);
  res.json(await applicationService.list(req.query, memberId));
});

exports.submitApplication = asyncHandler(async (req, res) => {
  res.status(201).json(await applicationService.submit(req.user, req.body, req.ip));
});

exports.withdrawApplication = asyncHandler(async (req, res) => {
  res.json(await applicationService.withdraw(req.user, req.params.id, req.ip));
});
