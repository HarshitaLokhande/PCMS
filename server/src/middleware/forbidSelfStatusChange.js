const asyncHandler = require('../utils/asyncHandler');
const { unauthorized, forbidden } = require('../utils/AppError');

// For staff status-update routes only (D28). resolveStudentId(req) returns the studentId
// (a user id) of the record being changed, or null/undefined when the record does not exist.
function forbidSelfStatusChange(resolveStudentId) {
  if (typeof resolveStudentId !== 'function') {
    throw new Error('forbidSelfStatusChange needs a resolver function');
  }

  return asyncHandler(async (req, res, next) => {
    if (!req.user) throw unauthorized();

    const studentId = await resolveStudentId(req);
    if (studentId !== null && studentId !== undefined && String(studentId) === req.user.id) {
      throw forbidden('You cannot change the status of your own record');
    }
    next();
  });
}

module.exports = forbidSelfStatusChange;
