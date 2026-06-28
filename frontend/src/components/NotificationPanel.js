import { useState, useEffect } from 'react';
import { notificationsAPI } from '../utils/api';

const STATUS_CONFIG = {
  yes:        { emoji: '✅', label: "I'll join",   color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  no:         { emoji: '❌', label: "Can't join",  color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  maybe:      { emoji: '🤔', label: 'Maybe',       color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  already_in: { emoji: '🏃', label: 'Already in', color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
};

const TYPE_CONFIG = {
  join_request:   { emoji: '👋', label: 'Join Request',    color: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  join_approved:  { emoji: '✅', label: 'Request Approved', color: '#16a34a', bg: '#f0fdf4', border: '#86efac' },
  join_rejected:  { emoji: '❌', label: 'Request Rejected', color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  meeting_invite: { emoji: '📩', label: 'Meeting Invite',   color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  role_changed:   { emoji: '⭐', label: 'Role Changed',     color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
};

function timeAgo(date) {
  const diff = Math.floor((Date.now() - new Date(date)) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function getConfig(n) {
  if (n.type === 'rsvp_reply') {
    // Read actual status from meta — this is where the real response is stored
    const status = n.meta?.status || 'maybe';
    return STATUS_CONFIG[status] || STATUS_CONFIG.maybe;
  }
  return TYPE_CONFIG[n.type] || { emoji: '🔔', label: 'Notification', color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1' };
}

export default function NotificationPanel({ onClose }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    notificationsAPI.getAll()
      .then(r => setNotifications(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const markSeen = async (id) => {
    await notificationsAPI.markSeen(id);
    setNotifications(prev => prev.map(n => n._id === id ? { ...n, seen: true } : n));
  };

  const markAllSeen = async () => {
    await notificationsAPI.markAllSeen();
    setNotifications(prev => prev.map(n => ({ ...n, seen: true })));
  };

  const unseen = notifications.filter(n => !n.seen).length;

  return (
    <div style={{
      position: 'fixed', top: 65, right: 16, width: 370, maxHeight: '82vh',
      background: '#fff', border: '1px solid var(--gray2)', borderRadius: 14,
      boxShadow: '0 12px 40px rgba(0,0,0,0.15)', zIndex: 400,
      display: 'flex', flexDirection: 'column',
    }}>
      {/* Header */}
      <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--gray2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--gray8)' }}>
          🔔 Notifications
          {unseen > 0 && (
            <span style={{ background: 'var(--blue)', color: '#fff', fontSize: 10, padding: '2px 7px', borderRadius: 10, marginLeft: 8 }}>
              {unseen}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {unseen > 0 && <button className="btn btn-ghost btn-xs" onClick={markAllSeen}>Mark all read</button>}
          <button className="btn btn-ghost btn-xs" onClick={onClose}>✕</button>
        </div>
      </div>

      {/* List */}
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--gray4)', fontSize: 13 }}>Loading...</div>
        ) : notifications.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🔔</div>
            <div style={{ fontSize: 13, color: 'var(--gray4)' }}>No notifications yet.</div>
          </div>
        ) : notifications.map(n => {
          const cfg = getConfig(n);
          const isRsvp = n.type === 'rsvp_reply';
          const participantName = n.meta?.participantName || n.participant?.name || '';
          const meetingTitle = n.meta?.meetingTitle || n.meeting?.title || 'Meeting';

          return (
            <div key={n._id} onClick={() => !n.seen && markSeen(n._id)}
              style={{
                padding: '13px 18px', borderBottom: '1px solid var(--gray2)',
                background: n.seen ? '#fff' : '#f8faff',
                cursor: n.seen ? 'default' : 'pointer', transition: 'background 0.15s',
              }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                {/* Icon */}
                <div style={{
                  width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                  background: cfg.bg, border: `1.5px solid ${cfg.border}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18,
                }}>
                  {cfg.emoji}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {/* Title */}
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--gray8)', marginBottom: 3 }}>
                    {n.title}
                  </div>
                  {/* RSVP badge */}
                  {isRsvp && (
                    <div style={{
                      display: 'inline-flex', alignItems: 'center', gap: 4,
                      background: cfg.bg, border: `1px solid ${cfg.border}`,
                      borderRadius: 20, padding: '2px 10px',
                      fontSize: 11, fontWeight: 700, color: cfg.color, marginBottom: 4,
                    }}>
                      {cfg.emoji} {cfg.label}
                    </div>
                  )}
                  {/* Message */}
                  <div style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 2 }}>
                    {n.message}
                  </div>
                  {/* Meeting name */}
                  {isRsvp && (
                    <div style={{ fontSize: 11, color: 'var(--gray4)' }}>
                      Meeting: {meetingTitle}
                    </div>
                  )}
                  {/* Time */}
                  <div style={{ fontSize: 10, color: 'var(--gray4)', marginTop: 4 }}>
                    {timeAgo(n.createdAt)}
                  </div>
                </div>
                {!n.seen && (
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--blue)', flexShrink: 0, marginTop: 4 }} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ padding: '10px 18px', borderTop: '1px solid var(--gray2)', fontSize: 11, color: 'var(--gray4)', textAlign: 'center' }}>
        All notifications · click to mark read
      </div>
    </div>
  );
}
