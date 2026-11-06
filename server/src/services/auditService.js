const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');

const REQUIRED_FIELDS = ['actorId', 'action', 'entityType', 'entityId'];
const ACTION_FORMAT = /^[A-Z]+(?:_[A-Z]+)*$/;
const SENSITIVE_KEYS = new Set(['passwordHash', 'resetTokenHash', 'resetTokenExpires', 'token']);

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// ObjectIds, Dates and other class instances are kept as they are; only plain objects
// and arrays are walked, so the stored snapshot keeps its BSON types.
const stripSensitive = (value) => {
  if (value instanceof mongoose.Document) return stripSensitive(value.toObject());
  if (Array.isArray(value)) return value.map(stripSensitive);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SENSITIVE_KEYS.has(key))
      .map(([key, nested]) => [key, stripSensitive(nested)])
  );
};

const audit = async ({ actorId, action, entityType, entityId, driveId, before, after, reason } = {}) => {
  const provided = { actorId, action, entityType, entityId };
  const missing = REQUIRED_FIELDS.filter((field) => provided[field] == null || provided[field] === '');
  if (missing.length > 0) {
    throw new Error(`audit(): missing required field(s): ${missing.join(', ')}`);
  }
  if (typeof action !== 'string' || !ACTION_FORMAT.test(action)) {
    throw new Error(`audit(): action must be UPPERCASE_WITH_UNDERSCORES, got "${action}"`);
  }

  return AuditLog.create({
    actorId,
    action,
    entityType,
    entityId,
    driveId,
    before: stripSensitive(before),
    after: stripSensitive(after),
    reason,
  });
};

module.exports = { audit };
