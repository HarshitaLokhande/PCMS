const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const experienceService = require('../services/experienceService');

const noStore = (res) => {
  res.set('Cache-Control', 'no-store');
};

const submit = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await experienceService.submitExperience({
    user: req.user,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, data, 201);
});

const listApproved = asyncHandler(async (req, res) => {
  noStore(res);
  const { items, meta } = await experienceService.listApproved({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, items, 200, meta);
});

const listMine = asyncHandler(async (req, res) => {
  noStore(res);
  const { items } = await experienceService.listMine({ user: req.user });
  return ok(res, items);
});

const listModeration = asyncHandler(async (req, res) => {
  noStore(res);
  const { items, meta } = await experienceService.listModeration({
    user: req.user,
    query: req.validated.query,
  });
  return ok(res, items, 200, meta);
});

const moderate = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await experienceService.moderate({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, data);
});

module.exports = { submit, listApproved, listMine, listModeration, moderate };
