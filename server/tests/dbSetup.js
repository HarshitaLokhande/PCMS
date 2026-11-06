const os = require('os');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  // The driver loads `os` via dynamic import(), which Jest's VM sandbox rejects;
  // without this the handshake is sent with empty client metadata and the server refuses it.
  await mongoose.connect(mongod.getUri(), { runtimeAdapters: { os } });
});

afterEach(async () => {
  const { collections } = mongoose.connection;
  await Promise.all(Object.keys(collections).map((name) => collections[name].deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
