# 💰 ExpenseShare v3

Personal + group expense tracker with email verification, invite links, dark mode, and live insights.

## Features
- ✅ Sign up / Login with **email OTP verification**
- ✅ **Personal ledger** — add your own entries without any group
- ✅ **Groups** — create groups, share invite code or link, members join and track together
- ✅ **Invite via email** — sends a branded email with a one-click join link
- ✅ **Dark mode** (default) — rich glassmorphism design, proper contrast
- ✅ **Live insights** — who spends more, impulsive vs necessary, behavioral verdicts

---

## Local Setup

```bash
git clone https://github.com/YOUR_USERNAME/expenseshare.git
cd expenseshare
npm install
npm run dev       # uses nodemon for auto-reload

# Open http://localhost:3000
# Set SKIP_EMAIL=true to see OTP codes in terminal (no SMTP needed for dev)
```

### Local `.env` file (create this yourself, don't commit it)
```
SKIP_EMAIL=true          # OTP and invite codes print to console — no email needed
JWT_SECRET=any-long-random-string
PORT=3000
```

---

## Deploy to Railway (free)

### 1. Push to GitHub
```bash
git init
git add .
git commit -m "initial commit"
git remote add origin https://github.com/YOUR_USERNAME/expenseshare.git
git push -u origin main
```

### 2. Deploy
1. [railway.app](https://railway.app) → sign in with GitHub
2. **New Project → Deploy from GitHub repo** → select your repo
3. Railway auto-detects Node.js and runs `npm start`

### 3. Environment variables (Railway → Variables tab)
```
JWT_SECRET   = some-very-long-random-string-change-this
APP_URL      = https://your-railway-url.up.railway.app

# Email (Gmail example — use App Password, not your real password)
SMTP_HOST    = smtp.gmail.com
SMTP_PORT    = 587
SMTP_USER    = you@gmail.com
SMTP_PASS    = your-app-password

# OR skip email entirely and OTPs print to Railway logs:
# SKIP_EMAIL = true
```

### 4. Persistent storage
Railway → **+ New → Volume** → mount path: `/data`
(Without this, the SQLite database resets on every redeploy)

---

## Email setup (Gmail)
1. Go to myaccount.google.com → Security → 2-Step Verification → App passwords
2. Create an app password for "Mail"
3. Use that 16-character password as `SMTP_PASS`

---

## How invite links work
1. Create a group → click **Invite Members**
2. Copy the invite code (e.g. `A3F9B2C1`) or the full invite link
3. Or enter someone's email to send them a branded email invite
4. They open the link → see group preview → sign in/sign up → instantly joined

---

## File structure
```
expenseshare/
├── server.js       ← Express backend + all API routes
├── db.js           ← SQLite schema
├── mailer.js       ← Nodemailer (OTP + invite emails)
├── package.json
├── public/
│   └── index.html  ← Full SPA frontend
└── README.md
```
