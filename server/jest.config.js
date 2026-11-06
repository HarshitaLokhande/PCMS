module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  globalSetup: './tests/globalSetup.js',
  globalTeardown: './tests/globalTeardown.js',
  setupFiles: ['./tests/envSetup.js'],
  setupFilesAfterEnv: ['./tests/dbSetup.js'],
  testTimeout: 60000,
};
