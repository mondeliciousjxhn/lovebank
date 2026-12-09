// Receipts and statements: printable documents for payments and members.
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const receiptModel = require('../models/receiptModel');
const memberModel = require('../models/memberModel');
const statementService = require('../services/statementService');
const { renderReceipt } = require('../utils/receiptPdf');
const { toPdf, toXlsx } = require('../utils/exporters');
const { logAudit } = require('../services/auditService');

const KINDS = ['contribution', 'loan'];

function readReceiptParams(req) {
  const { kind } = req.params;
  const paymentId = Number(req.params.paymentId);
  if (!KINDS.includes(kind) || !Number.isInteger(paymentId) || paymentId < 1) {
    throw new AppError('Receipt not found.', 404, 'NOT_FOUND');
  }
  return { kind, paymentId };
}

async function sendReceipt(req, res, receipt) {
  if (!receipt || !receipt.payment) throw new AppError('Receipt not found.', 404, 'NOT_FOUND');
  const file = await renderReceipt(receipt);
  // Every print (and reprint) is recorded.
  await logAudit({
    userId: req.user.id, action: 'print_receipt', module: 'receipts', recordId: receipt.receipt_id, ip: req.ip,
    newValues: { receipt_number: receipt.receipt_number, payment: receipt.source_table, payment_id: receipt.payment_id },
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${receipt.receipt_number}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
}

// Staff: any payment's receipt.
exports.receipt = asyncHandler(async (req, res) => {
  const { kind, paymentId } = readReceiptParams(req);
  await sendReceipt(req, res, await receiptModel.findForPayment(kind, paymentId));
});

// Members: only receipts of their own payments. The member comes from the login token; a
// payment id that belongs to someone else simply is "not found".
exports.myReceipt = asyncHandler(async (req, res) => {
  const { kind, paymentId } = readReceiptParams(req);
  const member = await memberModel.findByUserId(req.user.id);
  if (!member) throw new AppError('Member profile not found.', 404, 'NOT_FOUND');
  await sendReceipt(req, res, await receiptModel.findForPayment(kind, paymentId, { memberId: member.id }));
});

async function sendStatement(req, res, statement) {
  const format = req.query.format || 'pdf';
  if (!['pdf', 'xlsx', 'json'].includes(format)) {
    throw new AppError('Choose a file type: pdf or xlsx.', 400, 'VALIDATION_ERROR');
  }
  if (format === 'json') {
    res.json(statement);
    return;
  }
  const file = format === 'pdf' ? await toPdf(statement) : await toXlsx(statement);
  await logAudit({
    userId: req.user.id, action: 'export_statement', module: 'statements', recordId: statement.member.id, ip: req.ip,
    newValues: { format, from: statement.filters.from, to: statement.filters.to },
  });
  const name = `statement-${statement.member.member_number}-${statement.filters.from}_to_${statement.filters.to}.${format}`;
  res.setHeader('Content-Type', format === 'pdf'
    ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file);
}

exports.memberStatement = asyncHandler(async (req, res) => {
  await sendStatement(req, res, await statementService.forMember(req.params.memberId, req.query));
});

exports.myStatement = asyncHandler(async (req, res) => {
  await sendStatement(req, res, await statementService.forUser(req.user.id, req.query));
});
