// Scoped analytics (ANA-1 to ANA-5, D229 to D233). Live figures only; never cached (AGENTS rule 16).
const mongoose = require('mongoose');
const StudentProfile = require('../models/StudentProfile');
const Application = require('../models/Application');
const Offer = require('../models/Offer');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const Department = require('../models/Department');
const AuditLog = require('../models/AuditLog');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');
const User = require('../models/User');
const Session = require('../models/Session');
const { studentFilterFor, applicationScopeFor } = require('./studentScopeService');
const { loadDriveViewer, driveFilterFor, canViewDrive } = require('./driveAccess');
const { findActiveAssignment } = require('./scopeService');
const { evaluateForStudents } = require('./evaluationService');
const { getActiveSession, getActiveSessionForBatch } = require('./sessionService');
const { CHOICE_TYPES } = require('./offerChoiceService');
const { pickFinalOffer, median, round2, percent, countFunnel } = require('../utils/analyticsMath');
const { forbidden, notFound } = require('../utils/AppError');

const DAY_MS = 24 * 60 * 60 * 1000;
const ELIGIBLE_CAP = 2000;
const WORKLOAD_CAP = 100;

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
const isEmptyId = (id) => id == null || id === '';
const isIdValue = (id) => id != null && id !== '' && mongoose.isObjectIdOrHexString(String(id));
const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));
const idKey = (id) => String(id).toLowerCase();

const emptyFunnel = () => ({ applied: 0, shortlisted: 0, interviewed: 0, selected: 0 });

const emptyTotals = () => ({
  agreed: 0,
  placed: 0,
  placementPercent: 0,
  withPackage: 0,
  averageLpa: null,
  medianLpa: null,
  maxLpa: null,
});

const emptyOverview = (filters) => ({
  session: null,
  filters: {
    batch: filters.batch ?? null,
    departmentId: filters.departmentId ?? null,
  },
  totals: emptyTotals(),
  byDepartment: [],
  byBatch: [],
  byCompany: [],
  funnel: emptyFunnel(),
});

function assertOverviewRole(user) {
  if (!user || (user.role !== 'admin' && user.role !== 'po')) {
    throw forbidden('You do not have permission to do this');
  }
}

function assertDriveAnalyticsRole(user) {
  if (!user || (user.role !== 'admin' && user.role !== 'po' && user.role !== 'coordinator')) {
    throw forbidden('You do not have permission to do this');
  }
}

function assertWorkloadRole(user) {
  if (!user || (user.role !== 'admin' && user.role !== 'po')) {
    throw forbidden('You do not have permission to do this');
  }
}

async function resolveSession(sessionId, batch) {
  if (sessionId) {
    if (!isIdValue(sessionId)) return null;
    return Session.findById(sessionId).lean();
  }
  if (batch != null) return getActiveSessionForBatch(batch);
  return getActiveSession();
}

function assertPoDepartmentFilter(user, departmentId) {
  if (user.role !== 'po' || departmentId == null) return;
  if (isEmptyId(user.departmentId) || !sameId(departmentId, user.departmentId)) {
    throw forbidden('This department is outside your scope');
  }
}

const PLACEMENT_TYPES = new Set(CHOICE_TYPES);

function isPlacementOffer(offer) {
  return PLACEMENT_TYPES.has(offer.type) && offer.status !== 'CancelledByCompany';
}

function packageFigures(packages) {
  if (packages.length === 0) {
    return { withPackage: 0, averageLpa: null, medianLpa: null, maxLpa: null };
  }
  const sum = packages.reduce((total, value) => total + value, 0);
  return {
    withPackage: packages.length,
    averageLpa: round2(sum / packages.length),
    medianLpa: round2(median(packages)),
    maxLpa: round2(Math.max(...packages)),
  };
}

function emptyDriveCounts() {
  return { applied: 0, shortlisted: 0, interviewed: 0, selected: 0, offers: 0, accepted: 0 };
}

function scopeForDriveCounts(user, assignment) {
  if (user.role === 'admin') return applicationScopeFor(user);
  if (user.role === 'po') return applicationScopeFor(user);
  if (user.role === 'coordinator') return applicationScopeFor(user, assignment);
  return null;
}

async function loadSessionDriveRefs(sessionId) {
  return Drive.find({ sessionId }).select('_id companyId').lean();
}

