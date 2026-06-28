import { createContext, useContext, useState, useEffect } from 'react';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('ms_user');
    if (stored) { try { setUser(JSON.parse(stored)); } catch { localStorage.removeItem('ms_user'); } }
    setLoading(false);
  }, []);

  const login = (userData) => { setUser(userData); localStorage.setItem('ms_user', JSON.stringify(userData)); };
  const logout = () => { setUser(null); localStorage.removeItem('ms_user'); };
  const updateUser = (data) => { const u = { ...user, ...data }; setUser(u); localStorage.setItem('ms_user', JSON.stringify(u)); };

  return <AuthContext.Provider value={{ user, login, logout, updateUser, loading }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
