const mongoose = require('mongoose');
const { ROLES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_PATTERN, 'Invalid email format'],
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ROLES },
    departmentId: { type: ObjectId, ref: 'Department' },
    categoryId: { type: ObjectId, ref: 'Category' },
    active: { type: Boolean, required: true, default: true },
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.passwordHash;
        delete ret.resetTokenHash;
        delete ret.resetTokenExpires;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, active: 1 });

module.exports = mongoose.model('User', userSchema);
