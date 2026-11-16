const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const queueService = require('../services/queueService');

const addEntries = asyncHandler(async (req, res) => {
  const report = await queueService.addEntries({
    user: req.user,
    panelId: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, report, report.failed > 0 ? 207 : 200);
});

const removeEntry = asyncHandler(async (req, res) => {
  const result = await queueService.removeEntry({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, result);
});

const updateStatus = asyncHandler(async (req, res) => {
  const entry = await queueService.updateStatus({
    user: req.user,
    id: req.validated.params.id,
    body: req.validated.body,
    now: new Date(),
  });
  return ok(res, { entry });
});

const getPanelBoard = asyncHandler(async (req, res) => {
  const board = await queueService.getPanelBoard({
    user: req.user,
    panelId: req.validated.params.id,
  });
  return ok(res, board);
});

const getDriveBoard = asyncHandler(async (req, res) => {
  const board = await queueService.getDriveBoard({
    user: req.user,
    driveId: req.validated.params.driveId,
  });
  return ok(res, board);
});

const listMyInterviews = asyncHandler(async (req, res) => {
  const result = await queueService.listMyInterviews({ user: req.user });
  return ok(res, result);
});

module.exports = {
  addEntries,
  removeEntry,
  updateStatus,
  getPanelBoard,
  getDriveBoard,
  listMyInterviews,
};
