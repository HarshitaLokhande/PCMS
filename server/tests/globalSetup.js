const { MongoMemoryServer } = require('mongodb-memory-server');

module.exports = async () => {
  const mongod = await MongoMemoryServer.create();
  globalThis.__MONGOD__ = mongod;
  // Base URI without a database name; each test file picks its own database in dbSetup.js.
  process.env.TEST_MONGO_URI = mongod.getUri();
};
