// Day 6: debarment propose, decide, list, mine and counting (D145, D146, D163–D166).
const Debarment = require('../models/Debarment');
const StudentProfile = require('../models/StudentProfile');
const User = require('../models/User');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const { audit } = require('./auditService');
const { getPolicy } = require('./policyService');
const { getSystemUserId } = require('./systemUser');
const { canViewStudent, studentFilterFor } = require('./studentScopeService');
const notificationService = require('./notificationService');
const { toDebarmentDto } = require('./debarmentDto');
const { DEBARMENT_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const PROPOSE_REASONS = new Set(['withdrawal', 'no_show']);
const OWN_LIST_STATUSES = ['Confirmed', 'Waived', 'Expired'];
const COUNT_BATCH = 200;
const EXPIRE_REASON = 'All counted drives used';

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
const idKey = (id) => String(id).toLowerCase();

const REASON_WORDS = Object.freeze({
  withdrawal: 'withdrew after the process started',
  no_show: 'did not attend a round',
});

async function companyNameOf(drive) {
  if (!drive || !drive.companyId) return 'a company';
  const company = await Company.findById(drive.companyId).select('name').lean();
  return company ? company.name : 'a company';
}

async function proposeDebarment({ studentId, driveId, reason, actorId, now = new Date() }) {
  if (!PROPOSE_REASONS.has(reason)) {
    throw badRequest('Debarment proposals only accept withdrawal or no_show', [
      { path: 'reason', message: 'Must be withdrawal or no_show' },
    ]);
  }

  const policy = await getPolicy();
  if (policy.autoProposeDebarment !== true) return null;

  const existing = await Debarment.findOne({
    studentId,
    driveId,
    status: { $in: ['Proposed', 'Confirmed'] },
  }).lean();
  if (existing) return existing;

  const created = await Debarment.create({
    studentId,
    driveId,
    reason,
    status: 'Proposed',
    proposedAt: now,
  });

  await audit({
    actorId,
    action: AUDIT_ACTIONS.DEBARMENT_PROPOSED,
    entityType: 'Debarment',
    entityId: created._id,
    driveId,
    before: null,
    after: { status: 'Proposed', reason },
  });

  await notificationService.runTrigger(async () => {
    const [profile, student, drive] = await Promise.all([
      StudentProfile.findOne({ userId: studentId }).select('departmentId categoryId').lean(),
      User.findById(studentId).select('name').lean(),
      Drive.findById(driveId).select('companyId roleTitle').lean(),
    ]);
    if (!profile || !drive) return 0;
    const [poIds, companyName] = await Promise.all([
      notificationService.poRecipientsFor(profile),
      companyNameOf(drive),
    ]);
    const studentName = (student && student.name) || 'A student';
    const roleTitle = drive.roleTitle || 'a role';
    return notificationService.notify(poIds, {
      type: 'debarment_set',
      message: `${studentName} ${REASON_WORDS[reason]} for ${companyName}, ${roleTitle}`,
      data: { debarmentId: created._id, driveId, studentId },
    });
  });

  return created.toObject ? created.toObject() : created;
}

async function decide({ user, debarmentId, body, now = new Date() }) {
  if (!user || (user.role !== 'admin' && user.role !== 'po')) {
    throw forbidden('You do not have permission to do this');
  }

  const debarment = await Debarment.findById(debarmentId).lean();
  if (!debarment) throw notFound('Debarment not found');

  if (sameId(debarment.studentId, user.id)) {
    throw forbidden('You cannot decide a debarment on your own record');
  }

  const profile = await StudentProfile.findOne({ userId: debarment.studentId }).lean();
  if (!profile) throw notFound('Student profile not found');

  if (user.role === 'po') {
    if (!(await canViewStudent(user, profile))) {
      throw forbidden('You do not have permission to decide this debarment');
    }
  }

  const { decision, reason } = body;
  const nextStatus = decision === 'confirm' ? 'Confirmed' : 'Waived';
  assertTransition(DEBARMENT_TRANSITIONS, debarment.status, nextStatus, 'debarment');

  const before = { status: debarment.status, drivesRemaining: debarment.drivesRemaining ?? null };
  let set;

  if (decision === 'confirm') {
    let drivesRemaining = body.drivesRemaining;
    if (drivesRemaining === undefined) {
      const policy = await getPolicy();
      if (typeof policy.debarDrivesDefault !== 'number') {
        throw new Error('The debarDrivesDefault policy setting is missing');
      }
      drivesRemaining = policy.debarDrivesDefault;
    }
    set = {
      status: 'Confirmed',
      drivesRemaining,
      decidedBy: user.id,
      decidedAt: now,
      decisionReason: reason,
    };
  } else {
    set = {
      status: 'Waived',
      decidedBy: user.id,
      decidedAt: now,
      decisionReason: reason,
    };
  }

  const updated = await Debarment.findOneAndUpdate(
    { _id: debarment._id, status: debarment.status },
    { $set: set },
    UPDATE_OPTIONS
  ).lean();
  if (!updated) throw conflict('The debarment changed in the meantime. Reload it and try again.');

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.DEBARMENT_DECIDED,
    entityType: 'Debarment',
    entityId: updated._id,
    driveId: updated.driveId,
    before,
    after: { status: updated.status, drivesRemaining: updated.drivesRemaining ?? null },
    reason,
  });

  await notificationService.runTrigger(() => {
    const message =
      updated.status === 'Confirmed'
        ? `Your debarment was confirmed for ${updated.drivesRemaining} drive(s)`
        : 'Your debarment was waived';
    return notificationService.notify([String(updated.studentId)], {
      type: 'debarment_set',
      message,
      data: { debarmentId: updated._id, driveId: updated.driveId },
    });
  });

  return { debarment: toDebarmentDto(updated) };
}

