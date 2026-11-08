const User = require('../models/User');
const Programme = require('../models/Programme');
const StudentProfile = require('../models/StudentProfile');
const { audit } = require('./auditService');
const { canViewStudent } = require('./studentScopeService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');

const STAFF_VIEW_ROLES = ['admin', 'po', 'coordinator'];

// D51: a change to any of these resets verification and is audited as PROFILE_UPDATED.
const ELIGIBILITY_FIELDS = [
  'enrollmentNo',
  'programmeId',
  'batch',
  'completedSemesters',
  'cgpa',
  'tenthPercent',
  'twelfthPercent',
  'activeBacklogs',
  'clearedBacklogs',
];
const ID_FIELDS = ['programmeId'];
const LIST_FIELDS = ['skills', 'projects', 'links'];

const sameId = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

const normalizeProjects = (projects = []) =>
  projects.map(({ title, description, link }) => ({ title, description, link }));

const listKey = (field, value) =>
  JSON.stringify(field === 'projects' ? normalizeProjects(value) : value || []);

function toPublicProfile(profile, user, programme) {
  const plain = typeof profile.toObject === 'function' ? profile.toObject() : profile;
  const declaration = plain.declaration && plain.declaration.choice ? plain.declaration : null;
  return {
    userId: plain.userId,
    name: user ? user.name : null,
    email: user ? user.email : null,
    enrollmentNo: plain.enrollmentNo,
    programme: programme ? { id: programme._id, name: programme.name } : null,
    departmentId: plain.departmentId,
    categoryId: plain.categoryId,
    batch: plain.batch,
    completedSemesters: plain.completedSemesters,
    cgpa: plain.cgpa,
    tenthPercent: plain.tenthPercent,
    twelfthPercent: plain.twelfthPercent,
    activeBacklogs: plain.activeBacklogs,
    clearedBacklogs: plain.clearedBacklogs,
    skills: plain.skills || [],
    projects: normalizeProjects(plain.projects),
    links: plain.links || [],
    verified: plain.verified,
    verifiedBy: plain.verifiedBy ?? null,
    verifiedAt: plain.verifiedAt ?? null,
    declaration: declaration
      ? { sessionId: declaration.sessionId ?? null, choice: declaration.choice, at: declaration.at ?? null }
      : null,
  };
}

async function buildPublicProfile(profile) {
  const [user, programme] = await Promise.all([
    User.findById(profile.userId).select('name email').lean(),
    Programme.findById(profile.programmeId).select('name').lean(),
  ]);
  return toPublicProfile(profile, user, programme);
}

async function loadActiveProgramme(programmeId) {
  const programme = await Programme.findOne({ _id: programmeId, active: true }).lean();
  if (!programme) {
    throw badRequest('Programme does not exist or is inactive', [
      { path: 'body.programmeId', message: 'Programme does not exist or is inactive' },
    ]);
  }
  return programme;
}

function assertSemestersWithinDuration(completedSemesters, programme) {
  if (completedSemesters > programme.durationSemesters) {
    const message = `Cannot be more than the programme duration of ${programme.durationSemesters} semesters`;
    throw badRequest(message, [{ path: 'body.completedSemesters', message }]);
  }
}

async function assertEnrollmentNoFree(enrollmentNo, exceptUserId) {
  const filter = { enrollmentNo };
  if (exceptUserId) filter.userId = { $ne: exceptUserId };
  if (await StudentProfile.exists(filter)) {
    throw conflict('A profile with this enrollment number already exists', [
      { path: 'body.enrollmentNo', message: 'Already exists' },
    ]);
  }
}

async function createProfile(input, actor) {
  if (await StudentProfile.exists({ userId: actor.id })) {
    throw conflict('You already have a profile');
  }
  await assertEnrollmentNoFree(input.enrollmentNo);

  const programme = await loadActiveProgramme(input.programmeId);
  assertSemestersWithinDuration(input.completedSemesters, programme);

  const user = await User.findById(actor.id);
  if (!user) throw notFound('User not found');

  const profile = new StudentProfile({
    userId: user._id,
    enrollmentNo: input.enrollmentNo,
    programmeId: programme._id,
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
    batch: input.batch,
    completedSemesters: input.completedSemesters,
    cgpa: input.cgpa,
    tenthPercent: input.tenthPercent,
    twelfthPercent: input.twelfthPercent,
    activeBacklogs: input.activeBacklogs,
    clearedBacklogs: input.clearedBacklogs,
    skills: input.skills || [],
    projects: input.projects || [],
    links: input.links || [],
  });
  await profile.save();

  user.departmentId = programme.departmentId;
  user.categoryId = programme.categoryId;
  await user.save();

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.PROFILE_CREATED,
    entityType: 'StudentProfile',
    entityId: profile._id,
    after: profile.toObject(),
  });

  return toPublicProfile(profile, user, programme);
}

