const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const dotenv = require('dotenv');
const connectDB = require('./config/db');

// const dns = require('dns');// temp add

dotenv.config();
// //abhi temp add on const dns = require('dns');

// dns.setServers([
//   '8.8.8.8',
//   '8.8.4.4'
// ]);/////over


connectDB();

const app = express();
app.set('trust proxy', 1);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://13.205.195.141",
    methods: ["GET", "POST"],
    credentials: true
  }
});

global._io = io;
io.on('connection', (socket) => {
  socket.on('join_user_room', (userId) => { if (userId) socket.join(String(userId)); });
});

app.use(cors({
 origin: process.env.FRONTEND_URL || 'http://13.205.195.141', credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express.json({ limit: '10mb' })); // larger limit for Excel file uploads
app.use((req, res, next) => { req.io = io; next(); });

app.use('/api/auth', require('./routes/auth'));
app.use('/api/groups', require('./routes/groups'));
app.use('/api/meetings', require('./routes/meetings'));
app.use('/api/agenda', require('./routes/agenda'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/bulk', require('./routes/bulk'));
app.use('/api/reminders', require('./routes/reminders'));
app.use('/api/credentials', require('./routes/credentials'));
app.use('/api/rsvp', require('./routes/rsvp'));
app.use('/api/poll-vote', require('./routes/poll_vote'));

app.get('/', (req, res) => res.json({ message: 'MeetSync v2 API 🚀' }));
app.use((err, req, res, next) => { console.error(err.stack); res.status(500).json({ message: 'Server Error' }); });

const PORT = process.env.PORT || 5000;
server.listen(PORT, async () => {
  console.log(`\n🚀 MeetSync v2 Backend running on http://localhost:${PORT}\n`);
  // Load all pending reminders from DB on startup
  const { loadPendingReminders } = require('./services/reminderScheduler');
  await loadPendingReminders();

  // Drop old email-only unique index and create compound email+role index
  try {
    const User = require('./models/User');
    const col = User.collection;
    // Drop old single-field email unique index if it exists
    try { await col.dropIndex('email_1'); console.log('✅ Dropped old email unique index'); } catch {}
    // Create compound index: email + role (same email can be both admin and participant)
    await col.createIndex({ email: 1, role: 1 }, { unique: true, background: true });
    console.log('✅ Compound email+role index ready');
  } catch (e) { console.log('Index setup note:', e.message); }
});