async function computeDriveCounts({ user, drives, assignmentsByDriveId }) {
  const countsByDrive = new Map(drives.map((drive) => [idKey(drive._id), emptyDriveCounts()]));
  if (drives.length === 0) return countsByDrive;

  const driveIds = drives.map((drive) => drive._id);
  const [applications, offers] = await Promise.all([
    Application.find({ driveId: { $in: driveIds } })
      .select(
        'driveId status statusHistory.status rounds.attendance profileSnapshot.departmentId profileSnapshot.categoryId profileSnapshot.programmeId profileSnapshot.batch'
      )
      .lean(),
    Offer.find({ driveId: { $in: driveIds } })
      .select('driveId status applicationId')
      .lean(),
  ]);

  const coveredApplicationIds = new Set();
  const appsByDrive = new Map();

  for (const application of applications) {
    const driveKey = idKey(application.driveId);
    const assignment =
      user.role === 'coordinator' && assignmentsByDriveId ? assignmentsByDriveId.get(driveKey) : null;
    const scope = scopeForDriveCounts(user, assignment);
    if (!scope || scope.covers(application.profileSnapshot || {}) !== true) continue;
    coveredApplicationIds.add(idKey(application._id));
    if (!appsByDrive.has(driveKey)) appsByDrive.set(driveKey, []);
    appsByDrive.get(driveKey).push(application);
  }

  for (const [driveKey, apps] of appsByDrive) {
    const funnel = countFunnel(apps);
    const counts = countsByDrive.get(driveKey) || emptyDriveCounts();
    counts.applied = funnel.applied;
    counts.shortlisted = funnel.shortlisted;
    counts.interviewed = funnel.interviewed;
    counts.selected = funnel.selected;
    countsByDrive.set(driveKey, counts);
  }

  for (const offer of offers) {
    if (offer.status === 'CancelledByCompany') continue;
    if (!coveredApplicationIds.has(idKey(offer.applicationId))) continue;
    const counts = countsByDrive.get(idKey(offer.driveId));
    if (!counts) continue;
    counts.offers += 1;
    if (offer.status === 'Accepted') counts.accepted += 1;
  }

  return countsByDrive;
}

async function companiesByIdFor(drives) {
  if (drives.length === 0) return new Map();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies = await Company.find({ _id: { $in: companyIds } }).select('name').lean();
  return new Map(companies.map((company) => [idKey(company._id), company]));
}

function toDriveListItem(drive, company, counts) {
  return {
    driveId: String(drive._id),
    companyName: company ? company.name : null,
    roleTitle: drive.roleTitle ?? null,
    level: drive.level,
    isDream: drive.isDream === true,
    status: drive.status,
    registrationClosesAt: drive.dates.registrationClosesAt,
    counts: counts || emptyDriveCounts(),
  };
}

