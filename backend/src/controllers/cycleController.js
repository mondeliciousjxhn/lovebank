const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const cycleService = require('../services/cycleService');
const { renderPayoutVoucher } = require('../utils/payoutVoucherPdf');
const { toPdf, toXlsx } = require('../utils/exporters');
const { logAudit } = require('../services/auditService');

exports.current = asyncHandler(async (req, res) => {
  res.json(await cycleService.summary());
});

exports.payouts = asyncHandler(async (req, res) => {
  res.json(await cycleService.payoutPage(req.params.year));
});

exports.exportPayouts = asyncHandler(async (req, res) => {
  const format = req.query.format || 'pdf';
  if (!['pdf', 'xlsx'].includes(format)) throw new AppError('Choose a file type: pdf or xlsx.', 400, 'VALIDATION_ERROR');
  const report = await cycleService.payoutReport(req.params.year);
  const file = format === 'pdf' ? await toPdf(report) : await toXlsx(report);
  await logAudit({
    userId: req.user.id, action: 'export_payouts', module: 'cycles', recordId: Number(req.params.year), ip: req.ip,
    newValues: { format, cycle_year: Number(req.params.year) },
  });
  res.setHeader('Content-Type', format === 'pdf'
    ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="year-end-payout-${Number(req.params.year)}.${format}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
});

exports.close = asyncHandler(async (req, res) => {
  const page = await cycleService.closeCycle(req.params.year, req.user, req.ip);
  res.json({ message: `The ${page.cycle_year} cycle is closed. ${page.members.length} payout voucher(s) issued.`, ...page });
});

exports.voidPayout = asyncHandler(async (req, res) => {
  const page = await cycleService.voidPayout(Number(req.params.id), req.body.reason, req.user, req.ip);
  res.json({ message: 'Payout voided. The money is back in the cash ledger; the loan settlement stays.', ...page });
});

exports.mine = asyncHandler(async (req, res) => {
  res.json(await cycleService.forUser(req.user.id));
});

async function sendVoucher(req, res, v) {
  const file = await renderPayoutVoucher(v);
  await logAudit({
    userId: req.user.id, action: 'print_payout_voucher', module: 'cycles', recordId: v.id, ip: req.ip,
    newValues: { voucher_number: v.voucher_number },
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="voucher-${v.voucher_number}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
}

exports.voucher = asyncHandler(async (req, res) => {
  await sendVoucher(req, res, await cycleService.voucher(Number(req.params.id)));
});

// Members: only their own vouchers; someone else's id is "not found".
exports.myVoucher = asyncHandler(async (req, res) => {
  await sendVoucher(req, res, await cycleService.voucher(Number(req.params.id), { userId: req.user.id }));
});
