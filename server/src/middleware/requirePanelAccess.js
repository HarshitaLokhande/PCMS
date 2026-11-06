const mongoose = require('mongoose');
const Drive = require('../models/Drive');
const Panel = require('../models/Panel');
const { ASSIGNMENT_FUNCTIONS } = require('../models/enums');
const asyncHandler = require('../utils/asyncHandler');
const { unauthorized, forbidden, notFound } = require('../utils/AppError');
const { isPoInDriveScope, findActiveAssignment, hasFunction } = require('../services/scopeService');

const loadById = (Model, id) =>
  mongoose.isObjectIdOrHexString(id) ? Model.findById(id).lean() : null;

// Must run after authenticate (D6). Coordinators and volunteers never get 404, so they cannot
// probe which panels exist (D27). A volunteer must be on the panel AND hold an active
// assignment on the panel's drive with one of the functions.
function requirePanelAccess({ panelId: resolvePanelId, functions = [] } = {}) {
  if (typeof resolvePanelId !== 'function') {
    throw new Error('requirePanelAccess needs a panelId resolver function');
  }
  if (!Array.isArray(functions)) {
    throw new Error('requirePanelAccess functions must be an array');
  }
  const unknown = functions.filter((fn) => !ASSIGNMENT_FUNCTIONS.includes(fn));
  if (unknown.length > 0) {
    throw new Error(`requirePanelAccess got unknown function(s): ${unknown.map(String).join(', ')}`);
  }

  const assertAssigned = async (user, panel) => {
    const assignment = await findActiveAssignment(user.id, panel.driveId);
    if (!assignment || !hasFunction(assignment, functions)) {
      throw forbidden('You are not assigned to this panel');
    }
  };

  return asyncHandler(async (req, res, next) => {
    if (!req.user) throw unauthorized();

    const { role } = req.user;
    if (!['admin', 'po', 'coordinator', 'volunteer'].includes(role)) {
      throw forbidden('You do not have permission to do this');
    }

    const panel = await loadById(Panel, await resolvePanelId(req));

    if (role === 'admin') {
      if (!panel) throw notFound('Panel not found');
    } else if (role === 'volunteer') {
      const listed = panel && (panel.volunteerIds || []).some((id) => String(id) === req.user.id);
      if (!listed) throw forbidden('You are not assigned to this panel');
      await assertAssigned(req.user, panel);
    } else if (role === 'coordinator') {
      if (!panel) throw forbidden('You are not assigned to this panel');
      await assertAssigned(req.user, panel);
    } else {
      if (!panel) throw notFound('Panel not found');
      const drive = await loadById(Drive, panel.driveId);
      if (!drive) throw notFound('Drive not found');
      if (!isPoInDriveScope(req.user, drive)) {
        throw forbidden('This panel is outside your department');
      }
    }

    req.panel = panel;
    next();
  });
}

module.exports = requirePanelAccess;
