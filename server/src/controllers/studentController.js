const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const studentService = require('../services/studentService');
const importService = require('../services/importService');

const createProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.createProfile(req.validated.body, req.user);
  return ok(res, { profile }, 201);
});

const getMyProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.getOwnProfile(req.user);
  return ok(res, { profile });
});

const getProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.getProfile(req.validated.params.userId, req.user);
  return ok(res, { profile });
});

const updateProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.updateProfile(
    req.validated.params.userId,
    req.validated.body,
    req.user
  );
  return ok(res, { profile });
});

const recordDeclaration = asyncHandler(async (req, res) => {
  const declaration = await studentService.recordDeclaration(
    req.validated.params.userId,
    req.validated.body,
    req.user
  );
  return ok(res, { declaration });
});

const verifyProfile = asyncHandler(async (req, res) => {
  const profile = await studentService.verifyProfile(req.validated.params.userId, req.user);
  return ok(res, { profile });
});

const listStudents = asyncHandler(async (req, res) => {
  const { items, meta } = await studentService.listStudents(req.validated.query, req.user);
  return ok(res, items, 200, meta);
});

// D54: 207 when any row failed, even if no row was valid. The report carries temporary passwords.
const importStudents = asyncHandler(async (req, res) => {
  const report = await importService.importStudents(req.file.buffer, req.user);
  res.set('Cache-Control', 'no-store');
  return ok(res, report, report.summary.failed > 0 ? 207 : 200);
});

module.exports = {
  createProfile,
  getMyProfile,
  getProfile,
  updateProfile,
  recordDeclaration,
  verifyProfile,
  listStudents,
  importStudents,
};
