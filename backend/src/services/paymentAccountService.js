// The "Pay by QR" cards. Whoever changes a QR code decides where members send their money, so
// every change needs an Admin's password again and is written to the audit log.
const crypto = require('crypto');
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const model = require('../models/paymentAccountModel');
const { confirmPassword } = require('./passwordCheck');
const { logAudit } = require('./auditService');

const MAX_IMAGE_BYTES = 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

// The type is read from the file's own bytes, never from its name or from what the browser says.
function readImage(base64) {
  const image = Buffer.from(base64, 'base64');
  if (image.length > MAX_IMAGE_BYTES) {
    throw new AppError('The QR image must be 1 MB or smaller.', 400, 'IMAGE_TOO_LARGE');
  }
  if (image.subarray(0, PNG.length).equals(PNG)) return { image, image_type: 'image/png' };
  if (image.subarray(0, JPEG.length).equals(JPEG)) return { image, image_type: 'image/jpeg' };
  throw new AppError('The QR image must be a PNG or JPG picture.', 400, 'IMAGE_TYPE');
}

const toCard = ({ image, image_type: type, ...rest }) => ({ ...rest, image: `data:${type};base64,${image.toString('base64')}` });

// For the audit log: the details, and a fingerprint of the image instead of the image itself.
const snapshot = (a) => ({
  method: a.method, account_name: a.account_name, account_number: a.account_number,
  for_contribution: a.for_contribution, for_loan: a.for_loan, note: a.note, is_active: a.is_active,
  image_sha256: crypto.createHash('sha256').update(a.image).digest('hex'),
});

const fields = (data) => ({
  method: data.method,
  account_name: data.account_name,
  account_number: data.account_number,
  for_contribution: data.for_contribution,
  for_loan: data.for_loan,
  note: data.note || null,
  is_active: data.is_active,
});

// Hidden cards are only for the Admin, who can show them again.
async function list(user) {
  return (await model.list({ includeHidden: user.role === 'admin' })).map(toCard);
}

async function save(id, data, actor, ip) {
  await confirmPassword(actor.id, data.password, 'Nothing was saved.');
  if (!id && !data.image) throw new AppError('Please choose the QR image.', 400, 'IMAGE_REQUIRED');
  const picture = data.image ? readImage(data.image) : null;
  return withTransaction(async (client) => {
    const old = id ? await model.lockById(client, id) : null;
    if (id && !old) throw new AppError('Card not found.', 404, 'NOT_FOUND');
    const account = { ...fields(data), ...(picture || { image: old.image, image_type: old.image_type }) };
    const saved = id ? await model.update(client, id, account, actor.id) : await model.create(client, account, actor.id);
    await logAudit({
      userId: actor.id, action: id ? 'update_payment_account' : 'create_payment_account', module: 'payment_accounts',
      recordId: saved.id, oldValues: old && snapshot(old), newValues: snapshot(saved), ip,
    }, client);
    return toCard(saved);
  });
}

async function remove(id, password, actor, ip) {
  await confirmPassword(actor.id, password, 'Nothing was deleted.');
  await withTransaction(async (client) => {
    const old = await model.lockById(client, id);
    if (!old) throw new AppError('Card not found.', 404, 'NOT_FOUND');
    await model.remove(client, id);
    await logAudit({
      userId: actor.id, action: 'delete_payment_account', module: 'payment_accounts', recordId: id, oldValues: snapshot(old), ip,
    }, client);
  });
}

module.exports = { list, save, remove };
