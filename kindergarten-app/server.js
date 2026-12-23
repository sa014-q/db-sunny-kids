'use strict';
const express = require('express');
const mysql = require('mysql2/promise');
const { format: sqlFormat } = require('mysql2');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
} catch (_) {}

const CFG = {
  port: +process.env.PORT || 3000,
  dbHost: process.env.DB_HOST || '127.0.0.1',
  dbPort: +process.env.DB_PORT || 3306,
  dbName: process.env.DB_NAME || 'kindergarten_db',
  demo: (process.env.DEMO_MODE || (process.env.NODE_ENV === 'production' ? '0' : '1')) !== '0',
  sessionMinutes: +process.env.SESSION_MINUTES || 60,
  sessionMaxHours: +process.env.SESSION_MAX_HOURS || 12,
  maxSessionsPerLogin: +process.env.MAX_SESSIONS_PER_LOGIN || 5,
  cookieSecure: process.env.COOKIE_SECURE === '1',
  trustProxy: process.env.TRUST_PROXY === '1',
  requestsPerMinute: +process.env.REQUESTS_PER_MINUTE || 600,
};

const secLog = [];
function secEvent(type, login, ip, detail) {
  const e = { at: new Date().toISOString(), type, login: login || null, ip: ip || null, detail: detail || null };
  secLog.unshift(e);
  if (secLog.length > 300) secLog.pop();
  console.log(`[security] ${e.at} ${type} ${login || '-'} ${ip || '-'} ${detail || ''}`);
}

const DEMO_ACCOUNTS = [
  { login: 'kg_admin',          password: 'Admin#2026kg',   role: 'admin',      who: 'Администратор' },
  { login: 'teacher_nurgul',    password: 'Teacher#2026kg', role: 'teacher',    who: 'Нургуль Бекова, «Зайчики»' },
  { login: 'teacher_gulnara',   password: 'Teacher#2026kg', role: 'teacher',    who: 'Гульнара Садыкова, «Солнышко»' },
  { login: 'nurse_olga',        password: 'Nurse#2026kg',   role: 'nurse',      who: 'Ольга Петрова' },
  { login: 'cook_ruslan',       password: 'Cook#2026kg',    role: 'cook',       who: 'Руслан Алымкулов' },
  { login: 'cook_aidai',        password: 'Cook#2026kg',    role: 'cook',       who: 'Айдай Сыдыкова, помощник повара' },
  { login: 'accountant_mairam', password: 'Account#2026kg', role: 'accountant', who: 'Майрам Кубатова' },
  { login: 'methodist_aigerim', password: 'Method#2026kg',  role: 'methodist',  who: 'Айгерим Сагынбаева, методист' },
];

const ROLE_FROM_DB = { admin: 'admin', teacher: 'teacher', medic: 'nurse', accountant: 'accountant', cook: 'cook', methodist: 'methodist' };

const sessions = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.lastUsed > CFG.sessionMinutes * 60000 || now - s.since > CFG.sessionMaxHours * 3600000) closeSession(id);
  }
}, 60000).unref();

function closeSession(id) {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  s.pool.end().catch(() => {});
}

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const failures = new Map();
const LIMITS = { ip: { n: 10, ms: 5 * 60000 }, user: { n: 5, ms: 15 * 60000 } };
function tooManyFailures(key, kind) {
  const f = failures.get(key);
  if (!f) return false;
  if (Date.now() - f.t > LIMITS[kind].ms) { failures.delete(key); return false; }
  return f.n >= LIMITS[kind].n;
}
function noteFailure(key, kind) {
  const f = failures.get(key);
  if (!f || Date.now() - f.t > LIMITS[kind].ms) failures.set(key, { n: 1, t: Date.now() });
  else f.n++;
}

const nul = (v) => (v === undefined || v === null || (typeof v === 'string' && v.trim() === '') ? null : (typeof v === 'string' ? v.trim() : v));
const intOrNull = (v) => { v = nul(v); if (v === null) return null; const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : null; };
const firstOfMonth = (v) => { v = nul(v); if (!v) return null; return /^\d{4}-\d{2}$/.test(v) ? v + '-01' : v; };

function makeCtx(req) {
  const s = req.session;
  const log = (req.sqlLog = []);
  const run = async (target, sql, params) => {
    const t0 = Date.now();
    const shown = params && params.length ? sqlFormat(sql, params) : sql;
    try {
      const [rows] = await target.query(sql, params || []);
      log.push({ sql: shown, ms: Date.now() - t0, ok: true });
      return rows;
    } catch (e) {
      log.push({ sql: shown, ms: Date.now() - t0, ok: false, err: e.sqlMessage || e.message });
      throw e;
    }
  };
  const sets = (rows) => (Array.isArray(rows) ? rows.filter(Array.isArray) : []);
  return {
    role: s.role,
    login: s.login,
    q: (sql, params) => run(s.pool, sql, params),
    call: async (name, params = []) => {
      const rows = await run(s.pool, `CALL ${name}(${params.map(() => '?').join(', ')})`, params);
      return sets(rows);
    },
    withConn: async (fn) => {
      const conn = await s.pool.getConnection();
      try { return await fn({ q: (sql, params) => run(conn, sql, params), sets }); }
      finally { conn.release(); }
    },
  };
}

class HttpError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const onlyAdmin = (c) => { if (c.role !== 'admin') throw new HttpError(403, 'FORBIDDEN', 'Only the administrator can do this'); };

function describeError(e) {
  const msg = e.sqlMessage || e.message || String(e);
  const errno = e.errno || 0;
  const denied = [1044, 1045, 1142, 1143, 1227, 1370, 1356].includes(errno) || /^Access denied/i.test(msg);
  return {
    status: denied ? 403 : 400,
    body: { ok: false, error: { code: e.code || 'ERR', errno, sqlState: e.sqlState || null, message: msg, denied } },
  };
}

