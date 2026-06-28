import { useState } from 'react';
import { authAPI } from '../utils/api';

/**
 * ChangePasswordModal
 * Used for:
 *  1. First-login participants (mustChangePassword = true) — forced change
 *  2. Any user who wants to change password voluntarily via Settings
 * 
 * Flow: Request OTP → Enter OTP + new password → Done
 */
export default function ChangePasswordModal({ onClose, forced = false, notify }) {
  const [step, setStep] = useState(1); // 1=request OTP, 2=enter OTP+password, 3=done
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const requestOtp = async () => {
    setLoading(true); setError('');
    try {
      await authAPI.sendOtp();
      setStep(2);
      notify('OTP sent to your email ✅', 'ok');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send OTP. Check SMTP config.');
    } finally { setLoading(false); }
  };

  const verifyAndChange = async () => {
    if (!otp || otp.length !== 6) { setError('Enter the 6-digit OTP from your email'); return; }
    if (newPassword.length < 6) { setError('Password must be at least 6 characters'); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match'); return; }
    setLoading(true); setError('');
    try {
      await authAPI.verifyOtpChange(otp, newPassword);
      setStep(3);
      notify('Password changed successfully ✅', 'ok');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid OTP or error occurred');
    } finally { setLoading(false); }
  };

  return (
    <div className="modal-overlay" onClick={e => !forced && e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 420 }}>
        <div className="modal-head">
          <div className="modal-title">
            {forced ? '⚠️ Change Your Temporary Password' : '🔐 Change Password'}
          </div>
          {!forced && <button className="modal-close" onClick={onClose}>✕</button>}
        </div>
        <div className="modal-body">

          {/* Forced warning */}
          {forced && step < 3 && (
            <div style={{ background: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: 8, padding: '12px 14px', marginBottom: 18, fontSize: 13, color: '#92400e' }}>
              <strong>⚠️ Your account was created by an admin with a temporary password.</strong>
              <br/>You must change your password before continuing. Please check your email for the OTP.
            </div>
          )}

          {/* STEP 1 — Request OTP */}
          {step === 1 && (
            <div>
              <p style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 20, lineHeight: 1.6 }}>
                We'll send a <strong>6-digit OTP</strong> to your registered email address to verify your identity before changing your password.
              </p>
              {error && <div className="auth-error">{error}</div>}
              <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}
                onClick={requestOtp} disabled={loading}>
                {loading ? '⏳ Sending...' : '📧 Send OTP to My Email'}
              </button>
              {!forced && <div style={{ textAlign: 'center', marginTop: 12 }}>
                <button className="link-btn" onClick={onClose}>Cancel</button>
              </div>}
            </div>
          )}

          {/* STEP 2 — Enter OTP + New Password */}
          {step === 2 && (
            <div>
              <div style={{ background: 'var(--blue-light)', border: '1px solid var(--blue-mid)', borderRadius: 8, padding: '10px 14px', marginBottom: 18, fontSize: 12, color: 'var(--blue2)' }}>
                📧 OTP sent! Check your email inbox. It expires in <strong>10 minutes</strong>.
              </div>
              {error && <div className="auth-error">{error}</div>}

              <div className="fg" style={{ marginBottom: 14 }}>
                <label>6-Digit OTP *</label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Enter the 6-digit code from your email"
                  value={otp}
                  onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
                  style={{ fontSize: 20, fontFamily: 'monospace', letterSpacing: 8, textAlign: 'center' }}
                />
              </div>
              <div className="fg" style={{ marginBottom: 14 }}>
                <label>New Password *</label>
                <input type="password" placeholder="Min 6 characters"
                  value={newPassword} onChange={e => setNewPassword(e.target.value)} />
              </div>
              <div className="fg" style={{ marginBottom: 20 }}>
                <label>Confirm New Password *</label>
                <input type="password" placeholder="Repeat new password"
                  value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
              </div>

              <div className="flex gap8">
                <button className="btn btn-primary" onClick={verifyAndChange} disabled={loading}
                  style={{ flex: 1, justifyContent: 'center' }}>
                  {loading ? '⏳ Verifying...' : '✅ Change Password'}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => { setStep(1); setOtp(''); setError(''); }}>
                  Resend OTP
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 — Success */}
          {step === 3 && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ fontSize: 56, marginBottom: 14 }}>✅</div>
              <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 8, color: 'var(--green)' }}>
                Password Changed!
              </div>
              <div style={{ fontSize: 13, color: 'var(--gray5)', marginBottom: 24 }}>
                Your password has been updated successfully. Keep it safe!
              </div>
              <button className="btn btn-primary" onClick={onClose}
                style={{ paddingLeft: 32, paddingRight: 32 }}>
                Continue →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
