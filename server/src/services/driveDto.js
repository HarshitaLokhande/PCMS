const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

function toTargetDto(target, targetIndex) {
  return {
    targetIndex,
    departmentId: target.departmentId,
    programmeId: target.programmeId,
    categoryId: target.categoryId,
    yearOfPassing: target.yearOfPassing,
    minCgpa: target.minCgpa ?? null,
    minTenth: target.minTenth ?? null,
    minTwelfth: target.minTwelfth ?? null,
    maxActiveBacklogs: target.maxActiveBacklogs ?? null,
  };
}

// targets, when given, is an already built list of target DTOs (for example filtered by scope).
function toDriveDto(drive, { company, targets } = {}) {
  const plain = toPlain(drive);
  const dates = plain.dates || {};
  const instructions = plain.instructions || {};
  return {
    id: plain._id,
    companyId: plain.companyId,
    company: company ? { id: company._id, name: company.name } : null,
    sessionId: plain.sessionId,
    level: plain.level,
    ownerDepartmentId: plain.ownerDepartmentId ?? null,
    roleTitle: plain.roleTitle ?? null,
    location: plain.location ?? null,
    packageLpa: plain.packageLpa ?? null,
    requiredSkills: plain.requiredSkills || [],
    isDream: plain.isDream,
    status: plain.status,
    dates: {
      registrationOpensAt: dates.registrationOpensAt ?? null,
      registrationClosesAt: dates.registrationClosesAt ?? null,
      driveDate: dates.driveDate ?? null,
    },
    instructions: {
      dressCode: instructions.dressCode ?? null,
      venue: instructions.venue ?? null,
      notes: instructions.notes ?? null,
    },
    criteriaLocked: plain.criteriaLocked,
    publishedAt: plain.publishedAt ?? null,
    createdBy: plain.createdBy,
    targets: targets ?? (plain.targets || []).map(toTargetDto),
  };
}

// D87: computed from the given time, never stored.
function registrationStatus(drive, now) {
  const { status } = drive;
  if (status !== 'Open') return { registrationOpen: false, registrationState: status };
  const time = now.getTime();
  if (time < drive.dates.registrationOpensAt.getTime()) {
    return { registrationOpen: false, registrationState: 'NotOpenYet' };
  }
  if (time >= drive.dates.registrationClosesAt.getTime()) {
    return { registrationOpen: false, registrationState: 'Closed' };
  }
  return { registrationOpen: true, registrationState: 'Open' };
}

module.exports = { toTargetDto, toDriveDto, registrationStatus };