const app = express();
app.disable('x-powered-by');
if (CFG.trustProxy) app.set('trust proxy', 1);
const isHttps = (req) => CFG.cookieSecure || req.secure;
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; script-src 'self'; connect-src 'self'; " +
    "frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.headers.origin;
  let sameOrigin = true;
  if (origin) { try { sameOrigin = new URL(origin).host === req.headers.host; } catch (_) { sameOrigin = false; } }
  if (!sameOrigin || req.headers['x-requested-with'] !== 'sunnykids') {
    secEvent('csrf_blocked', null, req.ip, `${req.method} ${req.path} origin=${origin || '-'}`);
    return res.status(403).json({ ok: false, error: { code: 'CSRF', message: 'Request blocked: it did not come from this site.' } });
  }
  if (!/^application\/json/.test(req.headers['content-type'] || '') && req.headers['content-length'] && req.headers['content-length'] !== '0') {
    return res.status(415).json({ ok: false, error: { code: 'BAD_TYPE', message: 'JSON expected' } });
  }
  next();
});
app.use(express.json({ limit: '200kb' }));
const cookie = (req, sid, maxAge) => `kg_sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;

function auth(req, res, next) {
  const sid = parseCookies(req).kg_sid;
  const s = sid && sessions.get(sid);
  if (!s) return res.status(401).json({ ok: false, error: { code: 'SESSION', message: 'Not signed in' } });
  const now = Date.now();
  if (now - s.lastUsed > CFG.sessionMinutes * 60000 || now - s.since > CFG.sessionMaxHours * 3600000) {
    closeSession(sid);
    return res.status(401).json({ ok: false, error: { code: 'SESSION', message: 'Session expired' } });
  }
  if (!s.win || now - s.win > 60000) { s.win = now; s.hits = 0; }
  if (++s.hits > CFG.requestsPerMinute) return res.status(429).json({ ok: false, error: { code: 'RATE', message: 'Too many requests, slow down.' } });
  s.lastUsed = now;
  req.session = s;
  req.sid = sid;
  next();
}

const api = (method, route, handler) =>
  app[method](route, auth, async (req, res) => {
    const c = makeCtx(req);
    try {
      const data = await handler(c, req);
      res.json({ ok: true, data, sql: req.session.role === 'admin' ? req.sqlLog : undefined });
    } catch (e) {
      const d = describeError(e);
      if (!e.sqlMessage && !e.errno && !(e instanceof HttpError)) { console.error(e); d.body.error.message = 'Server error'; }
      if (e instanceof HttpError) { d.status = e.status; d.body.error.code = e.code; }
      if (req.session.role === 'admin') d.body.sql = req.sqlLog;
      if (d.body.error.denied) secEvent('access_denied', req.session.login, req.ip, `${req.method} ${req.path}: ${d.body.error.message.slice(0, 120)}`);
      res.status(d.status).json(d.body);
    }
  });
const get = (r, h) => api('get', r, h);
const post = (r, h) => api('post', r, h);
const put = (r, h) => api('put', r, h);
const del = (r, h) => api('delete', r, h);

app.get('/api/demo-accounts', (req, res) => {
  res.json({ ok: true, data: CFG.demo ? DEMO_ACCOUNTS : [] });
});

app.post('/api/login', async (req, res) => {
  const ip = req.ip;
  const username = String((req.body && req.body.username) || '').trim();
  const password = String((req.body && req.body.password) || '');
  if (tooManyFailures(ip, 'ip') || tooManyFailures('u:' + username.toLowerCase(), 'user')) {
    secEvent('login_throttled', username, ip);
    return res.status(429).json({ ok: false, error: { code: 'THROTTLE', message: 'Too many attempts. Try again in a few minutes.' } });
  }
  if (!/^[A-Za-z0-9_.-]{1,32}$/.test(username) || !password || password.length > 128) {
    return res.status(400).json({ ok: false, error: { code: 'BAD_INPUT', message: 'Enter the MySQL login and password.' } });
  }
  const pool = mysql.createPool({
    host: CFG.dbHost, port: CFG.dbPort, user: username, password, database: CFG.dbName,
    waitForConnections: true, connectionLimit: 4, charset: 'utf8mb4',
    dateStrings: true, decimalNumbers: true, connectTimeout: 8000, allowPublicKeyRetrieval: true,
  });
  try {
    const [[me]] = await pool.query('SELECT USER() AS u, CURRENT_ROLE() AS r');
    const m = String(me.r || '').match(/kg_(admin|teacher|medic|accountant|cook|methodist)_role/);
    let role = m ? ROLE_FROM_DB[m[1]] : null;
    if (!role && username === 'root') role = 'admin';
    if (!role) {
      pool.end().catch(() => {});
      secEvent('login_no_role', username, ip);
      return res.status(403).json({ ok: false, error: { code: 'NO_ROLE', message: 'This MySQL account has no role in the kindergarten system.' } });
    }
    const mine = [...sessions.entries()].filter(([, x]) => x.login === username).sort((a, b) => a[1].since - b[1].since);
    while (mine.length >= CFG.maxSessionsPerLogin) closeSession(mine.shift()[0]);
    const sid = crypto.randomBytes(32).toString('hex');
    let person = null;
    try { const [rows] = await pool.query('SELECT first_name, middle_name, last_name, position FROM v_me'); person = rows[0] || null; } catch (_) {}
    sessions.set(sid, {
      pool, login: username, role, root: username === 'root',
      name: person ? [person.first_name, person.middle_name].filter(Boolean).join(' ') : null,
      fullName: person ? `${person.last_name} ${person.first_name}` : null,
      position: person ? person.position : null,
      dbRole: m ? `kg_${m[1]}_role` : null,
      lastUsed: Date.now(), since: Date.now(),
    });
    failures.delete(ip);
    failures.delete('u:' + username.toLowerCase());
    secEvent('login_ok', username, ip, role);
    res.setHeader('Set-Cookie', cookie(req, sid, CFG.sessionMaxHours * 3600));
    res.json({ ok: true, data: { login: username, role, name: sessions.get(sid).name } });
  } catch (e) {
    pool.end().catch(() => {});
    if (e.errno === 1045 || e.errno === 3955) {
      noteFailure(ip, 'ip');
      noteFailure('u:' + username.toLowerCase(), 'user');
      secEvent(e.errno === 3955 ? 'login_locked' : 'login_failed', username, ip);
    }
    if (e.errno === 3955) return res.status(423).json({ ok: false, error: { code: 'LOCKED', message: 'Account is locked after too many wrong passwords.' } });
    if (e.code === 'ECONNREFUSED' || e.code === 'ETIMEDOUT' || e.code === 'ENOTFOUND') {
      return res.status(503).json({ ok: false, error: { code: 'DB_DOWN', message: `Cannot reach MySQL at ${CFG.dbHost}:${CFG.dbPort}. Is the server running?` } });
    }
    if (e.errno === 1045) return res.status(401).json({ ok: false, error: { code: 'BAD_LOGIN', message: 'Wrong login or password.' } });
    if (e.errno === 1049) return res.status(503).json({ ok: false, error: { code: 'NO_DB', message: `Database ${CFG.dbName} not found. Run kindergarten_db.sql first.` } });
    res.status(400).json({ ok: false, error: { code: e.code || 'ERR', message: 'Sign-in failed.' } });
  }
});

app.post('/api/logout', (req, res) => {
  const sid = parseCookies(req).kg_sid;
  if (sid) closeSession(sid);
  res.setHeader('Set-Cookie', cookie(req, '', 0));
  res.json({ ok: true });
});

app.post('/api/logout-all', auth, (req, res) => {
  const login = req.session.login;
  let n = 0;
  for (const [id, x] of sessions) if (x.login === login) { closeSession(id); n++; }
  secEvent('logout_all', login, req.ip, `${n} sessions`);
  res.setHeader('Set-Cookie', cookie(req, '', 0));
  res.json({ ok: true, data: { closed: n } });
});

app.post('/api/me/password', auth, async (req, res) => {
  const s = req.session;
  const cur = String((req.body && req.body.current) || '');
  const next = String((req.body && req.body.next) || '');
  const weak = next.length < 10 || next.length > 64 || !/[A-Za-zА-Яа-я]/.test(next) || !/\d/.test(next) || !/[^A-Za-z0-9]/.test(next)
    || next.toLowerCase().includes(s.login.toLowerCase()) || next === cur;
  if (weak) return res.status(400).json({ ok: false, error: { code: 'WEAK', message: 'Weak password' } });
  if (s.root) return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Change the root password in MySQL itself.' } });
  try {
    await s.pool.query('ALTER USER CURRENT_USER() IDENTIFIED BY ? REPLACE ?', [next, cur]);
    const old = s.pool;
    s.pool = mysql.createPool({
      host: CFG.dbHost, port: CFG.dbPort, user: s.login, password: next, database: CFG.dbName,
      waitForConnections: true, connectionLimit: 4, charset: 'utf8mb4', dateStrings: true, decimalNumbers: true, connectTimeout: 8000, allowPublicKeyRetrieval: true,
    });
    setTimeout(() => old.end().catch(() => {}), 30000);
    for (const [id, x] of sessions) if (x.login === s.login && id !== req.sid) closeSession(id);
    secEvent('password_changed', s.login, req.ip);
    res.json({ ok: true, data: { changed: true } });
  } catch (e) {
    secEvent('password_change_failed', s.login, req.ip, String(e.errno || ''));
    res.status(400).json({ ok: false, error: { code: e.code || 'ERR', errno: e.errno || 0, message: e.sqlMessage || 'Password was not changed' } });
  }
});

app.get('/api/security-log', auth, (req, res) => {
  if (req.session.role !== 'admin') return res.status(403).json({ ok: false, error: { code: 'FORBIDDEN', message: 'Only the administrator can do this', denied: true } });
  const active = [...sessions.values()].map((x) => ({ login: x.login, role: x.role, since: new Date(x.since).toISOString(), lastUsed: new Date(x.lastUsed).toISOString() }));
  res.json({ ok: true, data: { events: secLog.slice(0, 200), sessions: active, settings: {
    sessionMinutes: CFG.sessionMinutes, sessionMaxHours: CFG.sessionMaxHours, maxSessionsPerLogin: CFG.maxSessionsPerLogin,
    cookieSecure: CFG.cookieSecure, demo: CFG.demo, requestsPerMinute: CFG.requestsPerMinute } } });
});

app.get('/api/session', (req, res) => {
  const s = sessions.get(parseCookies(req).kg_sid);
  res.json({ ok: true, data: s ? { login: s.login, role: s.role } : null });
});

app.get('/api/me', auth, (req, res) => {
  const s = req.session;
  res.json({ ok: true, data: { login: s.login, role: s.role, name: s.name, fullName: s.fullName, position: s.position, dbRole: s.dbRole, db: CFG.dbName, expiresMinutes: CFG.sessionMinutes } });
});

get('/api/fee-plans', (c) => c.q('SELECT fee_plan_id, name, monthly_fee, description, day_end, includes_snack, includes_dinner FROM fee_plans ORDER BY monthly_fee DESC'));
get('/api/benefits', (c) => c.q(
  `SELECT b.benefit_id, b.name, b.kind, b.value, b.description,
          (SELECT COUNT(*) FROM v_child_benefits cb WHERE cb.benefit_id = b.benefit_id AND cb.is_current = 1) AS children_now
     FROM benefits b ORDER BY b.benefit_id`));
get('/api/shifts', (c) => c.q('SELECT shift_id, code, name, start_time, end_time FROM work_shifts ORDER BY start_time'));
get('/api/document-types', (c, req) => c.q(
  `SELECT doc_type_id, name, is_required, has_expiry, applies_to, code, note FROM document_types ${req.query.for ? 'WHERE applies_to = ?' : ''} ORDER BY applies_to, doc_type_id`,
  req.query.for ? [req.query.for === 'staff' ? 'staff' : 'child'] : []));
get('/api/allergens', (c) => c.q('SELECT allergen_id, name FROM allergens ORDER BY name'));
get('/api/activities', (c) => c.q('SELECT activity_id, name, category FROM activities ORDER BY category, name'));
get('/api/dishes', (c) => c.q(
  `SELECT d.dish_id, d.name, d.calories_kcal, d.portion_g,
          COALESCE(GROUP_CONCAT(a.name ORDER BY a.name SEPARATOR ', '), '') AS allergens,
          COALESCE(GROUP_CONCAT(a.allergen_id ORDER BY a.allergen_id), '') AS allergen_ids,
          (SELECT COUNT(*) FROM menu m WHERE m.dish_id = d.dish_id) AS in_menu
     FROM dishes d
     LEFT JOIN dish_allergens da ON da.dish_id = d.dish_id
     LEFT JOIN allergens a ON a.allergen_id = da.allergen_id
    GROUP BY d.dish_id, d.name, d.calories_kcal, d.portion_g
    ORDER BY d.name`));
get('/api/teaching-staff', (c) => c.q(
  `SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS name, p.title AS position
     FROM staff s JOIN positions p ON p.position_id = s.position_id
    WHERE s.is_active = 1 AND p.is_teaching = 1
    ORDER BY p.position_id, s.last_name`));

get('/api/dashboard', async (c) => {
  const out = { role: c.role, errors: {} };
  const section = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out.errors[name] = e.sqlMessage || e.message; } };

  if (c.role === 'admin') {
    await section('groups', () => c.q(
      `SELECT o.*,
              (SELECT COUNT(*) FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                WHERE e.group_id = o.group_id AND a.attendance_date = CURDATE()) AS marked_today,
              (SELECT COUNT(*) FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                WHERE e.group_id = o.group_id AND a.attendance_date = CURDATE() AND a.status = 'present') AS present_today
         FROM v_group_overview o ORDER BY o.group_id`));
    await section('roster', () => c.q('SELECT group_id, child_id, child_name FROM v_group_roster ORDER BY child_name'));
    await section('childStatus', () => c.q('SELECT status, COUNT(*) AS n FROM children GROUP BY status'));
    await section('debt', async () => { const s = await c.call('sp_report_debtors', [null]); return { rows: s[0].slice(0, 5), totals: s[1][0] }; });
    await section('collected', () => c.q(
      `SELECT COALESCE(SUM(amount), 0) AS amount FROM payments
        WHERE status = 'completed' AND payment_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`).then((r) => r[0]));
    await section('menuToday', () => c.q('SELECT * FROM v_today_menu ORDER BY FIELD(meal_type, \'breakfast\', \'lunch\', \'snack\', \'dinner\')'));
    await section('alerts', () => c.q('SELECT group_name, child_name, allergen, severity FROM v_allergy_alerts ORDER BY FIELD(severity, \'severe\', \'moderate\', \'mild\'), group_name, child_name'));
    await section('staffAway', () => c.q(
      `SELECT l.staff_id, l.staff_name, l.position, l.leave_type, l.end_date FROM v_staff_leaves l
        WHERE CURDATE() BETWEEN l.start_date AND l.end_date ORDER BY l.staff_name`));
    await section('medBooks', () => c.q(
      `SELECT staff_id, full_name, position, medical_book_until FROM v_staff_directory
        WHERE is_active = 1 AND (medical_book_until IS NULL OR medical_book_until <= CURDATE() + INTERVAL 30 DAY)
        ORDER BY medical_book_until`));
    await section('payroll', () => c.q(
      `SELECT * FROM v_payroll_summary WHERE period_month = DATE_FORMAT(CURDATE(), '%Y-%m-01')`).then((r) => r[0] || null));
    await section('timesheetToday', () => c.q(
      `SELECT (SELECT COUNT(*) FROM staff s
                WHERE s.hire_date <= CURDATE() AND (s.termination_date IS NULL OR s.termination_date >= CURDATE())
                  AND fn_works_on(s.staff_id, CURDATE()) = 1
                  AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id = s.staff_id AND CURDATE() BETWEEN l.start_date AND l.end_date)) AS expected,
              COUNT(*) AS marked, COALESCE(SUM(status = 'absent'), 0) AS absent, COALESCE(SUM(status = 'late'), 0) AS late
         FROM staff_attendance WHERE work_date = CURDATE()`).then((r) => r[0]));
    await section('coverage', () => c.q('CALL sp_roster_coverage(CURDATE())').then((r) => r[0]));
    await section('docs', () => c.q(
      `SELECT COUNT(*) AS children, COALESCE(SUM(required_ok < required_total), 0) AS incomplete, COALESCE(SUM(expired), 0) AS expired
         FROM v_child_documents_summary`).then((r) => r[0]));
    await section('staffDocs', () => c.q(
      `SELECT COUNT(*) AS staff, COALESCE(SUM(required_ok < required_total), 0) AS incomplete, COALESCE(SUM(expired), 0) AS expired,
              COALESCE(SUM(expiring), 0) AS expiring FROM v_staff_documents_summary`).then((r) => r[0]));
    await section('events', () => c.q(
      `SELECT plan_item_id, start_date, end_date, category, title, responsible FROM v_annual_plan
        WHERE end_date >= CURDATE() AND status = 'planned' ORDER BY start_date LIMIT 4`));
  } else if (c.role === 'teacher') {
    await section('myShifts', () => c.q('SELECT * FROM v_my_roster WHERE work_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 6 DAY ORDER BY work_date'));
    await section('myGroups', () => c.q('SELECT group_id, group_name, room, role FROM v_my_groups ORDER BY group_name'));
    await section('myChildren', () => c.q('SELECT child_id, child_name, group_id, group_name FROM v_my_children ORDER BY child_name'));
    await section('attendanceToday', () => c.q(
      `SELECT group_name, status, COUNT(*) AS n FROM v_my_attendance WHERE attendance_date = CURDATE() GROUP BY group_name, status`));
    await section('scheduleToday', () => c.q(
      `SELECT group_name, start_time, end_time, activity, category, teacher FROM v_my_schedule
        WHERE weekday = WEEKDAY(CURDATE()) + 1 ORDER BY start_time, group_name`));
    await section('menuToday', () => c.q('SELECT * FROM v_today_menu ORDER BY FIELD(meal_type, \'breakfast\', \'lunch\', \'snack\', \'dinner\')'));
    await section('alerts', () => c.q('SELECT group_name, child_name, allergen, severity FROM v_my_allergy_alerts ORDER BY FIELD(severity, \'severe\', \'moderate\', \'mild\'), child_name'));
  } else if (c.role === 'nurse') {
    await section('myShifts', () => c.q('SELECT * FROM v_my_roster WHERE work_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 6 DAY ORDER BY work_date'));
    await section('alerts', () => c.q('SELECT group_name, child_name, allergen, severity, reaction FROM v_allergy_alerts ORDER BY FIELD(severity, \'severe\', \'moderate\', \'mild\'), group_name, child_name'));
    await section('children', () => c.q('SELECT COUNT(*) AS n FROM v_children_basic WHERE status = \'active\'').then((r) => r[0]));
    await section('vaccinesDue', () => c.q(
      `SELECT b.child_name, b.current_group AS group_name, v.vaccine_name, v.next_due_date
         FROM vaccinations v JOIN v_children_basic b ON b.child_id = v.child_id
        WHERE v.next_due_date IS NOT NULL AND v.next_due_date <= CURDATE() + INTERVAL 45 DAY AND b.status = 'active'
        ORDER BY v.next_due_date LIMIT 12`));
    await section('checkups', () => c.q(
      `SELECT b.child_name, b.current_group AS group_name, m.last_checkup_date
         FROM medical_records m JOIN v_children_basic b ON b.child_id = m.child_id
        WHERE b.status = 'active' AND (m.last_checkup_date IS NULL OR m.last_checkup_date < CURDATE() - INTERVAL 1 YEAR)
        ORDER BY m.last_checkup_date LIMIT 12`));
  } else if (c.role === 'cook') {
    await section('myShifts', () => c.q('SELECT * FROM v_my_roster WHERE work_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 6 DAY ORDER BY work_date'));
    await section('menuToday', () => c.q(
      `SELECT * FROM v_today_menu ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snack', 'dinner')`));
    await section('conflicts', () => c.q(
      `SELECT meal_type, dish, allergen, severity, group_name, child_name FROM v_today_menu_conflicts
        ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snack', 'dinner'), dish, child_name`));
    await section('allergenCounts', () => c.q(
      `SELECT allergen, COUNT(*) AS n, SUM(severity = 'severe') AS severe FROM v_allergy_alerts GROUP BY allergen ORDER BY n DESC, allergen`));
    await section('kitchen', () => c.q('SELECT * FROM v_kitchen_today ORDER BY group_id'));
  } else if (c.role === 'methodist') {
    await section('myShifts', () => c.q('SELECT * FROM v_my_roster WHERE work_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 6 DAY ORDER BY work_date'));
    await section('kitchen', () => c.q('SELECT * FROM v_kitchen_today ORDER BY group_id'));
    await section('groups', () => c.q('SELECT * FROM v_group_overview ORDER BY group_id'));
    await section('events', () => c.q(
      `SELECT plan_item_id, start_date, end_date, category, title, group_name, responsible, status FROM v_annual_plan
        WHERE end_date >= CURDATE() - INTERVAL 7 DAY AND start_date <= CURDATE() + INTERVAL 30 DAY ORDER BY start_date`));
    await section('overdue', () => c.q(
      `SELECT plan_item_id, start_date, end_date, title, responsible FROM v_annual_plan
        WHERE end_date < CURDATE() AND status = 'planned' ORDER BY end_date DESC LIMIT 8`));
    await section('qualification', async () => {
      const order = { expired: 0, missing: 1, expiring: 2 };
      return (await c.q('SELECT * FROM v_teacher_qualification')).filter((q) => q.doc_status !== 'ok')
        .sort((a, b) => order[a.doc_status] - order[b.doc_status] || String(a.valid_until).localeCompare(String(b.valid_until)));
    });
  } else if (c.role === 'accountant') {
    await section('myShifts', () => c.q('SELECT * FROM v_my_roster WHERE work_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 6 DAY ORDER BY work_date'));
    await section('debt', async () => { const s = await c.call('sp_report_debtors', [null]); return { rows: s[0].slice(0, 6), totals: s[1][0] }; });
    await section('collected', () => c.q(
      `SELECT COALESCE(SUM(amount), 0) AS amount FROM payments
        WHERE status = 'completed' AND payment_date >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`).then((r) => r[0]));
    await section('recent', () => c.q(
      `SELECT p.payment_id, b.child_name, p.amount, p.payment_date, p.method, p.status
         FROM payments p JOIN charges ch ON ch.charge_id = p.charge_id JOIN v_children_basic b ON b.child_id = ch.child_id
        ORDER BY p.payment_id DESC LIMIT 6`));
    await section('payroll', () => c.q('SELECT * FROM v_payroll_summary ORDER BY period_month DESC LIMIT 3'));
  }
  return out;
});

get('/api/groups', async (c) => {
  if (c.role === 'teacher') return c.q('SELECT group_id, group_name, room, role FROM v_my_groups ORDER BY group_name');
  const groups = await c.q('SELECT * FROM v_group_overview ORDER BY group_id');
  const roster = await c.q('SELECT group_id, child_id, child_name FROM v_group_roster ORDER BY child_name');
  return { groups, roster };
});

get('/api/groups/:id', async (c, req) => {
  const id = intOrNull(req.params.id);
  if (c.role === 'teacher') {
    const [group] = await c.q('SELECT group_id, group_name, room, role FROM v_my_groups WHERE group_id = ?', [id]);
    const roster = await c.q('SELECT child_id, child_name, birth_date, age_years FROM v_my_children WHERE group_id = ? ORDER BY child_name', [id]);
    return { overview: group || null, roster, teachers: [] };
  }
  const [ov, roster, teachers] = await c.call('sp_report_group', [id]);
  return { overview: ov[0] || null, roster, teachers };
});

post('/api/groups/:id/teachers', (c, req) => {
  const b = req.body || {};
  return c.call('sp_assign_teacher', [intOrNull(req.params.id), intOrNull(b.staff_id), nul(b.role), nul(b.start_date)]).then((s) => s[0]);
});

get('/api/children', async (c) => {
  if (c.role === 'admin') {
    return c.q(
      `SELECT cc.child_id, cc.child_name, cc.birth_date, cc.age_years, cc.gender, cc.status,
              b.current_group_id AS group_id, cc.current_group AS group_name,
              cc.fee_plan, cc.monthly_fee, cc.parents, cc.balance_due, cc.benefits, cc.docs_missing
         FROM v_child_card cc JOIN v_children_basic b ON b.child_id = cc.child_id
        ORDER BY cc.child_name`);
  }
  if (c.role === 'teacher') {
    return c.q('SELECT child_id, child_name, birth_date, age_years, gender, group_id, group_name FROM v_my_children ORDER BY group_name, child_name');
  }
  return c.q(
    `SELECT child_id, child_name, birth_date, age_years, gender, status, current_group_id AS group_id, current_group AS group_name
       FROM v_children_basic ORDER BY child_name`);
});

get('/api/children/:id', async (c, req) => {
  const id = intOrNull(req.params.id);
  if (c.role === 'teacher') {
    const [card] = await c.q('SELECT child_id, child_name, birth_date, age_years, gender, group_id, group_name FROM v_my_children WHERE child_id = ?', [id]);
    const parents = await c.q(
      'SELECT parent_name, relationship, phone, can_pick_up, is_primary_contact FROM v_my_children_parents WHERE child_id = ? ORDER BY is_primary_contact DESC', [id]);
    const allergies = await c.q('SELECT allergen, severity, reaction FROM v_my_allergy_alerts WHERE child_id = ?', [id]);
    return { card: card || null, parents, allergies };
  }
  const [card, parents, history, attendance, finance] = await c.call('sp_report_child', [id]);
  return { card: card[0] || null, parents, history, attendance, finance };
});

