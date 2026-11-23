const mongoose = require('mongoose');
const { MODERATION_STATUSES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const interviewExperienceSchema = new mongoose.Schema(
  {
    authorId: { type: ObjectId, ref: 'User', required: true },
    company: { type: String, required: true, trim: true },
    role: { type: String, required: true, trim: true },
    year: { type: Number, required: true },
    rounds: [{ type: String, trim: true }],
    topics: [{ type: String, trim: true }],
    tips: { type: String, trim: true },
    moderationStatus: {
      type: String,
      required: true,
      enum: MODERATION_STATUSES,
      default: 'Pending',
    },
    anonymous: { type: Boolean, required: true, default: true },
    moderatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

interviewExperienceSchema.index({ moderationStatus: 1, company: 1 });
interviewExperienceSchema.index({ moderationStatus: 1, createdAt: -1 });

module.exports = mongoose.model('InterviewExperience', interviewExperienceSchema);
