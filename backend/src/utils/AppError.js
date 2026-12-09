// An error with an HTTP status, safe to show to the user.
class AppError extends Error {
  constructor(message, statusCode = 400, code = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

module.exports = AppError;