post('/api/children', (c, req) => {
  const ch = (req.body && req.body.child) || {};
  const p = (req.body && req.body.parent) || {};
  return c.withConn(async (k) => {
    const rows = await k.q('CALL sp_register_child(?,?,?,?,?,?,?,?,?,?,?,?,?,@new_child,@new_parent)', [
      nul(ch.last_name), nul(ch.first_name), nul(ch.middle_name), nul(ch.birth_date), nul(ch.gender), nul(ch.address), intOrNull(ch.fee_plan_id),
      nul(p.last_name), nul(p.first_name), nul(p.middle_name), nul(p.phone), nul(p.email), nul(p.relationship),
    ]);
    return k.sets(rows)[0][0];
  });
});

post('/api/children/:id/parents', (c, req) => {
  const p = req.body || {};
  return c.call('sp_add_parent', [
    intOrNull(req.params.id), nul(p.last_name), nul(p.first_name), nul(p.middle_name), nul(p.phone), nul(p.email), nul(p.relationship), p.is_primary ? 1 : 0,
  ]).then((s) => s[0][0]);
});

post('/api/children/:id/enroll', (c, req) =>
  c.call('sp_enroll_child', [intOrNull(req.params.id), intOrNull(req.body.group_id), nul(req.body.start_date)]).then((s) => s[0][0]));

post('/api/children/:id/transfer', (c, req) =>
  c.call('sp_transfer_child', [intOrNull(req.params.id), intOrNull(req.body.group_id), nul(req.body.date), nul(req.body.reason)]).then((s) => s[0][0]));

post('/api/children/:id/withdraw', (c, req) =>
  c.call('sp_withdraw_child', [intOrNull(req.params.id), nul(req.body.date), nul(req.body.reason)]).then((s) => s[0][0]));

get('/api/children/:id/transfers', (c, req) => c.q(
  `SELECT t.transfer_id, fg.name AS from_group, tg.name AS to_group, t.transfer_date, t.reason, t.performed_by, t.created_at
     FROM group_transfers t JOIN kg_groups fg ON fg.group_id = t.from_group_id JOIN kg_groups tg ON tg.group_id = t.to_group_id
    WHERE t.child_id = ? ORDER BY t.transfer_date, t.transfer_id`, [intOrNull(req.params.id)]));

get('/api/transfers', (c) => c.q(
  `SELECT t.transfer_id, CONCAT(ch.last_name, ' ', ch.first_name) AS child_name, fg.name AS from_group, tg.name AS to_group,
          t.transfer_date, t.reason, t.performed_by
     FROM group_transfers t
     JOIN children ch ON ch.child_id = t.child_id
     JOIN kg_groups fg ON fg.group_id = t.from_group_id
     JOIN kg_groups tg ON tg.group_id = t.to_group_id
    ORDER BY t.transfer_date DESC, t.transfer_id DESC LIMIT 100`));

get('/api/staff', async (c) => {
  const rows = await c.q('SELECT * FROM v_staff_directory ORDER BY is_active DESC, position_id, last_name, first_name');
  const groups = await c.q(
    `SELECT gt.staff_id, g.group_id, g.name AS group_name, gt.role FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id
      WHERE gt.end_date IS NULL ORDER BY g.group_id`);
  for (const r of rows) r.groups = groups.filter((g) => g.staff_id === r.staff_id);
  return rows;
});

get('/api/staff/:id', async (c, req) => {
  const id = intOrNull(req.params.id);
  const [card] = await c.q('SELECT * FROM v_staff_directory WHERE staff_id = ?', [id]);
  if (!card) return null;
  const [profile] = await c.q('SELECT * FROM staff_profiles WHERE staff_id = ?', [id]);
  const salary = await c.q('SELECT salary_id, effective_from, base_salary, reason, changed_by, effective_from > CURDATE() AS is_future FROM salary_history WHERE staff_id = ? ORDER BY effective_from DESC', [id]);
  const leaves = await c.q('SELECT * FROM v_staff_leaves WHERE staff_id = ? ORDER BY start_date DESC', [id]);
  const payroll = await c.q('SELECT * FROM v_payroll WHERE staff_id = ? ORDER BY period_month DESC LIMIT 12', [id]);
  const groups = await c.q(
    `SELECT g.name AS group_name, gt.role, gt.start_date, gt.end_date FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id
      WHERE gt.staff_id = ? ORDER BY gt.end_date IS NOT NULL, gt.start_date DESC`, [id]);
  return { card, profile: { ...(profile || {}), medical_book_until: card.medical_book_until }, salary, leaves, payroll, groups };
});

post('/api/staff', (c, req) => {
  const b = req.body || {};
  return c.withConn(async (k) => {
    const rows = await k.q('CALL sp_hire_staff(?,?,?,?,?,?,?,?,@new_staff)', [
      nul(b.last_name), nul(b.first_name), nul(b.middle_name), intOrNull(b.position_id), nul(b.phone), nul(b.email), nul(b.hire_date), nul(b.salary),
    ]);
    return k.sets(rows)[0][0];
  });
});

put('/api/staff/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE staff SET last_name = ?, first_name = ?, middle_name = ?, position_id = ?, phone = ?, email = ?, db_login = ? WHERE staff_id = ?',
    [nul(b.last_name), nul(b.first_name), nul(b.middle_name), intOrNull(b.position_id), nul(b.phone), nul(b.email), nul(b.db_login), intOrNull(req.params.id)]);
  return { saved: true };
});

put('/api/staff/:id/profile', async (c, req) => {
  const b = req.body || {};
  const cols = ['birth_date', 'address', 'education', 'institution', 'specialty', 'emergency_contact', 'emergency_phone', 'notes'];
  const vals = cols.map((k) => nul(b[k]));
  const months = intOrNull(b.prior_experience_months) || 0;
  await c.q(
    `INSERT INTO staff_profiles (staff_id, ${cols.join(', ')}, prior_experience_months) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)
     ON DUPLICATE KEY UPDATE ${cols.map((k) => `${k} = VALUES(${k})`).join(', ')}, prior_experience_months = VALUES(prior_experience_months)`,
    [intOrNull(req.params.id), ...vals, months]);
  if ('medical_book_until' in b) {
    await c.q(
      `INSERT INTO staff_documents (staff_id, doc_type_id, valid_until)
       SELECT ?, doc_type_id, ? FROM document_types WHERE code = 'med_book'
       ON DUPLICATE KEY UPDATE valid_until = VALUES(valid_until)`, [intOrNull(req.params.id), nul(b.medical_book_until)]);
  }
  return { saved: true };
});

post('/api/staff/:id/salary', (c, req) => {
  const b = req.body || {};
  return c.call('sp_change_salary', [intOrNull(req.params.id), nul(b.effective_from), nul(b.salary), nul(b.reason)]).then((s) => s[0][0]);
});
del('/api/salary/:id', async (c, req) => {
  const r = await c.q('DELETE FROM salary_history WHERE salary_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

post('/api/staff/:id/dismiss', (c, req) => c.call('sp_dismiss_staff', [intOrNull(req.params.id), nul(req.body.date)]).then((s) => s[0][0]));

get('/api/leaves', (c) => c.q(
  `SELECT * FROM v_staff_leaves WHERE end_date >= CURDATE() - INTERVAL 90 DAY ORDER BY start_date DESC, staff_name`));
post('/api/staff/:id/leaves', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO staff_leaves (staff_id, leave_type, start_date, end_date, note) VALUES (?, ?, ?, ?, ?)',
    [intOrNull(req.params.id), nul(b.leave_type), nul(b.start_date), nul(b.end_date), nul(b.note)]);
  return { leave_id: r.insertId };
});
del('/api/leaves/:id', async (c, req) => {
  const r = await c.q('DELETE FROM staff_leaves WHERE leave_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/staff-attendance', (c, req) => {
  const d = nul(req.query.date);
  return c.q(
    `SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position,
            a.status, a.arrival_time, a.note,
            (SELECT l.leave_type FROM staff_leaves l WHERE l.staff_id = s.staff_id AND ? BETWEEN l.start_date AND l.end_date LIMIT 1) AS leave_type,
            (SELECT l.end_date FROM staff_leaves l WHERE l.staff_id = s.staff_id AND ? BETWEEN l.start_date AND l.end_date LIMIT 1) AS leave_until,
            EXISTS (SELECT 1 FROM payroll pr WHERE pr.staff_id = s.staff_id AND pr.status <> 'draft' AND pr.period_month = DATE_FORMAT(?, '%Y-%m-01')) AS closed,
            fn_works_on(s.staff_id, ?) AS works, r.shift_code, r.shift_name, r.start_time AS shift_start, r.end_time AS shift_end, r.group_name AS shift_group
       FROM staff s JOIN positions p ON p.position_id = s.position_id
       LEFT JOIN staff_attendance a ON a.staff_id = s.staff_id AND a.work_date = ?
       LEFT JOIN v_roster r ON r.staff_id = s.staff_id AND r.work_date = ?
      WHERE s.hire_date <= ? AND (s.termination_date IS NULL OR s.termination_date >= ?)
      ORDER BY p.position_id, s.last_name, s.first_name`, [d, d, d, d, d, d, d, d]);
});
post('/api/staff-attendance/open', (c, req) => c.call('sp_open_staff_day', [nul(req.body.date)]).then((r) => r[0][0]));
post('/api/staff-attendance/mark-many', async (c, req) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 200) : [];
  const date = nul(req.body.date);
  const results = [];
  for (const it of items) {
    try {
      await c.call('sp_mark_staff', [intOrNull(it.staff_id), date, nul(it.status), it.status === 'absent' ? null : nul(it.arrival), nul(it.note)]);
      results.push({ staff_id: it.staff_id, ok: true });
    } catch (e) { results.push({ staff_id: it.staff_id, ok: false, error: e.sqlMessage || e.message }); }
  }
  return results;
});
get('/api/staff-attendance/month', async (c, req) => {
  const from = firstOfMonth(req.query.month);
  const staff = await c.q(
    `SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position, s.hire_date, s.termination_date
       FROM staff s JOIN positions p ON p.position_id = s.position_id
      WHERE s.hire_date <= LAST_DAY(?) AND (s.termination_date IS NULL OR s.termination_date >= ?)
      ORDER BY p.position_id, s.last_name, s.first_name`, [from, from]);
  const marks = await c.q(
    `SELECT staff_id, DATE_FORMAT(work_date, '%Y-%m-%d') AS d, status, arrival_time, note FROM staff_attendance
      WHERE work_date BETWEEN ? AND LAST_DAY(?)`, [from, from]);
  const leaves = await c.q(
    `SELECT staff_id, leave_type, start_date, end_date FROM staff_leaves WHERE start_date <= LAST_DAY(?) AND end_date >= ?`, [from, from]);
  const roster = await c.q(
    `SELECT staff_id, DATE_FORMAT(work_date, '%Y-%m-%d') AS d, shift_code, group_name FROM v_roster WHERE work_date BETWEEN ? AND LAST_DAY(?)`, [from, from]);
  return { staff, marks, leaves, roster };
});

get('/api/positions', (c) => c.q(
  `SELECT p.position_id, p.title, p.is_teaching, p.default_salary,
          (SELECT COUNT(*) FROM staff s WHERE s.position_id = p.position_id AND s.is_active = 1) AS staff_count
     FROM positions p ORDER BY p.position_id`));
post('/api/positions', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO positions (title, is_teaching, default_salary) VALUES (?, ?, ?)', [nul(b.title), b.is_teaching ? 1 : 0, nul(b.default_salary)]);
  return { position_id: r.insertId };
});
put('/api/positions/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE positions SET title = ?, is_teaching = ?, default_salary = ? WHERE position_id = ?', [nul(b.title), b.is_teaching ? 1 : 0, nul(b.default_salary), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/positions/:id', async (c, req) => {
  const r = await c.q('DELETE FROM positions WHERE position_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/payroll/months', (c) => c.q('SELECT * FROM v_payroll_summary ORDER BY period_month DESC'));
get('/api/payroll', (c, req) => c.q('SELECT * FROM v_payroll WHERE period_month = ? ORDER BY position, staff_name', [firstOfMonth(req.query.month)]));
post('/api/payroll/generate', (c, req) => c.call('sp_generate_payroll', [firstOfMonth(req.body.month)]).then((s) => s[0][0]));
post('/api/payroll/recalculate', (c, req) => c.call('sp_recalculate_payroll', [firstOfMonth(req.body.month)]).then((s) => s[0][0]));
put('/api/payroll/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE payroll SET bonus = ?, deduction = ?, note = ? WHERE payroll_id = ?',
    [nul(b.bonus) === null ? 0 : nul(b.bonus), nul(b.deduction) === null ? 0 : nul(b.deduction), nul(b.note), intOrNull(req.params.id)]);
  return { saved: true };
});
post('/api/payroll/approve', (c, req) => c.call('sp_approve_payroll', [firstOfMonth(req.body.month)]).then((s) => s[0][0]));
post('/api/payroll/:id/draft', async (c, req) => {
  await c.q(`UPDATE payroll SET status = 'draft' WHERE payroll_id = ? AND status = 'approved'`, [intOrNull(req.params.id)]);
  return { saved: true };
});
post('/api/payroll/pay', (c, req) => {
  const b = req.body || {};
  return c.call('sp_pay_payroll', [firstOfMonth(b.month), intOrNull(b.payroll_id), nul(b.paid_on)]).then((s) => s[0][0]);
});
get('/api/reports/payroll', async (c, req) => {
  const [rows, byPosition, total] = await c.call('sp_report_payroll', [firstOfMonth(req.query.month)]);
  return { rows, byPosition, total: total[0] || null };
});

get('/api/assignments', (c) => c.q(
  `SELECT gt.assignment_id, g.name AS group_name, CONCAT(s.last_name, ' ', s.first_name) AS teacher, gt.role, gt.start_date, gt.end_date
     FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id JOIN staff s ON s.staff_id = gt.staff_id
    ORDER BY gt.end_date IS NOT NULL, g.name, gt.role, gt.start_date`));

async function actingStaff(c, groupId) {
  if (c.role !== 'admin') return null;
  const r = await c.q(
    `SELECT staff_id FROM group_teachers WHERE group_id = ? AND end_date IS NULL ORDER BY role = 'lead' DESC, start_date LIMIT 1`, [groupId]);
  return r.length ? r[0].staff_id : null;
}

get('/api/attendance', async (c, req) => {
  const group = intOrNull(req.query.group);
  const date = nul(req.query.date);
  if (c.role === 'teacher') {
    return c.q(
      `SELECT mc.child_id, mc.child_name, a.status, a.arrival_time, a.departure_time, a.note
         FROM v_my_children mc
         LEFT JOIN v_my_attendance a ON a.child_name = mc.child_name AND a.group_name = mc.group_name AND a.attendance_date = ?
        WHERE mc.group_id = ? ORDER BY mc.child_name`, [date, group]);
  }
  return c.q(
    `SELECT e.child_id, CONCAT(ch.last_name, ' ', ch.first_name) AS child_name, a.status, a.arrival_time, a.departure_time, a.note,
            CONCAT(st.last_name, ' ', st.first_name) AS marked_by
       FROM enrollments e
       JOIN children ch ON ch.child_id = e.child_id
       LEFT JOIN attendance a ON a.enrollment_id = e.enrollment_id AND a.attendance_date = ?
       LEFT JOIN staff st ON st.staff_id = a.marked_by
      WHERE e.group_id = ? AND e.start_date <= ? AND (e.end_date IS NULL OR e.end_date >= ?)
      ORDER BY child_name`, [date, group, date, date]);
});

post('/api/attendance/open', async (c, req) => {
  const group = intOrNull(req.body.group_id);
  const staff = await actingStaff(c, group);
  const s = await c.call('sp_open_attendance_sheet', [group, nul(req.body.date), staff]);
  return s[0] || [];
});

