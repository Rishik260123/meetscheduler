import { useState, useEffect } from 'react';
import { meetingsAPI, groupsAPI, notificationsAPI } from '../utils/api';
import PersonalReminderModal from './PersonalReminderModal';
import { downloadICS, getGoogleCalendarUrl } from '../utils/calendar';
import ChangePasswordModal from './ChangePasswordModal';
import { TZ_NAMES } from '../utils/timezones';
import NotificationPanel from './NotificationPanel';
import TimezonesPanel from './TimezonesPanel';
import API from '../utils/api';

// Fix 6: Replace 🏃 with a proper "already in" icon
const RSVP_CFG = {
  yes:        { emoji: '✅', label: "I'll join",   color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  no:         { emoji: '❌', label: "Can't join",  color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  maybe:      { emoji: '🤔', label: 'Maybe',       color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  already_in: { emoji: '👤', label: 'Already in',  color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
};

// ─── ADD GROUP MEMBER MODAL (for co-admins) ───────────────────────────────────
function AddGroupMemberModal({ groupId, onAdded, onClose, notify }) {
  const [form, setForm] = useState({ name: '', email: '', timezone: 'Asia/Kolkata' });
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!form.name || !form.email) { notify('Name and email required', 'err'); return; }
    if (!form.email.includes('@')) { notify('Enter a valid email', 'err'); return; }
    setLoading(true);
    try {
      const { data } = await API.post(`/groups/${groupId}/add-member`, form);
      onAdded(data.group);
      notify(`${form.name} added to group ✅`, 'ok');
      onClose();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to add member', 'err');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <div className="modal-head">
          <div className="modal-title">➕ Add Member to Group</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 16 }}>
            Manually add a participant to this group. If they don't have an account, one will be created automatically.
          </p>
          <div className="form-grid">
            <div className="fg full">
              <label>Full Name *</label>
              <input placeholder="e.g. Jane Doe" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="fg full">
              <label>Email Address *</label>
              <input type="email" placeholder="jane@example.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <hr className="divider" />
          <div className="flex gap8">
            <button className="btn btn-primary" onClick={handleAdd} disabled={loading}>
              {loading ? 'Adding...' : '+ Add to Group'}
            </button>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddParticipantToMeetingModal({ meetingId, existingParticipantIds, groupMembers, onAdded, onClose, notify }) {
  const availableMembers = (groupMembers || []).filter(gm => !existingParticipantIds.includes(String(gm._id)));
  const [mode, setMode] = useState(availableMembers.length ? 'group' : 'manual');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [form, setForm] = useState({ name: '', email: '' });
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    let payload;
    if (mode === 'group') {
      const member = availableMembers.find(m => String(m._id) === selectedMemberId);
      if (!member) { notify('Select a group member', 'err'); return; }
      payload = { name: member.name, email: member.email, timezone: member.timezone || 'Asia/Kolkata' };
    } else {
      if (!form.name || !form.email) { notify('Name and email required', 'err'); return; }
      payload = { ...form, timezone: 'Asia/Kolkata' };
    }
    setLoading(true);
    try {
      const { data } = await API.post(`/meetings/${meetingId}/add-participant`, payload);
      onAdded(data.meeting);
      notify(`${payload.name} added ✅`, 'ok');
      onClose();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to add', 'err');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 440 }}>
        <div className="modal-head">
          <div className="modal-title">➕ Add Participant</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {availableMembers.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <button className={`btn btn-sm ${mode === 'group' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('group')}>👥 From Group</button>
              <button className={`btn btn-sm ${mode === 'manual' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('manual')}>✍️ Manual Entry</button>
            </div>
          )}

          {mode === 'group' && availableMembers.length > 0 ? (
            <div className="fg full">
              <label>Select Group Member</label>
              <select value={selectedMemberId} onChange={e => setSelectedMemberId(e.target.value)}>
                <option value="">— Choose a member —</option>
                {availableMembers.map(m => (
                  <option key={m._id} value={m._id}>{m.name} ({m.email})</option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 16 }}>
                Add someone directly to this meeting. If they don't have an account, one will be created for them.
              </p>
              <div className="form-grid">
                <div className="fg full">
                  <label>Full Name *</label>
                  <input placeholder="Jane Doe" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="fg full">
                  <label>Email *</label>
                  <input type="email" placeholder="jane@example.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
            </>
          )}

          <hr className="divider" />
          <div className="flex gap8">
            <button className="btn btn-primary" onClick={handleAdd} disabled={loading}>
              {loading ? 'Adding...' : '+ Add to Meeting'}
            </button>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ParticipantDashboard({ user, onLogout, notify, socket, onProfileUpdate }) {
  const [meetings, setMeetings] = useState([]);
  const [groups, setGroups] = useState([]);
  const getInitialPanel = () => {
  const hash = window.location.hash.replace('#', '');
  const valid = ['meetings', 'groups', 'join', 'timezones', 'settings'];
  return valid.includes(hash) ? hash : 'meetings';
};
const [panel, setPanel] = useState(getInitialPanel);
const navigateTo = (p) => {
  setPanel(p);
  window.location.hash = p;
};
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [meetingFilter, setMeetingFilter] = useState('upcoming');
  const [joinCode, setJoinCode] = useState('');
  const [joinInfo, setJoinInfo] = useState(null);
  const [joining, setJoining] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [liveNotif, setLiveNotif] = useState(null);
  const [reminderMeeting, setReminderMeeting] = useState(null);
  const [pollVotes, setPollVotes] = useState({});   // meetingId → { slotId: status }
  const [submittingPoll, setSubmittingPoll] = useState({});  // meetingId → bool
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [addGroupMember, setAddGroupMember] = useState(null);
  const [addParticipantMeeting, setAddParticipantMeeting] = useState(null);
  const [headerTime, setHeaderTime] = useState('');
  const [activeTimezones, setActiveTimezones] = useState(
    user?.activeTimezones?.length ? user.activeTimezones : ['Asia/Kolkata', 'America/New_York', 'Europe/London']
  );

  useEffect(() => {
    const tz = user?.timezone || 'Asia/Kolkata';
    const tick = () => {
      const timeStr = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
      setHeaderTime(timeStr);
    };
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, []);

  useEffect(() => {
    meetingsAPI.getAll().then(r => setMeetings(r.data)).catch(() => {});
    groupsAPI.getAll().then(r => setGroups(r.data)).catch(() => {});
    notificationsAPI.getUnseenCount().then(r => setUnseenCount(r.data.count)).catch(() => {});
  }, []);

  // Issue 5: Check if participant is actually admin of this meeting's group
  const isCoAdminOrAdminForMeeting = (meeting) => {
    if (!meeting.group) return false;
    const group = groups.find(g => String(g._id) === String(meeting.group));
    if (!group) return false;
    const myMember = group.members?.find(m => String(m.user?._id || m.user) === String(user._id));
    return myMember?.role === 'co-admin' || myMember?.role === 'admin';
  };

  useEffect(() => {
    if (!socket) return;
    socket.on('notification', (n) => {
      setUnseenCount(c => c + 1);
      setLiveNotif(n);
      setTimeout(() => setLiveNotif(null), 6000);
      if (n.type === 'meeting_invite') meetingsAPI.getAll().then(r => setMeetings(r.data)).catch(() => {});
      if (n.type === 'join_approved' || n.type === 'join_rejected') groupsAPI.getAll().then(r => setGroups(r.data)).catch(() => {});
    });
    return () => socket.off('notification');
  }, [socket]);

  const handleRsvp = async (meetingId, status) => {
    try {
      const { data } = await meetingsAPI.rsvp(meetingId, user._id, status);
      setMeetings(prev => prev.map(m => m._id === meetingId ? data : m));
      notify(`RSVP: ${RSVP_CFG[status]?.label || status} ✅`, 'ok');
    } catch { notify('RSVP failed', 'err'); }
  };

  const removeGroupMember = async (groupId, userId) => {
    try {
      await groupsAPI.removeMember(groupId, userId);
      groupsAPI.getAll().then(r => setGroups(r.data)).catch(() => {});
      notify('Member removed', 'info');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to remove member', 'err');
    }
  };

  const lookupJoinCode = async () => {
    if (!joinCode.trim()) return;
    try {
      const { data } = await groupsAPI.getJoinInfo(joinCode.trim());
      setJoinInfo(data);
    } catch { notify('Invalid join link or code', 'err'); }
  };

  const joinGroup = async () => {
    setJoining(true);
    try {
      const { data } = await groupsAPI.join(joinCode.trim());
      notify(data.message, 'ok');
      setJoinInfo(null); setJoinCode('');
      groupsAPI.getAll().then(r => setGroups(r.data));
    } catch (err) { notify(err.response?.data?.message || 'Failed to join', 'err'); }
    finally { setJoining(false); }
  };

  const submitPollVotes = async (meetingId) => {
    const votes = pollVotes[meetingId];
    if (!votes || Object.keys(votes).length === 0) { notify('Please vote on at least one slot', 'err'); return; }
    setSubmittingPoll(prev => ({ ...prev, [meetingId]: true }));
    try {
      const voteArray = Object.entries(votes).map(([slotId, status]) => ({ slotId, status }));
      const { data } = await meetingsAPI.submitPollVote(meetingId, voteArray);
      setMeetings(prev => prev.map(m => m._id === meetingId ? data.meeting : m));
      notify('Your availability votes saved! ✅', 'ok');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to submit votes', 'err');
    } finally {
      setSubmittingPoll(prev => ({ ...prev, [meetingId]: false }));
    }
  };

  const getMyRsvp = (m) => {
    const r = (m.rsvps || []).find(r => String(r.participant) === String(user._id));
    return r?.status || 'pending';
  };

  const getLocalTime = (date, time) => {
    try {
      const dt = new Date(`${date}T${time}:00`);
      return new Intl.DateTimeFormat('en-US', {
        timeZone: user.timezone || 'Asia/Kolkata',
        weekday: 'short', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true
      }).format(dt);
    } catch { return `${date} ${time}`; }
  };

  // Issue 3: Proper completed detection using full datetime
  const isCompleted = (m) => new Date(`${m.date}T${m.time}:00`) < new Date();

  const allMeetings = meetings;
  const filteredMeetings = meetingFilter === 'all' ? allMeetings
    : meetingFilter === 'upcoming' ? allMeetings.filter(m => !isCompleted(m))
    : allMeetings.filter(m => isCompleted(m));

  const renderMeetingCard = (m) => {
    const completed = isCompleted(m);
    const myRsvp = getMyRsvp(m);
    const localTime = getLocalTime(m.date, m.time);
    const canManage = isCoAdminOrAdminForMeeting(m);

    return (
      <div key={m._id} className="meeting-card" style={{ opacity: completed ? 0.78 : 1 }}>
        <div className={`mc-stripe ${completed ? 'normal' : (m.priority || 'normal')}`} />
        <div className="mc-title">
          {m.title}
          {/* Issue 3: Show completed badge */}
          {completed
            ? <span className="badge badge-gray">✔ Completed</span>
            : <>
                {m.priority === 'urgent' && <span className="badge badge-red">🔴 Urgent</span>}
                {m.priority === 'high' && <span className="badge badge-yellow">🟡 High</span>}
                {m.isPoll && !m.pollFinalized && <span className="badge badge-indigo">📊 Poll</span>}
                {m.isPoll && m.pollFinalized && <span className="badge badge-green">✅ Confirmed</span>}
              </>
          }
        </div>

        {/* Local time block — only for upcoming */}
        {!completed && (
          <div style={{ marginLeft: 12, marginBottom: 8, background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 7, padding: '8px 12px', display: 'inline-block' }}>
            <div style={{ fontSize: 11, color: 'var(--blue2)', fontWeight: 700 }}>🕐 Meeting Time</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--blue)' }}>{localTime}</div>
            <div style={{ fontSize: 10, color: 'var(--gray4)' }}>{TZ_NAMES[user.timezone] || user.timezone}</div>
          </div>
        )}

        <div className="mc-meta">
          <div className="mc-meta-item">📅 {m.date}</div>
          <div className="mc-meta-item">⏰ {localTime}</div>
          <div className="mc-meta-item">⏱ {m.duration}min</div>
          <div className="mc-meta-item">📡 {m.platform}</div>
          {m.admin && <div className="mc-meta-item">👤 By {m.admin.name}</div>}
          {m.link && !completed && (
            <div className="mc-meta-item">
              <a href={m.link} target="_blank" rel="noreferrer" className="btn btn-primary btn-xs" style={{ textDecoration: 'none' }}>🔗 Join Now</a>
            </div>
          )}
        </div>

        {/* Poll voting UI — only for upcoming poll meetings */}
        {!completed && m.isPoll && !m.pollFinalized && (
          <div style={{ marginLeft: 12, marginTop: 12, borderTop: '1px solid var(--gray2)', paddingTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#7c3aed', marginBottom: 10 }}>
              📊 VOTE ON TIME SLOTS:
              {m.pollDeadline && <span style={{ fontWeight: 400, color: 'var(--gray5)', marginLeft: 8, fontSize: 11 }}>Deadline: {new Date(m.pollDeadline).toLocaleString('en-IN', { timeZone: user.timezone || 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' })}</span>}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', minWidth: 400 }}>
                <thead>
                  <tr style={{ background: '#f5f3ff' }}>
                    <th style={{ padding: '7px 10px', textAlign: 'left', fontSize: 11, color: '#7c3aed', fontWeight: 700 }}>Date & Time (Your Timezone)</th>
                    {['✅ Yes', '❌ No', '🤔 Maybe'].map(l => <th key={l} style={{ padding: '7px 8px', fontSize: 11, color: 'var(--gray5)', textAlign: 'center', fontWeight: 700 }}>{l}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {(m.pollSlots || []).map(slot => {
                   const localSlotTime = (() => { try { return new Intl.DateTimeFormat('en-US', { timeZone: user.timezone || 'Asia/Kolkata', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(`${slot.date}T${slot.time}:00+05:30`)); } catch { return `${slot.date} ${slot.time}`; } })(); 
                    const existingResp = (m.pollResponses || []).find(r => String(r.participant?._id || r.participant) === String(user._id));
                    const existingVote = existingResp?.votes?.find(v => String(v.slotId) === String(slot._id))?.status;
                    const current = (pollVotes[m._id] || {})[slot._id] || existingVote || null;
                    return (
                      <tr key={slot._id} style={{ borderTop: '1px solid var(--gray2)' }}>
                       <td style={{ padding: '8px 10px', fontSize: 12 }}>
                          <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--gray9)' }}>{localSlotTime}</div>
                          <div style={{ fontSize: 10, color: 'var(--gray4)', marginTop: 2 }}>{slot.date} {slot.time} IST</div>
                        </td> 
                        {['yes', 'no', 'maybe'].map(st => {
                          const cfg = { yes: { bg: '#dcfce7', color: '#16a34a', border: '#86efac' }, no: { bg: '#fee2e2', color: '#dc2626', border: '#fca5a5' }, maybe: { bg: '#fef3c7', color: '#d97706', border: '#fcd34d' } }[st];
                          return (
                            <td key={st} style={{ padding: '6px 4px', textAlign: 'center' }}>
                              <button style={{ width: 32, height: 32, borderRadius: '50%', border: `2px solid ${current === st ? cfg.color : cfg.border}`, background: current === st ? cfg.color : cfg.bg, cursor: 'pointer', fontSize: 14, transition: 'all 0.15s' }}
                                onClick={() => setPollVotes(prev => ({ ...prev, [m._id]: { ...(prev[m._id] || {}), [slot._id]: st } }))}>
                                {current === st ? { yes: '✅', no: '❌', maybe: '🤔' }[st] : <span style={{ color: cfg.color, fontWeight: 700, fontSize: 11 }}>{st[0].toUpperCase()}</span>}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
              <button className="btn btn-primary btn-sm" onClick={() => submitPollVotes(m._id)} disabled={submittingPoll[m._id]}>
                {submittingPoll[m._id] ? '⏳ Saving...' : '✅ Submit Availability'}
              </button>
              {(() => { const r = (m.pollResponses || []).find(r2 => String(r2.participant?._id || r2.participant) === String(user._id)); return r ? <span style={{ fontSize: 12, color: 'var(--green)' }}>✔ Last submitted {new Date(r.submittedAt).toLocaleDateString()}</span> : null; })()}
            </div>
          </div>
        )}

        {/* Poll finalized — show confirmed time */}
        {m.isPoll && m.pollFinalized && (
          <div style={{ marginLeft: 12, marginTop: 10, background: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#16a34a', fontWeight: 700 }}>
            ✅ Meeting confirmed: {getLocalTime(m.date, m.time)}
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 400, marginTop: 3 }}>
              {TZ_NAMES[user.timezone] || user.timezone} · IST: {m.date} {m.time}
            </div>
          </div>
        )}

        {/* Regular RSVP — only for upcoming non-poll meetings */}
        {!completed && !m.isPoll && (
          <div style={{ marginLeft: 12, marginTop: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>YOUR REPLY:</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {Object.entries(RSVP_CFG).map(([status, cfg]) => (
                <button key={status} onClick={() => handleRsvp(m._id, status)}
                  style={{
                    padding: '8px 16px', borderRadius: 8, border: `2px solid ${cfg.border}`,
                    background: myRsvp === status ? cfg.color : cfg.bg,
                    color: myRsvp === status ? '#fff' : cfg.color,
                    cursor: 'pointer', fontWeight: 700, fontSize: 13,
                    transition: 'all 0.18s', fontFamily: 'inherit',
                  }}>
                  {cfg.emoji} {cfg.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* For completed: show what RSVP was */}
        {completed && (
          <div style={{ marginLeft: 12, marginTop: 8, fontSize: 12, color: 'var(--gray5)' }}>
            Your response was: {RSVP_CFG[myRsvp]?.emoji} {RSVP_CFG[myRsvp]?.label || 'No response'}
          </div>
        )}

        {m.description && (
          <div style={{ marginLeft: 12, marginTop: 8, fontSize: 12, color: 'var(--gray5)', fontStyle: 'italic' }}>📝 {m.description}</div>
        )}

        {/* Issue 1: Action buttons — disable all for completed meetings */}
        {!completed && (
          <div className="mc-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setReminderMeeting(m)}>⏰ Remind Me</button>
            <button className="btn btn-ghost btn-sm" onClick={() => downloadICS(m)}>📅 Add to Calendar</button>
            <a href={getGoogleCalendarUrl(m)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">🟢 Google Calendar</a>
            {canManage && (
              <button className="btn btn-secondary btn-sm" onClick={() => setAddParticipantMeeting(m)}>
                ➕ Add Person
              </button>
            )}
          </div>
        )}

        {/* Issue 5: Co-admin AND admin can see all participants */}
        {canManage && (m.invitedParticipants || []).length > 0 && (
          <div style={{ marginLeft: 12, marginTop: 8, background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 8, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              ⭐ All Participants ({(m.invitedParticipants || []).length})
            </div>
            {(m.invitedParticipants || []).map(p => {
              const rsvp = (m.rsvps || []).find(r => String(r.participant) === String(p._id));
              const st = rsvp?.status || 'pending';
              const stMap = { yes: '✅ Joining', no: "❌ Can't join", maybe: '🤔 Maybe', already_in: '👤 Already in', pending: '⏳ Pending' };
              return (
                <div key={p._id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--gray2)' }}>
                  <div className="avatar av-part" style={{ width: 28, height: 28, fontSize: 10, flexShrink: 0 }}>{p.name?.slice(0, 2).toUpperCase()}</div>
                  <div style={{ flex: 1, fontSize: 12 }}>
                    <div style={{ fontWeight: 600 }}>{p.name}</div>
                    <div style={{ color: 'var(--gray4)', fontSize: 11 }}>{p.email}</div>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--gray5)' }}>{stMap[st]}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <header className="topbar">
        <button className="mobile-menu-btn" onClick={() => setMobileSidebarOpen(v => !v)} aria-label="Menu">☰</button>
        <div className="logo" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
  <img src="/ecg_lab.png" alt="ECG Lab" style={{ height: 52, width: 'auto', objectFit: 'contain' }} />
  <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.3px' }}>Meeting<em> Scheduler</em></span>
</div>
        <div className="topbar-ist" title={user?.timezone || 'Asia/Kolkata'}>
          {(() => {
            const tz = user?.timezone || 'Asia/Kolkata';
            const flag = tz.startsWith('Asia/Kolkata') ? '🇮🇳' : tz.startsWith('America/') ? '🌎' : tz.startsWith('Europe/') ? '🌍' : tz.startsWith('Asia/') ? '🌏' : '🌐';
            const tzShort = TZ_NAMES[tz]?.match(/[(]([^)]+)[)]/)?.[1] || tz.split('/')[1] || tz;
            return `${flag} ${tzShort} ${headerTime}`;
          })()}
        </div>
        <span className="badge badge-blue">👤 Participant</span>
        <div className="topbar-user">{user.name}</div>
        <div style={{ position: 'relative' }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowNotifs(v => !v)} style={{ position: 'relative', padding: '7px 12px' }}>
            🔔 {unseenCount > 0 && <span style={{ position: 'absolute', top: 2, right: 2, background: 'var(--red)', color: '#fff', fontSize: 9, width: 16, height: 16, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>{unseenCount > 9 ? '9+' : unseenCount}</span>}
          </button>
          {showNotifs && <NotificationPanel onClose={() => { setShowNotifs(false); setUnseenCount(0); }} />}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onLogout}>Sign Out</button>
      </header>

      <div className="layout">
        <div className={`sidebar-overlay ${mobileSidebarOpen ? 'mobile-open' : ''}`} onClick={() => setMobileSidebarOpen(false)} />
        <nav className={`sidebar ${mobileSidebarOpen ? 'mobile-open' : ''}`}>
          <div className="sidebar-section">Main</div>
          <button className={`nav-btn ${panel === 'meetings' ? 'active' : ''}`} onClick={() => { navigateTo('meetings'); setMobileSidebarOpen(false); }}><span className="ni">📅</span>My Meetings</button>
<button className={`nav-btn ${panel === 'groups' ? 'active' : ''}`} onClick={() => { navigateTo('groups'); setMobileSidebarOpen(false); }}><span className="ni">👥</span>My Groups</button>
<button className={`nav-btn ${panel === 'join' ? 'active' : ''}`} onClick={() => { navigateTo('join'); setMobileSidebarOpen(false); }}><span className="ni">🔗</span>Join a Group</button>
<button className={`nav-btn ${panel === 'timezones' ? 'active' : ''}`} onClick={() => { navigateTo('timezones'); setMobileSidebarOpen(false); }}><span className="ni">🌍</span>Time Zones</button>
          <hr className="nav-divider" />
          <button className={`nav-btn ${panel === 'settings' ? 'active' : ''}`} onClick={() => { navigateTo('settings'); setMobileSidebarOpen(false); }}><span className="ni">⚙️</span>Settings</button>
        </nav>

        <main className="content">

          {/* ── MY MEETINGS ── */}
          {panel === 'meetings' && (
            <div>
              <div className="page-head">
                <div className="page-title">📅 My Meetings</div>
                <div className="page-sub">Meetings you've been invited to · Times shown in your timezone ({TZ_NAMES[user.timezone] || user.timezone})</div>
              </div>

              {/* Issue 4: Stats with solid visible colors */}
              <div className="stats-grid">
                {[
                  { num: meetings.length, lbl: 'Total Invites', icon: '📅', color: '#2563eb' },
                  { num: meetings.filter(m => !isCompleted(m)).length, lbl: 'Upcoming', icon: '🔜', color: '#16a34a' },
                  { num: meetings.filter(m => getMyRsvp(m) === 'yes').length, lbl: 'Confirmed', icon: '✅', color: '#16a34a' },
                  { num: meetings.filter(m => getMyRsvp(m) === 'pending' && !isCompleted(m)).length, lbl: 'Awaiting Reply', icon: '⏳', color: '#d97706' },
                ].map(({ num, lbl, icon, color }) => (
                  <div key={lbl} className="stat-card">
                    <div className="stat-num">{num}</div>
                    <div className="stat-lbl">{lbl}</div>
                    <div style={{ fontSize: 32, filter: 'none', opacity: 1 }}>{icon}</div>
                  </div>
                ))}
              </div>

              {/* Issue 3: Filter tabs — same as admin dashboard */}
              <div className="card">
                <div className="card-head">
                  <div className="card-title">
                    {meetingFilter === 'upcoming' ? '🔜 Upcoming Meetings' : meetingFilter === 'completed' ? '✔ Completed Meetings' : '📅 All Meetings'}
                    {filteredMeetings.length > 0 && <span className="card-sub"> ({filteredMeetings.length})</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[['upcoming', 'Upcoming'], ['completed', 'Completed'], ['all', 'All']].map(([val, lbl]) => (
                      <button key={val}
                        className={`btn btn-xs ${meetingFilter === val ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setMeetingFilter(val)}>
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredMeetings.length === 0 ? (
                  <div className="empty">
                    <div className="big">{meetingFilter === 'completed' ? '✔' : '📅'}</div>
                    No {meetingFilter !== 'all' ? meetingFilter : ''} meetings yet.
                    {meetingFilter === 'upcoming' && <> <button className="link-btn" onClick={() => setPanel('join')}>Join a group</button> to receive invites.</>}
                  </div>
                ) : (
                  filteredMeetings
                    .sort((a, b) => isCompleted(a) === isCompleted(b) ? a.date.localeCompare(b.date) : isCompleted(a) ? 1 : -1)
                    .map(m => renderMeetingCard(m))
                )}
              </div>
            </div>
          )}

          {/* ── MY GROUPS ── */}
          {panel === 'groups' && (
            <div>
              <div className="page-head"><div className="page-title">👥 My Groups</div><div className="page-sub">Groups you're a member of.</div></div>
              {groups.length === 0 ? (
                <div className="empty"><div className="big">👥</div>Not in any groups yet. <button className="link-btn" onClick={() => setPanel('join')}>Join a group</button></div>
              ) : groups.map(g => {
                const myMember = g.members.find(m => m.user && String(m.user._id || m.user) === String(user._id));
                const approved = g.members.filter(m => m.status === 'approved' && m.user);
                const isCoAdmin = myMember?.role === 'co-admin';
                const joinUrl = `${window.location.origin}/join/${g.joinCode}`;

                const copyJoinLink = () => {
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(joinUrl)
                      .then(() => notify('Join link copied! 📋', 'ok'))
                      .catch(() => fallbackCopy(joinUrl));
                  } else {
                    fallbackCopy(joinUrl);
                  }
                };
                const fallbackCopy = (text) => {
                  const ta = document.createElement('textarea');
                  ta.value = text;
                  ta.style.position = 'fixed';
                  ta.style.opacity = '0';
                  document.body.appendChild(ta);
                  ta.select();
                  try { document.execCommand('copy'); notify('Join link copied! 📋', 'ok'); }
                  catch { notify('Could not copy — please copy manually', 'err'); }
                  document.body.removeChild(ta);
                };

                return (
                  <div key={g._id} className="card">
                    <div className="card-head">
                      <div className="card-title">{g.name}</div>
                      <span className={`badge ${isCoAdmin ? 'badge-teal' : 'badge-blue'}`}>
                        {isCoAdmin ? '⭐ Co-Admin' : '👤 Member'}
                      </span>
                    </div>
                    {g.description && <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 10 }}>{g.description}</p>}
                    <div style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 10 }}>👑 Admin: {g.admin?.name} · {approved.length} members</div>

                    {/* Co-admins can see join link and copy it */}
                    {isCoAdmin && (
                      <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 12, color: 'var(--blue2)', fontWeight: 600, flex: 1, wordBreak: 'break-all' }}>🔗 {joinUrl}</span>
                        <button className="btn btn-secondary btn-xs" onClick={copyJoinLink}>Copy</button>
                      </div>
                    )}

                    {/* Co-admins can see the full member list with remove power */}
                    {isCoAdmin && approved.length > 0 && (
                      <div style={{ border: '1px solid var(--gray2)', borderRadius: 8, overflow: 'hidden', marginBottom: 8 }}>
                        <div style={{ background: 'var(--gray1)', padding: '7px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          ⭐ Co-Admin View — All Members ({approved.length})
                        </div>
                        {approved.filter(m => m.user).map((m, i) => {
                          const u = m.user;
                          const uId = String(u._id || u);
                          const isSelf = uId === String(user._id);
                          const isGroupAdmin = m.role === 'admin';
                          return (
                            <div key={uId} style={{
                              display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
                              borderBottom: i < approved.length - 1 ? '1px solid var(--gray2)' : 'none',
                              background: '#fff',
                            }}>
                              <div className={`avatar ${m.role === 'admin' ? 'av-admin' : 'av-part'}`}
                                style={{ width: 34, height: 34, fontSize: 12, flexShrink: 0 }}>
                                {(u.name || 'U').slice(0, 2).toUpperCase()}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--gray8)' }}>
                                  {u.name}
                                  {isSelf && <span style={{ fontSize: 10, color: 'var(--gray4)', marginLeft: 6 }}>(you)</span>}
                                </div>
                                <div style={{ fontSize: 11, color: 'var(--gray4)' }}>{u.email}</div>
                              </div>
                              <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div>
                                  <span className={`badge ${m.role === 'admin' ? 'badge-indigo' : m.role === 'co-admin' ? 'badge-teal' : 'badge-blue'}`} style={{ fontSize: 10 }}>
                                    {m.role === 'admin' ? '👑 Admin' : m.role === 'co-admin' ? '⭐ Co-Admin' : '👤 Member'}
                                  </span>
                                  <div style={{ fontSize: 10, color: 'var(--gray4)', marginTop: 3 }}>
                                    {TZ_NAMES[u.timezone]?.split('(')[1]?.replace(')', '') || u.timezone?.split('/')[1] || ''}
                                  </div>
                                </div>
                                {/* Co-admin can remove anyone except the group admin */}
                                {!isGroupAdmin && (
                                  <button className="btn btn-danger btn-xs" title="Remove from group"
                                    onClick={() => removeGroupMember(g._id, uId)}>
                                    ✕
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Co-admin full action buttons */}
                    {isCoAdmin && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        <button className="btn btn-secondary btn-sm"
                          onClick={() => setAddGroupMember({ groupId: g._id, groupName: g.name })}>
                          ➕ Add Member Manually
                        </button>
                        <button className="btn btn-ghost btn-sm"
                          onClick={async () => {
                            try {
                              const newMode = g.joinMode === 'auto' ? 'manual' : 'auto';
                              await groupsAPI.update(g._id, { joinMode: newMode });
                              setGroups(prev => prev.map(gr => gr._id === g._id ? { ...gr, joinMode: newMode } : gr));
                              notify(`Switched to ${newMode === 'auto' ? 'Auto-Accept' : 'Manual Approval'}`, 'ok');
                            } catch (err) { notify(err.response?.data?.message || 'Failed', 'err'); }
                          }}>
                          {g.joinMode === 'auto' ? '🔒 Switch to Manual Approval' : '⚡ Switch to Auto-Accept'}
                        </button>
                        <button className="btn btn-danger btn-sm"
                          onClick={() => {
                            if (window.confirm(`Delete group "${g.name}"? This cannot be undone.`)) {
                              groupsAPI.delete(g._id)
                                .then(() => {
                                  setGroups(prev => prev.filter(gr => gr._id !== g._id));
                                  notify(`Group "${g.name}" deleted`, 'info');
                                })
                                .catch(err => notify(err.response?.data?.message || 'Failed to delete', 'err'));
                            }
                          }}>
                          🗑 Delete Group
                        </button>
                      </div>
                    )}

                    {myMember?.status === 'pending' && (
                      <div style={{ marginTop: 8, background: 'var(--yellow-light)', border: '1px solid #fcd34d', borderRadius: 7, padding: '8px 12px', fontSize: 12, color: 'var(--yellow)' }}>
                        ⏳ Your join request is pending approval.
                      </div>
                    )}

                    {/* Exit Group button — only for approved members, not for admin */}
                    {myMember?.status === 'approved' && myMember?.role !== 'admin' && (
                      <div style={{ marginTop: 12 }}>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            if (window.confirm(`Are you sure you want to leave "${g.name}"? You will need to rejoin using the group link.`)) {
                             groupsAPI.removeMember(g._id, String(user._id))
                                .then(() => {
                                  setGroups(prev => prev.filter(gr => gr._id !== g._id));
                                  setMeetings(prev => prev.filter(m => String(m.group) !== String(g._id)));
                                  notify(`You have left "${g.name}" and been removed from its meetings`, 'info');
                                })
                                .catch(err => notify(err.response?.data?.message || 'Failed to leave group', 'err'));
                            }
                          }}>
                          🚪 Leave Group
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── JOIN GROUP ── */}
          {panel === 'join' && (
            <div>
              <div className="page-head"><div className="page-title">🔗 Join a Group</div><div className="page-sub">Paste the join URL from your admin.</div></div>
              <div className="card">
                <div style={{ display: 'flex', gap: 10 }}>
                  <input placeholder="Paste join URL or enter join code..." value={joinCode}
                    onChange={e => {
                      const val = e.target.value;
                      setJoinCode(val);
                      setJoinInfo(null);
                      const match = val.match(/\/join\/([a-f0-9]+)/);
                      if (match) setJoinCode(match[1]);
                    }}
                    style={{ flex: 1 }} />
                  <button className="btn btn-secondary" onClick={lookupJoinCode}>🔍 Look Up</button>
                </div>
                {joinInfo && (
                  <div style={{ marginTop: 16, background: 'var(--surface)', border: '1.5px solid var(--blue-mid)', borderRadius: 10, padding: 18 }}>
                    <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>{joinInfo.name}</div>
                    {joinInfo.description && <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 10 }}>{joinInfo.description}</div>}
                    <div style={{ fontSize: 13, marginBottom: 4 }}>👑 Admin: {joinInfo.admin?.name}</div>
                    <div style={{ fontSize: 13, marginBottom: 16 }}>👥 {joinInfo.memberCount} members · {joinInfo.joinMode === 'auto' ? '⚡ Auto-accept' : '🔒 Requires approval'}</div>
                    <button className="btn btn-primary" onClick={joinGroup} disabled={joining}>
                      {joining ? 'Joining...' : joinInfo.joinMode === 'auto' ? '✅ Join Now' : '📨 Request to Join'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── TIME ZONES ── */}
          {panel === 'timezones' && (
            <TimezonesPanel
              activeTimezones={activeTimezones}
              onUpdate={(tzs) => setActiveTimezones(tzs)}
              notify={notify}
              user={user}
            />
          )}

          {/* ── SETTINGS ── */}
           {panel === 'settings' && (
            <div>
              <div className="page-head"><div className="page-title">⚙️ Settings</div></div>
              <div className="card">
                <div className="card-title" style={{ marginBottom: 8 }}>👤 Profile</div>
                <ProfileSettings user={user} notify={notify} onUpdated={(updated) => onProfileUpdate?.(updated)} />
              </div>
              <div className="card">
                <div className="card-title" style={{ marginBottom: 8 }}>🔐 Change Password</div> 
                <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 16 }}>
                  A 6-digit OTP will be sent to your email for verification.
                </p>
                <button className="btn btn-primary" onClick={() => setShowChangePassword(true)}>🔐 Change Password</button>
              </div>
            </div>
          )}
        </main>
      </div>

      {reminderMeeting && (
        <PersonalReminderModal meeting={reminderMeeting} onClose={() => setReminderMeeting(null)} notify={notify} />
      )}
      {showChangePassword && (
        <ChangePasswordModal onClose={() => setShowChangePassword(false)} forced={false} notify={notify} />
      )}
      {addGroupMember && (
        <AddGroupMemberModal
          groupId={addGroupMember.groupId}
          onAdded={(updatedGroup) => setGroups(prev => prev.map(g => g._id === updatedGroup._id ? updatedGroup : g))}
          onClose={() => setAddGroupMember(null)}
          notify={notify}
        />
      )}
        
        {addParticipantMeeting && (() => {
        const grp = groups.find(g => String(g._id) === String(addParticipantMeeting.group));
        const groupMembers = grp
          ? grp.members.filter(mm => mm.status === 'approved' && mm.user).map(mm => ({ _id: String(mm.user._id || mm.user), name: mm.user.name, email: mm.user.email, timezone: mm.user.timezone }))
          : [];
        const existingParticipantIds = (addParticipantMeeting.invitedParticipants || []).map(p => String(p._id || p));
        return (
          <AddParticipantToMeetingModal
            meetingId={addParticipantMeeting._id}
            existingParticipantIds={existingParticipantIds}
            groupMembers={groupMembers}
            onAdded={(updatedMeeting) => setMeetings(prev => prev.map(mm => mm._id === updatedMeeting._id ? updatedMeeting : mm))}
            onClose={() => setAddParticipantMeeting(null)}
            notify={notify}
          />
        );
      })()}

     {liveNotif && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, width: 300, background: '#fff', border: '1.5px solid var(--blue-mid)', borderRadius: 12, padding: 16, boxShadow: '0 8px 30px rgba(0,0,0,0.12)', zIndex: 1000 }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>🔔 {liveNotif.title}</div>
          <div style={{ fontSize: 12, color: 'var(--gray5)' }}>{liveNotif.message}</div>
          <button onClick={() => setLiveNotif(null)} style={{ position: 'absolute', top: 8, right: 10, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray4)', fontSize: 14 }}>✕</button>
        </div>
      )}
    </>
  );
}

function ProfileSettings({ user, notify, onUpdated }) {
  const [name, setName] = useState(user.name || '');
  const [loading, setLoading] = useState(false);

  const save = async () => {
    if (!name.trim()) { notify('Name cannot be empty', 'err'); return; }
    setLoading(true);
    try {
      const { authAPI } = await import('../utils/api');
      const { data } = await authAPI.updateProfile({ name: name.trim() });
      notify('Name updated ✅ — it will now show everywhere', 'ok');
      onUpdated?.(data);
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to update name', 'err');
    } finally { setLoading(false); }
  };

  return (
    <div>
      <div className="form-grid">
        <div className="fg full">
          <label>Full Name</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
        </div>
      </div>
      <hr className="divider" />
      <button className="btn btn-primary btn-sm" onClick={save} disabled={loading || name.trim() === user.name}>
        {loading ? '⏳ Saving...' : '💾 Save Name'}
      </button>
    </div>
  );
}