async function loadDriveSummaries(driveIds) {
  const unique = [...new Set(driveIds.filter((id) => id != null).map(String))];
  if (unique.length === 0) return new Map();
  const drives = await Drive.find({ _id: { $in: unique } })
    .select('_id companyId roleTitle')
    .lean();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies = await Company.find({ _id: { $in: companyIds } })
    .select('_id name')
    .lean();
  const companyById = new Map(companies.map((company) => [String(company._id), company.name]));
  return new Map(
    drives.map((drive) => [
      String(drive._id),
      {
        id: drive._id,
        companyName: companyById.get(String(drive.companyId)) || 'a company',
        roleTitle: drive.roleTitle || null,
      },
    ])
  );
}

async function loadStudentSummaries(studentIds) {
  const unique = [...new Set(studentIds.map(String))];
  if (unique.length === 0) return new Map();
  const [users, profiles] = await Promise.all([
    User.find({ _id: { $in: unique } }).select('_id name').lean(),
    StudentProfile.find({ userId: { $in: unique } })
      .select('userId enrollmentNo')
      .lean(),
  ]);
  const nameById = new Map(users.map((user) => [idKey(user._id), user.name]));
  const enrollmentById = new Map(profiles.map((profile) => [idKey(profile.userId), profile.enrollmentNo]));
  return new Map(
    unique.map((id) => [
      idKey(id),
      {
        name: nameById.get(idKey(id)) || null,
        enrollmentNo: enrollmentById.get(idKey(id)) || null,
      },
    ])
  );
}