post('/api/attendance/mark', async (c, req) => {
  const b = req.body || {};
  const child = intOrNull(b.child_id);
  let staff = null;
  if (c.role === 'admin') {
    const g = await c.q(
      `SELECT group_id FROM enrollments WHERE child_id = ? AND start_date <= ? AND (end_date IS NULL OR end_date >= ?) LIMIT 1`, [child, nul(b.date), nul(b.date)]);
    staff = g.length ? await actingStaff(c, g[0].group_id) : null;
  }
  const s = await c.call('sp_mark_attendance', [child, nul(b.date), nul(b.status), nul(b.arrival), nul(b.departure), nul(b.note), staff]);
  return s[0][0];
});

post('/api/attendance/mark-many', async (c, req) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 100) : [];
  const date = nul(req.body.date);
  const group = intOrNull(req.body.group_id);
  const staff = await actingStaff(c, group);
  const results = [];
  for (const it of items) {
    try {
      await c.call('sp_mark_attendance', [intOrNull(it.child_id), date, nul(it.status), nul(it.arrival), nul(it.departure), nul(it.note), staff]);
      results.push({ child_id: it.child_id, ok: true });
    } catch (e) {
      results.push({ child_id: it.child_id, ok: false, error: e.sqlMessage || e.message });
    }
  }
  return results;
});

get('/api/schedule', async (c, req) => {
  const group = intOrNull(req.query.group);
  if (c.role === 'teacher') {
    return c.q(
      `SELECT group_id, group_name, weekday, start_time, end_time, activity, category, teacher FROM v_my_schedule
        ${group ? 'WHERE group_id = ?' : ''} ORDER BY group_id, weekday, start_time`, group ? [group] : []);
  }
  return c.q(
    `SELECT s.schedule_id, s.group_id, g.name AS group_name, s.weekday, s.start_time, s.end_time, s.activity_id, a.name AS activity, a.category,
            s.staff_id, CONCAT(st.last_name, ' ', st.first_name) AS teacher
       FROM schedule s JOIN kg_groups g ON g.group_id = s.group_id JOIN activities a ON a.activity_id = s.activity_id
       LEFT JOIN staff st ON st.staff_id = s.staff_id
      ${group ? 'WHERE s.group_id = ?' : ''} ORDER BY g.group_id, s.weekday, s.start_time`, group ? [group] : []);
});

post('/api/schedule', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO schedule (group_id, weekday, start_time, end_time, activity_id, staff_id) VALUES (?, ?, ?, ?, ?, ?)',
    [intOrNull(b.group_id), intOrNull(b.weekday), nul(b.start_time), nul(b.end_time), intOrNull(b.activity_id), intOrNull(b.staff_id)]);
  return { schedule_id: r.insertId };
});

del('/api/schedule/:id', async (c, req) => {
  const r = await c.q('DELETE FROM schedule WHERE schedule_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/menu', async (c, req) => {
  const from = nul(req.query.from);
  const to = nul(req.query.to) || from;
  if (c.role === 'teacher') {
    return c.q(`SELECT menu_date, meal_type, dish, calories_kcal, allergens FROM v_today_menu ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snack', 'dinner')`);
  }
  return c.q(
    `SELECT m.menu_date, m.meal_type, d.dish_id, d.name AS dish, d.calories_kcal, d.portion_g,
            COALESCE(GROUP_CONCAT(al.name ORDER BY al.name SEPARATOR ', '), '') AS allergens
       FROM menu m JOIN dishes d ON d.dish_id = m.dish_id
       LEFT JOIN dish_allergens da ON da.dish_id = d.dish_id
       LEFT JOIN allergens al ON al.allergen_id = da.allergen_id
      WHERE m.menu_date BETWEEN ? AND ?
      GROUP BY m.menu_date, m.meal_type, d.dish_id, d.name, d.calories_kcal, d.portion_g
      ORDER BY m.menu_date, FIELD(m.meal_type, 'breakfast', 'lunch', 'snack', 'dinner'), d.name`, [from, to]);
});

post('/api/menu', async (c, req) => {
  const b = req.body || {};
  await c.q('INSERT INTO menu (menu_date, meal_type, dish_id) VALUES (?, ?, ?)', [nul(b.menu_date), nul(b.meal_type), intOrNull(b.dish_id)]);
  return { added: true };
});

del('/api/menu', async (c, req) => {
  const q = req.query;
  const r = await c.q('DELETE FROM menu WHERE menu_date = ? AND meal_type = ? AND dish_id = ?', [nul(q.menu_date), nul(q.meal_type), intOrNull(q.dish_id)]);
  return { deleted: r.affectedRows };
});

get('/api/menu/conflicts', (c) => c.q(
  `SELECT meal_type, dish, allergen, severity, group_name, child_name FROM v_today_menu_conflicts
    ORDER BY FIELD(meal_type, 'breakfast', 'lunch', 'snack', 'dinner'), dish, group_name, child_name`));

get('/api/allergy-alerts', (c) => c.role === 'teacher'
  ? c.q(`SELECT group_name, child_id, child_name, allergen, severity, reaction FROM v_my_allergy_alerts ORDER BY FIELD(severity, 'severe', 'moderate', 'mild'), child_name`)
  : c.q(`SELECT group_name, child_id, child_name, allergen, severity, reaction FROM v_allergy_alerts ORDER BY FIELD(severity, 'severe', 'moderate', 'mild'), group_name, child_name`));

get('/api/medical/:id', async (c, req) => {
  const [rec, allergies, vaccinations] = await c.call('sp_medical_card', [intOrNull(req.params.id)]);
  return { record: rec[0] || null, allergies, vaccinations };
});

put('/api/medical/:id', async (c, req) => {
  const b = req.body || {};
  await c.q(
    `INSERT INTO medical_records
       (child_id, blood_type, chronic_conditions, regular_medication, special_needs, doctor_name, doctor_phone, insurance_number, last_checkup_date, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE blood_type = VALUES(blood_type), chronic_conditions = VALUES(chronic_conditions),
       regular_medication = VALUES(regular_medication), special_needs = VALUES(special_needs), doctor_name = VALUES(doctor_name),
       doctor_phone = VALUES(doctor_phone), insurance_number = VALUES(insurance_number), last_checkup_date = VALUES(last_checkup_date), notes = VALUES(notes)`,
    [intOrNull(req.params.id), nul(b.blood_type), nul(b.chronic_conditions), nul(b.regular_medication), nul(b.special_needs),
      nul(b.doctor_name), nul(b.doctor_phone), nul(b.insurance_number), nul(b.last_checkup_date), nul(b.notes)]);
  return { saved: true };
});

post('/api/medical/:id/allergies', async (c, req) => {
  const b = req.body || {};
  await c.q(
    `INSERT INTO child_allergies (child_id, allergen_id, severity, reaction) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE severity = VALUES(severity), reaction = VALUES(reaction)`,
    [intOrNull(req.params.id), intOrNull(b.allergen_id), nul(b.severity), nul(b.reaction)]);
  return { saved: true };
});

del('/api/medical/:id/allergies/:aid', async (c, req) => {
  const r = await c.q('DELETE FROM child_allergies WHERE child_id = ? AND allergen_id = ?', [intOrNull(req.params.id), intOrNull(req.params.aid)]);
  return { deleted: r.affectedRows };
});

post('/api/medical/:id/vaccinations', async (c, req) => {
  const b = req.body || {};
  await c.q('INSERT INTO vaccinations (child_id, vaccine_name, vaccination_date, next_due_date) VALUES (?, ?, ?, ?)',
    [intOrNull(req.params.id), nul(b.vaccine_name), nul(b.vaccination_date), nul(b.next_due_date)]);
  return { saved: true };
});

get('/api/charges/months', (c) => c.q('SELECT DATE_FORMAT(period_month, \'%Y-%m\') AS month FROM charges GROUP BY period_month ORDER BY period_month DESC'));

get('/api/charges', (c, req) => {
  const month = firstOfMonth(req.query.month);
  return c.q(
    `SELECT cs.charge_id, cs.child_id, b.child_name, b.current_group AS group_name, cs.period_month,
            cs.base_amount, cs.discount_amount, cs.benefit, cs.services_amount, cs.services, cs.amount, cs.paid_amount, cs.balance,
            cs.payment_status, cs.due_date, cs.is_overdue
       FROM v_charge_status cs JOIN v_children_basic b ON b.child_id = cs.child_id
      ${month ? 'WHERE cs.period_month = ?' : ''}
      ORDER BY cs.period_month DESC, b.child_name`, month ? [month] : []);
});

get('/api/charges/:id/payers', async (c, req) => {
  const id = intOrNull(req.params.id);
  if (c.role === 'admin') {
    return c.q(
      `SELECT p.parent_id, CONCAT(p.last_name, ' ', p.first_name) AS name, cp.relationship, cp.is_primary_contact
         FROM charges ch JOIN child_parent cp ON cp.child_id = ch.child_id JOIN parents p ON p.parent_id = cp.parent_id
        WHERE ch.charge_id = ? ORDER BY cp.is_primary_contact DESC, p.last_name`, [id]);
  }
  return c.q(
    `SELECT d.contact_parent_id AS parent_id, d.contact_parent AS name, 'primary contact' AS relationship, 1 AS is_primary_contact
       FROM charges ch JOIN v_debtors d ON d.child_id = ch.child_id WHERE ch.charge_id = ?`, [id]);
});

get('/api/payments', (c, req) => {
  const month = firstOfMonth(req.query.month);
  const admin = c.role === 'admin';
  return c.q(
    `SELECT p.payment_id, p.charge_id, ch.child_id, b.child_name, ch.period_month, p.amount, p.payment_date, p.method, p.receipt_no,
            p.status, p.cancel_reason, p.parent_id, p.received_by
            ${admin ? ", CONCAT(pa.last_name, ' ', pa.first_name) AS payer, CONCAT(st.last_name, ' ', st.first_name) AS received_by_name" : ''}
       FROM payments p
       JOIN charges ch ON ch.charge_id = p.charge_id
       JOIN v_children_basic b ON b.child_id = ch.child_id
       ${admin ? 'JOIN parents pa ON pa.parent_id = p.parent_id JOIN staff st ON st.staff_id = p.received_by' : ''}
      ${month ? 'WHERE ch.period_month = ?' : ''}
      ORDER BY p.payment_id DESC LIMIT 300`, month ? [month] : []);
});

post('/api/charges/generate', (c, req) =>
  c.call('sp_generate_monthly_charges', [firstOfMonth(req.body.month)]).then((s) => s[0][0]));
post('/api/charges/recalculate', async (c, req) => {
  const [summary, rows] = await c.call('sp_recalculate_charges', [firstOfMonth(req.body.month)]);
  return { summary: summary[0], rows };
});

post('/api/payments', async (c, req) => {
  const b = req.body || {};
  let staff = null;
  if (c.role === 'admin') {
    const r = await c.q('SELECT staff_id FROM staff WHERE position_id = 8 AND is_active = 1 ORDER BY staff_id LIMIT 1');
    staff = r.length ? r[0].staff_id : 1;
  }
  const s = await c.call('sp_register_payment', [intOrNull(b.charge_id), intOrNull(b.parent_id), nul(b.amount), nul(b.method), nul(b.receipt_no), staff]);
  return s[0][0];
});

post('/api/payments/:id/cancel', (c, req) =>
  c.call('sp_cancel_payment', [intOrNull(req.params.id), nul(req.body.reason)]).then((s) => s[0][0]));

get('/api/debtors', async (c, req) => {
  const s = await c.call('sp_report_debtors', [intOrNull(req.query.group)]);
  return { rows: s[0], totals: s[1][0] };
});

get('/api/reports/attendance', async (c, req) => {
  const s = await c.call('sp_report_attendance', [intOrNull(req.query.group), nul(req.query.from), nul(req.query.to)]);
  return { byChild: s[0], byGroup: s[1] };
});

get('/api/reports/attendance-monthly', (c) => c.q('SELECT group_id, group_name, month, children, records, present, sick, excused, unexcused, attendance_pct FROM v_attendance_monthly ORDER BY month, group_name'));

get('/api/children/:id/edit', async (c, req) => {
  const id = intOrNull(req.params.id);
  const [child] = await c.q(
    `SELECT child_id, last_name, first_name, middle_name, DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth_date, gender, address,
            fee_plan_id, status, DATE_FORMAT(registered_on, '%Y-%m-%d') AS registered_on,
            NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.child_id = children.child_id)
              AND NOT EXISTS (SELECT 1 FROM charges ch WHERE ch.child_id = children.child_id) AS can_delete
       FROM children WHERE child_id = ?`, [id]);
  const parents = await c.q(
    `SELECT p.parent_id, p.last_name, p.first_name, p.middle_name, p.phone, p.email, p.address, p.workplace,
            cp.relationship, cp.is_primary_contact, cp.can_pick_up,
            (SELECT COUNT(*) FROM child_parent x WHERE x.parent_id = p.parent_id) AS children_count
       FROM child_parent cp JOIN parents p ON p.parent_id = cp.parent_id
      WHERE cp.child_id = ? ORDER BY cp.is_primary_contact DESC, p.last_name`, [id]);
  return { child: child || null, parents };
});

put('/api/children/:id', (c, req) => {
  const b = req.body || {};
  return c.call('sp_update_child', [intOrNull(req.params.id), nul(b.last_name), nul(b.first_name), nul(b.middle_name), nul(b.birth_date),
    nul(b.gender), nul(b.address), intOrNull(b.fee_plan_id), nul(b.status) || 'active', nul(b.registered_on)]).then((s) => s[0][0]);
});
del('/api/children/:id', (c, req) => c.call('sp_delete_child', [intOrNull(req.params.id)]).then((s) => s[0][0]));

put('/api/parents/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE parents SET last_name = ?, first_name = ?, middle_name = ?, phone = ?, email = ?, address = ?, workplace = ? WHERE parent_id = ?',
    [nul(b.last_name), nul(b.first_name), nul(b.middle_name), nul(b.phone), nul(b.email), nul(b.address), nul(b.workplace), intOrNull(req.params.id)]);
  return { saved: true };
});
put('/api/children/:id/parents/:pid', (c, req) => {
  const b = req.body || {};
  return c.call('sp_set_child_parent', [intOrNull(req.params.id), intOrNull(req.params.pid), nul(b.relationship),
    b.is_primary_contact ? 1 : 0, b.can_pick_up ? 1 : 0]).then((s) => s[0][0]);
});
del('/api/children/:id/parents/:pid', (c, req) =>
  c.call('sp_unlink_parent', [intOrNull(req.params.id), intOrNull(req.params.pid)]).then((s) => s[0][0]));

