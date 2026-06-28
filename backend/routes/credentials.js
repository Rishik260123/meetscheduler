/**
 * POST /api/credentials/send
 * Send login credentials to participants who were bulk-imported
 * (never logged in before, created by admin)
 * 
 * Password format: Firstname@123 (capitalized first name)
 */

const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Group = require('../models/Group');
const Meeting = require('../models/Meeting');
const { protect, adminOnly } = require('../middleware/auth');
const { sendMail } = require('../utils/email');

function generatePassword(name) {
  // e.g. "alice johnson" → "Alice@123"
  const firstName = name.trim().split(' ')[0];
  return firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase() + '@123';
}

async function sendCredentialsEmail(adminUser, participant, plainPassword) {
  const loginUrl = process.env.BASE_URL?.replace(':5000', ':3000') || 'http://localhost:3000';

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;color:#1e293b">
      <div style="background:linear-gradient(135deg,#2563eb,#4f46e5);border-radius:16px 16px 0 0;padding:28px;text-align:center">
        <div style="font-size:40px">🎉</div>
        <h1 style="margin:10px 0 0;color:#fff;font-size:22px;font-weight:800">Welcome to MeetSync!</h1>
        <p style="color:rgba(255,255,255,0.85);font-size:13px;margin-top:6px">Your account has been created</p>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:28px">
        <p style="font-size:15px">Hi <strong>${participant.name}</strong> 👋</p>
        <p style="color:#475569;font-size:13px;margin-bottom:22px">
          ${adminUser.name} has added you to Meeting Scheduler — a smart meeting scheduler. 
          Your account is ready. Use the credentials below to log in.
        </p>

        <!-- Credentials Box -->
        <div style="background:#f8f9fe;border:2px solid #e2e8f0;border-radius:12px;padding:22px;margin-bottom:22px">
          <div style="font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:14px">
            🔐 Your Login Credentials
          </div>
          <table style="width:100%;border-collapse:collapse">
            <tr style="border-bottom:1px solid #e2e8f0">
              <td style="padding:10px 0;color:#64748b;font-size:13px;width:120px">📧 Login Email</td>
              <td style="padding:10px 0;font-size:14px;font-weight:800;color:#1e293b;font-family:monospace">${participant.email}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;color:#64748b;font-size:13px">🔑 Password</td>
              <td style="padding:10px 0;font-size:18px;font-weight:900;color:#2563eb;font-family:monospace;letter-spacing:2px">${plainPassword}</td>
            </tr>
          </table>
        </div>

        <!-- Warning -->
        <div style="background:#fffbeb;border:1.5px solid #fcd34d;border-radius:10px;padding:14px;margin-bottom:22px">
          <div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:4px">⚠️ Important Security Notice</div>
          <div style="font-size:12px;color:#78350f;line-height:1.6">
            This is a <strong>temporary password</strong>. Please change it immediately after your first login.<br/>
            Go to <strong>Settings → Change Password</strong> after logging in.
          </div>
        </div>

        <div style="text-align:center;margin-bottom:22px">
          <a href="${loginUrl}" style="background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;padding:13px 38px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px">
            🔐 Log In to MeetSync
          </a>
        </div>

        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:12px 14px;font-size:12px;color:#166534">
          <strong>How to change your password:</strong><br/>
          1. Log in with the credentials above<br/>
          2. Go to Settings (gear icon in sidebar)<br/>
          3. Click "Change Password"<br/>
          4. Enter the OTP sent to your email and set a new password
        </div>

        <p style="color:#94a3b8;font-size:11px;text-align:center;margin-top:20px">
          Sent via <strong style="color:#2563eb">Meeting Scheduler</strong> by ${adminUser.name}
        </p>
      </div>
    </div>`;

  await sendMail(adminUser, {
    to: participant.email,
    subject: `🎉 Welcome to Meeting Scheduler — Your Login Details`,
    html,
  });
}

// POST /api/credentials/send
// Body: { groupId } OR { meetingId } OR { userIds: [...] }
router.post('/send', protect, adminOnly, async (req, res) => {
  const { groupId, meetingId, userIds } = req.body;
  const admin = await User.findById(req.user._id);
  const results = { sent: 0, skipped: 0, failed: 0, details: [] };

  let targetUserIds = [];

  try {
    if (groupId) {
      const group = await Group.findById(groupId).populate('members.user', 'name email lastLoginAt credentialsSent isFirstLogin');
      if (!group) return res.status(404).json({ message: 'Group not found' });
      targetUserIds = group.members
        .filter(m => m.status === 'approved')
        .map(m => m.user._id);
    } else if (meetingId) {
      const meeting = await Meeting.findOne({ _id: meetingId, admin: req.user._id })
        .populate('invitedParticipants', 'name email lastLoginAt credentialsSent isFirstLogin');
      if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
      targetUserIds = meeting.invitedParticipants.map(p => p._id);
    } else if (userIds && userIds.length) {
      targetUserIds = userIds;
    } else {
      return res.status(400).json({ message: 'Provide groupId, meetingId, or userIds' });
    }

    const users = await User.find({ _id: { $in: targetUserIds } });

    for (const user of users) {
      // Skip admins
      if (user.role === 'admin') {
        results.skipped++;
        results.details.push({ name: user.name, email: user.email, reason: 'Admin account' });
        continue;
      }

      // Skip if they have already logged in (not a bulk-imported account)
      if (user.lastLoginAt && !user.mustChangePassword) {
        results.skipped++;
        results.details.push({ name: user.name, email: user.email, reason: 'Already logged in before' });
        continue;
      }

      // Skip if credentials already sent
      if (user.credentialsSent) {
        results.skipped++;
        results.details.push({ name: user.name, email: user.email, reason: 'Credentials already sent' });
        continue;
      }

      try {
        const plainPassword = generatePassword(user.name);

        // Reset password to the generated one
        user.password = plainPassword; // will be hashed by pre-save hook
        user.mustChangePassword = true;
        user.isFirstLogin = true;
        user.credentialsSent = true;
        await user.save();

        await sendCredentialsEmail(admin, user, plainPassword);

        results.sent++;
        results.details.push({ name: user.name, email: user.email, status: 'sent', password: plainPassword });
      } catch (e) {
        console.error('Credential send failed:', user.email, e.message);
        results.failed++;
        results.details.push({ name: user.name, email: user.email, status: 'failed', error: e.message });
      }
    }

    res.json({
      message: `Credentials sent to ${results.sent} participant(s). ${results.skipped} skipped (already active). ${results.failed} failed.`,
      ...results,
    });
  } catch (err) {
    console.error('Send credentials error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
