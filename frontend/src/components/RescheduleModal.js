import { useState } from 'react';
import { meetingsAPI } from '../utils/api';

export default function RescheduleModal({ meeting, onClose, onRescheduled, notify }) {
  const [newDate, setNewDate] = useState(meeting.date);
  const [newTime, setNewTime] = useState(meeting.time);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);

  const today = new Date().toISOString().split('T')[0];

  const handleReschedule = async () => {
    if (!newDate || !newTime) { notify('Date and time required', 'err'); return; }
    if (newDate === meeting.date && newTime === meeting.time) {
      notify('New time is same as current time', 'err'); return;
    }
    // Validate future time
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    if (newDate < todayStr) { notify('Cannot reschedule to a past date', 'err'); return; }
    if (newDate === todayStr) {
      const [h, m] = newTime.split(':').map(Number);
      if (h * 60 + m <= now.getHours() * 60 + now.getMinutes()) {
        notify('Cannot reschedule to a past time', 'err'); return;
      }
    }

    setLoading(true);
    try {
      const { data } = await meetingsAPI.reschedule(meeting._id, newDate, newTime, reason);
      onRescheduled(data.meeting);
      notify(`Meeting rescheduled ✅ — ${data.message}`, 'ok');
      onClose();
    } catch (err) {
      notify(err.response?.data?.message || 'Reschedule failed', 'err');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 460 }}>
        <div className="modal-head">
          <div className="modal-title">🗓️ Reschedule — {meeting.title}</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {/* Current time */}
          <div style={{ background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 8, padding: '10px 14px', marginBottom: 18, fontSize: 13 }}>
            <div style={{ fontWeight: 700, color: '#dc2626', marginBottom: 4 }}>Current Schedule (will be replaced):</div>
            <div style={{ color: '#64748b' }}>📅 {meeting.date} &nbsp; ⏰ {meeting.time} IST</div>
          </div>

          <div className="form-grid">
            <div className="fg">
              <label>New Date *</label>
              <input type="date" min={today} value={newDate}
                onChange={e => setNewDate(e.target.value)} />
            </div>
            <div className="fg">
              <label>New Time (IST) *</label>
              <input type="time" value={newTime}
                onChange={e => setNewTime(e.target.value)} />
            </div>
            <div className="fg full">
              <label>Reason for Rescheduling (optional)</label>
              <input placeholder="e.g. Conflict with another meeting, team availability..."
                value={reason} onChange={e => setReason(e.target.value)} />
            </div>
          </div>

          {/* Preview new time */}
          {newDate && newTime && (
            <div style={{ background: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13 }}>
              <div style={{ fontWeight: 700, color: '#16a34a', marginBottom: 4 }}>New Schedule:</div>
              <div style={{ color: '#64748b' }}>📅 {newDate} &nbsp; ⏰ {newTime} IST</div>
            </div>
          )}

          <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '10px 14px', marginBottom: 18, fontSize: 12, color: 'var(--blue2)' }}>
            📧 All <strong>{(meeting.invitedParticipants || []).length}</strong> invited participant(s) will receive a rescheduled meeting email notification automatically.
          </div>

          <div className="flex gap8">
            <button className="btn btn-primary" onClick={handleReschedule} disabled={loading}>
              {loading ? '⏳ Rescheduling...' : '🗓️ Reschedule & Notify All'}
            </button>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}
