/**
 * Public RSVP route — no auth needed
 * GET /api/rsvp/:meetingId/:participantId/:status
 *
 * Called when participant clicks an RSVP button in their email.
 * Updates the meeting RSVP in DB, returns a clean confirmation page.
 * No email compose window opened — one click = done.
 */

const express = require('express');
const router = express.Router();
const Meeting = require('../models/Meeting');
const User = require('../models/User');
const Notification = require('../models/Notification');

const STATUS_CFG = {
  yes:        { label: "Yes, I'll join",  emoji: '✅', color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  no:         { label: "Can't join",      emoji: '❌', color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  maybe:      { label: 'Maybe',           emoji: '🤔', color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  already_in: { label: 'Already in',      emoji: '🏃', color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
};

router.get('/:meetingId/:participantId/:status', async (req, res) => {
  const { meetingId, participantId, status } = req.params;

  if (!STATUS_CFG[status]) {
    return res.send(page('Invalid Response', '❌', 'Invalid RSVP status.', '#dc2626', '#fef2f2'));
  }

  try {
    const meeting = await Meeting.findById(meetingId);
    const participant = await User.findById(participantId);

    if (!meeting || !participant) {
      return res.send(page('Link Expired', '⏰', 'This RSVP link is invalid or expired. Contact the meeting organizer.', '#d97706', '#fffbeb'));
    }

    // Update RSVP
    const existing = meeting.rsvps.find(r => r.participant && r.participant.toString() === participantId);
    if (existing) {
      existing.status = status;
      existing.respondedAt = new Date();
    } else {
      meeting.rsvps.push({ participant: participantId, status, respondedAt: new Date() });
    }
    await meeting.save();

    // Notify admin via in-app notification with correct status
    try {
      const cfg = STATUS_CFG[status];
      const notif = await Notification.create({
        user: meeting.admin,
        type: 'rsvp_reply',
        title: `${cfg.emoji} RSVP: ${cfg.label}`,
        message: `${participant.name} responded "${cfg.label}" for "${meeting.title}"`,
        meta: {
          meetingId: String(meeting._id),
          meetingTitle: meeting.title,
          participantId,
          participantName: participant.name,
          participantEmail: participant.email,
          status, // critical — must be stored here so NotificationPanel can read it
        },
        seen: false,
      });
      if (global._io) {
        global._io.to(String(meeting.admin)).emit('notification', {
          ...notif.toObject(),
          participantName: participant.name,
          meetingTitle: meeting.title,
          status,
        });
      }
    } catch (e) { console.error('Notif error:', e.message); }

    const cfg = STATUS_CFG[status];

    return res.send(page(
      `Reply Recorded — ${meeting.title}`,
      cfg.emoji,
      `
        <h2 style="margin:0 0 8px;font-size:22px;font-weight:800;color:${cfg.color}">${cfg.label}</h2>
        <p style="color:#475569;font-size:14px;margin:0 0 22px">
          Hi <strong>${participant.name}</strong>, your response has been recorded.<br/>
          The organizer will be notified instantly.
        </p>
        <div style="background:#f8f9fe;border:1.5px solid #e2e8f0;border-radius:10px;padding:18px;text-align:left;margin-bottom:22px">
          <div style="font-size:13px;color:#64748b;margin-bottom:8px;font-weight:700">${meeting.title}</div>
          <div style="font-size:13px;color:#64748b">&#128197; ${meeting.date} &nbsp; &#9200; ${meeting.time} IST</div>
          <div style="font-size:13px;color:#64748b">&#128225; ${meeting.platform}</div>
          ${meeting.link ? `<div style="margin-top:10px"><a href="${meeting.link}" style="background:#2563eb;color:#fff;padding:10px 24px;border-radius:7px;text-decoration:none;font-weight:700;font-size:13px">Join Meeting</a></div>` : ''}
        </div>
        <p style="font-size:12px;color:#94a3b8">You can close this tab.</p>
      `,
      cfg.color, cfg.bg
    ));

  } catch (err) {
    console.error('RSVP route error:', err.message);
    return res.send(page('Error', '⚠️', 'Something went wrong. Please try again or contact the organizer.', '#dc2626', '#fef2f2'));
  }
});

function page(title, icon, content, accentColor, bgColor) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>${title} — MeetSync</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Segoe UI',Arial,sans-serif;background:${bgColor};min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
    .card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:40px 32px;max-width:460px;width:100%;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.08)}
    .icon{font-size:54px;margin-bottom:14px;display:block}
    .logo{font-size:13px;color:#94a3b8;margin-top:22px;letter-spacing:0.5px}
    .logo span{color:#2563eb;font-weight:700}
  </style>
</head>
<body>
  <div class="card">
    <span class="icon">${icon}</span>
    ${content}
    <div class="logo">Powered by <span>Meeting Scheduler</span></div>
  </div>
</body>
</html>`;
}

module.exports = router;
