// Audit viewer (AUD-3, D235). Read only: there is no function here that writes an audit entry.
// The scope condition is always the first part of the $and, so a filter can only narrow it.
const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const { parseRangeBoundaryToUtc } = require('../utils/dates');
const { scrubAudit } = require('../utils/scrubAudit');
const { badRequest, forbidden } = require('../utils/AppError');

const ACTOR_ID_CAP = 20000;

const isEmptyId = (id) => id == null || id === '';
const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));
const idKey = (id) => String(id).toLowerCase();

function assertAuditRole(user) {
  if (!user || (user.role !== 'admin' && user.role !== 'po' && user.role !== 'coordinator')) {
    throw forbidden('You do not have permission to do this');
  }
}

// Returns the scope condition, or null when the user sees every entry (admin).
async function scopeConditionFor(user) {
  if (user.role === 'admin') return null;
  if (user.role === 'coordinator') return { actorId: toObjectId(user.id) };

  if (isEmptyId(user.departmentId)) return { actorId: toObjectId(user.id) };

  const departmentId = toObjectId(user.departmentId);
  const userFilter = { departmentId };
  if (!isEmptyId(user.categoryId)) userFilter.categoryId = toObjectId(user.categoryId);

  const [drives, users] = await Promise.all([
    Drive.find({ level: 'department', ownerDepartmentId: departmentId }).select('_id').lean(),
    User.find(userFilter).select('_id').limit(ACTOR_ID_CAP).lean(),
  ]);

  const actorIds = users.map((entry) => entry._id);
  actorIds.push(toObjectId(user.id));
  return {
    $or: [{ driveId: { $in: drives.map((drive) => drive._id) } }, { actorId: { $in: actorIds } }],
  };
}

function parseRange(query) {
  const parse = (value, edge, name) => {
    try {
      return parseRangeBoundaryToUtc(value, edge);
    } catch {
      throw badRequest(`${name} must be a date such as 2026-11-20 or 2026-11-20T17:00:00+05:30`);
    }
  };
  const from = query.from != null ? parse(query.from, 'start', 'from') : null;
  const to = query.to != null ? parse(query.to, 'end', 'to') : null;
  if (from && to && from.getTime() > to.getTime()) {
    throw badRequest('from must not be after to');
  }
  return { from, to };
}

function filterConditions(query, { from, to }) {
  const conditions = [];
  if (query.action != null) conditions.push({ action: String(query.action).toUpperCase() });
  if (query.entityType != null) conditions.push({ entityType: query.entityType });
  if (query.entityId != null) conditions.push({ entityId: toObjectId(query.entityId) });
  if (query.driveId != null) conditions.push({ driveId: toObjectId(query.driveId) });
  if (query.actorId != null) conditions.push({ actorId: toObjectId(query.actorId) });
  if (from) conditions.push({ at: { $gte: from } });
  if (to) conditions.push({ at: { $lte: to } });
  return conditions;
}

async function loadActors(entries) {
  const ids = [...new Set(entries.map((entry) => String(entry.actorId)))];
  if (ids.length === 0) return new Map();
  const users = await User.find({ _id: { $in: ids } }).select('name role').lean();
  return new Map(users.map((entry) => [idKey(entry._id), entry]));
}

async function loadDrives(entries) {
  const ids = [...new Set(entries.filter((entry) => entry.driveId).map((entry) => String(entry.driveId)))];
  if (ids.length === 0) return { drives: new Map(), companies: new Map() };
  const drives = await Drive.find({ _id: { $in: ids } }).select('companyId roleTitle').lean();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies =
    companyIds.length > 0 ? await Company.find({ _id: { $in: companyIds } }).select('name').lean() : [];
  return {
    drives: new Map(drives.map((drive) => [idKey(drive._id), drive])),
    companies: new Map(companies.map((company) => [idKey(company._id), company])),
  };
}

function toItem(entry, actors, { drives, companies }) {
  const actor = actors.get(idKey(entry.actorId));
  const drive = entry.driveId ? drives.get(idKey(entry.driveId)) : null;
  const company = drive ? companies.get(idKey(drive.companyId)) : null;
  return {
    id: String(entry._id),
    at: entry.at,
    action: entry.action,
    entityType: entry.entityType,
    entityId: String(entry.entityId),
    drive: drive
      ? {
          id: String(drive._id),
          companyName: company ? company.name : null,
          roleTitle: drive.roleTitle ?? null,
        }
      : null,
    actor: actor ? { id: String(actor._id), name: actor.name, role: actor.role } : null,
    before: scrubAudit(entry.before) ?? null,
    after: scrubAudit(entry.after) ?? null,
    reason: entry.reason ?? null,
  };
}

async function listAudit({ user, query = {}, now = new Date() }) {
  assertAuditRole(user);
  void now;

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const range = parseRange(query);

  const conditions = [];
  const scope = await scopeConditionFor(user);
  if (scope) conditions.push(scope);
  conditions.push(...filterConditions(query, range));
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const [entries, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ at: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  const [actors, driveLookup] = await Promise.all([loadActors(entries), loadDrives(entries)]);
  const items = entries.map((entry) => toItem(entry, actors, driveLookup));

  return { items, meta: { page, limit, total } };
}

module.exports = { listAudit };
