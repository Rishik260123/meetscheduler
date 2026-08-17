/**
 * Bulk operations:
 * GET  /api/bulk/timezone-from-coords  — lat/lon → timezone (uses tz-lookup offline)
 * POST /api/bulk/preview               — parse Excel, detect timezones
 * POST /api/bulk/import                — save participants to group/meeting
 * POST /api/bulk/attendance/:meetingId — upload attendance CSV
 * GET  /api/bulk/attendance/:meetingId — get attendance report
 */

const express = require('express');
const router = express.Router();
const XLSX = require('xlsx');
const User = require('../models/User');
const Group = require('../models/Group');
const Meeting = require('../models/Meeting');
const Notification = require('../models/Notification');
const { protect, adminOnly } = require('../middleware/auth');
const { timezoneFromCoords, detectTimezoneByCity } = require('../utils/cityTimezone');

// ─── TIMEZONE FROM COORDINATES (called by frontend after Nominatim) ───────────
// Frontend calls Nominatim → gets lat/lon → sends here → we return IANA timezone
router.get('/timezone-from-coords', (req, res) => {
  const { lat, lon } = req.query;
  if (!lat || !lon) return res.status(400).json({ message: 'lat and lon required' });

  const tz = timezoneFromCoords(lat, lon);
  if (!tz) return res.status(404).json({ message: 'Timezone not found for these coordinates' });

  const currentTime = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false, weekday: 'short', month: 'short', day: 'numeric',
  }).format(new Date());

  res.json({ tz, currentTime });
});

// ─── PREVIEW EXCEL ────────────────────────────────────────────────────────────
router.post('/preview', protect, adminOnly, (req, res) => {
  try {
    const { fileData } = req.body;
    if (!fileData) return res.status(400).json({ message: 'No file data provided' });

    const rawBase64 = fileData.includes(',') ? fileData.split(',')[1] : fileData;
    const buf = Buffer.from(rawBase64, 'base64');
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });

    // Filter out header-like rows
    const dataRows = rows.filter(row => {
      const name = (row['Name'] || row['name'] || '').toString().trim().toLowerCase();
      const email = (row['Email'] || row['email'] || row['Email ID'] || '').toString().trim().toLowerCase();
      return name !== 'name' && email !== 'email' && email !== 'email id' && (name || email);
    });

    const parsed = dataRows.map((row, i) => {
      const name = (row['Name'] || row['name'] || row['Full Name'] || '').toString().trim();
      const email = (row['Email'] || row['email'] || row['Email ID'] || '').toString().trim().toLowerCase();
      const city = (row['City'] || row['city'] || row['Location'] || '').toString().trim();
      const country = (row['Country'] || row['country'] || '').toString().trim();
      const tzOverride = (row['Timezone'] || row['timezone'] || '').toString().trim();

      // Use explicit timezone if provided, else detect by city name (fallback map)
      const detectedTz = tzOverride || detectTimezoneByCity(city) || 'Asia/Kolkata';
      const cityNotFound = !tzOverride && city && !detectTimezoneByCity(city);

      return {
        row: i + 1,
        name,
        email,
        city,
        country,
        timezone: detectedTz,
        cityNotFound,
        needsNominatim: cityNotFound, // frontend can call Nominatim for these
        valid: !!(name && email && email.includes('@')),
        error: !name ? 'Missing name' : !email ? 'Missing email' : !email.includes('@') ? 'Invalid email' : null,
      };
    }).filter(r => r.name || r.email);

    res.json({
      total: parsed.length,
      valid: parsed.filter(r => r.valid).length,
      invalid: parsed.filter(r => !r.valid).length,
      cityNotFound: parsed.filter(r => r.cityNotFound).length,
      rows: parsed,
    });
  } catch (err) {
    console.error('Excel preview error:', err.message);
    res.status(400).json({ message: 'Failed to parse file: ' + err.message });
  }
});

// ─── IMPORT PARTICIPANTS ───────────────────────────────────────────────────────
router.post('/import', protect, adminOnly, async (req, res) => {
  const { rows, groupId, meetingId } = req.body;
  if (!rows || !rows.length) return res.status(400).json({ message: 'No rows to import' });

  const validRows = rows.filter(r => r.name && r.email && r.email.includes('@'));
  const results = { created: 0, existing: 0, failed: 0, details: [] };
  const participantIds = [];

  for (const row of validRows) {
    try {
      let user = await User.findOne({ email: row.email.toLowerCase(), role: 'participant' });
      if (!user) {
        const bcrypt = require('bcryptjs');
        const tempPass = await bcrypt.hash(Math.random().toString(36) + Date.now(), 10);
        user = await User.create({
          name: row.name,
          email: row.email.toLowerCase(),
          password: tempPass,
          role: 'participant',
          timezone: row.timezone || 'Asia/Kolkata',
        });
        results.created++;
      } else {
        if (row.timezone && row.timezone !== 'Asia/Kolkata') {
          user.timezone = row.timezone;
          await user.save({ validateBeforeSave: false });
        }
        results.existing++;
      }
      participantIds.push(String(user._id));
      results.details.push({ name: row.name, email: row.email, status: 'ok', timezone: row.timezone });
    } catch (err) {
      results.failed++;
      results.details.push({ name: row.name, email: row.email, status: 'error', error: err.message });
    }
  }

  // Add to group
  if (groupId) {
    const group = await Group.findById(groupId);
    if (group) {
      for (const uid of participantIds) {
        const already = group.members.find(m => String(m.user) === uid);
        if (!already) {
          group.members.push({
            user: uid, role: 'member',
            status: group.joinMode === 'auto' ? 'approved' : 'pending',
          });
        }
      }
      await group.save();
    }
  }

  // Add to meeting
  if (meetingId) {
    const meeting = await Meeting.findOne({ _id: meetingId, admin: req.user._id });
    if (meeting) {
      for (const uid of participantIds) {
        const already = meeting.invitedParticipants.some(id => String(id) === uid);
        if (!already) meeting.invitedParticipants.push(uid);
      }
      await meeting.save();
    }
  }

  // NOTE: Emails NOT sent during bulk import to avoid bounce-back floods
  // Admin uses "Send Notification" button on meeting card after verifying emails

  res.json({
    message: `Import complete: ${results.created} new accounts created, ${results.existing} existing updated`,
    ...results,
  });
});