async function listDebarments({ user, query }) {
  if (!user || (user.role !== 'admin' && user.role !== 'po')) {
    throw forbidden('You do not have permission to do this');
  }

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const filter = {};
  if (query.status) filter.status = query.status;

  if (user.role === 'po') {
    const scopeFilter = await studentFilterFor(user);
    if (scopeFilter == null) {
      return { items: [], meta: { page, limit, total: 0 } };
    }
    const scopedIds = await StudentProfile.find(scopeFilter).distinct('userId');
    if (scopedIds.length === 0) {
      return { items: [], meta: { page, limit, total: 0 } };
    }
    filter.studentId = { $in: scopedIds };
  }

  const [rows, total] = await Promise.all([
    Debarment.find(filter)
      .sort({ proposedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Debarment.countDocuments(filter),
  ]);

  const [studentsById, drivesById] = await Promise.all([
    loadStudentSummaries(rows.map((row) => row.studentId)),
    loadDriveSummaries(rows.map((row) => row.driveId)),
  ]);

  const items = rows.map((row) => ({
    ...toDebarmentDto(row),
    student: studentsById.get(idKey(row.studentId)) || { name: null, enrollmentNo: null },
    drive: row.driveId ? drivesById.get(String(row.driveId)) || null : null,
  }));

  return { items, meta: { page, limit, total } };
}

async function listOwnDebarments({ user }) {
  if (!user || user.role !== 'student') {
    throw forbidden('Only a student can list their own debarments');
  }

  const rows = await Debarment.find({
    studentId: user.id,
    status: { $in: OWN_LIST_STATUSES },
  })
    .sort({ proposedAt: -1, _id: -1 })
    .lean();

  const drivesById = await loadDriveSummaries(rows.map((row) => row.driveId));
  const items = rows.map((row) => ({
    ...toDebarmentDto(row),
    drive: row.driveId ? drivesById.get(String(row.driveId)) || null : null,
  }));

  return { items };
}

async function countClosedDrive({ drive, closedAt, now = new Date() }) {
  const targets = drive.targets || [];
  if (targets.length === 0) return { counted: 0, expired: 0 };

  const studentIds = await StudentProfile.find({
    $or: targets.map((target) => ({
      programmeId: target.programmeId,
      batch: target.yearOfPassing,
    })),
  }).distinct('userId');

  if (studentIds.length === 0) return { counted: 0, expired: 0 };

  const driveId = drive._id;
  const candidates = await Debarment.find({
    studentId: { $in: studentIds },
    status: 'Confirmed',
    drivesRemaining: { $gt: 0 },
    decidedAt: { $lt: closedAt },
    driveId: { $ne: driveId },
    countedDriveIds: { $nin: [driveId] },
  })
    .select('_id')
    .lean();

  let counted = 0;
  let expired = 0;

  for (let i = 0; i < candidates.length; i += COUNT_BATCH) {
    const batch = candidates.slice(i, i + COUNT_BATCH);
    for (const { _id } of batch) {
      try {
        const updated = await Debarment.findOneAndUpdate(
          {
            _id,
            status: 'Confirmed',
            drivesRemaining: { $gt: 0 },
            countedDriveIds: { $nin: [driveId] },
          },
          {
            $push: { countedDriveIds: driveId },
            $inc: { drivesRemaining: -1 },
          },
          UPDATE_OPTIONS
        ).lean();
        if (!updated) continue;
        counted += 1;

        if (updated.drivesRemaining !== 0) continue;

        const expiredDoc = await Debarment.findOneAndUpdate(
          { _id, status: 'Confirmed', drivesRemaining: 0 },
          { $set: { status: 'Expired' } },
          UPDATE_OPTIONS
        ).lean();
        if (!expiredDoc) continue;
        expired += 1;

        await audit({
          actorId: await getSystemUserId(),
          action: AUDIT_ACTIONS.DEBARMENT_DECIDED,
          entityType: 'Debarment',
          entityId: expiredDoc._id,
          driveId: expiredDoc.driveId,
          before: { status: 'Confirmed', drivesRemaining: 1 },
          after: { status: 'Expired', drivesRemaining: 0 },
          reason: EXPIRE_REASON,
        });

        await notificationService.runTrigger(() =>
          notificationService.notify([String(expiredDoc.studentId)], {
            type: 'debarment_set',
            message: 'Your debarment has ended',
            data: { debarmentId: expiredDoc._id, driveId: expiredDoc.driveId },
          })
        );
      } catch (err) {
        logger.error(`countClosedDrive item failed: ${(err && err.name) || 'Error'}`);
      }
    }
  }

  return { counted, expired };
}

module.exports = {
  proposeDebarment,
  decide,
  listDebarments,
  listOwnDebarments,
  countClosedDrive,
};
