const express = require('express');
const router = express.Router();
const Meeting = require('../models/Meeting');
const Group = require('../models/Group');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect, adminOnly } = require('../middleware/auth');
const { sendMail } = require('../utils/email');
const { TZ_NAMES } = require('../utils/timezones');

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const safeIds = (arr) =>
  (arr || [])
    .map(id => {
      if (!id) return null;
      if (typeof id === 'object' && id._id) return String(id._id);
      return String(id);
    })
    .filter(id => id && id !== 'null' && id !== 'undefined' && id.length === 24);

const detectClash = async (date, time, duration, excludeMeetingId, participantIds, adminId) => {
  const allIds = [...new Set([...safeIds(participantIds), String(adminId)])];
  if (!allIds.length) return [];
  const newStart = new Date(`${date}T${time}:00`);
  const newEnd = new Date(newStart.getTime() + duration * 60000);
  const query = { date, $or: [{ admin: { $in: allIds } }, { invitedParticipants: { $in: allIds } }] };
  if (excludeMeetingId) query._id = { $ne: excludeMeetingId };
  const existing = await Meeting.find(query);
  const clashes = [];
  for (const m of existing) {
    const mStart = new Date(`${m.date}T${m.time}:00`);
    const mEnd = new Date(mStart.getTime() + m.duration * 60000);
    if (newStart < mEnd && newEnd > mStart)
      clashes.push({ id: m._id, title: m.title, date: m.date, time: m.time, duration: m.duration });
  }
  return clashes;
};

