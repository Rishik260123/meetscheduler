const mongoose = require('mongoose');

const rsvpSchema = new mongoose.Schema({
  participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['yes', 'no', 'maybe', 'already_in', 'pending'], default: 'pending' },
  respondedAt: { type: Date },
}, { _id: false });

const reminderSchema = new mongoose.Schema({
  minutesBefore: { type: Number, required: true }, // 1440=24h, 60=1h, 30=30min etc
  label: { type: String, default: '' },
  sent: { type: Boolean, default: false },
  scheduledFor: { type: Date },
}, { _id: true });

const attendanceRecordSchema = new mongoose.Schema({
  name: String,
  email: String,
  duration: Number,    // minutes
  joinTime: String,
  leaveTime: String,
  status: { type: String, enum: ['attended', 'absent', 'uninvited'], default: 'attended' },
}, { _id: false });

const meetingSchema = new mongoose.Schema({
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group' },
  title: { type: String, required: true, trim: true },
  date: { type: String, required: true },
  time: { type: String, required: true },
  description: { type: String, default: '' },
  duration: { type: Number, default: 60 },
  platform: { type: String, default: 'Zoom' },
  link: { type: String, default: '' },
  recurrence: { type: String, enum: ['none', 'daily', 'weekly', 'biweekly', 'monthly'], default: 'none' },
  priority: { type: String, enum: ['normal', 'high', 'urgent'], default: 'normal' },
  invitedParticipants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  excludedParticipants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  rsvps: [rsvpSchema],
  reminders: [reminderSchema],
  attendanceReport: [attendanceRecordSchema],
  attendanceUploadedAt: { type: Date },
}, { timestamps: true });

module.exports = mongoose.model('Meeting', meetingSchema);
