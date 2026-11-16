const mongoose = require('mongoose');
const { INTERVIEW_MODES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const interviewRoundSchema = new mongoose.Schema(
  {
    driveId: { type: ObjectId, ref: 'Drive', required: true },
    name: { type: String, required: true, trim: true },
    mode: { type: String, required: true, enum: INTERVIEW_MODES },
    dateTime: { type: Date, required: true },
    location: { type: String, trim: true },
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// D198: unique name per drive (service also compares case-insensitively).
interviewRoundSchema.index({ driveId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('InterviewRound', interviewRoundSchema);
