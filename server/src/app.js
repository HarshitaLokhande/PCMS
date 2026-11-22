const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config/env');
const { requestLogger } = require('./utils/logger');
const { apiLimiter } = require('./middleware/rateLimiters');
const routes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    // Blueprint item 6: allow only CLIENT_URL; foreign origins get no ACAO header (never *).
    origin: (requestOrigin, callback) => {
      if (!requestOrigin || requestOrigin === config.clientUrl) {
        return callback(null, config.clientUrl);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '100kb' }));
app.use(requestLogger);

// D276: after the body parser, before routers; Socket.io is not under /api.
app.use('/api', apiLimiter);
app.use('/api', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
