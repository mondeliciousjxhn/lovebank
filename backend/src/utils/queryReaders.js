// Helpers for reading query-string values safely (Express 5: req.query is read-only,
// so values are parsed here instead of with express-validator sanitizers).
const { isValidIsoDate } = require('./dates');

const intOrNull = (value, min, max) => {
  const n = parseInt(value, 10);
  return Number.isInteger(n) && n >= min && n <= max && String(n) === String(value).trim() ? n : null;
};

const idOrNull = (value) => intOrNull(value, 1, Number.MAX_SAFE_INTEGER);

const dateOrNull = (value) => (isValidIsoDate(value) ? value : null);

const textOrEmpty = (value, max = 100) =>
  (typeof value === 'string' ? value : '').trim().slice(0, max);

function readPaging(query, defaultLimit = 10) {
  return {
    page: Math.max(parseInt(query.page, 10) || 1, 1),
    limit: Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), 100),
    sort: typeof query.sort === 'string' ? query.sort : undefined,
    order: typeof query.order === 'string' ? query.order : undefined,
  };
}

const withPagination = (total, { page, limit }) => ({
  page,
  limit,
  total,
  totalPages: Math.max(Math.ceil(total / limit), 1),
});

module.exports = { intOrNull, idOrNull, dateOrNull, textOrEmpty, readPaging, withPagination };
