const Application = require('../models/Application');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const { audit } = require('./auditService');
const {
  loadDriveViewer,
  canEvaluateDrive,
  canViewDrive,
  assignmentFor,
  hiddenDriveError,
} = require('./driveAccess');
const { registrationStatus } = require('./driveDto');
const { closeIfExpired } = require('./driveLifecycleService');
const { evaluateForStudents, idKey } = require('./evaluationService');
const { applicationScopeFor } = require('./studentScopeService');
const notificationService = require('./notificationService');
const debarmentService = require('./debarmentService');
const { STATUS } = require('./rulesEngine');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { APPLICATION_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AppError, conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const DUPLICATE_KEY = 11000;
const ALREADY_APPLIED = 'You have already applied to this drive';
const CHANGED_MEANWHILE = 'The application changed in the meantime. Reload it and try again.';
const PROCESS_STARTED =
  'The drive is completed, so this application can no longer be withdrawn';
const REVIEW_ROLES = ['admin', 'po'];
const APPLICANT_ROLES = ['admin', 'po', 'coordinator'];
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
// D124: only an Applied application with a Pending review is in the queue and can be decided.
const AWAITING_REVIEW = { 'review.status': 'Pending', status: 'Applied' };

// Staff lists never carry projects, links, skills or the declaration from the snapshot.
const SNAPSHOT_SUMMARY_FIELDS = [
  'name',
  'email',
  'enrollmentNo',
  'programmeId',
  'batch',
  'cgpa',
  'tenthPercent',
  'twelfthPercent',
  'activeBacklogs',
  'verified',
];
const SNAPSHOT_SCOPE_FIELDS = ['departmentId', 'categoryId', 'programmeId'];
const snapshotProjection = (fields) => fields.map((field) => `profileSnapshot.${field}`).join(' ');
const STAFF_LIST_PROJECTION = `studentId driveId targetIndex status review eligibilityResult appliedAt rounds ${snapshotProjection([
  ...new Set([...SNAPSHOT_SUMMARY_FIELDS, ...SNAPSHOT_SCOPE_FIELDS]),
])}`;

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
const emptyPage = (page, limit) => ({ items: [], meta: { page, limit, total: 0 } });

const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

function toApplicationDto(application) {
  const plain = toPlain(application);
  return {
    id: plain._id,
    driveId: plain.driveId,
    targetIndex: plain.targetIndex,
    status: plain.status,
    review: plain.review,
    eligibilityResult: plain.eligibilityResult,
    statusHistory: plain.statusHistory || [],
    appliedAt: plain.appliedAt,
  };
}

function assertStudent(actor) {
  if (!actor || actor.role !== 'student') throw forbidden('Only a student can do this');
}

// D117: hidden drives, Drafts and missing drives all give the same 404.
async function loadEvaluableDrive(driveId, actor, now) {
  const drive = await closeIfExpired(driveId, now);
  const viewer = await loadDriveViewer(actor);
  if (canEvaluateDrive(viewer, drive) !== true) throw notFound('Drive not found');
  return drive;
}

async function evaluateOne(drive, actor, now) {
  const results = await evaluateForStudents(drive, [actor.id], now);
  return results.get(idKey(actor.id));
}

async function previewEligibility(driveId, actor, now = new Date()) {
  assertStudent(actor);
  const drive = await loadEvaluableDrive(driveId, actor, now);
  const [evaluation, existing] = await Promise.all([
    evaluateOne(drive, actor, now),
    Application.findOne({ studentId: actor.id, driveId: drive._id }).select('status review').lean(),
  ]);
  return {
    driveId: drive._id,
    status: evaluation.result.status,
    reasons: evaluation.result.reasons,
    targetIndex: evaluation.targetIndex,
    ...registrationStatus(drive, now),
    application: existing ? { id: existing._id, status: existing.status, review: existing.review } : null,
  };
}

// D118: a plain copy with ObjectIds kept; never changed after it is stored.
function buildProfileSnapshot(profile, actor, now) {
  const declaration = profile.declaration && profile.declaration.choice ? profile.declaration : null;
  return {
    name: actor.name ?? null,
    email: actor.email ?? null,
    enrollmentNo: profile.enrollmentNo,
    programmeId: profile.programmeId,
    departmentId: profile.departmentId,
    categoryId: profile.categoryId,
    batch: profile.batch,
    completedSemesters: profile.completedSemesters,
    cgpa: profile.cgpa,
    tenthPercent: profile.tenthPercent,
    twelfthPercent: profile.twelfthPercent,
    activeBacklogs: profile.activeBacklogs,
    clearedBacklogs: profile.clearedBacklogs,
    skills: [...(profile.skills || [])],
    projects: (profile.projects || []).map(({ title, description, link }) => ({
      title: title ?? null,
      description: description ?? null,
      link: link ?? null,
    })),
    links: [...(profile.links || [])],
    verified: profile.verified === true,
    declaration: declaration
      ? { sessionId: declaration.sessionId ?? null, choice: declaration.choice, at: declaration.at ?? null }
      : null,
    capturedAt: now,
  };
}

function assertRegistrationOpen(drive, now) {
  const { registrationOpen, registrationState } = registrationStatus(drive, now);
  if (registrationOpen) return;
  throw conflict(registrationState === 'NotOpenYet' ? 'Registration has not opened yet' : 'Registration is closed');
}

const notEligible = (reasons) =>
  new AppError(
    403,
    'NOT_ELIGIBLE',
    'You are not eligible for this drive',
    reasons.map(({ code, message }) => ({ code, message }))
  );

async function apply(driveId, actor, now = new Date()) {
  assertStudent(actor);
  const drive = await loadEvaluableDrive(driveId, actor, now);
  assertRegistrationOpen(drive, now);
  if (await Application.exists({ studentId: actor.id, driveId: drive._id })) throw conflict(ALREADY_APPLIED);

  const { result, targetIndex, profile } = await evaluateOne(drive, actor, now);
  if (result.status === STATUS.NOT_ELIGIBLE) throw notEligible(result.reasons);

  const held = result.status === STATUS.REQUIRES_REVIEW;
  const application = new Application({
    studentId: actor.id,
    driveId: drive._id,
    targetIndex,
    status: 'Applied',
    statusHistory: [{ status: 'Applied', by: actor.id, at: now, note: held ? 'Applied, held for review' : 'Applied' }],
    eligibilityResult: { status: result.status, reasons: result.reasons.map((reason) => reason.message) },
    review: { status: held ? 'Pending' : 'NotRequired' },
    profileSnapshot: buildProfileSnapshot(profile, actor, now),
    appliedAt: now,
  });
  try {
    await application.save();
  } catch (err) {
    if (err && err.code === DUPLICATE_KEY) throw conflict(ALREADY_APPLIED);
    throw err;
  }

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: application._id,
    driveId: drive._id,
    before: null,
    after: { status: application.status, review: { status: application.review.status } },
  });
  await notificationService.runTrigger(() => notificationService.notifyApplicationReceived(application, drive));
  return toApplicationDto(application);
}

