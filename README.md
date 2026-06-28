# 📅 MeetSync v2 — Complete Setup Guide

## 🗂 Project Structure

```
meetsync-v2/
├── backend/
│   ├── config/db.js
│   ├── middleware/auth.js
│   ├── models/          User, Group, Meeting, AgendaItem, Notification
│   ├── routes/          auth, groups, meetings, agenda, notifications
│   ├── services/        (add gmailPoller.js if needed)
│   ├── utils/           encryption.js, email.js, timezones.js
│   ├── .env             ← EDIT THIS
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── public/index.html
│   ├── src/
│   │   ├── components/  AdminDashboard, ParticipantDashboard, Analytics, etc.
│   │   ├── context/     AuthContext
│   │   ├── hooks/       useNotify
│   │   ├── pages/       AuthPages (Login/Register/Forgot/Reset), JoinGroupPage
│   │   └── utils/       api.js, timezones.js
│   └── package.json
└── package.json
```

---

## ✅ Prerequisites — Install These First

### 1. Node.js v18+
Download from https://nodejs.org (choose LTS version)
```bash
node --version   # should show v18.x.x or higher
npm --version    # should show 9.x.x or higher
```

### 2. MongoDB Community Server
Download from https://www.mongodb.com/try/download/community
- Windows: Run the installer, choose "Complete"
- Start MongoDB service (it starts automatically after install)
- OR use MongoDB Atlas (free cloud) at https://cloud.mongodb.com

---

## ⚙️ Configuration — Edit backend/.env

Open `backend/.env` and fill these values:

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/meetsync_v2

# Generate a random 32+ char string for these:
JWT_SECRET=your_super_secret_jwt_key_minimum_32_characters_long
ENCRYPTION_KEY=exactly_32_characters_here!!!!!

# Your backend URL (change after deployment)
BASE_URL=http://localhost:5000

# Fallback SMTP (used if admin has no email configured)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_gmail@gmail.com
SMTP_PASS=your_gmail_app_password
EMAIL_FROM=MeetSync <your_gmail@gmail.com>
```

### How to generate JWT_SECRET:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### How to get Gmail App Password:
1. Go to https://myaccount.google.com
2. Security → 2-Step Verification → Enable it
3. Search "App Passwords" → Select app: Mail → Generate
4. Copy the 16-character password → paste as SMTP_PASS

---

## 🚀 Installation & Run Commands

### Step 1 — Install root dependencies
```bash
cd meetsync-v2
npm install
```

### Step 2 — Install backend dependencies
```bash
npm install --prefix backend
```

**What gets installed in backend:**
| Package | Purpose |
|---|---|
| express | Web framework |
| mongoose | MongoDB ORM |
| bcryptjs | Password hashing |
| jsonwebtoken | JWT auth tokens |
| nodemailer | Sending emails |
| crypto-js | Encrypting SMTP passwords |
| express-rate-limit | Brute-force protection |
| socket.io | Real-time notifications |
| imap | Reading Gmail replies |
| mailparser | Parsing email content |
| dotenv | Environment variables |
| cors | Cross-origin requests |
| nodemon | Auto-restart in development |

### Step 3 — Install frontend dependencies
```bash
npm install --prefix frontend
```

**What gets installed in frontend:**
| Package | Purpose |
|---|---|
| react, react-dom | React framework |
| react-router-dom | Page routing |
| axios | HTTP requests |
| socket.io-client | Real-time updates |
| chart.js + react-chartjs-2 | Analytics charts |
| react-scripts | Build tooling |

### Step 4 — Start both servers together
```bash
npm run dev
```

Or in separate terminals:
```bash
# Terminal 1 — Backend (port 5000)
cd backend && npm run dev

# Terminal 2 — Frontend (port 3000)
cd frontend && npm start
```

### Step 5 — Open the app
- Frontend: http://localhost:3000
- Backend API: http://localhost:5000

---

## 👤 How to Use

### Admin Flow:
1. Go to http://localhost:3000
2. Click "Sign up free" → Select "Admin" role
3. Fill name, email, password
4. Enter Gmail + App Password (for sending invites)
5. Select your timezone
6. After login → Create a Group
7. Share the group join link with participants
8. Schedule meetings — invites sent automatically!

### Participant Flow:
1. Go to http://localhost:3000
2. Click "Sign up free" → Select "Participant" role
3. Fill name, email, password, timezone
4. After login → Click "Join a Group" → Paste the join URL from admin
5. Wait for approval (or join instantly if auto-accept)
6. View your meetings with time in YOUR timezone
7. Click RSVP buttons to respond

### Forgot Password:
1. Click "Forgot password?" on login page
2. Enter your email
3. Check email for reset link
4. Click link → Set new password

---

## 📡 API Endpoints Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | /api/auth/register | ❌ | Register admin or participant |
| POST | /api/auth/login | ❌ | Login |
| POST | /api/auth/forgot-password | ❌ | Send reset email |
| POST | /api/auth/reset-password/:token | ❌ | Reset password |
| GET | /api/auth/me | ✅ | Get current user |
| PUT | /api/auth/profile | ✅ | Update profile/timezones |
| PUT | /api/auth/smtp | ✅ Admin | Update SMTP credentials |
| POST | /api/auth/verify-smtp | ✅ Admin | Test SMTP credentials |
| GET | /api/groups | ✅ | Get my groups |
| POST | /api/groups | ✅ Admin | Create group |
| GET | /api/groups/join/:code | ❌ | Get group info by join code |
| POST | /api/groups/join/:code | ✅ | Request to join group |
| PUT | /api/groups/:id/approve/:userId | ✅ Admin/Co-Admin | Approve/reject join request |
| PUT | /api/groups/:id/role/:userId | ✅ Admin | Change member role |
| DELETE | /api/groups/:id/member/:userId | ✅ Admin/Co-Admin | Remove member |
| GET | /api/meetings | ✅ | Get meetings (role-based) |
| POST | /api/meetings | ✅ Admin | Create meeting + auto-send emails |
| POST | /api/meetings/check-clash | ✅ Admin | Check scheduling conflicts |
| PUT | /api/meetings/:id/rsvp | ✅ | Update RSVP |
| POST | /api/meetings/:id/resend | ✅ Admin | Resend invites |
| DELETE | /api/meetings/:id | ✅ Admin | Delete meeting |
| GET | /api/notifications | ✅ | Get notifications |
| GET | /api/notifications/unseen-count | ✅ | Get unseen count |
| PUT | /api/notifications/mark-all-seen | ✅ | Mark all read |

---

## 🌐 Deployment (When Ready)

### Railway (Recommended — Free)
1. Push to GitHub
2. Go to https://railway.app → New Project → Deploy from GitHub
3. Set root directory: `backend`
4. Add all .env variables in Railway dashboard
5. Railway gives URL like: `https://meetsync.up.railway.app`
6. Update BASE_URL in Railway env vars
7. Deploy frontend on Vercel: https://vercel.com → import frontend folder

### After Deployment
- RSVP links in emails work from any device worldwide
- No localhost issues
- Participants on mobile, different cities — all works

---

## 🔧 Troubleshooting

**"Not authorized, no token"** → Clear browser localStorage and log in again

**"MongoDB connection failed"** → Make sure MongoDB is running: `net start MongoDB` (Windows) or `brew services start mongodb-community` (Mac)

**"Gmail credentials invalid"** → Make sure 2FA is on, use App Password (not your Gmail password)

**Frontend blank page** → Check browser console, make sure backend is running on port 5000

**Emails not sending** → Check SMTP_USER and SMTP_PASS in .env, verify with Settings page in app
