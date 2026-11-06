const os = require('os');
const crypto = require('crypto');
const mongoose = require('mongoose');

const baseUri = process.env.TEST_MONGO_URI;
if (!baseUri) {
  throw new Error(
    'TEST_MONGO_URI is not set. Run the tests with "npm test" so jest.config.js globalSetup starts the shared MongoMemoryServer.'
  );
}

const dbName = `pcms_test_${crypto.randomBytes(6).toString('hex')}`;

beforeAll(async () => {
  // The driver loads `os` via dynamic import(), which Jest's VM sandbox rejects;
  // without this the handshake is sent with empty client metadata and the server refuses it.
  await mongoose.connect(baseUri, { dbName, runtimeAdapters: { os } });
});

afterEach(async () => {
  const { collections } = mongoose.connection;
  await Promise.all(Object.keys(collections).map((name) => collections[name].deleteMany({})));
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
