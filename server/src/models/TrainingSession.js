const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const scheduleSchema = new mongoose.Schema(
  {
    start: { type: Date, required: true },
    end: { type: Date, required: true },
  },
  { _id: false }
);

const attendeeSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    registeredAt: { type: Date },
    attended: { type: Boolean },
  },
  { _id: false }
);

const trainingSessionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    schedule: { type: scheduleSchema, required: true },
    venue: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 0 },
    attendees: { type: [attendeeSchema], default: [] },
    createdBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

trainingSessionSchema.index({ 'schedule.end': 1 });

module.exports = mongoose.model('TrainingSession', trainingSessionSchema);
