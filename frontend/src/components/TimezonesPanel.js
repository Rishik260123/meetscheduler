import { useState, useEffect } from 'react';
import { authAPI } from '../utils/api';
import CityTimezoneSearch from './CityTimezoneSearch';
import { ALL_TIMEZONES, TZ_NAMES } from '../utils/timezones';
import API from '../utils/api';

export default function TimezonesPanel({ activeTimezones, onUpdate, notify, user }) {
  const [times, setTimes] = useState({});
  const [selTz, setSelTz] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [newProfileTz, setNewProfileTz] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileTz, setProfileTz] = useState(user?.timezone || 'Asia/Kolkata');

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const t = {};
      const allTz = [...new Set([...activeTimezones, profileTz])];
      allTz.forEach(tz => {
        try {
          t[tz] = {
            time: new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now),
            date: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).format(now),
            hour: parseInt(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hour12: false }).format(now)),
          };
        } catch {}
      });
      setTimes(t);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeTimezones, profileTz]);

  const addTz = async () => {
    if (!selTz) { notify('Select a timezone first', 'err'); return; }
    if (activeTimezones.includes(selTz)) { notify('Already added!', 'err'); return; }
    const updated = [...activeTimezones, selTz];
    try {
      await authAPI.updateTimezones(updated);
      onUpdate(updated);
      setSelTz('');
      notify('Timezone added ✅', 'ok');
    } catch { notify('Failed to add timezone', 'err'); }
  };

  const removeTz = async (tz) => {
    if (tz === profileTz) { notify('Cannot remove your profile timezone!', 'err'); return; }
    const updated = activeTimezones.filter(t => t !== tz);
    try {
      await authAPI.updateTimezones(updated);
      onUpdate(updated);
      notify('Removed', 'info');
    } catch { notify('Failed to remove', 'err'); }
  };

  const saveProfileTimezone = async () => {
    if (!newProfileTz) { notify('Select a timezone first', 'err'); return; }
    setSavingProfile(true);
    try {
      await API.put('/auth/profile', { timezone: newProfileTz });
      setProfileTz(newProfileTz);

      // ── KEY FIX: persist timezone into localStorage so it survives refresh ──
      try {
        const stored = localStorage.getItem('ms_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          parsed.timezone = newProfileTz;
          localStorage.setItem('ms_user', JSON.stringify(parsed));
        }
      } catch {}

      notify(`Profile timezone updated to ${TZ_NAMES[newProfileTz] || newProfileTz} ✅`, 'ok');
      setEditingProfile(false);
      setNewProfileTz('');
      // Add to display list if not already there
      if (!activeTimezones.includes(newProfileTz)) {
        const updated = [...activeTimezones, newProfileTz];
        await authAPI.updateTimezones(updated);
        onUpdate(updated);
      }
    } catch { notify('Failed to update profile timezone', 'err'); }
    finally { setSavingProfile(false); }
  };

  const available = ALL_TIMEZONES.filter(tz => !activeTimezones.includes(tz));

  const t_profile = times[profileTz] || {};

  return (
    <div>
      <div className="page-head">
        <div className="page-title">🌍 Time Zones</div>
        <div className="page-sub">Your world clock dashboard — live times for your global team</div>
      </div>

      {/* ── MY PROFILE TIMEZONE ── */}
      <div className="card">
        <div className="card-head">
          <div className="card-title">🏠 My Profile Timezone</div>
          {!editingProfile && (
            <button className="btn btn-secondary btn-sm" onClick={() => setEditingProfile(true)}>
              ✏️ Change
            </button>
          )}
        </div>

        <div style={{ background: 'var(--blue-light)', border: '1.5px solid var(--blue-mid)', borderRadius: 10, padding: '14px 18px', marginBottom: editingProfile ? 16 : 0, display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ fontSize: 28 }}>🕐</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--blue2)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 3 }}>
              Your Current Timezone
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--blue)', fontFamily: 'monospace' }}>
              {t_profile.time || '--:--:--'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--gray5)', marginTop: 3 }}>
              {TZ_NAMES[profileTz] || profileTz} · {t_profile.date || ''}
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--blue2)', fontWeight: 600, textAlign: 'right' }}>
            Used for:<br/>
            <span style={{ color: 'var(--gray6)', fontWeight: 400 }}>Email times · Reminders<br/>Meeting local time display</span>
          </div>
        </div>

        {editingProfile && (
          <div>
            <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 14 }}>
              Search your city below. The live clock confirms the correct timezone before saving.
            </div>
            <CityTimezoneSearch value={newProfileTz} onChange={tz => setNewProfileTz(tz)} />
            <hr className="divider" />
            <div className="flex gap8">
              <button className="btn btn-primary" onClick={saveProfileTimezone} disabled={savingProfile || !newProfileTz}>
                {savingProfile ? 'Saving...' : '💾 Save as My Timezone'}
              </button>
              <button className="btn btn-ghost" onClick={() => { setEditingProfile(false); setNewProfileTz(''); }}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {/* ── ADD DISPLAY TIMEZONE ── */}
      <div className="card">
        <div className="card-head"><div className="card-title">➕ Add World Clock</div></div>
        <p style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 14 }}>
          Add timezones to your dashboard to monitor your team's local times at a glance.
        </p>
        <CityTimezoneSearch value={selTz} onChange={tz => setSelTz(tz)} />
        <hr className="divider" />
        <button className="btn btn-primary" onClick={addTz} disabled={!selTz}>+ Add to Dashboard</button>
      </div>

      {/* ── LIVE CLOCKS GRID ── */}
      <div className="tz-grid">
        {activeTimezones.map(tz => {
          const t = times[tz] || {};
          const isProfile = tz === profileTz;
          const isWork = t.hour >= 9 && t.hour < 18;
          return (
            <div key={tz} className={`tz-card ${isProfile ? 'ist-card' : ''}`}>
              {isProfile && (
                <div style={{ fontSize: 9, fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>
                  MY TIMEZONE
                </div>
              )}
              <div className="tz-name">{TZ_NAMES[tz] || tz}</div>
              <div className="tz-time" style={{ color: isProfile ? 'var(--blue)' : 'var(--gray8)' }}>{t.time || '--:--:--'}</div>
              <div className="tz-date">{t.date || ''}</div>
              <div className="tz-work" style={{ color: isWork ? 'var(--green)' : 'var(--gray4)' }}>
                {isWork ? '🟢 Work hours' : '🌙 Off hours'}
              </div>
              {isProfile
                ? <span className="tz-base-tag">BASE</span>
                : <button className="tz-rm" onClick={() => removeTz(tz)} title="Remove">✕</button>
              }
            </div>
          );
        })}
      </div>

      {activeTimezones.length === 0 && (
        <div className="empty"><div className="big">🌍</div>Add some timezones above to see live clocks.</div>
      )}
    </div>
  );
}