get('/api/children/:id/benefits', (c, req) => c.q('SELECT * FROM v_child_benefits WHERE child_id = ? ORDER BY valid_from DESC', [intOrNull(req.params.id)]));
post('/api/children/:id/benefits', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO child_benefits (child_id, benefit_id, valid_from, valid_to, basis) VALUES (?, ?, ?, ?, ?)',
    [intOrNull(req.params.id), intOrNull(b.benefit_id), nul(b.valid_from), nul(b.valid_to), nul(b.basis)]);
  return { child_benefit_id: r.insertId };
});
put('/api/child-benefits/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE child_benefits SET valid_from = ?, valid_to = ?, basis = ? WHERE child_benefit_id = ?',
    [nul(b.valid_from), nul(b.valid_to), nul(b.basis), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/child-benefits/:id', async (c, req) => {
  const r = await c.q('DELETE FROM child_benefits WHERE child_benefit_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});
post('/api/benefits', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO benefits (name, kind, value, description) VALUES (?, ?, ?, ?)', [nul(b.name), nul(b.kind), nul(b.value), nul(b.description)]);
  return { benefit_id: r.insertId };
});
put('/api/benefits/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE benefits SET name = ?, kind = ?, value = ?, description = ? WHERE benefit_id = ?',
    [nul(b.name), nul(b.kind), nul(b.value), nul(b.description), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/benefits/:id', async (c, req) => {
  const r = await c.q('DELETE FROM benefits WHERE benefit_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});
get('/api/child-benefits', (c) => c.q('SELECT * FROM v_child_benefits ORDER BY is_current DESC, child_name, valid_from DESC'));

get('/api/children/:id/documents', (c, req) => c.q('SELECT * FROM v_child_documents WHERE child_id = ? ORDER BY is_required DESC, doc_type_id', [intOrNull(req.params.id)]));
put('/api/children/:id/documents/:typeId', async (c, req) => {
  const b = req.body || {};
  const size = intOrNull(b.file_size_kb);
  await c.q(
    `INSERT INTO child_documents (child_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURDATE()), ?)
     ON DUPLICATE KEY UPDATE doc_number = VALUES(doc_number), issued_on = VALUES(issued_on), valid_until = VALUES(valid_until),
       file_name = COALESCE(VALUES(file_name), file_name), file_size_kb = COALESCE(VALUES(file_size_kb), file_size_kb),
       received_on = VALUES(received_on), note = VALUES(note)`,
    [intOrNull(req.params.id), intOrNull(req.params.typeId), nul(b.doc_number), nul(b.issued_on), nul(b.valid_until),
      nul(b.file_name), size, nul(b.received_on), nul(b.note)]);
  return { saved: true };
});
del('/api/children/:id/documents/:typeId', async (c, req) => {
  const r = await c.q('DELETE FROM child_documents WHERE child_id = ? AND doc_type_id = ?', [intOrNull(req.params.id), intOrNull(req.params.typeId)]);
  return { deleted: r.affectedRows };
});
get('/api/documents/summary', (c) => c.q('SELECT * FROM v_child_documents_summary ORDER BY required_ok - required_total, child_name'));
post('/api/document-types', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO document_types (name, is_required, has_expiry, note) VALUES (?, ?, ?, ?)',
    [nul(b.name), b.is_required ? 1 : 0, b.has_expiry ? 1 : 0, nul(b.note)]);
  return { doc_type_id: r.insertId };
});
put('/api/document-types/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE document_types SET name = ?, is_required = ?, has_expiry = ?, note = ? WHERE doc_type_id = ?',
    [nul(b.name), b.is_required ? 1 : 0, b.has_expiry ? 1 : 0, nul(b.note), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/document-types/:id', async (c, req) => {
  const r = await c.q('DELETE FROM document_types WHERE doc_type_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/roster', async (c, req) => {
  const from = nul(req.query.from);
  const to = nul(req.query.to) || from;
  const staff = await c.q(
    `SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS staff_name, p.title AS position, p.is_teaching, s.hire_date, s.termination_date,
            (SELECT GROUP_CONCAT(g.name ORDER BY g.group_id SEPARATOR ', ') FROM group_teachers gt JOIN kg_groups g ON g.group_id = gt.group_id
              WHERE gt.staff_id = s.staff_id AND gt.end_date IS NULL) AS own_groups
       FROM staff s JOIN positions p ON p.position_id = s.position_id
      WHERE s.hire_date <= ? AND (s.termination_date IS NULL OR s.termination_date >= ?)
      ORDER BY p.position_id, s.last_name, s.first_name`, [to, from]);
  const rows = await c.q(
    `SELECT roster_id, DATE_FORMAT(work_date, '%Y-%m-%d') AS d, staff_id, shift_id, shift_code, shift_name, start_time, end_time, group_id, group_name, note
       FROM v_roster WHERE work_date BETWEEN ? AND ?`, [from, to]);
  const leaves = await c.q('SELECT staff_id, leave_type, start_date, end_date FROM staff_leaves WHERE start_date <= ? AND end_date >= ?', [to, from]);
  return { staff, rows, leaves };
});
post('/api/roster/assign', (c, req) => {
  const b = req.body || {};
  return c.call('sp_assign_roster', [intOrNull(b.staff_id), intOrNull(b.group_id), intOrNull(b.shift_id), nul(b.from), nul(b.to), nul(b.pattern) || 'weekdays'])
    .then((s) => s[0][0]);
});
post('/api/roster/clear', (c, req) => {
  const b = req.body || {};
  return c.call('sp_clear_roster', [intOrNull(b.staff_id), nul(b.from), nul(b.to)]).then((s) => s[0][0]);
});
post('/api/roster/copy-week', (c, req) => c.call('sp_copy_roster_week', [nul(req.body.from_week), nul(req.body.to_week)]).then((s) => s[0][0]));
put('/api/roster/day', async (c, req) => {
  const b = req.body || {};
  if (!intOrNull(b.shift_id)) {
    const r = await c.q('DELETE FROM staff_roster WHERE staff_id = ? AND work_date = ?', [intOrNull(b.staff_id), nul(b.date)]);
    return { deleted: r.affectedRows };
  }
  await c.q(
    `INSERT INTO staff_roster (staff_id, work_date, shift_id, group_id) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE shift_id = VALUES(shift_id), group_id = VALUES(group_id)`,
    [intOrNull(b.staff_id), nul(b.date), intOrNull(b.shift_id), intOrNull(b.group_id)]);
  return { saved: true };
});
get('/api/roster/coverage', (c, req) => c.call('sp_roster_coverage', [nul(req.query.date)]).then((s) => s[0]));
get('/api/my-roster', (c, req) => c.q('SELECT * FROM v_my_roster WHERE work_date BETWEEN ? AND ? ORDER BY work_date', [nul(req.query.from), nul(req.query.to)]));
post('/api/shifts', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO work_shifts (code, name, start_time, end_time) VALUES (?, ?, ?, ?)', [nul(b.code), nul(b.name), nul(b.start_time), nul(b.end_time)]);
  return { shift_id: r.insertId };
});
put('/api/shifts/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE work_shifts SET code = ?, name = ?, start_time = ?, end_time = ? WHERE shift_id = ?',
    [nul(b.code), nul(b.name), nul(b.start_time), nul(b.end_time), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/shifts/:id', async (c, req) => {
  const r = await c.q('DELETE FROM work_shifts WHERE shift_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/reports/staffing', async (c, req) => {
  const [rows, people, asOf] = await c.call('sp_report_staffing', [nul(req.query.date)]);
  return { rows, people, asOf: asOf[0].as_of };
});
put('/api/staffing', async (c, req) => {
  const b = req.body || {};
  await c.q(
    `INSERT INTO staffing_plan (position_id, effective_from, units, salary, order_no) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE units = VALUES(units), salary = VALUES(salary), order_no = VALUES(order_no)`,
    [intOrNull(b.position_id), nul(b.effective_from), nul(b.units), nul(b.salary), nul(b.order_no)]);
  return { saved: true };
});

get('/api/reports/annual', async (c, req) => {
  const year = intOrNull(req.query.year);
  if (c.role === 'teacher' || c.role === 'nurse' || c.role === 'cook' || c.role === 'methodist') {
    const items = await c.q(
      `SELECT * FROM v_annual_plan WHERE start_date BETWEEN MAKEDATE(?, 1) + INTERVAL 8 MONTH AND MAKEDATE(? + 1, 1) + INTERVAL 8 MONTH - INTERVAL 1 DAY
        ORDER BY start_date, plan_item_id`, [year, year]);
    return { items, months: null };
  }
  const [items, months] = await c.call('sp_report_annual', [year]);
  return { items, months };
});
const planArgs = (b) => [nul(b.start_date), nul(b.end_date) || nul(b.start_date), nul(b.category), nul(b.title), nul(b.description),
  intOrNull(b.group_id), intOrNull(b.responsible_id), nul(b.status) || 'planned', nul(b.result_note)];
post('/api/annual-plan', async (c, req) => {
  const r = await c.q(
    `INSERT INTO annual_plan (start_date, end_date, category, title, description, group_id, responsible_id, status, result_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, planArgs(req.body || {}));
  return { plan_item_id: r.insertId };
});
put('/api/annual-plan/:id', async (c, req) => {
  await c.q(
    `UPDATE annual_plan SET start_date = ?, end_date = ?, category = ?, title = ?, description = ?, group_id = ?, responsible_id = ?,
            status = ?, result_note = ? WHERE plan_item_id = ?`, [...planArgs(req.body || {}), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/annual-plan/:id', async (c, req) => {
  const r = await c.q('DELETE FROM annual_plan WHERE plan_item_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/reports/food-weekly', async (c, req) => {
  const [days, products, meals, totals, noNorms, purchase] = await c.call('sp_food_weekly_report', [nul(req.query.date)]);
  return { days, products, meals, totals: totals[0], noNorms, purchase };
});

get('/api/products', (c) => c.q(
  `SELECT p.product_id, p.name, p.unit, p.price, p.category_id, pc.name AS category, pc.deliveries_per_week AS deliveries, pc.sort_order,
          (SELECT COUNT(*) FROM dish_ingredients di WHERE di.product_id = p.product_id) AS dishes
     FROM products p JOIN product_categories pc ON pc.category_id = p.category_id ORDER BY pc.sort_order, p.name`));
post('/api/products', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO products (name, unit, price, category_id) VALUES (?, ?, ?, ?)',
    [nul(b.name), nul(b.unit) || 'kg', nul(b.price) === null ? 0 : nul(b.price), intOrNull(b.category_id) || 9]);
  return { product_id: r.insertId };
});
put('/api/products/:id', async (c, req) => {
  const b = req.body || {};
  const id = intOrNull(req.params.id);
  if (c.role === 'accountant') await c.q('UPDATE products SET price = ? WHERE product_id = ?', [nul(b.price), id]);
  else if (c.role === 'cook') await c.q('UPDATE products SET name = ?, unit = ?, category_id = ? WHERE product_id = ?', [nul(b.name), nul(b.unit), intOrNull(b.category_id), id]);
  else await c.q('UPDATE products SET name = ?, unit = ?, price = ?, category_id = ? WHERE product_id = ?', [nul(b.name), nul(b.unit), nul(b.price), intOrNull(b.category_id), id]);
  return { saved: true };
});
del('/api/products/:id', async (c, req) => {
  const r = await c.q('DELETE FROM products WHERE product_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});
get('/api/dish-ingredients', (c) => c.q(
  `SELECT di.dish_id, di.product_id, p.name AS product, p.unit, di.qty_per_portion,
          ROUND(di.qty_per_portion / p.base_per_unit * p.price, 2) AS cost_per_portion
     FROM dish_ingredients di JOIN products p ON p.product_id = di.product_id ORDER BY di.dish_id, p.name`));
put('/api/dishes/:id/ingredients/:pid', async (c, req) => {
  await c.q(
    `INSERT INTO dish_ingredients (dish_id, product_id, qty_per_portion) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE qty_per_portion = VALUES(qty_per_portion)`,
    [intOrNull(req.params.id), intOrNull(req.params.pid), nul((req.body || {}).qty)]);
  return { saved: true };
});
del('/api/dishes/:id/ingredients/:pid', async (c, req) => {
  const r = await c.q('DELETE FROM dish_ingredients WHERE dish_id = ? AND product_id = ?', [intOrNull(req.params.id), intOrNull(req.params.pid)]);
  return { deleted: r.affectedRows };
});

get('/api/services', (c) => c.q(
  `SELECT s.service_id, s.name, s.category, s.billing, s.price, s.description, s.is_active,
          (SELECT COUNT(*) FROM v_child_services v WHERE v.service_id = s.service_id AND v.is_current = 1) AS children_now
     FROM extra_services s ORDER BY s.is_active DESC, s.category, s.name`));
get('/api/child-services', (c) => c.q('SELECT * FROM v_child_services ORDER BY is_current DESC, child_name, start_date DESC'));
get('/api/children/:id/services', (c, req) => c.q('SELECT * FROM v_child_services WHERE child_id = ? ORDER BY is_current DESC, start_date DESC', [intOrNull(req.params.id)]));
post('/api/children/:id/services', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO child_services (child_id, service_id, start_date, end_date, note) VALUES (?, ?, ?, ?, ?)',
    [intOrNull(req.params.id), intOrNull(b.service_id), nul(b.start_date), nul(b.end_date), nul(b.note)]);
  return { child_service_id: r.insertId };
});
put('/api/child-services/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE child_services SET start_date = ?, end_date = ?, note = ? WHERE child_service_id = ?',
    [nul(b.start_date), nul(b.end_date), nul(b.note), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/child-services/:id', async (c, req) => {
  const r = await c.q('DELETE FROM child_services WHERE child_service_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});

get('/api/staff/:id/documents', (c, req) => c.q('SELECT * FROM v_staff_documents WHERE staff_id = ? ORDER BY is_required DESC, doc_type_id', [intOrNull(req.params.id)]));
put('/api/staff/:id/documents/:typeId', async (c, req) => {
  const b = req.body || {};
  await c.q(
    `INSERT INTO staff_documents (staff_id, doc_type_id, doc_number, issued_on, valid_until, file_name, file_size_kb, received_on, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURDATE()), ?)
     ON DUPLICATE KEY UPDATE doc_number = VALUES(doc_number), issued_on = VALUES(issued_on), valid_until = VALUES(valid_until),
       file_name = COALESCE(VALUES(file_name), file_name), file_size_kb = COALESCE(VALUES(file_size_kb), file_size_kb),
       received_on = VALUES(received_on), note = VALUES(note)`,
    [intOrNull(req.params.id), intOrNull(req.params.typeId), nul(b.doc_number), nul(b.issued_on), nul(b.valid_until),
      nul(b.file_name), intOrNull(b.file_size_kb), nul(b.received_on), nul(b.note)]);
  return { saved: true };
});
del('/api/staff/:id/documents/:typeId', async (c, req) => {
  const r = await c.q('DELETE FROM staff_documents WHERE staff_id = ? AND doc_type_id = ?', [intOrNull(req.params.id), intOrNull(req.params.typeId)]);
  return { deleted: r.affectedRows };
});
get('/api/documents/matrix', async (c, req) => {
  const staff = req.query.owner === 'staff';
  const types = await c.q('SELECT doc_type_id, name, is_required, has_expiry FROM document_types WHERE applies_to = ? ORDER BY is_required DESC, doc_type_id', [staff ? 'staff' : 'child']);
  const rows = staff
    ? await c.q(`SELECT d.staff_id AS id, d.staff_name AS name, d.position AS sub, d.doc_type_id, d.doc_status, d.valid_until, d.file_name
                   FROM v_staff_documents d JOIN staff s ON s.staff_id = d.staff_id WHERE s.is_active = 1 ORDER BY d.staff_name`)
    : await c.q(`SELECT d.child_id AS id, d.child_name AS name, cc.current_group AS sub, d.doc_type_id, d.doc_status, d.valid_until, d.file_name
                   FROM v_child_documents d JOIN v_child_card cc ON cc.child_id = d.child_id WHERE cc.status = 'active' ORDER BY cc.current_group, d.child_name`);
  const people = new Map();
  for (const r of rows) {
    if (!people.has(r.id)) people.set(r.id, { id: r.id, name: r.name, sub: r.sub, docs: {} });
    people.get(r.id).docs[r.doc_type_id] = { status: r.doc_status, valid_until: r.valid_until, file_name: r.file_name };
  }
  return { types, people: [...people.values()] };
});
get('/api/documents/expiring', (c) => c.q('SELECT * FROM v_documents_expiring ORDER BY valid_until, owner_name'));
get('/api/documents/staff-summary', (c) => c.q('SELECT * FROM v_staff_documents_summary ORDER BY required_ok - required_total, staff_name'));

get('/api/attendance/month', async (c, req) => {
  const group = intOrNull(req.query.group);
  const from = firstOfMonth(req.query.month);
  if (c.role === 'teacher') {
    const children = await c.q(
      `SELECT child_id, child_name, GREATEST(enrolled_since, ?) AS d_from, LAST_DAY(?) AS d_to FROM v_my_children WHERE group_id = ? ORDER BY child_name`,
      [from, from, group]);
    const marks = await c.q(
      `SELECT child_id, DATE_FORMAT(attendance_date, '%Y-%m-%d') AS d, status, TIME_FORMAT(arrival_time, '%H:%i') AS arrival, TIME_FORMAT(departure_time, '%H:%i') AS departure, note FROM v_my_attendance
        WHERE group_id = ? AND attendance_date BETWEEN ? AND LAST_DAY(?)`, [group, from, from]);
    return { month: from, children, marks };
  }
  const children = await c.q(
    `SELECT e.child_id, CONCAT(ch.last_name, ' ', ch.first_name) AS child_name,
            GREATEST(e.start_date, ?) AS d_from, LEAST(COALESCE(e.end_date, '9999-12-31'), LAST_DAY(?)) AS d_to
       FROM enrollments e JOIN children ch ON ch.child_id = e.child_id
      WHERE e.group_id = ? AND e.start_date <= LAST_DAY(?) AND COALESCE(e.end_date, '9999-12-31') >= ?
      ORDER BY child_name`, [from, from, group, from, from]);
  const marks = await c.q(
    `SELECT e.child_id, DATE_FORMAT(a.attendance_date, '%Y-%m-%d') AS d, a.status,
            TIME_FORMAT(a.arrival_time, '%H:%i') AS arrival, TIME_FORMAT(a.departure_time, '%H:%i') AS departure, a.note
       FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id
      WHERE e.group_id = ? AND a.attendance_date BETWEEN ? AND LAST_DAY(?)`, [group, from, from]);
  return { month: from, children, marks };
});
post('/api/attendance/cells', async (c, req) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 500) : [];
  const group = intOrNull(req.body.group_id);
  const staff = await actingStaff(c, group);
  const results = [];
  for (const it of items) {
    try {
      const present = it.status === 'present';
      await c.call('sp_mark_attendance', [intOrNull(it.child_id), nul(it.date), nul(it.status),
        present ? nul(it.arrival) : null, present ? nul(it.departure) : null, nul(it.note), staff]);
      results.push({ child_id: it.child_id, date: it.date, ok: true });
    } catch (e) { results.push({ child_id: it.child_id, date: it.date, ok: false, error: e.sqlMessage || e.message }); }
  }
  return results;
});
post('/api/staff-attendance/cells', async (c, req) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 500) : [];
  const results = [];
  for (const it of items) {
    try {
      if (it.status === 'clear') await c.q('DELETE FROM staff_attendance WHERE staff_id = ? AND work_date = ?', [intOrNull(it.staff_id), nul(it.date)]);
      else await c.call('sp_mark_staff', [intOrNull(it.staff_id), nul(it.date), nul(it.status), null, nul(it.note)]);
      results.push({ staff_id: it.staff_id, date: it.date, ok: true });
    } catch (e) { results.push({ staff_id: it.staff_id, date: it.date, ok: false, error: e.sqlMessage || e.message }); }
  }
  return results;
});

post('/api/annual-plan/copy', (c, req) => c.call('sp_copy_annual_plan', [intOrNull(req.body.from_year), intOrNull(req.body.to_year), req.body.replace ? 1 : 0]).then((s) => s[0][0]));
post('/api/annual-plan/bulk', async (c, req) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 200) : [];
  const results = [];
  for (const it of items) {
    try {
      const r = await c.q(
        `INSERT INTO annual_plan (start_date, end_date, category, title, description, group_id, responsible_id, status, result_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, planArgs(it));
      results.push({ ok: true, plan_item_id: r.insertId });
    } catch (e) { results.push({ ok: false, title: it.title, error: e.sqlMessage || e.message }); }
  }
  return results;
});
post('/api/menu/copy-week', (c, req) => c.call('sp_copy_menu_week', [nul(req.body.from), nul(req.body.to)]).then((s) => s[0][0]));
post('/api/schedule/copy', (c, req) => {
  const b = req.body || {};
  return c.call('sp_copy_schedule', [intOrNull(b.from_group), intOrNull(b.from_weekday), intOrNull(b.to_group), intOrNull(b.to_weekday)]).then((s) => s[0][0]);
});
put('/api/schedule/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE schedule SET weekday = ?, start_time = ?, end_time = ?, activity_id = ?, staff_id = ? WHERE schedule_id = ?',
    [intOrNull(b.weekday), nul(b.start_time), nul(b.end_time), intOrNull(b.activity_id), intOrNull(b.staff_id), intOrNull(req.params.id)]);
  return { saved: true };
});
put('/api/vaccinations/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE vaccinations SET vaccine_name = ?, vaccination_date = ?, next_due_date = ? WHERE vaccination_id = ?',
    [nul(b.vaccine_name), nul(b.vaccination_date), nul(b.next_due_date), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/vaccinations/:id', async (c, req) => {
  const r = await c.q('DELETE FROM vaccinations WHERE vaccination_id = ?', [intOrNull(req.params.id)]);
  return { deleted: r.affectedRows };
});
put('/api/leaves/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE staff_leaves SET leave_type = ?, start_date = ?, end_date = ?, note = ? WHERE leave_id = ?',
    [nul(b.leave_type), nul(b.start_date), nul(b.end_date), nul(b.note), intOrNull(req.params.id)]);
  return { saved: true };
});