// ─── UPLOAD ATTENDANCE ────────────────────────────────────────────────────────
router.post('/attendance/:meetingId', protect, adminOnly, async (req, res) => {
  try {
    const { fileData } = req.body;
    if (!fileData) return res.status(400).json({ message: 'No file provided' });

    const meeting = await Meeting.findOne({ _id: req.params.meetingId, admin: req.user._id })
      .populate('invitedParticipants', 'name email');
    if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

    const rawBase64 = fileData.includes(',') ? fileData.split(',')[1] : fileData;
    const buf = Buffer.from(rawBase64, 'base64');
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false });

    // Parse Google Meet attendance CSV format
    const attendeeMap = {};
    for (const row of rows) {
      const email = (row['Email Address'] || row['email'] || row['Email'] || '').toString().trim().toLowerCase();
      const name = (row['Name'] || row['name'] || '').toString().trim();
      const durationRaw = parseInt(row['Duration'] || row['duration'] || 0);
      const joinTime = row['Join Time'] || row['join_time'] || '';
      const leaveTime = row['Leave Time'] || row['leave_time'] || '';
      const duration = durationRaw > 1000 ? Math.round(durationRaw / 60) : durationRaw;
      if (!email) continue;
      if (attendeeMap[email]) { attendeeMap[email].duration += duration; }
      else { attendeeMap[email] = { name, email, duration, joinTime: String(joinTime), leaveTime: String(leaveTime) }; }
    }

    const invitedEmails = new Set(meeting.invitedParticipants.map(p => p.email.toLowerCase()));
    const attendeeEmails = new Set(Object.keys(attendeeMap));
    const report = [];

    for (const p of meeting.invitedParticipants) {
      const e = p.email.toLowerCase();
      if (attendeeEmails.has(e)) {
        const att = attendeeMap[e];
        report.push({ name: p.name, email: e, status: 'attended', duration: att.duration, joinTime: att.joinTime, leaveTime: att.leaveTime });
      } else {
        report.push({ name: p.name, email: e, status: 'absent', duration: 0, joinTime: '', leaveTime: '' });
      }
    }

    for (const [email, att] of Object.entries(attendeeMap)) {
      if (!invitedEmails.has(email)) {
        report.push({ name: att.name, email, status: 'uninvited', duration: att.duration, joinTime: att.joinTime, leaveTime: att.leaveTime });
      }
    }

    meeting.attendanceReport = report;
    meeting.attendanceUploadedAt = new Date();

    // Auto-update RSVPs for attended participants
    for (const rec of report) {
      if (rec.status === 'attended') {
        const p = meeting.invitedParticipants.find(p => p.email.toLowerCase() === rec.email);
        if (p) {
          const rsvp = meeting.rsvps.find(r => String(r.participant) === String(p._id));
          if (rsvp) { rsvp.status = 'already_in'; rsvp.respondedAt = new Date(); }
          else meeting.rsvps.push({ participant: p._id, status: 'already_in', respondedAt: new Date() });
        }
      }
    }

    await meeting.save();

    const attended = report.filter(r => r.status === 'attended').length;
    const absent = report.filter(r => r.status === 'absent').length;
    const uninvited = report.filter(r => r.status === 'uninvited').length;

    res.json({
      message: `Attendance processed: ${attended} attended, ${absent} absent, ${uninvited} uninvited`,
      report, summary: { attended, absent, uninvited, total: report.length },
    });
  } catch (err) {
    console.error('Attendance error:', err.message);
    res.status(500).json({ message: 'Failed to process: ' + err.message });
  }
});

// ─── GET ATTENDANCE REPORT ────────────────────────────────────────────────────
router.get('/attendance/:meetingId', protect, async (req, res) => {
  try {
    const meeting = await Meeting.findById(req.params.meetingId).populate('invitedParticipants', 'name email');
    if (!meeting) return res.status(404).json({ message: 'Not found' });
    res.json({ report: meeting.attendanceReport, uploadedAt: meeting.attendanceUploadedAt });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
