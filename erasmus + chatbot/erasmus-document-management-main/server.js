// KOSTÜ Erasmus Belge Yönetim Sistemi — ana sunucu.
const path = require('path');
const express = require('express');
const session = require('express-session');

const config = require('./config');
require('./db/database'); // şemayı başlatır

const { router: authRouter, homeFor } = require('./routes/auth');
const { requireAuth, requireRole } = require('./middleware/auth');
const { formatDateTR, docNameHtml, isDekontBelge } = require('./utils/helpers');
const { logError } = require('./utils/audit');
const q = require('./utils/queries');
const { startReminderCron } = require('./utils/reminders');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/public', express.static(path.join(__dirname, 'public')));

app.use(
  session({
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 8 }, // 8 saat
  })
);

// Tüm view'lara ortak değişkenler
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.appName = 'Erasmus Belge Yönetim Sistemi';
  res.locals.formatDateTR = formatDateTR;
  res.locals.docNameHtml = docNameHtml;
  res.locals.isDekont = isDekontBelge;
  res.locals.mobilityTitle = q.mobilityTitle;
  // Role göre ana panel adresi (geri/iptal/logo bağlantıları için)
  res.locals.homeUrl = req.session.user ? homeFor(req.session.user.role) : '/giris';
  // Chatbot Python backend URL — .env'den okunur, mobil cihazlar da erişebilir
  res.locals.chatbotApiUrl = process.env.CHATBOT_API_URL || 'http://localhost:8000';
  next();
});

// Rotalar
app.use('/', authRouter);
app.use('/', require('./routes/admin'));
app.use('/', require('./routes/coordinator'));
app.use('/', require('./routes/sablon'));
const { router: duyuruRouter, duyurularForUser, markYeni } = require('./routes/duyurular');
app.use('/', duyuruRouter);
app.use('/', require('./routes/ortak-duyurular'));
app.use('/', require('./routes/user'));
app.use('/', require('./routes/form'));

// ── Chatbot Proxy ──────────────────────────────────────────────────────────
// Widget'tan gelen tüm /chatbot-proxy/* isteklerini Python backend'e iletir.
// Express body-parser zaten req.body'ye parse ettiği için body'yi JSON'a
// geri serialize ederek Python'a iletiyoruz — ECONNRESET riski yok.
// ──────────────────────────────────────────────────────────────────────────
const http  = require('http');
const https = require('https');
const PYTHON_API = process.env.CHATBOT_INTERNAL_URL || 'http://localhost:8000';

function proxyToPython(req, res) {
  const targetPath = req.path;
  const parsed     = new URL(PYTHON_API + targetPath);
  const isHttps    = parsed.protocol === 'https:';
  const transport  = isHttps ? https : http;

  // Express body-parser zaten stream'i okudu, req.body olarak mevcuttu.
  // Body'yi yeniden JSON olarak serialize ediyoruz.
  const hasBody = req.body && Object.keys(req.body).length > 0;
  const bodyStr = hasBody ? JSON.stringify(req.body) : '';
  const bodyBuf = Buffer.from(bodyStr, 'utf8');

  // Gerçek istemci IP'sini slowapi rate limiter'a ilet
  const clientIp = (req.headers['x-forwarded-for'] || req.ip || req.socket.remoteAddress || '127.0.0.1').split(',')[0].trim();

  const forwardHeaders = {
    'accept':          'application/json',
    'host':            parsed.host,
    'x-forwarded-for': clientIp,
    'x-real-ip':       clientIp,
  };

  if (hasBody) {
    forwardHeaders['content-type']   = 'application/json';
    forwardHeaders['content-length'] = bodyBuf.length.toString();
  }

  const options = {
    hostname: parsed.hostname,
    port:     Number(parsed.port) || (isHttps ? 443 : 80),
    path:     parsed.pathname + (parsed.search || ''),
    method:   req.method,
    headers:  forwardHeaders,
    timeout:  90000,  // 90 sn — AI modeli yavaş olabilir
  };

  const proxyReq = transport.request(options, (proxyRes) => {
    res.status(proxyRes.statusCode);
    for (const [k, v] of Object.entries(proxyRes.headers)) {
      if (k.toLowerCase() !== 'transfer-encoding') res.setHeader(k, v);
    }
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    if (!res.headersSent) res.status(504).json({ error: 'Chatbot zaman aşımına uğradı. Lütfen tekrar deneyin.' });
  });

  proxyReq.on('error', (err) => {
    console.error('[Chatbot Proxy] Hata:', err.message);
    if (!res.headersSent) res.status(502).json({ error: 'Chatbot backend\'e ulaşılamıyor.', detail: err.message });
  });

  proxyReq.end(bodyBuf);
}

