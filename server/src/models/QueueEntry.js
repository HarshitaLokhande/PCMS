const mongoose = require('mongoose');
const { QUEUE_STATUSES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const queueEntrySchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    panelId: { type: ObjectId, ref: 'Panel', required: true },
    roundId: { type: ObjectId, ref: 'InterviewRound', required: true },
    driveId: { type: ObjectId, ref: 'Drive', required: true },
    status: { type: String, required: true, enum: QUEUE_STATUSES, default: 'NotArrived' },
    position: { type: Number, required: true, min: 0 },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

queueEntrySchema.index({ panelId: 1, status: 1, position: 1 });
// D191: one queue entry per student per round.
queueEntrySchema.index({ roundId: 1, studentId: 1 }, { unique: true });
queueEntrySchema.index({ studentId: 1 });

module.exports = mongoose.model('QueueEntry', queueEntrySchema);
