const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const db = require('../db/database');
const { requireRole } = require('../middleware/auth');
const { sendEmail } = require('../utils/email');
const { logAction } = require('../utils/audit');
const config = require('../config');

const router = express.Router();
const yetkili = requireRole('coordinator', 'admin');

// Multer yapılandırması (Ortak Duyuru Ekleri için)
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'duyurular');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'ek_' + uniqueSuffix + ext);
  }
});
const upload = multer({ 
  storage: storage,
  limits: { fileSize: config.MAX_FILE_SIZE_MB * 1024 * 1024 }
});

// --- Ortak Duyurular: Form ve Geçmiş Liste ---
router.get('/ortak-duyurular', yetkili, (req, res) => {
  const rows = db
    .prepare(
      `SELECT d.*, u.full_name AS ekleyen_ad, u.email AS ekleyen_eposta
       FROM ortak_duyurular d LEFT JOIN users u ON u.id = d.created_by
       ORDER BY d.id DESC`
    )
    .all();

  const kisiler = db.prepare('SELECT * FROM ortak_duyuru_kisiler ORDER BY ad_soyad ASC').all();

  res.render('ortak-duyurular', {
    rows,
    kisiler,
    err: req.query.hata || null,
    msg: req.query.ok ? 'E-postalar başarıyla gönderildi ve duyuru kaydedildi.' : null,
    kisiMsg: req.query.kisiOk ? 'Mail başarıyla eklendi/silindi.' : null,
  });
});

// --- Yeni Kişi Kaydet (Adres Defteri) ---
router.post('/ortak-duyurular/kisi-ekle', yetkili, (req, res) => {
  const adSoyad = String(req.body.ad_soyad || '').trim();
  const emailRaw = String(req.body.email || '').trim();

  if (!adSoyad || !emailRaw) {
    return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('Başlık ve E-posta zorunludur.'));
  }

  // Çoklu mail girişini desteklemek için ayır, temizle ve birleştir
  const emailList = emailRaw
    .split(/[,;\n]+/)
    .map(e => e.trim())
    .filter(e => e.length > 0);

  if (emailList.length === 0) {
    return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('Geçerli bir e-posta adresi bulunamadı.'));
  }

  const email = [...new Set(emailList)].join(', ');

  try {
    db.prepare('INSERT INTO ortak_duyuru_kisiler (ad_soyad, email, created_by) VALUES (?, ?, ?)')
      .run(adSoyad, email, req.session.user.id);
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('Bu mail grubu/adresi zaten kayıtlı.'));
    }
    return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('Bir hata oluştu.'));
  }

  res.redirect('/ortak-duyurular?kisiOk=1');
});

// --- Kişi Sil (Adres Defteri) ---
router.post('/ortak-duyurular/kisi-sil/:id', yetkili, (req, res) => {
  db.prepare('DELETE FROM ortak_duyuru_kisiler WHERE id = ?').run(req.params.id);
  res.redirect('/ortak-duyurular?kisiOk=1');
});

// --- Ortak Duyuru Gönder (E-posta ile) ---
// upload.array('ekler', 10) -> en fazla 10 dosya eklemeye izin veriyoruz
router.post('/ortak-duyurular/gonder', yetkili, upload.array('ekler', 10), async (req, res) => {
  const baslik = String(req.body.baslik || '').trim();
  const icerik = String(req.body.icerik || '').trim();
  let alicilarRaw = String(req.body.alicilar || '').trim();
  
  // Checkbox'lardan gelen kayıtlı kişiler
  let secilenKisiler = req.body.secilen_kisiler || [];
  if (!Array.isArray(secilenKisiler)) {
    secilenKisiler = [secilenKisiler];
  }

  // Manuel yazılanlar ve checkbox'tan gelenleri birleştir
  const manuelAlicilar = alicilarRaw
    .split(/[,;\n]+/)
    .map((email) => email.trim())
    .filter((email) => email.length > 0);

  const alicilarDizisi = [...manuelAlicilar, ...secilenKisiler];

  if (!baslik || !icerik) {
    return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('Başlık ve içerik zorunludur.'));
  }

  if (alicilarDizisi.length === 0) {
    return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('Geçerli bir e-posta adresi bulunamadı.'));
  }

  const uniqueAlicilar = [...new Set(alicilarDizisi)];
  const alicilarStr = uniqueAlicilar.join(', ');

  const htmlIcerik = `<div style="font-family: sans-serif; line-height: 1.6;">
    <h2>${baslik}</h2>
    <div>${icerik}</div>
    <hr style="margin-top: 30px;">
    <small>Bu otomatik bir mesajdır. Erasmus Belge Yönetim Sistemi üzerinden gönderilmiştir.</small>
  </div>`;

  // Nodemailer için ekleri (attachments) hazırla
  const attachments = [];
  const dbEkler = []; // Veritabanına kaydetmek için

  if (req.files && req.files.length > 0) {
    req.files.forEach(file => {
      attachments.push({
        filename: file.originalname,
        path: file.path
      });
      // Veritabanına path'in relative (göreceli) versiyonunu kaydediyoruz
      dbEkler.push({
        originalname: file.originalname,
        filename: file.filename,
        path: `/uploads/duyurular/${file.filename}`
      });
    });
  }

  // E-postayı eklerle birlikte gönder
  const isSent = await sendEmail(uniqueAlicilar, baslik, htmlIcerik, attachments);

  if (!isSent) {
    return res.redirect('/ortak-duyurular?hata=' + encodeURIComponent('E-posta gönderiminde bir sorun oluştu. SMTP ayarlarını kontrol edin.'));
  }

  // Veritabanına kaydet
  db.prepare('INSERT INTO ortak_duyurular (baslik, icerik, alicilar, ekler, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(baslik, icerik, alicilarStr, JSON.stringify(dbEkler), req.session.user.id);
    
  logAction(req, 'ortak_duyuru_gonder', `${baslik} (${uniqueAlicilar.length} kişiye gönderildi)`);

  res.redirect('/ortak-duyurular?ok=1');
});

// --- Ortak Duyuru Sil ---
router.post('/ortak-duyurular/:id/sil', yetkili, (req, res) => {
  const d = db.prepare('SELECT * FROM ortak_duyurular WHERE id = ?').get(req.params.id);
  if (d) {
    db.prepare('DELETE FROM ortak_duyurular WHERE id = ?').run(d.id);
    // Varsa dosyaları diskten sil
    if (d.ekler) {
      try {
        const eklerListesi = JSON.parse(d.ekler);
        eklerListesi.forEach(ek => {
          const filePath = path.join(__dirname, '..', ek.path);
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
          }
        });
      } catch (e) {
        // Parse hatası veya dosya silme hatasını yoksay
      }
    }
    logAction(req, 'ortak_duyuru_sil', `${d.baslik} (id ${d.id})`);
  }
  res.redirect('/ortak-duyurular?ok=1');
});

// Yüklenen ekleri indirmek için route (isteğe bağlı güvenlik eklenebilir)
router.get('/uploads/duyurular/:filename', (req, res) => {
  const filePath = path.join(__dirname, '..', 'uploads', 'duyurular', req.params.filename);
  if (fs.existsSync(filePath)) {
    res.sendFile(filePath);
  } else {
    res.status(404).send('Dosya bulunamadı.');
  }
});

module.exports = router;
