const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');
const path     = require('path');
const crypto   = require('crypto');
const db       = require('./db');
const { sendOTP, sendInvite } = require('./mailer');

const app = express();
const PORT       = process.env.PORT       || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const APP_URL    = process.env.APP_URL    || `http://localhost:${PORT}`;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── helpers ────────────────────────────────────────────────────────
function makeOTP()    { return String(Math.floor(100000 + Math.random() * 900000)); }
function makeCode()   { return crypto.randomBytes(4).toString('hex').toUpperCase(); }
function expiresIn(m) { return new Date(Date.now() + m * 60000).toISOString(); }

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!t) return res.status(401).json({ error: 'Not authenticated' });
  try { req.user = jwt.verify(t, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Token expired or invalid' }); }
}

function memberOf(req, res, gid) {
  const m = db.prepare('SELECT * FROM memberships WHERE user_id=? AND group_id=?').get(req.user.id, gid);
  if (!m) { res.status(403).json({ error: 'Not a member of this group' }); return null; }
  return m;
}

// ── AUTH ────────────────────────────────────────────────────────────

// Signup — create account, send OTP
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'All fields required' });
    if (password.length < 6)          return res.status(400).json({ error: 'Password must be 6+ characters' });
    if (!/^[^@]+@[^@]+\.[^@]+$/.test(email)) return res.status(400).json({ error: 'Invalid email address' });

    const exists = db.prepare('SELECT id,verified FROM users WHERE email=?').get(email.toLowerCase().trim());
    if (exists && exists.verified) return res.status(409).json({ error: 'Email already registered' });

    const hash   = await bcrypt.hash(password, 10);
    const otp    = makeOTP();
    const expires= expiresIn(15);
    const avatars= ['🧑','👩','🧔','👱','🧕','🧑‍💻','👨‍💼','👩‍💼'];
    const avatar = avatars[Math.floor(Math.random() * avatars.length)];

    if (exists && !exists.verified) {
      db.prepare('UPDATE users SET name=?,password=?,avatar=?,otp=?,otp_expires=? WHERE email=?')
        .run(name.trim(), hash, avatar, otp, expires, email.toLowerCase().trim());
    } else {
      db.prepare('INSERT INTO users (name,email,password,avatar,otp,otp_expires) VALUES (?,?,?,?,?,?)')
        .run(name.trim(), email.toLowerCase().trim(), hash, avatar, otp, expires);
    }

    await sendOTP(email.trim(), name.trim(), otp);
    res.status(201).json({ message: 'OTP sent to your email', email: email.toLowerCase().trim() });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error during signup' });
  }
});

// Verify OTP
app.post('/api/auth/verify', (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) return res.status(400).json({ error: 'email and otp required' });
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase().trim());
  if (!user)          return res.status(404).json({ error: 'User not found' });
  if (user.verified)  return res.status(400).json({ error: 'Already verified — just log in' });
  if (user.otp !== String(otp).trim()) return res.status(400).json({ error: 'Wrong code' });
  if (new Date() > new Date(user.otp_expires)) return res.status(400).json({ error: 'Code expired — sign up again' });

  db.prepare('UPDATE users SET verified=1, otp=NULL, otp_expires=NULL WHERE id=?').run(user.id);
  const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, avatar: user.avatar } });
});

// Resend OTP
app.post('/api/auth/resend', async (req, res) => {
  try {
    const { email } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email?.toLowerCase().trim());
    if (!user || user.verified) return res.status(400).json({ error: 'Cannot resend' });
    const otp = makeOTP();
    db.prepare('UPDATE users SET otp=?, otp_expires=? WHERE id=?').run(otp, expiresIn(15), user.id);
    await sendOTP(email.trim(), user.name, otp);
    res.json({ message: 'New code sent' });
  } catch (e) { res.status(500).json({ error: 'Could not send email' }); }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase().trim());
    if (!user)         return res.status(401).json({ error: 'No account with that email' });
    if (!user.verified)return res.status(403).json({ error: 'Email not verified', needsVerify: true, email: user.email });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok)           return res.status(401).json({ error: 'Wrong password' });
    const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, avatar: user.avatar } });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// Me
app.get('/api/auth/me', auth, (req, res) => {
  const u = db.prepare('SELECT id,name,email,avatar FROM users WHERE id=?').get(req.user.id);
  res.json(u);
});

// ── GROUPS ─────────────────────────────────────────────────────────

app.get('/api/groups', auth, (req, res) => {
  const groups = db.prepare(`
    SELECT g.*, u.name as owner_name,
      (SELECT COUNT(*) FROM memberships WHERE group_id=g.id) as member_count,
      m.role
    FROM groups g
    JOIN memberships m ON m.group_id=g.id AND m.user_id=?
    JOIN users u ON u.id=g.owner_id
    ORDER BY g.created_at DESC
  `).all(req.user.id);
  res.json(groups);
});