const saveDish = (c, id, b) => c.withConn(async (x) => {
  await x.q('START TRANSACTION');
  try {
    let dishId = id;
    const vals = [nul(b.name), intOrNull(b.calories_kcal), intOrNull(b.portion_g)];
    if (dishId) await x.q('UPDATE dishes SET name = ?, calories_kcal = ?, portion_g = ? WHERE dish_id = ?', [...vals, dishId]);
    else dishId = (await x.q('INSERT INTO dishes (name, calories_kcal, portion_g) VALUES (?, ?, ?)', vals)).insertId;
    if (Array.isArray(b.allergens)) {
      await x.q('DELETE FROM dish_allergens WHERE dish_id = ?', [dishId]);
      for (const a of b.allergens.slice(0, 30)) await x.q('INSERT INTO dish_allergens (dish_id, allergen_id) VALUES (?, ?)', [dishId, intOrNull(a)]);
    }
    await x.q('COMMIT');
    return { dish_id: dishId };
  } catch (e) { await x.q('ROLLBACK').catch(() => {}); throw e; }
});
post('/api/dishes', (c, req) => saveDish(c, null, req.body || {}));
put('/api/dishes/:id', (c, req) => saveDish(c, intOrNull(req.params.id), req.body || {}));
del('/api/dishes/:id', async (c, req) => {
  try {
    const r = await c.q('DELETE FROM dishes WHERE dish_id = ?', [intOrNull(req.params.id)]);
    return { deleted: r.affectedRows };
  } catch (e) {
    if (e.errno === 1217 || e.errno === 1451) throw new HttpError(409, 'IN_USE', 'In use: dishes');
    throw e;
  }
});

