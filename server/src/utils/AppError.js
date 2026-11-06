class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message = 'Invalid request', details = null) =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

const unauthorized = (message = 'Authentication required', details = null) =>
  new AppError(401, 'UNAUTHORIZED', message, details);

const forbidden = (message = 'Access denied', details = null) =>
  new AppError(403, 'FORBIDDEN', message, details);

const notFound = (message = 'Resource not found', details = null) =>
  new AppError(404, 'NOT_FOUND', message, details);

const conflict = (message = 'Conflict', details = null) =>
  new AppError(409, 'CONFLICT', message, details);

const tooManyRequests = (message = 'Too many requests', details = null) =>
  new AppError(429, 'TOO_MANY_REQUESTS', message, details);

module.exports = {
  AppError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  tooManyRequests,
};
