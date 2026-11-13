const Application = require('../models/Application');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const { audit } = require('./auditService');
const { loadDriveViewer, canEvaluateDrive } = require('./driveAccess');
const { registrationStatus } = require('./driveDto');
const { closeIfExpired } = require('./driveLifecycleService');
const { evaluateForStudents, idKey } = require('./evaluationService');
const { STATUS } = require('./rulesEngine');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { AppError, conflict, forbidden, notFound } = require('../utils/AppError');

const DUPLICATE_KEY = 11000;
const ALREADY_APPLIED = 'You have already applied to this drive';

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

module.exports = { previewEligibility, apply, listMyApplications, toApplicationDto };
