const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const panelSchema = new mongoose.Schema(
  {
    roundId: { type: ObjectId, ref: 'InterviewRound', required: true },
    driveId: { type: ObjectId, ref: 'Drive', required: true },
    name: { type: String, required: true, trim: true },
    room: { type: String, required: true, trim: true },
    volunteerIds: [{ type: ObjectId, ref: 'User' }],
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

panelSchema.index({ roundId: 1 });
panelSchema.index({ driveId: 1 });

module.exports = mongoose.model('Panel', panelSchema);
