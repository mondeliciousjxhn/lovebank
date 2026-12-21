const asyncHandler = require('../utils/asyncHandler');
const freshStartService = require('../services/freshStartService');
const backupService = require('../services/backupService');

exports.lastBackup = asyncHandler(async (req, res) => {
  res.json({ last: await backupService.lastBackup() });
});

exports.downloadBackup = asyncHandler(async (req, res) => {
  const { filename, zip } = await backupService.downloadBackup(req.body.password, req.user, req.ip);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(zip);
});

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
