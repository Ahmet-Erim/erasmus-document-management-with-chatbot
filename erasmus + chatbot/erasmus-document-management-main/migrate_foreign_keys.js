const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('c:/Users/crest/OneDrive/Desktop/erasmus + chatbot/erasmus-document-management-main/erasmus.db');
db.exec('PRAGMA foreign_keys = OFF;');

db.exec(`
  BEGIN TRANSACTION;
  
  -- Create new tables with ON DELETE SET NULL for sablon_id
  CREATE TABLE mobility_formlar_new (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    mobility_id INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
    sablon_id   INTEGER REFERENCES form_sablonlari(id) ON DELETE SET NULL,
    UNIQUE (mobility_id, sablon_id)
  );
  
  CREATE TABLE form_yanitlar_new (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    mobility_id  INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
    sablon_id    INTEGER REFERENCES form_sablonlari(id) ON DELETE SET NULL,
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
  
  CREATE TABLE mobility_sorular_new (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    mobility_id     INTEGER NOT NULL REFERENCES mobilities(id) ON DELETE CASCADE,
    sablon_id       INTEGER REFERENCES form_sablonlari(id) ON DELETE SET NULL,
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

  -- Copy data
  INSERT INTO mobility_formlar_new SELECT * FROM mobility_formlar;
  INSERT INTO form_yanitlar_new SELECT * FROM form_yanitlar;
  INSERT INTO mobility_sorular_new SELECT * FROM mobility_sorular;

  -- Drop old tables
  DROP TABLE mobility_formlar;
  DROP TABLE form_yanitlar;
  DROP TABLE mobility_sorular;

  -- Rename new tables
  ALTER TABLE mobility_formlar_new RENAME TO mobility_formlar;
  ALTER TABLE form_yanitlar_new RENAME TO form_yanitlar;
  ALTER TABLE mobility_sorular_new RENAME TO mobility_sorular;

  COMMIT;
`);
console.log('Migration successful.');
