const schedule = require('node-schedule');
const Meeting = require('../models/Meeting');
const User = require('../models/User');
const { sendMail } = require('../utils/email');
const { TZ_NAMES } = require('../utils/timezones');

const jobs = {};

async function sendReminderEmail(admin, participant, meeting, reminder) {
  const dt = new Date(`${meeting.date}T${meeting.time}:00`);
  const tz = participant.timezone || 'Asia/Kolkata';
  const localTime = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true,
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  }).format(dt);
  const tzLabel = TZ_NAMES[tz] || tz;
  const label = reminder.minutesBefore >= 1440
    ? `${Math.floor(reminder.minutesBefore / 1440)} day(s)`
    : reminder.minutesBefore >= 60
    ? `${Math.floor(reminder.minutesBefore / 60)} hour(s)`
    : `${reminder.minutesBefore} minute(s)`;

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:600px;margin:0 auto;color:#1e293b">
      <div style="background:linear-gradient(135deg,#f59e0b,#d97706);border-radius:16px 16px 0 0;padding:28px;text-align:center">
        <div style="font-size:40px">⏰</div>
        <h1 style="margin:10px 0 0;color:#fff;font-size:22px;font-weight:800">Meeting Reminder</h1>
        <p style="color:rgba(255,255,255,0.9);font-size:14px;margin-top:6px;font-weight:600">Starting in ${label}!</p>
      </div>
      <div style="background:#fff;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 16px 16px;padding:28px">
        <p style="font-size:15px">Hi <strong>${participant.name}</strong> 👋</p>
        <p style="color:#64748b;font-size:13px;margin-bottom:20px">Your meeting starts in <strong>${label}</strong>.</p>
        <div style="background:#fffbeb;border:2px solid #fcd34d;border-radius:12px;padding:20px;margin-bottom:20px">
          <h2 style="margin:0 0 14px;font-size:18px;font-weight:800;color:#92400e">${meeting.title}</h2>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:7px 0;color:#64748b;font-size:13px;width:130px">📅 Date</td><td style="font-weight:600;font-size:13px">${meeting.date}</td></tr>
            <tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">⏰ Time (IST)</td><td style="font-weight:600;font-size:13px">${meeting.time}</td></tr>
            <tr style="border-top:1px solid #fde68a;background:#fffbeb"><td style="padding:8px;color:#d97706;font-size:13px;font-weight:700">🕐 Your Local Time</td><td style="padding:8px;font-size:14px;font-weight:800;color:#d97706">${localTime}<br/><span style="font-size:11px;color:#64748b;font-weight:400">${tzLabel}</span></td></tr>
            <tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">⏱ Duration</td><td style="font-weight:600;font-size:13px">${meeting.duration} min</td></tr>
            <tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">📡 Platform</td><td style="font-weight:600;font-size:13px">${meeting.platform}</td></tr>
            ${meeting.link ? `<tr style="border-top:1px solid #fde68a"><td style="padding:7px 0;color:#64748b;font-size:13px">🔗 Link</td><td><a href="${meeting.link}" style="color:#2563eb;font-weight:600">${meeting.link}</a></td></tr>` : ''}
          </table>
        </div>
        ${meeting.link ? `<div style="text-align:center;margin-bottom:20px"><a href="${meeting.link}" style="background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff;padding:13px 38px;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px">🔗 Join Meeting Now</a></div>` : ''}
        <p style="color:#94a3b8;font-size:11px;text-align:center;margin-top:16px">Reminder by <strong style="color:#2563eb">Meeting Scheduler</strong> · organized by ${admin.name}</p>
      </div>
    </div>`;

  await sendMail(admin, {
    to: participant.email,
    subject: `⏰ Reminder: "${meeting.title}" in ${label}`,
    html,
  });
}

async function fireReminder(meetingId, reminderId) {
  try {
    const meeting = await Meeting.findById(meetingId).populate('invitedParticipants', 'name email timezone');
    if (!meeting) return;
    const reminder = meeting.reminders.id(reminderId);
    if (!reminder || reminder.sent) return;
    const admin = await User.findById(meeting.admin);
    if (!admin) return;
    let sent = 0;
    for (const p of meeting.invitedParticipants) {
      try { await sendReminderEmail(admin, p, meeting, reminder); sent++; } catch (e) { console.error(`Reminder failed ${p.email}:`, e.message); }
    }
    reminder.sent = true;
    await meeting.save();
    console.log(`✅ Reminder fired "${meeting.title}" → ${sent} emails`);
    delete jobs[`${meetingId}_${reminderId}`];
  } catch (err) { console.error('Reminder error:', err.message); }
}

function scheduleReminder(meetingId, reminderId, scheduledFor) {
  const key = `${meetingId}_${reminderId}`;
  if (jobs[key]) jobs[key].cancel();
  const fireAt = new Date(scheduledFor);
  if (fireAt <= new Date()) return;
  jobs[key] = schedule.scheduleJob(fireAt, () => fireReminder(meetingId, reminderId));
  console.log(`📅 Reminder scheduled: ${key} at ${fireAt.toISOString()}`);
}

function cancelReminders(meetingId) {
  Object.keys(jobs).filter(k => k.startsWith(`${meetingId}_`)).forEach(k => { jobs[k].cancel(); delete jobs[k]; });
}

async function loadPendingReminders() {
  try {
    const now = new Date();
    const meetings = await Meeting.find({ 'reminders.sent': false, 'reminders.scheduledFor': { $gt: now } });
    let count = 0;
    for (const m of meetings) {
      for (const r of m.reminders) {
        if (!r.sent && r.scheduledFor > now) { scheduleReminder(String(m._id), String(r._id), r.scheduledFor); count++; }
      }
    }
    if (count) console.log(`📅 ${count} pending reminder(s) reloaded from DB`);
  } catch (err) { console.error('Load reminders error:', err.message); }
}

module.exports = { scheduleReminder, cancelReminders, loadPendingReminders };
