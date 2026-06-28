/**
 * Calendar sync utilities
 * - Generate .ics file for download (works with Google Calendar, Outlook, Apple Calendar)
 * - Generate "Add to Google Calendar" URL
 * - Generate Jitsi Meet link (free, no account needed)
 */

export function generateJitsiLink(meetingTitle) {
  // Generate a Jitsi Meet link — free, open source, no account needed
  // Format: https://meet.jit.si/MeetSync-<random>
  const slug = meetingTitle
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 30);
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `https://meet.jit.si/MeetSync-${slug}-${rand}`;
}

export function generateGoogleMeetLink() {
  // Generate a random Google Meet-style room code (3-4-3 format)
  const chars = 'abcdefghijklmnopqrstuvwxyz';
  const seg = (n) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `https://meet.google.com/${seg(3)}-${seg(4)}-${seg(3)}`;
}

function toIcsDate(dateStr, timeStr, tz = 'Asia/Kolkata') {
  // Convert "2026-06-27" + "14:30" to ICS UTC format
  const dt = new Date(`${dateStr}T${timeStr}:00`);
  // Adjust for IST (+5:30) if needed — since stored as IST
  const utc = new Date(dt.getTime() - (5.5 * 60 * 60 * 1000));
  return utc.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function generateICSFile(meeting) {
  const dtStart = toIcsDate(meeting.date, meeting.time);
  const endDt = new Date(`${meeting.date}T${meeting.time}:00`);
  endDt.setMinutes(endDt.getMinutes() + (meeting.duration || 60) - (5 * 60 + 30));
  const dtEnd = endDt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const uid = `${meeting._id}@meetsync.app`;
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MeetSync//MeetSync App//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${now}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${meeting.title}`,
    meeting.description ? `DESCRIPTION:${meeting.description.replace(/\n/g, '\\n')}` : '',
    meeting.link ? `URL:${meeting.link}` : '',
    meeting.link ? `LOCATION:${meeting.link}` : `LOCATION:${meeting.platform || 'Online'}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');

  return ics;
}

export function downloadICS(meeting) {
  const ics = generateICSFile(meeting);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${meeting.title.replace(/\s+/g, '_')}_${meeting.date}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function getGoogleCalendarUrl(meeting) {
  // Google Calendar "Add event" URL — pre-fills all details
  const startDt = new Date(`${meeting.date}T${meeting.time}:00`);
  // Google Calendar uses local time in YYYYMMDDTHHmmss format
  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z/, '');
  const endDt = new Date(startDt.getTime() + (meeting.duration || 60) * 60 * 1000);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: meeting.title,
    dates: `${fmt(startDt)}/${fmt(endDt)}`,
    details: `${meeting.description || ''}\n\nJoin: ${meeting.link || meeting.platform}`,
    location: meeting.link || meeting.platform || 'Online',
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
