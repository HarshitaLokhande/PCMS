const mongoose = require('mongoose');
const { DEBARMENT_STATUSES, DEBARMENT_REASONS } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const debarmentSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    driveId: { type: ObjectId, ref: 'Drive' },
    reason: { type: String, required: true, enum: DEBARMENT_REASONS },
    status: { type: String, required: true, enum: DEBARMENT_STATUSES, default: 'Proposed' },
    // No default and not required: set from the debarDrivesDefault policy setting on confirmation.
    drivesRemaining: { type: Number, min: 0 },
    countedDriveIds: [{ type: ObjectId, ref: 'Drive' }],
    proposedAt: { type: Date, required: true, default: Date.now },
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedAt: { type: Date },
    decisionReason: { type: String, trim: true },
  },
  { timestamps: true }
);

debarmentSchema.index({ studentId: 1, status: 1 });

module.exports = mongoose.model('Debarment', debarmentSchema);
