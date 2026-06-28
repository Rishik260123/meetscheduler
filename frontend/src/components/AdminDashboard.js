import { useState, useEffect } from 'react';
import API, { meetingsAPI, groupsAPI, notificationsAPI, credentialsAPI } from '../utils/api';
import { TZ_NAMES, TZ_GROUPS } from '../utils/timezones';
import TimezonesPanel from './TimezonesPanel';
import OverlapFinder from './OverlapFinder';
import AgendaPanel from './AgendaPanel';
import Analytics from './Analytics';
import NotificationPanel from './NotificationPanel';
import * as XLSX from 'xlsx';
import BulkImportModal from './BulkImportModal';
import ChangePasswordModal from './ChangePasswordModal';
import AttendanceModal from './AttendanceModal';
import ReminderModal from './ReminderModal';
import RescheduleModal from './RescheduleModal';
import { downloadICS, getGoogleCalendarUrl } from '../utils/calendar';

const PLATFORMS = ['Zoom', 'Google Meet', 'Microsoft Teams', 'Webex', 'Skype', 'Phone Call', 'In-Person', 'Other'];

const RSVP_CFG = {
  yes:        { emoji: '✅', label: 'Joining',      cls: 'badge-green',  color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  no:         { emoji: '❌', label: "Can't join",   cls: 'badge-red',    color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  maybe:      { emoji: '🤔', label: 'Maybe',        cls: 'badge-yellow', color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  already_in: { emoji: '👤', label: 'Already in',  cls: 'badge-teal',   color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
  pending:    { emoji: '⏳', label: 'Pending',      cls: 'badge-gray',   color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1' },
};

// ─── ADD PARTICIPANT MODAL ────────────────────────────────────────────────────
function AddParticipantModal({ meetingId, onAdded, onClose, notify }) {
  const [form, setForm] = useState({ name: '', email: '', timezone: 'Asia/Kolkata' });
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!form.name || !form.email) { notify('Name and email required', 'err'); return; }
    setLoading(true);
    try {
      const { data } = await API.post(`/meetings/${meetingId}/add-participant`, form);
      onAdded(data.meeting);
      notify(`${form.name} added ✅`, 'ok');
      onClose();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to add', 'err');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <div className="modal-head">
          <div className="modal-title">➕ Add Participant Manually</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 16 }}>
            Add someone directly to this meeting. If they don't have a MeetSync account, one will be created for them.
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
            <div className="fg full">
              <label>Timezone</label>
              <select value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })}>
                {Object.entries(TZ_GROUPS).map(([group, tzList]) => (
                  <optgroup key={group} label={group}>
                    {tzList.map(tz => <option key={tz} value={tz}>{TZ_NAMES[tz]}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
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

// ─── NOTIFY MODAL ─────────────────────────────────────────────────────────────
function NotifyModal({ meeting, onClose, notify }) {
  const participants = meeting.invitedParticipants || [];
  const [mode, setMode] = useState('all'); // 'all' | 'select' | 'exclude'
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(false);

  const toggle = (id) => setSelected(prev =>
    prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
  );

  const handleSend = async () => {
    setLoading(true);
    try {
      const payload =
        mode === 'all' ? { sendToAll: true } :
        mode === 'select' ? { sendToAll: false, participantIds: selected } :
        { sendToAll: false, excludeIds: selected };

      const { data } = await API.post(`/meetings/${meeting._id}/notify`, payload);
      notify(data.message, 'ok');
      onClose();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to send', 'err');
    } finally { setLoading(false); }
  };

  const count = mode === 'all' ? participants.length :
    mode === 'select' ? selected.length :
    participants.length - selected.length;

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 500 }}>
        <div className="modal-head">
          <div className="modal-title">📧 Send Notification — {meeting.title}</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {/* Mode selector */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
            {[
              { key: 'all',     label: '📨 Send to All' },
              { key: 'select',  label: '✅ Select Recipients' },
              { key: 'exclude', label: '🚫 Exclude Some' },
            ].map(({ key, label }) => (
              <button key={key} className={`btn btn-sm ${mode === key ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => { setMode(key); setSelected([]); }}>
                {label}
              </button>
            ))}
          </div>

          {mode !== 'all' && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>
                {mode === 'select' ? 'Check participants to INCLUDE:' : 'Check participants to EXCLUDE:'}
              </div>
              {participants.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--gray4)' }}>No participants in this meeting.</div>
              ) : (
                <div style={{ border: '1px solid var(--gray2)', borderRadius: 8, overflow: 'hidden' }}>
                  {participants.map((p, i) => (
                    <label key={p._id} style={{
                      display: 'grid', gridTemplateColumns: '28px 36px 1fr auto',
                      alignItems: 'center', gap: 10, padding: '10px 14px',
                      borderBottom: i < participants.length - 1 ? '1px solid var(--gray2)' : 'none',
                      cursor: 'pointer', background: selected.includes(String(p._id)) ? 'var(--blue-light)' : '#fff',
                      transition: 'background 0.15s',
                    }}>
                      <input type="checkbox" checked={selected.includes(String(p._id))}
                        onChange={() => toggle(String(p._id))} style={{ margin: 0 }} />
                      <div className="avatar av-part" style={{ width: 32, height: 32, fontSize: 11 }}>
                        {p.name?.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--gray8)' }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--gray4)' }}>{p.email}</div>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--gray5)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {TZ_NAMES[p.timezone]?.split('(')[1]?.replace(')', '') || p.timezone?.split('/')[1] || ''}
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: 'var(--blue2)' }}>
            📨 Will send meeting invite email to <strong>{count}</strong> participant(s)
          </div>

          <div className="flex gap8">
            <button className="btn btn-primary" onClick={handleSend} disabled={loading || count === 0}>
              {loading ? 'Sending...' : `📧 Send to ${count} Participant(s)`}
            </button>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─── ADD GROUP MEMBER MODAL ───────────────────────────────────────────────────
function AddGroupMemberModal({ groupId, onAdded, onClose, notify }) {
  const [form, setForm] = useState({ name: '', email: '', timezone: 'Asia/Kolkata' });
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!form.name || !form.email) { notify('Name and email required', 'err'); return; }
    if (!form.email.includes('@')) { notify('Enter a valid email', 'err'); return; }
    setLoading(true);
    try {
      // Create user account if not exists, then add to group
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
            Manually add a participant to this group. If they don't have a MeetSync account, one will be created automatically.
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
            <div className="fg full">
              <label>Timezone</label>
              <select value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })}>
                {Object.entries(TZ_GROUPS).map(([group, tzList]) => (
                  <optgroup key={group} label={group}>
                    {tzList.map(tz => <option key={tz} value={tz}>{TZ_NAMES[tz]}</option>)}
                  </optgroup>
                ))}
              </select>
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

// ─── CUSTOM CONFIRM DIALOG ────────────────────────────────────────────────────
function ConfirmDialog({ message, onConfirm, onCancel }) {
  return (
    <div className="modal-overlay">
      <div className="modal" style={{ maxWidth: 360 }}>
        <div className="modal-body" style={{ paddingTop: 28, textAlign: 'center' }}>
          <div style={{ fontSize: 40, marginBottom: 14 }}>⚠️</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--gray8)', marginBottom: 8 }}>Confirm Action</div>
          <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 24, lineHeight: 1.6 }}>{message}</div>
          <div className="flex gap8" style={{ justifyContent: 'center' }}>
            <button className="btn btn-danger" onClick={onConfirm}>Yes, proceed</button>
            <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── MAIN ADMIN DASHBOARD ─────────────────────────────────────────────────────
export default function AdminDashboard({ user, onLogout, activeTimezones, onTzUpdate, notify, socket }) {
  const [panel, setPanel] = useState('dashboard');
  const [nowTs, setNowTs] = useState(Date.now()); // needed for countdown
  const [meetings, setMeetings] = useState([]);
  const [groups, setGroups] = useState([]);
  const [unseenCount, setUnseenCount] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [istTime, setIstTime] = useState('');
  const [clashInfo, setClashInfo] = useState(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [expandedRsvp, setExpandedRsvp] = useState({});
  const [liveNotif, setLiveNotif] = useState(null);
  const [addParticipantMeeting, setAddParticipantMeeting] = useState(null);
  const [notifyMeeting, setNotifyMeeting] = useState(null);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [attendanceMeeting, setAttendanceMeeting] = useState(null);
  const [reminderMeeting, setReminderMeeting] = useState(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [sendingCreds, setSendingCreds] = useState(null); // groupId being processed
  const [addGroupMember, setAddGroupMember] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [rescheduleMeeting, setRescheduleMeeting] = useState(null);
  const [meetingFilter, setMeetingFilter] = useState('all'); // 'all'|'upcoming'|'completed'

  const [meetForm, setMeetForm] = useState({
    title: '', date: new Date().toISOString().split('T')[0], time: '',
    description: '', duration: 60, platform: 'Zoom', link: '',
    recurrence: 'none', priority: 'normal', groupId: '', excludedIds: [], sendEmails: true,
  });
  const [groupForm, setGroupForm] = useState({ name: '', description: '', joinMode: 'manual' });

  useEffect(() => {
    const tick = () => setIstTime(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date()));
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    meetingsAPI.getAll().then(r => setMeetings(r.data)).catch(() => {});
    groupsAPI.getAll().then(r => setGroups(r.data)).catch(() => {});
    notificationsAPI.getUnseenCount().then(r => setUnseenCount(r.data.count)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.on('notification', (n) => {
      setUnseenCount(c => c + 1);
      setLiveNotif(n);
      setTimeout(() => setLiveNotif(null), 5000);
      if (n.type === 'join_request') groupsAPI.getAll().then(r => setGroups(r.data)).catch(() => {});
    });
    // Refresh meetings when any RSVP comes in (real-time)
    socket.on('rsvp_update', () => {
      meetingsAPI.getAll().then(r => setMeetings(r.data)).catch(() => {});
    });
    return () => { socket.off('notification'); socket.off('rsvp_update'); };
  }, [socket]);

  // Clash check whenever date/time changes
  useEffect(() => {
    if (!meetForm.date || !meetForm.time) { setClashInfo(null); return; }
    const t = setTimeout(async () => {
      const selectedGroup = groups.find(g => g._id === meetForm.groupId);
      const pIds = selectedGroup
        ? selectedGroup.members.filter(m => m.status === 'approved' && String(m.user._id || m.user) !== String(user._id)).map(m => String(m.user._id || m.user))
        : [];
      try {
        const { data } = await meetingsAPI.checkClash({ date: meetForm.date, time: meetForm.time, duration: meetForm.duration, participantIds: pIds });
        setClashInfo(data);
      } catch {}
    }, 600);
    return () => clearTimeout(t);
  }, [meetForm.date, meetForm.time, meetForm.duration, meetForm.groupId]);

  // ── In-app RSVP (updates DB directly, no email) ──
  const handleRsvp = async (meetingId, participantId, status) => {
    try {
      const { data } = await meetingsAPI.rsvp(meetingId, participantId, status);
      setMeetings(prev => prev.map(m => m._id === meetingId ? data : m));
      notify(`${RSVP_CFG[status]?.emoji} Reply set to ${RSVP_CFG[status]?.label}`, 'ok');
    } catch { notify('Reply update failed', 'err'); }
  };

  const createMeeting = async () => {
    if (!meetForm.title || !meetForm.date || !meetForm.time) { notify('Fill title, date & time!', 'err'); return; }
    if (!meetForm.link.trim()) { notify('Meeting link is required! Add your Zoom/Meet/Teams URL.', 'err'); return; }
    // Final time validation — re-check before submitting
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    if (meetForm.date === todayStr) {
      const [h, m] = meetForm.time.split(':').map(Number);
      const selected = h * 60 + m;
      const current = now.getHours() * 60 + now.getMinutes();
      if (selected <= current) {
        notify(`⚠️ Cannot schedule in the past! Current IST time is ${now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })}. Choose a future time.`, 'err');
        return;
      }
    }
    if (new Date(meetForm.date) < new Date(todayStr)) {
      notify('⚠️ Cannot schedule a meeting in the past! Please select today or a future date.', 'err');
      return;
    }
    try {
      const selectedGroup = groups.find(gr => gr._id === meetForm.groupId);
      const pIds = selectedGroup
        ? selectedGroup.members
            .filter(m => m.status === 'approved' && String(m.user._id || m.user) !== String(user._id) && !meetForm.excludedIds.includes(String(m.user._id || m.user)))
            .map(m => String(m.user._id || m.user))
        : [];
      const { data } = await meetingsAPI.create({ ...meetForm, participantIds: pIds });
      setMeetings(prev => [data.meeting, ...prev]);
      if (data.clashes?.length) notify(`⚠️ Created but ${data.clashes.length} clash(es) detected!`, 'err');
      else notify('Meeting scheduled! ✅', 'ok');

      // Auto-send login credentials to participants who have never logged in
      try {
        const meetingId = data.meeting._id;
        const { data: credData } = await credentialsAPI.send({ meetingId });
        if (credData.sent > 0) {
          notify(`📧 Login credentials sent to ${credData.sent} new participant(s) who haven't logged in yet`, 'ok');
        }
      } catch (e) {
        // Silently ignore credential errors — meeting was already created successfully
        console.log('Auto credentials send skipped:', e.message);
      }

      setMeetForm({ title: '', date: new Date().toISOString().split('T')[0], time: '', description: '', duration: 60, platform: 'Zoom', link: '', recurrence: 'none', priority: 'normal', groupId: '', excludedIds: [], sendEmails: true });
      setClashInfo(null);
    } catch (err) { notify(err.response?.data?.message || 'Failed to create meeting', 'err'); }
  };

  const deleteMeeting = (id) => {
    setConfirmDialog({
      message: 'Are you sure you want to delete this meeting? This action cannot be undone.',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await meetingsAPI.delete(id);
          setMeetings(prev => prev.filter(m => m._id !== id));
          notify('Meeting deleted', 'info');
        } catch { notify('Delete failed', 'err'); }
      },
    });
  };

  const downloadRsvpList = (meeting) => {
    const participants = meeting.invitedParticipants || [];
    if (!participants.length) { notify('No participants to export', 'err'); return; }

    const STATUS_LABEL = {
      yes: "I'll join", no: "Can't join", maybe: 'Maybe',
      already_in: 'Already in', pending: 'No response yet',
    };

    const rows = participants.map(p => {
      const rsvp = (meeting.rsvps || []).find(r => String(r.participant) === String(p._id));
      const status = rsvp?.status || 'pending';
      return {
        'Name': p.name,
        'Email': p.email,
        'Timezone': p.timezone || 'Asia/Kolkata',
        'Reply Status': STATUS_LABEL[status] || status,
        'Responded At': rsvp?.respondedAt ? new Date(rsvp.respondedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '-',
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    // Auto-width columns
    ws['!cols'] = [{ wch: 22 }, { wch: 30 }, { wch: 20 }, { wch: 16 }, { wch: 24 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Reply Responses');
    XLSX.writeFile(wb, `RSVP_${meeting.title.replace(/\s+/g, '_')}_${meeting.date}.xlsx`);
    notify('RSVP list downloaded ✅', 'ok');
  };

  const removeParticipant = (meetingId, participantId) => {
    setConfirmDialog({
      message: 'Remove this participant from the meeting?',
      onConfirm: async () => {
        setConfirmDialog(null);
    try {
      const { data } = await API.delete(`/meetings/${meetingId}/participant/${participantId}`);
          setMeetings(prev => prev.map(m => m._id === meetingId ? data : m));
          notify('Participant removed', 'info');
        } catch { notify('Remove failed', 'err'); }
      },
    });
  };

  const sendCredentials = async (groupId, groupName) => {
    setConfirmDialog({
      message: `Send login credentials to all new participants in "${groupName}"? Only those who have never logged in will receive emails.`,
      onConfirm: async () => {
        setConfirmDialog(null);
        setSendingCreds(groupId);
        try {
          const { data } = await credentialsAPI.send({ groupId });
          notify(data.message, 'ok');
        } catch (err) {
          notify(err.response?.data?.message || 'Failed to send credentials', 'err');
        } finally { setSendingCreds(null); }
      },
    });
  };

  const createGroup = async () => {
    if (!groupForm.name) { notify('Group name required', 'err'); return; }
    try {
      const { data } = await groupsAPI.create(groupForm);
      setGroups(prev => [data, ...prev]);
      setShowCreateGroup(false);
      setGroupForm({ name: '', description: '', joinMode: 'manual' });
      notify('Group created ✅', 'ok');
    } catch (err) { notify(err.response?.data?.message || 'Failed', 'err'); }
  };

  const deleteGroup = (groupId, groupName) => {
    setConfirmDialog({
      message: `Delete group "${groupName}"? This cannot be undone. All member associations will be removed.`,
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await groupsAPI.delete(groupId);
          setGroups(prev => prev.filter(g => g._id !== groupId));
          notify(`Group "${groupName}" deleted`, 'info');
        } catch (err) {
          notify(err.response?.data?.message || 'Failed to delete group', 'err');
        }
      },
    });
  };

  const approveRequest = async (groupId, userId, action) => {
    try {
      const { data } = await groupsAPI.approve(groupId, userId, action);
      setGroups(prev => prev.map(g => g._id === groupId ? data.group : g));
      notify(`Request ${action}d ✅`, 'ok');
    } catch { notify('Failed', 'err'); }
  };

  const bulkGroupAction = async (groupId, action, pendingCount) => {
    const labels = { 'approve-all': 'Approve', 'reject-all': 'Reject', 'delete-all': 'Delete' };
    setConfirmDialog({
      message: `${labels[action]} all ${pendingCount} pending request(s)?`,
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const { data } = await groupsAPI.bulkAction(groupId, action);
          setGroups(prev => prev.map(g => g._id === groupId ? data.group : g));
          notify(data.message, 'ok');
        } catch (err) { notify(err.response?.data?.message || 'Action failed', 'err'); }
      },
    });
  };

  const changeRole = async (groupId, userId, role) => {
    try {
      const { data } = await groupsAPI.changeRole(groupId, userId, role);
      setGroups(prev => prev.map(g => g._id === groupId ? data.group : g));
      notify(`Role updated to ${role} ✅`, 'ok');
    } catch { notify('Failed', 'err'); }
  };

  const removeMember = (groupId, userId) => {
    setConfirmDialog({
      message: 'Remove this member from the group?',
      onConfirm: async () => {
        setConfirmDialog(null);
    try {
      await groupsAPI.removeMember(groupId, userId);
        groupsAPI.getById(groupId).then(r => setGroups(prev => prev.map(g => g._id === groupId ? r.data : g))).catch(() => {});
        notify('Member removed', 'info');
      } catch { notify('Failed', 'err'); }
      },
    });
  };

  const today = new Date().toISOString().split('T')[0];
  const navItems = [
    { id: 'dashboard', icon: '📅', label: 'Dashboard' },
    { id: 'groups',    icon: '👥', label: 'Groups' },
    { id: 'timezones', icon: '🌍', label: 'Time Zones' },
    { id: 'overlap',   icon: '🔍', label: 'Overlap Finder' },
    { id: 'agenda',    icon: '📋', label: 'Agenda Builder' },
    { id: 'analytics', icon: '📈', label: 'Analytics' },
    { id: 'settings',  icon: '⚙️', label: 'Settings' },
  ];

  function getCountdown(date, time) {
    const mDt = new Date(`${date}T${time}:00`);
    const diff = mDt - nowTs;
    if (diff <= 0) return null; // completed
    const totalSecs = Math.floor(diff / 1000);
    const days = Math.floor(totalSecs / 86400);
    const hrs = Math.floor((totalSecs % 86400) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (days > 0) return `${days}d ${hrs}h ${mins}m`;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    return `${mins}m ${secs}s`;
  }

  function renderMeetingCard(m, isCompleted) {
    const stripe = isCompleted ? 'normal' : (m.recurrence !== 'none' ? 'recurring' : m.priority);
    const isExp = expandedRsvp[m._id];
    const participants = m.invitedParticipants || [];
    const countdown = getCountdown(m.date, m.time);

    const counts = { yes: 0, no: 0, maybe: 0, already_in: 0, pending: 0 };
    participants.forEach(p => {
      const rsvp = (m.rsvps || []).find(r => String(r.participant) === String(p._id));
      counts[rsvp?.status || 'pending'] = (counts[rsvp?.status || 'pending'] || 0) + 1;
    });

    return (
      <div key={m._id} className="meeting-card" style={{ opacity: isCompleted ? 0.75 : 1 }}>
        <div className={`mc-stripe ${stripe}`} />
        <div className="mc-title">
          {m.title}
          {isCompleted
            ? <span className="badge badge-gray">✔ Completed</span>
            : <>
                {m.priority === 'urgent' && <span className="badge badge-red">🔴 Urgent</span>}
                {m.priority === 'high' && <span className="badge badge-yellow">🟡 High</span>}
                {m.recurrence !== 'none' && <span className="badge badge-teal">🔁 {m.recurrence}</span>}
              </>
          }
          {/* Live countdown */}
          {!isCompleted && countdown && (
            <span style={{ marginLeft: 8, background: countdown.includes('m') && !countdown.includes('h') && !countdown.includes('d') ? '#fef2f2' : 'var(--blue-light)', color: countdown.includes('m') && !countdown.includes('h') && !countdown.includes('d') ? 'var(--red)' : 'var(--blue2)', border: `1px solid ${countdown.includes('m') && !countdown.includes('h') && !countdown.includes('d') ? '#fca5a5' : 'var(--blue-mid)'}`, borderRadius: 20, padding: '2px 10px', fontSize: 11, fontWeight: 700, fontFamily: 'monospace' }}>
              ⏱ {countdown}
            </span>
          )}
        </div>
        <div className="mc-meta">
          <div className="mc-meta-item">📅 {m.date}</div>
          <div className="mc-meta-item">⏰ {m.time} IST</div>
          <div className="mc-meta-item">⏱ {m.duration}min</div>
          <div className="mc-meta-item">📡 {m.platform}</div>
          {m.link && <div className="mc-meta-item"><a href={m.link} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)' }}>🔗 Join</a></div>}
          <div className="mc-meta-item">👥 {participants.length} invited</div>
        </div>

        {participants.length > 0 && (
          <div style={{ marginLeft: 12, marginBottom: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
              {Object.entries(counts).map(([status, count]) =>
                count > 0 ? (
                  <span key={status} className={`badge ${RSVP_CFG[status].cls}`}>
                    {RSVP_CFG[status].emoji} {count} {RSVP_CFG[status].label}
                  </span>
                ) : null
              )}
              <button className="btn btn-ghost btn-xs" onClick={() => setExpandedRsvp(p => ({ ...p, [m._id]: !p[m._id] }))}>
                {isExp ? '▲ Hide' : '▼ Reply Details'}
              </button>
            </div>

            {isExp && (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 10, padding: 14, marginTop: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray5)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>
                  Individual Replies — click to update
                </div>
                {participants.map(p => {
                  const rsvp = (m.rsvps || []).find(r => String(r.participant) === String(p._id));
                  const currentStatus = rsvp?.status || 'pending';
                  const cfg = RSVP_CFG[currentStatus];
                  return (
                    <div key={p._id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid var(--gray2)' }}>
                      <div className="avatar av-part" style={{ width: 34, height: 34, fontSize: 12, flexShrink: 0 }}>
                        {p.name?.slice(0, 2).toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{p.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--gray4)' }}>{p.email} · {TZ_NAMES[p.timezone]?.split(' ').slice(0, 2).join(' ') || p.timezone}</div>
                      </div>
                      <span style={{ background: cfg.bg, border: `1.5px solid ${cfg.border}`, color: cfg.color, borderRadius: 20, padding: '3px 12px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {cfg.emoji} {cfg.label}
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {Object.entries(RSVP_CFG).filter(([k]) => k !== 'pending').map(([status, c]) => (
                          <button key={status} onClick={() => handleRsvp(m._id, p._id, status)} title={c.label}
                            style={{ width: 32, height: 32, borderRadius: 8, border: `2px solid ${c.border}`, background: currentStatus === status ? c.color : c.bg, color: currentStatus === status ? '#fff' : c.color, cursor: 'pointer', fontSize: 14, transition: 'all 0.18s', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {c.emoji}
                          </button>
                        ))}
                      </div>
                      <button className="btn btn-danger btn-xs"
                        disabled={isCompleted}
                        style={isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}}
                        onClick={() => removeParticipant(m._id, String(p._id))} title="Remove from meeting">✕</button>
                    </div>
                  );
                })}
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 12, ...(isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}) }}
                  disabled={isCompleted}
                  onClick={() => setAddParticipantMeeting(m)}>
                  + Add Participant Manually
                </button>
              </div>
            )}
          </div>
        )}

        <div className="mc-actions">
          {/* Buttons disabled for completed meetings */}
          <button className="btn btn-teal btn-sm"
            disabled={isCompleted}
            style={isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}}
            onClick={() => setNotifyMeeting(m)}>
            📧 Send Notification
          </button>
          <button className="btn btn-secondary btn-sm"
            disabled={isCompleted}
            style={isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}}
            onClick={() => setAddParticipantMeeting(m)}>
            ➕ Add Person
          </button>
          <button className="btn btn-ghost btn-sm"
            disabled={isCompleted}
            style={isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}}
            onClick={() => setReminderMeeting(m)}>
            ⏰ Reminders
          </button>
          <button className="btn btn-ghost btn-sm"
            disabled={isCompleted}
            style={isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}}
            onClick={() => setAttendanceMeeting(m)}>
            📊 Attendance
          </button>
          {/* Always active */}
          <button className="btn btn-success btn-sm" onClick={() => downloadRsvpList(m)}>📥 Reply List</button>
          <button className="btn btn-ghost btn-sm"
            disabled={isCompleted}
            style={isCompleted ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'none' } : {}}
            onClick={() => setRescheduleMeeting(m)}>
            🗓️ Reschedule
          </button>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn btn-ghost btn-xs" onClick={() => downloadICS(m)}>📅 .ics</button>
            <a href={getGoogleCalendarUrl(m)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-xs">🟢 GCal</a>
          </div>
          <button className="btn btn-danger btn-sm" onClick={() => deleteMeeting(m._id)}>🗑 Delete</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="logo">Meeting<em> Scheduler</em></div>
        <div className="topbar-ist">🇮🇳 IST {istTime}</div>
        <span className="badge badge-indigo">👑 Admin</span>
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
          {navItems.slice(0, 2).map(n => <button key={n.id} className={`nav-btn ${panel === n.id ? 'active' : ''}`} onClick={() => setPanel(n.id)}><span className="ni">{n.icon}</span>{n.label}</button>)}
          <hr className="nav-divider" />
          <div className="sidebar-section">Tools</div>
          {navItems.slice(2, 6).map(n => <button key={n.id} className={`nav-btn ${panel === n.id ? 'active' : ''}`} onClick={() => setPanel(n.id)}><span className="ni">{n.icon}</span>{n.label}</button>)}
          <hr className="nav-divider" />
          <div className="sidebar-section">Config</div>
          <button className={`nav-btn ${panel === 'settings' ? 'active' : ''}`} onClick={() => setPanel('settings')}><span className="ni">⚙️</span>Settings</button>
        </nav>

        <main className="content">

          {/* ── DASHBOARD ── */}
          {panel === 'dashboard' && (
            <div>
              <div className="page-head"><div className="page-title">📅 Dashboard</div><div className="page-sub">Schedule meetings and track RSVP responses in real-time.</div></div>

              <div className="stats-grid">
                {[
                  { num: meetings.length, lbl: 'Total Meetings', icon: '📅' },
                  { num: meetings.filter(m => new Date(`${m.date}T${m.time}:00`) > new Date()).length, lbl: 'Upcoming', icon: '🔜' },
                  { num: groups.reduce((s, g) => s + g.members.filter(m => m.status === 'approved').length, 0), lbl: 'Total Members', icon: '👥' },
                  { num: groups.reduce((s, g) => s + g.members.filter(m => m.status === 'pending').length, 0), lbl: 'Pending Requests', icon: '⏳' },
                ].map(({ num, lbl, icon }) => (
                  <div key={lbl} className="stat-card">
                    <div className="stat-num">{num}</div>
                    <div className="stat-lbl">{lbl}</div>
                    <div style={{ fontSize: 32, filter: 'none', opacity: 1 }}>{icon}</div>
                  </div>
                ))}
              </div>

              {/* Schedule Meeting Form */}
              <div className="card">
                <div className="card-head"><div className="card-title">➕ Schedule New Meeting</div></div>

                {clashInfo?.clashes?.length > 0 && (
                  <div style={{ background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 8, padding: 14, marginBottom: 16 }}>
                    <div style={{ fontWeight: 700, color: 'var(--red)', marginBottom: 6 }}>⚠️ {clashInfo.clashes.length} Clash(es) Detected</div>
                    {clashInfo.clashes.map((c, i) => <div key={i} style={{ fontSize: 12, color: 'var(--gray6)' }}>• "{c.title}" — {c.date} {c.time} ({c.duration}min)</div>)}
                    {clashInfo.suggestions?.length > 0 && (
                      <div style={{ marginTop: 10 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--green)', marginBottom: 4 }}>💡 Suggested free slots:</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {clashInfo.suggestions.map(t => (
                            <button key={t} className="btn btn-success btn-xs" onClick={() => setMeetForm(f => ({ ...f, time: t }))}>{t}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="form-grid">
                  <div className="fg full"><label>Meeting Title *</label><input placeholder="e.g. Weekly Sprint Standup" value={meetForm.title} onChange={e => setMeetForm({ ...meetForm, title: e.target.value })} /></div>
                  <div className="fg">
                    <label>Date *</label>
                    <input type="date"
                      min={new Date().toISOString().split('T')[0]}
                      value={meetForm.date}
                      onChange={e => {
                        setMeetForm({ ...meetForm, date: e.target.value, time: '' });
                        setClashInfo(null);
                      }} />
                  </div>
                  <div className="fg">
                    <label>Time (IST) *</label>
                    <input type="time" value={meetForm.time}
                      onChange={e => {
                        const selectedDate = meetForm.date;
                        const now = new Date();
                        const todayStr = now.toISOString().split('T')[0];
                        // Validate: if today, time must be in the future
                        if (selectedDate === todayStr) {
                          const [h, m] = e.target.value.split(':').map(Number);
                          const selected = h * 60 + m;
                          const current = now.getHours() * 60 + now.getMinutes();
                          if (selected <= current) {
                            notify(`⚠️ Invalid time! Current IST time is ${now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })}. Please select a future time.`, 'err');
                            return; // Don't update state
                          }
                        }
                        setMeetForm({ ...meetForm, time: e.target.value });
                      }} />
                  </div>
                  <div className="fg full">
                    <label>Meeting Link * <span style={{ fontSize: 11, color: 'var(--gray4)', fontWeight: 400 }}>(Zoom, Google Meet, Teams, etc.)</span></label>
                    <input
                      placeholder="https://zoom.us/j/... or https://meet.google.com/..."
                      value={meetForm.link}
                      onChange={e => setMeetForm({ ...meetForm, link: e.target.value })}
                    />
                    {meetForm.link && meetForm.link.startsWith('http') && (
                      <div style={{ marginTop: 5, fontSize: 11, color: 'var(--green)' }}>
                        ✅ <a href={meetForm.link} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)' }}>{meetForm.link}</a>
                      </div>
                    )}
                  </div>
                  <div className="fg"><label>Group (optional)</label>
                    <select value={meetForm.groupId} onChange={e => setMeetForm({ ...meetForm, groupId: e.target.value, excludedIds: [] })}>
                      <option value="">— No group —</option>
                      {groups.map(g => <option key={g._id} value={g._id}>{g.name} ({g.members.filter(m => m.status === 'approved').length} members)</option>)}
                    </select>
                  </div>
                  <div className="fg full"><label>Description / Notes</label><textarea placeholder="Quick agenda or notes..." value={meetForm.description} onChange={e => setMeetForm({ ...meetForm, description: e.target.value })} /></div>
                </div>

                {/* Exclude members */}
                {meetForm.groupId && (() => {
                  const g = groups.find(gr => gr._id === meetForm.groupId);
                  const members = g?.members.filter(m => m.status === 'approved' && String(m.user._id || m.user) !== String(user._id)) || [];
                  return members.length > 0 ? (
                    <div style={{ marginTop: 14, background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 8, padding: 14 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 10 }}>Group Members (uncheck to exclude from this meeting):</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {members.map(m => {
                          const uid = String(m.user._id || m.user);
                          return (
                            <label key={uid} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                              <input type="checkbox" checked={!meetForm.excludedIds.includes(uid)}
                                onChange={e => setMeetForm(f => ({ ...f, excludedIds: e.target.checked ? f.excludedIds.filter(id => id !== uid) : [...f.excludedIds, uid] }))} />
                              {m.user.name || uid}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ) : null;
                })()}

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13, textTransform: 'none', letterSpacing: 0, fontWeight: 500, color: 'var(--gray7)' }}>
                    <input type="checkbox" checked={meetForm.sendEmails} onChange={e => setMeetForm({ ...meetForm, sendEmails: e.target.checked })} />
                    Auto-send email invites to participants
                  </label>
                </div>
                <hr className="divider" />
                <button className="btn btn-primary" onClick={createMeeting}>📅 Schedule Meeting</button>
              </div>

              {/* Meetings list */}
              <div className="card">
                <div className="card-head">
                  <div className="card-title">📋 Your Meetings {meetings.length > 0 && <span className="card-sub">({meetings.length})</span>}</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[['all','All'],['upcoming','Upcoming'],['completed','Completed']].map(([val, lbl]) => (
                      <button key={val} className={`btn btn-xs ${meetingFilter === val ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setMeetingFilter(val)}>{lbl}</button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const now = new Date();
                  return null; // helper to define filteredMeetings
                })()}
                {(() => {
                  const now = new Date();
                  const filteredMeetings = meetings.filter(m => {
                    const mDt = new Date(`${m.date}T${m.time}:00`);
                    const isCompleted = mDt < now;
                    if (meetingFilter === 'upcoming') return !isCompleted;
                    if (meetingFilter === 'completed') return isCompleted;
                    return true;
                  });
                  if (filteredMeetings.length === 0) return (
                    <div className="empty"><div className="big">📅</div>No {meetingFilter !== 'all' ? meetingFilter : ''} meetings.</div>
                  );
                  return filteredMeetings.map(m => {
                    const mDt = new Date(`${m.date}T${m.time}:00`);
                    const isCompleted = mDt < new Date();
                    return renderMeetingCard(m, isCompleted);
                  });
                })()}
              </div>
            </div>
          )}

          {/* ── GROUPS ── */}
          {panel === 'groups' && (
            <div>
              <div className="page-head"><div className="page-title">👥 Groups</div><div className="page-sub">Create groups, share join links, manage members.</div></div>
              <div style={{ marginBottom: 16, display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" onClick={() => setShowCreateGroup(true)}>+ Create Group</button>
                <button className="btn btn-secondary" onClick={() => setShowBulkImport(true)}>📊 Bulk Import via Excel</button>
              </div>

              {showCreateGroup && (
                <div className="card">
                  <div className="card-head"><div className="card-title">New Group</div><button className="modal-close" onClick={() => setShowCreateGroup(false)}>✕</button></div>
                  <div className="form-grid">
                    <div className="fg full"><label>Group Name *</label><input placeholder="e.g. Engineering Team" value={groupForm.name} onChange={e => setGroupForm({ ...groupForm, name: e.target.value })} /></div>
                    <div className="fg full"><label>Description</label><textarea placeholder="What is this group for?" value={groupForm.description} onChange={e => setGroupForm({ ...groupForm, description: e.target.value })} /></div>
                    <div className="fg"><label>Join Mode</label>
                      <select value={groupForm.joinMode} onChange={e => setGroupForm({ ...groupForm, joinMode: e.target.value })}>
                        <option value="manual">🔒 Manual Approval</option>
                        <option value="auto">⚡ Auto-Accept Everyone</option>
                      </select>
                    </div>
                  </div>
                  <hr className="divider" />
                  <button className="btn btn-primary" onClick={createGroup}>Create Group</button>
                </div>
              )}

              {groups.length === 0 ? (
                <div className="empty"><div className="big">👥</div>No groups yet. Create your first group above.</div>
              ) : groups.map(g => {
                const pending = g.members.filter(m => m.status === 'pending');
                const approved = g.members.filter(m => m.status === 'approved');
                const joinUrl = `${window.location.origin}/join/${g.joinCode}`;
                return (
                  <div key={g._id} className="card">
                    <div className="card-head">
                      <div className="card-title">{g.name} <span className="card-sub">({approved.length} members)</span></div>
                      <span className={`badge ${g.joinMode === 'auto' ? 'badge-green' : 'badge-yellow'}`}>{g.joinMode === 'auto' ? '⚡ Auto-accept' : '🔒 Manual approval'}</span>
                    </div>
                    {g.description && <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 12 }}>{g.description}</p>}

                    <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: 'var(--blue2)', fontWeight: 600, flex: 1, wordBreak: 'break-all' }}>🔗 {joinUrl}</span>
                      <button className="btn btn-secondary btn-xs" onClick={() => { navigator.clipboard.writeText(joinUrl); notify('Link copied! 📋', 'ok'); }}>Copy</button>
                    </div>

                    {pending.length > 0 && (
                      <div style={{ marginBottom: 14 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--yellow)' }}>⏳ {pending.length} Pending Request(s)</div>
                          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                            <button className="btn btn-success btn-xs" onClick={() => bulkGroupAction(g._id, 'approve-all', pending.length)}>✓ Approve All</button>
                            <button className="btn btn-danger btn-xs" onClick={() => bulkGroupAction(g._id, 'reject-all', pending.length)}>✕ Reject All</button>
                            <button className="btn btn-ghost btn-xs" onClick={() => bulkGroupAction(g._id, 'delete-all', pending.length)} style={{ color: 'var(--gray5)' }}>🗑 Delete All</button>
                          </div>
                        </div>
                        {pending.map(m => (
                          <div key={String(m.user._id || m.user)} className="p-item" style={{ background: '#fffbeb', borderColor: '#fcd34d' }}>
                            <div className="avatar av-part">{(m.user.name || 'U').slice(0, 2).toUpperCase()}</div>
                            <div className="p-info">
                              <div className="p-name">{m.user.name || m.user}</div>
                              <div className="p-meta">{m.user.email} · {TZ_NAMES[m.user.timezone] || m.user.timezone}</div>
                            </div>
                            <button className="btn btn-success btn-xs" onClick={() => approveRequest(g._id, String(m.user._id || m.user), 'approve')}>✓ Approve</button>
                            <button className="btn btn-danger btn-xs" onClick={() => approveRequest(g._id, String(m.user._id || m.user), 'reject')}>✕ Reject</button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Members</div>
                    {approved.map(m => (
                      <div key={String(m.user._id || m.user)} className="p-item">
                        <div className={`avatar ${m.role === 'admin' ? 'av-admin' : 'av-part'}`}>{(m.user.name || 'U').slice(0, 2).toUpperCase()}</div>
                        <div className="p-info">
                          <div className="p-name">{m.user.name} <span className={`badge badge-${m.role === 'admin' ? 'indigo' : m.role === 'co-admin' ? 'teal' : 'blue'}`}>{m.role === 'admin' ? '👑' : m.role === 'co-admin' ? '⭐' : '👤'} {m.role}</span></div>
                          <div className="p-meta">{m.user.email} · {TZ_NAMES[m.user.timezone] || m.user.timezone}</div>
                        </div>
                        {m.role !== 'admin' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            {m.role === 'member' && <button className="btn btn-teal btn-xs" onClick={() => changeRole(g._id, String(m.user._id || m.user), 'co-admin')}>⭐ Co-Admin</button>}
                            {m.role === 'co-admin' && <button className="btn btn-ghost btn-xs" onClick={() => changeRole(g._id, String(m.user._id || m.user), 'member')}>↓ Member</button>}
                            <button className="btn btn-danger btn-xs" onClick={() => removeMember(g._id, String(m.user._id || m.user))}>✕</button>
                          </div>
                        )}
                      </div>
                    ))}

                    <hr className="divider" />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={async () => {
                        const { data } = await groupsAPI.update(g._id, { joinMode: g.joinMode === 'auto' ? 'manual' : 'auto' });
                        setGroups(prev => prev.map(gr => gr._id === g._id ? data : gr));
                        notify('Join mode updated', 'ok');
                      }}>
                        {g.joinMode === 'auto' ? '🔒 Switch to Manual Approval' : '⚡ Switch to Auto-Accept'}
                      </button>
                      <button className="btn btn-secondary btn-sm" onClick={() => setAddGroupMember({ groupId: g._id, groupName: g.name })}>
                        ➕ Add Member Manually
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => sendCredentials(g._id, g.name)} disabled={sendingCreds === g._id}>
                        {sendingCreds === g._id ? '⏳ Sending...' : '📧 Send Login Credentials'}
                      </button>
                    <button className="btn btn-danger btn-sm" onClick={() => deleteGroup(g._id, g.name)}>
                        🗑 Delete Group
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {panel === 'timezones' && <TimezonesPanel activeTimezones={activeTimezones} onUpdate={onTzUpdate} notify={notify} user={user} />}
          {panel === 'overlap' && <OverlapFinder participants={groups.flatMap(g => g.members.filter(m => m.status === 'approved').map(m => ({ ...m.user, _id: String(m.user._id || m.user) })))} notify={notify} adminUser={user} />}
          {panel === 'agenda' && <AgendaPanel meetings={meetings} participants={groups.flatMap(g => g.members.filter(m => m.status === 'approved').map(m => m.user))} notify={notify} />}
          {panel === 'analytics' && <Analytics meetings={meetings} participants={groups.flatMap(g => g.members.filter(m => m.status === 'approved').map(m => m.user))} />}

          {panel === 'settings' && (
            <div>
              <div className="page-head"><div className="page-title">⚙️ Settings</div></div>
              <div className="card">
                <div className="card-title" style={{ marginBottom: 16 }}>📧 Email (SMTP) Configuration</div>
                <SmtpSettings user={user} notify={notify} />
              </div>
              <div className="card">
                <div className="card-title" style={{ marginBottom: 8 }}>🔐 Change Password</div>
                <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 14 }}>
                  Change your account password using OTP verification sent to your email.
                </p>
                <button className="btn btn-primary" onClick={() => setShowChangePassword(true)}>
                  🔐 Change My Password
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ── MODALS ── */}
      {/* Custom confirm dialog */}
      {confirmDialog && (
        <ConfirmDialog
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm}
          onCancel={() => setConfirmDialog(null)}
        />
      )}

      {addParticipantMeeting && (
        <AddParticipantModal
          meetingId={addParticipantMeeting._id}
          onAdded={(updatedMeeting) => setMeetings(prev => prev.map(m => m._id === updatedMeeting._id ? updatedMeeting : m))}
          onClose={() => setAddParticipantMeeting(null)}
          notify={notify}
        />
      )}

      {notifyMeeting && (
        <NotifyModal
          meeting={notifyMeeting}
          onClose={() => setNotifyMeeting(null)}
          notify={notify}
        />
      )}

      {showBulkImport && (
        <BulkImportModal
          groups={groups}
          meetings={meetings}
          onClose={() => { setShowBulkImport(false); meetingsAPI.getAll().then(r => setMeetings(r.data)).catch(() => {}); groupsAPI.getAll().then(r => setGroups(r.data)).catch(() => {}); }}
          notify={notify}
        />
      )}

      {attendanceMeeting && (
        <AttendanceModal
          meeting={attendanceMeeting}
          onClose={() => { setAttendanceMeeting(null); meetingsAPI.getAll().then(r => setMeetings(r.data)).catch(() => {}); }}
          notify={notify}
        />
      )}

      {reminderMeeting && (
        <ReminderModal
          meeting={reminderMeeting}
          onClose={() => setReminderMeeting(null)}
          notify={notify}
        />
      )}

      {showChangePassword && (
        <ChangePasswordModal
          onClose={() => setShowChangePassword(false)}
          forced={false}
          notify={notify}
        />
      )}

      {rescheduleMeeting && (
        <RescheduleModal
          meeting={rescheduleMeeting}
          onClose={() => setRescheduleMeeting(null)}
          onRescheduled={(updated) => setMeetings(prev => prev.map(m => m._id === updated._id ? updated : m))}
          notify={notify}
        />
      )}

      {addGroupMember && (
        <AddGroupMemberModal
          groupId={addGroupMember.groupId}
          onAdded={(updatedGroup) => setGroups(prev => prev.map(g => g._id === updatedGroup._id ? updatedGroup : g))}
          onClose={() => setAddGroupMember(null)}
          notify={notify}
        />
      )}

      {/* Live notification toast */}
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

function SmtpSettings({ user, notify }) {
  const [form, setForm] = useState({ smtpUser: user.smtpUser || '', smtpPass: '' });
  const [verified, setVerified] = useState(user.smtpVerified || false);
  const [loading, setLoading] = useState(false);

  const verify = async () => {
    setLoading(true);
    try {
      const { authAPI } = await import('../utils/api');
      await authAPI.verifySmtp(form);
      setVerified(true); notify('Credentials verified ✅', 'ok');
    } catch (err) { notify(err.response?.data?.message || 'Invalid credentials', 'err'); setVerified(false); }
    finally { setLoading(false); }
  };

  const save = async () => {
    setLoading(true);
    try {
      const { authAPI } = await import('../utils/api');
      await authAPI.updateSmtp(form);
      notify('SMTP updated ✅', 'ok');
    } catch (err) { notify(err.response?.data?.message || 'Failed', 'err'); }
    finally { setLoading(false); }
  };

  return (
    <div>
      <div style={{ background: 'var(--yellow-light)', border: '1px solid #fde68a', borderRadius: 8, padding: 14, marginBottom: 18, fontSize: 13, color: 'var(--yellow)' }}>
        ⚠️ Meeting invites are sent from your Gmail. Requires 2FA + App Password.
      </div>
      <div className="form-grid">
        <div className="fg"><label>Gmail Address</label><input type="email" placeholder="your@gmail.com" value={form.smtpUser} onChange={e => { setForm({ ...form, smtpUser: e.target.value }); setVerified(false); }} /></div>
        <div className="fg"><label>App Password</label><input type="password" placeholder="16-char App Password" value={form.smtpPass} onChange={e => { setForm({ ...form, smtpPass: e.target.value }); setVerified(false); }} /></div>
      </div>
      <hr className="divider" />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button className="btn btn-secondary btn-sm" onClick={verify} disabled={loading}>🔍 Verify</button>
        <button className="btn btn-primary btn-sm" onClick={save} disabled={loading || !verified}>💾 Save</button>
        {verified && <span style={{ color: 'var(--green)', fontSize: 12, fontWeight: 700 }}>✅ Verified</span>}
        {user.smtpVerified && !form.smtpPass && <span style={{ color: 'var(--green)', fontSize: 12 }}>✅ SMTP already configured</span>}
      </div>
    </div>
  );
}