app.use('/chatbot-proxy', proxyToPython);


// Kök -> role göre yönlendir
app.get('/', (req, res) => {
  if (req.session.user) return res.redirect(homeFor(req.session.user.role));
  res.redirect('/giris');
});

// Yardımcı: hareketlilik listesi için özetleri hazırla
function withSummaries(mobilities) {
  const summaries = {};
  mobilities.forEach((m) => (summaries[m.id] = q.mobilitySummary(m.id)));
  return summaries;
}

// Yardımcı: hareketlilikleri aktif / geçmiş (bitiş tarihi geçmiş) olarak ayır
function splitArchive(mobilities) {
  const today = new Date().toISOString().slice(0, 10);
  return {
    active: mobilities.filter((m) => m.bitis_tarih >= today),
    past: mobilities.filter((m) => m.bitis_tarih < today),
  };
}

// Kullanıcı paneli
app.get('/panel', requireRole('user'), (req, res) => {
  const all = q.mobilitiesForUser(req.session.user.id);
  const { active, past } = splitArchive(all);
  const progress = {};
  all.forEach((m) => (progress[m.id] = q.userProgress(m.id, req.session.user.id)));
  res.render('dashboard-user', {
    mobilities: active,
    pastMobilities: past,
    summaries: withSummaries(all),
    progress,
    duyurular: markYeni(duyurularForUser(req.session.user.id)),
  });
});

// Koordinatör paneli — koordinatörler de tüm hareketlilikleri görür/yönetir
app.get('/koordinator', requireRole('coordinator', 'admin'), (req, res) => {
  const all = q.allMobilities();
  const { active, past } = splitArchive(all);
  res.render('dashboard-coordinator', {
    mobilities: active,
    pastMobilities: past,
    summaries: withSummaries(all),
    stats: q.globalStats(),
  });
});

// Admin paneli
app.get('/admin', requireRole('admin'), (req, res) => {
  const all = q.allMobilities();
  const { active, past } = splitArchive(all);
  res.render('dashboard-admin', {
    mobilities: active,
    pastMobilities: past,
    summaries: withSummaries(all),
    stats: q.globalStats(),
  });
});

// 404
app.use((req, res) => {
  res.status(404).render('error', {
    user: req.session.user || null,
    title: 'Sayfa Bulunamadı',
    message: 'Aradığınız sayfa bulunamadı.',
  });
});

// Beklenmedik hatalar — logs/error.log'a yaz ve hata sayfası göster
app.use((err, req, res, next) => {
  logError(err, req.method + ' ' + req.originalUrl);
  if (res.headersSent) return next(err);
  res.status(500).render('error', {
    user: (req.session && req.session.user) || null,
    title: 'Hata',
    message: 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
  });
});

const server = app.listen(config.PORT, () => {
  console.log(`KOSTÜ Erasmus modülü çalışıyor: http://localhost:${config.PORT}`);
  startReminderCron(); // Hatırlatma cron job'ını başlat
});

// Temiz kapanış (Graceful Shutdown) — Native SQLite Assertion hatasını önler
function shutdown() {
  server.close(() => {
    try {
      const db = require('./db/database');
      if (db && db.close) db.close();
    } catch (_) {}
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