post('/api/allergens', async (c, req) => {
  const r = await c.q('INSERT INTO allergens (name) VALUES (?)', [nul(req.body && req.body.name)]);
  return { id: r.insertId };
});
put('/api/allergens/:id', async (c, req) => {
  await c.q('UPDATE allergens SET name = ? WHERE allergen_id = ?', [nul(req.body && req.body.name), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/allergens/:id', async (c, req) => {
  try {
    const r = await c.q('DELETE FROM allergens WHERE allergen_id = ?', [intOrNull(req.params.id)]);
    return { deleted: r.affectedRows };
  } catch (e) {
    if (e.errno === 1217 || e.errno === 1451) throw new HttpError(409, 'IN_USE', 'In use: allergens');
    throw e;
  }
});

const DICTS = {
  groups:         { table: 'kg_groups',      pk: 'group_id',     cols: ['name', 'min_age_years', 'max_age_years', 'capacity', 'room', 'is_active'], order: 'group_id' },
  fee_plans:      { table: 'fee_plans',      pk: 'fee_plan_id',  cols: ['name', 'monthly_fee', 'description', 'day_end', 'includes_snack', 'includes_dinner'], order: 'monthly_fee DESC' },
  services:       { table: 'extra_services', pk: 'service_id',   cols: ['name', 'category', 'billing', 'price', 'description', 'is_active'], order: 'is_active DESC, category, name' },
  benefits:       { table: 'benefits',       pk: 'benefit_id',   cols: ['name', 'kind', 'value', 'description'], order: 'benefit_id' },
  positions:      { table: 'positions',      pk: 'position_id',  cols: ['title', 'is_teaching', 'default_salary'], order: 'position_id' },
  activities:     { table: 'activities',     pk: 'activity_id',  cols: ['name', 'category'], order: 'category, name' },
  dishes:         { table: 'dishes',         pk: 'dish_id',      cols: ['name', 'calories_kcal', 'portion_g'], order: 'name' },
  allergens:      { table: 'allergens',      pk: 'allergen_id',  cols: ['name'], order: 'name' },
  document_types: { table: 'document_types', pk: 'doc_type_id',  cols: ['name', 'applies_to', 'is_required', 'has_expiry', 'note'], order: 'applies_to, doc_type_id' },
  shifts:         { table: 'work_shifts',    pk: 'shift_id',     cols: ['code', 'name', 'start_time', 'end_time'], order: 'start_time' },
  products:       { table: 'products',       pk: 'product_id',   cols: ['name', 'unit', 'price', 'category_id'], order: 'name' },
  product_categories: { table: 'product_categories', pk: 'category_id', cols: ['name', 'deliveries_per_week', 'sort_order', 'note'], order: 'sort_order, name' },
};
const dictOf = (name) => { const d = DICTS[name]; if (!d) throw new HttpError(404, 'NOT_FOUND', 'No such dictionary'); return d; };
const dictVal = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : nul(v));
get('/api/dict/:name', async (c, req) => {
  onlyAdmin(c);
  const d = dictOf(req.params.name);
  const rows = await c.q(`SELECT ${d.pk} AS id, ${d.cols.join(', ')} FROM ${d.table} ORDER BY ${d.order}`);
  if (req.params.name === 'dishes') {
    const al = await c.q('SELECT dish_id, allergen_id FROM dish_allergens');
    for (const r of rows) r.allergens = al.filter((a) => a.dish_id === r.id).map((a) => a.allergen_id);
  }
  return rows;
});
const saveDishAllergens = async (c, id, list) => {
  if (!Array.isArray(list)) return;
  await c.q('DELETE FROM dish_allergens WHERE dish_id = ?', [id]);
  for (const a of list.slice(0, 30)) await c.q('INSERT INTO dish_allergens (dish_id, allergen_id) VALUES (?, ?)', [id, intOrNull(a)]);
};
post('/api/dict/:name', async (c, req) => {
  onlyAdmin(c);
  const d = dictOf(req.params.name);
  const b = req.body || {};
  const cols = d.cols.filter((k) => k in b);
  const r = await c.q(`INSERT INTO ${d.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((k) => dictVal(b[k])));
  if (req.params.name === 'dishes') await saveDishAllergens(c, r.insertId, b.allergens);
  return { id: r.insertId };
});
put('/api/dict/:name/:id', async (c, req) => {
  onlyAdmin(c);
  const d = dictOf(req.params.name);
  const b = req.body || {};
  const cols = d.cols.filter((k) => k in b);
  if (cols.length) await c.q(`UPDATE ${d.table} SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE ${d.pk} = ?`, [...cols.map((k) => dictVal(b[k])), intOrNull(req.params.id)]);
  if (req.params.name === 'dishes') await saveDishAllergens(c, intOrNull(req.params.id), b.allergens);
  return { saved: true };
});
del('/api/dict/:name/:id', async (c, req) => {
  onlyAdmin(c);
  const d = dictOf(req.params.name);
  if (req.params.name === 'dishes') await c.q('DELETE FROM dish_allergens WHERE dish_id = ?', [intOrNull(req.params.id)]);
  let r;
  try { r = await c.q(`DELETE FROM ${d.table} WHERE ${d.pk} = ?`, [intOrNull(req.params.id)]); }
  catch (e) {
    if (e.errno === 1217 || e.errno === 1451) throw new HttpError(409, 'IN_USE', `In use: ${req.params.name}`);
    throw e;
  }
  return { deleted: r.affectedRows };
});

get('/api/audit', async (c, req) => {
  onlyAdmin(c);
  const where = []; const args = [];
  if (nul(req.query.table)) { where.push('table_name = ?'); args.push(nul(req.query.table)); }
  if (nul(req.query.user)) { where.push('db_user LIKE ?'); args.push(nul(req.query.user) + '%'); }
  if (nul(req.query.from)) { where.push('happened_at >= ?'); args.push(nul(req.query.from)); }
  if (nul(req.query.to)) { where.push('happened_at < ? + INTERVAL 1 DAY'); args.push(nul(req.query.to)); }
  return c.q(`SELECT audit_id, DATE_FORMAT(happened_at, '%Y-%m-%d %H:%i:%s') AS happened_at, db_user, action, table_name, row_id, summary, details
                FROM kindergarten_audit.audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY audit_id DESC LIMIT 500`, args);
});

const STATUS_RU = { present: 'был', sick: 'Б', excused: 'П', unexcused: 'Н', late: 'ОП', absent: 'ПР' };
const monthDays = (from) => {
  const [y, m] = from.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${from.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
};
const col = (key, label) => ({ key, label });
const EXPORTS = [
  { name: 'children', title: 'Дети: список с группами, тарифом, льготами и долгом', group: 'Дети', roles: ['admin'], run: async (c) => ({
    columns: [col('child_id', '№'), col('child_name', 'Ребёнок'), col('birth_date', 'Дата рождения'), col('age_years', 'Возраст'), col('gender', 'Пол'), col('current_group', 'Группа'),
      col('status', 'Статус'), col('fee_plan', 'Тариф'), col('monthly_fee', 'Сумма тарифа'), col('benefits', 'Льготы'), col('parents', 'Родители'), col('address', 'Адрес'),
      col('balance_due', 'Долг'), col('docs_missing', 'Не хватает документов')],
    rows: await c.q('SELECT * FROM v_child_card ORDER BY current_group, child_name') }) },
  { name: 'parents', title: 'Родители и их дети', group: 'Дети', roles: ['admin'], run: async (c) => ({
    columns: [col('parent', 'Родитель'), col('phone', 'Телефон'), col('email', 'E-mail'), col('workplace', 'Место работы'), col('child', 'Ребёнок'),
      col('relationship', 'Кем приходится'), col('is_primary_contact', 'Основной контакт'), col('can_pick_up', 'Может забирать')],
    rows: await c.q(`SELECT CONCAT(p.last_name, ' ', p.first_name) AS parent, p.phone, p.email, p.workplace, CONCAT(ch.last_name, ' ', ch.first_name) AS child,
                            cp.relationship, cp.is_primary_contact, cp.can_pick_up
                       FROM parents p JOIN child_parent cp ON cp.parent_id = p.parent_id JOIN children ch ON ch.child_id = cp.child_id ORDER BY parent`) }) },
  { name: 'enrollments', title: 'История зачислений и переводов', group: 'Дети', roles: ['admin'], run: async (c) => ({
    columns: [col('child', 'Ребёнок'), col('group_name', 'Группа'), col('start_date', 'С'), col('end_date', 'По'), col('end_reason', 'Причина окончания')],
    rows: await c.q(`SELECT CONCAT(ch.last_name, ' ', ch.first_name) AS child, g.name AS group_name, e.start_date, e.end_date, e.end_reason
                       FROM enrollments e JOIN children ch ON ch.child_id = e.child_id JOIN kg_groups g ON g.group_id = e.group_id ORDER BY child, e.start_date`) }) },
  { name: 'groups', title: 'Группы: места и воспитатели', group: 'Дети', roles: ['admin'], run: async (c) => ({
    columns: [col('group_name', 'Группа'), col('capacity', 'Мест'), col('enrolled', 'Детей'), col('free_places', 'Свободно'), col('occupancy_pct', 'Заполненность, %'), col('lead_teacher', 'Ведущий воспитатель')],
    rows: await c.q('SELECT * FROM v_group_overview') }) },
  { name: 'attendance_month', title: 'Табель посещаемости группы за месяц', group: 'Посещаемость', roles: ['admin', 'teacher'], params: ['group', 'month'], run: async (c, q) => {
    const from = firstOfMonth(q.month);
    const data = await routeData(c, 'attendance_month', { group: q.group, month: from });
    const days = monthDays(from);
    const rows = data.children.map((ch) => {
      const r = { child: ch.child_name };
      let p = 0; let s = 0; let a = 0;
      for (const d of days) {
        const m = data.marks.find((x) => x.child_id === ch.child_id && x.d === d);
        r[d] = m ? STATUS_RU[m.status] : '';
        if (m) { if (m.status === 'present') p++; else if (m.status === 'sick') s++; else a++; }
      }
      Object.assign(r, { p, s, a });
      return r;
    });
    return { columns: [col('child', 'Ребёнок'), ...days.map((d) => col(d, d.slice(8))), col('p', 'Дней был'), col('s', 'Болел'), col('a', 'Пропусков')], rows };
  } },
  { name: 'attendance_log', title: 'Все отметки посещаемости за период', group: 'Посещаемость', roles: ['admin'], params: ['from', 'to'], run: async (c, q) => ({
    columns: [col('attendance_date', 'Дата'), col('group_name', 'Группа'), col('child', 'Ребёнок'), col('status', 'Статус'), col('arrival_time', 'Пришёл'), col('departure_time', 'Ушёл'), col('note', 'Заметка')],
    rows: await c.q(`SELECT a.attendance_date, g.name AS group_name, CONCAT(ch.last_name, ' ', ch.first_name) AS child, a.status, a.arrival_time, a.departure_time, a.note
                       FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id JOIN children ch ON ch.child_id = e.child_id JOIN kg_groups g ON g.group_id = e.group_id
                      WHERE a.attendance_date BETWEEN ? AND ? ORDER BY a.attendance_date, g.group_id, child`, [nul(q.from), nul(q.to)]) }) },
  { name: 'schedule', title: 'Расписание занятий', group: 'Посещаемость', roles: ['admin', 'teacher', 'methodist'], run: async (c) => ({
    columns: [col('group_name', 'Группа'), col('weekday', 'День недели (1 = пн)'), col('start_time', 'Начало'), col('end_time', 'Конец'), col('activity', 'Занятие'), col('teacher', 'Педагог')],
    rows: c.role === 'teacher' ? await c.q('SELECT * FROM v_my_schedule ORDER BY group_id, weekday, start_time')
      : await c.q(`SELECT g.name AS group_name, s.weekday, s.start_time, s.end_time, a.name AS activity, CONCAT(st.last_name, ' ', st.first_name) AS teacher
                     FROM schedule s JOIN kg_groups g ON g.group_id = s.group_id JOIN activities a ON a.activity_id = s.activity_id LEFT JOIN staff st ON st.staff_id = s.staff_id
                    ORDER BY g.group_id, s.weekday, s.start_time`) }) },
  { name: 'staff', title: 'Сотрудники: должность, стаж, оклад, медкнижка', group: 'Сотрудники', roles: ['admin'], run: async (c) => ({
    columns: [col('full_name', 'Сотрудник'), col('position', 'Должность'), col('phone', 'Телефон'), col('email', 'E-mail'), col('hire_date', 'Принят'), col('termination_date', 'Уволен'),
      col('experience_months', 'Стаж, мес.'), col('current_salary', 'Оклад'), col('medical_book_until', 'Медкнижка до')],
    rows: await c.q('SELECT * FROM v_staff_directory ORDER BY is_active DESC, position_id, last_name') }) },
  { name: 'timesheet_month', title: 'Табель явки сотрудников за месяц', group: 'Сотрудники', roles: ['admin'], params: ['month'], run: async (c, q) => {
    const from = firstOfMonth(q.month);
    const staff = await c.q(`SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name) AS name, p.title FROM staff s JOIN positions p ON p.position_id = s.position_id
                               WHERE s.hire_date <= LAST_DAY(?) AND (s.termination_date IS NULL OR s.termination_date >= ?) ORDER BY p.position_id, s.last_name`, [from, from]);
    const marks = await c.q(`SELECT staff_id, DATE_FORMAT(work_date, '%Y-%m-%d') AS d, status FROM staff_attendance WHERE work_date BETWEEN ? AND LAST_DAY(?)`, [from, from]);
    const leaves = await c.q('SELECT staff_id, leave_type, start_date, end_date FROM staff_leaves WHERE start_date <= LAST_DAY(?) AND end_date >= ?', [from, from]);
    const LV = { vacation: 'ОТ', sick: 'Б', unpaid: 'ДО', study: 'У' };
    const MK = { present: 'Я', late: 'ОП', absent: 'ПР' };
    const days = monthDays(from);
    const rows = staff.map((s) => {
      const r = { name: s.name, title: s.title }; let w = 0;
      for (const d of days) {
        const lv = leaves.find((l) => l.staff_id === s.staff_id && d >= l.start_date && d <= l.end_date);
        const m = marks.find((x) => x.staff_id === s.staff_id && x.d === d);
        r[d] = lv ? LV[lv.leave_type] : m ? MK[m.status] : '';
        if (m && m.status !== 'absent') w++;
      }
      r.w = w; return r;
    });
    return { columns: [col('name', 'Сотрудник'), col('title', 'Должность'), ...days.map((d) => col(d, d.slice(8))), col('w', 'Отработано дней')], rows };
  } },
  { name: 'leaves', title: 'Отпуска и больничные', group: 'Сотрудники', roles: ['admin'], run: async (c) => ({
    columns: [col('staff_name', 'Сотрудник'), col('position', 'Должность'), col('leave_type', 'Вид'), col('start_date', 'С'), col('end_date', 'По'), col('note', 'Заметка')],
    rows: await c.q('SELECT * FROM v_staff_leaves ORDER BY start_date DESC') }) },
  { name: 'roster', title: 'Графики смен за период', group: 'Сотрудники', roles: ['admin'], params: ['from', 'to'], run: async (c, q) => ({
    columns: [col('work_date', 'Дата'), col('staff_name', 'Сотрудник'), col('position', 'Должность'), col('shift_name', 'Смена'), col('start_time', 'С'), col('end_time', 'До'), col('group_name', 'Группа')],
    rows: await c.q('SELECT * FROM v_roster WHERE work_date BETWEEN ? AND ? ORDER BY work_date, staff_name', [nul(q.from), nul(q.to)]) }) },
  { name: 'staffing', title: 'Штатное расписание', group: 'Сотрудники', roles: ['admin', 'accountant'], run: async (c) => {
    const [rows] = await c.call('sp_report_staffing', [null]);
    return { columns: [col('position', 'Должность'), col('units', 'Единиц'), col('filled', 'Занято'), col('vacant', 'Вакансий'), col('salary', 'Оклад'), col('plan_fund', 'ФОТ по расписанию'), col('actual_fund', 'ФОТ по факту')], rows };
  } },
  { name: 'payroll', title: 'Зарплатная ведомость за месяц', group: 'Деньги', roles: ['admin', 'accountant'], params: ['month'], run: async (c, q) => ({
    columns: [col('staff_name', 'Сотрудник'), col('position', 'Должность'), col('base_salary', 'Оклад'), col('norm_days', 'Норма дней'), col('paid_days', 'Оплачено дней'),
      col('accrued', 'Начислено'), col('bonus', 'Премия'), col('gross', 'Всего'), col('social_fund', 'Соцфонд'), col('income_tax', 'Подоходный'), col('deduction', 'Удержания'), col('net_pay', 'К выплате'), col('status', 'Статус')],
    rows: await c.q('SELECT * FROM v_payroll WHERE period_month = ? ORDER BY staff_name', [firstOfMonth(q.month)]) }) },
  { name: 'charges', title: 'Счета за месяц: тариф, льгота, услуги, оплачено', group: 'Деньги', roles: ['admin', 'accountant'], params: ['month'], run: async (c, q) => ({
    columns: [col('child_name', 'Ребёнок'), col('current_group', 'Группа'), col('base_amount', 'Тариф'), col('benefit', 'Льгота'), col('discount_amount', 'Скидка'),
      col('services', 'Доп. услуги'), col('services_amount', 'Сумма услуг'), col('amount', 'К оплате'), col('paid_amount', 'Оплачено'), col('balance', 'Остаток'), col('due_date', 'Срок')],
    rows: await c.q(`SELECT cs.*, b.child_name, b.current_group FROM v_charge_status cs JOIN v_children_basic b ON b.child_id = cs.child_id
                      WHERE cs.period_month = ? ORDER BY b.current_group, b.child_name`, [firstOfMonth(q.month)]) }) },
  { name: 'payments', title: 'Платежи за период', group: 'Деньги', roles: ['admin', 'accountant'], params: ['from', 'to'], run: async (c, q) => ({
    columns: [col('payment_date', 'Дата'), col('receipt_no', 'Квитанция'), col('child_name', 'Ребёнок'), col('payer', 'Плательщик'), col('amount', 'Сумма'), col('method', 'Способ'), col('status', 'Статус'), col('cancel_reason', 'Причина отмены')],
    rows: await c.q(`SELECT p.payment_date, p.receipt_no, b.child_name, CONCAT(pa.last_name, ' ', pa.first_name) AS payer, p.amount, p.method, p.status, p.cancel_reason
                       FROM payments p JOIN charges ch ON ch.charge_id = p.charge_id JOIN v_children_basic b ON b.child_id = ch.child_id JOIN parents pa ON pa.parent_id = p.parent_id
                      WHERE p.payment_date BETWEEN ? AND ? ORDER BY p.payment_date, p.payment_id`, [nul(q.from), nul(q.to)]) }) },
  { name: 'debtors', title: 'Должники', group: 'Деньги', roles: ['admin', 'accountant'], run: async (c) => {
    const rows = await c.q('SELECT * FROM v_debtors ORDER BY total_debt DESC');
    return { columns: [col('child_name', 'Ребёнок'), col('group_name', 'Группа'), col('unpaid_charges', 'Неоплаченных счетов'), col('total_debt', 'Долг'),
      col('overdue_debt', 'Просрочено'), col('oldest_due_date', 'Самый старый срок'), col('contact_parent', 'Контакт'), col('contact_phone', 'Телефон')], rows };
  } },
  { name: 'benefits', title: 'Льготы детей', group: 'Деньги', roles: ['admin', 'accountant'], run: async (c) => ({
    columns: [col('child_name', 'Ребёнок'), col('benefit', 'Льгота'), col('kind', 'Вид'), col('value', 'Размер'), col('valid_from', 'С'), col('valid_to', 'По'), col('basis', 'Основание'), col('is_current', 'Действует')],
    rows: await c.q('SELECT * FROM v_child_benefits ORDER BY child_name') }) },
  { name: 'services', title: 'Доп. услуги детей', group: 'Деньги', roles: ['admin', 'accountant'], run: async (c) => ({
    columns: [col('child_name', 'Ребёнок'), col('service', 'Услуга'), col('billing', 'Оплата'), col('price', 'Цена'), col('start_date', 'С'), col('end_date', 'По'), col('is_current', 'Действует'), col('note', 'Заметка')],
    rows: await c.q('SELECT * FROM v_child_services ORDER BY child_name, start_date') }) },
  { name: 'medical', title: 'Медкарты: группа крови, врач, осмотр', group: 'Медицина и питание', roles: ['admin', 'nurse'], run: async (c) => ({
    columns: [col('child_name', 'Ребёнок'), col('current_group', 'Группа'), col('blood_type', 'Группа крови'), col('chronic_conditions', 'Хронические'), col('regular_medication', 'Лекарства'),
      col('doctor_name', 'Врач'), col('doctor_phone', 'Телефон врача'), col('insurance_number', 'Полис'), col('last_checkup_date', 'Последний осмотр')],
    rows: await c.q('SELECT b.child_name, b.current_group, m.* FROM medical_records m JOIN v_children_basic b ON b.child_id = m.child_id ORDER BY b.current_group, b.child_name') }) },
  { name: 'vaccinations', title: 'Прививки', group: 'Медицина и питание', roles: ['admin', 'nurse'], run: async (c) => ({
    columns: [col('child_name', 'Ребёнок'), col('vaccine_name', 'Прививка'), col('vaccination_date', 'Дата'), col('next_due_date', 'Следующая')],
    rows: await c.q('SELECT b.child_name, v.* FROM vaccinations v JOIN v_children_basic b ON b.child_id = v.child_id ORDER BY b.child_name, v.vaccination_date') }) },
  { name: 'allergies', title: 'Аллергии детей', group: 'Медицина и питание', roles: ['admin', 'nurse', 'cook'], run: async (c) => {
    const rows = await c.q('SELECT * FROM v_allergy_alerts ORDER BY group_name, child_name');
    return { columns: [col('child_name', 'Ребёнок'), col('group_name', 'Группа'), col('allergen', 'Аллерген'), col('severity', 'Тяжесть'), col('reaction', 'Реакция')], rows };
  } },
  { name: 'menu', title: 'Меню за период', group: 'Медицина и питание', roles: ['admin', 'cook'], params: ['from', 'to'], run: async (c, q) => ({
    columns: [col('menu_date', 'Дата'), col('meal_type', 'Приём пищи'), col('dish', 'Блюдо'), col('calories_kcal', 'Ккал'), col('portion_g', 'Порция, г')],
    rows: await c.q(`SELECT m.menu_date, m.meal_type, d.name AS dish, d.calories_kcal, d.portion_g FROM menu m JOIN dishes d ON d.dish_id = m.dish_id
                      WHERE m.menu_date BETWEEN ? AND ? ORDER BY m.menu_date, FIELD(m.meal_type, 'breakfast', 'lunch', 'snack', 'dinner'), d.name`, [nul(q.from), nul(q.to)]) }) },
  { name: 'food_week', title: 'Расход продуктов за неделю', group: 'Медицина и питание', roles: ['admin', 'cook', 'accountant'], params: ['week'], run: async (c, q) => {
    const sets = await c.call('sp_food_weekly_report', [nul(q.week) || new Date().toISOString().slice(0, 10)]);
    return { columns: [col('category', 'Группа продуктов'), col('product', 'Продукт'), col('unit', 'Ед.'), col('quantity', 'Количество'), col('price', 'Цена'), col('cost', 'Сумма')], rows: sets[1] };
  } },
  { name: 'purchase_plan', title: 'План закупок на неделю по поставкам (молочка — 2 раза в неделю)', group: 'Медицина и питание', roles: ['admin', 'cook', 'accountant'], params: ['week'], run: async (c, q) => {
    const sets = await c.call('sp_food_weekly_report', [nul(q.week) || new Date().toISOString().slice(0, 10)]);
    return { columns: [col('delivery_date', 'Дата поставки'), col('covers_to', 'Хватить до'), col('category', 'Группа продуктов'), col('product', 'Продукт'),
      col('unit', 'Ед.'), col('quantity', 'Количество'), col('price', 'Цена'), col('cost', 'Сумма')], rows: sets[5] };
  } },
  { name: 'products', title: 'Продукты, группы закупки и цены', group: 'Медицина и питание', roles: ['admin', 'cook', 'accountant'], run: async (c) => ({
    columns: [col('category', 'Группа продуктов'), col('deliveries', 'Поставок в неделю'), col('name', 'Продукт'), col('unit', 'Ед.'), col('price', 'Цена')],
    rows: await c.q(`SELECT pc.name AS category, pc.deliveries_per_week AS deliveries, p.name, p.unit, p.price
                       FROM products p JOIN product_categories pc ON pc.category_id = p.category_id ORDER BY pc.sort_order, p.name`) }) },
  { name: 'kitchen_today', title: 'Сколько детей сегодня: по группам, для кухни', group: 'Медицина и питание', roles: ['admin', 'cook', 'methodist'], run: async (c) => ({
    columns: [col('group_name', 'Группа'), col('enrolled', 'В группе'), col('present', 'Пришли'), col('absent', 'Нет'), col('not_marked', 'Не отмечены'),
      col('expected', 'Готовить на (завтрак, обед)'), col('snack', 'Полдник'), col('dinner', 'Ужин')],
    rows: await c.q('SELECT * FROM v_kitchen_today ORDER BY group_id') }) },
  { name: 'documents_children', title: 'Документы детей: что есть, чего нет, сроки', group: 'Документы', roles: ['admin'], run: async (c) => ({
    columns: [col('child_name', 'Ребёнок'), col('doc_type', 'Документ'), col('is_required', 'Обязательный'), col('doc_status', 'Статус'), col('doc_number', 'Номер'), col('valid_until', 'Действует до'), col('file_name', 'Файл')],
    rows: await c.q(`SELECT d.* FROM v_child_documents d JOIN children c ON c.child_id = d.child_id WHERE c.status = 'active' ORDER BY d.child_name, d.doc_type_id`) }) },
  { name: 'documents_staff', title: 'Документы сотрудников и медкнижки', group: 'Документы', roles: ['admin'], run: async (c) => ({
    columns: [col('staff_name', 'Сотрудник'), col('position', 'Должность'), col('doc_type', 'Документ'), col('is_required', 'Обязательный'), col('doc_status', 'Статус'), col('doc_number', 'Номер'), col('valid_until', 'Действует до'), col('file_name', 'Файл')],
    rows: await c.q(`SELECT d.* FROM v_staff_documents d JOIN staff s ON s.staff_id = d.staff_id WHERE s.is_active = 1 ORDER BY d.staff_name, d.doc_type_id`) }) },
  { name: 'documents_expiring', title: 'Документы, у которых истёк или истекает срок (60 дней)', group: 'Документы', roles: ['admin'], run: async (c) => ({
    columns: [col('owner_type', 'Чей'), col('owner_name', 'Кто'), col('doc_type', 'Документ'), col('valid_until', 'Действует до'), col('days_left', 'Дней осталось')],
    rows: await c.q('SELECT * FROM v_documents_expiring ORDER BY valid_until') }) },
  { name: 'annual_plan', title: 'Годовой план', group: 'Планы', roles: ['admin', 'teacher', 'nurse', 'cook', 'accountant', 'methodist'], params: ['year'], run: async (c, q) => ({
    columns: [col('start_date', 'С'), col('end_date', 'По'), col('category', 'Направление'), col('title', 'Мероприятие'), col('group_name', 'Группа'), col('responsible', 'Ответственный'), col('status', 'Статус'), col('result_note', 'Итог')],
    rows: await c.q('SELECT * FROM v_annual_plan WHERE academic_year = ? ORDER BY start_date', [intOrNull(q.year)]) }) },
  { name: 'archive_children', title: 'Архив: все дети учебного года (и выпущенные, и выбывшие)', group: 'Архив', roles: ['admin'], params: ['year'], run: async (c, q) => ({
    columns: [col('child_name', 'Ребёнок'), col('birth_date', 'Дата рождения'), col('groups', 'Группы'), col('from_date', 'С'), col('to_date', 'По'), col('end_reason', 'Причина ухода'),
      col('status', 'Статус сейчас'), col('days_present', 'Дней был'), col('days_absent', 'Дней не был'), col('charged', 'Начислено'), col('paid', 'Оплачено')],
    rows: (await c.call('sp_archive_year', [intOrNull(q.year)]))[1] }) },
  { name: 'archive_staff', title: 'Архив: сотрудники учебного года (и уволенные)', group: 'Архив', roles: ['admin'], params: ['year'], run: async (c, q) => ({
    columns: [col('staff_name', 'Сотрудник'), col('position', 'Должность'), col('hire_date', 'Принят'), col('termination_date', 'Уволен'), col('groups', 'Группы'),
      col('days_worked', 'Отработано дней'), col('net_pay', 'Выплачено на руки')],
    rows: (await c.call('sp_archive_year', [intOrNull(q.year)]))[2] }) },
  { name: 'archive_attendance', title: 'Архив: посещаемость по месяцам и группам', group: 'Архив', roles: ['admin'], params: ['year'], run: async (c, q) => ({
    columns: [col('month', 'Месяц'), col('group_name', 'Группа'), col('present', 'Был (детодней)'), col('sick', 'Болел'), col('absent', 'Не был'), col('attendance_pct', 'Посещаемость, %')],
    rows: (await c.call('sp_archive_year', [intOrNull(q.year)]))[3] }) },
  { name: 'archive_money', title: 'Архив: деньги по месяцам (счета, оплаты, зарплата)', group: 'Архив', roles: ['admin'], params: ['year'], run: async (c, q) => ({
    columns: [col('month', 'Месяц'), col('invoices', 'Счетов'), col('charged', 'Начислено'), col('collected', 'Оплачено'), col('payroll_net', 'Зарплата на руки')],
    rows: (await c.call('sp_archive_year', [intOrNull(q.year)]))[4] }) },
  { name: 'audit', title: 'Журнал изменений', group: 'Безопасность', roles: ['admin'], params: ['from', 'to'], run: async (c, q) => ({
    columns: [col('happened_at', 'Когда'), col('db_user', 'Кто'), col('action', 'Действие'), col('table_name', 'Таблица'), col('row_id', 'Строка'), col('summary', 'Что'), col('details', 'Подробности')],
    rows: await c.q(`SELECT DATE_FORMAT(happened_at, '%Y-%m-%d %H:%i:%s') AS happened_at, db_user, action, table_name, row_id, summary, CAST(details AS CHAR) AS details
                       FROM kindergarten_audit.audit_log WHERE happened_at >= ? AND happened_at < ? + INTERVAL 1 DAY ORDER BY audit_id`, [nul(q.from), nul(q.to)]) }) },
];
async function routeData(c, what, q) {
  if (what === 'attendance_month') {
    const from = q.month; const group = intOrNull(q.group);
    if (c.role === 'teacher') {
      const children = await c.q('SELECT child_id, child_name FROM v_my_children WHERE group_id = ? ORDER BY child_name', [group]);
      const marks = await c.q(`SELECT child_id, DATE_FORMAT(attendance_date, '%Y-%m-%d') AS d, status FROM v_my_attendance WHERE group_id = ? AND attendance_date BETWEEN ? AND LAST_DAY(?)`, [group, from, from]);
      return { children, marks };
    }
    const children = await c.q(`SELECT DISTINCT e.child_id, CONCAT(ch.last_name, ' ', ch.first_name) AS child_name FROM enrollments e JOIN children ch ON ch.child_id = e.child_id
                                 WHERE e.group_id = ? AND e.start_date <= LAST_DAY(?) AND COALESCE(e.end_date, '9999-12-31') >= ? ORDER BY child_name`, [group, from, from]);
    const marks = await c.q(`SELECT e.child_id, DATE_FORMAT(a.attendance_date, '%Y-%m-%d') AS d, a.status FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                              WHERE e.group_id = ? AND a.attendance_date BETWEEN ? AND LAST_DAY(?)`, [group, from, from]);
    return { children, marks };
  }
  return null;
}
get('/api/exports', (c) => EXPORTS.filter((e) => e.roles.includes(c.role)).map(({ name, title, group, params }) => ({ name, title, group, params: params || [] })));

const CSV_RU = {
  present: 'был', sick: 'болеет', excused: 'по причине', unexcused: 'без причины', late: 'опоздал', absent: 'прогул',
  draft: 'черновик', approved: 'утверждено', paid: 'оплачено', completed: 'проведён', cancelled: 'отменено', unpaid: 'не оплачено', 'partially paid': 'частично',
  active: 'активен', graduated: 'выпущен', withdrawn: 'выбыл', transfer: 'перевод', planned: 'запланировано', done: 'проведено',
  ok: 'есть', missing: 'нет', expired: 'просрочен', expiring: 'скоро истекает', none: 'не требуется',
  breakfast: 'завтрак', lunch: 'обед', snack: 'полдник', dinner: 'ужин',
  cash: 'наличные', card: 'карта', bank_transfer: 'перевод', mobile_app: 'приложение',
  monthly: 'ежемесячно', one_time: 'разово', percent: 'процент', fixed: 'сумма',
  mother: 'мать', father: 'отец', guardian: 'опекун', grandmother: 'бабушка', grandfather: 'дедушка', other: 'другое',
  child: 'ребёнок', staff: 'сотрудник', insert: 'добавлено', update: 'изменено', delete: 'удалено',
  education: 'воспитательная', holiday: 'праздник', methodical: 'методическая', parents: 'родители', health: 'здоровье', admin: 'хозяйственная',
  safety: 'безопасность', sport: 'спорт', care: 'уход', events: 'мероприятия', mild: 'лёгкая', moderate: 'средняя', severe: 'тяжёлая',
  kg: 'кг', l: 'л', pcs: 'шт',
};
const CSV_ENUM_KEYS = /^(status|doc_status|payment_status|meal_type|method|leave_type|billing|kind|relationship|end_reason|action|owner_type|category|severity|unit|applies_to)$/;
function toCsv(columns, rows) {
  const cell = (v, key) => {
    if (v === null || v === undefined) return '';
    if (key && /^(is_|includes_|can_|has_)/.test(key) && (v === 0 || v === 1)) v = v ? 'да' : 'нет';
    else if (key === 'leave_type') v = { vacation: 'отпуск', sick: 'больничный', unpaid: 'за свой счёт', study: 'учебный' }[v] || v;
    else if (key && CSV_ENUM_KEYS.test(key) && typeof v === 'string' && CSV_RU[v]) v = CSV_RU[v];
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [columns.map((c) => cell(c.label)).join(';')];
  for (const r of rows) lines.push(columns.map((c) => cell(r[c.key], c.key)).join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}
app.get('/api/export/:name', auth, async (req, res) => {
  const c = makeCtx(req);
  const e = EXPORTS.find((x) => x.name === req.params.name);
  if (!e || !e.roles.includes(c.role)) return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'No such export' } });
  try {
    const { columns, rows } = await e.run(c, req.query);
    const suffix = ['month', 'week', 'year', 'from', 'group'].map((k) => req.query[k]).filter(Boolean).join('_');
    const file = `${e.name}${suffix ? '_' + String(suffix).replace(/[^\w-]/g, '') : ''}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(toCsv(columns, rows));
  } catch (err) {
    const d = describeError(err);
    res.status(d.status).json(d.body);
  }
});

