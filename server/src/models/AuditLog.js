const mongoose = require('mongoose');

const { ObjectId, Mixed } = mongoose.Schema.Types;

const auditLogSchema = new mongoose.Schema({
  actorId: { type: ObjectId, ref: 'User', required: true },
  action: { type: String, required: true, trim: true },
  entityType: { type: String, required: true, trim: true },
  entityId: { type: ObjectId, required: true },
  driveId: { type: ObjectId, ref: 'Drive' },
  before: { type: Mixed },
  after: { type: Mixed },
  reason: { type: String, trim: true },
  at: { type: Date, required: true, default: Date.now },
});

auditLogSchema.index({ entityType: 1, entityId: 1, at: -1 });
auditLogSchema.index({ driveId: 1, at: -1 });
auditLogSchema.index({ at: -1 });
auditLogSchema.index({ actorId: 1, at: -1 });

const appendOnlyError = (operation) =>
  new Error(`AuditLog is append-only: ${operation} is not allowed`);

const BLOCKED_QUERY_OPS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'findOneAndDelete',
  'deleteOne',
  'deleteMany',
];

BLOCKED_QUERY_OPS.forEach((operation) => {
  auditLogSchema.pre(operation, { document: false, query: true }, function blockQuery() {
    throw appendOnlyError(operation);
  });
});

auditLogSchema.pre('deleteOne', { document: true, query: false }, function blockDocDelete() {
  throw appendOnlyError('document deleteOne');
});

auditLogSchema.pre('save', function blockResave() {
  if (!this.isNew) throw appendOnlyError('save on an existing entry');
});

module.exports = mongoose.model('AuditLog', auditLogSchema);