// One query for the drives of the page and one for their companies.
async function loadDriveSummaries(applications, now) {
  if (applications.length === 0) return new Map();
  const driveIds = [...new Set(applications.map((application) => String(application.driveId)))];
  const drives = await Drive.find({ _id: { $in: driveIds } })
    .select('companyId roleTitle location status dates')
    .lean();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies =
    companyIds.length > 0 ? await Company.find({ _id: { $in: companyIds } }).select('name').lean() : [];
  const companyNames = new Map(companies.map((company) => [String(company._id), company.name]));

  return new Map(
    drives.map((drive) => [
      String(drive._id),
      {
        id: drive._id,
        companyName: companyNames.get(String(drive.companyId)) ?? null,
        roleTitle: drive.roleTitle ?? null,
        location: drive.location ?? null,
        status: drive.status,
        registrationState: registrationStatus(drive, now).registrationState,
      },
    ])
  );
}

async function listMyApplications(actor, query, now = new Date()) {
  assertStudent(actor);
  const { page, limit } = query;
  const filter = { studentId: actor.id };
  const [applications, total] = await Promise.all([
    Application.find(filter)
      .select('-profileSnapshot')
      .sort({ appliedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);
  const drivesById = await loadDriveSummaries(applications, now);
  const items = applications.map((application) => ({
    ...toApplicationDto(application),
    drive: drivesById.get(String(application.driveId)) ?? null,
  }));
  return { items, meta: { page, limit, total } };
}

// For forbidSelfStatusChange: the student (user id) an application belongs to, or null.
async function studentIdOf(applicationId) {
  const application = await Application.findById(applicationId).select('studentId').lean();
  return application ? String(application.studentId).toLowerCase() : null;
}

// D121 / D169: own application only; InProgress proposes a debarment (except held); Completed still refuses.
async function withdraw(applicationId, { note } = {}, actor, now = new Date()) {
  assertStudent(actor);
  const application = await Application.findById(applicationId).select('studentId driveId status review').lean();
  if (!application) throw notFound('Application not found');
  if (!sameId(application.studentId, actor.id)) throw forbidden('You can withdraw only your own application');
  assertTransition(APPLICATION_TRANSITIONS, application.status, 'Withdrawn', 'application');

  const drive = await Drive.findById(application.driveId).select('status').lean();
  if (drive && drive.status === 'Completed') throw conflict(PROCESS_STARTED);

  const text = note ? note : undefined;
  const entry = { status: 'Withdrawn', by: actor.id, at: now, ...(text ? { note: text } : {}) };
  const updated = await Application.findOneAndUpdate(
    { _id: application._id, studentId: application.studentId, status: application.status },
    { $set: { status: 'Withdrawn' }, $push: { statusHistory: entry } },
    UPDATE_OPTIONS
  )
    .select('-profileSnapshot')
    .lean();
  if (!updated) throw conflict(CHANGED_MEANWHILE);

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: application.status },
    after: { status: updated.status },
    reason: text,
  });

  // D169: propose only when the drive was already InProgress and the application was not held.
  if (drive && drive.status === 'InProgress' && (!application.review || application.review.status !== 'Pending')) {
    try {
      await debarmentService.proposeDebarment({
        studentId: application.studentId,
        driveId: application.driveId,
        reason: 'withdrawal',
        actorId: actor.id,
        now,
      });
    } catch (err) {
      logger.error(`proposeDebarment failed: ${(err && err.name) || 'Error'}`);
    }
  }

  return toApplicationDto(updated);
}