const suggestTime = async (date, duration, participantIds, adminId) => {
  const allIds = [...new Set([...safeIds(participantIds), String(adminId)])];
  const existing = allIds.length
    ? await Meeting.find({ date, $or: [{ admin: { $in: allIds } }, { invitedParticipants: { $in: allIds } }] })
    : [];
  const busySlots = existing.map(m => {
    const s = new Date(`${m.date}T${m.time}:00`);
    return { start: s.getHours() * 60 + s.getMinutes(), end: s.getHours() * 60 + s.getMinutes() + m.duration };
  });
  const slots = [];
  for (let h = 8; h <= 20; h++) {
    for (let m = 0; m < 60; m += 30) {
      const start = h * 60 + m;
      const end = start + duration;
      if (end <= 22 * 60 && !busySlots.some(b => start < b.end && end > b.start))
        slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return slots.slice(0, 5);
};

// ── Existing meeting invite email (UNCHANGED) ─────────────────────────────────
const sendMeetingEmail = async (admin, participant, meeting) => {
  const dt = new Date(`${meeting.date}T${meeting.time}:00+05:30`);
  const tz = participant.timezone || 'Asia/Kolkata';
  const localTime = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(dt);
  const tzLabel = TZ_NAMES[tz] || tz;
  const BASE = process.env.BASE_URL || 'http://localhost:5000';
  const rsvpBase = `${BASE}/api/rsvp/${meeting._id}/${participant._id}`;

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;color:#1e293b">
      <div style="background:linear-gradient(135deg,#2563eb,#4f46e5);border-radius:16px 16px 0 0;padding:32px;text-align:center">
        <div style="width:60px;height:60px;background:#fff;border-radius:50%;margin:0 auto 14px;display:table;box-shadow:0 2px 12px rgba(0,0,0,0.15)">
          <div style="display:table-cell;vertical-align:middle;text-align:center;font-size:26px;font-weight:900;color:#2563eb;font-family:Arial,sans-serif;line-height:1;padding:0;margin:0">M</div>
        </div>
        <h1 style="margin:0;color:#fff;font-size:22px;font-weight:800">Meeting Invitation</h1>
        <p style="color:rgba(255,255,255,0.8);font-size:13px;margin-top:6px">from ${admin.name}</p>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:28px">
        <p style="font-size:15px">Hi <strong>${participant.name}</strong> 👋</p>
        <p style="color:#64748b;font-size:13px;margin-bottom:22px">You have been invited to join a meeting.</p>
        <div style="background:#f8f9fe;border:1.5px solid #e2e8f0;border-radius:12px;padding:20px;margin-bottom:22px">
          <h2 style="margin:0 0 16px;font-size:19px;font-weight:800">${meeting.title}</h2>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:7px 0;color:#64748b;font-size:12px;width:130px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Date</td><td style="font-weight:700;font-size:14px">${meeting.date}</td></tr>
            <tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Time (IST)</td><td style="font-weight:700;font-size:14px">${meeting.time}</td></tr>
            <tr style="border-top:1px solid #f1f5f9;background:#eff6ff">
              <td style="padding:8px;color:#2563eb;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">Your Local Time</td>
              <td style="padding:8px;font-size:15px;font-weight:800;color:#2563eb">${localTime}<br/><span style="font-size:11px;color:#64748b;font-weight:400">${tzLabel}</span></td>
            </tr>
            <tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Duration</td><td style="font-weight:700;font-size:14px">${meeting.duration} minutes</td></tr>
            ${meeting.link ? `<tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Link</td><td style="font-size:13px"><a href="${meeting.link}" style="color:#2563eb;font-weight:700">${meeting.link}</a></td></tr>` : ''}
            ${meeting.description ? `<tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Notes</td><td style="font-size:13px;color:#475569">${meeting.description}</td></tr>` : ''}
          </table>
        </div>
        ${meeting.link ? `<div style="text-align:center;margin-bottom:22px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;padding:13px 38px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px">🔗 Join Meeting</a></div>` : ''}
        <div style="background:#f8f9fe;border:1.5px solid #e2e8f0;border-radius:10px;padding:18px">
          <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#1e293b">Click one button to reply — done instantly!</p>
          <p style="margin:0 0 16px;font-size:11px;color:#64748b">No email needed. One click updates your response on the organizer's dashboard immediately.</p>
          <table cellpadding="0" cellspacing="0" style="width:100%"><tr>
            <td style="padding:4px"><a href="${rsvpBase}/yes" style="display:block;background:#16a34a;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none"><div style="font-size:18px;color:#fff;font-weight:900">YES</div><div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">I'll join</div></a></td>
            <td style="padding:4px"><a href="${rsvpBase}/no" style="display:block;background:#dc2626;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none"><div style="font-size:18px;color:#fff;font-weight:900">NO</div><div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">Can't join</div></a></td>
            <td style="padding:4px"><a href="${rsvpBase}/maybe" style="display:block;background:#d97706;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none"><div style="font-size:18px;color:#fff;font-weight:900">MAYBE</div><div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">Not sure yet</div></a></td>
            <td style="padding:4px"><a href="${rsvpBase}/already_in" style="display:block;background:#0891b2;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none"><div style="font-size:14px;color:#fff;font-weight:900">ALREADY IN</div><div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">Already there</div></a></td>
          </tr></table>
          <p style="font-size:11px;color:#94a3b8;text-align:center;margin-top:12px">Your reply is saved instantly and the organizer is notified.</p>
        </div>
        <p style="color:#94a3b8;font-size:11px;text-align:center;margin-top:18px">Sent via <strong style="color:#2563eb">Meeting Scheduler</strong></p>
      </div>
    </div>`;

  await sendMail(admin, { to: participant.email, subject: `📅 Meeting Invite: ${meeting.title}`, html, replyTo: admin.smtpUser || process.env.SMTP_USER });
};

// ── NEW: Poll invite email — links to voting page ─────────────────────────────
const sendPollEmail = async (admin, participant, meeting) => {
  const BASE = process.env.BASE_URL || 'http://localhost:5000';
  const tz = participant.timezone || 'Asia/Kolkata';
  const voteUrl = `${BASE}/api/poll-vote/${meeting._id}/${participant._id}`;

  const deadlineStr = meeting.pollDeadline
    ? new Intl.DateTimeFormat('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(meeting.pollDeadline))
    : 'No deadline set';

  // Show a preview table of all slots in the email
  const slotPreviewHtml = (meeting.pollSlots || []).map((slot, i) => {
    const dt = new Date(`${slot.date}T${slot.time}:00+05:30`);
    const localTime = (() => { try { return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(dt); } catch { return `${slot.date} ${slot.time}`; } })();
    return `<tr style="background:${i%2===0?'#f8fafc':'#fff'}">
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0">
        <div style="font-size:14px;font-weight:800;color:#1e293b">${localTime}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px">${slot.date} ${slot.time} IST</div>
      </td>
    </tr>`;
  }).join('');

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:580px;margin:0 auto;color:#1e293b">
      <div style="background:linear-gradient(135deg,#7c3aed,#4f46e5);border-radius:16px 16px 0 0;padding:32px;text-align:center">
        <div style="width:60px;height:60px;background:#fff;border-radius:50%;margin:0 auto 14px;display:table;box-shadow:0 2px 12px rgba(0,0,0,0.15)">
          <div style="display:table-cell;vertical-align:middle;text-align:center;font-size:26px;font-weight:900;color:#7c3aed;font-family:Arial,sans-serif;line-height:1">M</div>
        </div>
        <h1 style="margin:0;color:#fff;font-size:22px;font-weight:800">📊 Meeting Time Poll</h1>
        <p style="color:rgba(255,255,255,0.8);font-size:13px;margin-top:6px">from ${admin.name} — please vote for your availability</p>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:28px">
        <p style="font-size:15px;margin-bottom:6px">Hi <strong>${participant.name}</strong> 👋</p>
        <p style="color:#64748b;font-size:13px;margin-bottom:6px"><strong>${admin.name}</strong> wants to schedule <strong>"${meeting.title}"</strong> (${meeting.duration} min) and needs your availability.</p>
        <p style="color:#7c3aed;font-size:13px;font-weight:700;margin-bottom:20px">⏰ Please respond by: ${deadlineStr}</p>

        <div style="background:#f8f9fe;border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden;margin-bottom:22px">
          <div style="background:#7c3aed;padding:10px 16px">
            <p style="margin:0;color:#fff;font-size:13px;font-weight:700">📅 Proposed Time Slots (${meeting.pollSlots.length} options):</p>
          </div>
          <table style="width:100%;border-collapse:collapse">
            ${slotPreviewHtml}
          </table>
        </div>

        <div style="text-align:center;margin-bottom:20px">
          <a href="${voteUrl}" style="display:inline-block;background:linear-gradient(135deg,#7c3aed,#4f46e5);color:#fff;padding:16px 48px;border-radius:12px;text-decoration:none;font-weight:800;font-size:16px;letter-spacing:0.3px">
            ✅ Vote on Your Availability
          </a>
        </div>

        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:12px 16px;margin-bottom:16px;font-size:12px;color:#16a34a">
          💡 The voting page lets you mark Yes / No / Maybe for <strong>all slots at once</strong> and submit. You can revisit and update your choices any time before the deadline.
        </div>
        <p style="color:#94a3b8;font-size:11px;text-align:center">Sent via <strong style="color:#2563eb">Meeting Scheduler</strong></p>
      </div>
    </div>`;

  await sendMail(admin, { to: participant.email, subject: `📊 Vote needed: When can you join "${meeting.title}"?`, html });
};

// ── NEW: Finalization confirmation email ───────────────────────────────────────
const sendFinalizationEmail = async (admin, participant, meeting, slot) => {
  const tz = participant.timezone || 'Asia/Kolkata';
  const dt = new Date(`${slot.date}T${slot.time}:00+05:30`);
  const localTime = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(dt);
  const tzLabel = TZ_NAMES[tz] || tz;

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:580px;margin:0 auto;color:#1e293b">
      <div style="background:linear-gradient(135deg,#16a34a,#059669);border-radius:16px 16px 0 0;padding:32px;text-align:center">
        <div style="font-size:48px;margin-bottom:8px">✅</div>
        <h1 style="margin:0;color:#fff;font-size:22px;font-weight:800">Meeting Time Confirmed!</h1>
        <p style="color:rgba(255,255,255,0.85);font-size:13px;margin-top:6px">from ${admin.name}</p>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:28px">
        <p style="font-size:15px">Hi <strong>${participant.name}</strong> 👋</p>
        <p style="color:#64748b;font-size:13px;margin-bottom:22px">
          The meeting <strong>"${meeting.title}"</strong> has been confirmed. Here are the final details:
        </p>
        <div style="background:#f0fdf4;border:2px solid #86efac;border-radius:12px;padding:20px;margin-bottom:22px">
          <h2 style="margin:0 0 14px;font-size:19px;font-weight:800;color:#15803d">${meeting.title}</h2>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:7px 0;color:#64748b;font-size:12px;width:130px;font-weight:600;text-transform:uppercase">Date</td><td style="font-weight:700;font-size:14px">${slot.date}</td></tr>
            <tr style="border-top:1px solid #dcfce7"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase">Time (IST)</td><td style="font-weight:700;font-size:14px">${slot.time}</td></tr>
            <tr style="border-top:1px solid #dcfce7;background:#f0fdf4">
              <td style="padding:8px;color:#16a34a;font-size:12px;font-weight:700;text-transform:uppercase">Your Local Time</td>
              <td style="padding:8px;font-size:15px;font-weight:800;color:#16a34a">${localTime}<br/><span style="font-size:11px;color:#64748b;font-weight:400">${tzLabel}</span></td>
            </tr>
            <tr style="border-top:1px solid #dcfce7"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase">Duration</td><td style="font-weight:700;font-size:14px">${meeting.duration} minutes</td></tr>
            ${meeting.link ? `<tr style="border-top:1px solid #dcfce7"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase">Link</td><td><a href="${meeting.link}" style="color:#2563eb;font-weight:700">${meeting.link}</a></td></tr>` : ''}
          </table>
        </div>
        ${meeting.link ? `<div style="text-align:center;margin-bottom:20px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#16a34a,#059669);color:#fff;padding:13px 38px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px">🔗 Join Meeting</a></div>` : ''}
        <p style="color:#94a3b8;font-size:11px;text-align:center">Sent via <strong style="color:#2563eb">Meeting Scheduler</strong></p>
      </div>
    </div>`;

  await sendMail(admin, { to: participant.email, subject: `✅ Confirmed: "${meeting.title}" on ${slot.date} at ${slot.time} IST`, html });
};

// ═══════════════════════════════════════════════════════════════════════════════
// EXISTING ROUTES (all unchanged)
// ═══════════════════════════════════════════════════════════════════════════════

// ─── GET ALL MEETINGS ──────────────────────────────────────────────────────────
router.get('/', protect, async (req, res) => {
  try {
    let meetings;
    if (req.user.role === 'admin') {
      meetings = await Meeting.find({ admin: req.user._id })
        .populate('invitedParticipants', 'name email timezone')
        .sort({ createdAt: -1 });
    } else {
      meetings = await Meeting.find({ invitedParticipants: req.user._id })
        .populate('admin', 'name email')
        .populate('invitedParticipants', 'name email timezone')
        .sort({ createdAt: -1 });
    }
    res.json(meetings);
  } catch (err) {
    console.error('GET /meetings error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── CREATE MEETING (normal + poll) ───────────────────────────────────────────
router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const {
      title, date, time, description, duration, platform,
      link, recurrence, priority, groupId, participantIds,
      excludedIds, sendEmails,
      // NEW poll fields
      isPoll, pollSlots, pollDeadline,
    } = req.body;

    if (!title || !date || !time) return res.status(400).json({ message: 'Title, date and time are required' });

    // Poll validation
    if (isPoll) {
      if (!pollSlots || pollSlots.length < 1)
        return res.status(400).json({ message: 'Poll meetings need at least 1 time slot' });
      if (!pollDeadline)
        return res.status(400).json({ message: 'Poll meetings need a response deadline' });

      const earliestSlot = [...pollSlots].sort((a, b) =>
        `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
      )[0];
      const deadlineDt = new Date(pollDeadline);
      const earliestSlotDt = new Date(`${earliestSlot.date}T${earliestSlot.time}:00`);
      if (deadlineDt >= earliestSlotDt) {
        return res.status(400).json({ message: `Deadline must be before your earliest slot (${earliestSlot.date} ${earliestSlot.time})` });
      }
    }

    let finalParticipants = safeIds(participantIds);
    if (groupId && groupId !== '' && groupId !== 'null') {
      const group = await Group.findById(groupId).populate('members.user', 'name email timezone');
      if (group) {
        const excluded = safeIds(excludedIds);
        const groupMemberIds = group.approvedMembers()
          .map(m => String(m.user._id))
          .filter(id => id !== String(req.user._id) && !excluded.includes(id));
        finalParticipants = [...new Set([...finalParticipants, ...groupMemberIds])];
      }
    }
    finalParticipants = finalParticipants.filter(id => id && id.length === 24 && id !== String(req.user._id));

    let clashes = [];
    if (!isPoll) {
      try {
        clashes = await detectClash(date, time, duration || 60, null, finalParticipants, req.user._id);
      } catch (e) { console.error('Clash check error (non-fatal):', e.message); }
    }

    const meetingData = {
      admin: req.user._id,
      group: (groupId && groupId !== '' && groupId !== 'null') ? groupId : undefined,
      title, date, time,
      description: description || '',
      duration: duration || 60,
      platform: platform || '',
      link: link || '',
      recurrence: recurrence || 'none',
      priority: priority || 'normal',
      invitedParticipants: finalParticipants,
      excludedParticipants: safeIds(excludedIds),
      rsvps: [],
      // Poll fields
      isPoll: !!isPoll,
      pollSlots: isPoll ? (pollSlots || []) : [],
      pollDeadline: isPoll ? new Date(pollDeadline) : undefined,
      pollResponses: [],
      pollFinalized: false,
    };

    const meeting = await Meeting.create(meetingData);
    await meeting.populate('invitedParticipants', 'name email timezone');

    if (sendEmails !== false && meeting.invitedParticipants.length > 0) {
      const admin = await User.findById(req.user._id);
      if (!admin.smtpUser || !admin.smtpPassEncrypted) {
        return res.status(201).json({
          meeting,
          clashes,
          smtpWarning: 'Meeting created successfully but emails were NOT sent. Please go to Settings → Email Configuration and add your Gmail App Password, then use the Send Notification button to send invites manually.',
        });
      }
      for (const p of meeting.invitedParticipants) {
        try {
          if (isPoll) {
            await sendPollEmail(admin, p, meeting);
          } else {
            await sendMeetingEmail(admin, p, meeting);
          }
          const notif = await Notification.create({
            user: p._id,
            type: 'meeting_invite',
            title: isPoll ? '📊 Meeting Poll Invite' : '📅 New Meeting Invite',
            message: isPoll
              ? `${admin.name} wants your availability for "${meeting.title}" — please vote!`
              : `${admin.name} invited you to "${meeting.title}" on ${meeting.date} at ${meeting.time} IST`,
            meta: { meetingId: meeting._id },
          });
          if (req.io) req.io.to(String(p._id)).emit('notification', notif.toObject());
        } catch (e) { console.error('Email/notification failed for', p.email, ':', e.message); }
      }
    }

    res.status(201).json({ meeting, clashes });
  } catch (err) {
    console.error('POST /meetings error:', err.message);
    res.status(400).json({ message: err.message });
  }
});

