const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const offerService = require('../services/offerService');
const offerChoiceService = require('../services/offerChoiceService');
const offerOverrideService = require('../services/offerOverrideService');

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

const choose = asyncHandler(async (req, res) => {
  const result = await offerChoiceService.choose({
    user: req.user,
    offerId: req.validated.body.offerId,
    now: new Date(),
  });
  return ok(res, result);
});

const override = asyncHandler(async (req, res) => {
  const result = await offerOverrideService.override({
    user: req.user,
    offerId: req.validated.params.id,
    reason: req.validated.body.reason,
    now: new Date(),
  });
  return ok(res, result);
});

const listStudentOffers = asyncHandler(async (req, res) => {
  const result = await offerChoiceService.listStudentOffers({
    user: req.user,
    userId: req.validated.params.userId,
    now: new Date(),
  });
  return ok(res, result);
});

const listDriveOffers = asyncHandler(async (req, res) => {
  const result = await offerChoiceService.listDriveOffers({
    user: req.user,
    driveId: req.validated.params.id,
    now: new Date(),
  });
  return ok(res, result);
});

module.exports = {
  select,
  changeStatus,
  accept,
  decline,
  choose,
  override,
  listStudentOffers,
  listDriveOffers,
};
