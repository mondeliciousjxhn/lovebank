const AppError = require('../utils/AppError');
const auditModel = require('../models/auditModel');
const { idOrNull, dateOrNull, textOrEmpty, readPaging, withPagination } = require('../utils/queryReaders');

const NAME = /^[a-z_]{1,50}$/;

async function list(query) {
  const f = {
    userId: query.user_id ? idOrNull(query.user_id) : null,
    recordId: query.record_id ? idOrNull(query.record_id) : null,
    module: textOrEmpty(query.module, 50) || null,
    action: textOrEmpty(query.action, 50) || null,
    from: query.from ? dateOrNull(query.from) : null,
    to: query.to ? dateOrNull(query.to) : null,
  };
  if ((query.user_id && !f.userId) || (query.record_id && !f.recordId)
    || (f.module && !NAME.test(f.module)) || (f.action && !NAME.test(f.action))
    || (query.from && !f.from) || (query.to && !f.to)) {
    throw new AppError('One of the filters is not valid.', 400, 'VALIDATION_ERROR');
  }
  if (f.from && f.to && f.from > f.to) {
    throw new AppError('The "from" date must be on or before the "to" date.', 400, 'VALIDATION_ERROR');
  }
  const paging = readPaging(query, 25);
  const { rows, total } = await auditModel.list(f, paging);
  return { logs: rows, pagination: withPagination(total, paging) };
}

module.exports = { list, options: auditModel.options };
