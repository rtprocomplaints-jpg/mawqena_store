const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const db = new Database(path.join(__dirname, 'orders.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    package TEXT,
    details TEXT,
    status TEXT DEFAULT 'جديد',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

// إعدادات الإدارة من متغيرات البيئة (لا تكتب كلمة المرور هنا)
const ADMIN_PATH = process.env.ADMIN_PATH || 'yourSecretPath-8k2x';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_HASH = process.env.ADMIN_HASH;
const SESSION_SECRET = process.env.SESSION_SECRET || 'change-this-secret';

if (!ADMIN_HASH) {
  console.warn('تحذير: لم يتم تعيين ADMIN_HASH، تسجيل الدخول للوحة لن يعمل.');
}

app.set('trust proxy', 1);
app.use(express.json({ limit: '50kb' }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 2
  }
}));

// الملفات العامة فقط من مجلد public
app.use(express.static(path.join(__dirname, 'public')));

// إرسال طلب جديد من الزوار
app.post('/api/order', (req, res) => {
  const { name, phone, email, package: pkg, details } = req.body || {};
  if (!name || !phone) {
    return res.status(400).json({ ok: false, message: 'الاسم ورقم الجوال مطلوبان' });
  }
  db.prepare(`
    INSERT INTO orders (name, phone, email, package, details)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    String(name).slice(0, 100),
    String(phone).slice(0, 30),
    String(email || '').slice(0, 100),
    String(pkg || '').slice(0, 50),
    String(details || '').slice(0, 2000)
  );
  res.json({ ok: true, message: 'تم استلام طلبك، سنتواصل معك قريبًا' });
});

// صفحة اللوحة السرية (لا يوجد رابط لها في الموقع)
app.get('/' + ADMIN_PATH, (req, res) => {
  res.sendFile(path.join(__dirname, 'private', 'admin.html'));
});

// تسجيل الدخول
app.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body || {};
  const validUser = username === ADMIN_USER;
  const validPass = ADMIN_HASH && password && await bcrypt.compare(String(password), ADMIN_HASH);
  if (!validUser || !validPass) {
    return res.status(401).json({ ok: false, message: 'بيانات الدخول غير صحيحة' });
  }
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ ok: false });
    req.session.isAdmin = true;
    res.json({ ok: true });
  });
});

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  res.status(401).json({ ok: false, message: 'غير مصرح' });
}

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  res.json({ ok: true, orders });
});

app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const allowed = ['جديد', 'قيد التنفيذ', 'مكتمل', 'ملغي'];
  const { status } = req.body || {};
  if (!allowed.includes(status)) return res.status(400).json({ ok: false });
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.use((req, res) => {
  res.status(404).send('Not found');
});

app.listen(process.env.PORT || 3000, () => {
  console.log('Server running');
});
