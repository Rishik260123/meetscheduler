import { useState } from 'react';
import { remindersAPI } from '../utils/api';

const PRESETS = [
  { label: '5 minutes before',  minutesBefore: 5 },
  { label: '15 minutes before', minutesBefore: 15 },
  { label: '30 minutes before', minutesBefore: 30 },
  { label: '1 hour before',     minutesBefore: 60 },
  { label: '2 hours before',    minutesBefore: 120 },
  { label: '6 hours before',    minutesBefore: 360 },
  { label: '12 hours before',   minutesBefore: 720 },
  { label: '1 day before',      minutesBefore: 1440 },
  { label: '2 days before',     minutesBefore: 2880 },
];

export default function PersonalReminderModal({ meeting, onClose, notify }) {
  const [selected, setSelected] = useState(null);
  const [custom, setCustom] = useState({ value: '', unit: 'minutes' });
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const meetingDt = new Date(`${meeting.date}T${meeting.time}:00`);
  const isPast = meetingDt < new Date();

  const getMinutes = () => {
    if (selected !== null) return selected;
    const v = parseInt(custom.value);
    if (!v || v <= 0) return null;
    return custom.unit === 'minutes' ? v : custom.unit === 'hours' ? v * 60 : v * 1440;
  };

  const handleSet = async () => {
    const mins = getMinutes();
    if (!mins) { notify('Select or enter a reminder time', 'err'); return; }
    setLoading(true);
    try {
      const { data } = await remindersAPI.setPersonal(meeting._id, mins);
      setResult(data);
      notify(data.message, 'ok');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to set reminder', 'err');
    } finally { setLoading(false); }
  };

  const handleCancel = async () => {
    try {
      await remindersAPI.cancelPersonal(meeting._id);
      notify('Reminder cancelled', 'info');
      onClose();
    } catch { notify('No active reminder', 'err'); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 440 }}>
        <div className="modal-head">
          <div className="modal-title">⏰ Remind Me — Personal Reminder</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 16 }}>
            📅 <strong>{meeting.title}</strong> — {meeting.date} at {meeting.time} IST
          </div>

          {isPast ? (
            <div style={{ background: 'var(--yellow-light)', border: '1px solid #fcd34d', borderRadius: 8, padding: '12px 14px', fontSize: 13, color: 'var(--yellow)' }}>
              ⚠️ This meeting is in the past. Cannot set a reminder.
            </div>
          ) : result ? (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
              <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8 }}>Reminder Set!</div>
              <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 6 }}>{result.message}</div>
              <div style={{ fontSize: 11, color: 'var(--gray4)', marginBottom: 20 }}>
                Email will be sent at: {new Date(result.fireAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </div>
              <div className="flex gap8" style={{ justifyContent: 'center' }}>
                <button className="btn btn-danger btn-sm" onClick={handleCancel}>Cancel Reminder</button>
                <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 10 }}>
                Quick Select:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
                {PRESETS.map(p => (
                  <button key={p.minutesBefore}
                    className={`btn btn-sm ${selected === p.minutesBefore ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => { setSelected(p.minutesBefore); setCustom({ value: '', unit: 'minutes' }); }}>
                    {p.label}
                  </button>
                ))}
              </div>

              <div style={{ background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 8, padding: 12, marginBottom: 18 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Custom:</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="number" min={1} placeholder="e.g. 45" value={custom.value}
                    onChange={e => { setCustom({ ...custom, value: e.target.value }); setSelected(null); }}
                    style={{ width: 80 }} />
                  <select value={custom.unit} onChange={e => { setCustom({ ...custom, unit: e.target.value }); setSelected(null); }} style={{ flex: 1 }}>
                    <option value="minutes">Minutes before</option>
                    <option value="hours">Hours before</option>
                    <option value="days">Days before</option>
                  </select>
                </div>
              </div>

              <div style={{ fontSize: 12, color: 'var(--blue2)', background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 7, padding: '8px 12px', marginBottom: 16 }}>
                📧 An email with full meeting details will be sent to <strong>your registered email</strong> at the selected time.
              </div>

              <div className="flex gap8">
                <button className="btn btn-primary" onClick={handleSet}
                  disabled={loading || (!selected && !custom.value)}
                  style={{ flex: 1, justifyContent: 'center' }}>
                  {loading ? '⏳ Setting...' : '⏰ Set Reminder'}
                </button>
                <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
