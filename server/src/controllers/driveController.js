const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const driveService = require('../services/driveService');
const lifecycle = require('../services/driveLifecycleService');
const resultImportService = require('../services/resultImportService');

const listDrives = asyncHandler(async (req, res) => {
  const { items, meta } = await driveService.listDrives(req.validated.query, req.user);
  return ok(res, items, 200, meta);
});

const getDrive = asyncHandler(async (req, res) => {
  const drive = await driveService.getDrive(req.validated.params.id, req.user);
  return ok(res, { drive });
});

const createDrive = asyncHandler(async (req, res) => {
  const drive = await driveService.createDrive(req.validated.body, req.user);
  return ok(res, { drive }, 201);
});

const updateDrive = asyncHandler(async (req, res) => {
  const drive = await driveService.updateDrive(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { drive });
});

const publishDrive = asyncHandler(async (req, res) => {
  const drive = await lifecycle.publish(req.validated.params.id, req.user);
  return ok(res, { drive });
});

const closeDrive = asyncHandler(async (req, res) => {
  const drive = await lifecycle.close(req.validated.params.id, req.user);
  return ok(res, { drive });
});

const reopenDrive = asyncHandler(async (req, res) => {
  const drive = await lifecycle.reopen(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { drive });
});

const unlockCriteria = asyncHandler(async (req, res) => {
  const drive = await lifecycle.unlockCriteria(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { drive });
});

const lockCriteria = asyncHandler(async (req, res) => {
  const drive = await lifecycle.lockCriteria(req.validated.params.id, req.user);
  return ok(res, { drive });
});

const completeDrive = asyncHandler(async (req, res) => {
  const drive = await lifecycle.complete(req.validated.params.id, req.user);
  return ok(res, { drive });
});

// D172: 207 when any row failed, even if no row was valid (same as student import / D54).
const importResults = asyncHandler(async (req, res) => {
  const report = await resultImportService.importResults({
    user: req.user,
    driveId: req.validated.params.id,
    file: req.file,
    now: new Date(),
  });
  return ok(res, report, report.failed > 0 ? 207 : 200);
});

module.exports = {
  listDrives,
  getDrive,
  createDrive,
  updateDrive,
  publishDrive,
  closeDrive,
  reopenDrive,
  unlockCriteria,
  lockCriteria,
  completeDrive,
  importResults,
};
