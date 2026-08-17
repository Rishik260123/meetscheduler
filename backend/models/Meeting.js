const mongoose = require('mongoose');

// ── Existing schemas (unchanged) ──────────────────────────────────────────────
const rsvpSchema = new mongoose.Schema({
  participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['yes', 'no', 'maybe', 'already_in', 'pending'], default: 'pending' },
  respondedAt: { type: Date },
}, { _id: false });

const reminderSchema = new mongoose.Schema({
  minutesBefore: { type: Number, required: true },
  label: { type: String, default: '' },
  sent: { type: Boolean, default: false },
  scheduledFor: { type: Date },
}, { _id: true });

const attendanceRecordSchema = new mongoose.Schema({
  name: String,
  email: String,
  duration: Number,
  joinTime: String,
  leaveTime: String,
  status: { type: String, enum: ['attended', 'absent', 'uninvited'], default: 'attended' },
}, { _id: false });

// ── NEW: Poll time slot ────────────────────────────────────────────────────────
const pollSlotSchema = new mongoose.Schema({
  date:  { type: String, required: true },   // 'YYYY-MM-DD'
  time:  { type: String, required: true },   // 'HH:MM'
  label: { type: String, default: '' },      // optional label e.g. "Morning"
}, { _id: true });

// ── NEW: Per-participant poll response (one per participant) ───────────────────
const pollResponseSchema = new mongoose.Schema({
  participant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // slotId → status mapping stored as array for easy MongoDB querying
  votes: [{
    slotId:      { type: mongoose.Schema.Types.ObjectId, required: true },
    status:      { type: String, enum: ['yes', 'no', 'maybe'], default: 'maybe' },
    respondedAt: { type: Date, default: Date.now },
  }],
  submittedAt: { type: Date },
}, { _id: true });

// ── Meeting schema ─────────────────────────────────────────────────────────────
const meetingSchema = new mongoose.Schema({
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group' },
  title:       { type: String, required: true, trim: true },
  date:        { type: String, required: true },
  time:        { type: String, required: true },
  description: { type: String, default: '' },
  duration:    { type: Number, default: 60 },
  platform:    { type: String, default: 'Zoom' },
  link:        { type: String, default: '' },
  recurrence:  { type: String, enum: ['none', 'daily', 'weekly', 'biweekly', 'monthly'], default: 'none' },
  priority:    { type: String, enum: ['normal', 'high', 'urgent'], default: 'normal' },
  invitedParticipants:  [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  excludedParticipants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  rsvps:       [rsvpSchema],
  reminders:   [reminderSchema],
  attendanceReport: [attendanceRecordSchema],
  attendanceUploadedAt: { type: Date },

  // ── NEW POLL FIELDS ─────────────────────────────────────────────────────────
  isPoll:          { type: Boolean, default: false },  // true = poll meeting
  pollSlots:       [pollSlotSchema],                   // time slots admin created
  pollDeadline:    { type: Date },                     // response cutoff
  pollResponses:   [pollResponseSchema],               // participant votes
  finalizedSlotId: { type: mongoose.Schema.Types.ObjectId, default: null }, // chosen slot
  pollFinalized:   { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Meeting', meetingSchema);
