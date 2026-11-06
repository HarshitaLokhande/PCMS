module.exports = {
  testEnvironment: 'node',
  testMatch: ['tests/**/*.test.js'],
  setupFiles: ['./tests/envSetup.js'],
  setupFilesAfterEnv: ['./tests/dbSetup.js'],
  testTimeout: 60000,
};