async function getOwnProfile(actor) {
  const profile = await StudentProfile.findOne({ userId: actor.id }).lean();
  return profile ? buildPublicProfile(profile) : null;
}

async function getProfile(userId, actor) {
  if (actor.role === 'student') {
    if (!sameId(userId, actor.id)) throw forbidden("You cannot view another student's profile");
  } else if (!STAFF_VIEW_ROLES.includes(actor.role)) {
    throw forbidden('You do not have permission to do this');
  }

  const profile = await StudentProfile.findOne({ userId }).lean();
  if (!profile) throw notFound('Student profile not found');

  if (actor.role !== 'student' && !(await canViewStudent(actor, profile))) {
    throw forbidden('This student is outside your scope');
  }
  return buildPublicProfile(profile);
}

function isChanged(field, value, profile, user) {
  if (field === 'name') return value !== user.name;
  if (ID_FIELDS.includes(field)) return !sameId(value, profile[field]);
  if (LIST_FIELDS.includes(field)) return listKey(field, value) !== listKey(field, profile.toObject()[field]);
  return value !== profile[field];
}

const pick = (source, fields) => Object.fromEntries(fields.map((field) => [field, source[field]]));

async function updateProfile(userId, input, actor) {
  if (!sameId(userId, actor.id)) throw forbidden('You can only edit your own profile');

  const profile = await StudentProfile.findOne({ userId: actor.id });
  if (!profile) throw notFound('Student profile not found');
  const user = await User.findById(actor.id);
  if (!user) throw notFound('User not found');

  const changes = Object.fromEntries(
    Object.entries(input).filter(([field, value]) => isChanged(field, value, profile, user))
  );
  const changedFields = Object.keys(changes);
  if (changedFields.length === 0) return buildPublicProfile(profile);

  let programme = null;
  if (changes.programmeId) {
    programme = await loadActiveProgramme(changes.programmeId);
  } else if (changes.completedSemesters !== undefined) {
    programme = await Programme.findById(profile.programmeId).lean();
  }
  if (programme) {
    assertSemestersWithinDuration(changes.completedSemesters ?? profile.completedSemesters, programme);
  }
  if (changes.enrollmentNo) await assertEnrollmentNoFree(changes.enrollmentNo, actor.id);

  const eligibilityChanged = changedFields.filter((field) => ELIGIBILITY_FIELDS.includes(field));
  const auditFields = [...eligibilityChanged];
  if (changes.programmeId) {
    if (!sameId(profile.departmentId, programme.departmentId)) auditFields.push('departmentId');
    if (!sameId(profile.categoryId, programme.categoryId)) auditFields.push('categoryId');
  }
  auditFields.push('verified');
  const before = pick(profile.toObject(), auditFields);

  for (const field of changedFields) {
    if (field !== 'name') profile.set(field, changes[field]);
  }
  if (changes.programmeId) {
    profile.departmentId = programme.departmentId;
    profile.categoryId = programme.categoryId;
  }
  if (eligibilityChanged.length > 0) {
    profile.verified = false;
    profile.verifiedBy = undefined;
    profile.verifiedAt = undefined;
  }
  await profile.save();

  if (changes.name !== undefined || changes.programmeId) {
    if (changes.name !== undefined) user.name = changes.name;
    if (changes.programmeId) {
      user.departmentId = programme.departmentId;
      user.categoryId = programme.categoryId;
    }
    await user.save();
  }

  if (eligibilityChanged.length > 0) {
    await audit({
      actorId: actor.id,
      action: AUDIT_ACTIONS.PROFILE_UPDATED,
      entityType: 'StudentProfile',
      entityId: profile._id,
      before,
      after: pick(profile.toObject(), auditFields),
    });
  }

  const currentProgramme =
    programme && sameId(programme._id, profile.programmeId)
      ? programme
      : await Programme.findById(profile.programmeId).select('name').lean();
  return toPublicProfile(profile, user, currentProgramme);
}

module.exports = { createProfile, getOwnProfile, getProfile, updateProfile };
