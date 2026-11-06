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

module.exports = mongoose.model('AuditLog', auditLogSchema);
