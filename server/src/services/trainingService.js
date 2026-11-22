// Training sessions (TRN-1 to TRN-3; D258, D259, D260). Never audited; never cached (AGENTS rule 16).
const mongoose = require('mongoose');
const TrainingSession = require('../models/TrainingSession');
const StudentProfile = require('../models/StudentProfile');
const User = require('../models/User');
const { studentFilterFor } = require('./studentScopeService');
const { toStudentItem, toStaffItem, idKey } = require('./trainingDto');
const { validateVenue } = require('../utils/venue');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');

const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const RELOAD_MESSAGE = 'The session changed while you were editing it. Reload it and try again.';
const ENDED_MESSAGE = 'This session has already ended';
const ALREADY_REGISTERED = 'You are already registered';
const REGISTRATION_CLOSED = 'Registration is closed because the session has started';
const SESSION_FULL = 'This session is full';
const ATTENDANCE_TOO_EARLY = 'Attendance can be marked once the session has started';
const NOT_REGISTERED = 'You are not registered for this session';
const CANCEL_STARTED = 'Registration is closed because the session has started';
const ALREADY_ATTENDED = 'Attendance is already marked, so registration cannot be cancelled';
const CAPACITY_TOO_LOW = 'Capacity cannot be below the number of registered attendees';
const STAFF_ROLES = new Set(['admin', 'training']);
const LIST_ROLES = new Set(['student', 'admin', 'training', 'po']);

