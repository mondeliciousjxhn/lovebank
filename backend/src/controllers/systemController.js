const asyncHandler = require('../utils/asyncHandler');
const freshStartService = require('../services/freshStartService');

exports.freshStartPreview = asyncHandler(async (req, res) => {
  res.json(await freshStartService.preview());
});

exports.freshStart = asyncHandler(async (req, res) => {
  res.json(await freshStartService.run({
    phrase: req.body.phrase,
    password: req.body.password,
    clearAuditLogs: req.body.clear_audit_logs === true,
  }, req.user, req.ip));
});
