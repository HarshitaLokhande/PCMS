const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const auditViewService = require('../services/auditViewService');

const list = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { items, meta } = await auditViewService.listAudit({
    user: req.user,
    query: req.validated.query,
    now: new Date(),
  });
  return ok(res, items, 200, meta);
});

module.exports = { list };
