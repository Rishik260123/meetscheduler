import axios from 'axios';

const API = axios.create({ baseURL: '/api' });

API.interceptors.request.use((config) => {
  const stored = localStorage.getItem('ms_user');
  if (stored) {
    try { const { token } = JSON.parse(stored); if (token) config.headers['Authorization'] = `Bearer ${token}`; } catch {}
  }
  return config;
});

export const authAPI = {
  register: (d) => API.post('/auth/register', d),
  forgotPasswordOtp: (email, role) =>
    API.post('/auth/forgot-password', {
        email,
        role
    }),
  resetPasswordOtp: (
    email,
    otp,
    newPassword,
    role
) =>
    API.post('/auth/reset-password-otp', {
        email,
        otp,
        newPassword,
        role
    }),
  sendOtp: () => API.post('/auth/send-otp'),
  verifyOtpChange: (otp, newPassword) => API.post('/auth/verify-otp-change', { otp, newPassword }),
  login: (d) => API.post('/auth/login', d),
  forgotPassword: (email, role) =>
    API.post('/auth/forgot-password', {
        email,
        role
    }),
  resetPassword: (token, password) => API.post(`/auth/reset-password/${token}`, { password }),
  me: () => API.get('/auth/me'),
  updateProfile: (d) => API.put('/auth/profile', d),
  updateSmtp: (d) => API.put('/auth/smtp', d),
  verifySmtp: (d) => API.post('/auth/verify-smtp', d),
  updateTimezones: (tzList) => API.put('/auth/profile', { activeTimezones: tzList }),
};

export const groupsAPI = {
  getAll: () => API.get('/groups'),
  create: (d) => API.post('/groups', d),
  getById: (id) => API.get(`/groups/${id}`),
  update: (id, d) => API.put(`/groups/${id}`, d),
  getJoinInfo: (code) => API.get(`/groups/join/${code}`),
  join: (code) => API.post(`/groups/join/${code}`),
  approve: (groupId, userId, action) => API.put(`/groups/${groupId}/approve/${userId}`, { action }),
  changeRole: (groupId, userId, role) => API.put(`/groups/${groupId}/role/${userId}`, { role }),
  removeMember: (groupId, userId) => API.delete(`/groups/${groupId}/member/${userId}`),
  bulkAction: (groupId, action) => API.put(`/groups/${groupId}/bulk-action`, { action }),
  delete: (groupId) => API.delete(`/groups/${groupId}`),
};

export const meetingsAPI = {
  getAll: () => API.get('/meetings'),
  create: (d) => API.post('/meetings', d),
  update: (id, d) => API.put(`/meetings/${id}`, d),
  delete: (id) => API.delete(`/meetings/${id}`),
  rsvp: (id, participantId, status) => API.put(`/meetings/${id}/rsvp`, { participantId, status }),
  checkClash: (d) => API.post('/meetings/check-clash', d),
  resend: (id) => API.post(`/meetings/${id}/resend`),
  reschedule: (id, newDate, newTime, reason) => API.put(`/meetings/${id}/reschedule`, { newDate, newTime, reason }),
  // ── Poll methods ──────────────────────────────────────────────────────────
  submitPollVote: (meetingId, votes) => API.put(`/meetings/${meetingId}/poll-vote`, { votes }),
  getPollResults: (meetingId) => API.get(`/meetings/${meetingId}/poll-results`),
  finalizePoll: (meetingId, slotId) => API.post(`/meetings/${meetingId}/finalize-poll`, { slotId }),
};

export const agendaAPI = {
  getByMeeting: (id) => API.get(`/agenda/${id}`),
  create: (d) => API.post('/agenda', d),
  delete: (id) => API.delete(`/agenda/${id}`),
};

export const notificationsAPI = {
  getAll: () => API.get('/notifications'),
  getUnseenCount: () => API.get('/notifications/unseen-count'),
  markSeen: (id) => API.put(`/notifications/${id}/seen`),
  markAllSeen: () => API.put('/notifications/mark-all-seen'),
};

export default API;

// Additional meeting participant management
export const meetingParticipantsAPI = {
  addManual: (meetingId, data) => API.post(`/meetings/${meetingId}/add-participant`, data),
  remove: (meetingId, participantId) => API.delete(`/meetings/${meetingId}/participant/${participantId}`),
  notify: (meetingId, data) => API.post(`/meetings/${meetingId}/notify`, data),
};

export const bulkAPI = {
  previewExcel: (fileData) => API.post('/bulk/preview', { fileData }),
  importParticipants: (rows, groupId, meetingId) =>
    API.post('/bulk/import', { rows, groupId, meetingId }),
  uploadAttendance: (meetingId, fileData) =>
    API.post(`/bulk/attendance/${meetingId}`, { fileData }),
  getAttendance: (meetingId) => API.get(`/bulk/attendance/${meetingId}`),
  // Convert lat/lon to timezone (backend uses tz-lookup offline)
  timezoneFromCoords: (lat, lon) =>
    API.get(`/bulk/timezone-from-coords?lat=${lat}&lon=${lon}`),
};

export const credentialsAPI = {
  send: (data) => API.post('/credentials/send', data),
};

export const remindersAPI = {
  get: (meetingId) => API.get(`/reminders/${meetingId}`),
  set: (meetingId, reminders) => API.post(`/reminders/${meetingId}`, { reminders }),
  setPersonal: (meetingId, minutesBefore) => API.post(`/reminders/personal/${meetingId}`, { minutesBefore }),
  cancelPersonal: (meetingId) => API.delete(`/reminders/personal/${meetingId}`),
  delete: (meetingId, reminderId) => API.delete(`/reminders/${meetingId}/${reminderId}`),
};
