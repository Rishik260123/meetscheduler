import { useState } from 'react';
import { authAPI } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ALL_TIMEZONES, TZ_NAMES, TZ_GROUPS } from '../utils/timezones';
import CityTimezoneSearch from '../components/CityTimezoneSearch';

// ─── LOGIN ─────────────────────────────────────────────────────────────────────
export function LoginPage({ onRegister, onForgot }) {
  const { login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [role, setRole] = useState('participant');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // const [checkingWhitelist, setCheckingWhitelist] = useState(false);
  // const [preCheckedEmail, setPreCheckedEmail] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    try {
      // Send role so backend finds the correct account (same email can be both admin and participant)
      const { data } = await authAPI.login({ ...form, role });
      login(data);
    } catch (err) { setError(err.response?.data?.message || 'Login failed. Check your email, password and selected role.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-logo">Meeting<em> Scheduler</em></div>
        <div className="auth-sub">Smart Meeting Planner</div>

        {/* Role Toggle */}
        <div className="role-toggle">
          <button className={`role-btn ${role === 'admin' ? 'active' : ''}`} onClick={() => setRole('admin')}>
            👑 Admin Login
          </button>
          <button className={`role-btn ${role === 'participant' ? 'active' : ''}`} onClick={() => setRole('participant')}>
            👤 Participant Login
          </button>
        </div>

        {error && <div className="auth-error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="fg" style={{ marginBottom: 14 }}>
            <label>Email</label>
            <input type="email" placeholder="you@example.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="fg" style={{ marginBottom: 8 }}>
            <label>Password</label>
            <input type="password" placeholder="••••••••" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required />
          </div>
          <div style={{ textAlign: 'right', marginBottom: 20 }}>
            <button type="button" className="link-btn" onClick={onForgot}>Forgot password?</button>
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
            {loading ? 'Signing in...' : `🔐 Sign In as ${role === 'admin' ? 'Admin' : 'Participant'}`}
          </button>
        </form>
        <div className="auth-footer">Don't have an account? <span className="link-btn" onClick={onRegister}>Sign up free</span></div>
      </div>
    </div>
  );
}

// ─── REGISTER ─────────────────────────────────────────────────────────────────
export function RegisterPage({ onLogin }) {
  const { login } = useAuth();
  const [step, setStep] = useState(1);
  const [role, setRole] = useState('');
  // Auto-detect user's browser timezone as default
  const detectedTz = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'; }
    catch { return 'Asia/Kolkata'; }
  })();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', timezone: detectedTz, smtpUser: '', smtpPass: '' });
  const [smtpVerified, setSmtpVerified] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingWhitelist, setCheckingWhitelist] = useState(false);
  const [preCheckedEmail, setPreCheckedEmail] = useState('');

  const verifySmtp = async () => {
    if (!form.smtpUser || !form.smtpPass) { setError('Enter Gmail and App Password first'); return; }
    setVerifying(true); setError('');
    try {
      await authAPI.verifySmtp({ smtpUser: form.smtpUser, smtpPass: form.smtpPass });
      setSmtpVerified(true);
    } catch (err) { setError(err.response?.data?.message || 'Invalid credentials'); }
    finally { setVerifying(false); }
  };

  const handleSubmit = async () => {
    if (form.password !== form.confirmPassword) { setError('Passwords do not match'); return; }
    setError(''); setLoading(true);
    try {
      const payload = { ...form, role };
      if (role !== 'admin') { delete payload.smtpUser; delete payload.smtpPass; }
      const { data } = await authAPI.register(payload);
      login(data);
    } catch (err) { setError(err.response?.data?.message || 'Registration failed'); }
    finally { setLoading(false); }
  };

  if (step === 1) return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-logo">Meeting<em> Scheduler</em></div>
        <div className="auth-sub">Choose your account type</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: '24px 0' }}>
          <div className={`role-card ${role === 'admin' ? 'active' : ''}`} onClick={() => setRole('admin')}>
            <div style={{ fontSize: 36, marginBottom: 10 }}>👑</div>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>Admin</div>
            <div style={{ fontSize: 12, color: 'var(--gray5)', lineHeight: 1.5 }}>Schedule meetings, manage groups, send invites, view analytics</div>
          </div>
          <div className={`role-card ${role === 'participant' ? 'active' : ''}`} onClick={() => setRole('participant')}>
            <div style={{ fontSize: 36, marginBottom: 10 }}>👤</div>
            <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>Participant</div>
            <div style={{ fontSize: 12, color: 'var(--gray5)', lineHeight: 1.5 }}>View your scheduled meetings, RSVP, join groups via link</div>
          </div>
        </div>
        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={!role}
          onClick={() => setStep(2)}>
          Continue as {role || '...'} →
        </button>
        <div className="auth-footer">Already have an account? <span className="link-btn" onClick={onLogin}>Sign in</span></div>
      </div>
    </div>
  );

  return (
    <div className="auth-page">
      <div className="auth-box" style={{ maxWidth: 480 }}>
        <div className="auth-logo">Meeting<em> Scheduler</em></div>
        <div className="auth-sub">Create {role === 'admin' ? 'Admin' : 'Participant'} Account</div>

        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 22 }}>
          {['Basic Info', role === 'admin' ? 'Email Setup' : null, 'Timezone'].filter(Boolean).map((s, i, arr) => (
            <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: 600, color: 'var(--blue)', borderBottom: `2px solid var(--blue)`, paddingBottom: 4 }}>{i + 1}. {s}</div>
          ))}
        </div>

        {error && <div className="auth-error">{error}</div>}

        {/* Basic Info */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 10 }}>1. Basic Information</div>
          <div className="form-grid">
            <div className="fg full"><label>Full Name *</label><input placeholder="Your Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="fg full"><label>Email *</label><input type="email" placeholder="you@example.com" value={form.email || preCheckedEmail} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
            <div className="fg"><label>Password *</label><input type="password" placeholder="Min 6 chars" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></div>
            <div className="fg"><label>Confirm Password *</label><input type="password" placeholder="Repeat password" value={form.confirmPassword} onChange={e => setForm({ ...form, confirmPassword: e.target.value })} /></div>
          </div>
        </div>

        {/* Admin SMTP */}
        {role === 'admin' && (
          <>
          <div style={{ marginBottom: 12, background: '#f5f3ff', border: '1px solid #a78bfa', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: '#7c3aed' }}>
            🔑 Admin accounts are restricted. Only pre-approved email addresses can register as Admin. If your email was not approved, registration will fail.
          </div>
          <div style={{ marginBottom: 14, background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 10, padding: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--blue2)', marginBottom: 4 }}>2. Your Gmail for Sending Invites</div>
            <div style={{ fontSize: 11, color: 'var(--gray5)', marginBottom: 12 }}>Meeting invites will be sent from your own Gmail. Credentials are encrypted and never exposed.</div>
            <div className="fg" style={{ marginBottom: 10 }}>
              <label>Gmail Address</label>
              <input type="email" placeholder="yourname@gmail.com" value={form.smtpUser} onChange={e => { setForm({ ...form, smtpUser: e.target.value }); setSmtpVerified(false); }} />
            </div>
            <div className="fg" style={{ marginBottom: 10 }}>
              <label>Gmail App Password</label>
              <input type="password" placeholder="16-char App Password" value={form.smtpPass} onChange={e => { setForm({ ...form, smtpPass: e.target.value }); setSmtpVerified(false); }} />
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={verifySmtp} disabled={verifying}>
                {verifying ? 'Verifying...' : '🔍 Verify Credentials'}
              </button>
              {smtpVerified && <span style={{ color: 'var(--green)', fontSize: 12, fontWeight: 700 }}>✅ Verified!</span>}
            </div>
            <div style={{ fontSize: 10, color: 'var(--gray4)', marginTop: 8 }}>
              How to get App Password: Google Account → Security → 2-Step Verification → App Passwords → Mail → Generate
            </div>
          </div>
          </>
        )}

        {/* Timezone — city search */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray5)', marginBottom: 10 }}>{role === 'admin' ? '3' : '2'}. Your Timezone</div>
          <CityTimezoneSearch
            value={form.timezone}
            onChange={tz => setForm({ ...form, timezone: tz })}
            label="Home Timezone"
          />
        </div>

        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={handleSubmit} disabled={loading}>
          {loading ? 'Creating account...' : '🚀 Create Account'}
        </button>
        <div style={{ marginTop: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setStep(1)}>← Back</button>
        </div>
        <div className="auth-footer">Already have an account? <span className="link-btn" onClick={onLogin}>Sign in</span></div>
      </div>
    </div>
  );
}

