const mongoose = require('mongoose');
const { OFFER_TYPES, OFFER_STATUSES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const historySchema = new mongoose.Schema(
  {
    status: { type: String, required: true, enum: OFFER_STATUSES },
    by: { type: ObjectId, ref: 'User' },
    at: { type: Date, required: true, default: Date.now },
    note: { type: String, trim: true },
  },
  { _id: false }
);

const offerSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    driveId: { type: ObjectId, ref: 'Drive', required: true },
    applicationId: { type: ObjectId, ref: 'Application', required: true },
    type: { type: String, required: true, enum: OFFER_TYPES },
    status: { type: String, required: true, enum: OFFER_STATUSES, default: 'Selected' },
    role: { type: String, trim: true },
    packageLpa: { type: Number, min: 0 },
    joiningDate: { type: Date },
    startDate: { type: Date },
    endDate: { type: Date },
    choiceDeadline: { type: Date },
    isFinal: { type: Boolean, required: true, default: false },
    recordedBy: { type: ObjectId, ref: 'User', required: true },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true }
);

offerSchema.index({ studentId: 1, status: 1 });
offerSchema.index({ studentId: 1, driveId: 1 }, { unique: true });
offerSchema.index({ driveId: 1 });

module.exports = mongoose.model('Offer', offerSchema);
