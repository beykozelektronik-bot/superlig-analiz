// SQLite (Node'un yerleşik node:sqlite modülü). Şema sürümü PRAGMA user_version ile izlenir.
import { DatabaseSync } from 'node:sqlite';

const SEMALAR = [
  // --- Sürüm 1 ---
  `
  CREATE TABLE kullanicilar (
    id INTEGER PRIMARY KEY,
    eposta TEXT NOT NULL UNIQUE,
    parola TEXT NOT NULL,
    dogrulandi INTEGER NOT NULL DEFAULT 0,
    kredi INTEGER NOT NULL DEFAULT 0 CHECK (kredi >= 0),
    engelli INTEGER NOT NULL DEFAULT 0,
    totp_gizli TEXT,
    totp_acik INTEGER NOT NULL DEFAULT 0,
    totp_son_adim INTEGER NOT NULL DEFAULT -1,
    olusturma INTEGER NOT NULL,
    son_giris INTEGER
  );

  -- E-posta doğrulama, parola sıfırlama ve yönetici kurulum kodları (kod HMAC'li saklanır)
  CREATE TABLE kodlar (
    id INTEGER PRIMARY KEY,
    kullanici_id INTEGER NOT NULL REFERENCES kullanicilar(id) ON DELETE CASCADE,
    tur TEXT NOT NULL CHECK (tur IN ('eposta','parola','yonetici')),
    kod_hash TEXT NOT NULL,
    bitis INTEGER NOT NULL,
    deneme INTEGER NOT NULL DEFAULT 0,
    olusturma INTEGER NOT NULL
  );
  CREATE INDEX kodlar_kullanici ON kodlar(kullanici_id, tur);

  CREATE TABLE oturumlar (
    id INTEGER PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    kullanici_id INTEGER NOT NULL REFERENCES kullanicilar(id) ON DELETE CASCADE,
    tur TEXT NOT NULL CHECK (tur IN ('uygulama','yonetim')),
    cihaz TEXT,
    olusturma INTEGER NOT NULL,
    son_gorulme INTEGER NOT NULL,
    bitis INTEGER NOT NULL
  );
  CREATE INDEX oturumlar_kullanici ON oturumlar(kullanici_id);

  CREATE TABLE odemeler (
    id INTEGER PRIMARY KEY,
    kullanici_id INTEGER NOT NULL REFERENCES kullanicilar(id) ON DELETE CASCADE,
    paket_id TEXT NOT NULL,
    tutar_tl INTEGER NOT NULL CHECK (tutar_tl > 0),
    kredi INTEGER NOT NULL CHECK (kredi > 0),
    kod TEXT NOT NULL UNIQUE,
    durum TEXT NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor','onaylandi','reddedildi','iptal')),
    olusturma INTEGER NOT NULL,
    karar_zamani INTEGER,
    yonetici_notu TEXT
  );
  CREATE INDEX odemeler_durum ON odemeler(durum, olusturma);
  CREATE INDEX odemeler_kullanici ON odemeler(kullanici_id, olusturma);

  -- Her kredi değişikliği burada kalır (bakiye her zaman bu kayıtlarla açıklanabilir)
  CREATE TABLE kredi_hareketleri (
    id INTEGER PRIMARY KEY,
    kullanici_id INTEGER NOT NULL REFERENCES kullanicilar(id) ON DELETE CASCADE,
    miktar INTEGER NOT NULL,
    tur TEXT NOT NULL CHECK (tur IN ('yukleme','analiz','iade','duzeltme')),
    aciklama TEXT,
    ref TEXT,
    bakiye_sonra INTEGER NOT NULL,
    zaman INTEGER NOT NULL
  );
  CREATE INDEX hareketler_kullanici ON kredi_hareketleri(kullanici_id, zaman);

  CREATE TABLE analizler (
    id INTEGER PRIMARY KEY,
    kullanici_id INTEGER NOT NULL REFERENCES kullanicilar(id) ON DELETE CASCADE,
    istek_id TEXT NOT NULL,
    mac_id TEXT,
    ev TEXT NOT NULL,
    deplasman TEXT NOT NULL,
    lig TEXT,
    kategori TEXT NOT NULL,
    fiyat INTEGER NOT NULL,
    durum TEXT NOT NULL CHECK (durum IN ('isleniyor','tamam','hata')),
    sonuc TEXT,
    kaynak TEXT,
    hata TEXT,
    zaman INTEGER NOT NULL,
    bitis INTEGER
  );
  CREATE UNIQUE INDEX analizler_istek ON analizler(kullanici_id, istek_id);
  CREATE INDEX analizler_durum ON analizler(durum, zaman);

  CREATE TABLE ayarlar (
    anahtar TEXT PRIMARY KEY,
    deger TEXT NOT NULL
  );

  -- Yönetici işlemleri (kim, ne zaman, ne yaptı)
  CREATE TABLE denetim (
    id INTEGER PRIMARY KEY,
    yonetici_id INTEGER,
    islem TEXT NOT NULL,
    detay TEXT,
    ip TEXT,
    zaman INTEGER NOT NULL
  );

  -- Kredi hareketleri ve işlem kaydı DEĞİŞTİRİLEMEZ: sadece ekleme yapılabilir
  CREATE TRIGGER hareket_degismez BEFORE UPDATE ON kredi_hareketleri BEGIN SELECT RAISE(ABORT, 'kredi hareketi değiştirilemez'); END;
  CREATE TRIGGER hareket_silinmez BEFORE DELETE ON kredi_hareketleri BEGIN SELECT RAISE(ABORT, 'kredi hareketi silinemez'); END;
  CREATE TRIGGER denetim_degismez BEFORE UPDATE ON denetim BEGIN SELECT RAISE(ABORT, 'işlem kaydı değiştirilemez'); END;
  CREATE TRIGGER denetim_silinmez BEFORE DELETE ON denetim BEGIN SELECT RAISE(ABORT, 'işlem kaydı silinemez'); END;
  `,
  // --- Sürüm 2: ücretsiz analiz hakkı ve havale dekontları ---
  `
  ALTER TABLE kullanicilar ADD COLUMN ucretsiz_hak INTEGER NOT NULL DEFAULT 0 CHECK (ucretsiz_hak >= 0);
  ALTER TABLE kullanicilar ADD COLUMN sinirsiz INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE analizler ADD COLUMN ucretsiz INTEGER NOT NULL DEFAULT 0;  -- 0 kredi, 1 ücretsiz hak, 2 sınırsız üyelik
  ALTER TABLE odemeler ADD COLUMN dekont_sayisi INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE dekontlar (
    id INTEGER PRIMARY KEY,
    odeme_id INTEGER NOT NULL REFERENCES odemeler(id) ON DELETE CASCADE,
    tur TEXT NOT NULL CHECK (tur IN ('image/jpeg','image/png','application/pdf')),
    veri BLOB NOT NULL,
    boyut INTEGER NOT NULL,
    zaman INTEGER NOT NULL
  );
  CREATE INDEX dekontlar_odeme ON dekontlar(odeme_id);
  `,
];

export function dbAc(yol = ':memory:') {
  const db = new DatabaseSync(yol);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  const surum = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = surum; i < SEMALAR.length; i++) {
    islem(db, () => { db.exec(SEMALAR[i]); db.exec(`PRAGMA user_version = ${i + 1}`); });
  }
  return db;
}

/** fn'i tek bir işlem (transaction) içinde çalıştırır; hata olursa hepsi geri alınır. */
export function islem(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const sonuc = fn();
    db.exec('COMMIT');
    return sonuc;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* zaten kapalı */ }
    throw e;
  }
}