// ─── FORGOT PASSWORD — OTP based ─────────────────────────────────────────────
export function ForgotPasswordPage({ onBack }) {
  const [step, setStep] = useState(1); // 1=enter email, 2=enter OTP+new password, 3=done
  const [role, setRole] = useState('participant');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const sendOtp = async (e) => {
    e.preventDefault();
    if (!email) { setError('Enter your email address'); return; }
    setError(''); setLoading(true);
    try {
      await authAPI.forgotPasswordOtp(email,role);
      setStep(2);
    } catch (err) { setError(err.response?.data?.message || 'Failed to send OTP'); }
    finally { setLoading(false); }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (otp.length !== 6) { setError('Enter the 6-digit OTP'); return; }
    if (newPassword.length < 6) { setError('Password must be at least 6 characters'); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); return; }
    setError(''); setLoading(true);
    try {
      await authAPI.resetPasswordOtp(email, otp,newPassword,role);
      setStep(3);
    } catch (err) { setError(err.response?.data?.message || 'Reset failed. Check your OTP and try again.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-logo">Meeting<em> Scheduler</em></div>
        <div className="auth-sub">Reset your password</div>

        {step === 1 && (
          <form onSubmit={sendOtp}>
            <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 20, lineHeight: 1.6 }}>
              Enter your registered email. We'll send a <strong>6-digit OTP</strong> to reset your password.
            </p>
            {error && <div className="auth-error">{error}</div>}
            <div style={{ display: 'flex', gap: 10, marginBottom: 15 }}>

    <button
        type="button"
        onClick={() => setRole('admin')}
        style={{
            background: role === 'admin' ? '#2563eb' : '#eee',
            color: role === 'admin' ? '#fff' : '#000',
            padding: '8px 16px',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer'
        }}
    >
        👑 Admin
    </button>

    <button
        type="button"
        onClick={() => setRole('participant')}
        style={{
            background: role === 'participant' ? '#2563eb' : '#eee',
            color: role === 'participant' ? '#fff' : '#000',
            padding: '8px 16px',
            border: 'none',
            borderRadius: 6,
            cursor: 'pointer'
        }}
    >
        👤 Participant
    </button>

</div>

<div className="fg" style={{ marginBottom: 20 }}>

    <label>Email Address</label>

    <input
        type="email"
        placeholder="you@example.com"
        value={email}
        onChange={e => setEmail(e.target.value)}
        required
    />

</div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
              {loading ? 'Sending OTP...' : '📧 Send OTP to My Email'}
            </button>
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button type="button" className="link-btn" onClick={onBack}>← Back to Login</button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={resetPassword}>
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '10px 14px', marginBottom: 18, fontSize: 13, color: '#2563eb' }}>
              ✅ OTP sent to <strong>{email}</strong>. Check your inbox — expires in 10 minutes.
            </div>
            {error && <div className="auth-error">{error}</div>}
            <div className="fg" style={{ marginBottom: 14 }}>
              <label>6-Digit OTP</label>
              <input
                type="text" maxLength={6} placeholder="Enter 6-digit code"
                value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
                style={{ fontSize: 22, fontFamily: 'monospace', letterSpacing: 10, textAlign: 'center' }}
                required
              />
            </div>
            <div className="fg" style={{ marginBottom: 14 }}>
              <label>New Password</label>
              <input type="password" placeholder="Min 6 characters" value={newPassword}
                onChange={e => setNewPassword(e.target.value)} required />
            </div>
            <div className="fg" style={{ marginBottom: 20 }}>
              <label>Confirm New Password</label>
              <input type="password" placeholder="Repeat new password" value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)} required />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
              {loading ? 'Resetting...' : '🔐 Reset Password'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 14 }}>
              <button type="button" className="link-btn" onClick={() => { setStep(1); setOtp(''); setError(''); }}>
                Resend OTP
              </button>
              <button type="button" className="link-btn" onClick={onBack}>Back to Login</button>
            </div>
          </form>
        )}

        {step === 3 && (
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            <div style={{ fontSize: 54, marginBottom: 14 }}>✅</div>
            <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8, color: '#16a34a' }}>Password Reset!</div>
            <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 24 }}>
              Your password has been updated. You can now log in with your new password.
            </div>
            <button className="btn btn-primary" onClick={onBack} style={{ paddingLeft: 32, paddingRight: 32 }}>
              Go to Login
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── RESET PASSWORD (legacy link-based — kept for backward compat) ────────────
export function ResetPasswordPage({ token, onDone }) {
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) { setError('Passwords do not match'); return; }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return; }
    setError(''); setLoading(true);
    try { await authAPI.resetPassword(token, form.password); setDone(true); }
    catch (err) { setError(err.response?.data?.message || 'Reset failed.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-box">
        <div className="auth-logo">Meeting<em> Scheduler</em></div>
        <div className="auth-sub">Set a new password</div>
        {done ? (
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Password reset successfully!</div>
            <button className="btn btn-primary" onClick={onDone} style={{ marginTop: 16 }}>Go to Login</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {error && <div className="auth-error">{error}</div>}
            <div className="fg" style={{ marginBottom: 14 }}>
              <label>New Password</label>
              <input type="password" placeholder="Min 6 characters" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} required />
            </div>
            <div className="fg" style={{ marginBottom: 20 }}>
              <label>Confirm Password</label>
              <input type="password" placeholder="Repeat new password" value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} required />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={loading}>
              {loading ? 'Resetting...' : '🔐 Reset Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
