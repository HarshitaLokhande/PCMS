const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

const idOrNull = (value) => (value == null || value === '' ? null : value);

function toScopeDto(scope) {
  if (!scope) {
    return { departmentId: null, categoryId: null, programmeIds: [] };
  }
  return {
    departmentId: idOrNull(scope.departmentId),
    categoryId: idOrNull(scope.categoryId),
    programmeIds: Array.isArray(scope.programmeIds) ? scope.programmeIds : [],
  };
}

function toAssignmentDto(assignment) {
  const plain = toPlain(assignment);
  return {
    id: plain._id,
    userId: plain.userId,
    driveId: plain.driveId,
    functions: plain.functions || [],
    scope: toScopeDto(plain.scope),
    assignedBy: plain.assignedBy,
    active: plain.active === true,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

module.exports = { toAssignmentDto, toScopeDto };
