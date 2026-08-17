/**
 * Public Poll Vote Route — no auth needed
 * GET  /api/poll-vote/:meetingId/:participantId  → shows full voting page with all slots
 * POST /api/poll-vote/:meetingId/:participantId  → saves submitted votes
 *
 * Old single-slot URL still works for backwards compatibility:
 * GET  /api/poll-vote/:meetingId/:participantId/:slotId/:status  → redirects to main page
 */

const express = require('express');
const router = express.Router();
const Meeting = require('../models/Meeting');
const User = require('../models/User');
const Notification = require('../models/Notification');

// ── Helper: build the full voting HTML page ───────────────────────────────────
function buildVotePage(meeting, participant, existingVotes = {}, message = null) {
  const tz = participant.timezone || 'Asia/Kolkata';

  const deadlineStr = meeting.pollDeadline
    ? new Intl.DateTimeFormat('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short', hour12: true }).format(new Date(meeting.pollDeadline))
    : null;

  const isPastDeadline = meeting.pollDeadline && new Date() > new Date(meeting.pollDeadline);
  const isFinalized = meeting.pollFinalized;

  const slotsHtml = (meeting.pollSlots || []).map((slot, idx) => {
    const dt = new Date(`${slot.date}T${slot.time}:00+05:30`);
    const localTime = (() => {
      try {
        return new Intl.DateTimeFormat('en-US', {
          timeZone: tz, weekday: 'long', month: 'short', day: 'numeric',
          hour: '2-digit', minute: '2-digit', hour12: true,
        }).format(dt);
      } catch { return `${slot.date} ${slot.time}`; }
    })();

    const current = existingVotes[String(slot._id)] || '';
    const bg = idx % 2 === 0 ? '#f8fafc' : '#fff';

    return `
      <tr style="background:${bg}">
        <td style="padding:14px 16px;border-bottom:1px solid #e2e8f0">
          <div style="font-size:15px;font-weight:800;color:#1e293b">🕐 ${localTime}</div>
          <div style="font-size:11px;color:#94a3b8;margin-top:3px">${slot.date} ${slot.time} IST</div>
        </td> 
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:middle">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:${isPastDeadline || isFinalized ? 'not-allowed' : 'pointer'};background:${current==='yes'?'#16a34a':'#f0fdf4'};color:${current==='yes'?'#fff':'#16a34a'};border:2px solid ${current==='yes'?'#16a34a':'#86efac'};border-radius:8px;padding:8px 14px;font-weight:700;font-size:13px;transition:all 0.15s;white-space:nowrap">
            <input type="radio" name="slot_${slot._id}" value="yes" ${current==='yes'?'checked':''} ${isPastDeadline||isFinalized?'disabled':''} style="width:16px;height:16px;accent-color:#16a34a;flex-shrink:0">
            ✅ Yes
          </label>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:middle">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:${isPastDeadline || isFinalized ? 'not-allowed' : 'pointer'};background:${current==='no'?'#dc2626':'#fef2f2'};color:${current==='no'?'#fff':'#dc2626'};border:2px solid ${current==='no'?'#dc2626':'#fca5a5'};border-radius:8px;padding:8px 14px;font-weight:700;font-size:13px;transition:all 0.15s;white-space:nowrap">
            <input type="radio" name="slot_${slot._id}" value="no" ${current==='no'?'checked':''} ${isPastDeadline||isFinalized?'disabled':''} style="width:16px;height:16px;accent-color:#dc2626;flex-shrink:0">
            ❌ No
          </label>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:middle">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:${isPastDeadline || isFinalized ? 'not-allowed' : 'pointer'};background:${current==='maybe'?'#d97706':'#fffbeb'};color:${current==='maybe'?'#fff':'#d97706'};border:2px solid ${current==='maybe'?'#d97706':'#fcd34d'};border-radius:8px;padding:8px 14px;font-weight:700;font-size:13px;transition:all 0.15s;white-space:nowrap">
            <input type="radio" name="slot_${slot._id}" value="maybe" ${current==='maybe'?'checked':''} ${isPastDeadline||isFinalized?'disabled':''} style="width:16px;height:16px;accent-color:#d97706;flex-shrink:0">
            🤔 Maybe
          </label>
        </td>
      </tr>`;
  }).join('');

  const statusBanner = isFinalized
    ? `<div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:14px 18px;margin-bottom:20px;font-size:13px;color:#16a34a;font-weight:700">✅ This poll has been finalized. Meeting is confirmed for ${meeting.date} at ${meeting.time} IST.</div>`
    : isPastDeadline
    ? `<div style="background:#fef3c7;border:1.5px solid #fcd34d;border-radius:10px;padding:14px 18px;margin-bottom:20px;font-size:13px;color:#d97706;font-weight:700">⏰ Voting deadline has passed. Your previous responses are shown below.</div>`
    : '';

  const successBanner = message === 'ok'
    ? `<div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:14px 18px;margin-bottom:20px;font-size:14px;color:#16a34a;font-weight:700;text-align:center">✅ Your availability has been saved! You can update it any time before the deadline.</div>`
    : message === 'err'
    ? `<div style="background:#fef2f2;border:1.5px solid #fca5a5;border-radius:10px;padding:14px 18px;margin-bottom:20px;font-size:13px;color:#dc2626;font-weight:700;text-align:center">❌ Something went wrong. Please try again.</div>`
    : '';

  const BASE = process.env.BASE_URL || '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Vote — ${meeting.title}</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Segoe UI',Arial,sans-serif;background:#f1f5f9;min-height:100vh;padding:24px 16px}
    .wrap{max-width:640px;margin:0 auto}
    .card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.07)}
    .header{background:linear-gradient(135deg,#7c3aed,#4f46e5);padding:28px 24px;text-align:center}
    .body{padding:20px 16px}
    table{width:100%;border-collapse:collapse}
    th{padding:10px 12px;text-align:left;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.5px;background:#f8fafc;border-bottom:2px solid #e2e8f0}
    th.center{text-align:center}
    .submit-btn{display:block;width:100%;background:linear-gradient(135deg,#7c3aed,#4f46e5);color:#fff;border:none;border-radius:10px;padding:16px;font-size:16px;font-weight:800;cursor:pointer;margin-top:20px;letter-spacing:0.3px}
    .submit-btn:hover{opacity:0.9}
    .submit-btn:disabled{opacity:0.5;cursor:not-allowed}
    .logo{font-size:12px;color:#94a3b8;text-align:center;margin-top:20px}
    .logo span{color:#2563eb;font-weight:700}
    @media(max-width:600px){
  body{padding:12px 8px}
  .header{padding:20px 16px}
  table{display:block}
  thead{display:none}
  tbody{display:block;width:100%}
  tr{display:block;border:1.5px solid #e2e8f0;border-radius:10px;margin-bottom:12px;background:#fff;overflow:hidden}
  td{display:block;padding:10px 14px!important;border-bottom:1px solid #f1f5f9}
  td:first-child{background:#f8fafc;font-weight:700;border-bottom:2px solid #e2e8f0}
  td:not(:first-child){display:inline-block;width:33.33%;box-sizing:border-box;text-align:center;vertical-align:top}
  label{display:flex!important;flex-direction:column!important;align-items:center!important;gap:4px!important;padding:8px 4px!important;font-size:12px!important;white-space:normal!important}
  .submit-btn{font-size:15px;padding:14px}
}
  </style>
  <script>
    // Visually highlight selected radio labels
    document.addEventListener('change', function(e) {
      if (e.target.type !== 'radio') return;
      const name = e.target.name;
      document.querySelectorAll('input[name="'+name+'"]').forEach(function(r) {
        const label = r.parentElement;
        const val = r.value;
        const colors = { yes: ['#16a34a','#f0fdf4','#86efac'], no: ['#dc2626','#fef2f2','#fca5a5'], maybe: ['#d97706','#fffbeb','#fcd34d'] };
        if (r.checked) {
          label.style.background = colors[val][0];
          label.style.color = '#fff';
          label.style.borderColor = colors[val][0];
        } else {
          label.style.background = colors[val][1];
          label.style.color = colors[val][0];
          label.style.borderColor = colors[val][2];
        }
      });
    });
  </script>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="header">
        <div style="width:52px;height:52px;background:#fff;border-radius:50%;margin:0 auto 12px;display:flex;align-items:center;justify-content:center">
          <span style="font-size:22px;font-weight:900;color:#7c3aed">M</span>
        </div>
        <h1 style="color:#fff;font-size:20px;font-weight:800;margin:0">📊 Meeting Time Poll</h1>
        <p style="color:rgba(255,255,255,0.85);font-size:13px;margin-top:6px">${meeting.title}</p>
      </div>
      <div class="body">
        ${successBanner}
        ${statusBanner}
        <p style="font-size:15px;margin-bottom:4px">Hi <strong>${participant.name}</strong> 👋</p>
        <p style="color:#64748b;font-size:13px;margin-bottom:${deadlineStr ? '6px' : '20px'}">Please mark your availability for each time slot below.</p>
        ${deadlineStr ? `<p style="color:#7c3aed;font-size:12px;font-weight:700;margin-bottom:16px">⏰ Deadline: ${deadlineStr} &nbsp;·&nbsp; ⏱ Duration: ${meeting.duration} min</p>` : ''}

        <form method="POST" action="${BASE}/api/poll-vote/${meeting._id}/${participant._id}">
          <div style="border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden;margin-bottom:8px">
            <table>
              <tr>
                <th style="min-width:160px">Date & Time</th>
                <th class="center" style="color:#16a34a">Yes</th>
                <th class="center" style="color:#dc2626">No</th>
                <th class="center" style="color:#d97706">Maybe</th>
              </tr>
              ${slotsHtml}
            </table>
          </div>
          <p style="font-size:11px;color:#94a3b8;margin-bottom:4px">💡 You can change your choices and re-submit at any time before the deadline.</p>
          ${!isPastDeadline && !isFinalized
            ? `<button type="submit" class="submit-btn">✅ Submit My Availability</button>`
            : `<button type="button" class="submit-btn" disabled>Voting is ${isFinalized ? 'Closed — Poll Finalized' : 'Closed — Deadline Passed'}</button>`
          }
        </form>
      </div>
    </div>
    <div class="logo">Powered by <span>Meeting Scheduler</span></div>
  </div>
</body>
</html>`;
}

// ── GET: Show voting page ─────────────────────────────────────────────────────
router.get('/:meetingId/:participantId', async (req, res) => {
  const { meetingId, participantId } = req.params;
  try {
    const meeting = await Meeting.findById(meetingId);
    const participant = await User.findById(participantId);
    if (!meeting || !participant)
      return res.status(404).send('<h2>Link expired or invalid.</h2>');
    if (!meeting.isPoll)
      return res.status(400).send('<h2>This is not a poll meeting.</h2>');

    // Get existing votes for this participant
    const existingResp = meeting.pollResponses.find(r => String(r.participant) === String(participantId));
    const existingVotes = {};
    if (existingResp) {
      for (const v of existingResp.votes) existingVotes[String(v.slotId)] = v.status;
    }

    res.send(buildVotePage(meeting, participant, existingVotes));
  } catch (err) {
    console.error('Poll page error:', err.message);
    res.status(500).send('<h2>Something went wrong. Please try again.</h2>');
  }
});

// ── POST: Save submitted votes ────────────────────────────────────────────────
router.post('/:meetingId/:participantId', express.urlencoded({ extended: true }), async (req, res) => {
  const { meetingId, participantId } = req.params;
  try {
    const meeting = await Meeting.findById(meetingId);
    const participant = await User.findById(participantId);
    if (!meeting || !participant)
      return res.status(404).send('<h2>Link expired or invalid.</h2>');
    if (!meeting.isPoll)
      return res.status(400).send('<h2>Not a poll meeting.</h2>');
    if (meeting.pollFinalized)
      return res.redirect(`/api/poll-vote/${meetingId}/${participantId}`);
    if (meeting.pollDeadline && new Date() > new Date(meeting.pollDeadline))
      return res.redirect(`/api/poll-vote/${meetingId}/${participantId}`);

    // Parse form body: { slot_<slotId>: 'yes'|'no'|'maybe' }
    const votes = [];
    const validStatuses = ['yes', 'no', 'maybe'];
    const validSlotIds = meeting.pollSlots.map(s => String(s._id));

    for (const [key, value] of Object.entries(req.body)) {
      if (key.startsWith('slot_') && validStatuses.includes(value)) {
        const slotId = key.replace('slot_', '');
        if (validSlotIds.includes(slotId)) {
          votes.push({ slotId, status: value });
        }
      }
    }

    // Upsert participant response
    const existingResp = meeting.pollResponses.find(r => String(r.participant) === String(participantId));
    if (existingResp) {
      for (const v of votes) {
        const ev = existingResp.votes.find(x => String(x.slotId) === String(v.slotId));
        if (ev) { ev.status = v.status; ev.respondedAt = new Date(); }
        else existingResp.votes.push({ slotId: v.slotId, status: v.status, respondedAt: new Date() });
      }
      existingResp.submittedAt = new Date();
    } else {
      meeting.pollResponses.push({
        participant: participantId,
        votes: votes.map(v => ({ slotId: v.slotId, status: v.status, respondedAt: new Date() })),
        submittedAt: new Date(),
      });
    }
    await meeting.save();

    // Notify admin via socket
    try {
      const notif = await Notification.create({
        user: meeting.admin, type: 'rsvp_reply',
        title: '📊 Poll Response Updated',
        message: `${participant.name} submitted availability for "${meeting.title}"`,
        meta: { meetingId: String(meeting._id) }, seen: false,
      });
      if (global._io) global._io.to(String(meeting.admin)).emit('notification', notif.toObject());
    } catch (e) { console.error('Poll notif error:', e.message); }

    // Reload existing votes and re-render page with success message
    const updatedMeeting = await Meeting.findById(meetingId);
    const updatedResp = updatedMeeting.pollResponses.find(r => String(r.participant) === String(participantId));
    const updatedVotes = {};
    if (updatedResp) {
      for (const v of updatedResp.votes) updatedVotes[String(v.slotId)] = v.status;
    }
    res.send(buildVotePage(updatedMeeting, participant, updatedVotes, 'ok'));
  } catch (err) {
    console.error('Poll submit error:', err.message);
    res.status(500).send(buildVotePage(null, null, {}, 'err') || '<h2>Error. Please try again.</h2>');
  }
});

// ── Legacy single-slot URL redirect (backwards compat) ────────────────────────
// GET /api/poll-vote/:meetingId/:participantId/:slotId/:status
router.get('/:meetingId/:participantId/:slotId/:status', async (req, res) => {
  // Redirect to the full voting page
  const { meetingId, participantId } = req.params;
  res.redirect(`/api/poll-vote/${meetingId}/${participantId}`);
});

module.exports = router;
