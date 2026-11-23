// Removes only load-seed tagged data (D286). Same database safety checks as seedLoad.

const { databaseNameFromUri, isSafeDatabaseName } = require('./lib/dbSafety');
const { removeLoadData } = require('./lib/loadDataCleanup');

function hasYesFlag(argv) {
  return argv.includes('--yes');
}

function assertSafeToRun(argv) {
  if (!hasYesFlag(argv)) {
    console.error('Refusing to run: pass --yes to confirm (npm run seed:load:remove).');
    process.exit(1);
  }

  const uri = process.env.MONGODB_URI;
  const dbName = databaseNameFromUri(uri || '');
  if (!isSafeDatabaseName(dbName)) {
    console.error(
      'Refusing to run: the database name from MONGODB_URI must end with _dev or _loadtest and must not contain "prod".'
    );
    process.exit(1);
  }
}

function printCounts(counts) {
  console.log('Load data removed.');
  console.log(
    `Deleted — users: ${counts.users}, profiles: ${counts.profiles}, companies: ${counts.companies}, drives: ${counts.drives}, applications: ${counts.applications}, offers: ${counts.offers}, notifications: ${counts.notifications}, queueEntries: ${counts.queueEntries}`
  );
}

async function main() {
  try {
    require('../src/config/env');
  } catch (err) {
    console.error(`Configuration error: ${err.message}`);
    process.exit(1);
  }

  assertSafeToRun(process.argv);

  const { connectDB, disconnectDB } = require('../src/config/db');
  let exitCode = 0;
  try {
    await connectDB();
    printCounts(await removeLoadData());
  } catch (err) {
    console.error(`Load remove failed: ${err.message}`);
    exitCode = 1;
  } finally {
    await disconnectDB().catch(() => {});
  }
  process.exit(exitCode);
}

if (require.main === module) {
  main();
}

module.exports = { assertSafeToRun, hasYesFlag };
