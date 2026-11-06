const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    eligibleBatches: {
      type: [Number],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'eligibleBatches must contain at least one graduation year',
      },
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    guidelinesVersion: { type: String, trim: true },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

sessionSchema.index({ name: 1 }, { unique: true });

module.exports = mongoose.model('Session', sessionSchema);
