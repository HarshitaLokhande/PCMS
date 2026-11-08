const mongoose = require('mongoose');
const multer = require('multer');
const { ZodError } = require('zod');
const { JsonWebTokenError } = require('jsonwebtoken');
const config = require('../config/env');
const logger = require('../utils/logger');
const { AppError } = require('../utils/AppError');
const { formatZodIssues } = require('../utils/zodIssues');

const GENERIC_MESSAGE = 'An unexpected error occurred.';

function mapError(err) {
  if (err instanceof AppError) {
    return { status: err.statusCode, code: err.code, message: err.message, details: err.details };
  }
  if (err instanceof ZodError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: formatZodIssues(err.issues),
    };
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    };
  }
  if (err instanceof mongoose.Error.CastError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: `Invalid value for ${err.path}`,
      details: [{ path: err.path, message: 'Invalid value' }],
    };
  }
  if (err && err.code === 11000) {
    const fields = Object.keys(err.keyValue || err.keyPattern || {});
    return {
      status: 409,
      code: 'CONFLICT',
      message: 'A record with the same value already exists',
      details: fields.length ? fields.map((path) => ({ path, message: 'Already exists' })) : null,
    };
  }
  if (err instanceof JsonWebTokenError) {
    return { status: 401, code: 'UNAUTHORIZED', message: 'Invalid or expired token', details: null };
  }
  if (err && err.type === 'entity.parse.failed') {
    return { status: 400, code: 'VALIDATION_ERROR', message: 'Malformed JSON body', details: null };
  }
  if (err && err.type === 'entity.too.large') {
    return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large', details: null };
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'The file is too large', details: null };
    }
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: err.message,
      details: err.field ? [{ path: err.field, message: err.message }] : null,
    };
  }
  return null;
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const mapped = mapError(err);
  if (mapped && mapped.status < 500) {
    return res
      .status(mapped.status)
      .json({ code: mapped.code, message: mapped.message, details: mapped.details });
  }

  logger.error(err && err.stack ? err.stack : err);

  if (mapped) {
    const hide = config.nodeEnv === 'production' && !(err instanceof AppError);
    return res.status(mapped.status).json({
      code: mapped.code,
      message: hide ? GENERIC_MESSAGE : mapped.message,
      details: hide ? null : mapped.details,
    });
  }

  return res.status(500).json({
    code: 'INTERNAL_SERVER_ERROR',
    message: config.nodeEnv === 'production' ? GENERIC_MESSAGE : (err && err.message) || GENERIC_MESSAGE,
    details: null,
  });
}

module.exports = errorHandler;
