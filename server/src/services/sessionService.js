const Session = require('../models/Session');
const { audit } = require('./auditService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, notFound } = require('../utils/AppError');

const SESSION_FIELDS = ['name', 'eligibleBatches', 'startDate', 'endDate', 'guidelinesVersion', 'active'];

const sameValue = (a, b) => {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => v === b[i]);
  return a === b;
};

const pickChanges = (doc, input) =>
  Object.fromEntries(
    SESSION_FIELDS.filter((field) => input[field] !== undefined && !sameValue(input[field], doc[field])).map(
      (field) => [field, input[field]]
    )
  );

const recordChange = (actor, doc, before) =>
  audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.STRUCTURE_CHANGED,
    entityType: 'Session',
    entityId: doc._id,
    before,
    after: doc.toObject(),
  });

const duplicateName = () =>
  conflict('A session with this name already exists', [{ path: 'name', message: 'Already exists' }]);

function listSessions() {
  return Session.find().sort({ startDate: -1 }).lean();
}

async function createSession(input, actor) {
  const { name, eligibleBatches, startDate, endDate, guidelinesVersion } = input;
  if (await Session.exists({ name })) throw duplicateName();

  const doc = new Session({ name, eligibleBatches, startDate, endDate, guidelinesVersion });
  await doc.save();
  await recordChange(actor, doc, null);
  return doc.toObject();
}

async function updateSession(id, input, actor) {
  const doc = await Session.findById(id);
  if (!doc) throw notFound('Session not found');

  const changes = pickChanges(doc, input);
  if (Object.keys(changes).length === 0) return doc.toObject();

  const startDate = changes.startDate ?? doc.startDate;
  const endDate = changes.endDate ?? doc.endDate;
  if (endDate.getTime() <= startDate.getTime()) {
    throw badRequest('endDate must be after startDate', [
      { path: changes.endDate ? 'body.endDate' : 'body.startDate', message: 'endDate must be after startDate' },
    ]);
  }

  if (changes.name !== undefined && (await Session.exists({ name: changes.name, _id: { $ne: doc._id } }))) {
    throw duplicateName();
  }

  const before = doc.toObject();
  doc.set(changes);
  await doc.save();
  await recordChange(actor, doc, before);
  return doc.toObject();
}

// D53: the active session with the latest start date whose eligibleBatches includes the batch.
function getActiveSessionForBatch(batch) {
  return Session.findOne({ active: true, eligibleBatches: batch }).sort({ startDate: -1, _id: -1 }).lean();
}

// Same ordering as drive creation's default session (latest active start date).
function getActiveSession() {
  return Session.findOne({ active: true }).sort({ startDate: -1, _id: -1 }).lean();
}

module.exports = { listSessions, createSession, updateSession, getActiveSessionForBatch, getActiveSession };
