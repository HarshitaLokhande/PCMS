// The only place that loads rules engine inputs (D111, D119). One query per collection for any number of students.
const StudentProfile = require('../models/StudentProfile');
const Programme = require('../models/Programme');
const Offer = require('../models/Offer');
const Drive = require('../models/Drive');
const Debarment = require('../models/Debarment');
const { getPolicy } = require('./policyService');
const { evaluate, STATUS } = require('./rulesEngine');

const PROFILE_MISSING = Object.freeze({
  status: STATUS.NOT_ELIGIBLE,
  reasons: [{ code: 'PROFILE_MISSING', message: 'Create your profile first' }],
});

const idKey = (id) => String(id).toLowerCase();
const uniqueIds = (ids) => [...new Set(ids.filter((id) => id != null).map(idKey))];

const groupBy = (items, keyOf) => {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
};

async function loadInputs(userIds) {
  const profiles = await StudentProfile.find({ userId: { $in: userIds } }).lean();
  const programmeIds = uniqueIds(profiles.map((profile) => profile.programmeId));
  const [programmes, offers, debarments] = await Promise.all([
    programmeIds.length > 0
      ? Programme.find({ _id: { $in: programmeIds } }).select('placementStartsAfterSemester').lean()
      : [],
    Offer.find({ studentId: { $in: userIds } })
      .select('studentId driveId type status startDate endDate')
      .lean(),
    Debarment.find({ studentId: { $in: userIds }, status: 'Confirmed' })
      .select('studentId status drivesRemaining')
      .lean(),
  ]);
  const offerDriveIds = uniqueIds(offers.map((offer) => offer.driveId));
  const offerDrives =
    offerDriveIds.length > 0 ? await Drive.find({ _id: { $in: offerDriveIds } }).select('isDream').lean() : [];

  return {
    profilesByUser: new Map(profiles.map((profile) => [idKey(profile.userId), profile])),
    programmesById: new Map(programmes.map((programme) => [idKey(programme._id), programme])),
    offersByUser: groupBy(offers, (offer) => idKey(offer.studentId)),
    dreamDriveIds: new Set(offerDrives.filter((drive) => drive.isDream === true).map((drive) => idKey(drive._id))),
    debarmentsByUser: groupBy(debarments, (debarment) => idKey(debarment.studentId)),
  };
}

const declarationOf = (profile) => {
  const declaration = profile.declaration;
  if (!declaration || !declaration.choice) return null;
  return { choice: declaration.choice, sessionId: declaration.sessionId ?? null };
};

function buildStudent(userId, profile, inputs, now) {
  const programme = inputs.programmesById.get(idKey(profile.programmeId));
  const offers = inputs.offersByUser.get(userId) || [];
  const debarments = inputs.debarmentsByUser.get(userId) || [];
  return {
    userId,
    programmeId: profile.programmeId,
    batch: Number(profile.batch),
    completedSemesters: Number(profile.completedSemesters),
    placementStartsAfterSemester: programme ? Number(programme.placementStartsAfterSemester) : undefined,
    cgpa: profile.cgpa,
    tenthPercent: profile.tenthPercent,
    twelfthPercent: profile.twelfthPercent,
    activeBacklogs: profile.activeBacklogs,
    verified: profile.verified === true,
    declaration: declarationOf(profile),
    offers: offers.map((offer) => ({
      type: offer.type,
      status: offer.status,
      startDate: offer.startDate ?? null,
      endDate: offer.endDate ?? null,
      driveIsDream: inputs.dreamDriveIds.has(idKey(offer.driveId)),
    })),
    debarments: debarments.map((debarment) => ({
      status: debarment.status,
      drivesRemaining: debarment.drivesRemaining,
    })),
    now,
  };
}

// The student's target: same programme and year of passing as the batch (at most one per drive, D117).
function findTargetIndex(drive, profile) {
  const index = (drive.targets || []).findIndex(
    (target) => idKey(target.programmeId) === idKey(profile.programmeId) && target.yearOfPassing === Number(profile.batch)
  );
  return index === -1 ? null : index;
}

// Returns a Map keyed by the user id as a lowercase string: { result: { status, reasons }, targetIndex, profile }.
async function evaluateForStudents(drive, userIds, now = new Date()) {
  const keys = uniqueIds(userIds);
  const results = new Map();
  if (keys.length === 0) return results;

  const policy = await getPolicy();
  const inputs = await loadInputs(keys);

  for (const userId of keys) {
    const profile = inputs.profilesByUser.get(userId) || null;
    if (!profile) {
      results.set(userId, {
        result: { status: PROFILE_MISSING.status, reasons: PROFILE_MISSING.reasons.map((r) => ({ ...r })) },
        targetIndex: null,
        profile: null,
      });
      continue;
    }
    const targetIndex = findTargetIndex(drive, profile);
    const target = targetIndex === null ? null : drive.targets[targetIndex];
    const result = evaluate(buildStudent(userId, profile, inputs, now), drive, target, policy);
    results.set(userId, { result, targetIndex, profile });
  }
  return results;
}

module.exports = { evaluateForStudents, idKey };
