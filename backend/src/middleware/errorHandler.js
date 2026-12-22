const AppError = require('../utils/AppError');

function notFound(req, res) {
  res.status(404).json({ message: 'Route not found' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message, code: err.code });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON in request.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'That is too large to send. A QR image must be 1 MB or smaller.' });
  }
  // PostgreSQL constraint errors
  if (err.code === '23505') {
    return res.status(409).json({ message: 'That record already exists.' });
  }
  if (err.code === '23503') {
    return res.status(409).json({ message: 'This record is linked to other records.' });
  }
  if (err.code === '23514') {
    return res.status(400).json({ message: 'One of the values is not allowed.' });
  }
  // Log only the message, code and where it happened: a PostgreSQL error's "detail" can hold a
  // whole table row (on users: the password hash), so the error object is never logged whole.
  console.error(`Server error${err.code ? ` [${err.code}]` : ''}: ${err.stack || err.message}`);
  return res.status(500).json({ message: 'Something went wrong on the server.' });
}

module.exports = { errorHandler, notFound };
