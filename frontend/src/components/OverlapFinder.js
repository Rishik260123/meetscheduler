import { useState } from 'react';
import { TZ_NAMES } from '../utils/timezones';

// ── Utility: convert UTC hour index to IST time string
function utcHourToIST(base, h) {
  const t = new Date(base.getTime() + h * 3600000);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true
  }).format(t);
}

// ── Utility: get local hour for a person at UTC+h
function getLocalHour(base, h, tz) {
  const t = new Date(base.getTime() + h * 3600000);
  return parseInt(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hour12: false }).format(t));
}

export default function OverlapFinder({ participants, notify, adminUser }) {
  const today = new Date().toISOString().split('T')[0];

  // Section A — existing: participant overlap only
  const [dateA, setDateA] = useState(today);
  const [workStartA, setWorkStartA] = useState('09:00');
  const [workEndA, setWorkEndA] = useState('18:00');
  const [resultA, setResultA] = useState(null);
  const [selectedParticipants, setSelectedParticipants] = useState([]);

  // Section B — new: admin + participants with custom working hours per person
  const [dateB, setDateB] = useState(today);
  const [adminStart, setAdminStart] = useState('09:00');
  const [adminEnd, setAdminEnd] = useState('18:00');
  const [partStart, setPartStart] = useState('09:00');
  const [partEnd, setPartEnd] = useState('18:00');
  const [resultB, setResultB] = useState(null);
  const [durationMins, setDurationMins] = useState(60);

  const toggleParticipant = (id) => {
    setSelectedParticipants(prev =>
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  // ── SECTION A: Find slots when selected participants overlap ─────────────
  const computeA = () => {
    const chosen = participants.filter(p => selectedParticipants.includes(p._id));
    if (!chosen.length) { notify('Select at least one participant', 'err'); return; }
    if (!dateA) { notify('Select a date', 'err'); return; }

    const ws = parseInt(workStartA);
    const we = parseInt(workEndA);
    const base = new Date(dateA + 'T00:00:00Z');
    const ov = Array(24).fill(0);

    const bars = chosen.map(p => {
      const slots = Array.from({ length: 24 }, (_, h) => {
        const lh = getLocalHour(base, h, p.timezone || 'Asia/Kolkata');
        const inW = lh >= ws && lh < we;
        if (inW) ov[h]++;
        return inW ? 'work' : 'off';
      });
      return { p, slots };
    });

    const best = [];
    for (let h = 0; h < 24; h++) if (ov[h] === chosen.length) best.push(h);

    const bestText = best.length
      ? { type: 'success', text: `All ${chosen.length} available (IST): ${best.map(h => utcHourToIST(base, h)).join(' · ')}` }
      : { type: 'warn', text: `No full overlap. Peak: ${Math.max(...ov)}/${chosen.length} participants.` };

    setResultA({ bars, ov, bestText, total: chosen.length });
  };

  // ── SECTION B: Find slots for admin + all participants ────────────────────
  const computeB = () => {
    if (!dateB) { notify('Select a date', 'err'); return; }

    const adminTz = adminUser?.timezone || 'Asia/Kolkata';
    const ws_admin = parseInt(adminStart);
    const we_admin = parseInt(adminEnd);
    const ws_part = parseInt(partStart);
    const we_part = parseInt(partEnd);
    const base = new Date(dateB + 'T00:00:00Z');
    const durHours = Math.ceil(durationMins / 60);

    // Build availability per hour (0=everyone free, lower=fewer available)
    const everyone = [
      { name: adminUser?.name || 'Admin', tz: adminTz, wsH: ws_admin, weH: we_admin, isAdmin: true },
      ...participants.map(p => ({ name: p.name, tz: p.timezone || 'Asia/Kolkata', wsH: ws_part, weH: we_part, isAdmin: false })),
    ];

    const hourlyCount = Array(24).fill(0);
    const bars = everyone.map(person => {
      const slots = Array.from({ length: 24 }, (_, h) => {
        const lh = getLocalHour(base, h, person.tz);
        const inW = lh >= person.wsH && lh < person.weH;
        if (inW) hourlyCount[h]++;
        return inW ? 'work' : 'off';
      });
      return { person, slots };
    });

    // Find slots where EVERYONE is free for the required duration
    const total = everyone.length;
    const fullOverlap = [];
    const partialOverlap = []; // at least admin + majority

    for (let h = 0; h <= 24 - durHours; h++) {
      // Check if all hours in [h, h+durHours) have full overlap
      const allFull = Array.from({ length: durHours }, (_, i) => hourlyCount[h + i] === total).every(Boolean);
      if (allFull) {
        fullOverlap.push(h);
      } else {
        const minCount = Math.min(...Array.from({ length: durHours }, (_, i) => hourlyCount[h + i]));
        if (minCount >= Math.ceil(total * 0.7)) { // 70%+ available
          partialOverlap.push({ h, count: minCount });
        }
      }
    }

    // Format results
    const fmtSlot = (h) => {
      const start = utcHourToIST(base, h);
      const end = utcHourToIST(base, h + durHours);
      return `${start} – ${end} IST`;
    };

    setResultB({
      bars, hourlyCount, total,
      fullOverlap, partialOverlap,
      adminTz, durHours,
      fmtSlot,
    });
  };

  const Legend = () => (
    <div style={{ display: 'flex', gap: 16, fontSize: 11, color: 'var(--gray5)', marginBottom: 8 }}>
      <span><span style={{ display: 'inline-block', width: 12, height: 12, background: '#bbf7d0', borderRadius: 2, marginRight: 4 }} />Available</span>
      <span><span style={{ display: 'inline-block', width: 12, height: 12, background: '#e2e8f0', borderRadius: 2, marginRight: 4 }} />Busy/Off</span>
      <span><span style={{ display: 'inline-block', width: 12, height: 12, background: '#2563eb', borderRadius: 2, marginRight: 4 }} />Everyone free</span>
    </div>
  );

  return (
    <div>
      <div className="page-head">
        <div className="page-title">🔍 Overlap Finder</div>
        <div className="page-sub">Find the best meeting time across all timezones.</div>
      </div>

      {/* ═══════════════════════════════════════════════════════
          SECTION A — Participant-only overlap (existing)
      ═══════════════════════════════════════════════════════ */}
      <div className="card">
        <div className="card-head">
          <div className="card-title">👥 Section A — Participant Availability</div>
          <span className="card-sub">Find when selected participants are free</span>
        </div>

        {participants.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--gray4)', padding: '10px 0' }}>
            No participants yet. Add group members to use this finder.
          </div>
        ) : (
          <>
            {/* Participant selector */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 8 }}>Select participants to check:</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-xs" onClick={() => setSelectedParticipants(participants.map(p => p._id))}>✓ All</button>
                <button className="btn btn-ghost btn-xs" onClick={() => setSelectedParticipants([])}>✕ None</button>
                {participants.map(p => (
                  <button key={p._id}
                    className={`btn btn-xs ${selectedParticipants.includes(p._id) ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => toggleParticipant(p._id)}>
                    {p.name?.split(' ')[0]} ({TZ_NAMES[p.timezone]?.split('(')[1]?.replace(')', '') || '?'})
                  </button>
                ))}
              </div>
            </div>

            <div className="form-grid">
              <div className="fg"><label>Date</label><input type="date" value={dateA} onChange={e => setDateA(e.target.value)} /></div>
              <div className="fg"><label>Work Start</label><input type="time" value={workStartA} onChange={e => setWorkStartA(e.target.value)} /></div>
              <div className="fg"><label>Work End</label><input type="time" value={workEndA} onChange={e => setWorkEndA(e.target.value)} /></div>
            </div>
            <hr className="divider" />
            <button className="btn btn-primary" onClick={computeA} disabled={!selectedParticipants.length}>
              🔍 Find Overlap
            </button>
          </>
        )}
      </div>

      {resultA && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>
            Section A Results — Availability Grid <span className="card-sub">(UTC hours, {resultA.total} participants)</span>
          </div>
          <Legend />
          <div className="ov-hr-row">
            {Array.from({ length: 24 }, (_, i) => <div key={i} className="ov-hr">{String(i).padStart(2, '0')}</div>)}
          </div>
          {resultA.bars.map(({ p, slots }) => (
            <div key={p._id} className="ov-bar">
              <div className="ov-label" title={TZ_NAMES[p.timezone]}>{p.name?.slice(0, 8)}</div>
              <div className="ov-slots">
                {slots.map((s, h) => (
                  <div key={h} className={`ov-slot ${resultA.ov[h] === resultA.total ? 'overlap' : s}`} title={`UTC ${h}:00 → ${utcHourToIST(new Date(dateA + 'T00:00:00Z'), h)} IST`} />
                ))}
              </div>
            </div>
          ))}
          <hr className="divider" />
          {resultA.bestText.type === 'success'
            ? <div className="best-slot-box"><strong style={{ color: 'var(--green)' }}>✅ {resultA.bestText.text}</strong></div>
            : <div className="no-slot-box">⚠️ {resultA.bestText.text}</div>
          }
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
          SECTION B — Admin + Participants working hours
      ═══════════════════════════════════════════════════════ */}
      <div className="card" style={{ borderTop: '3px solid var(--blue)' }}>
        <div className="card-head">
          <div className="card-title">👑 Section B — Admin + All Participants</div>
          <span className="card-sub">Best slot considering everyone's working hours</span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 16, lineHeight: 1.6 }}>
          This considers <strong>your working hours</strong> (as admin) AND <strong>all participants' working hours</strong> in their own timezones.
          It finds slots where everyone — or the maximum number of people — can attend.
        </p>

        <div className="form-grid">
          <div className="fg"><label>Date</label><input type="date" value={dateB} onChange={e => setDateB(e.target.value)} /></div>
          <div className="fg"><label>Meeting Duration (min)</label>
            <select value={durationMins} onChange={e => setDurationMins(parseInt(e.target.value))}>
              {[30, 45, 60, 90, 120].map(d => <option key={d} value={d}>{d} min</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 14 }}>
          <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--blue2)', marginBottom: 10 }}>
              👑 Admin Working Hours ({TZ_NAMES[adminUser?.timezone]?.split('(')[1]?.replace(')', '') || 'IST'})
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div className="fg" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 11 }}>Start</label>
                <input type="time" value={adminStart} onChange={e => setAdminStart(e.target.value)} />
              </div>
              <div className="fg" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 11 }}>End</label>
                <input type="time" value={adminEnd} onChange={e => setAdminEnd(e.target.value)} />
              </div>
            </div>
          </div>
          <div style={{ background: 'var(--green-light)', border: '1px solid #86efac', borderRadius: 8, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#16a34a', marginBottom: 10 }}>
              👥 Participants' Working Hours (in their own timezones)
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div className="fg" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 11 }}>Start</label>
                <input type="time" value={partStart} onChange={e => setPartStart(e.target.value)} />
              </div>
              <div className="fg" style={{ marginBottom: 0 }}>
                <label style={{ fontSize: 11 }}>End</label>
                <input type="time" value={partEnd} onChange={e => setPartEnd(e.target.value)} />
              </div>
            </div>
          </div>
        </div>

        {participants.length === 0 && (
          <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 7, padding: '8px 12px', fontSize: 12, color: '#92400e', marginBottom: 12 }}>
            ⚠️ No participants in your groups yet. Results will only show admin availability.
          </div>
        )}

        <hr className="divider" />
        <button className="btn btn-primary" onClick={computeB}>👑 Find Best Time for Everyone</button>
      </div>

      {resultB && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>
            Section B Results — Admin + {resultB.total - 1} Participant(s) <span className="card-sub">({durationMins}min meeting)</span>
          </div>
          <Legend />

          <div className="ov-hr-row">
            {Array.from({ length: 24 }, (_, i) => <div key={i} className="ov-hr">{String(i).padStart(2, '0')}</div>)}
          </div>
          {resultB.bars.map(({ person, slots }, idx) => (
            <div key={idx} className="ov-bar">
              <div className="ov-label" style={{ fontWeight: person.isAdmin ? 700 : 400 }}>
                {person.isAdmin ? '👑' : ''}{person.name?.slice(0, 7)}
              </div>
              <div className="ov-slots">
                {slots.map((s, h) => (
                  <div key={h}
                    className={`ov-slot ${resultB.hourlyCount[h] === resultB.total ? 'overlap' : s}`}
                    title={`${person.name} at UTC ${h}: ${s === 'work' ? '✅ Working' : '❌ Off'} · ${utcHourToIST(new Date(dateB + 'T00:00:00Z'), h)} IST`}
                  />
                ))}
              </div>
            </div>
          ))}

          <hr className="divider" />

          {/* Full overlap slots */}
          {resultB.fullOverlap.length > 0 ? (
            <div style={{ background: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: 10, padding: 16, marginBottom: 12 }}>
              <div style={{ fontWeight: 700, color: '#16a34a', fontSize: 14, marginBottom: 8 }}>
                ✅ Perfect Slots — Everyone Available ({durationMins} min)
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {resultB.fullOverlap.map(h => (
                  <div key={h} style={{ background: '#fff', border: '1.5px solid #86efac', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 700, color: '#16a34a' }}>
                    {resultB.fmtSlot(h)}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 10, padding: 14, marginBottom: 12 }}>
              <div style={{ fontWeight: 700, color: '#dc2626', marginBottom: 4 }}>❌ No perfect slot found</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                No single {durationMins}-min window works for everyone simultaneously across all timezones.
              </div>
            </div>
          )}

          {/* Partial overlap slots */}
          {resultB.partialOverlap.length > 0 && (
            <div style={{ background: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: 10, padding: 16 }}>
              <div style={{ fontWeight: 700, color: '#d97706', fontSize: 13, marginBottom: 8 }}>
                ⚡ Best Compromise Slots — 70%+ Available
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {resultB.partialOverlap.slice(0, 6).map(({ h, count }) => (
                  <div key={h} style={{ background: '#fff', border: '1.5px solid #fcd34d', borderRadius: 8, padding: '8px 14px', fontSize: 12, color: '#d97706' }}>
                    <div style={{ fontWeight: 700 }}>{resultB.fmtSlot(h)}</div>
                    <div style={{ fontSize: 10, marginTop: 2 }}>{count}/{resultB.total} available</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
