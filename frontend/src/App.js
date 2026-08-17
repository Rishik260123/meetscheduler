import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './context/AuthContext';
import { useNotify } from './hooks/useNotify';
import { authAPI } from './utils/api';
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage } from './pages/AuthPages';
import AdminDashboard from './components/AdminDashboard';
import ParticipantDashboard from './components/ParticipantDashboard';
import ChangePasswordModal from './components/ChangePasswordModal';
import JoinGroupPage from './pages/JoinGroupPage';
import './index.css';

const SOCKET_URL = window.location.origin;
const DEFAULT_TZS = ['America/New_York', 'Europe/London', 'Asia/Tokyo', 'Asia/Kolkata'];

export default function App() {
  const { user, login, logout, updateUser, loading } = useAuth();
  const [authView, setAuthView] = useState('login'); // login | register | forgot | reset
  const [resetToken, setResetToken] = useState('');
  const [activeTimezones, setActiveTimezones] = useState(DEFAULT_TZS);
  const socketRef = useRef(null);
  const { notify, NotifComponent } = useNotify();

  // Handle /join/:code and /reset-password/:token URLs
  useEffect(() => {
    const path = window.location.pathname;
    const joinMatch = path.match(/^\/join\/([a-f0-9]+)$/i);
    const resetMatch = path.match(/^\/reset-password\/([a-zA-Z0-9]+)$/);
    if (joinMatch) { setAuthView('join'); }
    if (resetMatch) { setResetToken(resetMatch[1]); setAuthView('reset'); }
  }, []);

  // Setup socket
  useEffect(() => {
    if (!user) { socketRef.current?.disconnect(); return; }
    if (user.activeTimezones?.length) setActiveTimezones(user.activeTimezones);

    const socket = io(SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;
    socket.on('force_logout', (data) => {
  alert(data?.reason || 'Your admin access has been revoked. You have been logged out.');
  socketRef.current?.disconnect();
  logout();
  setAuthView('login');
  window.history.pushState({}, '', '/');
});
    return () => socket.disconnect();
  }, [user]);

  const handleTzUpdate = async (tzs) => {
    setActiveTimezones(tzs);
    try {
      const { data } = await authAPI.updateProfile({ activeTimezones: tzs });
      updateUser(data);
    } catch {}
  };

  const handleLogout = () => {
    socketRef.current?.disconnect();
    logout();
    setAuthView('login');
    window.history.pushState({}, '', '/');
  };

  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--gray5)', fontSize: 16 }}>Loading…</div>;

  // Handle /join URL before login
  const path = window.location.pathname;
  const joinMatch = path.match(/^\/join\/([a-f0-9]+)$/i);
  if (joinMatch && !user) {
    return (
      <>
        <JoinGroupPage code={joinMatch[1]} onDone={() => { window.history.pushState({}, '', '/'); setAuthView('login'); }} />
        {NotifComponent}
      </>
    );
  }

  // If logged in and on join URL, show join page
  if (joinMatch && user) {
    return (
      <>
        <JoinGroupPage code={joinMatch[1]} onDone={() => { window.history.pushState({}, '', '/'); }} />
        {NotifComponent}
      </>
    );
  }

  if (!user) {
    if (authView === 'reset') return (
      <>
        <ResetPasswordPage token={resetToken} onDone={() => { setAuthView('login'); window.history.pushState({}, '', '/'); }} />
        {NotifComponent}
      </>
    );
    if (authView === 'forgot') return (
      <>
        <ForgotPasswordPage onBack={() => setAuthView('login')} />
        {NotifComponent}
      </>
    );
    if (authView === 'register') return (
      <>
        <RegisterPage onLogin={() => setAuthView('login')} />
        {NotifComponent}
      </>
    );
    return (
      <>
        <LoginPage onRegister={() => setAuthView('register')} onForgot={() => setAuthView('forgot')} />
        {NotifComponent}
      </>
    );
  }

  return (
    <>
      {user.role === 'admin'
        ? <AdminDashboard user={user} onLogout={handleLogout} activeTimezones={activeTimezones} onTzUpdate={handleTzUpdate} notify={notify} socket={socketRef.current} onProfileUpdate={updateUser} />
        : <ParticipantDashboard user={user} onLogout={handleLogout} notify={notify} socket={socketRef.current} onProfileUpdate={updateUser} />
      }

      {/* Force password change for first-login participants */}
      {user.mustChangePassword && (
        <ChangePasswordModal
          forced={true}
          notify={notify}
          onClose={() => {
            // Update local user state to remove mustChangePassword flag
            const updated = { ...user, mustChangePassword: false };
            login(updated);
          }}
        />
      )}

      {NotifComponent}
    </>
  );
}
