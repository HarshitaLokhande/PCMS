const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const studentService = require('../services/studentService');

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

module.exports = { createProfile, getMyProfile, getProfile, updateProfile };
