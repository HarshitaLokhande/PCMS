const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const driveService = require('../services/driveService');

const createDrive = asyncHandler(async (req, res) => {
  const drive = await driveService.createDrive(req.validated.body, req.user);
  return ok(res, { drive }, 201);
});

const updateDrive = asyncHandler(async (req, res) => {
  const drive = await driveService.updateDrive(req.validated.params.id, req.validated.body, req.user);
  return ok(res, { drive });
});

module.exports = { createDrive, updateDrive };
