const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const offerService = require('../services/offerService');

const select = asyncHandler(async (req, res) => {
  const result = await offerService.select({
    user: req.user,
    applicationId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, result, 201);
});

const changeStatus = asyncHandler(async (req, res) => {
  const result = await offerService.changeStatus({
    user: req.user,
    offerId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, result);
});

const accept = asyncHandler(async (req, res) => {
  const result = await offerService.accept({
    user: req.user,
    offerId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, result);
});

const decline = asyncHandler(async (req, res) => {
  const result = await offerService.decline({
    user: req.user,
    offerId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, result);
});

module.exports = { select, changeStatus, accept, decline };
