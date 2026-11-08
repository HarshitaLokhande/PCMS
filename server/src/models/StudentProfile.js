const mongoose = require('mongoose');
const { DECLARATION_CHOICES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const projectSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true },
    description: { type: String, trim: true },
    link: { type: String, trim: true },
  },
  { _id: false }
);

const studentProfileSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    enrollmentNo: { type: String, required: true, trim: true, uppercase: true },
    programmeId: { type: ObjectId, ref: 'Programme', required: true },
    categoryId: { type: ObjectId, ref: 'Category', required: true },
    departmentId: { type: ObjectId, ref: 'Department', required: true },
    batch: { type: Number, required: true },
    completedSemesters: { type: Number, required: true, min: 0 },
    cgpa: { type: Number, required: true, min: 0, max: 10 },
    tenthPercent: { type: Number, required: true, min: 0, max: 100 },
    twelfthPercent: { type: Number, required: true, min: 0, max: 100 },
    activeBacklogs: { type: Number, required: true, min: 0, default: 0 },
    clearedBacklogs: { type: Number, required: true, min: 0, default: 0 },
    skills: [{ type: String, trim: true }],
    projects: [projectSchema],
    links: [{ type: String, trim: true }],
    resume: {
      text: { type: String, trim: true },
      parsedAt: { type: Date },
    },
    verified: { type: Boolean, required: true, default: false },
    verifiedBy: { type: ObjectId, ref: 'User' },
    verifiedAt: { type: Date },
    declaration: {
      sessionId: { type: ObjectId, ref: 'Session' },
      choice: { type: String, enum: DECLARATION_CHOICES },
      at: { type: Date },
    },
  },
  { timestamps: true }
);

studentProfileSchema.index({ userId: 1 }, { unique: true });
studentProfileSchema.index({ enrollmentNo: 1 }, { unique: true });
studentProfileSchema.index({ programmeId: 1, batch: 1 });
studentProfileSchema.index({ departmentId: 1, categoryId: 1 });

module.exports = mongoose.model('StudentProfile', studentProfileSchema);
