import { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { bulkAPI } from '../utils/api';
import { TZ_NAMES, TZ_GROUPS } from '../utils/timezones';

export default function BulkImportModal({ groups, meetings, onClose, notify }) {
  const [step, setStep] = useState(1);
  const [parsed, setParsed] = useState(null);
  const [loading, setLoading] = useState(false);
  const [targetType, setTargetType] = useState('group');
  const [targetId, setTargetId] = useState('');
  // Emails are NOT sent during bulk import to avoid bounce-back floods
  // Admin uses "Send Notification" button on meeting card after verifying emails
  const [result, setResult] = useState(null);
  const [editRows, setEditRows] = useState([]);
  const fileRef = useRef();

  const handleFile = (file) => {
    if (!file) return;
    setLoading(true);

    // Use FileReader with readAsDataURL — works correctly for binary Excel files
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        // e.target.result is "data:application/...;base64,XXXXX"
        const dataUrl = e.target.result;
        const base64 = dataUrl.split(',')[1]; // extract only the base64 part

        const { data } = await bulkAPI.previewExcel(base64);
        setParsed(data);
        setEditRows(data.rows.map(r => ({ ...r })));
        setStep(2);
      } catch (err) {
        console.error('Parse error:', err);
        notify(err.response?.data?.message || 'Failed to parse file. Check column names: Name, Email, City, Country', 'err');
      } finally {
        setLoading(false);
        // Reset file input so same file can be re-selected
        if (fileRef.current) fileRef.current.value = '';
      }
    };
    reader.onerror = () => {
      notify('Failed to read file', 'err');
      setLoading(false);
    };
    reader.readAsDataURL(file); // Correct method for binary files
  };

  const updateRow = (i, field, val) => {
    setEditRows(prev => prev.map((r, idx) => idx === i ? { ...r, [field]: val, valid: !!(r.name || (field === 'name' ? val : '')) && !!(r.email || (field === 'email' ? val : '')) } : r));
  };

  const handleImport = async () => {
    if (!targetId) { notify('Select a group or meeting first', 'err'); return; }
    setLoading(true);
    try {
      const validRows = editRows.filter(r => r.name && r.email && r.email.includes('@'));
      if (validRows.length === 0) { notify('No valid rows to import', 'err'); setLoading(false); return; }
      const { data } = await bulkAPI.importParticipants(
        validRows,
        targetType === 'group' ? targetId : null,
        targetType === 'meeting' ? targetId : null,
        false, // Never send emails during bulk import
      );
      setResult(data);
      setStep(4);
      notify(`Import done: ${data.created} new, ${data.existing} updated`, 'ok');
    } catch (err) {
      notify(err.response?.data?.message || 'Import failed', 'err');
    } finally { setLoading(false); }
  };

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Name', 'Email', 'City', 'Country'],
      ['Alice Johnson', 'alice@example.com', 'Mumbai', 'India'],
      ['Bob Smith', 'bob@example.com', 'London', 'United Kingdom'],
      ['Charlie Chen', 'charlie@example.com', 'Tokyo', 'Japan'],
      ['Diana Kumar', 'diana@example.com', 'Dubai', 'UAE'],
      ['Eve Wilson', 'eve@example.com', 'New York', 'USA'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Participants');
    XLSX.writeFile(wb, 'meetsync_bulk_template.xlsx');
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 700 }}>
        <div className="modal-head">
          <div className="modal-title">📊 Bulk Import Participants via Excel</div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">

          {/* Step indicator */}
          <div style={{ display: 'flex', gap: 0, marginBottom: 22 }}>
            {['Upload File', 'Preview & Edit', 'Configure', 'Done'].map((s, i) => (
              <div key={i} style={{
                flex: 1, textAlign: 'center', padding: '7px 4px', fontSize: 11, fontWeight: 700,
                background: step === i + 1 ? 'var(--blue)' : step > i + 1 ? 'var(--blue-light)' : 'var(--gray1)',
                color: step === i + 1 ? '#fff' : step > i + 1 ? 'var(--blue)' : 'var(--gray4)',
                borderRadius: i === 0 ? '8px 0 0 8px' : i === 3 ? '0 8px 8px 0' : 0,
                borderRight: i < 3 ? '1px solid #fff' : 'none',
              }}>
                {step > i + 1 ? '✓ ' : ''}{s}
              </div>
            ))}
          </div>

          {/* STEP 1 — Upload */}
          {step === 1 && (
            <div>
              <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 10, padding: 16, marginBottom: 18 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--blue2)', marginBottom: 8 }}>📋 Required Excel Columns:</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12 }}>
                  {[
                    ['Name *', 'Full name of participant'],
                    ['Email *', 'Email for notifications'],
                    ['City', 'Used to auto-detect timezone'],
                    ['Country', 'Used with City for accuracy (e.g. "India", "USA", "United Kingdom")'],
                  ].map(([col, desc]) => (
                    <div key={col} style={{ background: '#fff', borderRadius: 6, padding: '6px 10px' }}>
                      <span style={{ fontWeight: 700, color: 'var(--blue)' }}>{col}</span>
                      <span style={{ color: 'var(--gray5)', marginLeft: 6, fontSize: 11 }}>{desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{ border: '2px dashed var(--gray3)', borderRadius: 10, padding: 32, textAlign: 'center', marginBottom: 16, cursor: 'pointer' }}
                onClick={() => !loading && fileRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}
              >
                <div style={{ fontSize: 36, marginBottom: 10 }}>📁</div>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Drop your Excel file here</div>
                <div style={{ fontSize: 12, color: 'var(--gray4)', marginBottom: 14 }}>or click to browse — supports .xlsx, .xls, .csv</div>
                <button className="btn btn-primary btn-sm" disabled={loading} onClick={e => { e.stopPropagation(); fileRef.current?.click(); }}>
                  {loading ? '⏳ Parsing...' : '📂 Browse File'}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={e => handleFile(e.target.files[0])}
                />
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="btn btn-ghost btn-sm" onClick={downloadTemplate}>📥 Download Template (.xlsx)</button>
                <span style={{ fontSize: 11, color: 'var(--gray4)' }}>Use the template to ensure correct column format</span>
              </div>
            </div>
          )}

          {/* STEP 2 — Preview & Edit */}
          {step === 2 && parsed && (
            <div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="badge badge-green">✅ {parsed.valid} valid</span>
                {parsed.invalid > 0 && <span className="badge badge-red">❌ {parsed.invalid} invalid</span>}
                {parsed.cityNotFound > 0 && <span className="badge badge-yellow">⚠️ {parsed.cityNotFound} timezone auto-detected as IST (unknown city)</span>}
                <span style={{ fontSize: 11, color: 'var(--gray4)', marginLeft: 'auto' }}>You can edit rows below before importing</span>
              </div>

              <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--gray2)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead style={{ background: 'var(--gray1)', position: 'sticky', top: 0, zIndex: 1 }}>
                    <tr>
                      {['#', 'Name', 'Email', 'City', 'Country', 'Timezone', 'Status'].map(h => (
                        <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, color: 'var(--gray5)', fontSize: 11, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {editRows.map((row, i) => (
                      <tr key={i} style={{ background: row.valid ? (i % 2 === 0 ? '#fff' : 'var(--surface)') : '#fef2f2', borderBottom: '1px solid var(--gray2)' }}>
                        <td style={{ padding: '6px 10px', color: 'var(--gray4)', fontSize: 11 }}>{row.row}</td>
                        <td style={{ padding: '6px 10px' }}>
                          <input value={row.name} onChange={e => updateRow(i, 'name', e.target.value)}
                            style={{ border: '1px solid var(--gray2)', borderRadius: 4, padding: '3px 6px', width: '100%', fontSize: 12 }} />
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          <input value={row.email} onChange={e => updateRow(i, 'email', e.target.value)}
                            style={{ border: '1px solid var(--gray2)', borderRadius: 4, padding: '3px 6px', width: '100%', fontSize: 12 }} />
                        </td>
                        <td style={{ padding: '6px 10px', color: 'var(--gray5)', whiteSpace: 'nowrap' }}>{row.city}</td>
                        <td style={{ padding: '6px 10px', color: 'var(--gray5)', whiteSpace: 'nowrap' }}>{row.country}</td>
                        <td style={{ padding: '6px 10px', minWidth: 160 }}>
                          <select value={row.timezone} onChange={e => updateRow(i, 'timezone', e.target.value)}
                            style={{ fontSize: 11, border: '1px solid var(--gray2)', borderRadius: 4, padding: '2px 4px', width: '100%' }}>
                            {Object.entries(TZ_GROUPS).map(([group, tzList]) => (
                              <optgroup key={group} label={group}>
                                {tzList.map(tz => <option key={tz} value={tz}>{TZ_NAMES[tz]}</option>)}
                              </optgroup>
                            ))}
                          </select>
                          {row.cityNotFound && (
                            <div style={{ fontSize: 9, color: 'var(--yellow)', marginTop: 2 }}>⚠️ City not found, defaulted</div>
                          )}
                        </td>
                        <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>
                          {row.valid
                            ? <span style={{ color: 'var(--green)', fontWeight: 700, fontSize: 11 }}>✅ OK</span>
                            : <span style={{ color: 'var(--red)', fontWeight: 700, fontSize: 11 }}>❌ {row.error}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex gap8" style={{ marginTop: 16 }}>
                <button className="btn btn-primary" onClick={() => setStep(3)}>
                  Continue with {editRows.filter(r => r.valid !== false && r.email?.includes('@')).length} valid rows →
                </button>
                <button className="btn btn-ghost" onClick={() => { setStep(1); setParsed(null); setEditRows([]); }}>← Re-upload</button>
              </div>
            </div>
          )}

          {/* STEP 3 — Configure */}
          {step === 3 && (
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--gray7)', marginBottom: 18 }}>
                Ready to import <strong>{editRows.filter(r => r.valid !== false && r.email?.includes('@')).length}</strong> participant(s). Choose destination:
              </div>

              <div className="fg" style={{ marginBottom: 14 }}>
                <label>Add To</label>
                <select value={targetType} onChange={e => { setTargetType(e.target.value); setTargetId(''); }}>
                  <option value="group">A Group</option>
                  <option value="meeting">A Specific Meeting</option>
                </select>
              </div>

              {targetType === 'group' && (
                <div className="fg" style={{ marginBottom: 14 }}>
                  <label>Select Group *</label>
                  <select value={targetId} onChange={e => setTargetId(e.target.value)}>
                    <option value="">— Choose group —</option>
                    {groups.map(g => (
                      <option key={g._id} value={g._id}>
                        {g.name} ({g.members?.filter(m => m.status === 'approved').length || 0} members)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetType === 'meeting' && (
                <div className="fg" style={{ marginBottom: 14 }}>
                  <label>Select Meeting *</label>
                  <select value={targetId} onChange={e => setTargetId(e.target.value)}>
                    <option value="">— Choose meeting —</option>
                    {meetings.map(m => (
                      <option key={m._id} value={m._id}>{m.title} — {m.date}</option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '10px 14px', marginBottom: 20, fontSize: 12 }}>
                <div style={{ fontWeight: 700, color: 'var(--blue2)', marginBottom: 4 }}>ℹ️ About email notifications</div>
                <div style={{ color: 'var(--gray6)', lineHeight: 1.6 }}>
                  Emails are <strong>not sent automatically</strong> during bulk import. This prevents bounce-back floods when testing with sample data.
                  <br/>After import, use the <strong>📧 Send Notification</strong> button on each meeting card to send emails to verified participants only.
                </div>
              </div>

              <div className="flex gap8">
                <button className="btn btn-primary" onClick={handleImport} disabled={loading || !targetId}>
                  {loading ? '⏳ Importing...' : `📥 Import ${editRows.filter(r => r.email?.includes('@')).length} Participants`}
                </button>
                <button className="btn btn-ghost" onClick={() => setStep(2)}>← Back</button>
              </div>
            </div>
          )}

          {/* STEP 4 — Done */}
          {step === 4 && result && (
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div style={{ fontSize: 48, marginBottom: 14 }}>✅</div>
              <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 18 }}>Import Complete!</div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginBottom: 24 }}>
                <div style={{ background: 'var(--green-light)', border: '1px solid #86efac', borderRadius: 10, padding: '14px 22px', minWidth: 100 }}>
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--green)' }}>{result.created}</div>
                  <div style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>New Accounts</div>
                </div>
                <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 10, padding: '14px 22px', minWidth: 100 }}>
                  <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--blue)' }}>{result.existing}</div>
                  <div style={{ fontSize: 12, color: 'var(--blue)', fontWeight: 600 }}>Already Existed</div>
                </div>
                {result.failed > 0 && (
                  <div style={{ background: 'var(--red-light)', border: '1px solid #fca5a5', borderRadius: 10, padding: '14px 22px', minWidth: 100 }}>
                    <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--red)' }}>{result.failed}</div>
                    <div style={{ fontSize: 12, color: 'var(--red)', fontWeight: 600 }}>Failed</div>
                  </div>
                )}
              </div>
              <button className="btn btn-primary" onClick={onClose} style={{ marginRight: 8 }}>Done ✓</button>
              <button className="btn btn-ghost" onClick={() => { setStep(1); setParsed(null); setEditRows([]); setResult(null); }}>Import More</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
