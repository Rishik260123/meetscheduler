import { useState, useEffect } from 'react';
import { groupsAPI } from '../utils/api';

export default function JoinGroupPage({ code, onDone }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    groupsAPI.getJoinInfo(code)
      .then(r => setInfo(r.data))
      .catch(() => setInfo(null))
      .finally(() => setLoading(false));
  }, [code]);

  const join = async () => {
    setJoining(true);
    try {
      const { data } = await groupsAPI.join(code);
      setResult({ ok: true, message: data.message });
    } catch (err) {
      setResult({ ok: false, message: err.response?.data?.message || 'Failed to join' });
    } finally { setJoining(false); }
  };

  if (loading) return (
    <div className="auth-page">
      <div className="auth-box" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>⏳</div>
        <div>Loading group info...</div>
      </div>
    </div>
  );

  if (!info) return (
    <div className="auth-page">
      <div className="auth-box" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>❌</div>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Invalid Join Link</div>
        <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 20 }}>This link is invalid or has expired.</div>
        <button className="btn btn-ghost" onClick={onDone}>← Go to Login</button>
      </div>
    </div>
  );

  if (result) return (
    <div className="auth-page">
      <div className="auth-box" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>{result.ok ? '✅' : '❌'}</div>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>{result.ok ? 'Request Sent!' : 'Error'}</div>
        <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 20 }}>{result.message}</div>
        <button className="btn btn-primary" onClick={onDone}>Go to Dashboard →</button>
      </div>
    </div>
  );

  return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-logo">Meet<em>Sync</em></div>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>👥</div>
          <div style={{ fontWeight: 800, fontSize: 20 }}>{info.name}</div>
          {info.description && <div style={{ fontSize: 13, color: 'var(--gray5)', marginTop: 6 }}>{info.description}</div>}
        </div>
        <div style={{ background: 'var(--surface)', border: '1px solid var(--gray2)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
          <div style={{ fontSize: 13, marginBottom: 6 }}>👑 <strong>Admin:</strong> {info.admin?.name}</div>
          <div style={{ fontSize: 13, marginBottom: 6 }}>👥 <strong>Members:</strong> {info.memberCount}</div>
          <div style={{ fontSize: 13 }}>{info.joinMode === 'auto' ? '⚡ <strong>Auto-accept</strong> — You will join instantly' : '🔒 <strong>Manual approval</strong> — Admin reviews your request'}</div>
        </div>
        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={join} disabled={joining}>
          {joining ? 'Processing...' : info.joinMode === 'auto' ? '✅ Join Group' : '📨 Request to Join'}
        </button>
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button className="link-btn" onClick={onDone}>← Back to Login</button>
        </div>
      </div>
    </div>
  );
}
