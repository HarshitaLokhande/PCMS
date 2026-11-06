module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  setupFiles: ['./tests/envSetup.js'],
  setupFilesAfterEnv: ['./tests/dbSetup.js'],
  testTimeout: 60000,
};