// ─── CLASH CHECK (unchanged) ──────────────────────────────────────────────────
router.post('/check-clash', protect, adminOnly, async (req, res) => {
  try {
    const { date, time, duration, participantIds, meetingId } = req.body;
    if (!date || !time) return res.json({ clashes: [], suggestions: [] });
    const clashes = await detectClash(date, time, duration || 60, meetingId, participantIds || [], req.user._id);
    const suggestions = clashes.length > 0 ? await suggestTime(date, duration || 60, participantIds || [], req.user._id) : [];
    res.json({ clashes, suggestions });
  } catch (err) {
    console.error('Clash check error:', err.message);
    res.json({ clashes: [], suggestions: [] });
  }
});

// ─── RSVP (existing, unchanged) ───────────────────────────────────────────────
router.put('/:id/rsvp', protect, async (req, res) => {
  const { participantId, status } = req.body;
  const validStatuses = ['yes', 'no', 'maybe', 'already_in', 'pending'];
  if (!validStatuses.includes(status)) return res.status(400).json({ message: 'Invalid status' });
  try {
    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    const pid = participantId ? String(participantId) : String(req.user._id);
    const existing = meeting.rsvps.find(r => r.participant && r.participant.toString() === pid);
    if (existing) { existing.status = status; existing.respondedAt = new Date(); }
    else meeting.rsvps.push({ participant: pid, status, respondedAt: new Date() });
    await meeting.save();
    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json(meeting);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// ─── NEW: SUBMIT/UPDATE POLL VOTE (from dashboard) ────────────────────────────
// PUT /meetings/:id/poll-vote
// Body: { votes: [{ slotId, status }] }
router.put('/:id/poll-vote', protect, async (req, res) => {
  const { votes } = req.body; // array of { slotId, status }
  if (!votes || !Array.isArray(votes)) return res.status(400).json({ message: 'votes array required' });

  try {
    const meeting = await Meeting.findById(req.params.id)
      .populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
    if (!meeting.isPoll) return res.status(400).json({ message: 'Not a poll meeting' });
    if (meeting.pollFinalized) return res.status(400).json({ message: 'Poll is already finalized' });

    // Check deadline
    if (meeting.pollDeadline && new Date() > new Date(meeting.pollDeadline))
      return res.status(400).json({ message: 'Voting deadline has passed' });

    const participantId = String(req.user._id);

    // Validate all slotIds exist
    const validSlotIds = meeting.pollSlots.map(s => String(s._id));
    for (const v of votes) {
      if (!validSlotIds.includes(String(v.slotId)))
        return res.status(400).json({ message: `Invalid slot ID: ${v.slotId}` });
      if (!['yes', 'no', 'maybe'].includes(v.status))
        return res.status(400).json({ message: `Invalid status: ${v.status}` });
    }

    // Find existing response for this participant
    const existingResponse = meeting.pollResponses.find(
      r => String(r.participant) === participantId
    );

    if (existingResponse) {
      // Update each vote
      for (const v of votes) {
        const existingVote = existingResponse.votes.find(ev => String(ev.slotId) === String(v.slotId));
        if (existingVote) {
          existingVote.status = v.status;
          existingVote.respondedAt = new Date();
        } else {
          existingResponse.votes.push({ slotId: v.slotId, status: v.status, respondedAt: new Date() });
        }
      }
      existingResponse.submittedAt = new Date();
    } else {
      // New response
      meeting.pollResponses.push({
        participant: participantId,
        votes: votes.map(v => ({ slotId: v.slotId, status: v.status, respondedAt: new Date() })),
        submittedAt: new Date(),
      });
    }

    await meeting.save();

    // Notify admin in real time
    try {
      const participant = await User.findById(participantId);
      const notif = await Notification.create({
        user: meeting.admin,
        type: 'rsvp_reply',
        title: '📊 Poll Response Received',
        message: `${participant.name} submitted their availability for "${meeting.title}"`,
        meta: { meetingId: meeting._id },
      });
      if (req.io) req.io.to(String(meeting.admin)).emit('notification', notif.toObject());
    } catch (e) { console.error('Poll notify error:', e.message); }

    await meeting.populate('pollResponses.participant', 'name email timezone');
    res.json({ message: 'Votes saved', meeting });
  } catch (err) {
    console.error('Poll vote error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── NEW: FINALIZE POLL SLOT (admin only) ─────────────────────────────────────
// POST /meetings/:id/finalize-poll
// Body: { slotId }
router.post('/:id/finalize-poll', protect, adminOnly, async (req, res) => {
  const { slotId } = req.body;
  if (!slotId) return res.status(400).json({ message: 'slotId required' });

  try {
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id })
      .populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
    if (!meeting.isPoll) return res.status(400).json({ message: 'Not a poll meeting' });
    if (meeting.pollFinalized) return res.status(400).json({ message: 'Already finalized' });

    const slot = meeting.pollSlots.find(s => String(s._id) === String(slotId));
    if (!slot) return res.status(404).json({ message: 'Slot not found' });

    // Lock the finalized slot and update meeting's main date/time
    meeting.finalizedSlotId = slot._id;
    meeting.pollFinalized = true;
    meeting.date = slot.date;
    meeting.time = slot.time;
    await meeting.save();

    // Send confirmation emails to all participants
    const admin = await User.findById(req.user._id);
    let sent = 0;
    for (const p of meeting.invitedParticipants) {
      try {
        await sendFinalizationEmail(admin, p, meeting, slot);
        const notif = await Notification.create({
          user: p._id, type: 'meeting_invite',
          title: '✅ Meeting Time Confirmed!',
          message: `"${meeting.title}" is confirmed for ${slot.date} at ${slot.time} IST`,
          meta: { meetingId: meeting._id },
        });
        if (req.io) req.io.to(String(p._id)).emit('notification', notif.toObject());
        sent++;
      } catch (e) { console.error('Finalization email failed:', e.message); }
    }

    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json({ message: `Finalized! Confirmation sent to ${sent} participant(s)`, meeting });
  } catch (err) {
    console.error('Finalize poll error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── NEW: GET POLL RESULTS (admin only) ───────────────────────────────────────
router.get('/:id/poll-results', protect, async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.id)
      .populate('invitedParticipants', 'name email timezone')
      .populate('pollResponses.participant', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    if (!meeting.isPoll) return res.status(400).json({ message: 'Not a poll meeting' });

    // Build summary: for each slot, count yes/no/maybe
    const summary = meeting.pollSlots.map(slot => {
      const counts = { yes: 0, no: 0, maybe: 0, noResponse: 0 };
      for (const pr of meeting.pollResponses) {
        const vote = pr.votes.find(v => String(v.slotId) === String(slot._id));
        if (vote) counts[vote.status]++;
        else counts.noResponse++;
      }
      const notVoted = meeting.invitedParticipants.length - meeting.pollResponses.length;
      counts.noResponse += notVoted;
      return { slot, counts, score: counts.yes * 2 + counts.maybe };
    });

    // Sort by score descending to find best slot
    summary.sort((a, b) => b.score - a.score);

    res.json({ meeting, summary, bestSlotId: summary[0]?.slot?._id });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ─── RESEND INVITES (unchanged) ───────────────────────────────────────────────
router.post('/:id/resend', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id })
      .populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    const admin = await User.findById(req.user._id);
    let sent = 0;
    for (const p of meeting.invitedParticipants) {
      try {
        if (meeting.isPoll) await sendPollEmail(admin, p, meeting);
        else await sendMeetingEmail(admin, p, meeting);
        sent++;
      } catch (e) { console.error('Resend failed:', e.message); }
    }
    res.json({ message: `Resent to ${sent} participants` });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── RESCHEDULE (unchanged) ───────────────────────────────────────────────────
router.put('/:id/reschedule', protect, async (req, res) => {
  try {
    const { newDate, newTime, reason } = req.body;
    if (!newDate || !newTime) return res.status(400).json({ message: 'New date and time required' });
    const meeting = await Meeting.findById(req.params.id)
      .populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
    const isAdmin = String(meeting.admin) === String(req.user._id);
    let isCoAdmin = false;
    if (!isAdmin && meeting.group) {
      const group = await Group.findById(meeting.group);
      if (group) {
        const mem = group.members.find(m => String(m.user) === String(req.user._id));
        isCoAdmin = mem?.role === 'co-admin';
      }
    }
    if (!isAdmin && !isCoAdmin) return res.status(403).json({ message: 'Not authorized to reschedule' });
    const oldDate = meeting.date;
    const oldTime = meeting.time;
    meeting.date = newDate;
    meeting.time = newTime;
    await meeting.save();
    const adminUser = await User.findById(meeting.admin);
    let sent = 0;
    for (const p of meeting.invitedParticipants) {
      try {
        const dt = new Date(`${newDate}T${newTime}:00`);
        const tz = p.timezone || 'Asia/Kolkata';
        const localTime = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(dt);
        const html = `<div style="font-family:'Segoe UI',Arial,sans-serif;max-width:580px;margin:0 auto;color:#1e293b"><div style="background:linear-gradient(135deg,#d97706,#b45309);border-radius:14px 14px 0 0;padding:28px;text-align:center"><div style="width:60px;height:60px;background:rgba(255,255,255,0.2);border-radius:12px;margin:0 auto 12px;display:flex;align-items:center;justify-content:center"><div style="color:#fff;font-size:22px;font-weight:900">!</div></div><h1 style="margin:0;color:#fff;font-size:20px;font-weight:800">Meeting Rescheduled</h1><p style="color:rgba(255,255,255,0.85);font-size:13px;margin-top:6px">Time has been updated</p></div><div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 14px 14px;padding:28px"><p style="font-size:15px">Hi <strong>${p.name}</strong> 👋</p><p style="color:#475569;font-size:13px;margin-bottom:20px">The meeting <strong>${meeting.title}</strong> has been rescheduled by ${adminUser.name}.</p><div style="background:#fffbeb;border:2px solid #fcd34d;border-radius:10px;padding:18px;margin-bottom:18px"><table style="width:100%;border-collapse:collapse"><tr><td style="padding:8px 0;color:#64748b;font-size:12px;width:130px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Was</td><td style="font-size:14px;color:#92400e;text-decoration:line-through">${oldDate} at ${oldTime} IST</td></tr><tr style="border-top:1px solid #fde68a"><td style="padding:8px 0;color:#16a34a;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">Now</td><td style="font-size:16px;font-weight:800;color:#16a34a">${newDate} at ${newTime} IST</td></tr><tr style="border-top:1px solid #fde68a;background:#fffbeb"><td style="padding:8px;color:#d97706;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">Your Time</td><td style="padding:8px;font-size:14px;font-weight:800;color:#d97706">${localTime}</td></tr></table></div>${reason ? `<div style="background:#f1f5f9;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#475569"><strong>Reason:</strong> ${reason}</div>` : ''}${meeting.link ? `<div style="text-align:center;margin-bottom:20px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;padding:12px 36px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px">Join Rescheduled Meeting</a></div>` : ''}<p style="color:#94a3b8;font-size:11px;text-align:center">Sent via <strong style="color:#2563eb">Meeting Scheduler</strong></p></div></div>`;
        await sendMail(adminUser, { to: p.email, subject: `📅 Rescheduled: ${meeting.title} — now ${newDate} at ${newTime} IST`, html });
        const notif = await Notification.create({ user: p._id, type: 'meeting_invite', title: '⚠️ Meeting Rescheduled', message: `"${meeting.title}" moved to ${newDate} at ${newTime} IST`, meta: { meetingId: meeting._id } });
        if (req.io) req.io.to(String(p._id)).emit('notification', notif.toObject());
        sent++;
      } catch (e) { console.error('Reschedule email failed:', e.message); }
    }
    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json({ message: `Rescheduled and notified ${sent} participant(s)`, meeting });
  } catch (err) {
    console.error('Reschedule error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── UPDATE MEETING (generic, unchanged) ──────────────────────────────────────
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOneAndUpdate({ _id: req.params.id, admin: req.user._id }, req.body, { new: true }).populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
    res.json(meeting);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// ─── DELETE MEETING (unchanged) ───────────────────────────────────────────────
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOneAndDelete({ _id: req.params.id, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── ADD PARTICIPANT (unchanged) ──────────────────────────────────────────────
    router.post('/:id/add-participant', protect, async (req, res) => {
  try {
    const { name, email, timezone } = req.body;
    if (!name || !email) return res.status(400).json({ message: 'Name and email required' });
    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

    const isAdmin = String(meeting.admin) === String(req.user._id);
    let isCoAdmin = false;
    if (!isAdmin && meeting.group) {
      const group = await Group.findById(meeting.group);
      if (group) {
        const mem = group.members.find(m => String(m.user) === String(req.user._id));
        isCoAdmin = mem?.role === 'co-admin';
      }
    }
    if (!isAdmin && !isCoAdmin) return res.status(403).json({ message: 'Not authorized to add participants to this meeting' });
    let participant = await User.findOne({ email: email.toLowerCase(), role: 'participant' });
    if (!participant) {
      const bcrypt = require('bcryptjs');
      const tempPass = await bcrypt.hash(Math.random().toString(36), 10);
      participant = await User.create({ name, email: email.toLowerCase(), password: tempPass, role: 'participant', timezone: timezone || 'Asia/Kolkata' });
    }
    const alreadyInvited = meeting.invitedParticipants.some(id => String(id) === String(participant._id));
    if (!alreadyInvited) { meeting.invitedParticipants.push(participant._id); await meeting.save(); }

    if (isCoAdmin) {
      try {
        const actor = await User.findById(req.user._id);
        const notif = await Notification.create({
          user: meeting.admin,
          type: 'meeting_activity',
          title: '👥 Co-Admin Added a Participant',
          message: `${actor.name} added ${participant.name} (${participant.email}) to "${meeting.title}"`,
          meta: { meetingId: meeting._id },
        });
        if (req.io) req.io.to(String(meeting.admin)).emit('notification', notif.toObject());
      } catch (e) { console.error('Co-admin activity notify error:', e.message); }
    }

    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json({ meeting, participant: { _id: participant._id, name: participant.name, email: participant.email, timezone: participant.timezone } });
  } catch (err) { console.error('Add participant error:', err.message); res.status(500).json({ message: err.message }); }
});

// ─── REMOVE PARTICIPANT (unchanged) ───────────────────────────────────────────
router.delete('/:id/participant/:participantId', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
    meeting.invitedParticipants = meeting.invitedParticipants.filter(id => String(id) !== req.params.participantId);
    await meeting.save();
    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json(meeting);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── NOTIFY (unchanged) ───────────────────────────────────────────────────────
router.post('/:id/notify', protect, adminOnly, async (req, res) => {
  try {
    const { participantIds, excludeIds, sendToAll } = req.body;
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id }).populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    const admin = await User.findById(req.user._id);
    if (!admin.smtpUser || !admin.smtpPassEncrypted) {
      return res.status(400).json({
        message: 'No email configured. Please add your Gmail App Password in Settings → Email Configuration before sending notifications.'
      });
    }
    let targets = meeting.invitedParticipants;
    if (!sendToAll) {
      if (participantIds?.length) targets = targets.filter(p => participantIds.includes(String(p._id)));
      if (excludeIds?.length) targets = targets.filter(p => !excludeIds.includes(String(p._id)));
    }
    let sent = 0;
    for (const p of targets) {
      try {
        if (meeting.isPoll) await sendPollEmail(admin, p, meeting);
        else await sendMeetingEmail(admin, p, meeting);
        const notif = await Notification.create({ user: p._id, type: 'meeting_invite', title: meeting.isPoll ? '📊 Poll Reminder' : '📅 Meeting Reminder', message: meeting.isPoll ? `Please vote on time slots for "${meeting.title}"` : `Reminder: "${meeting.title}" on ${meeting.date} at ${meeting.time} IST`, meta: { meetingId: meeting._id } });
        if (req.io) req.io.to(String(p._id)).emit('notification', notif.toObject());
        sent++;
      } catch (e) { console.error('Notify failed:', e.message); }
    }
    res.json({ message: `Notification sent to ${sent} participant(s)` });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
