// SQLite bağlantısı ve şema oluşturma.
// Node.js 24+ yerleşik node:sqlite modülü kullanılıyor (better-sqlite3 yerine).
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, '..', 'erasmus.db');
const db = new DatabaseSync(dbPath);

// WAL modu ve foreign key kısıtlamaları
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT,                       -- kullanıcılarda dolu, koordinatör/admin dolu
      role          TEXT NOT NULL CHECK (role IN ('admin','coordinator','user')),
      full_name     TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mobilities (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      donem             TEXT NOT NULL,          -- örn "2025-2026"
      tur               TEXT NOT NULL,          -- hareketlilik türü
      baslangic_tarih   TEXT NOT NULL,          -- hareketlilik başlangıç (YYYY-MM-DD)
      bitis_tarih       TEXT NOT NULL,          -- hareketlilik bitiş
      yukleme_baslangic TEXT NOT NULL,          -- belge yükleme başlangıç
      yukleme_bitis     TEXT NOT NULL,          -- belge yükleme bitiş
      created_by        INTEGER REFERENCES users(id),
      created_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mobility_documents (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      mobility_id INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
      ad          TEXT NOT NULL,                -- belge adı = tablo sütunu
      sira        INTEGER NOT NULL DEFAULT 0,
      kategori    TEXT NOT NULL DEFAULT 'normal' -- 'oncesi' (zorunlu) | 'normal' (ön onay gerekmeyen)
    );

    CREATE TABLE IF NOT EXISTS mobility_users (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      mobility_id INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (mobility_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      mobility_id   INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id   INTEGER NOT NULL REFERENCES mobility_documents(id) ON DELETE CASCADE,
      file_path     TEXT,
      original_name TEXT,
      status        TEXT NOT NULL DEFAULT 'bekliyor'
                      CHECK (status IN ('bekliyor','onaylandi','reddedildi')),
      reject_reason TEXT,
      uploaded_at   TEXT,
      reviewed_by   INTEGER REFERENCES users(id),
      reviewed_at   TEXT,
      UNIQUE (mobility_id, user_id, document_id)
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER,
      user_email TEXT,
      role       TEXT,
      islem      TEXT NOT NULL,
      detay      TEXT,
      ip         TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS belge_sablonlari (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      tur        TEXT NOT NULL,          -- hareketlilik türü
      ad         TEXT NOT NULL,          -- belge adı (ör. "Hibe Sözleşmesi")
      dosya_yolu TEXT NOT NULL,          -- .docx şablonun göreli yolu
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS duyurular (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      baslik     TEXT NOT NULL,
      icerik     TEXT NOT NULL,
      tur        TEXT,                   -- NULL = herkese; dolu = o hareketlilik türüne
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ortak_duyurular (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      baslik     TEXT NOT NULL,
      icerik     TEXT NOT NULL,
      alicilar   TEXT NOT NULL,          -- virgülle ayrılmış e-posta listesi
      ekler      TEXT,                   -- JSON formatında eklenen dosyaların yolları
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ortak_duyuru_kisiler (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ad_soyad   TEXT NOT NULL,
      email      TEXT NOT NULL UNIQUE,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS form_sablonlari (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ad         TEXT NOT NULL,
      aciklama   TEXT,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS form_sorular (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      sablon_id       INTEGER NOT NULL REFERENCES form_sablonlari(id) ON DELETE CASCADE,
      sira            INTEGER NOT NULL DEFAULT 0,
      tur             TEXT NOT NULL,
      soru_metni      TEXT NOT NULL,
      secenekler      TEXT,
      olcek_min       INTEGER DEFAULT 1,
      olcek_max       INTEGER DEFAULT 5,
      olcek_min_label TEXT,
      olcek_max_label TEXT,
      zorunlu         INTEGER NOT NULL DEFAULT 1,
      aciklama        TEXT
    );

    CREATE TABLE IF NOT EXISTS mobility_formlar (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      mobility_id INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
      sablon_id   INTEGER NOT NULL REFERENCES form_sablonlari(id) ON DELETE CASCADE,
      UNIQUE (mobility_id, sablon_id)
    );

    CREATE TABLE IF NOT EXISTS form_yanitlar (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      mobility_id  INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
      sablon_id    INTEGER NOT NULL REFERENCES form_sablonlari(id) ON DELETE CASCADE,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      yanit_json   TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'bekliyor'
                     CHECK (status IN ('bekliyor','onaylandi','reddedildi')),
      reject_reason TEXT,
      submitted_at  TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_by   INTEGER REFERENCES users(id),
      reviewed_at   TEXT,
      UNIQUE (mobility_id, sablon_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS mobility_sorular (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      mobility_id     INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
      sablon_id       INTEGER NOT NULL REFERENCES form_sablonlari(id),
      sira            INTEGER NOT NULL DEFAULT 0,
      tur             TEXT NOT NULL,
      soru_metni      TEXT NOT NULL,
      secenekler      TEXT,
      olcek_min       INTEGER DEFAULT 1,
      olcek_max       INTEGER DEFAULT 5,
      olcek_min_label TEXT,
      olcek_max_label TEXT,
      zorunlu         INTEGER NOT NULL DEFAULT 1,
      aciklama        TEXT
    );
  `);
}

init();

// --- Migration: mevcut veritabanına eksik sütunları ekle ---
function migrate() {
  const cols = db.prepare('PRAGMA table_info(mobility_documents)').all();
  if (!cols.some((c) => c.name === 'kategori')) {
    db.exec("ALTER TABLE mobility_documents ADD COLUMN kategori TEXT NOT NULL DEFAULT 'normal'");
  }
  if (!cols.some((c) => c.name === 'aciklama')) {
    db.exec('ALTER TABLE mobility_documents ADD COLUMN aciklama TEXT');
  }

  // ortak_duyurular tablosu için ekler sütununu ekle
  try {
    const ortakCols = db.prepare('PRAGMA table_info(ortak_duyurular)').all();
    if (!ortakCols.some((c) => c.name === 'ekler')) {
      db.exec('ALTER TABLE ortak_duyurular ADD COLUMN ekler TEXT');
    }
  } catch (e) {
    // Tablo henüz yoksa hata verebilir, yoksay
  }

  // users: kaldırılan profil sekmesinden kalan kullanılmayan sütunları temizle
  const ucols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  [
    'fakulte',
    'bolum',
    'gidilen_universite',
    'gidilen_ulke',
    'banka_adi',
    'sube_adresi',
    'hesap_sahibi',
    'iban',
  ].forEach((name) => {
    if (ucols.includes(name)) {
      try { db.exec(`ALTER TABLE users DROP COLUMN ${name}`); } catch (e) { /* eski SQLite ise dokunma */ }
    }
  });
  // mobilities: yeni tarih sütunları (Döndükten Sonra belgeler için ayrı aralık)
  const mobCols = db.prepare('PRAGMA table_info(mobilities)').all().map((c) => c.name);
  if (!mobCols.includes('yukleme_baslangic_normal')) {
    db.exec('ALTER TABLE mobilities ADD COLUMN yukleme_baslangic_normal TEXT');
  }
  if (!mobCols.includes('yukleme_bitis_normal')) {
    db.exec('ALTER TABLE mobilities ADD COLUMN yukleme_bitis_normal TEXT');
  }

  // form_sablonlari: soft delete desteği
  const formSablonCols = db.prepare('PRAGMA table_info(form_sablonlari)').all().map((c) => c.name);
  if (!formSablonCols.includes('is_deleted')) {
    db.exec('ALTER TABLE form_sablonlari ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0');
  }

  // mobility_sorular tablosu (yoksa oluştur — CREATE TABLE IF NOT EXISTS zaten idempotent)
  // Migration sırasında init() zaten çağrılmış olduğundan buraya gerek yok;
  // ancak eski veritabanlarında tablo eksikse init() içindeki CREATE TABLE IF NOT EXISTS devreye girer.
}

migrate();

// --- Polyfill: better-sqlite3'in db.transaction() wrapper'ını node:sqlite için uyarla ---
db.transaction = function(fn) {
  return function(...args) {
    db.exec('BEGIN TRANSACTION');
    try {
      const result = fn.apply(this, args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
};

module.exports = db;