app.post('/api/groups', auth, (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Group name required' });
  const code = makeCode();
  const r = db.prepare('INSERT INTO groups (name,description,invite_code,owner_id) VALUES (?,?,?,?)')
    .run(name.trim(), (description||'').trim(), code, req.user.id);
  db.prepare('INSERT INTO memberships (user_id,group_id,role) VALUES (?,?,?)').run(req.user.id, r.lastInsertRowid, 'owner');
  res.status(201).json(db.prepare('SELECT * FROM groups WHERE id=?').get(r.lastInsertRowid));
});

// Preview group info by invite code (before joining)
app.get('/api/groups/preview/:code', (req, res) => {
  const g = db.prepare(`
    SELECT g.*, u.name as owner_name,
      (SELECT COUNT(*) FROM memberships WHERE group_id=g.id) as member_count
    FROM groups g JOIN users u ON u.id=g.owner_id
    WHERE g.invite_code=?
  `).get(req.params.code.toUpperCase());
  if (!g) return res.status(404).json({ error: 'Invalid invite code' });
  res.json(g);
});

app.post('/api/groups/join', auth, (req, res) => {
  const { invite_code } = req.body;
  const g = db.prepare('SELECT * FROM groups WHERE invite_code=?').get((invite_code||'').trim().toUpperCase());
  if (!g) return res.status(404).json({ error: 'Invalid invite code' });
  const already = db.prepare('SELECT id FROM memberships WHERE user_id=? AND group_id=?').get(req.user.id, g.id);
  if (already) return res.status(409).json({ error: 'Already a member' });
  db.prepare('INSERT INTO memberships (user_id,group_id,role) VALUES (?,?,?)').run(req.user.id, g.id, 'member');
  res.json(g);
});

// Send email invite
app.post('/api/groups/:id/invite-email', auth, async (req, res) => {
  try {
    const m = memberOf(req, res, req.params.id); if (!m) return;
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });
    const g = db.prepare('SELECT * FROM groups WHERE id=?').get(req.params.id);
    await sendInvite(email.trim(), req.user.name, g.name, g.invite_code, APP_URL);
    res.json({ message: 'Invite sent' });
  } catch(e) { res.status(500).json({ error: 'Could not send invite email' }); }
});

app.get('/api/groups/:id/members', auth, (req, res) => {
  if (!memberOf(req, res, req.params.id)) return;
  const members = db.prepare(`
    SELECT u.id,u.name,u.avatar,m.role,m.joined_at
    FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.group_id=?
  `).all(req.params.id);
  res.json(members);
});

// ── ENTRIES ─────────────────────────────────────────────────────────

function buildEntryQuery(filters) {
  const conds = [filters.groupCond];
  const params = [...filters.groupParams];
  if (filters.year && filters.month) {
    conds.push("strftime('%Y',e.date)=? AND strftime('%m',e.date)=?");
    params.push(String(filters.year), String(filters.month).padStart(2,'0'));
  }
  return { where: conds.join(' AND '), params };
}

// Personal entries (no group)
app.get('/api/entries/personal', auth, (req, res) => {
  const { year, month } = req.query;
  const f = buildEntryQuery({ groupCond:'e.user_id=? AND e.group_id IS NULL', groupParams:[req.user.id], year, month });
  const entries = db.prepare(`
    SELECT e.*, ? as user_name, ? as user_avatar FROM entries e
    WHERE ${f.where} ORDER BY e.date DESC, e.created_at DESC LIMIT 500
  `).all(req.user.name, req.user.name, ...f.params);
  // fix: user_name from me
  res.json(entries.map(e => ({ ...e, user_name: req.user.name })));
});

app.post('/api/entries/personal', auth, (req, res) => {
  const { date, description, category, type, amount } = req.body;
  if (!date||!description||!category||!type||amount==null) return res.status(400).json({ error: 'All fields required' });
  const r = db.prepare('INSERT INTO entries (user_id,group_id,date,description,category,type,amount) VALUES (?,NULL,?,?,?,?,?)')
    .run(req.user.id, date, description.trim(), category, type, parseFloat(amount));
  res.status(201).json(db.prepare('SELECT * FROM entries WHERE id=?').get(r.lastInsertRowid));
});

