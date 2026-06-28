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

// Safely convert any value to string, filter out null/undefined/invalid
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

  const query = {
    date,
    $or: [
      { admin: { $in: allIds } },
      { invitedParticipants: { $in: allIds } },
    ],
  };
  if (excludeMeetingId) query._id = { $ne: excludeMeetingId };

  const existing = await Meeting.find(query);
  const clashes = [];
  for (const m of existing) {
    const mStart = new Date(`${m.date}T${m.time}:00`);
    const mEnd = new Date(mStart.getTime() + m.duration * 60000);
    if (newStart < mEnd && newEnd > mStart) {
      clashes.push({ id: m._id, title: m.title, date: m.date, time: m.time, duration: m.duration });
    }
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
      if (end <= 22 * 60 && !busySlots.some(b => start < b.end && end > b.start)) {
        slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
      }
    }
  }
  return slots.slice(0, 5);
};

const sendMeetingEmail = async (admin, participant, meeting) => {
  const dt = new Date(`${meeting.date}T${meeting.time}:00`);
  const tz = participant.timezone || 'Asia/Kolkata';
  const localTime = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(dt);
  const tzLabel = TZ_NAMES[tz] || tz;

  // RSVP URLs — direct click, no email compose needed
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
            <tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Platform</td><td style="font-weight:700;font-size:14px">${meeting.platform}</td></tr>
            ${meeting.link ? `<tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Link</td><td style="font-size:13px"><a href="${meeting.link}" style="color:#2563eb;font-weight:700">${meeting.link}</a></td></tr>` : ''}
            ${meeting.description ? `<tr style="border-top:1px solid #f1f5f9"><td style="padding:7px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Notes</td><td style="font-size:13px;color:#475569">${meeting.description}</td></tr>` : ''}
          </table>
        </div>
        ${meeting.link ? `<div style="text-align:center;margin-bottom:22px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;padding:13px 38px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px">🔗 Join Meeting</a></div>` : ''}
        <div style="background:#f8f9fe;border:1.5px solid #e2e8f0;border-radius:10px;padding:18px">
          <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#1e293b">Click one button to reply — done instantly!</p>
          <p style="margin:0 0 16px;font-size:11px;color:#64748b">No email needed. One click updates your response on the organizer's dashboard immediately.</p>
          <table cellpadding="0" cellspacing="0" style="width:100%"><tr>
            <td style="padding:4px">
              <a href="${rsvpBase}/yes"
                 style="display:block;background:#16a34a;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none">
                <div style="font-size:18px;color:#fff;font-weight:900">YES</div>
                <div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">I'll join</div>
              </a>
            </td>
            <td style="padding:4px">
              <a href="${rsvpBase}/no"
                 style="display:block;background:#dc2626;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none">
                <div style="font-size:18px;color:#fff;font-weight:900">NO</div>
                <div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">Can't join</div>
              </a>
            </td>
            <td style="padding:4px">
              <a href="${rsvpBase}/maybe"
                 style="display:block;background:#d97706;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none">
                <div style="font-size:18px;color:#fff;font-weight:900">MAYBE</div>
                <div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">Not sure yet</div>
              </a>
            </td>
            <td style="padding:4px">
              <a href="${rsvpBase}/already_in"
                 style="display:block;background:#0891b2;border-radius:8px;padding:14px 6px;text-align:center;text-decoration:none">
                <div style="font-size:14px;color:#fff;font-weight:900">ALREADY IN</div>
                <div style="font-size:11px;font-weight:600;color:rgba(255,255,255,0.85);margin-top:3px">Already there</div>
              </a>
            </td>
          </tr></table>
          <p style="font-size:11px;color:#94a3b8;text-align:center;margin-top:12px">
            Your reply is saved instantly and the organizer is notified.
          </p>
        </div>
        <p style="color:#94a3b8;font-size:11px;text-align:center;margin-top:18px">Sent via <strong style="color:#2563eb">Meeting Scheduler</strong></p>
      </div>
    </div>`;

  await sendMail(admin, {
    to: participant.email,
    subject: `📅 Meeting Invite: ${meeting.title}`,
    html,
    replyTo: admin.smtpUser || process.env.SMTP_USER,
  });
};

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

// ─── CREATE MEETING ───────────────────────────────────────────────────────────
router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const {
      title, date, time, description, duration, platform,
      link, recurrence, priority, groupId, participantIds,
      excludedIds, sendEmails,
    } = req.body;

    if (!title || !date || !time) {
      return res.status(400).json({ message: 'Title, date and time are required' });
    }

    // Build final participant list — clean all IDs first
    let finalParticipants = safeIds(participantIds);

    // Auto-include group members if a group is selected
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

    // Final safety filter — remove any remaining bad values
    finalParticipants = finalParticipants.filter(id => id && id.length === 24 && id !== String(req.user._id));

    // Clash detection (non-blocking — still creates meeting)
    let clashes = [];
    try {
      clashes = await detectClash(date, time, duration || 60, null, finalParticipants, req.user._id);
    } catch (e) {
      console.error('Clash check error (non-fatal):', e.message);
    }

    const meeting = await Meeting.create({
      admin: req.user._id,
      group: (groupId && groupId !== '' && groupId !== 'null') ? groupId : undefined,
      title, date, time,
      description: description || '',
      duration: duration || 60,
      platform: platform || 'Zoom',
      link: link || '',
      recurrence: recurrence || 'none',
      priority: priority || 'normal',
      invitedParticipants: finalParticipants,
      excludedParticipants: safeIds(excludedIds),
      rsvps: [],
    });

    await meeting.populate('invitedParticipants', 'name email timezone');

    // Send emails if requested and participants exist
    if (sendEmails !== false && meeting.invitedParticipants.length > 0) {
      const admin = await User.findById(req.user._id);
      for (const p of meeting.invitedParticipants) {
        try {
          await sendMeetingEmail(admin, p, meeting);
          const notif = await Notification.create({
            user: p._id,
            type: 'meeting_invite',
            title: '📅 New Meeting Invite',
            message: `${admin.name} invited you to "${meeting.title}" on ${meeting.date} at ${meeting.time} IST`,
            meta: { meetingId: meeting._id },
          });
          if (req.io) req.io.to(String(p._id)).emit('notification', notif.toObject());
        } catch (e) {
          console.error('Email/notification failed for', p.email, ':', e.message);
        }
      }
    }

    res.status(201).json({ meeting, clashes });
  } catch (err) {
    console.error('POST /meetings error:', err.message);
    res.status(400).json({ message: err.message });
  }
});

// ─── CLASH CHECK ──────────────────────────────────────────────────────────────
router.post('/check-clash', protect, adminOnly, async (req, res) => {
  try {
    const { date, time, duration, participantIds, meetingId } = req.body;
    if (!date || !time) return res.json({ clashes: [], suggestions: [] });

    const clashes = await detectClash(date, time, duration || 60, meetingId, participantIds || [], req.user._id);
    const suggestions = clashes.length > 0
      ? await suggestTime(date, duration || 60, participantIds || [], req.user._id)
      : [];
    res.json({ clashes, suggestions });
  } catch (err) {
    console.error('Clash check error:', err.message);
    res.json({ clashes: [], suggestions: [] }); // non-fatal
  }
});

// ─── UPDATE MEETING ────────────────────────────────────────────────────────────
// ─── RSVP ────────────────────────────────────────────────────────────────────
router.put('/:id/rsvp', protect, async (req, res) => {
  const { participantId, status } = req.body;
  const validStatuses = ['yes', 'no', 'maybe', 'already_in', 'pending'];
  if (!validStatuses.includes(status)) return res.status(400).json({ message: 'Invalid status' });

  try {
    const meeting = await Meeting.findById(req.params.id);
    if (!meeting) return res.status(404).json({ message: 'Not found' });

    const pid = participantId ? String(participantId) : String(req.user._id);
    const existing = meeting.rsvps.find(r => r.participant && r.participant.toString() === pid);
    if (existing) {
      existing.status = status;
      existing.respondedAt = new Date();
    } else {
      meeting.rsvps.push({ participant: pid, status, respondedAt: new Date() });
    }
    await meeting.save();
    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json(meeting);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// ─── RESEND INVITES ───────────────────────────────────────────────────────────
router.post('/:id/resend', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id })
      .populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    const admin = await User.findById(req.user._id);
    let sent = 0;
    for (const p of meeting.invitedParticipants) {
      try { await sendMeetingEmail(admin, p, meeting); sent++; } catch (e) { console.error('Resend failed:', e.message); }
    }
    res.json({ message: `Resent to ${sent} participants` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});


// ─── RESCHEDULE MEETING ────────────────────────────────────────────────────────
router.put('/:id/reschedule', protect, async (req, res) => {
  try {
    const { newDate, newTime, reason } = req.body;
    if (!newDate || !newTime) return res.status(400).json({ message: 'New date and time required' });

    // Admin or co-admin of the group can reschedule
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

    // Send reschedule notification to all participants
    const adminUser = await User.findById(meeting.admin);
    let sent = 0;
    for (const p of meeting.invitedParticipants) {
      try {
        const dt = new Date(`${newDate}T${newTime}:00`);
        const tz = p.timezone || 'Asia/Kolkata';
        const localTime = new Intl.DateTimeFormat('en-US', {
          timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
          weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
        }).format(dt);

        const html = `
          <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:580px;margin:0 auto;color:#1e293b">
            <div style="background:linear-gradient(135deg,#d97706,#b45309);border-radius:14px 14px 0 0;padding:28px;text-align:center">
              <div style="width:60px;height:60px;background:rgba(255,255,255,0.2);border-radius:12px;margin:0 auto 12px;display:flex;align-items:center;justify-content:center">
                <div style="color:#fff;font-size:22px;font-weight:900">!</div>
              </div>
              <h1 style="margin:0;color:#fff;font-size:20px;font-weight:800">Meeting Rescheduled</h1>
              <p style="color:rgba(255,255,255,0.85);font-size:13px;margin-top:6px">Time has been updated</p>
            </div>
            <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 14px 14px;padding:28px">
              <p style="font-size:15px">Hi <strong>${p.name}</strong> 👋</p>
              <p style="color:#475569;font-size:13px;margin-bottom:20px">
                The meeting <strong>${meeting.title}</strong> has been rescheduled by ${adminUser.name}.
              </p>
              <div style="background:#fffbeb;border:2px solid #fcd34d;border-radius:10px;padding:18px;margin-bottom:18px">
                <table style="width:100%;border-collapse:collapse">
                  <tr>
                    <td style="padding:8px 0;color:#64748b;font-size:12px;width:130px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Was</td>
                    <td style="font-size:14px;color:#92400e;text-decoration:line-through">${oldDate} at ${oldTime} IST</td>
                  </tr>
                  <tr style="border-top:1px solid #fde68a">
                    <td style="padding:8px 0;color:#16a34a;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">Now</td>
                    <td style="font-size:16px;font-weight:800;color:#16a34a">${newDate} at ${newTime} IST</td>
                  </tr>
                  <tr style="border-top:1px solid #fde68a;background:#fffbeb">
                    <td style="padding:8px;color:#d97706;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">Your Time</td>
                    <td style="padding:8px;font-size:14px;font-weight:800;color:#d97706">${localTime}</td>
                  </tr>
                  <tr style="border-top:1px solid #fde68a">
                    <td style="padding:8px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Platform</td>
                    <td style="font-weight:700;font-size:14px">${meeting.platform}</td>
                  </tr>
                  ${meeting.link ? `<tr style="border-top:1px solid #fde68a"><td style="padding:8px 0;color:#64748b;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Link</td><td><a href="${meeting.link}" style="color:#2563eb;font-weight:700">${meeting.link}</a></td></tr>` : ''}
                </table>
              </div>
              ${reason ? `<div style="background:#f1f5f9;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#475569"><strong>Reason:</strong> ${reason}</div>` : ''}
              ${meeting.link ? `<div style="text-align:center;margin-bottom:20px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;padding:12px 36px;border-radius:8px;text-decoration:none;font-weight:700;font-size:14px">Join Rescheduled Meeting</a></div>` : ''}
              <p style="color:#94a3b8;font-size:11px;text-align:center">Sent via <strong style="color:#2563eb">Meeting Scheduler</strong></p>
            </div>
          </div>`;

        await sendMail(adminUser, {
          to: p.email,
          subject: `📅 Rescheduled: ${meeting.title} — now ${newDate} at ${newTime} IST`,
          html,
        });

        // In-app notification
        const notif = await Notification.create({
          user: p._id, type: 'meeting_invite',
          title: '⚠️ Meeting Rescheduled',
          message: `"${meeting.title}" moved to ${newDate} at ${newTime} IST`,
          meta: { meetingId: meeting._id },
        });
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

// ─── UPDATE MEETING (generic) — must be AFTER all /:id/sub-routes ────────────
// Placed here intentionally: Express matches routes top-to-bottom, so
// PUT /:id would swallow PUT /:id/reschedule if defined first.
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOneAndUpdate(
      { _id: req.params.id, admin: req.user._id },
      req.body,
      { new: true }
    ).populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });
    res.json(meeting);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// ─── DELETE MEETING ────────────────────────────────────────────────────────────
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOneAndDelete({ _id: req.params.id, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    res.json({ message: 'Deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ─── ADD MANUAL PARTICIPANT TO MEETING ────────────────────────────────────────
router.post('/:id/add-participant', protect, adminOnly, async (req, res) => {
  try {
    const { name, email, timezone } = req.body;
    if (!name || !email) return res.status(400).json({ message: 'Name and email required' });

    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

    // Find or create user account for this participant
    let participant = await User.findOne({ email: email.toLowerCase() });
    if (!participant) {
      // Create a lightweight participant account
      const bcrypt = require('bcryptjs');
      const tempPass = await bcrypt.hash(Math.random().toString(36), 10);
      participant = await User.create({
        name, email: email.toLowerCase(),
        password: tempPass,
        role: 'participant',
        timezone: timezone || 'Asia/Kolkata',
      });
    }

    // Add to meeting if not already there
    const alreadyInvited = meeting.invitedParticipants.some(
      id => String(id) === String(participant._id)
    );
    if (!alreadyInvited) {
      meeting.invitedParticipants.push(participant._id);
      await meeting.save();
    }

    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json({ meeting, participant: { _id: participant._id, name: participant.name, email: participant.email, timezone: participant.timezone } });
  } catch (err) {
    console.error('Add participant error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── REMOVE PARTICIPANT FROM MEETING ──────────────────────────────────────────
router.delete('/:id/participant/:participantId', protect, adminOnly, async (req, res) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

    meeting.invitedParticipants = meeting.invitedParticipants.filter(
      id => String(id) !== req.params.participantId
    );
    await meeting.save();
    await meeting.populate('invitedParticipants', 'name email timezone');
    res.json(meeting);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ─── SEND SELECTIVE NOTIFICATIONS ─────────────────────────────────────────────
router.post('/:id/notify', protect, adminOnly, async (req, res) => {
  try {
    const { participantIds, excludeIds, sendToAll } = req.body;
    const meeting = await Meeting.findOne({ _id: req.params.id, admin: req.user._id })
      .populate('invitedParticipants', 'name email timezone');
    if (!meeting) return res.status(404).json({ message: 'Not found' });

    const admin = await User.findById(req.user._id);
    let targets = meeting.invitedParticipants;

    if (!sendToAll) {
      if (participantIds?.length) {
        targets = targets.filter(p => participantIds.includes(String(p._id)));
      }
      if (excludeIds?.length) {
        targets = targets.filter(p => !excludeIds.includes(String(p._id)));
      }
    }

    let sent = 0;
    for (const p of targets) {
      try {
        await sendMeetingEmail(admin, p, meeting);
        const notif = await Notification.create({
          user: p._id, type: 'meeting_invite',
          title: '📅 Meeting Reminder',
          message: `Reminder: "${meeting.title}" on ${meeting.date} at ${meeting.time} IST`,
          meta: { meetingId: meeting._id },
        });
        if (req.io) req.io.to(String(p._id)).emit('notification', notif.toObject());
        sent++;
      } catch (e) { console.error('Notify failed:', e.message); }
    }
    res.json({ message: `Notification sent to ${sent} participant(s)` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
