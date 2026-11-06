const express = require('express');
const notFound = require('../../src/middleware/notFound');
const errorHandler = require('../../src/middleware/errorHandler');

// Builds a throwaway app for test-only routes, with the real 404 and error handling.
function makeTestApp(setup) {
  const app = express();
  app.use(express.json());
  setup(app);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { makeTestApp };
