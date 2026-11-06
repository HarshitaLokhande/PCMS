const mongoose = require('mongoose');
const Drive = require('../models/Drive');
const { ASSIGNMENT_FUNCTIONS } = require('../models/enums');
const asyncHandler = require('../utils/asyncHandler');
const { unauthorized, forbidden, notFound } = require('../utils/AppError');
const { isPoInDriveScope, findActiveAssignment, hasFunction } = require('../services/scopeService');

// Must run after authenticate (D6). D27: coordinators and volunteers are checked against their
// assignment BEFORE the drive is loaded, so a missing drive and a forbidden drive both give 403.
function requireAssignment({ driveId: resolveDriveId, functions = [] } = {}) {
  if (typeof resolveDriveId !== 'function') {
    throw new Error('requireAssignment needs a driveId resolver function');
  }
  if (!Array.isArray(functions)) {
    throw new Error('requireAssignment functions must be an array');
  }
  const unknown = functions.filter((fn) => !ASSIGNMENT_FUNCTIONS.includes(fn));
  if (unknown.length > 0) {
    throw new Error(`requireAssignment got unknown function(s): ${unknown.map(String).join(', ')}`);
  }

  return asyncHandler(async (req, res, next) => {
    if (!req.user) throw unauthorized();

    const rawDriveId = await resolveDriveId(req);
    const driveId = rawDriveId == null ? null : String(rawDriveId);
    const { role } = req.user;

    if (role === 'admin') {
      req.scope = { driveId, assignment: null };
      return next();
    }

    if (role === 'coordinator' || role === 'volunteer') {
      const assignment = await findActiveAssignment(req.user.id, driveId);
      if (!assignment || !hasFunction(assignment, functions)) {
        throw forbidden('You are not assigned to this drive for this task');
      }
      req.scope = { driveId, assignment };
      return next();
    }

    if (role === 'po') {
      const drive = mongoose.isObjectIdOrHexString(driveId)
        ? await Drive.findById(driveId).lean()
        : null;
      if (!drive) throw notFound('Drive not found');
      if (!isPoInDriveScope(req.user, drive)) {
        throw forbidden('This drive is outside your department');
      }
      req.scope = { driveId, assignment: null };
      return next();
    }

    throw forbidden('You do not have permission to do this');
  });
}

module.exports = requireAssignment;
