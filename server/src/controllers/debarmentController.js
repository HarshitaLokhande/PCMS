const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const debarmentService = require('../services/debarmentService');

const listDebarments = asyncHandler(async (req, res) => {
  const { items, meta } = await debarmentService.listDebarments({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, items, 200, meta);
});

const listMine = asyncHandler(async (req, res) => {
  const result = await debarmentService.listOwnDebarments({ user: req.user });
  return ok(res, result);
});

const decide = asyncHandler(async (req, res) => {
  const result = await debarmentService.decide({
    user: req.user,
    debarmentId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, result);
});

module.exports = { listDebarments, listMine, decide };
