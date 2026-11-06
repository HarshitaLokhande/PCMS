const mongoose = require('mongoose');
const config = require('./env');
const logger = require('../utils/logger');

async function connectDB() {
  const conn = await mongoose.connect(config.mongodbUri);
  logger.info(`MongoDB connected: ${conn.connection.host}`);
  return conn.connection;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
