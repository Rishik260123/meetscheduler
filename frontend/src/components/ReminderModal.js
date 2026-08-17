import { useState, useEffect } from 'react';
import { remindersAPI } from '../utils/api';

const PRESETS = [
  { label: '5 minutes before', minutesBefore: 5 },
  { label: '15 minutes before', minutesBefore: 15 },
  { label: '30 minutes before', minutesBefore: 30 },
  { label: '1 hour before', minutesBefore: 60 },
  { label: '2 hours before', minutesBefore: 120 },
  { label: '3 hours before', minutesBefore: 180 },
  { label: '6 hours before', minutesBefore: 360 },
  { label: '12 hours before', minutesBefore: 720 },
  { label: '1 day before', minutesBefore: 1440 },
  { label: '2 days before', minutesBefore: 2880 },
];

export default function ReminderModal({ meeting, onClose, notify }) {
  // ── Tab: 'group' = reminders for all participants | 'personal' = remind only me (admin)
  const [tab, setTab] = useState('group');

  // Group reminders state
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [custom, setCustom] = useState({ value: '', unit: 'hours' });

  // Personal reminder state
  const [personalSelected, setPersonalSelected] = useState(null);
  const [personalCustom, setPersonalCustom] = useState({ value: '', unit: 'hours' });
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [personalResult, setPersonalResult] = useState(null);

  const meetingDt = new Date(`${meeting.date}T${meeting.time}:00`);
  const isPast = meetingDt < new Date();

  useEffect(() => {
    remindersAPI.get(meeting._id)
      .then(r => setReminders(r.data.map(rem => ({
        minutesBefore: rem.minutesBefore, label: rem.label,
        sent: rem.sent, scheduledFor: rem.scheduledFor,
      }))))
      .catch(() => setReminders([]))
      .finally(() => setLoading(false));
  }, [meeting._id]);

  // ── Group reminder helpers ─────────────────────────────────────────────────
  const addPreset = (preset) => {
    if (reminders.find(r => r.minutesBefore === preset.minutesBefore)) {
      notify('Already added', 'err'); return;
    }
    setReminders(prev => [...prev, { minutesBefore: preset.minutesBefore, label: preset.label, sent: false }]);
  };

  const addCustom = () => {
    const val = parseInt(custom.value);
    if (!val || val <= 0) { notify('Enter a valid number', 'err'); return; }
    const mins = custom.unit === 'minutes' ? val : custom.unit === 'hours' ? val * 60 : val * 1440;
    const label = custom.unit === 'minutes' ? `${val} minute(s) before` : custom.unit === 'hours' ? `${val} hour(s) before` : `${val} day(s) before`;
    if (reminders.find(r => r.minutesBefore === mins)) { notify('Already exists', 'err'); return; }
    setReminders(prev => [...prev, { minutesBefore: mins, label, sent: false }]);
    setCustom({ value: '', unit: 'hours' });
  };

  const removeReminder = (i) => setReminders(prev => prev.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    setSaving(true);
    try {
      await remindersAPI.set(meeting._id, reminders.map(r => ({ minutesBefore: r.minutesBefore, label: r.label })));
      notify(`${reminders.length} reminder(s) saved ✅`, 'ok');
      onClose();
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to save', 'err');
    } finally { setSaving(false); }
  };

  const getFireTime = (minutesBefore) => {
    const fireAt = new Date(meetingDt.getTime() - minutesBefore * 60000);
    return fireAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
  };

  // ── Personal reminder helpers ───────────────────────────────────────────────
  const getPersonalMins = () => {
    if (personalSelected !== null) return personalSelected;
    const val = parseInt(personalCustom.value);
    if (!val || val <= 0) return null;
    return personalCustom.unit === 'minutes' ? val : personalCustom.unit === 'hours' ? val * 60 : val * 1440;
  };

  const handlePersonalSave = async () => {
    const mins = getPersonalMins();
    if (!mins) { notify('Select or enter a reminder time', 'err'); return; }
    setSavingPersonal(true);
    try {
      const { data } = await remindersAPI.setPersonal(meeting._id, mins);
      setPersonalResult(data);
      notify(data.message, 'ok');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to set reminder', 'err');
    } finally { setSavingPersonal(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 560 }}>
        <div className="modal-head">
          <div className="modal-title">⏰ Reminders — {meeting.title}</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">

          {isPast && (
            <div style={{ background: 'var(--yellow-light)', border: '1px solid #fcd34d', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 13, color: 'var(--yellow)' }}>
              ⚠️ This meeting is in the past. Reminders won't fire for past meetings.
            </div>
          )}

          {/* Tab switcher */}
          <div style={{ display: 'flex', gap: 0, marginBottom: 20, border: '1px solid var(--gray2)', borderRadius: 8, overflow: 'hidden' }}>
            <button
              onClick={() => setTab('group')}
              style={{ flex: 1, padding: '10px', fontWeight: 700, fontSize: 13, border: 'none', cursor: 'pointer', background: tab === 'group' ? 'var(--blue)' : '#fff', color: tab === 'group' ? '#fff' : 'var(--gray6)', transition: 'all 0.15s' }}>
              👥 Group Reminders
              <div style={{ fontSize: 10, fontWeight: 400, marginTop: 2, opacity: 0.85 }}>Sends to all {meeting.invitedParticipants?.length || 0} participants</div>
            </button>
            <button
              onClick={() => setTab('personal')}
              style={{ flex: 1, padding: '10px', fontWeight: 700, fontSize: 13, border: 'none', borderLeft: '1px solid var(--gray2)', cursor: 'pointer', background: tab === 'personal' ? 'var(--blue)' : '#fff', color: tab === 'personal' ? '#fff' : 'var(--gray6)', transition: 'all 0.15s' }}>
              🔔 Remind Only Me
              <div style={{ fontSize: 10, fontWeight: 400, marginTop: 2, opacity: 0.85 }}>Personal reminder to you (admin)</div>
            </button>
          </div>

          {/* ── GROUP REMINDERS TAB ── */}
          {tab === 'group' && (
            <>
              <div style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 14 }}>
  {meeting.isPoll && !meeting.pollFinalized
    ? <>📊 <strong>Poll Meeting</strong> · Time will be confirmed after poll finalization · Emails sent to all invited participants at each reminder time.</>
    : <>📅 <strong>{meeting.date} at {meeting.time} IST</strong> · Emails sent to all invited participants at each reminder time.</>
  }
</div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Quick Add:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {PRESETS.map(p => (
                    <button key={p.minutesBefore} className="btn btn-ghost btn-xs"
                      style={{ background: reminders.find(r => r.minutesBefore === p.minutesBefore) ? 'var(--blue-light)' : undefined }}
                      onClick={() => addPreset(p)}>
                      + {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Custom Reminder:</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="number" min={1} placeholder="e.g. 3" value={custom.value}
                    onChange={e => setCustom({ ...custom, value: e.target.value })} style={{ width: 80 }} />
                  <select value={custom.unit} onChange={e => setCustom({ ...custom, unit: e.target.value })} style={{ flex: 1 }}>
                    <option value="minutes">Minutes before</option>
                    <option value="hours">Hours before</option>
                    <option value="days">Days before</option>
                  </select>
                  <button className="btn btn-primary btn-sm" onClick={addCustom}>+ Add</button>
                </div>
              </div>

              <div style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>
                  Scheduled Reminders ({reminders.length}):
                </div>
                {loading ? (
                  <div style={{ fontSize: 13, color: 'var(--gray4)', padding: '10px 0' }}>Loading...</div>
                ) : reminders.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--gray4)', padding: '10px 0', textAlign: 'center' }}>
                    No reminders set. Add from presets or custom above.
                  </div>
                ) : (
                  reminders.sort((a, b) => b.minutesBefore - a.minutesBefore).map((r, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: r.sent ? 'var(--green-light)' : 'var(--surface)', border: `1px solid ${r.sent ? '#86efac' : 'var(--gray2)'}`, borderRadius: 8, marginBottom: 6 }}>
                      <div style={{ fontSize: 18 }}>{r.sent ? '✅' : '⏰'}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: r.sent ? 'var(--green)' : 'var(--gray8)' }}>
                          {r.label} {r.sent && <span style={{ fontSize: 11 }}>(Already sent)</span>}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--gray4)' }}>Fires at: {getFireTime(r.minutesBefore)} IST</div>
                      </div>
                      {!r.sent && <button className="btn btn-danger btn-xs" onClick={() => removeReminder(i)}>✕ Remove</button>}
                    </div>
                  ))
                )}
              </div>

              <hr className="divider" />
              <div className="flex gap8">
                <button className="btn btn-primary" onClick={handleSave} disabled={saving || isPast}>
                  {saving ? 'Saving...' : `💾 Save ${reminders.length} Reminder(s)`}
                </button>
                <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
              </div>
            </>
          )}

          {/* ── PERSONAL REMINDER TAB ── */}
          {tab === 'personal' && (
            <>
              <div style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 16 }}>
                📧 Only <strong>you</strong> will receive this reminder email — not participants.
                <br/>📅 Meeting: <strong>{meeting.date} at {meeting.time} IST</strong>
              </div>

              {!personalResult ? (
                <>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Quick Select:</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
                    {PRESETS.map(p => (
                      <button key={p.minutesBefore}
                        className={`btn btn-sm ${personalSelected === p.minutesBefore ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => { setPersonalSelected(p.minutesBefore); setPersonalCustom({ value: '', unit: 'hours' }); }}>
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div style={{ background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Custom:</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input type="number" min={1} placeholder="e.g. 45" value={personalCustom.value}
                        onChange={e => { setPersonalCustom({ ...personalCustom, value: e.target.value }); setPersonalSelected(null); }}
                        style={{ width: 80 }} />
                      <select value={personalCustom.unit} onChange={e => { setPersonalCustom({ ...personalCustom, unit: e.target.value }); setPersonalSelected(null); }} style={{ flex: 1 }}>
                        <option value="minutes">Minutes before</option>
                        <option value="hours">Hours before</option>
                        <option value="days">Days before</option>
                      </select>
                    </div>
                  </div>

                  <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '8px 12px', marginBottom: 16, fontSize: 12, color: 'var(--blue2)' }}>
                    📧 Reminder email with full meeting details will be sent to your registered email only.
                  </div>

                  <div className="flex gap8">
                    <button className="btn btn-primary" onClick={handlePersonalSave}
                      disabled={savingPersonal || isPast || (!personalSelected && !personalCustom.value)}>
                      {savingPersonal ? '⏳ Setting...' : '🔔 Set My Reminder'}
                    </button>
                    <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
                  </div>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                  <div style={{ fontSize: 40, marginBottom: 12 }}>✅</div>
                  <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Personal Reminder Set!</div>
                  <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 4 }}>{personalResult.message}</div>
                  <div style={{ fontSize: 11, color: 'var(--gray4)', marginBottom: 20 }}>
                    Fires at: {personalResult.fireAt ? new Date(personalResult.fireAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : ''}
                  </div>
                  <button className="btn btn-primary" onClick={onClose}>Done ✓</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
