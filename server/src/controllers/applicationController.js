const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const applicationService = require('../services/applicationService');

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

module.exports = { previewEligibility, apply, listMyApplications };