get('/api/kitchen/today', (c) => c.q('SELECT * FROM v_kitchen_today ORDER BY group_id'));

get('/api/staff-names', (c) => c.q(
  `SELECT s.staff_id, CONCAT(s.last_name, ' ', s.first_name, COALESCE(CONCAT(' ', s.middle_name), '')) AS full_name,
          s.is_active, p.title AS position
     FROM staff s JOIN positions p ON p.position_id = s.position_id
    ORDER BY s.is_active DESC, s.last_name, s.first_name`));

post('/api/activities', async (c, req) => {
  const b = req.body || {};
  const r = await c.q('INSERT INTO activities (name, category) VALUES (?, ?)', [nul(b.name), nul(b.category)]);
  return { id: r.insertId };
});
put('/api/activities/:id', async (c, req) => {
  const b = req.body || {};
  await c.q('UPDATE activities SET name = ?, category = ? WHERE activity_id = ?', [nul(b.name), nul(b.category), intOrNull(req.params.id)]);
  return { saved: true };
});
del('/api/activities/:id', async (c, req) => {
  try {
    const r = await c.q('DELETE FROM activities WHERE activity_id = ?', [intOrNull(req.params.id)]);
    return { deleted: r.affectedRows };
  } catch (e) {
    if (e.errno === 1217 || e.errno === 1451) throw new HttpError(409, 'IN_USE', 'In use: activities');
    throw e;
  }
});

get('/api/product-categories', (c) => c.q(
  `SELECT pc.category_id, pc.name, pc.deliveries_per_week, pc.sort_order, pc.note,
          (SELECT COUNT(*) FROM products p WHERE p.category_id = pc.category_id) AS products
     FROM product_categories pc ORDER BY pc.sort_order, pc.name`));

get('/api/archive/years', (c) => c.call('sp_archive_years', []).then((s) => s[0]));
get('/api/archive', async (c, req) => {
  const [summary, children, staff, attendance, money, plan] = await c.call('sp_archive_year', [intOrNull(req.query.year)]);
  return { summary: summary[0], children, staff, attendance, money, plan };
});

get('/api/access-check', async (c) => {
  const probes = [
    ['children', 'table'], ['parents', 'table'], ['medical_records', 'table'], ['child_allergies', 'table'], ['payments', 'table'],
    ['charges', 'table'], ['staff', 'table'], ['attendance', 'table'], ['menu', 'table'],
    ['v_children_basic', 'view'], ['v_child_card', 'view'], ['v_my_children', 'view'], ['v_my_children_parents', 'view'],
    ['v_group_overview', 'view'], ['v_debtors', 'view'], ['v_today_menu', 'view'], ['v_allergy_alerts', 'view'],
    ['staff_profiles', 'table'], ['salary_history', 'table'], ['staff_attendance', 'table'], ['payroll', 'table'], ['v_payroll', 'view'],
    ['child_documents', 'table'], ['child_benefits', 'table'], ['benefits', 'table'], ['staff_roster', 'table'], ['v_my_roster', 'view'],
    ['products', 'table'], ['v_annual_plan', 'view'],
    ['extra_services', 'table'], ['child_services', 'table'], ['staff_documents', 'table'], ['kindergarten_audit`.`audit_log', 'table'],
    ['product_categories', 'table'], ['v_kitchen_today', 'view'], ['v_teacher_qualification', 'view'], ['schedule', 'table'],
  ];
  const results = [];
  for (const [name, kind] of probes) {
    try { await c.q(`SELECT 1 FROM \`${name}\` LIMIT 1`); results.push({ name, kind, allowed: true }); }
    catch (e) { results.push({ name, kind, allowed: false, error: e.sqlMessage || e.message }); }
  }
  let grants = [];
  try {
    const rows = await c.q('SELECT CURRENT_ROLE() AS r');
    const roles = String(rows[0].r || '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'NONE');
    const using = roles.length ? ` USING ${roles.join(', ')}` : '';
    const g = await c.q(`SHOW GRANTS FOR CURRENT_USER()${using}`);
    grants = g.map((r) => Object.values(r)[0]);
  } catch (e) { grants = []; }
  return { probes: results, grants };
});

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'No such endpoint' } }));
app.use(express.static(path.join(__dirname, 'public'), { etag: true, maxAge: 0, dotfiles: 'deny', setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: { code: 'BAD_JSON', message: 'Invalid JSON' } });
  console.error(err);
  res.status(500).json({ ok: false, error: { code: 'SERVER', message: 'Server error' } });
});

app.listen(CFG.port, () => {
  console.log(`Kindergarten app:  http://localhost:${CFG.port}`);
  console.log(`MySQL:             ${CFG.dbHost}:${CFG.dbPort}  database ${CFG.dbName}`);
  console.log(CFG.demo ? 'Demo accounts are shown on the login page (set DEMO_MODE=0 to hide them).' : 'Demo accounts are hidden.');
  if (!CFG.cookieSecure) console.log('Cookies are sent without the Secure flag: set COOKIE_SECURE=1 when the site runs over HTTPS.');
});