async function overview({ user, query, now = new Date() }) {
  assertOverviewRole(user);
  void now;

  const batch = query.batch;
  const departmentId = query.departmentId ?? null;
  assertPoDepartmentFilter(user, departmentId);

  const session = await resolveSession(query.sessionId, batch);
  if (!session) return emptyOverview({ batch, departmentId });

  const scopeFilter = await studentFilterFor(user);
  if (scopeFilter === null) {
    return {
      ...emptyOverview({ batch, departmentId }),
      session: { id: String(session._id), name: session.name },
    };
  }

  const profileFilter = {
    'declaration.choice': 'agree',
    'declaration.sessionId': session._id,
    ...scopeFilter,
  };
  if (batch != null) profileFilter.batch = batch;
  if (departmentId != null) profileFilter.departmentId = toObjectId(departmentId);

  const profiles = await StudentProfile.find(profileFilter)
    .select('userId departmentId programmeId categoryId batch')
    .lean();

  const studentIds = profiles.map((profile) => profile.userId);
  const sessionDrives = await loadSessionDriveRefs(session._id);
  const sessionDriveIds = sessionDrives.map((drive) => drive._id);
  const driveCompanyById = new Map(sessionDrives.map((drive) => [idKey(drive._id), idKey(drive.companyId)]));

  const offers =
    studentIds.length > 0 && sessionDriveIds.length > 0
      ? await Offer.find({ studentId: { $in: studentIds }, driveId: { $in: sessionDriveIds } })
          .select('studentId driveId type status isFinal packageLpa')
          .lean()
      : [];

  const offersByStudent = new Map();
  for (const offer of offers) {
    const key = idKey(offer.studentId);
    if (!offersByStudent.has(key)) offersByStudent.set(key, []);
    offersByStudent.get(key).push(offer);
  }

  const placedStudentKeys = new Set();
  const finalByStudent = new Map();
  for (const profile of profiles) {
    const key = idKey(profile.userId);
    const studentOffers = offersByStudent.get(key) || [];
    if (studentOffers.some(isPlacementOffer)) placedStudentKeys.add(key);
    finalByStudent.set(key, pickFinalOffer(studentOffers));
  }

  // D231: an offer without a numeric packageLpa gives no package.
  const packageOf = (offer) =>
    offer && typeof offer.packageLpa === 'number' && Number.isFinite(offer.packageLpa) ? offer.packageLpa : null;

  const packages = [];
  for (const finalOffer of finalByStudent.values()) {
    const value = packageOf(finalOffer);
    if (value !== null) packages.push(value);
  }

  const agreed = profiles.length;
  const placed = placedStudentKeys.size;
  const packageStats = packageFigures(packages);

  const deptIds = [...new Set(profiles.map((profile) => idKey(profile.departmentId)))];
  const departments =
    deptIds.length > 0
      ? await Department.find({ _id: { $in: deptIds } }).select('name').lean()
      : [];
  const departmentNameById = new Map(departments.map((dept) => [idKey(dept._id), dept.name]));

  const byDepartmentMap = new Map();
  const byBatchMap = new Map();
  for (const profile of profiles) {
    const studentKey = idKey(profile.userId);
    const finalPackage = packageOf(finalByStudent.get(studentKey));

    const deptKey = idKey(profile.departmentId);
    if (!byDepartmentMap.has(deptKey)) {
      byDepartmentMap.set(deptKey, {
        departmentId: String(profile.departmentId),
        agreed: 0,
        placed: 0,
        packageSum: 0,
        packageCount: 0,
      });
    }
    const deptRow = byDepartmentMap.get(deptKey);
    deptRow.agreed += 1;
    if (placedStudentKeys.has(studentKey)) deptRow.placed += 1;
    if (finalPackage !== null) {
      deptRow.packageSum += finalPackage;
      deptRow.packageCount += 1;
    }

    const batchKey = Number(profile.batch);
    if (!byBatchMap.has(batchKey)) {
      byBatchMap.set(batchKey, { batch: batchKey, agreed: 0, placed: 0, packageSum: 0, packageCount: 0 });
    }
    const batchRow = byBatchMap.get(batchKey);
    batchRow.agreed += 1;
    if (placedStudentKeys.has(studentKey)) batchRow.placed += 1;
    if (finalPackage !== null) {
      batchRow.packageSum += finalPackage;
      batchRow.packageCount += 1;
    }
  }

  // D238: group averages are over the final-offer packages of the group, null when there is none.
  const groupAverage = (row) => (row.packageCount > 0 ? round2(row.packageSum / row.packageCount) : null);

  const byDepartment = [...byDepartmentMap.values()]
    .map((row) => ({
      departmentId: row.departmentId,
      name: departmentNameById.get(idKey(row.departmentId)) || null,
      agreed: row.agreed,
      placed: row.placed,
      placementPercent: percent(row.placed, row.agreed),
      averageLpa: groupAverage(row),
    }))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

  const byBatch = [...byBatchMap.values()]
    .map((row) => ({
      batch: row.batch,
      agreed: row.agreed,
      placed: row.placed,
      placementPercent: percent(row.placed, row.agreed),
      averageLpa: groupAverage(row),
    }))
    .sort((a, b) => a.batch - b.batch);

  const companyStats = new Map();
  const baseStudentSet = new Set(studentIds.map(idKey));
  for (const offer of offers) {
    if (!isPlacementOffer(offer)) continue;
    if (!baseStudentSet.has(idKey(offer.studentId))) continue;
    const companyKey = driveCompanyById.get(idKey(offer.driveId));
    if (!companyKey) continue;
    if (!companyStats.has(companyKey)) {
      companyStats.set(companyKey, {
        companyId: companyKey,
        driveIds: new Set(),
        offerCount: 0,
        studentCount: 0,
        packageSum: 0,
        packageCount: 0,
      });
    }
    const row = companyStats.get(companyKey);
    row.driveIds.add(idKey(offer.driveId));
    row.offerCount += 1;
  }

  // D238: students and averageLpa of a company come from the students' FINAL offers only.
  for (const profile of profiles) {
    const finalOffer = finalByStudent.get(idKey(profile.userId));
    if (!finalOffer) continue;
    const companyKey = driveCompanyById.get(idKey(finalOffer.driveId));
    if (!companyKey || !companyStats.has(companyKey)) continue;
    const row = companyStats.get(companyKey);
    row.studentCount += 1;
    const value = packageOf(finalOffer);
    if (value !== null) {
      row.packageSum += value;
      row.packageCount += 1;
    }
  }

  const companyIds = [...companyStats.keys()];
  const companies =
    companyIds.length > 0
      ? await Company.find({ _id: { $in: companyIds } }).select('name').lean()
      : [];
  const companyNameById = new Map(companies.map((company) => [idKey(company._id), company.name]));

  const byCompany = [...companyStats.values()]
    .map((row) => ({
      companyId: String(row.companyId),
      companyName: companyNameById.get(row.companyId) || null,
      drives: row.driveIds.size,
      offers: row.offerCount,
      students: row.studentCount,
      averageLpa: row.packageCount > 0 ? round2(row.packageSum / row.packageCount) : null,
    }))
    .sort((a, b) => b.offers - a.offers || String(a.companyName || '').localeCompare(String(b.companyName || '')));

  const appScope = applicationScopeFor(user);
  let funnelApps = [];
  if (sessionDriveIds.length > 0 && appScope) {
    const appFilter = { driveId: { $in: sessionDriveIds } };
    if (batch != null) appFilter['profileSnapshot.batch'] = batch;
    if (departmentId != null) appFilter['profileSnapshot.departmentId'] = toObjectId(departmentId);
    const loaded = await Application.find(appFilter)
      .select(
        'status statusHistory.status rounds.attendance profileSnapshot.departmentId profileSnapshot.categoryId profileSnapshot.programmeId profileSnapshot.batch'
      )
      .lean();
    funnelApps = loaded.filter((application) => appScope.covers(application.profileSnapshot || {}) === true);
  }

  return {
    session: { id: String(session._id), name: session.name },
    filters: {
      batch: batch ?? null,
      departmentId: departmentId != null ? String(departmentId) : null,
    },
    totals: {
      agreed,
      placed,
      placementPercent: percent(placed, agreed),
      ...packageStats,
    },
    byDepartment,
    byBatch,
    byCompany,
    funnel: countFunnel(funnelApps),
  };
}

