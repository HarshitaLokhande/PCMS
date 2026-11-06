// Seed parts still to add, in this order: departments, programmes, categories,
// session, demo users, drives. Each part must insert only what is missing.

const logger = require('../src/utils/logger');

try {
  require('../src/config/env');
} catch (err) {
  logger.error(`Configuration error: ${err.message}`);
  process.exit(1);
}

const { connectDB, disconnectDB } = require('../src/config/db');
const { seedDefaultPolicy } = require('../src/services/policyService');

async function seed() {
  let exitCode = 0;
  try {
    await connectDB();
    const { inserted, skipped } = await seedDefaultPolicy();
    logger.info(`Policy settings: ${inserted} inserted, ${skipped} skipped (already present).`);
  } catch (err) {
    logger.error(`Seed failed: ${err.message}`);
    exitCode = 1;
  } finally {
    await disconnectDB().catch(() => {});
  }
  process.exit(exitCode);
}

seed();
