const mongoose = require('mongoose');
const {
  APPLICATION_STATUSES,
  REVIEW_STATUSES,
  ELIGIBILITY_STATUSES,
  ROUND_RESULTS,
  ROUND_ATTENDANCE,
} = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true, enum: APPLICATION_STATUSES },
    by: { type: ObjectId, ref: 'User' },
    at: { type: Date, required: true, default: Date.now },
    note: { type: String, trim: true },
  },
  { _id: false }
);

const eligibilityResultSchema = new mongoose.Schema(
  {
    status: { type: String, required: true, enum: ELIGIBILITY_STATUSES },
    reasons: [{ type: String, trim: true }],
  },
  { _id: false }
);

const reviewSchema = new mongoose.Schema(
  {
    status: { type: String, required: true, enum: REVIEW_STATUSES, default: 'NotRequired' },
    decidedBy: { type: ObjectId, ref: 'User' },
    reason: { type: String, trim: true },
    decidedAt: { type: Date },
  },
  { _id: false }
);

const roundSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true },
    result: { type: String, required: true, enum: ROUND_RESULTS, default: 'Pending' },
    attendance: { type: String, required: true, enum: ROUND_ATTENDANCE, default: 'NotRecorded' },
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true, immutable: true },
    driveId: { type: ObjectId, ref: 'Drive', required: true, immutable: true },
    targetIndex: { type: Number, required: true, min: 0, immutable: true },
    status: { type: String, required: true, enum: APPLICATION_STATUSES, default: 'Applied' },
    statusHistory: { type: [statusHistorySchema], default: [] },
    eligibilityResult: { type: eligibilityResultSchema, required: true },
    profileSnapshot: { type: mongoose.Schema.Types.Mixed, required: true, immutable: true },
    review: {
      type: reviewSchema,
      required: true,
      default: () => ({ status: 'NotRequired' }),
    },
    rounds: [roundSchema],
    appliedAt: { type: Date, required: true, default: Date.now, immutable: true },
  },
  { timestamps: true }
);

applicationSchema.index({ studentId: 1, driveId: 1 }, { unique: true });
applicationSchema.index({ driveId: 1, status: 1 });
applicationSchema.index({ 'review.status': 1, appliedAt: -1 });

module.exports = mongoose.model('Application', applicationSchema);