function assertStaff(user) {
  if (!user || !STAFF_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

function assertStudent(user) {
  if (!user || user.role !== 'student') {
    throw forbidden('You do not have permission to do this');
  }
}

function assertListRole(user) {
  if (!user || !LIST_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

function assertEndAfterStart(schedule) {
  if (!(schedule.end.getTime() > schedule.start.getTime())) {
    throw badRequest('schedule.end must be after schedule.start', [
      { path: 'body.schedule.end', message: 'schedule.end must be after schedule.start' },
    ]);
  }
}

function fullCounts(session) {
  const attendees = session.attendees || [];
  return {
    registeredCount: attendees.length,
    attendedCount: attendees.filter((row) => row.attended === true).length,
  };
}

function scopedCounts(session, allowedIds) {
  if (!allowedIds) {
    return { registeredCount: 0, attendedCount: 0 };
  }
  const attendees = (session.attendees || []).filter((row) => allowedIds.has(idKey(row.userId)));
  return {
    registeredCount: attendees.length,
    attendedCount: attendees.filter((row) => row.attended === true).length,
  };
}

async function loadSessionOr404(id) {
  if (!mongoose.isObjectIdOrHexString(id)) throw notFound('Session not found');
  const session = await TrainingSession.findById(id).lean();
  if (!session) throw notFound('Session not found');
  return session;
}

async function createSession({ user, body, now = new Date() }) {
  assertStaff(user);
  void now;

  const schedule = { start: body.schedule.start, end: body.schedule.end };
  assertEndAfterStart(schedule);
  const venue = validateVenue(body.venue);

  const saved = await TrainingSession.create({
    title: body.title.trim(),
    schedule,
    venue,
    capacity: body.capacity,
    attendees: [],
    createdBy: user.id,
  });

  return toStaffItem(saved.toObject(), fullCounts(saved));
}

async function updateSession({ user, id, body, now = new Date() }) {
  assertStaff(user);

  const session = await loadSessionOr404(id);
  if (session.schedule.end.getTime() < now.getTime()) {
    throw conflict(ENDED_MESSAGE);
  }

  const $set = {};
  if (body.title !== undefined) $set.title = body.title.trim();
  if (body.venue !== undefined) $set.venue = validateVenue(body.venue);
  if (body.capacity !== undefined) {
    if (body.capacity < (session.attendees || []).length) {
      throw conflict(CAPACITY_TOO_LOW);
    }
    $set.capacity = body.capacity;
  }
  if (body.schedule !== undefined) {
    const schedule = { start: body.schedule.start, end: body.schedule.end };
    assertEndAfterStart(schedule);
    $set.schedule = schedule;
  }

  const filter = { _id: session._id, updatedAt: session.updatedAt };
  if (body.capacity !== undefined) {
    filter.$expr = { $lte: [{ $size: { $ifNull: ['$attendees', []] } }, body.capacity] };
  }

  const updated = await TrainingSession.findOneAndUpdate(filter, { $set }, UPDATE_OPTIONS).lean();
  if (!updated) throw conflict(RELOAD_MESSAGE);

  return toStaffItem(updated, fullCounts(updated));
}

async function scopeAllowedIdsForPage(user, sessions) {
  if (user.role !== 'po') return null;

  const scopeFilter = await studentFilterFor(user);
  if (scopeFilter == null) return new Set();

  const pageIds = [
    ...new Set(
      sessions.flatMap((session) => (session.attendees || []).map((row) => String(row.userId)))
    ),
  ];
  if (pageIds.length === 0) return new Set();

  const profiles = await StudentProfile.find({
    ...scopeFilter,
    userId: { $in: pageIds },
  })
    .select('userId')
    .lean();

  return new Set(profiles.map((row) => idKey(row.userId)));
}

async function listSessions({ user, query, now = new Date() }) {
  assertListRole(user);

  const when = query.when ?? 'upcoming';
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;

  const filter = {};
  if (when === 'upcoming') filter['schedule.end'] = { $gte: now };
  else if (when === 'past') filter['schedule.end'] = { $lt: now };

  const sort =
    when === 'upcoming' ? { 'schedule.start': 1, _id: 1 } : { 'schedule.start': -1, _id: -1 };

  const [rows, total] = await Promise.all([
    TrainingSession.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TrainingSession.countDocuments(filter),
  ]);

  if (user.role === 'student') {
    return {
      items: rows.map((row) => toStudentItem(row, user.id)),
      meta: { page, limit, total },
    };
  }

  const allowedIds = await scopeAllowedIdsForPage(user, rows);
  const items = rows.map((row) => {
    const counts =
      user.role === 'po' ? scopedCounts(row, allowedIds) : fullCounts(row);
    return toStaffItem(row, counts);
  });

  return { items, meta: { page, limit, total } };
}

async function getSession({ user, id }) {
  assertStaff(user);

  const session = await loadSessionOr404(id);
  const attendees = session.attendees || [];
  const userIds = attendees.map((row) => row.userId);

  const [users, profiles] = await Promise.all([
    userIds.length === 0
      ? Promise.resolve([])
      : User.find({ _id: { $in: userIds } })
          .select('_id name')
          .lean(),
    userIds.length === 0
      ? Promise.resolve([])
      : StudentProfile.find({ userId: { $in: userIds } })
          .select('userId enrollmentNo')
          .lean(),
  ]);

  const nameById = new Map(users.map((row) => [idKey(row._id), row.name]));
  const enrollmentById = new Map(profiles.map((row) => [idKey(row.userId), row.enrollmentNo]));

  return {
    ...toStaffItem(session, fullCounts(session)),
    attendees: attendees.map((row) => ({
      userId: String(row.userId),
      name: nameById.get(idKey(row.userId)) || null,
      enrollmentNo: enrollmentById.get(idKey(row.userId)) || null,
      registeredAt: row.registeredAt,
      attended: Boolean(row.attended),
    })),
  };
}

async function registerForSession({ user, id, now = new Date() }) {
  assertStudent(user);

  if (!mongoose.isObjectIdOrHexString(id)) throw notFound('Session not found');

  const callerId = new mongoose.Types.ObjectId(user.id);
  const updated = await TrainingSession.findOneAndUpdate(
    {
      _id: id,
      'schedule.start': { $gt: now },
      'attendees.userId': { $ne: callerId },
      $expr: { $lt: [{ $size: { $ifNull: ['$attendees', []] } }, '$capacity'] },
    },
    {
      $push: {
        attendees: { userId: callerId, registeredAt: now, attended: false },
      },
    },
    UPDATE_OPTIONS
  ).lean();

  if (updated) return toStudentItem(updated, user.id);

  const session = await TrainingSession.findById(id).lean();
  if (!session) throw notFound('Session not found');
  if ((session.attendees || []).some((row) => idKey(row.userId) === idKey(user.id))) {
    throw conflict(ALREADY_REGISTERED);
  }
  if (!(session.schedule.start.getTime() > now.getTime())) {
    throw conflict(REGISTRATION_CLOSED);
  }
  throw conflict(SESSION_FULL);
}

async function cancelRegistration({ user, id, now = new Date() }) {
  assertStudent(user);

  if (!mongoose.isObjectIdOrHexString(id)) throw notFound('Session not found');

  const callerId = new mongoose.Types.ObjectId(user.id);
  const updated = await TrainingSession.findOneAndUpdate(
    {
      _id: id,
      'schedule.start': { $gt: now },
      attendees: { $elemMatch: { userId: callerId, attended: false } },
    },
    { $pull: { attendees: { userId: callerId, attended: false } } },
    UPDATE_OPTIONS
  ).lean();

  if (updated) return toStudentItem(updated, user.id);

  const session = await TrainingSession.findById(id).lean();
  if (!session) throw notFound('Session not found');

  const mine = (session.attendees || []).find((row) => idKey(row.userId) === idKey(user.id));
  if (!mine) throw conflict(NOT_REGISTERED);
  if (!(session.schedule.start.getTime() > now.getTime())) {
    throw conflict(CANCEL_STARTED);
  }
  if (mine.attended === true) throw conflict(ALREADY_ATTENDED);
  throw conflict(NOT_REGISTERED);
}

async function markAttendance({ user, id, body, now = new Date() }) {
  assertStaff(user);

  const session = await loadSessionOr404(id);
  if (now.getTime() < session.schedule.start.getTime()) {
    throw conflict(ATTENDANCE_TOO_EARLY);
  }

  const requested = body.userIds.map(String);
  const registeredSet = new Set((session.attendees || []).map((row) => idKey(row.userId)));
  const registeredIds = requested.filter((uid) => registeredSet.has(idKey(uid)));
  const notRegistered = requested.filter((uid) => !registeredSet.has(idKey(uid)));

  if (registeredIds.length > 0) {
    await TrainingSession.updateOne(
      { _id: session._id },
      { $set: { 'attendees.$[a].attended': body.attended } },
      { arrayFilters: [{ 'a.userId': { $in: registeredIds } }], runValidators: true }
    );
  }

  return { updated: registeredIds.length, notRegistered };
}

module.exports = {
  createSession,
  updateSession,
  listSessions,
  getSession,
  registerForSession,
  cancelRegistration,
  markAttendance,
};
