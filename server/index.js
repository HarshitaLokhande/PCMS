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
const { connectDB, disconnectDB } = require('./src/config/db');
const { startJobs, stopJobs } = require('./src/jobs/registrationCloseJob');
const { initSocket } = require('./src/sockets/socketServer');
const { setIo } = require('./src/sockets/ioRegistry');

function handleShutdown(server, io) {
  let shuttingDown = false;
  return async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down`);
    try {
      await stopJobs();
      if (io) {
        await new Promise((resolve) => {
          io.close(() => resolve());
        });
      } else {
        await new Promise((resolve) => server.close(() => resolve()));
      }
      await disconnectDB();
      process.exit(0);
    } catch (err) {
      logger.error(`Shutdown failed: ${(err && err.name) || 'Error'}`);
      process.exit(1);
    }
  };
}

async function start() {
  try {
    await connectDB();
  } catch (err) {
    logger.error(`Could not connect to MongoDB: ${err.message}`);
    process.exit(1);
  }

  const server = http.createServer(app);
  const io = initSocket(server);
  setIo(io);

  server.on('error', (err) => {
    logger.error(`HTTP server error: ${err.message}`);
    process.exit(1);
  });
  server.listen(config.port, () => {
    logger.info(`Server listening on port ${config.port}`);
    startJobs();
  });

  const shutdown = handleShutdown(server, io);
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

start();
