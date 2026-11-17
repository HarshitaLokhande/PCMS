const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const analyticsService = require('../services/analyticsService');

const noStore = (res) => {
  res.set('Cache-Control', 'no-store');
};

const overview = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await analyticsService.overview({
    user: req.user,
    query: req.validated.query,
    now: new Date(),
  });
  return ok(res, data);
});

const driveList = asyncHandler(async (req, res) => {
  noStore(res);
  const { items, meta } = await analyticsService.driveList({
    user: req.user,
    query: req.validated.query,
    now: new Date(),
  });
  return ok(res, items, 200, meta);
});

const driveDetail = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await analyticsService.driveDetail({
    user: req.user,
    driveId: req.validated.params.id,
    now: new Date(),
  });
  return ok(res, data);
});

const workload = asyncHandler(async (req, res) => {
  noStore(res);
  const data = await analyticsService.workload({
    user: req.user,
    now: new Date(),
  });
  return ok(res, data);
});

module.exports = { overview, driveList, driveDetail, workload };
