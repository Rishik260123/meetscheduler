const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const AdminWhitelist = require('../models/AdminWhitelist');

// ─── SEED DEFAULT ADMIN WHITELIST ─────────────────────────────────────────────
const DEFAULT_ADMIN_EMAILS = [
  'ritesh.kumar@eq.iitr.ac.in',
  'anant_s@eq.iitr.ac.in',
  'federico.pisano@ngi.no',
];

async function seedWhitelist() {
  try {
    for (const email of DEFAULT_ADMIN_EMAILS) {
      await AdminWhitelist.findOneAndUpdate(
        { email: email.toLowerCase() },
        { email: email.toLowerCase(), note: 'Default system admin' },
        { upsert: true, new: true }
      );
    }
  } catch (e) { console.error('Whitelist seed error:', e.message); }
}
seedWhitelist();
const { protect } = require('../middleware/auth');
const { encrypt } = require('../utils/encryption');
const { sendMail, verifySmtp } = require('../utils/email');

const generateToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '30d' });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: { message: 'Too many attempts, try again in 15 minutes' } });

function hashOtp(otp) { return crypto.createHash('sha256').update(otp).digest('hex'); }
function genOtp() { return Math.floor(100000 + Math.random() * 900000).toString(); }

async function sendOtpEmail(toUser, otp, purpose = 'Password Reset') {
  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:480px;margin:0 auto;color:#1e293b">
      <div style="background:linear-gradient(135deg,#2563eb,#4f46e5);border-radius:14px 14px 0 0;padding:28px;text-align:center">
        <div style="font-size:36px">🔑</div>
        <h1 style="margin:8px 0 0;color:#fff;font-size:20px;font-weight:800">Meeting Scheduler — ${purpose}</h1>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 14px 14px;padding:28px;text-align:center">
        <p style="font-size:14px">Hi <strong>${toUser.name}</strong>,</p>
        <p style="color:#475569;font-size:13px;margin-bottom:24px">Use this 6-digit OTP to ${purpose.toLowerCase()}. It expires in <strong>10 minutes</strong>.</p>
        <div style="background:#f8f9fe;border:2px solid #e2e8f0;border-radius:12px;padding:22px;display:inline-block;margin-bottom:20px">
          <div style="font-size:44px;font-weight:900;letter-spacing:16px;color:#2563eb;font-family:monospace">${otp}</div>
        </div>
        <p style="font-size:12px;color:#94a3b8">Never share this OTP. MeetSync will never ask for it via call or chat.</p>
      </div>
    </div>`;

  // Use the user's own SMTP if they have one configured (works even when logged out)
  // This is critical — if they're an admin with Gmail SMTP, use that instead of system SMTP
  const smtpUser = toUser.smtpUser && toUser.smtpPassEncrypted ? toUser : null;
  await sendMail(smtpUser, { to: toUser.email, subject: `Your MeetSync OTP: ${otp}`, html, allowFallback: true });
}

// ─── REGISTER ────────────────────────────────────────────────────────────────
router.post('/register', authLimiter, async (req, res) => {
  const { name, email, password, role, timezone, smtpUser, smtpPass } = req.body;
  try {
    if (!name || !email || !password || !role) return res.status(400).json({ message: 'All fields required' });
    if (!['admin', 'participant'].includes(role)) return res.status(400).json({ message: 'Invalid role' });

    // ── WHITELIST CHECK: only approved emails can register as admin ────────
    if (role === 'admin') {
      const allowed = await AdminWhitelist.findOne({ email: email.toLowerCase().trim() });
      if (!allowed) {
        return res.status(403).json({
          message: 'This email is not authorised to create an Admin account. Please register as a Participant, or contact an existing admin to grant you access.'
        });
      }
    }

    // Check: same email + same role already exists
    const existingUser = await User.findOne({ email, role });
    if (existingUser) {
      return res.status(400).json({
        message: `This email is already registered as ${role}. Please log in instead.`
      });
    }
    // Same email with different role is allowed (admin can also register as participant)

    const userData = { name, email, password, role, timezone: timezone || 'Asia/Kolkata' };

    if (role === 'admin' && smtpUser && smtpPass) {
      try {
        await verifySmtp(smtpUser, smtpPass);
        userData.smtpUser = smtpUser;
        userData.smtpPassEncrypted = encrypt(smtpPass);
        userData.smtpVerified = true;
      } catch {
        return res.status(400).json({ message: 'Gmail credentials invalid. Check your App Password.' });
      }
    }

    const user = await User.create(userData);
    res.status(201).json({ ...user.toSafeObject(), token: generateToken(user._id) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ─── LOGIN ────────────────────────────────────────────────────────────────────
router.post('/login', authLimiter, async (req, res) => {
  const { email, password, role } = req.body;

  console.log("\n========== LOGIN ==========");
  console.log("Email :", email);
  console.log("Role  :", role);

  try {

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password required"
      });
    }

    const user = role
      ? await User.findOne({ email, role })
      : await User.findOne({ email });

    console.log("User Found :", !!user);

    if (!user) {
      return res.status(401).json({
        message: "User not found"
      });
    }

    console.log("Database Email :", user.email);
    console.log("Database Role  :", user.role);

    const match = await user.matchPassword(password);

    console.log("Password Match :", match);

    if (!match) {
      return res.status(401).json({
        message: "Password incorrect"
      });
    }

    user.lastLoginAt = new Date();

    if (user.isFirstLogin)
        user.isFirstLogin = false;

    await user.save({ validateBeforeSave: false });

    res.json({
        ...user.toSafeObject(),
        token: generateToken(user._id),
        mustChangePassword: user.mustChangePassword || false
    });

  } catch (err) {
      console.log(err);
      res.status(500).json({
          message: err.message
      });
  }
});
// ─── FORGOT PASSWORD — Step 1: Send OTP to email ─────────────────────────────
router.post('/forgot-password', authLimiter, async (req, res) => {
  const { email, role } = req.body;

if (!role) {
    return res.status(400).json({
        message: "Please select whether you are an Admin or Participant."
    });
}
  try {
    const user = await User.findOne({
    email,
    role
});
    // Always return success to prevent email enumeration
    if (!user) return res.json({ message: 'If that email exists, an OTP has been sent.' });

    const otp = genOtp();
    user.otpCode = hashOtp(otp);
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    try {
      await sendOtpEmail(user, otp, 'Reset Password');
    } catch (e) {
      console.error('Forgot password OTP send failed:', e.message);
      if (e.message && (e.message.includes('Invalid login') || e.message.includes('Username and Password'))) {
        return res.status(500).json({ message: 'Email sending failed: Invalid Gmail credentials. Log in first and set up SMTP in Settings.' });
      }
      if (e.message && (e.message.includes('ENOTFOUND') || e.message.includes('ECONNREFUSED'))) {
        return res.status(500).json({ message: 'Cannot connect to Gmail SMTP. Check internet connection.' });
      }
      if (!process.env.SMTP_USER && !user.smtpUser) {
        return res.status(500).json({ message: 'No email configured. Add SMTP_USER and SMTP_PASS to backend .env file.' });
      }
      return res.status(500).json({ message: 'Failed to send OTP: ' + e.message });
    }

    res.json({ message: 'OTP sent to your email. Enter it below to reset your password.' });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// ─── FORGOT PASSWORD — Step 2: Verify OTP and reset password ─────────────────
router.post('/reset-password-otp', authLimiter, async (req, res) => {
 const { email, otp, newPassword, role } = req.body;

if (!role) {
    return res.status(400).json({
        message: "Please select whether you are an Admin or Participant."
    });
}
  try {
    if (!email || !otp || !newPassword) return res.status(400).json({ message: 'Email, OTP and new password required' });
    if (newPassword.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

    const user = await User.findOne({
    email,
    role
});
    if (!user) return res.status(400).json({ message: 'Invalid email or OTP' });
    if (!user.otpCode || !user.otpExpires) return res.status(400).json({ message: 'No OTP requested. Please request a new one.' });
    if (user.otpExpires < new Date()) return res.status(400).json({ message: 'OTP has expired. Please request a new one.' });
    if (user.otpCode !== hashOtp(otp)) return res.status(400).json({ message: 'Incorrect OTP. Check your email and try again.' });

    user.password = newPassword;
    user.mustChangePassword = false;
    user.otpCode = undefined;
    user.otpExpires = undefined;
    await user.save();

    res.json({ message: 'Password reset successfully! You can now log in.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ─── SEND OTP (for logged-in users — change password) ────────────────────────
router.post('/send-otp', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const otp = genOtp();
    user.otpCode = hashOtp(otp);
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    await sendOtpEmail(user, otp, 'Change Password');
    res.json({ message: `OTP sent to ${user.email}` });
  } catch (err) {
    console.error('OTP send error:', err);
    res.status(500).json({ message: 'Failed to send OTP. Check SMTP config in Settings.' });
  }
});

// ─── VERIFY OTP & CHANGE PASSWORD (logged-in) ────────────────────────────────
router.post('/verify-otp-change', protect, async (req, res) => {
  const { otp, newPassword } = req.body;
  try {
    if (!otp || !newPassword) return res.status(400).json({ message: 'OTP and new password required' });
    if (newPassword.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.otpCode !== hashOtp(otp)) return res.status(400).json({ message: 'Incorrect OTP' });
    if (user.otpExpires < new Date()) return res.status(400).json({ message: 'OTP has expired. Request a new one.' });

    user.password = newPassword;
    user.mustChangePassword = false;
    user.otpCode = undefined;
    user.otpExpires = undefined;
    await user.save();

    res.json({ message: 'Password changed successfully ✅' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── GET ME ───────────────────────────────────────────────────────────────────
router.get('/me', protect, (req, res) => {
  res.json(req.user.toSafeObject ? req.user.toSafeObject() : req.user);
});

// ─── UPDATE PROFILE ───────────────────────────────────────────────────────────
router.put('/profile', protect, async (req, res) => {
  try {
    const { name, timezone, activeTimezones } = req.body;
    const user = await User.findById(req.user._id);
    const nameChanged = name && name.trim() && name.trim() !== user.name;

    if (name) user.name = name.trim();
    if (timezone) user.timezone = timezone;
    if (activeTimezones) user.activeTimezones = activeTimezones;
    await user.save({ validateBeforeSave: false });

    // Keep the name in sync on the other role's account (same email, different role)
    if (nameChanged) {
      await User.updateMany(
        { email: user.email, _id: { $ne: user._id } },
        { $set: { name: user.name } }
      );
    }

    res.json(user.toSafeObject());
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── UPDATE SMTP ──────────────────────────────────────────────────────────────
router.put('/smtp', protect, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });
  const { smtpUser, smtpPass } = req.body;
  try {
    await verifySmtp(smtpUser, smtpPass);
    const user = await User.findById(req.user._id);
    user.smtpUser = smtpUser;
    user.smtpPassEncrypted = encrypt(smtpPass);
    user.smtpVerified = true;
    await user.save({ validateBeforeSave: false });
    res.json({ message: 'SMTP credentials updated ✅' });
  } catch { res.status(400).json({ message: 'Gmail credentials invalid.' }); }
});

// ─── VERIFY SMTP ──────────────────────────────────────────────────────────────
router.post('/verify-smtp', protect, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });
  const { smtpUser, smtpPass } = req.body;
  try {
    await verifySmtp(smtpUser, smtpPass);
    res.json({ valid: true, message: 'Credentials verified ✅' });
  } catch { res.status(400).json({ valid: false, message: 'Invalid credentials.' }); }
});

// ─── GET WHITELIST (admin only) ──────────────────────────────────────────────
router.get('/admin-whitelist', protect, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });
  try {
    const list = await AdminWhitelist.find().sort({ createdAt: -1 });
    res.json(list);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── ADD TO WHITELIST (admin only) ───────────────────────────────────────────
router.post('/admin-whitelist', protect, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });
  const { email, note } = req.body;
  if (!email || !email.includes('@')) return res.status(400).json({ message: 'Valid email required' });

  try {
    const existing = await AdminWhitelist.findOne({ email: email.toLowerCase().trim() });
    if (existing) return res.status(400).json({ message: 'This email is already on the admin whitelist' });

    const entry = await AdminWhitelist.create({
      email: email.toLowerCase().trim(),
      addedBy: req.user._id,
      note: note || '',
    });
    res.status(201).json({ message: `${email} can now register as Admin`, entry });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── REMOVE FROM WHITELIST (admin only) ──────────────────────────────────────
router.delete('/admin-whitelist/:email', protect, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });

  const emailToRemove = decodeURIComponent(req.params.email).toLowerCase().trim();

  const DEFAULT_ADMIN_EMAILS = [
    'ritesh.kumar@eq.iitr.ac.in',
    'anant_s@eq.iitr.ac.in',
    'federico.pisano@ngi.no',
  ];
  
  if (DEFAULT_ADMIN_EMAILS.includes(emailToRemove)) {
    return res.status(400).json({ message: 'Cannot remove a default system admin from the whitelist' });
  }

  try {
    const deleted = await AdminWhitelist.findOneAndDelete({ email: emailToRemove });
    if (!deleted) return res.status(404).json({ message: 'Email not found in whitelist' });

    // ── Find and delete the admin User account for this email ────────────────
    const adminUser = await User.findOne({ email: emailToRemove, role: 'admin' });
    if (adminUser) {
      const userId = String(adminUser._id);

      // Force logout via socket — kick them out immediately if they are online
      if (global._io) {
        global._io.to(userId).emit('force_logout', {
          reason: 'Your admin access has been revoked by the system administrator.'
        });
      }

      // Delete the admin User document
      await User.deleteOne({ _id: adminUser._id });
    }

    res.json({
      message: `${emailToRemove} removed from whitelist and their admin account has been deleted.`,
      accountDeleted: !!adminUser,
    });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── CHECK WHITELIST STATUS (public — used by registration form) ──────────────
router.get('/admin-whitelist/check/:email', async (req, res) => {
  try {
    const email = decodeURIComponent(req.params.email).toLowerCase().trim();
    const allowed = await AdminWhitelist.findOne({ email });
    res.json({ allowed: !!allowed });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
