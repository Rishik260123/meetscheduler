const mongoose = require('mongoose');
const crypto = require('crypto');

const memberSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ['admin', 'co-admin', 'member'], default: 'member' },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved' },
  joinedAt: { type: Date, default: Date.now },
}, { _id: false });

const groupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  admin: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  joinCode: {
    type: String,
    unique: true,
    default: () => crypto.randomBytes(16).toString('hex'),
  },
  joinMode: { type: String, enum: ['auto', 'manual'], default: 'manual' },
  members: [memberSchema],
}, { timestamps: true });

// Get approved members only
groupSchema.methods.approvedMembers = function () {
  return this.members.filter(m => m.status === 'approved');
};

groupSchema.methods.isMember = function (userId) {
  return this.members.some(m => m.user.toString() === userId.toString() && m.status === 'approved');
};

groupSchema.methods.isAdminOrCoAdmin = function (userId) {
  return this.members.some(m =>
    m.user.toString() === userId.toString() &&
    m.status === 'approved' &&
    ['admin', 'co-admin'].includes(m.role)
  );
};

module.exports = mongoose.model('Group', groupSchema);
