const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },
  email:    { type: String, required: true, lowercase: true, trim: true }, // unique removed — compound index below
  password: { type: String, required: true, minlength: 6 },
  role:     { type: String, enum: ['admin', 'participant'], default: 'participant' },
  timezone: { type: String, default: 'Asia/Kolkata' },
  activeTimezones: { type: [String], default: ['America/New_York', 'Europe/London', 'Asia/Tokyo', 'Asia/Kolkata'] },

  // Admin SMTP
  smtpUser:          { type: String, default: '' },
  smtpPassEncrypted: { type: String, default: '' },
  smtpVerified:      { type: Boolean, default: false },

  // Password reset (link-based)
  resetPasswordToken:   { type: String },
  resetPasswordExpires: { type: Date },

  // OTP-based password reset (for logged-in users / first-login)
  otpCode:        { type: String },
  otpExpires:     { type: Date },

  // First-login tracking (for bulk-imported participants)
  isFirstLogin:      { type: Boolean, default: false }, // true = created by admin, must change password
  mustChangePassword:{ type: Boolean, default: false },
  credentialsSent:   { type: Boolean, default: false }, // prevent sending twice
  lastLoginAt:       { type: Date },

  isActive: { type: Boolean, default: true },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.matchPassword = async function (entered) {
  return bcrypt.compare(entered, this.password);
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.smtpPassEncrypted;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpires;
  delete obj.otpCode;
  delete obj.otpExpires;
  return obj;
};

module.exports = mongoose.model('User', userSchema);

// Compound unique index: same email can exist as both admin and participant
mongoose.model('User').collection.createIndex(
  { email: 1, role: 1 },
  { unique: true }
).catch(() => {}); // ignore if already exists