app.delete('/api/entries/personal/:id', auth, (req, res) => {
  const e = db.prepare('SELECT * FROM entries WHERE id=? AND group_id IS NULL').get(req.params.id);
  if (!e)              return res.status(404).json({ error: 'Not found' });
  if (e.user_id !== req.user.id) return res.status(403).json({ error: 'Not your entry' });
  db.prepare('DELETE FROM entries WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// Group entries
app.get('/api/groups/:gid/entries', auth, (req, res) => {
  if (!memberOf(req, res, req.params.gid)) return;
  const { year, month } = req.query;
  const f = buildEntryQuery({ groupCond:'e.group_id=?', groupParams:[req.params.gid], year, month });
  const entries = db.prepare(`
    SELECT e.*, u.name as user_name, u.avatar as user_avatar FROM entries e
    JOIN users u ON u.id=e.user_id WHERE ${f.where}
    ORDER BY e.date DESC, e.created_at DESC LIMIT 500
  `).all(...f.params);
  res.json(entries);
});

app.post('/api/groups/:gid/entries', auth, (req, res) => {
  if (!memberOf(req, res, req.params.gid)) return;
  const { date, description, category, type, amount } = req.body;
  if (!date||!description||!category||!type||amount==null) return res.status(400).json({ error: 'All fields required' });
  const r = db.prepare('INSERT INTO entries (user_id,group_id,date,description,category,type,amount) VALUES (?,?,?,?,?,?,?)')
    .run(req.user.id, req.params.gid, date, description.trim(), category, type, parseFloat(amount));
  const entry = db.prepare('SELECT e.*, u.name as user_name, u.avatar as user_avatar FROM entries e JOIN users u ON u.id=e.user_id WHERE e.id=?').get(r.lastInsertRowid);
  res.status(201).json(entry);
});

app.delete('/api/groups/:gid/entries/:id', auth, (req, res) => {
  if (!memberOf(req, res, req.params.gid)) return;
  const e = db.prepare('SELECT * FROM entries WHERE id=? AND group_id=?').get(req.params.id, req.params.gid);
  if (!e) return res.status(404).json({ error: 'Not found' });
  const mem = db.prepare('SELECT role FROM memberships WHERE user_id=? AND group_id=?').get(req.user.id, req.params.gid);
  if (e.user_id !== req.user.id && mem?.role !== 'owner') return res.status(403).json({ error: 'Cannot delete others\' entries' });
  db.prepare('DELETE FROM entries WHERE id=?').run(req.params.id);
  res.json({ success: true });
});

// ── INSIGHTS (shared logic) ─────────────────────────────────────────

function computeInsights(entries) {
  const income   = entries.filter(e=>e.type==='income').reduce((s,e)=>s+e.amount,0);
  const expenses = entries.filter(e=>e.type==='expense').reduce((s,e)=>s+e.amount,0);
  const exp      = entries.filter(e=>e.type==='expense');

  const byPerson = {};
  for (const e of entries) {
    const n = e.user_name || 'Me';
    if (!byPerson[n]) byPerson[n] = { income:0, expenses:0, count:0 };
    if (e.type==='income') byPerson[n].income += e.amount;
    else                   byPerson[n].expenses += e.amount;
    byPerson[n].count++;
  }

  const byCategory = {};
  for (const e of exp) byCategory[e.category] = (byCategory[e.category]||0) + e.amount;

  const byDay = {};
  for (const e of exp) byDay[e.date] = (byDay[e.date]||0) + e.amount;

  const personCategory = {};
  for (const e of exp) {
    const n = e.user_name || 'Me';
    if (!personCategory[n]) personCategory[n] = {};
    personCategory[n][e.category] = (personCategory[n][e.category]||0) + e.amount;
  }

  const activeDays = Object.keys(byDay).length;
  return {
    summary: { income, expenses, balance: income-expenses, activeDays, avgDaily: activeDays ? expenses/activeDays : 0 },
    byPerson, byCategory, byDay, personCategory,
    top5: [...exp].sort((a,b)=>b.amount-a.amount).slice(0,5)
  };
}

app.get('/api/entries/personal/insights', auth, (req, res) => {
  const { year, month } = req.query;
  const y  = year  || new Date().getFullYear();
  const mm = String(month || new Date().getMonth()+1).padStart(2,'0');
  const entries = db.prepare(`
    SELECT e.*, ? as user_name FROM entries e
    WHERE e.user_id=? AND e.group_id IS NULL AND strftime('%Y',e.date)=? AND strftime('%m',e.date)=?
  `).all(req.user.name, req.user.id, String(y), mm);
  res.json(computeInsights(entries));
});

app.get('/api/groups/:gid/insights', auth, (req, res) => {
  if (!memberOf(req, res, req.params.gid)) return;
  const { year, month } = req.query;
  const y  = year  || new Date().getFullYear();
  const mm = String(month || new Date().getMonth()+1).padStart(2,'0');
  const entries = db.prepare(`
    SELECT e.*, u.name as user_name FROM entries e JOIN users u ON u.id=e.user_id
    WHERE e.group_id=? AND strftime('%Y',e.date)=? AND strftime('%m',e.date)=?
  `).all(req.params.gid, String(y), mm);
  res.json(computeInsights(entries));
});

// Months that have data
app.get('/api/entries/personal/months', auth, (req, res) => {
  res.json(db.prepare(`
    SELECT DISTINCT strftime('%Y',date) as year, strftime('%m',date) as month
    FROM entries WHERE user_id=? AND group_id IS NULL ORDER BY year DESC, month DESC
  `).all(req.user.id));
});

app.get('/api/groups/:gid/months', auth, (req, res) => {
  if (!memberOf(req, res, req.params.gid)) return;
  res.json(db.prepare(`
    SELECT DISTINCT strftime('%Y',date) as year, strftime('%m',date) as month
    FROM entries WHERE group_id=? ORDER BY year DESC, month DESC
  `).all(req.params.gid));
});

// Serve join page for invite links
app.get('/join/:code', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('*', (_, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`✅  ExpenseShare running → http://localhost:${PORT}`));
