const mongoose = require('mongoose');
const { ASSIGNMENT_FUNCTIONS } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const scopeSchema = new mongoose.Schema(
  {
    departmentId: { type: ObjectId, ref: 'Department' },
    categoryId: { type: ObjectId, ref: 'Category' },
    programmeIds: [{ type: ObjectId, ref: 'Programme' }],
  },
  { _id: false }
);

const coordinatorAssignmentSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    driveId: { type: ObjectId, ref: 'Drive', required: true },
    functions: {
      type: [{ type: String, enum: ASSIGNMENT_FUNCTIONS }],
      required: true,
    },
    scope: { type: scopeSchema },
    assignedBy: { type: ObjectId, ref: 'User', required: true },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

coordinatorAssignmentSchema.index({ userId: 1, driveId: 1 }, { unique: true });

module.exports = mongoose.model('CoordinatorAssignment', coordinatorAssignmentSchema);
