// D136, D123, D27, D28: who may record results, offers and attendance on an application.
const { applicationScopeFor } = require('./studentScopeService');
const { findActiveAssignment, hasFunction } = require('./scopeService');
const { forbidden } = require('../utils/AppError');

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

// Throws 403 when the caller may not record; returns true when they may.
// Reuses applicationScopeFor / findActiveAssignment / hasFunction (never copies their rules).
async function canRecordResults(user, application, drive, fn = 'results_status') {
  if (!user) throw forbidden('You do not have permission to do this');

  // D28: nobody may change the status of their own record on staff status-update routes.
  if (application && sameId(application.studentId, user.id)) {
    throw forbidden('You cannot change the status of your own record');
  }

  if (user.role === 'admin') return true;

  if (user.role === 'po') {
    const scope = applicationScopeFor(user);
    if (!scope || scope.covers(application.profileSnapshot || {}) !== true) {
      throw forbidden('This application is outside your scope');
    }
    return true;
  }

  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, drive && drive._id);
    // D27: no active assignment (or wrong function) is 403 whether or not the application exists.
    if (!assignment || !hasFunction(assignment, [fn])) {
      throw forbidden('You are not assigned to this drive for this task');
    }
    // D136, D49: a missing or empty scope covers nobody.
    const scope = applicationScopeFor(user, assignment);
    if (!scope || scope.covers(application.profileSnapshot || {}) !== true) {
      throw forbidden('This application is outside your scope');
    }
    return true;
  }

  // volunteer, student, training and any other role
  throw forbidden('You do not have permission to do this');
}

module.exports = { canRecordResults };
