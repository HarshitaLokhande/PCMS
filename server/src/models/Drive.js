const mongoose = require('mongoose');
const { DRIVE_LEVELS, DRIVE_STATUSES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

// maxActiveBacklogs has no default here: it comes from the maxActiveBacklogsDefault policy setting.
const targetSchema = new mongoose.Schema(
  {
    departmentId: { type: ObjectId, ref: 'Department', required: true },
    programmeId: { type: ObjectId, ref: 'Programme', required: true },
    categoryId: { type: ObjectId, ref: 'Category', required: true },
    yearOfPassing: { type: Number, required: true },
    minCgpa: { type: Number, min: 0, max: 10 },
    minTenth: { type: Number, min: 0, max: 100 },
    minTwelfth: { type: Number, min: 0, max: 100 },
    maxActiveBacklogs: { type: Number, min: 0 },
  },
  { _id: false }
);

// registrationClosesAt has no default here: the service derives it from the registrationWindowDays setting.
const datesSchema = new mongoose.Schema(
  {
    registrationOpensAt: { type: Date, required: true },
    registrationClosesAt: { type: Date, required: true },
    driveDate: { type: Date, required: true },
  },
  { _id: false }
);

const instructionsSchema = new mongoose.Schema(
  {
    dressCode: { type: String, trim: true },
    venue: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  { _id: false }
);

const driveSchema = new mongoose.Schema(
  {
    companyId: { type: ObjectId, ref: 'Company', required: true },
    sessionId: { type: ObjectId, ref: 'Session', required: true },
    level: { type: String, required: true, enum: DRIVE_LEVELS },
    ownerDepartmentId: {
      type: ObjectId,
      ref: 'Department',
      required() {
        return this.level === 'department';
      },
    },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    roleTitle: { type: String, trim: true },
    location: { type: String, trim: true },
    packageLpa: { type: Number, min: 0 },
    requiredSkills: [{ type: String, trim: true }],
    isDream: { type: Boolean, required: true, default: false },
    status: { type: String, required: true, enum: DRIVE_STATUSES, default: 'Draft' },
    dates: { type: datesSchema, required: true },
    instructions: { type: instructionsSchema },
    criteriaLocked: { type: Boolean, required: true, default: false },
    publishedAt: { type: Date },
    targets: { type: [targetSchema], required: true, default: [] },
  },
  { timestamps: true }
);

driveSchema.index({ sessionId: 1, status: 1 });
driveSchema.index({ ownerDepartmentId: 1, status: 1 });
driveSchema.index({ status: 1, 'dates.registrationClosesAt': 1 });

module.exports = mongoose.model('Drive', driveSchema);
