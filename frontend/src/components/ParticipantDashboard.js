import { useState, useEffect } from 'react';
import { meetingsAPI, groupsAPI, notificationsAPI } from '../utils/api';
import PersonalReminderModal from './PersonalReminderModal';
import { downloadICS, getGoogleCalendarUrl } from '../utils/calendar';
import ChangePasswordModal from './ChangePasswordModal';
import { TZ_NAMES } from '../utils/timezones';
import NotificationPanel from './NotificationPanel';
import TimezonesPanel from './TimezonesPanel';

// Fix 6: Replace 🏃 with a proper "already in" icon
const RSVP_CFG = {
  yes:        { emoji: '✅', label: "I'll join",   color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  no:         { emoji: '❌', label: "Can't join",  color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  maybe:      { emoji: '🤔', label: 'Maybe',       color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  already_in: { emoji: '👤', label: 'Already in',  color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
};

export default function ParticipantDashboard({ user, onLogout, notify, socket }) {
  const [meetings, setMeetings] = useState([]);
  const [groups, setGroups] = useState([]);
  const [panel, setPanel] = useState('meetings');
  const [meetingFilter, setMeetingFilter] = useState('upcoming');
  const [joinCode, setJoinCode] = useState('');
  const [joinInfo, setJoinInfo] = useState(null);
  const [joining, setJoining] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [liveNotif, setLiveNotif] = useState(null);
  const [reminderMeeting, setReminderMeeting] = useState(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [istTime, setIstTime] = useState('');
  const [activeTimezones, setActiveTimezones] = useState(
    user?.activeTimezones?.length ? user.activeTimezones : ['Asia/Kolkata', 'America/New_York', 'Europe/London']
  );

  useEffect(() => {
    const tick = () => setIstTime(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date()));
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
              </>
          }
        </div>

        {/* Local time block — only for upcoming */}
        {!completed && (
          <div style={{ marginLeft: 12, marginBottom: 8, background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 7, padding: '8px 12px', display: 'inline-block' }}>
            <div style={{ fontSize: 11, color: 'var(--blue2)', fontWeight: 700 }}>🕐 Your Local Time</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--blue)' }}>{localTime}</div>
            <div style={{ fontSize: 10, color: 'var(--gray4)' }}>{TZ_NAMES[user.timezone] || user.timezone}</div>
          </div>
        )}

        <div className="mc-meta">
          <div className="mc-meta-item">📅 {m.date}</div>
          <div className="mc-meta-item">⏰ {m.time} IST</div>
          <div className="mc-meta-item">⏱ {m.duration}min</div>
          <div className="mc-meta-item">📡 {m.platform}</div>
          {m.admin && <div className="mc-meta-item">👤 By {m.admin.name}</div>}
          {m.link && !completed && (
            <div className="mc-meta-item">
              <a href={m.link} target="_blank" rel="noreferrer" className="btn btn-primary btn-xs" style={{ textDecoration: 'none' }}>🔗 Join Now</a>
            </div>
          )}
        </div>

        {/* RSVP — only for upcoming */}
        {!completed && (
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
              <button className="btn btn-secondary btn-sm"
                onClick={async () => {
                  const name = window.prompt('Participant name:');
                  const email = window.prompt('Participant email:');
                  if (!name || !email) return;
                  try {
                    const { default: API } = await import('../utils/api');
                    await API.post(`/meetings/${m._id}/add-participant`, { name, email, timezone: 'Asia/Kolkata' });
                    meetingsAPI.getAll().then(r => setMeetings(r.data));
                    notify(`${name} added ✅`, 'ok');
                  } catch { notify('Failed to add', 'err'); }
                }}>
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
        <div className="logo">Meeting<em> Scheduler</em></div>
        <div className="topbar-ist">🇮🇳 IST {istTime}</div>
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
        <nav className="sidebar">
          <div className="sidebar-section">Main</div>
          <button className={`nav-btn ${panel === 'meetings' ? 'active' : ''}`} onClick={() => setPanel('meetings')}><span className="ni">📅</span>My Meetings</button>
          <button className={`nav-btn ${panel === 'groups' ? 'active' : ''}`} onClick={() => setPanel('groups')}><span className="ni">👥</span>My Groups</button>
          <button className={`nav-btn ${panel === 'join' ? 'active' : ''}`} onClick={() => setPanel('join')}><span className="ni">🔗</span>Join a Group</button>
          <button className={`nav-btn ${panel === 'timezones' ? 'active' : ''}`} onClick={() => setPanel('timezones')}><span className="ni">🌍</span>Time Zones</button>
          <hr className="nav-divider" />
          <button className={`nav-btn ${panel === 'settings' ? 'active' : ''}`} onClick={() => setPanel('settings')}><span className="ni">⚙️</span>Settings</button>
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
                const myMember = g.members.find(m => String(m.user._id || m.user) === String(user._id));
                const approved = g.members.filter(m => m.status === 'approved');
                return (
                  <div key={g._id} className="card">
                    <div className="card-head">
                      <div className="card-title">{g.name}</div>
                      <span className={`badge ${myMember?.role === 'co-admin' ? 'badge-teal' : 'badge-blue'}`}>
                        {myMember?.role === 'co-admin' ? '⭐ Co-Admin' : '👤 Member'}
                      </span>
                    </div>
                    {g.description && <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 10 }}>{g.description}</p>}
                    <div style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 10 }}>👑 Admin: {g.admin?.name} · {approved.length} members</div>

                    {/* Co-admins can see the full member list */}
                    {myMember?.role === 'co-admin' && approved.length > 0 && (
                      <div style={{ border: '1px solid var(--gray2)', borderRadius: 8, overflow: 'hidden', marginBottom: 8 }}>
                        <div style={{ background: 'var(--gray1)', padding: '7px 14px', fontSize: 11, fontWeight: 700, color: 'var(--gray5)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          ⭐ Co-Admin View — All Members ({approved.length})
                        </div>
                        {approved.map((m, i) => {
                          const u = m.user;
                          return (
                            <div key={String(u._id || u)} style={{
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
                                  {String(u._id || u) === String(user._id) && (
                                    <span style={{ fontSize: 10, color: 'var(--gray4)', marginLeft: 6 }}>(you)</span>
                                  )}
                                </div>
                                <div style={{ fontSize: 11, color: 'var(--gray4)' }}>{u.email}</div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <span className={`badge ${m.role === 'admin' ? 'badge-indigo' : m.role === 'co-admin' ? 'badge-teal' : 'badge-blue'}`} style={{ fontSize: 10 }}>
                                  {m.role === 'admin' ? '👑 Admin' : m.role === 'co-admin' ? '⭐ Co-Admin' : '👤 Member'}
                                </span>
                                <div style={{ fontSize: 10, color: 'var(--gray4)', marginTop: 3 }}>
                                  {TZ_NAMES[u.timezone]?.split('(')[1]?.replace(')', '') || u.timezone?.split('/')[1] || ''}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {myMember?.status === 'pending' && (
                      <div style={{ marginTop: 8, background: 'var(--yellow-light)', border: '1px solid #fcd34d', borderRadius: 7, padding: '8px 12px', fontSize: 12, color: 'var(--yellow)' }}>
                        ⏳ Your join request is pending approval.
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
