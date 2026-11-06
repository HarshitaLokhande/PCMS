const mongoose = require('mongoose');
const { AppError } = require('../utils/AppError');
const { ok } = require('../utils/response');

const CONNECTED = 1;

function getHealth(req, res, next) {
  if (mongoose.connection.readyState !== CONNECTED) {
    return next(new AppError(503, 'SERVICE_UNAVAILABLE', 'Database is not connected'));
  }
  return ok(res, { status: 'ok', db: 'connected' });
}

module.exports = { getHealth };
