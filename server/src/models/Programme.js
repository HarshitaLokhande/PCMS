const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const programmeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    departmentId: { type: ObjectId, ref: 'Department', required: true },
    categoryId: { type: ObjectId, ref: 'Category', required: true },
    durationSemesters: { type: Number, required: true, min: 1 },
    placementStartsAfterSemester: { type: Number, required: true, min: 0 },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

programmeSchema.pre('validate', function setPlacementStart() {
  if (this.placementStartsAfterSemester == null && this.durationSemesters != null) {
    this.placementStartsAfterSemester = this.durationSemesters - 2;
  }
});

programmeSchema.index({ departmentId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Programme', programmeSchema);
