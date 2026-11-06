const ok = (res, data, status = 200, meta) =>
  res.status(status).json(meta === undefined ? { data } : { data, meta });

module.exports = { ok };
