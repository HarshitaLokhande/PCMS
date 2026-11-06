const { notFound } = require('../utils/AppError');

const notFoundHandler = (req, res, next) => next(notFound('Route not found'));

module.exports = notFoundHandler;