function assertRole(actor, roles) {
  if (!actor || !roles.includes(actor.role)) throw forbidden('You do not have permission to do this');
}

const covers = (scope, application) => scope !== null && scope.covers(application.profileSnapshot || {}) === true;

// D122, APP-16: the admin or a PO whose department (and category) matches the snapshot decides a held application.
async function resolveReview(applicationId, { decision, reason }, actor, now = new Date()) {
  assertRole(actor, REVIEW_ROLES);
  const application = await Application.findById(applicationId)
    .select(`studentId driveId status review ${snapshotProjection(SNAPSHOT_SCOPE_FIELDS)}`)
    .lean();
  if (!application) throw notFound('Application not found');
  if (!covers(applicationScopeFor(actor), application)) throw forbidden('This application is outside your scope');
  const before = { status: application.status, review: application.review };
  if (application.status !== 'Applied' || !application.review || application.review.status !== 'Pending') {
    throw conflict('This application is not waiting for a review');
  }

  const approve = decision === 'approve';
  const filter = { _id: application._id, ...AWAITING_REVIEW };
  const update = {
    $set: { review: { status: approve ? 'Approved' : 'Rejected', decidedBy: actor.id, reason, decidedAt: now } },
  };
  if (!approve) {
    assertTransition(APPLICATION_TRANSITIONS, application.status, 'Rejected', 'application');
    update.$set.status = 'Rejected';
    update.$push = { statusHistory: { status: 'Rejected', by: actor.id, at: now, note: reason } };
  }
  const updated = await Application.findOneAndUpdate(filter, update, UPDATE_OPTIONS).select('-profileSnapshot').lean();
  if (!updated) throw conflict(CHANGED_MEANWHILE);

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.ELIGIBILITY_REVIEWED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before,
    after: { status: updated.status, review: updated.review },
    reason,
  });
  await notificationService.runTrigger(async () => {
    const drive = await Drive.findById(updated.driveId).select('companyId').lean();
    if (drive) await notificationService.notifyReviewDecision(updated, drive, { decision, reason });
  });
  return toApplicationDto(updated);
}