async function coordinatorDriveIds(userId) {
  const assignments = await CoordinatorAssignment.find({ userId, active: true }).select('driveId scope').lean();
  return {
    driveIds: assignments.map((assignment) => assignment.driveId),
    assignmentsByDriveId: new Map(assignments.map((assignment) => [idKey(assignment.driveId), assignment])),
  };
}

async function driveList({ user, query, now = new Date() }) {
  assertDriveAnalyticsRole(user);
  void now;

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const emptyPage = { items: [], meta: { page, limit, total: 0 } };

  let scopeFilter;
  let assignmentsByDriveId = new Map();

  if (user.role === 'admin') {
    scopeFilter = {};
  } else if (user.role === 'po') {
    const viewer = await loadDriveViewer(user);
    scopeFilter = driveFilterFor(viewer);
    if (!scopeFilter) return emptyPage;
  } else {
    const { driveIds, assignmentsByDriveId: map } = await coordinatorDriveIds(user.id);
    assignmentsByDriveId = map;
    if (driveIds.length === 0) return emptyPage;
    scopeFilter = { _id: { $in: driveIds } };
  }

  const conditions = [scopeFilter, { status: { $ne: 'Draft' } }];
  if (query.status) conditions.push({ status: query.status });
  if (query.sessionId) conditions.push({ sessionId: toObjectId(query.sessionId) });
  const filter = { $and: conditions };

  const [drives, total] = await Promise.all([
    Drive.find(filter)
      .sort({ 'dates.registrationClosesAt': -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Drive.countDocuments(filter),
  ]);

  const [countsByDrive, companiesById] = await Promise.all([
    computeDriveCounts({ user, drives, assignmentsByDriveId }),
    companiesByIdFor(drives),
  ]);

  const items = drives.map((drive) =>
    toDriveListItem(
      drive,
      companiesById.get(idKey(drive.companyId)),
      countsByDrive.get(idKey(drive._id))
    )
  );

  return { items, meta: { page, limit, total } };
}

async function driveDetail({ user, driveId, now = new Date() }) {
  assertDriveAnalyticsRole(user);

  const deny = () => {
    if (user.role === 'admin') throw notFound('Drive not found');
    if (user.role === 'coordinator') throw forbidden('You are not assigned to this drive');
    throw forbidden('This drive is outside your scope');
  };

  if (!isIdValue(driveId)) deny();

  const drive = await Drive.findById(driveId).lean();
  if (!drive) deny();

  let assignment = null;
  if (user.role === 'admin') {
    // admin may see every drive, including Draft
  } else if (user.role === 'po') {
    const viewer = await loadDriveViewer(user);
    if (canViewDrive(viewer, drive) !== true) deny();
  } else {
    assignment = await findActiveAssignment(user.id, drive._id);
    if (!assignment) deny();
    if (drive.status === 'Draft') deny();
  }

  const companiesById = await companiesByIdFor([drive]);
  const company = companiesById.get(idKey(drive.companyId));

  if (drive.status === 'Draft') {
    return {
      ...toDriveListItem(drive, company, emptyDriveCounts()),
      eligible: null,
      truncated: false,
    };
  }

  const assignmentsByDriveId =
    user.role === 'coordinator' ? new Map([[idKey(drive._id), assignment]]) : new Map();
  const countsByDrive = await computeDriveCounts({ user, drives: [drive], assignmentsByDriveId });
  const item = toDriveListItem(drive, company, countsByDrive.get(idKey(drive._id)));

  const targetClauses = (drive.targets || []).map((target) => ({
    programmeId: target.programmeId,
    batch: target.yearOfPassing,
  }));
  if (targetClauses.length === 0) {
    return { ...item, eligible: 0, truncated: false };
  }

  let profileQuery = { $or: targetClauses };
  let covers = () => true;

  if (user.role === 'po') {
    // D236: the scope filter and the target match are combined with $and, never spread next to $or,
    // and every loaded profile is checked again in memory.
    const scopeFilter = await studentFilterFor(user);
    const poScope = applicationScopeFor(user);
    if (scopeFilter === null || !poScope) return { ...item, eligible: 0, truncated: false };
    profileQuery = { $and: [scopeFilter, { $or: targetClauses }] };
    covers = (profile) => poScope.covers(profile) === true;
  } else if (user.role === 'coordinator') {
    const scope = applicationScopeFor(user, assignment);
    if (!scope) return { ...item, eligible: 0, truncated: false };
    covers = (profile) => scope.covers(profile) === true;
  }

  const profiles = await StudentProfile.find(profileQuery)
    .select('userId departmentId programmeId categoryId batch')
    .lean();

  const scopedProfiles = profiles.filter(covers);

  if (scopedProfiles.length > ELIGIBLE_CAP) {
    return { ...item, eligible: null, truncated: true };
  }

  const results = await evaluateForStudents(
    drive,
    scopedProfiles.map((profile) => profile.userId),
    now
  );
  let eligible = 0;
  for (const entry of results.values()) {
    if (entry.result && entry.result.status !== 'NotEligible') eligible += 1;
  }

  return { ...item, eligible, truncated: false };
}

async function workload({ user, now = new Date() }) {
  assertWorkloadRole(user);

  const filter = { role: 'coordinator', active: true };
  if (user.role === 'po') {
    if (isEmptyId(user.departmentId)) return [];
    filter.departmentId = toObjectId(user.departmentId);
    if (!isEmptyId(user.categoryId)) filter.categoryId = toObjectId(user.categoryId);
  }

  const coordinators = await User.find(filter).select('name').sort({ name: 1 }).limit(WORKLOAD_CAP).lean();
  if (coordinators.length === 0) return [];

  const coordinatorIds = coordinators.map((coordinator) => coordinator._id);
  const since = new Date(now.getTime() - 30 * DAY_MS);

  const [assignmentGroups, auditGroups] = await Promise.all([
    CoordinatorAssignment.aggregate([
      { $match: { userId: { $in: coordinatorIds }, active: true } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]),
    AuditLog.aggregate([
      { $match: { actorId: { $in: coordinatorIds }, at: { $gte: since } } },
      { $group: { _id: '$actorId', count: { $sum: 1 } } },
    ]),
  ]);

  const assignmentsByUser = new Map(assignmentGroups.map((row) => [idKey(row._id), row.count]));
  const auditsByUser = new Map(auditGroups.map((row) => [idKey(row._id), row.count]));

  return coordinators.map((coordinator) => ({
    userId: String(coordinator._id),
    name: coordinator.name,
    activeAssignments: assignmentsByUser.get(idKey(coordinator._id)) || 0,
    actionsLast30Days: auditsByUser.get(idKey(coordinator._id)) || 0,
  }));
}

module.exports = { overview, driveList, driveDetail, workload };
