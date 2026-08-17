const mongoose = require('mongoose');

const adminWhitelistSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null, // null = seeded by system
  },
  addedAt: { type: Date, default: Date.now },
  note: { type: String, default: '' }, // optional label e.g. "Lab Director"
}, { timestamps: true });

module.exports = mongoose.model('AdminWhitelist', adminWhitelistSchema);
