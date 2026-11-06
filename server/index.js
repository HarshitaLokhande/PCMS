const http = require('http');
const logger = require('./src/utils/logger');

let config;
try {
  config = require('./src/config/env');
} catch (err) {
  logger.error(`Configuration error: ${err.message}`);
  process.exit(1);
}

const app = require('./src/app');
const { connectDB } = require('./src/config/db');

async function start() {
  try {
    await connectDB();
  } catch (err) {
    logger.error(`Could not connect to MongoDB: ${err.message}`);
    process.exit(1);
  }

  const server = http.createServer(app);
  server.on('error', (err) => {
    logger.error(`HTTP server error: ${err.message}`);
    process.exit(1);
  });
  server.listen(config.port, () => {
    logger.info(`Server listening on port ${config.port}`);
  });
}

start();
