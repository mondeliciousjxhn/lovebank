const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const reportService = require('../services/reportService');
const { toPdf, toXlsx } = require('../utils/exporters');
const { logAudit } = require('../services/auditService');

exports.list = (req, res) => res.json({ reports: reportService.listReports(), maxRows: reportService.MAX_ROWS });

exports.run = asyncHandler(async (req, res) => {
  res.json(await reportService.runReport(req.params.key, req.query));
});

// Members: their own transactions only (member comes from the login token).
exports.myTransactions = asyncHandler(async (req, res) => {
  res.json(await reportService.myTransactions(req.user.id, req.query));
});

async function sendExport(req, res, report) {
  const format = req.query.format;
  if (!['pdf', 'xlsx'].includes(format)) {
    throw new AppError('Choose a file type: pdf or xlsx.', 400, 'VALIDATION_ERROR');
  }
  if (report.truncated) {
    throw new AppError(
      `This report has more than ${report.maxRows.toLocaleString('en-PH')} rows. Please choose a shorter date range or one member.`,
      400, 'TOO_MANY_ROWS'
    );
  }
  const file = format === 'pdf' ? await toPdf(report) : await toXlsx(report);
  await logAudit({
    userId: req.user.id, action: 'export_report', module: 'reports', ip: req.ip,
    newValues: { report: report.key, format, filters: report.filters },
  });
  const range = [report.filters.from, report.filters.to].filter(Boolean).join('_to_');
  const name = `lovebank-${report.key}${range ? `-${range}` : ''}.${format}`;
  res.setHeader('Content-Type', format === 'pdf'
    ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
}

exports.exportReport = asyncHandler(async (req, res) => {
  await sendExport(req, res, await reportService.runReport(req.params.key, req.query));
});

exports.exportMyTransactions = asyncHandler(async (req, res) => {
  await sendExport(req, res, await reportService.myTransactions(req.user.id, req.query));
});
