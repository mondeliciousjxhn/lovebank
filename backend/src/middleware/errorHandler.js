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
  console.error(err);
  return res.status(500).json({ message: 'Something went wrong on the server.' });
}

module.exports = { errorHandler, notFound };
