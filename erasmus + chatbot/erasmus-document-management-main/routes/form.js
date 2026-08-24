// Form Modülü: Google Form → Excel/CSV → Sistem Formu
// Şablon yönetimi, form atama, kullanıcı yanıtlama, koordinatör onay/red, toplu görüntüleme

const path = require('path');
const fs   = require('fs');
const express = require('express');
const multer  = require('multer');
const XLSX    = require('xlsx');

const db = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { logAction } = require('../utils/audit');
const q = require('../utils/queries');

const router = express.Router();

// ─── Multer: bellek içi (Excel/CSV parse için diske yazma) ──────────────────
const uploadMem = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter(req, file, cb) {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname);
    if (ok) return cb(null, true);
    cb(new Error('Yalnızca .xlsx, .xls veya .csv dosyası yüklenebilir.'));
  },
});

// ─── Desteklenen soru türleri ────────────────────────────────────────────────
const GECERLI_TURLER = [
  'kisa_yanit',
  'paragraf',
  'coktan_secmeli',
  'onay_kutulari',
  'dogrusal_olcek',
  'bolum_aciklama',
  'tarih',
  'coktan_secmeli_tablo',
  'onay_kutusu_tablosu',
  'acilir_menu'
];

// ─── Yardımcılar ────────────────────────────────────────────────────────────
function normalize(s) {
  return String(s || '')
    .toLocaleLowerCase('tr')
    .replace(/\s+/g, '_')
    .trim();
}

/**
 * Excel / CSV buffer'ını parse edip soru dizisi döner.
 * İki format desteklenir:
 *   1) Bizim standart şablonumuz (soru_no, tur, soru_metni, …)
 *   2) Google Form "Yanıtlar" CSV export'u (otomatik algılanır)
 */
