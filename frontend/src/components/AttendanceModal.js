import { useState, useRef, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { bulkAPI } from '../utils/api';

export default function AttendanceModal({ meeting, onClose, notify }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    // Load existing report if available
    bulkAPI.getAttendance(meeting._id)
      .then(r => { if (r.data.report?.length) setReport(r.data); })
      .catch(() => {});
  }, [meeting._id]);

  const handleFile = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const ab = await file.arrayBuffer();
      const arr = new Uint8Array(ab);
      let binary = '';
      arr.forEach(b => binary += String.fromCharCode(b));
      const base64 = btoa(binary);

      const { data } = await bulkAPI.uploadAttendance(meeting._id, base64);
      setReport(data);
      notify(data.message, 'ok');
    } catch (err) {
      notify(err.response?.data?.message || 'Failed to process file', 'err');
    } finally { setUploading(false); }
  };

  const exportReport = () => {
    if (!report?.report) return;
    const rows = report.report.map(r => ({
      Name: r.name, Email: r.email,
      Status: r.status === 'attended' ? 'Attended' : r.status === 'absent' ? 'Absent' : 'Uninvited Guest',
      'Duration (min)': r.duration || 0,
      'Join Time': r.joinTime || '-',
      'Leave Time': r.leaveTime || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    XLSX.writeFile(wb, `attendance_${meeting.title.replace(/\s+/g, '_')}.xlsx`);
  };

  const STATUS_CFG = {
    attended:  { label: '✅ Attended',       bg: '#f0fdf4', color: '#16a34a', border: '#86efac' },
    absent:    { label: '❌ Absent',         bg: '#fef2f2', color: '#dc2626', border: '#fca5a5' },
    uninvited: { label: '⚠️ Uninvited Guest', bg: '#fffbeb', color: '#d97706', border: '#fcd34d' },
  };

  const attended = report?.report?.filter(r => r.status === 'attended') || [];
  const absent = report?.report?.filter(r => r.status === 'absent') || [];
  const uninvited = report?.report?.filter(r => r.status === 'uninvited') || [];

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 640 }}>
        <div className="modal-head">
          <div className="modal-title">📊 Attendance Report — {meeting.title}</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">

          {/* Upload section */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 10, padding: 16, marginBottom: 18 }}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>📁 Upload Google Meet Attendance File</div>
            <div style={{ fontSize: 12, color: 'var(--gray5)', marginBottom: 12 }}>
              Download the attendance report from Google Meet after your meeting (CSV format). The system will compare it against your invited participants.
            </div>
            <div style={{ fontSize: 11, color: 'var(--gray4)', marginBottom: 12, background: 'var(--blue-light)', borderRadius: 6, padding: '6px 10px' }}>
              💡 In Google Meet: Meeting details → Attendance → Download. Requires Google Workspace or enabled attendance tracking.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? '⏳ Processing...' : '📂 Upload Attendance CSV'}
              </button>
              {report?.report?.length > 0 && (
                <button className="btn btn-success btn-sm" onClick={exportReport}>📥 Export Report</button>
              )}
              <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" style={{ display: 'none' }}
                onChange={e => handleFile(e.target.files[0])} />
            </div>
          </div>

          {/* Report */}
          {report?.report?.length > 0 ? (
            <>
              {/* Summary cards */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 18 }}>
                {[
                  { label: 'Attended', count: attended.length, ...STATUS_CFG.attended },
                  { label: 'Absent', count: absent.length, ...STATUS_CFG.absent },
                  { label: 'Uninvited', count: uninvited.length, ...STATUS_CFG.uninvited },
                ].map(({ label, count, bg, color, border }) => (
                  <div key={label} style={{ background: bg, border: `1.5px solid ${border}`, borderRadius: 10, padding: '14px', textAlign: 'center' }}>
                    <div style={{ fontSize: 26, fontWeight: 800, color }}>{count}</div>
                    <div style={{ fontSize: 12, color, fontWeight: 600 }}>{label}</div>
                  </div>
                ))}
              </div>

              {/* Attendance rate bar */}
              <div style={{ marginBottom: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--gray5)', marginBottom: 6 }}>
                  <span>Attendance Rate</span>
                  <span style={{ fontWeight: 700 }}>
                    {Math.round(attended.length / Math.max(attended.length + absent.length, 1) * 100)}%
                  </span>
                </div>
                <div style={{ height: 8, background: 'var(--gray2)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%', borderRadius: 4,
                    width: `${Math.round(attended.length / Math.max(attended.length + absent.length, 1) * 100)}%`,
                    background: 'linear-gradient(90deg, #16a34a, #22c55e)',
                  }} />
                </div>
              </div>

              {/* Participant table */}
              <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid var(--gray2)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead style={{ background: 'var(--gray1)', position: 'sticky', top: 0 }}>
                    <tr>
                      {['Participant', 'Email', 'Status', 'Duration', 'Joined At'].map(h => (
                        <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, color: 'var(--gray5)', fontSize: 11 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.report.map((r, i) => {
                      const cfg = STATUS_CFG[r.status];
                      return (
                        <tr key={i} style={{ borderBottom: '1px solid var(--gray2)', background: i % 2 === 0 ? '#fff' : 'var(--surface)' }}>
                          <td style={{ padding: '8px 10px', fontWeight: 600 }}>{r.name}</td>
                          <td style={{ padding: '8px 10px', color: 'var(--gray5)' }}>{r.email}</td>
                          <td style={{ padding: '8px 10px' }}>
                            <span style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}`, borderRadius: 20, padding: '2px 8px', fontSize: 10, fontWeight: 700 }}>
                              {cfg.label}
                            </span>
                          </td>
                          <td style={{ padding: '8px 10px', color: r.duration > 0 ? 'var(--gray8)' : 'var(--gray4)' }}>
                            {r.duration > 0 ? `${r.duration} min` : '-'}
                          </td>
                          <td style={{ padding: '8px 10px', color: 'var(--gray5)', fontSize: 11 }}>
                            {r.joinTime || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {report.uploadedAt && (
                <div style={{ fontSize: 11, color: 'var(--gray4)', marginTop: 10 }}>
                  Last uploaded: {new Date(report.uploadedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                </div>
              )}
            </>
          ) : (
            <div className="empty">
              <div className="big">📊</div>
              No attendance report yet. Upload your Google Meet attendance CSV above.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
