const express = require('express');
const router = express.Router();
const Meeting = require('../models/Meeting');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const { scheduleReminder, cancelReminders } = require('../services/reminderScheduler');
const { sendMail } = require('../utils/email');
const { TZ_NAMES } = require('../utils/timezones');
const schedule = require('node-schedule');

// In-memory store for personal reminder jobs
const personalJobs = {};

function formatLabel(mins) {
  if (mins >= 1440) return `${Math.floor(mins / 1440)} day(s) before`;
  if (mins >= 60) return `${Math.floor(mins / 60)} hour(s) before`;
  return `${mins} minute(s) before`;
}

// ─── PERSONAL routes must come BEFORE generic /:meetingId to avoid route collision ─
// ─── PERSONAL: Set "Remind Me" for any meeting (admin or participant) ─────────
router.post('/personal/:meetingId', protect, async (req, res) => {
  try {
    const { minutesBefore } = req.body;
    if (!minutesBefore || minutesBefore <= 0)
      return res.status(400).json({ message: 'minutesBefore must be a positive number' });

    // Find meeting — works for both admin meetings and participant's invited meetings
    const meeting = await Meeting.findOne({
      _id: req.params.meetingId,
      $or: [
        { admin: req.user._id },
        { invitedParticipants: req.user._id },
      ],
    });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found or not accessible' });

    const meetingDt = new Date(`${meeting.date}T${meeting.time}:00`);
    const fireAt = new Date(meetingDt.getTime() - minutesBefore * 60 * 1000);

    if (fireAt <= new Date())
      return res.status(400).json({ message: 'That reminder time has already passed.' });

    const user = await User.findById(req.user._id);
    const tz = user.timezone || 'Asia/Kolkata';
    const label = formatLabel(minutesBefore);

    // Cancel any existing personal reminder for this user + meeting
    const jobKey = `personal_${req.user._id}_${req.params.meetingId}`;
    if (personalJobs[jobKey]) { personalJobs[jobKey].cancel(); }

    // Schedule the personal reminder
    personalJobs[jobKey] = schedule.scheduleJob(fireAt, async () => {
      try {
        const localTime = new Intl.DateTimeFormat('en-US', {
          timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
          weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
        }).format(meetingDt);

        const tzLabel = TZ_NAMES[tz] || tz;

        const html = `
          <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;color:#1e293b">
            <div style="background:linear-gradient(135deg,#f59e0b,#d97706);border-radius:16px 16px 0 0;padding:28px;text-align:center">
              <div style="font-size:40px">⏰</div>
              <h1 style="margin:10px 0 0;color:#fff;font-size:22px;font-weight:800">Personal Reminder</h1>
              <p style="color:rgba(255,255,255,0.9);font-size:14px;margin-top:6px;font-weight:600">Your meeting starts in ${label.replace(' before', '')}!</p>
            </div>
            <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:28px">
              <p style="font-size:15px">Hi <strong>${user.name}</strong> 👋</p>
              <p style="color:#64748b;font-size:13px;margin-bottom:20px">
                This is your personal reminder. Your meeting starts in <strong>${label.replace(' before', '')}</strong>.
              </p>
              <div style="background:#fffbeb;border:2px solid #fcd34d;border-radius:12px;padding:20px;margin-bottom:20px">
                <h2 style="margin:0 0 14px;font-size:18px;font-weight:800;color:#92400e">${meeting.title}</h2>
                <table style="width:100%;border-collapse:collapse">
                  <tr><td style="padding:7px 0;color:#64748b;font-size:13px;width:130px">📅 Date</td><td style="font-weight:600;font-size:13px">${meeting.date}</td></tr>
                  <tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">⏰ Time (IST)</td><td style="font-weight:600;font-size:13px">${meeting.time}</td></tr>
                  <tr style="border-top:1px solid #fde68a;background:#fffbeb">
                    <td style="padding:8px;color:#d97706;font-size:13px;font-weight:700">🕐 Your Local Time</td>
                    <td style="padding:8px;font-size:14px;font-weight:800;color:#d97706">${localTime}<br/><span style="font-size:11px;color:#64748b;font-weight:400">${tzLabel}</span></td>
                  </tr>
                  <tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">⏱ Duration</td><td style="font-weight:600;font-size:13px">${meeting.duration} minutes</td></tr>
                  <tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">📡 Platform</td><td style="font-weight:600;font-size:13px">${meeting.platform}</td></tr>
                  ${meeting.link ? `<tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">🔗 Join Link</td><td><a href="${meeting.link}" style="color:#2563eb;font-weight:700">${meeting.link}</a></td></tr>` : ''}
                </table>
              </div>
              ${meeting.link ? `<div style="text-align:center;margin-bottom:20px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff;padding:13px 38px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px">🔗 Join Meeting Now</a></div>` : ''}
              <p style="color:#94a3b8;font-size:11px;text-align:center">Personal reminder from <strong style="color:#2563eb">MeetSync</strong></p>
            </div>
          </div>`;

        // Use admin's SMTP if available, else fallback
        let adminUser = null;
        if (meeting.admin.toString() !== req.user._id.toString()) {
          adminUser = await User.findById(meeting.admin);
        } else {
          adminUser = user;
        }

        await sendMail(adminUser, {
          to: user.email,
          subject: `⏰ Personal Reminder: "${meeting.title}" in ${label.replace(' before', '')}`,
          html,
        });

        console.log(`✅ Personal reminder sent to ${user.email} for "${meeting.title}"`);
        delete personalJobs[jobKey];
      } catch (e) {
        console.error('Personal reminder send error:', e.message);
      }
    });

    res.json({
      message: `Personal reminder set! You'll receive an email ${label}.`,
      fireAt: fireAt.toISOString(),
      label,
    });
  } catch (err) {
    console.error('Personal reminder error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── PERSONAL: Cancel reminder ────────────────────────────────────────────────
router.delete('/personal/:meetingId', protect, async (req, res) => {
  const jobKey = `personal_${req.user._id}_${req.params.meetingId}`;
  if (personalJobs[jobKey]) {
    personalJobs[jobKey].cancel();
    delete personalJobs[jobKey];
    return res.json({ message: 'Personal reminder cancelled' });
  }
  res.json({ message: 'No active reminder found' });
});


// ─── ADMIN: group reminders ─────────────────────────────────────────────────────
// ─── ADMIN: GET group reminders for a meeting ─────────────────────────────────
router.get('/:meetingId', protect, async (req, res) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.params.meetingId, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    res.json(meeting.reminders);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ─── ADMIN: Set group reminders ────────────────────────────────────────────────
router.post('/:meetingId', protect, async (req, res) => {
  try {
    const { reminders } = req.body;
    if (!Array.isArray(reminders)) return res.status(400).json({ message: 'reminders must be array' });

    const meeting = await Meeting.findOne({ _id: req.params.meetingId, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

    const meetingDt = new Date(`${meeting.date}T${meeting.time}:00`);
    if (isNaN(meetingDt)) return res.status(400).json({ message: 'Invalid meeting date/time' });

    cancelReminders(req.params.meetingId);

    meeting.reminders = reminders.map(r => ({
      minutesBefore: r.minutesBefore,
      label: r.label || formatLabel(r.minutesBefore),
      sent: false,
      scheduledFor: new Date(meetingDt.getTime() - r.minutesBefore * 60 * 1000),
    }));

    await meeting.save();

    for (const r of meeting.reminders) {
      scheduleReminder(String(meeting._id), String(r._id), r.scheduledFor);
    }

    res.json({ message: `${meeting.reminders.length} reminder(s) set`, reminders: meeting.reminders });
  } catch (err) {
    console.error('Set reminder error:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// ─── ADMIN: Delete a reminder ─────────────────────────────────────────────────
router.delete('/:meetingId/:reminderId', protect, async (req, res) => {
  try {
    const meeting = await Meeting.findOne({ _id: req.params.meetingId, admin: req.user._id });
    if (!meeting) return res.status(404).json({ message: 'Not found' });

    meeting.reminders = meeting.reminders.filter(r => String(r._id) !== req.params.reminderId);
    await meeting.save();

    cancelReminders(req.params.meetingId);
    for (const r of meeting.reminders) {
      scheduleReminder(String(meeting._id), String(r._id), r.scheduledFor);
    }

    res.json({ message: 'Reminder deleted', reminders: meeting.reminders });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;