function isSilent() {
  return process.env.NODE_ENV === 'test';
}

function write(level, args) {
  if (isSilent()) return;
  console[level](`[${new Date().toISOString()}] ${level.toUpperCase()}`, ...args);
}

const info = (...args) => write('info', args);
const warn = (...args) => write('warn', args);
const error = (...args) => write('error', args);

function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const path = (req.originalUrl || req.url || '').split('?')[0];
    info(`${req.method} ${path} ${res.statusCode} ${durationMs.toFixed(1)}ms`);
  });
  next();
}

module.exports = { info, warn, error, requestLogger };
