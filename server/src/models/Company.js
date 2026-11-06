const mongoose = require('mongoose');

const contactSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
  },
  { _id: false }
);

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    details: { type: String, trim: true },
    contacts: [contactSchema],
  },
  { timestamps: true }
);

companySchema.index({ name: 1 }, { unique: true });

module.exports = mongoose.model('Company', companySchema);