function parseFile(buffer, originalname) {
  // Sadece Excel: SheetJS ile oku
  const wb = XLSX.read(buffer, { type: 'buffer', raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

  if (!rows || rows.length === 0) throw new Error('Dosya boş veya okunamıyor.');

  const firstRow = rows[0];
  const keys = Object.keys(firstRow).map(normalize);

  // Standart şablon (soru_no sütunu var)
  if (keys.includes('soru_no') || keys.includes('tur')) {
    return parseStandardRows(rows);
  }

  throw new Error('Geçersiz Excel formatı. Lütfen örnek Excel şablonunu kullanın.');
}

function parseStandardRows(rows) {
  const sorular = [];
  rows.forEach((row, i) => {
    const tur = String(row['tur'] || row['Tur'] || row['TUR'] || '').trim().toLowerCase().replace(/\s/g, '_');
    const metin = String(
      row['soru_metni'] || row['Soru Metni'] || row['SORU_METNI'] || row['Soru_Metni'] || ''
    ).trim();
    if (!metin) return; // boş satırı atla

    const gecerliTur = GECERLI_TURLER.includes(tur) ? tur : 'kisa_yanit';

    const seceneklerRaw = String(
      row['secenekler'] || row['Seçenekler'] || row['SECENEKLER'] || ''
    ).trim();

    let seceneklerData;
    if (gecerliTur === 'coktan_secmeli_tablo' || gecerliTur === 'onay_kutusu_tablosu') {
      try {
        const parts = seceneklerRaw.split('***');
        if (parts.length >= 2) {
          const rowsPart = parts[0] || '';
          const colsPart = parts[1] || '';
          
          const rowsMatch = rowsPart.match(/\[(.*?)\]/);
          const colsMatch = colsPart.match(/\[(.*?)\]/);
          
          const rows = rowsMatch ? rowsMatch[1].split('|').map(s => s.trim()).filter(Boolean) : [];
          const cols = colsMatch ? colsMatch[1].split('|').map(s => s.trim()).filter(Boolean) : [];
          
          seceneklerData = { rows, cols };
        } else {
          // Fallback parsing for legacy format or json
          try { 
            seceneklerData = JSON.parse(seceneklerRaw); 
          } catch { 
            seceneklerData = { rows: [], cols: [] }; 
          }
        }
      } catch (e) {
        seceneklerData = { rows: [], cols: [] };
      }
    } else {
      seceneklerData = seceneklerRaw ? seceneklerRaw.split('|').map((s) => s.trim()).filter(Boolean) : [];
    }

    const minVal = parseInt(row['olcek_min'] || row['Ölçek Min'] || 1, 10) || 1;
    const maxVal = parseInt(row['olcek_max'] || row['Ölçek Max'] || 5, 10) || 5;
    const zorunluRaw = String(row['zorunlu'] || row['Zorunlu'] || 'EVET').trim().toUpperCase();
    const zorunlu = zorunluRaw !== 'HAYIR' ? 1 : 0;

    sorular.push({
      sira: i,
      tur: gecerliTur,
      soru_metni: metin,
      secenekler: JSON.stringify(seceneklerData),
      olcek_min: minVal,
      olcek_max: maxVal,
      olcek_min_label: String(row['olcek_min_label'] || row['Min Label'] || '').trim(),
      olcek_max_label: String(row['olcek_max_label'] || row['Max Label'] || '').trim(),
      zorunlu,
      aciklama: String(row['aciklama'] || row['Açıklama'] || '').trim() || null,
    });
  });

  if (sorular.length === 0) throw new Error('Dosyada geçerli soru bulunamadı. Sütun adlarını kontrol edin.');
  return sorular;
}




// ─────────────────────────────────────────────────────────────────────────────
// KOORDINATÖR: Form Şablonları
// ─────────────────────────────────────────────────────────────────────────────

// Şablon listesi
router.get('/form-sablonlari', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonlar = db
    .prepare(
      `SELECT fs.*, u.email as olusturan,
              (SELECT COUNT(*) FROM form_sorular WHERE sablon_id = fs.id) as soru_sayisi,
              (SELECT COUNT(*) FROM mobility_formlar WHERE sablon_id = fs.id) as hareketlilik_sayisi
       FROM form_sablonlari fs LEFT JOIN users u ON u.id = fs.created_by
       WHERE fs.is_deleted = 0
       ORDER BY fs.created_at DESC`
    )
    .all();
  res.render('form-sablon-listesi', { sablonlar, msg: req.query.msg || null, err: req.query.err || null });
});

// Import sayfası
router.get('/form-sablonlari/yeni', requireRole('coordinator', 'admin'), (req, res) => {
  res.render('form-sablon-import', { err: null });
});

// Örnek Excel şablonu indir
router.get('/form-sablonlari/ornek-excel', requireRole('coordinator', 'admin'), (req, res) => {
  const ornek = [
    {
      soru_no: 1, tur: 'bolum_aciklama', soru_metni: 'Genel Değerlendirme', secenekler: '',
      olcek_min: '', olcek_max: '', olcek_min_label: '', olcek_max_label: '', zorunlu: 'HAYIR',
      aciklama: 'Bu bölümde Erasmus deneyiminizi değerlendirin.',
    },
    {
      soru_no: 2, tur: 'dogrusal_olcek', soru_metni: 'Gidilen ülkeyi genel olarak değerlendirin', secenekler: '',
      olcek_min: 1, olcek_max: 5, olcek_min_label: 'Çok Kötü', olcek_max_label: 'Çok İyi', zorunlu: 'EVET',
      aciklama: '',
    },
    {
      soru_no: 3, tur: 'coktan_secmeli', soru_metni: 'Konaklama türünüz neydi?',
      secenekler: 'Yurt,Özel daire,Aile yanı,Diğer',
      olcek_min: '', olcek_max: '', olcek_min_label: '', olcek_max_label: '', zorunlu: 'EVET', aciklama: '',
    },
    {
      soru_no: 4, tur: 'onay_kutulari', soru_metni: 'Katıldığınız etkinlikler (birden fazla seçebilirsiniz)',
      secenekler: 'Kültürel,Akademik,Spor,Sosyal',
      olcek_min: '', olcek_max: '', olcek_min_label: '', olcek_max_label: '', zorunlu: 'HAYIR', aciklama: '',
    },
    {
      soru_no: 5, tur: 'kisa_yanit', soru_metni: 'Gittiğiniz şehir', secenekler: '',
      olcek_min: '', olcek_max: '', olcek_min_label: '', olcek_max_label: '', zorunlu: 'EVET', aciklama: '',
    },
    {
      soru_no: 6, tur: 'paragraf', soru_metni: 'Erasmus deneyimlerinizi kısaca anlatın', secenekler: '',
      olcek_min: '', olcek_max: '', olcek_min_label: '', olcek_max_label: '', zorunlu: 'EVET', aciklama: '',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(ornek);
  // Sütun genişlikleri
  ws['!cols'] = [
    { wch: 8 }, { wch: 18 }, { wch: 45 }, { wch: 35 },
    { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 10 }, { wch: 40 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Form Şablonu');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="form_sablonu_ornek.xlsx"');
  res.end(buf);
});

// Mevcut şablonu Excel olarak indir
router.get('/form-sablonlari/:id/indir', requireRole('coordinator', 'admin'), (req, res) => {
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ? AND is_deleted = 0').get(req.params.id);
  if (!sablon) return res.redirect('/form-sablonlari?err=' + encodeURIComponent('Şablon bulunamadı.'));

  const sorular = db.prepare('SELECT * FROM form_sorular WHERE sablon_id = ? ORDER BY sira, id').all(sablon.id);

  const rows = sorular.map((s, i) => {
    let seceneklerStr = '';
    try {
      const parsed = JSON.parse(s.secenekler || '[]');
      if (s.tur === 'coktan_secmeli_tablo' || s.tur === 'onay_kutusu_tablosu') {
        const r = Array.isArray(parsed.rows) ? parsed.rows.join('|') : '';
        const c = Array.isArray(parsed.cols) ? parsed.cols.join('|') : '';
        seceneklerStr = `[${r}]***[${c}]`;
      } else if (Array.isArray(parsed)) {
        seceneklerStr = parsed.join('|');
      }
    } catch (e) {
      seceneklerStr = s.secenekler || '';
    }

    return {
      soru_no:         i + 1,
      tur:             s.tur,
      soru_metni:      s.soru_metni,
      secenekler:      seceneklerStr,
      olcek_min:       s.olcek_min != null ? s.olcek_min : '',
      olcek_max:       s.olcek_max != null ? s.olcek_max : '',
      olcek_min_label: s.olcek_min_label || '',
      olcek_max_label: s.olcek_max_label || '',
      zorunlu:         s.zorunlu ? 'EVET' : 'HAYIR',
      aciklama:        s.aciklama || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 8 }, { wch: 20 }, { wch: 50 }, { wch: 40 },
    { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 10 }, { wch: 40 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Form Sablonu');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  // Dosya adı: Türkçe ve özel karakterleri temizle, ASCII güvenli yap
  const dosyaAdiAscii = 'form_sablonu_' + sablon.id + '.xlsx';
  // RFC 5987 ile orijinal adı da gönder (destekleyen tarayıcılarda Türkçe görünür)
  const dosyaAdiUtf8 = encodeURIComponent(sablon.ad.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') + '.xlsx');

  logAction(req, 'form_sablon_indir', `${sablon.ad} (id ${sablon.id})`);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition',
    `attachment; filename="${dosyaAdiAscii}"; filename*=UTF-8''${dosyaAdiUtf8}`);
  res.send(buf);
});

// Excel import — POST
router.post(
  '/form-sablonlari/import',
  requireRole('coordinator', 'admin'),
  (req, res) => {
    uploadMem.single('dosya')(req, res, (err) => {
      if (err) {
        return res.status(400).render('form-sablon-import', { err: err.message });
      }
      if (!req.file) {
        return res.status(400).render('form-sablon-import', { err: 'Lütfen bir dosya seçin.' });
      }

      const formAd = String(req.body.form_adi || '').trim();
      if (!formAd) {
        return res.status(400).render('form-sablon-import', { err: 'Form adı zorunludur.' });
      }

      let sorular;
      try {
        sorular = parseFile(req.file.buffer, req.file.originalname);
      } catch (parseErr) {
        return res.status(400).render('form-sablon-import', { err: parseErr.message });
      }

      // Şablonu kaydet
      const sablon = db
        .prepare('INSERT INTO form_sablonlari (ad, aciklama, created_by) VALUES (?, ?, ?)')
        .run(formAd, String(req.body.form_aciklama || '').trim() || null, req.session.user.id);
      const sablonId = sablon.lastInsertRowid;

      const insSoru = db.prepare(
        `INSERT INTO form_sorular
         (sablon_id, sira, tur, soru_metni, secenekler, olcek_min, olcek_max,
          olcek_min_label, olcek_max_label, zorunlu, aciklama)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      sorular.forEach((s) =>
        insSoru.run(
          sablonId, s.sira, s.tur, s.soru_metni, s.secenekler,
          s.olcek_min, s.olcek_max, s.olcek_min_label, s.olcek_max_label,
          s.zorunlu, s.aciklama
        )
      );

      logAction(req, 'form_sablon_olustur', `${formAd} (id ${sablonId}, ${sorular.length} soru)`);
      res.redirect('/form-sablonlari?msg=' + encodeURIComponent(`"${formAd}" şablonu oluşturuldu (${sorular.length} soru).`));
    });
  }
);

// Şablon önizleme (soruları listele)
router.get('/form-sablonlari/:id/onizle', requireRole('coordinator', 'admin'), (req, res) => {
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(req.params.id);
  if (!sablon) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Şablon bulunamadı.' });
  const sorular = db.prepare('SELECT * FROM form_sorular WHERE sablon_id = ? ORDER BY sira, id').all(sablon.id);
  sorular.forEach((s) => {
    try { s._secenekler = JSON.parse(s.secenekler || '[]'); } catch { s._secenekler = []; }
  });
  res.render('form-onizle', { sablon, sorular });
});

// Şablon sil
router.post('/form-sablonlari/:id/sil', requireRole('coordinator', 'admin'), (req, res) => {
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(req.params.id);
  if (!sablon) return res.redirect('/form-sablonlari?err=' + encodeURIComponent('Şablon bulunamadı.'));
  db.prepare('UPDATE form_sablonlari SET is_deleted = 1 WHERE id = ?').run(sablon.id);
  logAction(req, 'form_sablon_sil', `${sablon.ad} (id ${sablon.id})`);
  res.redirect('/form-sablonlari?msg=' + encodeURIComponent(`"${sablon.ad}" şablonu silindi.`));
});

// Şablon Adı ve Açıklama Güncelle
router.post('/form-sablonlari/:id/guncelle', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.redirect('/form-sablonlari?err=' + encodeURIComponent('Şablon bulunamadı.'));
  
  const ad = String(req.body.ad || '').trim();
  const aciklama = String(req.body.aciklama || '').trim();
  
  if (!ad) return res.redirect(`/form-sablonlari/${sablonId}/duzenle?err=` + encodeURIComponent('Şablon adı boş olamaz.'));
  
  db.prepare('UPDATE form_sablonlari SET ad = ?, aciklama = ? WHERE id = ?').run(ad, aciklama, sablonId);
  logAction(req, 'form_sablon_guncelle', `${ad} (id ${sablonId})`);
  res.redirect(`/form-sablonlari/${sablonId}/duzenle?msg=` + encodeURIComponent('Şablon detayları güncellendi.'));
});

// Şablon Kopyala
router.post('/form-sablonlari/:id/kopyala', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.redirect('/form-sablonlari?err=' + encodeURIComponent('Şablon bulunamadı.'));

  const yeniAd = sablon.ad + ' (Kopya)';
  
  db.transaction(() => {
    // Yeni şablonu oluştur
    const result = db.prepare('INSERT INTO form_sablonlari (ad, aciklama, created_by) VALUES (?, ?, ?)')
      .run(yeniAd, sablon.aciklama, req.session.user.id);
    const yeniSablonId = result.lastInsertRowid;

    // Soruları kopyala
    const sorular = db.prepare('SELECT * FROM form_sorular WHERE sablon_id = ?').all(sablonId);
    const insertSoru = db.prepare(`
      INSERT INTO form_sorular (sablon_id, sira, tur, soru_metni, secenekler, olcek_min, olcek_max, olcek_min_label, olcek_max_label, zorunlu, aciklama)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    sorular.forEach(s => {
      insertSoru.run(
        yeniSablonId, s.sira, s.tur, s.soru_metni, s.secenekler,
        s.olcek_min, s.olcek_max, s.olcek_min_label, s.olcek_max_label,
        s.zorunlu, s.aciklama
      );
    });
    
    logAction(req, 'form_sablon_kopyala', `Orijinal ID: ${sablonId}, Yeni ID: ${yeniSablonId}`);
  })();

  res.redirect('/form-sablonlari?msg=' + encodeURIComponent('Şablon başarıyla kopyalandı.'));
});

// Şablon Düzenleme Sayfası (Doğrudan Ana Şablon)
router.get('/form-sablonlari/:id/duzenle', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Şablon bulunamadı.' });

  let sorular = db.prepare('SELECT * FROM form_sorular WHERE sablon_id = ? ORDER BY sira, id').all(sablonId);
  sorular.forEach((s) => {
    try { s._secenekler = JSON.parse(s.secenekler || '[]'); } catch { s._secenekler = []; }
  });

  // mobility objesini boş/geçersiz gönderiyoruz ki form-duzenle.ejs ana şablon modunda olduğunu anlasın
  res.render('form-duzenle', { mobility: null, sablon, sorular, turler: GECERLI_TURLER, msg: req.query.msg || null, err: req.query.err || null });
});

// Şablona Doğrudan Soru Ekle
router.post('/form-sablonlari/:id/soru-ekle', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.redirect('/form-sablonlari?err=' + encodeURIComponent('Şablon bulunamadı.'));

  const maxSira = db.prepare('SELECT COALESCE(MAX(sira),0) as m FROM form_sorular WHERE sablon_id = ?').get(sablonId).m;

  const tur    = GECERLI_TURLER.includes(req.body.tur) ? req.body.tur : 'kisa_yanit';
  const metni  = String(req.body.soru_metni || '').trim();
  if (!metni) return res.redirect(`/form-sablonlari/${sablonId}/duzenle?err=${encodeURIComponent('Soru metni boş olamaz.')}`);

  let seceneklerData;
  if (tur === 'coktan_secmeli_tablo') {
    const r = String(req.body.tablo_satirlar||'').split('|').map(x=>x.trim()).filter(Boolean);
    const c = String(req.body.tablo_sutunlar||'').split('|').map(x=>x.trim()).filter(Boolean);
    seceneklerData = JSON.stringify({ rows: r.length?r:['Satır 1'], cols: c.length?c:['Sütun 1'] });
  } else if (tur === 'coktan_secmeli' || tur === 'onay_kutulari') {
    const arr = String(req.body.secenekler||'').split('|').map(x=>x.trim()).filter(Boolean);
    seceneklerData = JSON.stringify(arr.length ? arr : ['Seçenek 1']);
  } else {
    seceneklerData = null;
  }

  const zorunlu = (req.body.zorunlu === 'EVET') ? 1 : 0;
  const aciklama = req.body.aciklama ? String(req.body.aciklama).trim() : null;
  const o_min = parseInt(req.body.olcek_min, 10) || 1;
  const o_max = parseInt(req.body.olcek_max, 10) || 5;
  const o_min_lbl = req.body.olcek_min_label ? String(req.body.olcek_min_label).trim() : null;
  const o_max_lbl = req.body.olcek_max_label ? String(req.body.olcek_max_label).trim() : null;

  db.prepare(`
    INSERT INTO form_sorular
    (sablon_id, sira, tur, soru_metni, secenekler, olcek_min, olcek_max, olcek_min_label, olcek_max_label, zorunlu, aciklama)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(sablonId, maxSira + 1, tur, metni, seceneklerData, o_min, o_max, o_min_lbl, o_max_lbl, zorunlu, aciklama);

  logAction(req, 'form_sablon_soru_ekle', `şablon ${sablonId}`);
  res.redirect(`/form-sablonlari/${sablonId}/duzenle?msg=${encodeURIComponent('Yeni soru şablona eklendi.')}`);
});

// Şablondan Doğrudan Soru Düzenle
router.post('/form-sablonlari/:id/soru/:soruId/duzenle', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const soruId   = req.params.soruId;
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.redirect('/form-sablonlari');

  const soru = db.prepare('SELECT id FROM form_sorular WHERE id = ? AND sablon_id = ?').get(soruId, sablonId);
  if (!soru) return res.redirect(`/form-sablonlari/${sablonId}/duzenle?err=${encodeURIComponent('Soru bulunamadı.')}`);

  const tur    = GECERLI_TURLER.includes(req.body.tur) ? req.body.tur : 'kisa_yanit';
  const metni  = String(req.body.soru_metni || '').trim();
  if (!metni) return res.redirect(`/form-sablonlari/${sablonId}/duzenle?err=${encodeURIComponent('Soru metni boş olamaz.')}`);

  let seceneklerData;
  if (tur === 'coktan_secmeli_tablo') {
    const r = String(req.body.tablo_satirlar||'').split('|').map(x=>x.trim()).filter(Boolean);
    const c = String(req.body.tablo_sutunlar||'').split('|').map(x=>x.trim()).filter(Boolean);
    seceneklerData = JSON.stringify({ rows: r.length?r:['Satır 1'], cols: c.length?c:['Sütun 1'] });
  } else if (tur === 'coktan_secmeli' || tur === 'onay_kutulari') {
    const arr = String(req.body.secenekler||'').split('|').map(x=>x.trim()).filter(Boolean);
    seceneklerData = JSON.stringify(arr.length ? arr : ['Seçenek 1']);
  } else {
    seceneklerData = null;
  }

  const zorunlu = (req.body.zorunlu === 'EVET') ? 1 : 0;
  const aciklama = req.body.aciklama ? String(req.body.aciklama).trim() : null;
  const o_min = parseInt(req.body.olcek_min, 10) || 1;
  const o_max = parseInt(req.body.olcek_max, 10) || 5;
  const o_min_lbl = req.body.olcek_min_label ? String(req.body.olcek_min_label).trim() : null;
  const o_max_lbl = req.body.olcek_max_label ? String(req.body.olcek_max_label).trim() : null;

  db.prepare(`
    UPDATE form_sorular
    SET tur = ?, soru_metni = ?, secenekler = ?, olcek_min = ?, olcek_max = ?,
        olcek_min_label = ?, olcek_max_label = ?, zorunlu = ?, aciklama = ?
    WHERE id = ? AND sablon_id = ?
  `).run(tur, metni, seceneklerData, o_min, o_max, o_min_lbl, o_max_lbl, zorunlu, aciklama, soruId, sablonId);

  logAction(req, 'form_sablon_soru_duzenle', `soru ${soruId}, şablon ${sablonId}`);
  res.redirect(`/form-sablonlari/${sablonId}/duzenle?msg=${encodeURIComponent('Soru güncellendi.')}`);
});

// Şablondan Doğrudan Soru Sil
router.post('/form-sablonlari/:id/soru/:soruId/sil', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const soruId   = req.params.soruId;
  db.prepare('DELETE FROM form_sorular WHERE id = ? AND sablon_id = ?').run(soruId, sablonId);
  logAction(req, 'form_sablon_soru_sil', `soru ${soruId}, şablon ${sablonId}`);
  res.redirect(`/form-sablonlari/${sablonId}/duzenle?msg=${encodeURIComponent('Soru silindi.')}`);
});

// Şablon Sıra Güncelle
router.post('/form-sablonlari/:id/sira-kaydet', requireRole('coordinator', 'admin'), (req, res) => {
  const sablonId = req.params.id;
  const order = req.body.siralar || []; // [soruId, soruId, ...]
  const stmt = db.prepare('UPDATE form_sorular SET sira = ? WHERE id = ? AND sablon_id = ?');
  const updateMany = db.transaction((arr) => {
    arr.forEach((sId, index) => stmt.run(index + 1, sId, sablonId));
  });
  updateMany(order);
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// YARDIMCI: Şablondan mobility_sorular'a snapshot kopyası
// ─────────────────────────────────────────────────────────────────────────────
function snapshotOlustur(mobilityId, sablonId) {
  const sorular = db.prepare('SELECT * FROM form_sorular WHERE sablon_id = ? ORDER BY sira, id').all(sablonId);
  const ins = db.prepare(
    `INSERT INTO mobility_sorular
     (mobility_id, sablon_id, sira, tur, soru_metni, secenekler,
      olcek_min, olcek_max, olcek_min_label, olcek_max_label, zorunlu, aciklama)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  sorular.forEach((s, i) =>
    ins.run(mobilityId, sablonId, i, s.tur, s.soru_metni, s.secenekler,
      s.olcek_min, s.olcek_max, s.olcek_min_label, s.olcek_max_label, s.zorunlu, s.aciklama)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// KOORDINATÖR: Hareketliliğe form ata / kaldır
// ─────────────────────────────────────────────────────────────────────────────

router.post('/hareketlilik/:id/form-ata', requireRole('coordinator', 'admin'), (req, res) => {
  const mobility = q.getMobility(req.params.id);
  if (!mobility) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Hareketlilik bulunamadı.' });

  const sablonId = parseInt(req.body.sablon_id, 10);
  const sablon = db.prepare('SELECT id FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.redirect('/hareketlilik/' + mobility.id + '?hata=' + encodeURIComponent('Geçersiz form şablonu.'));

  // Zaten atanmış mı kontrol et
  const mevcut = db.prepare('SELECT id FROM mobility_formlar WHERE mobility_id = ? AND sablon_id = ?').get(mobility.id, sablonId);
  if (!mevcut) {
    db.prepare('INSERT INTO mobility_formlar (mobility_id, sablon_id) VALUES (?, ?)').run(mobility.id, sablonId);
    // Snapshot oluştur
    db.transaction(snapshotOlustur)(mobility.id, sablonId);
  }

  logAction(req, 'form_ata', `hareketlilik ${mobility.id}, şablon ${sablonId}`);
  res.redirect('/hareketlilik/' + mobility.id + '?msg=' + encodeURIComponent('Form hareketliliğe atandı.'));
});

router.post('/hareketlilik/:id/form-kaldir', requireRole('coordinator', 'admin'), (req, res) => {
  const mobilityId = req.params.id;
  const sablonId = parseInt(req.body.sablon_id, 10);
  db.prepare('DELETE FROM mobility_formlar WHERE mobility_id = ? AND sablon_id = ?').run(mobilityId, sablonId);
  db.prepare('DELETE FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ?').run(mobilityId, sablonId);
  db.prepare('DELETE FROM form_yanitlar WHERE mobility_id = ? AND sablon_id = ?').run(mobilityId, sablonId);
  logAction(req, 'form_kaldir', `hareketlilik ${mobilityId}, şablon ${sablonId}`);
  res.redirect('/hareketlilik/' + mobilityId);
});

// ─────────────────────────────────────────────────────────────────────────────
// KOORDINATÖR: Hareketliliğe özel form soruları düzenleme
// ─────────────────────────────────────────────────────────────────────────────

// Düzenleme sayfası
router.get('/hareketlilik/:id/form/:sabId/duzenle', requireRole('coordinator', 'admin'), (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;

  const mobility = q.getMobility(mobilityId);
  if (!mobility) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Hareketlilik bulunamadı.' });

  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Şablon bulunamadı.' });

  const baglanti = db.prepare('SELECT 1 FROM mobility_formlar WHERE mobility_id = ? AND sablon_id = ?').get(mobilityId, sablonId);
  if (!baglanti) return res.redirect('/hareketlilik/' + mobilityId);

  let sorular = db.prepare('SELECT * FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ? ORDER BY sira, id').all(mobilityId, sablonId);
  sorular.forEach((s) => {
    try { s._secenekler = JSON.parse(s.secenekler || '[]'); } catch { s._secenekler = []; }
  });

  res.render('form-duzenle', { mobility, sablon, sorular, turler: GECERLI_TURLER, msg: req.query.msg || null, err: req.query.err || null });
});

// Soru ekle
router.post('/hareketlilik/:id/form/:sabId/soru-ekle', requireRole('coordinator', 'admin'), (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;

  const baglanti = db.prepare('SELECT 1 FROM mobility_formlar WHERE mobility_id = ? AND sablon_id = ?').get(mobilityId, sablonId);
  if (!baglanti) return res.redirect('/hareketlilik/' + mobilityId);

  const maxSira = db.prepare('SELECT COALESCE(MAX(sira),0) as m FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ?').get(mobilityId, sablonId).m;

  const tur    = GECERLI_TURLER.includes(req.body.tur) ? req.body.tur : 'kisa_yanit';
  const metni  = String(req.body.soru_metni || '').trim();
  if (!metni) return res.redirect(`/hareketlilik/${mobilityId}/form/${sablonId}/duzenle?err=${encodeURIComponent('Soru metni boş olamaz.')}`);

  let seceneklerData;
  if (tur === 'coktan_secmeli_tablo') {
    seceneklerData = {
      rows: String(req.body.tablo_satirlar || '').split('|').map((s) => s.trim()).filter(Boolean),
      cols: String(req.body.tablo_sutunlar || '').split('|').map((s) => s.trim()).filter(Boolean)
    };
  } else {
    seceneklerData = String(req.body.secenekler || '').split('|').map((s) => s.trim()).filter(Boolean);
  }
  const secenekler = JSON.stringify(seceneklerData);

  const olcekMin  = parseInt(req.body.olcek_min,  10) || 1;
  const olcekMax  = parseInt(req.body.olcek_max,  10) || 5;
  const zorunlu   = req.body.zorunlu === 'EVET' ? 1 : 0;
  const aciklama  = String(req.body.aciklama || '').trim() || null;

  db.prepare(
    `INSERT INTO mobility_sorular (mobility_id, sablon_id, sira, tur, soru_metni, secenekler,
     olcek_min, olcek_max, olcek_min_label, olcek_max_label, zorunlu, aciklama)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(mobilityId, sablonId, maxSira + 1, tur, metni, secenekler,
        olcekMin, olcekMax,
        String(req.body.olcek_min_label || '').trim(),
        String(req.body.olcek_max_label || '').trim(),
        zorunlu, aciklama);

  logAction(req, 'mob_soru_ekle', `hareketlilik ${mobilityId}, şablon ${sablonId}`);
  res.redirect(`/hareketlilik/${mobilityId}/form/${sablonId}/duzenle?msg=${encodeURIComponent('Soru eklendi.')}`);
});

// Soru düzenle (POST)
router.post('/hareketlilik/:id/form/:sabId/soru/:soruId/duzenle', requireRole('coordinator', 'admin'), (req, res) => {
  const { id: mobilityId, sabId: sablonId, soruId } = req.params;

  const soru = db.prepare('SELECT * FROM mobility_sorular WHERE id = ? AND mobility_id = ? AND sablon_id = ?').get(soruId, mobilityId, sablonId);
  if (!soru) return res.redirect(`/hareketlilik/${mobilityId}/form/${sablonId}/duzenle?err=${encodeURIComponent('Soru bulunamadı.')}`);

  const tur    = GECERLI_TURLER.includes(req.body.tur) ? req.body.tur : soru.tur;
  const metni  = String(req.body.soru_metni || '').trim() || soru.soru_metni;

  let seceneklerData;
  if (tur === 'coktan_secmeli_tablo') {
    seceneklerData = {
      rows: String(req.body.tablo_satirlar || '').split('|').map((s) => s.trim()).filter(Boolean),
      cols: String(req.body.tablo_sutunlar || '').split('|').map((s) => s.trim()).filter(Boolean)
    };
  } else {
    seceneklerData = String(req.body.secenekler || '').split('|').map((s) => s.trim()).filter(Boolean);
  }
  const secenekler = JSON.stringify(seceneklerData);

  const olcekMin  = parseInt(req.body.olcek_min,  10) || soru.olcek_min;
  const olcekMax  = parseInt(req.body.olcek_max,  10) || soru.olcek_max;
  const zorunlu   = req.body.zorunlu === 'EVET' ? 1 : 0;
  const aciklama  = String(req.body.aciklama || '').trim() || null;

  db.prepare(
    `UPDATE mobility_sorular SET tur=?, soru_metni=?, secenekler=?,
     olcek_min=?, olcek_max=?, olcek_min_label=?, olcek_max_label=?, zorunlu=?, aciklama=?
     WHERE id=?`
  ).run(tur, metni, secenekler, olcekMin, olcekMax,
        String(req.body.olcek_min_label || '').trim(),
        String(req.body.olcek_max_label || '').trim(),
        zorunlu, aciklama, soru.id);

  logAction(req, 'mob_soru_duzenle', `soru ${soruId}, hareketlilik ${mobilityId}`);
  res.redirect(`/hareketlilik/${mobilityId}/form/${sablonId}/duzenle?msg=${encodeURIComponent('Soru güncellendi.')}`);
});

// Soru sil
router.post('/hareketlilik/:id/form/:sabId/soru/:soruId/sil', requireRole('coordinator', 'admin'), (req, res) => {
  const { id: mobilityId, sabId: sablonId, soruId } = req.params;
  db.prepare('DELETE FROM mobility_sorular WHERE id = ? AND mobility_id = ? AND sablon_id = ?').run(soruId, mobilityId, sablonId);
  logAction(req, 'mob_soru_sil', `soru ${soruId}, hareketlilik ${mobilityId}`);
  res.redirect(`/hareketlilik/${mobilityId}/form/${sablonId}/duzenle?msg=${encodeURIComponent('Soru silindi.')}`);
});

// Sıra güncelle (JSON body: { siralar: [id, id, ...] })
router.post('/hareketlilik/:id/form/:sabId/sira-kaydet', requireRole('coordinator', 'admin'), (req, res) => {
  const { id: mobilityId, sabId: sablonId } = req.params;
  const siralar = req.body.siralar;
  if (!Array.isArray(siralar)) return res.status(400).json({ ok: false });
  const upd = db.prepare('UPDATE mobility_sorular SET sira=? WHERE id=? AND mobility_id=? AND sablon_id=?');
  siralar.forEach((soruId, i) => upd.run(i, soruId, mobilityId, sablonId));
  res.json({ ok: true });
});

// Şablondan sıfırla
router.post('/hareketlilik/:id/form/:sabId/sifirla', requireRole('coordinator', 'admin'), (req, res) => {
  const { id: mobilityId, sabId: sablonId } = req.params;
  db.prepare('DELETE FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ?').run(mobilityId, sablonId);
  db.transaction(snapshotOlustur)(mobilityId, sablonId);
  logAction(req, 'mob_form_sifirla', `hareketlilik ${mobilityId}, şablon ${sablonId}`);
  res.redirect(`/hareketlilik/${mobilityId}/form/${sablonId}/duzenle?msg=${encodeURIComponent('Sorular şablondan sıfırlandı.')}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// KULLANICI: Form doldur (AJAX/modal için JSON endpoint)
// ─────────────────────────────────────────────────────────────────────────────

// Form soruları + mevcut yanıt (varsa) — JSON döner, modal bunu kullanır
// mobility_sorular tablosunu kullanır (hareketliliğe özel snapshot)
router.get('/hareketlilik/:id/form/:sabId/veri', requireAuth, (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;
  const me = req.session.user;

  const baglanti = db.prepare('SELECT 1 FROM mobility_formlar WHERE mobility_id = ? AND sablon_id = ?').get(mobilityId, sablonId);
  if (!baglanti) return res.status(404).json({ error: 'Form bu hareketliliğe bağlı değil.' });

  const sablon  = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  const sorular = db.prepare('SELECT * FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ? ORDER BY sira, id').all(mobilityId, sablonId);
  sorular.forEach((s) => {
    try { s._secenekler = JSON.parse(s.secenekler || '[]'); } catch { s._secenekler = []; }
  });

  // Kullanıcının mevcut yanıtı
  const mevcutYanit = db
    .prepare('SELECT * FROM form_yanitlar WHERE mobility_id = ? AND sablon_id = ? AND user_id = ?')
    .get(mobilityId, sablonId, me.id);

  res.json({
    sablon,
    sorular,
    mevcutYanit: mevcutYanit
      ? { status: mevcutYanit.status, reject_reason: mevcutYanit.reject_reason, yanit: JSON.parse(mevcutYanit.yanit_json || '{}') }
      : null,
  });
});

// Yanıt gönder — kullanıcı
router.post('/hareketlilik/:id/form/:sabId/gonder', requireAuth, (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;
  const me = req.session.user;

  const mobility = db.prepare('SELECT * FROM mobilities WHERE id = ?').get(mobilityId);
  if (!mobility) return res.status(404).json({ ok: false, error: 'Hareketlilik bulunamadı.' });

  const baglanti = db.prepare('SELECT 1 FROM mobility_formlar WHERE mobility_id = ? AND sablon_id = ?').get(mobilityId, sablonId);
  if (!baglanti) return res.status(404).json({ ok: false, error: 'Form bu hareketliliğe bağlı değil.' });

  // Kullanıcı bu hareketliliğe atanmış mı?
  const canManage = me.role === 'admin' || me.role === 'coordinator';
  if (!canManage) {
    const atanmis = db.prepare('SELECT 1 FROM mobility_users WHERE mobility_id = ? AND user_id = ?').get(mobilityId, me.id);
    if (!atanmis) return res.status(403).json({ ok: false, error: 'Bu hareketliliğe atanmış değilsiniz.' });
    
    if (!q.preApprovedForUser(mobilityId, me.id)) {
      return res.status(403).json({ ok: false, error: 'Önce "Gitmeden Önce" belgelerinizin tamamı onaylanmalı.' });
    }
  }

  // Mevcut onaylı yanıt varsa yeniden gönderim yasak
  const mevcut = db
    .prepare('SELECT * FROM form_yanitlar WHERE mobility_id = ? AND sablon_id = ? AND user_id = ?')
    .get(mobilityId, sablonId, me.id);
  if (mevcut && mevcut.status === 'onaylandi') {
    return res.status(400).json({ ok: false, error: 'Bu form zaten onaylandı, yeniden gönderilemez.' });
  }

  // Soruları al + zorunlu kontrol — mobility_sorular'dan oku
  const sorular = db.prepare('SELECT * FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ? ORDER BY sira, id').all(mobilityId, sablonId);
  const yanitMap = {};
  const hatalar = [];

  sorular.forEach((soru) => {
    if (soru.tur === 'bolum_aciklama') return; // bilgi alanı, yanıt gerekmez

    const key = 'soru_' + soru.id;
    let val = req.body[key];

    if (soru.tur === 'onay_kutulari') {
      // Çoklu seçim → array
      val = Array.isArray(val) ? val : val ? [val] : [];
    } else if (typeof val === 'object' && val !== null) {
      // Grid tablolar objeler olarak gelir (ör: { "0": "İyi", "1": "Kötü" }), bunu bozmadan bırakıyoruz.
    } else {
      val = String(val || '').trim();
    }

    const bos = Array.isArray(val) ? val.length === 0 : val === '';
    if (soru.zorunlu && bos) {
      hatalar.push(`"${soru.soru_metni}" alanı zorunludur.`);
    }
    yanitMap[soru.id] = val;
  });

  if (hatalar.length > 0) {
    return res.status(400).json({ ok: false, errors: hatalar });
  }

  const yanitJson = JSON.stringify(yanitMap);

  if (mevcut) {
    // Reddedilmiş veya bekleyen → güncelle
    db.prepare(
      `UPDATE form_yanitlar SET yanit_json = ?, status = 'bekliyor', reject_reason = NULL,
       submitted_at = datetime('now'), reviewed_by = NULL, reviewed_at = NULL WHERE id = ?`
    ).run(yanitJson, mevcut.id);
  } else {
    db.prepare(
      'INSERT INTO form_yanitlar (mobility_id, sablon_id, user_id, yanit_json) VALUES (?, ?, ?, ?)'
    ).run(mobilityId, sablonId, me.id, yanitJson);
  }

  logAction(req, 'form_gonder', `hareketlilik ${mobilityId}, şablon ${sablonId}`);
  return res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// KOORDINATÖR: Yanıt inceleme (onayla / reddet)
// ─────────────────────────────────────────────────────────────────────────────

router.post('/hareketlilik/:id/form-yanitlar/:yanitId/incele', requireRole('coordinator', 'admin'), (req, res) => {
  const yanitId   = req.params.yanitId;
  const mobilityId = req.params.id;
  const me = req.session.user;

  const yanit = db.prepare('SELECT * FROM form_yanitlar WHERE id = ? AND mobility_id = ?').get(yanitId, mobilityId);
  if (!yanit) return res.status(404).json({ ok: false, error: 'Yanıt bulunamadı.' });

  const { action, reason } = req.body;
  let finalReason = String(reason || 'Belirtilmedi').trim();

  if (action === 'onayla') {
    db.prepare(
      `UPDATE form_yanitlar SET status = 'onaylandi', reject_reason = NULL,
       reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`
    ).run(me.id, yanit.id);
  } else if (action === 'reddet') {
    db.prepare(
      `UPDATE form_yanitlar SET status = 'reddedildi', reject_reason = ?,
       reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`
    ).run(finalReason, me.id, yanit.id);
  }

  logAction(req, action === 'onayla' ? 'form_yanit_onayla' : 'form_yanit_reddet', `yanıt ${yanitId}`);

  // E-posta gönderimi
  try {
    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(yanit.user_id);
    const sablon = db.prepare('SELECT ad FROM form_sablonlari WHERE id = ?').get(yanit.sablon_id);
    const mobility = q.getMobility(mobilityId);
    
    if (owner && owner.email && sablon && mobility) {
      const donem = mobility.donem || '';
      const tur = mobility.tur || '';
      const formName = sablon.ad;
      let subject, htmlBody;

      if (action === 'onayla') {
        subject = `✅ Form Onaylandı: ${formName}`;
        htmlBody = `
          <div style="font-family: sans-serif; line-height: 1.7; color: #333;">
            <h2 style="color: #27ae60;">✅ Formunuz Onaylandı</h2>
            <p>Sayın ${owner.full_name || owner.email},</p>
            <p>
              <strong>${donem} ${tur}</strong> hareketliliği kapsamında doldurduğunuz
              <strong>"${formName}"</strong> başlıklı form koordinatörünüz tarafından incelenmiş ve <strong>onaylanmıştır</strong>.
            </p>
            <p>Sisteme giriş yaparak detayları görüntüleyebilirsiniz.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <small style="color: #888;">Bu otomatik bir bildirimdir. KOSTU Erasmus Belge Yönetim Sistemi</small>
          </div>`;
      } else {
        subject = `❌ Form Reddedildi: ${formName}`;
        htmlBody = `
          <div style="font-family: sans-serif; line-height: 1.7; color: #333;">
            <h2 style="color: #c0392b;">❌ Formunuz Reddedildi</h2>
            <p>Sayın ${owner.full_name || owner.email},</p>
            <p>
              <strong>${donem} ${tur}</strong> hareketliliği kapsamında doldurduğunuz
              <strong>"${formName}"</strong> başlıklı form incelenmiş ve maalesef <strong>reddedilmiştir</strong>.
            </p>
            <div style="background: #fff3f3; border-left: 4px solid #c0392b; padding: 10px 15px; margin: 15px 0; border-radius: 4px;">
              <strong>Red Gerekçesi:</strong> ${finalReason}
            </div>
            <p>Lütfen sisteme giriş yaparak formunuzu ilgili geri bildirim doğrultusunda güncelleyiniz.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <small style="color: #888;">Bu otomatik bir bildirimdir. KOSTU Erasmus Belge Yönetim Sistemi</small>
          </div>`;
      }
      const { sendEmail } = require('../utils/email');
      sendEmail([owner.email], subject, htmlBody).catch(err =>
        console.error('Form bildirim maili gönderme hatası:', err)
      );
    }
  } catch (mailErr) {
    console.error('Form bildirimi sırasında hata:', mailErr);
  }

  // AJAX mı normal form mu?
  const ajax = req.xhr || String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
  if (ajax) return res.json({ ok: true });
  res.redirect('/hareketlilik/' + mobilityId + '/form/' + yanit.sablon_id + '/yanitlar');
});

// ─────────────────────────────────────────────────────────────────────────────
// KOORDINATÖR: Toplu yanıt tablosu
// ─────────────────────────────────────────────────────────────────────────────

router.get('/hareketlilik/:id/form/:sabId/yanitlar', requireRole('coordinator', 'admin'), (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;

  const mobility = q.getMobility(mobilityId);
  if (!mobility) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Hareketlilik bulunamadı.' });

  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Form şablonu bulunamadı.' });

  const sorular = db
    .prepare('SELECT * FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ? AND tur != ? ORDER BY sira, id')
    .all(mobilityId, sablonId, 'bolum_aciklama');

  // Hareketliliğe atanmış kullanıcılar
  const kullanicilar = db
    .prepare(
      `SELECT u.* FROM users u JOIN mobility_users mu ON mu.user_id = u.id
       WHERE mu.mobility_id = ? ORDER BY u.email`
    )
    .all(mobilityId);

  // Her kullanıcının yanıtı
  const yanitlar = db
    .prepare('SELECT * FROM form_yanitlar WHERE mobility_id = ? AND sablon_id = ?')
    .all(mobilityId, sablonId);

  const yanitMap = {};
  yanitlar.forEach((y) => {
    yanitMap[y.user_id] = y;
    try { yanitMap[y.user_id]._yanit = JSON.parse(y.yanit_json || '{}'); } catch { yanitMap[y.user_id]._yanit = {}; }
  });

  res.render('form-yanitlar', { mobility, sablon, sorular, kullanicilar, yanitMap });
});

// ─────────────────────────────────────────────────────────────────────────────
// KOORDINATÖR: Yanıtların Özeti (Grafikli)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/hareketlilik/:id/form/:sabId/ozet', requireRole('coordinator', 'admin'), (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;

  const mobility = q.getMobility(mobilityId);
  if (!mobility) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Hareketlilik bulunamadı.' });

  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!sablon) return res.status(404).render('error', { user: req.session.user, title: 'Bulunamadı', message: 'Form şablonu bulunamadı.' });

  const sorular = db
    .prepare('SELECT * FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ? AND tur != ? ORDER BY sira, id')
    .all(mobilityId, sablonId, 'bolum_aciklama');

  const yanitlar = db
    .prepare('SELECT * FROM form_yanitlar WHERE mobility_id = ? AND sablon_id = ?')
    .all(mobilityId, sablonId);

  const ozetData = {};
  sorular.forEach(s => {
    let parsedSec = [];
    try { parsedSec = JSON.parse(s.secenekler || '[]'); } catch { parsedSec = (s.tur === 'coktan_secmeli_tablo' || s.tur === 'onay_kutusu_tablosu') ? {rows:[], cols:[]} : []; }
    s._secenekler = parsedSec;
    ozetData[s.id] = { tur: s.tur, metin: s.soru_metni, yanitlar: [], stat: {} };
  });

  yanitlar.forEach(y => {
    let parsed;
    try { parsed = JSON.parse(y.yanit_json || '{}'); } catch { parsed = {}; }
    
    sorular.forEach(s => {
      let val = parsed[s.id];
      if (val === undefined || val === null || val === '') return;
      
      const stat = ozetData[s.id].stat;
      
      if (['kisa_yanit', 'paragraf', 'tarih'].includes(s.tur)) {
        ozetData[s.id].yanitlar.push(val);
      } else if (['coktan_secmeli', 'dogrusal_olcek', 'acilir_menu'].includes(s.tur)) {
        stat[val] = (stat[val] || 0) + 1;
      } else if (s.tur === 'onay_kutulari') {
        const arr = Array.isArray(val) ? val : [val];
        arr.forEach(opt => {
          stat[opt] = (stat[opt] || 0) + 1;
        });
      } else if (s.tur === 'coktan_secmeli_tablo' || s.tur === 'onay_kutusu_tablosu') {
        Object.keys(val).forEach(rIdx => {
          let rowLabel = (s._secenekler && s._secenekler.rows && s._secenekler.rows[rIdx]) ? s._secenekler.rows[rIdx] : `Satır ${parseInt(rIdx)+1}`;
          if (!stat[rowLabel]) stat[rowLabel] = {};
          
          let cVals = val[rIdx];
          if (!Array.isArray(cVals)) cVals = [cVals];
          cVals.forEach(cVal => {
             if (cVal) stat[rowLabel][cVal] = (stat[rowLabel][cVal] || 0) + 1;
          });
        });
      }
    });
  });

  res.render('form-ozet', { mobility, sablon, sorular, ozetData, yanitSayisi: yanitlar.length });
});

// Excel export — tüm yanıtlar
router.get('/hareketlilik/:id/form/:sabId/yanitlar/excel', requireRole('coordinator', 'admin'), (req, res) => {
  const mobilityId = req.params.id;
  const sablonId   = req.params.sabId;

  const mobility = q.getMobility(mobilityId);
  const sablon = db.prepare('SELECT * FROM form_sablonlari WHERE id = ?').get(sablonId);
  if (!mobility || !sablon) return res.status(404).send('Bulunamadı');

  const sorular = db
    .prepare('SELECT * FROM mobility_sorular WHERE mobility_id = ? AND sablon_id = ? AND tur != ? ORDER BY sira, id')
    .all(mobilityId, sablonId, 'bolum_aciklama');

  const kullanicilar = db
    .prepare(
      `SELECT u.* FROM users u JOIN mobility_users mu ON mu.user_id = u.id
       WHERE mu.mobility_id = ? ORDER BY u.email`
    )
    .all(mobilityId);

  const yanitlar = db
    .prepare('SELECT * FROM form_yanitlar WHERE mobility_id = ? AND sablon_id = ?')
    .all(mobilityId, sablonId);

  const yanitMap = {};
  yanitlar.forEach((y) => {
    try { yanitMap[y.user_id] = { ...y, _yanit: JSON.parse(y.yanit_json || '{}') }; } catch { yanitMap[y.user_id] = { ...y, _yanit: {} }; }
  });

  // Excel satırları
  const rows = kullanicilar.map((u) => {
    const y = yanitMap[u.id];
    const row = {
      'Ad Soyad': u.full_name || '',
      'E-posta': u.email,
      'Durum': y ? (y.status === 'onaylandi' ? 'Onaylandı' : y.status === 'reddedildi' ? 'Reddedildi' : 'Bekliyor') : 'Yanıt Yok',
    };
    sorular.forEach((s) => {
      const val = y ? (y._yanit[s.id] || '') : '';
      let fmtVal = val;
      if (Array.isArray(val)) {
        fmtVal = val.join(', ');
      } else if (typeof val === 'object' && val !== null) {
        fmtVal = Object.keys(val).map(rIdx => {
          let rLabel = (s._secenekler && s._secenekler.rows && s._secenekler.rows[rIdx]) ? s._secenekler.rows[rIdx] : `Satır ${parseInt(rIdx)+1}`;
          return `${rLabel}: ${val[rIdx]}`;
        }).join(' | ');
      }
      row[s.soru_metni] = fmtVal;
    });
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Yanıtlar');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const fname = `form_yanitlar_${mobility.donem}_${sablon.ad}.xlsx`.replace(/[/\\:*?"<>|]/g, '_');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.end(buf);
});

module.exports = router;
