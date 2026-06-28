import { useState, useEffect } from 'react';
import { agendaAPI } from '../utils/api';

export default function AgendaPanel({ meetings, participants, notify }) {
  const [selectedMeetingId, setSelectedMeetingId] = useState('');
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ item: '', duration: 10, owner: '' });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedMeetingId) { setItems([]); return; }
    agendaAPI.getByMeeting(selectedMeetingId).then(r => setItems(r.data)).catch(() => {});
  }, [selectedMeetingId]);

  const addItem = async () => {
    if (!selectedMeetingId) { notify('Select a meeting first!', 'err'); return; }
    if (!form.item.trim()) { notify('Enter agenda item!', 'err'); return; }
    setLoading(true);
    try {
      const { data } = await agendaAPI.create({ ...form, meeting: selectedMeetingId });
      setItems(prev => [...prev, data]);
      setForm({ item: '', duration: 10, owner: '' });
      notify('Agenda item added ✅', 'ok');
    } catch { notify('Failed to add', 'err'); }
    finally { setLoading(false); }
  };

  const deleteItem = async (id) => {
    try {
      await agendaAPI.delete(id);
      setItems(prev => prev.filter(i => i._id !== id));
      notify('Removed', 'info');
    } catch { notify('Delete failed', 'err'); }
  };

  const total = items.reduce((s, i) => s + i.duration, 0);
  const selectedMeeting = meetings.find(m => m._id === selectedMeetingId);

  return (
    <div>
      <div className="page-head"><div className="page-title">📋 Agenda Builder</div><div className="page-sub">Build and export structured agendas for your meetings.</div></div>

      <div className="card">
        <div className="card-head"><div className="card-title">Add Agenda Item</div></div>
        <div className="form-grid">
          <div className="fg full">
            <label>Select Meeting *</label>
            <select value={selectedMeetingId} onChange={e => setSelectedMeetingId(e.target.value)}>
              <option value="">— Select Meeting —</option>
              {meetings.map(m => <option key={m._id} value={m._id}>{m.title} ({m.date})</option>)}
            </select>
          </div>
          <div className="fg full"><label>Agenda Item *</label><input placeholder="e.g. Review IRT crack detection results" value={form.item} onChange={e => setForm({ ...form, item: e.target.value })} /></div>
          <div className="fg"><label>Duration (min)</label><input type="number" value={form.duration} min={1} onChange={e => setForm({ ...form, duration: parseInt(e.target.value) || 10 })} /></div>
          <div className="fg"><label>Assigned To</label>
            <select value={form.owner} onChange={e => setForm({ ...form, owner: e.target.value })}>
              <option value="">— Anyone —</option>
              {participants.map(p => <option key={p._id} value={p.name}>{p.name}</option>)}
            </select>
          </div>
        </div>
        <hr className="divider" />
        <button className="btn btn-primary" onClick={addItem} disabled={loading}>+ Add Item</button>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title">Agenda Items {selectedMeeting && <span className="card-sub">— {selectedMeeting.title}</span>}</div>
          {items.length > 0 && <button className="btn btn-teal btn-sm" onClick={() => exportAgendaPDF(selectedMeeting, items)}>📄 Export PDF</button>}
        </div>
        {!selectedMeetingId ? (
          <div className="empty"><div className="big">📋</div>Select a meeting above to view or add agenda items.</div>
        ) : items.length === 0 ? (
          <div className="empty"><div className="big">📝</div>No agenda items yet for this meeting.</div>
        ) : (
          <>
            {items.map((ag, i) => (
              <div key={ag._id} className="ag-item">
                <div className="ag-num">{i + 1}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--gray8)' }}>{ag.item}</div>
                  <div className="ag-dur">⏱ {ag.duration} min{ag.owner ? ` · 👤 ${ag.owner}` : ''}</div>
                </div>
                <button className="btn btn-danger btn-xs" onClick={() => deleteItem(ag._id)}>✕</button>
              </div>
            ))}
            <div className="ag-total">
              ⏱ Total: <strong>{total} min</strong> ({Math.floor(total / 60)}h {total % 60}m) · {items.length} items
              {selectedMeeting && total > selectedMeeting.duration && (
                <span style={{ color: 'var(--red)', marginLeft: 12 }}>⚠️ Exceeds meeting duration ({selectedMeeting.duration}min)</span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function exportAgendaPDF(meeting, items) {
  if (!meeting || !items.length) return;
  const total = items.reduce((s, a) => s + a.duration, 0);
  const w = window.open('', '_blank');
  w.document.write(`<!DOCTYPE html><html><head><title>Agenda — ${meeting.title}</title>
  <style>body{font-family:'Segoe UI',Arial,sans-serif;padding:40px;color:#1e293b;max-width:640px;margin:0 auto}
  h1{color:#2563eb;font-size:22px;margin-bottom:4px}.meta{color:#64748b;font-size:13px;margin-bottom:28px}
  .item{display:flex;gap:16px;padding:13px 0;border-bottom:1px solid #e2e8f0}
  .num{background:#2563eb;color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0}
  .text{flex:1;font-size:14px}.dur{color:#94a3b8;font-size:12px;margin-top:3px}
  .total{margin-top:20px;background:#eff6ff;border-radius:8px;padding:13px 16px;font-size:13px;color:#1d4ed8;font-weight:600}
  @media print{body{padding:20px}}</style></head><body>
  <h1>📋 ${meeting.title}</h1>
  <div class="meta">📅 ${meeting.date} · ⏰ ${meeting.time} IST · ⏱ ${meeting.duration}min · 📡 ${meeting.platform}</div>
  ${items.map((a, i) => `<div class="item"><div class="num">${i + 1}</div><div class="text"><div>${a.item}</div><div class="dur">⏱ ${a.duration} min${a.owner ? ' · 👤 ' + a.owner : ''}</div></div></div>`).join('')}
  <div class="total">Total: ${total} min (${Math.floor(total / 60)}h ${total % 60}m) · ${items.length} items</div>
  <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
