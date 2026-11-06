const mongoose = require('mongoose');
const { NOTIFICATION_TYPES } = require('./enums');

const { ObjectId } = mongoose.Schema.Types;

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, enum: NOTIFICATION_TYPES },
    message: { type: String, required: true, trim: true },
    data: { type: mongoose.Schema.Types.Mixed },
    read: { type: Boolean, required: true, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, read: 1 });

module.exports = mongoose.model('Notification', notificationSchema);
