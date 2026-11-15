const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const applicationService = require('../services/applicationService');
const applicationResultService = require('../services/applicationResultService');
const applicationRoundService = require('../services/applicationRoundService');

const previewEligibility = asyncHandler(async (req, res) => {
  const eligibility = await applicationService.previewEligibility(req.validated.params.id, req.user, new Date());
  return ok(res, eligibility);
});

const apply = asyncHandler(async (req, res) => {
  const application = await applicationService.apply(req.validated.params.id, req.user, new Date());
  return ok(res, { application }, 201);
});

const listMyApplications = asyncHandler(async (req, res) => {
  const { items, meta } = await applicationService.listMyApplications(req.user, req.validated.query, new Date());
  return ok(res, items, 200, meta);
});

const withdraw = asyncHandler(async (req, res) => {
  const application = await applicationService.withdraw(
    req.validated.params.id,
    req.validated.body,
    req.user,
    new Date()
  );
  return ok(res, { application });
});

const resolveReview = asyncHandler(async (req, res) => {
  const application = await applicationService.resolveReview(
    req.validated.params.id,
    req.validated.body,
    req.user,
    new Date()
  );
  return ok(res, { application });
});

const listReviews = asyncHandler(async (req, res) => {
  const { items, meta } = await applicationService.listReviews(req.user, req.validated.query, new Date());
  return ok(res, items, 200, meta);
});

const listDriveApplicants = asyncHandler(async (req, res) => {
  const { items, meta } = await applicationService.listDriveApplicants(
    req.validated.params.id,
    req.user,
    req.validated.query,
    new Date()
  );
  return ok(res, items, 200, meta);
});

const changeStatus = asyncHandler(async (req, res) => {
  const application = await applicationResultService.changeStatus({
    user: req.user,
    applicationId: req.validated.params.id,
    status: req.validated.body.status,
    note: req.validated.body.note,
    now: new Date(),
  });
  return ok(res, { application });
});

const recordRound = asyncHandler(async (req, res) => {
  const application = await applicationRoundService.recordRound({
    user: req.user,
    applicationId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, { application });
});

module.exports = {
  previewEligibility,
  apply,
  listMyApplications,
  withdraw,
  resolveReview,
  listReviews,
  listDriveApplicants,
  changeStatus,
  recordRound,
};