const snapshotSummary = (snapshot = {}) =>
  Object.fromEntries(SNAPSHOT_SUMMARY_FIELDS.map((field) => [field, snapshot[field] ?? null]));

const roundItem = (round) => ({
  name: round.name ?? null,
  result: round.result ?? 'Pending',
  attendance: round.attendance ?? 'NotRecorded',
});

function toStaffListItem(application) {
  return {
    id: application._id,
    studentId: application.studentId,
    driveId: application.driveId,
    targetIndex: application.targetIndex,
    status: application.status,
    review: application.review,
    eligibilityResult: application.eligibilityResult,
    appliedAt: application.appliedAt,
    rounds: (application.rounds || []).map(roundItem),
    snapshot: snapshotSummary(application.profileSnapshot || {}),
  };
}

// The database filter does the scoping; the predicate is a second check on every row that is returned.
async function findScopedPage(scope, conditions, sort, { page, limit }) {
  const filter = { ...conditions, ...scope.filter };
  const [applications, total] = await Promise.all([
    Application.find(filter)
      .select(STAFF_LIST_PROJECTION)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);
  return { applications: applications.filter((application) => covers(scope, application)), total };
}

// D122, D124: held applications waiting for a decision, newest first.
async function listReviews(actor, query, now = new Date()) {
  assertRole(actor, REVIEW_ROLES);
  const { page, limit } = query;
  const scope = applicationScopeFor(actor);
  if (!scope) return emptyPage(page, limit);

  const { applications, total } = await findScopedPage(
    scope,
    AWAITING_REVIEW,
    { appliedAt: -1, _id: -1 },
    query
  );
  const drivesById = await loadDriveSummaries(applications, now);
  const items = applications.map((application) => ({
    ...toStaffListItem(application),
    drive: drivesById.get(String(application.driveId)) ?? null,
  }));
  return { items, meta: { page, limit, total } };
}

// D123: applicants of a drive the caller can see, limited to the snapshots in the caller's scope.
async function listDriveApplicants(driveId, actor, query, now = new Date()) {
  assertRole(actor, APPLICANT_ROLES);
  const drive = await closeIfExpired(driveId, now);
  const viewer = await loadDriveViewer(actor);
  if (canViewDrive(viewer, drive) !== true) throw hiddenDriveError(actor, drive);

  const { page, limit, status, review, verified } = query;
  const scope = applicationScopeFor(actor, actor.role === 'coordinator' ? assignmentFor(viewer, drive) : null);
  if (!scope) return emptyPage(page, limit);

  const conditions = { driveId: drive._id };
  if (status) conditions.status = status;
  if (review) conditions['review.status'] = review;
  if (verified !== undefined) conditions['profileSnapshot.verified'] = verified;

  const { applications, total } = await findScopedPage(
    scope,
    conditions,
    { 'profileSnapshot.enrollmentNo': 1, _id: 1 },
    query
  );
  return { items: applications.map(toStaffListItem), meta: { page, limit, total } };
}

module.exports = {
  previewEligibility,
  apply,
  listMyApplications,
  toApplicationDto,
  toStaffListItem,
  studentIdOf,
  withdraw,
  resolveReview,
  listReviews,
  listDriveApplicants,
  loadEvaluableDrive,
};
