// Anında Maç Analizi sunucusu — giriş noktası.
// Ortam değişkenleri /etc/mac-analiz/mac.env içinden gelir (bkz. deploy/mac.env.ornek).
// Sunucu yalnızca 127.0.0.1 üzerinde dinler; dışarıya Caddy (HTTPS) üzerinden açılır.
import http from 'node:http';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dbAc } from './db.js';
import { smtpKur } from './smtp.js';
import { yzKur, SAGLAYICI_ADLARI } from './yz.js';
import { sportsDbKur } from './sportsdb.js';
import { espnKur } from './espnSunucu.js';
import { sporVeriKur } from './sporVeri.js';
import { tjkKur } from './tjk.js';
import { guncellemeKur } from './guncelleme.js';
import { surumYayinlaKur } from './surumYayinla.js';
import { uygulamaOlustur, SURUM } from './uygulama.js';

export function sunucuBaslat({ host = '127.0.0.1', port = 8096, ...secenekler } = {}) {
  const uygulama = uygulamaOlustur(secenekler);
  const sunucu = http.createServer((req, res) => { uygulama.isle(req, res); });
  sunucu.requestTimeout = 180_000;   // analiz uzun sürebilir
  sunucu.headersTimeout = 20_000;
  return new Promise((coz) => sunucu.listen(port, host, () => coz({ sunucu, uygulama, port: sunucu.address().port })));
}

/** Günlük veritabanı yedeği: VACUUM INTO ile tutarlı kopya. Program hiçbir yedeği silmez (kural: dosya silinmez). */
function yedekAl(db, dizin, log = console) {
  try {
    mkdirSync(dizin, { recursive: true, mode: 0o700 });
    const ad = `mac-${new Date().toISOString().slice(0, 10)}.db`;
    const yol = join(dizin, ad);
    if (readdirSync(dizin).includes(ad)) return;
    db.exec(`VACUUM INTO '${yol.replace(/'/g, "''")}'`);
    log.log?.(`[yedek] ${yol}`);
  } catch (e) {
    log.error?.(`[yedek] alınamadı: ${e?.message ?? e}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const e = process.env;
  const host = e.HOST || '127.0.0.1';
  const port = Number(e.PORT || 8096);
  const dbYolu = e.DB_PATH || '/var/lib/mac-analiz/mac.db';
  const db = dbAc(dbYolu);
  const anahtarlar = {
    gemini: e.GEMINI_API_KEY, groq: e.GROQ_API_KEY, openrouter: e.OPENROUTER_API_KEY, mistral: e.MISTRAL_API_KEY,
    cerebras: e.CEREBRAS_API_KEY, claude: e.ANTHROPIC_API_KEY, openai: e.OPENAI_API_KEY,
    pollinations: e.POLLINATIONS === '0' ? 'kapali' : 'acik',
  };
  const modeller = Object.fromEntries(SAGLAYICI_ADLARI.map((a) => [a, e[`${a.toUpperCase()}_MODEL`] || '']));
  const izinliHostlar = (e.IZINLI_HOSTLAR || 'mac.anindaustam.com.tr').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const sportsdb = sportsDbKur({ anahtar: e.SPORTSDB_KEY || '', db });
  const { uygulama } = await sunucuBaslat({
    host, port, db,
    gizli: e.SUNUCU_GIZLI || '',
    yoneticiEposta: e.YONETICI_EPOSTA || '',
    izinliHostlar: e.IZINLI_HOSTLAR === '*' ? null : izinliHostlar,
    publicDizini: new URL('../public/', import.meta.url),
    smtp: smtpKur({
      host: e.SMTP_HOST || '', port: Number(e.SMTP_PORT || 465), kullanici: e.SMTP_KULLANICI || '', parola: e.SMTP_PAROLA || '',
      gonderen: e.SMTP_GONDEREN || '', sertifikaDogrula: e.SMTP_SERTIFIKA_DOGRULA !== '0',
    }),
    yz: yzKur({ anahtarlar, modeller }),
    sportsdb,
    espn: espnKur(),
    sporVeri: sporVeriKur({ sportsdb, tjk: e.AT_YARISI === '0' ? null : tjkKur() }),
    guncelleme: guncellemeKur({ dizin: e.SURUM_DIZINI || '/var/lib/mac-analiz/surumler' }),
    surumYayinlayici: surumYayinlaKur({ dizin: e.SURUM_DIZINI || '/var/lib/mac-analiz/surumler' }),
  });
  const iade = uygulama.takiliIade();
  if (iade) console.log(`[başlangıç] yarım kalan ${iade} analizin kredisi iade edildi`);
  const yedekDizini = e.YEDEK_DIZINI || '/var/lib/mac-analiz/yedek';
  yedekAl(db, yedekDizini);
  setInterval(() => { uygulama.temizle(); uygulama.takiliIade(); }, 10 * 60_000).unref();
  setInterval(() => yedekAl(db, yedekDizini), 6 * 3_600_000).unref();
  setInterval(() => { uygulama.arkaPlan(); }, 10 * 60_000).unref();   // favoriler + tutma oranı
  const hazirYz = Object.entries(anahtarlar).filter(([a, v]) => (a === 'pollinations' ? v !== 'kapali' : !!v)).map(([a]) => a);
  console.log(`Anında Maç Analizi sunucusu ${SURUM} dinliyor: http://${host}:${port} (veritabanı: ${dbYolu}; yapay zeka: ${hazirYz.join(', ') || 'YOK'}; e-posta: ${e.SMTP_HOST ? 'açık' : 'KAPALI'}; ek ligler: ${e.SPORTSDB_KEY ? 'premium' : 'ücretsiz anahtar'})`);
}
