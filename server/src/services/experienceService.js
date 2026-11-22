// Interview experiences (EXP-1 to EXP-4, D250, D251). Never cached (AGENTS rule 16).
const mongoose = require('mongoose');
const InterviewExperience = require('../models/InterviewExperience');
const StudentProfile = require('../models/StudentProfile');
const User = require('../models/User');
const { audit } = require('./auditService');
const { canViewStudent, studentFilterFor } = require('./studentScopeService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { escapeRegex } = require('../utils/escapeRegex');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');

const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const RELOAD_MESSAGE = 'The experience changed in the meantime. Reload it and try again.';
const ALREADY_ANONYMOUS = 'Already anonymous';
const PENDING_LIMIT = 'You already have 5 entries waiting for review';
const OUTSIDE_SCOPE = 'This experience is outside your scope';
const MODERATOR_ROLES = new Set(['admin', 'po', 'training']);
const APPROVE_FROM = new Set(['Pending', 'Rejected']);
const REJECT_FROM = new Set(['Pending', 'Approved']);

const idKey = (id) => String(id).toLowerCase();

function assertStudent(user) {
  if (!user || user.role !== 'student') {
    throw forbidden('You do not have permission to do this');
  }
}

function assertModerator(user) {
  if (!user || !MODERATOR_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

function denyMissing(user) {
  if (user.role === 'po') throw forbidden(OUTSIDE_SCOPE);
  throw notFound('Experience not found');
}

function toStudentItem(doc) {
  return {
    id: String(doc._id),
    company: doc.company,
    role: doc.role,
    year: doc.year,
    rounds: doc.rounds || [],
    topics: doc.topics || [],
    tips: doc.tips == null || doc.tips === '' ? null : doc.tips,
    anonymous: doc.anonymous,
    moderationStatus: doc.moderationStatus,
    createdAt: doc.createdAt,
  };
}

function toBrowseItem(doc, authorName) {
  return {
    id: String(doc._id),
    company: doc.company,
    role: doc.role,
    year: doc.year,
    rounds: doc.rounds || [],
    topics: doc.topics || [],
    tips: doc.tips == null || doc.tips === '' ? null : doc.tips,
    authorName,
    createdAt: doc.createdAt,
  };
}

function toModeratorItem(doc, authorName, moderatedByName) {
  return {
    id: String(doc._id),
    company: doc.company,
    role: doc.role,
    year: doc.year,
    rounds: doc.rounds || [],
    topics: doc.topics || [],
    tips: doc.tips == null || doc.tips === '' ? null : doc.tips,
    anonymous: doc.anonymous,
    moderationStatus: doc.moderationStatus,
    createdAt: doc.createdAt,
    authorName,
    moderatedByName,
  };
}

async function loadNameMap(ids) {
  const unique = [...new Set(ids.filter((id) => id != null && id !== '').map(String))];
  if (unique.length === 0) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('_id name').lean();
  return new Map(users.map((user) => [idKey(user._id), user.name]));
}

async function submitExperience({ user, body, now = new Date() }) {
  assertStudent(user);

  const maxYear = now.getFullYear() + 1;
  if (body.year < 2000 || body.year > maxYear) {
    throw badRequest('Validation failed', [
      { path: 'body.year', message: `year must be between 2000 and ${maxYear}` },
    ]);
  }

  const pendingCount = await InterviewExperience.countDocuments({
    authorId: user.id,
    moderationStatus: 'Pending',
  });
  if (pendingCount >= 5) throw conflict(PENDING_LIMIT);

  const created = await InterviewExperience.create({
    authorId: user.id,
    company: body.company,
    role: body.role,
    year: body.year,
    rounds: body.rounds ?? [],
    topics: body.topics ?? [],
    tips: body.tips,
    anonymous: body.anonymous !== undefined ? body.anonymous : true,
    moderationStatus: 'Pending',
  });

  return toStudentItem(created.toObject ? created.toObject() : created);
}

async function listApproved({ user, query }) {
  assertStudent(user);

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const filter = { moderationStatus: 'Approved' };
  if (query.company != null && query.company !== '') {
    filter.company = { $regex: `^${escapeRegex(query.company)}`, $options: 'i' };
  }
  if (query.year != null) filter.year = query.year;

  const [rows, total] = await Promise.all([
    InterviewExperience.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InterviewExperience.countDocuments(filter),
  ]);

  const namedAuthorIds = rows.filter((row) => row.anonymous === false).map((row) => row.authorId);
  const names = await loadNameMap(namedAuthorIds);

  const items = rows.map((row) =>
    toBrowseItem(row, row.anonymous === false ? names.get(idKey(row.authorId)) || null : null)
  );

  return { items, meta: { page, limit, total } };
}

async function listMine({ user }) {
  assertStudent(user);

  const rows = await InterviewExperience.find({ authorId: user.id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();

  return { items: rows.map(toStudentItem) };
}

async function listModeration({ user, query }) {
  assertModerator(user);

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const status = query.status ?? 'Pending';
  const filter = { moderationStatus: status };

  if (user.role === 'po') {
    const scopeFilter = await studentFilterFor(user);
    if (scopeFilter == null) {
      return { items: [], meta: { page, limit, total: 0 } };
    }
    const authorIds = await StudentProfile.find(scopeFilter).distinct('userId');
    if (authorIds.length === 0) {
      return { items: [], meta: { page, limit, total: 0 } };
    }
    filter.authorId = { $in: authorIds };
  }

  const sort = status === 'Pending' ? { createdAt: 1, _id: 1 } : { createdAt: -1, _id: -1 };

  const [rows, total] = await Promise.all([
    InterviewExperience.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InterviewExperience.countDocuments(filter),
  ]);

  const nameIds = rows.flatMap((row) =>
    [row.authorId, row.moderatedBy].filter((id) => id != null && id !== '')
  );
  // One User.find for the page; count does not grow with page size.
  const names = await loadNameMap(nameIds);

  const items = rows.map((row) =>
    toModeratorItem(
      row,
      names.get(idKey(row.authorId)) || null,
      row.moderatedBy ? names.get(idKey(row.moderatedBy)) || null : null
    )
  );

  return { items, meta: { page, limit, total } };
}

async function loadExperienceForModeration(user, id) {
  if (!mongoose.isObjectIdOrHexString(id)) denyMissing(user);
  const entry = await InterviewExperience.findById(id).lean();
  if (!entry) denyMissing(user);

  if (user.role === 'po') {
    const profile = await StudentProfile.findOne({ userId: entry.authorId }).lean();
    if (!profile || !(await canViewStudent(user, profile))) {
      throw forbidden(OUTSIDE_SCOPE);
    }
  }

  return entry;
}

async function moderate({ user, id, body, now = new Date() }) {
  assertModerator(user);
  void now;

  const entry = await loadExperienceForModeration(user, id);
  const { action, reason } = body;

  const before = { moderationStatus: entry.moderationStatus, anonymous: entry.anonymous };
  let filter;
  let update;

  if (action === 'approve') {
    if (!APPROVE_FROM.has(entry.moderationStatus)) {
      throw conflict(RELOAD_MESSAGE);
    }
    filter = { _id: entry._id, moderationStatus: entry.moderationStatus };
    update = { $set: { moderationStatus: 'Approved', moderatedBy: user.id } };
  } else if (action === 'reject') {
    if (!REJECT_FROM.has(entry.moderationStatus)) {
      throw conflict(RELOAD_MESSAGE);
    }
    filter = { _id: entry._id, moderationStatus: entry.moderationStatus };
    update = { $set: { moderationStatus: 'Rejected', moderatedBy: user.id } };
  } else if (action === 'anonymize') {
    if (entry.anonymous === true) throw conflict(ALREADY_ANONYMOUS);
    filter = { _id: entry._id, anonymous: false };
    update = { $set: { anonymous: true, moderatedBy: user.id } };
  } else {
    throw badRequest('Validation failed', [{ path: 'body.action', message: 'Invalid action' }]);
  }

  const updated = await InterviewExperience.findOneAndUpdate(filter, update, UPDATE_OPTIONS).lean();
  if (!updated) throw conflict(RELOAD_MESSAGE);

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.EXPERIENCE_MODERATED,
    entityType: 'InterviewExperience',
    entityId: updated._id,
    before,
    after: { moderationStatus: updated.moderationStatus, anonymous: updated.anonymous },
    reason: reason || undefined,
  });

  const [authorNames, moderatorNames] = await Promise.all([
    loadNameMap([updated.authorId]),
    loadNameMap([updated.moderatedBy]),
  ]);

  return toModeratorItem(
    updated,
    authorNames.get(idKey(updated.authorId)) || null,
    updated.moderatedBy ? moderatorNames.get(idKey(updated.moderatedBy)) || null : null
  );
}

module.exports = {
  submitExperience,
  listApproved,
  listMine,
  listModeration,
  moderate,
};
