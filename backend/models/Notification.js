const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: ['rsvp_reply', 'join_request', 'join_approved', 'join_rejected', 'meeting_invite', 'meeting_reminder', 'role_changed', 'meeting_activity', 'group_activity'],
    required: true,
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  seen: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Notification', notificationSchema);
