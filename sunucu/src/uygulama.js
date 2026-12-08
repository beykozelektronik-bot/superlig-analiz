// Anında Maç Analizi sunucusu: üyelik, kredi, havale ödemesi, analiz ve yönetici paneli.
// Dışarıdan bağımlılık yok (sadece Node yerleşik modülleri).
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { islem } from './db.js';
import { yoneticiPostasi, trZaman } from './yoneticiPosta.js';
import { ayarlarKur, fiyatHesapla } from './ayarlar.js';
import { ortakKararKur } from './ortakKarar.js';
import { takipKur } from './takip.js';
import { sporAl, SPORLAR } from './sporlar.js';
import {
  parolaHashle, parolaDogrula, sahteDogrula, tokenUret, tokenHash, kodUret, kodHash, esitMi,
  odemeKoduUret, totpGizliUret, totpDogrula, HizSiniri,
} from './guvenlik.js';

export const SURUM = '1.0.0';
const DK = 60_000, SAAT = 60 * DK, GUN = 24 * SAAT;
const OTURUM_OMRU = 90 * GUN;
const YONETIM_OMRU = 12 * SAAT;
const KOD_OMRU = 15 * DK;
const KOD_DENEME = 5;
const MAKS_GOVDE = 200 * 1024;
const MAKS_DEKONT_GOVDE = 8 * 1024 * 1024;  // base64 ile ~5,5 MB dosya
const MAKS_DEKONT = 5 * 1024 * 1024;
const DEKONT_SINIRI = 3;                    // ödeme başına en fazla dekont
const MAKS_VERI = 120_000;            // analize gönderilen istatistik verisi (karakter)
const BEKLEYEN_ODEME_SINIRI = 3;
const TAKILI_ANALIZ = 10 * DK;        // bu süreyi aşan "işleniyor" analizler iade edilir

/** Uç noktanın cevabı kendisi yazdığını belirtir (dosya gönderimi). */
const HAM_CEVAP = Symbol('ham');

class HttpHata extends Error {
  constructor(durum, mesaj, ek = {}) { super(mesaj); this.durum = durum; this.ek = ek; }
}
const hata = (durum, mesaj, ek) => new HttpHata(durum, mesaj, ek);

// ---------- Girdi doğrulama ----------
function epostaAl(e) {
  if (typeof e !== 'string') throw hata(400, 'E-posta gerekli.');
  const s = e.trim().toLowerCase();
  if (s.length > 254 || !/^[^\s@<>"'(),;:\\]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) throw hata(400, 'Geçerli bir e-posta adresi girin.');
  return s;
}
function parolaAl(p) {
  if (typeof p !== 'string' || p.length < 8 || p.length > 200) throw hata(400, 'Parola en az 8, en fazla 200 karakter olmalı.');
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(p) || !/\d/.test(p)) throw hata(400, 'Parola en az bir harf ve bir rakam içermeli.');
  return p;
}
function kodAl(k) {
  const s = String(k ?? '').trim();
  if (!/^\d{6}$/.test(s)) throw hata(400, 'Kod 6 haneli olmalı.');
  return s;
}
function metinAl(v, ad, { min = 0, maks = 80, desen } = {}) {
  if (v == null) v = '';
  if (typeof v !== 'string') throw hata(400, `${ad} metin olmalı.`);
  const s = v.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (s.length < min || s.length > maks) throw hata(400, `${ad} ${min}-${maks} karakter olmalı.`);
  if (desen && s && !desen.test(s)) throw hata(400, `${ad} geçersiz.`);
  return s;
}
function macAl(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw hata(400, 'Maç bilgisi gerekli.');
  return {
    id: metinAl(m.id, 'Maç kimliği', { maks: 40, desen: /^[A-Za-z0-9._:-]+$/ }),
    ev: metinAl(m.ev, 'Ev sahibi', { min: 1, maks: 80 }),
    deplasman: metinAl(m.deplasman, 'Deplasman', { min: 1, maks: 80 }),
    ligSlug: metinAl(m.ligSlug, 'Lig kodu', { maks: 40, desen: /^[a-z0-9._-]+$/ }),
    lig: metinAl(m.lig, 'Lig adı', { maks: 80 }),
    tarih: metinAl(m.tarih, 'Tarih', { maks: 40, desen: /^[0-9T:.+\-Z ]+$/ }),
    asama: metinAl(m.asama, 'Aşama', { maks: 80 }),
    spor: sporAlZorunlu(m.spor),
  };
}
function sporAlZorunlu(v) {
  const s = sporAl(v);
  if (!s) throw hata(400, 'Geçersiz spor.');
  return s;
}
function idAl(v) {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw hata(400, 'Geçersiz kimlik.');
  return n;
}

/**
 * uygulamaOlustur({ db, smtp, yz, gizli, yoneticiEposta, izinliHostlar, publicDizini, simdi, log })
 * -> { isle(req, res), temizle(), takiliIade() }
 */
export function uygulamaOlustur({
  db, smtp, yz, sportsdb = null, espn = null, sporVeri = null, guncelleme = null, surumYayinlayici = null, gizli, yoneticiEposta = '', izinliHostlar = null, publicDizini = null,
  simdi = () => Date.now(), log = console,
}) {
  if (!gizli || gizli.length < 32) throw new Error('SUNUCU_GIZLI en az 32 karakter olmalı.');
  const ayar = ayarlarKur(db);
  // Sürüm 4: ESPN verisiyle zenginleştirme, 5 yapay zekanın ortak kararı, tutma oranı ve favoriler
  const takip = takipKur({ db, espn: espn ?? { ozet: async () => null }, simdi, log });
  const ortak = yz?.adaylar && yz?.tekAnaliz ? ortakKararKur({ yz, log }) : null;
  async function veriZenginlestir(mac, veri) {
    // Basketbol, tenis ve at yarışı verisini sunucu kendisi toplar (uygulamanın gönderdiği veri kullanılmaz)
    if (mac.spor && mac.spor !== 'futbol') return sporVeri ? { ...(await sporVeri.analizVerisi(mac)) } : {};
    if (!espn) return veri;
    try {
      const oz = await espn.ozet(mac.ligSlug, mac.id);
      // Kimlik başka kaynaktan (TheSportsDB) geldiyse yanlış maçın verisi kullanılmasın: takım adları tutmalı
      const ayni = (x, y) => { const n = (t) => String(t ?? '').toLocaleLowerCase('tr').replace(/[^a-z0-9ğüşıöç]/g, ''); return n(x) && (n(x).includes(n(y).slice(0, 5)) || n(y).includes(n(x).slice(0, 5))); };
      if (oz && ayni(oz.ev, mac.ev) && ayni(oz.dep, mac.deplasman)) return { ...veri, ...takip.espnVeri(oz) };
    } catch (e) { log.warn?.(`[espn] ${String(e?.message ?? e).slice(0, 120)}`); }
    return veri;
  }
  async function yzAnaliz(mac, veri) {
    return ortak ? ortak.analizEt(mac, veri) : yz.analizEt(mac, veri, ayar.al('yzSirasi'));
  }
  const yonetici = yoneticiEposta.trim().toLowerCase();

  const sinir = {
    genel: new HizSiniri(300, DK),                 // IP başına dakikada 300 istek
    girisIp: new HizSiniri(30, 15 * DK),           // IP başına 15 dakikada 30 hatalı giriş
    girisEposta: new HizSiniri(10, 15 * DK),       // hesap başına 15 dakikada 10 hatalı giriş -> kilit
    kayitIp: new HizSiniri(10, SAAT),
    kodGonderDk: new HizSiniri(1, DK),             // aynı adrese dakikada 1 e-posta
    kodGonderSaat: new HizSiniri(6, SAAT),
    kodDenemeIp: new HizSiniri(30, 15 * DK),
    odeme: new HizSiniri(10, SAAT),
    dekont: new HizSiniri(10, SAAT),
    spor: new HizSiniri(300, 10 * DK),
    analiz: new HizSiniri(30, SAAT),
    yonetimIp: new HizSiniri(5, 15 * DK),
    yonetimGenel: new HizSiniri(20, 15 * DK),
  };
  const calisanAnalizler = new Set();             // kullanıcı başına aynı anda tek analiz
  const geciciYonetim = new Map();                // parola adımını geçmiş yönetici girişleri (5 dk)

  // ---------- Hazır sorgular ----------
  const q = {
    kullaniciEposta: db.prepare('SELECT * FROM kullanicilar WHERE eposta = ?'),
    kullaniciId: db.prepare('SELECT * FROM kullanicilar WHERE id = ?'),
    kullaniciEkle: db.prepare('INSERT INTO kullanicilar (eposta, parola, olusturma, ucretsiz_hak) VALUES (?, ?, ?, ?)'),
    kodSil: db.prepare('DELETE FROM kodlar WHERE kullanici_id = ? AND tur = ?'),
    kodEkle: db.prepare('INSERT INTO kodlar (kullanici_id, tur, kod_hash, bitis, olusturma) VALUES (?, ?, ?, ?, ?)'),
    kodAl: db.prepare('SELECT * FROM kodlar WHERE kullanici_id = ? AND tur = ? ORDER BY id DESC LIMIT 1'),
    kodDeneme: db.prepare('UPDATE kodlar SET deneme = deneme + 1 WHERE id = ?'),
    oturumEkle: db.prepare('INSERT INTO oturumlar (token_hash, kullanici_id, tur, cihaz, olusturma, son_gorulme, bitis) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    oturumAl: db.prepare('SELECT o.id AS oturum_id, o.tur AS oturum_tur, o.son_gorulme, k.* FROM oturumlar o JOIN kullanicilar k ON k.id = o.kullanici_id WHERE o.token_hash = ? AND o.bitis > ?'),
    oturumDokun: db.prepare('UPDATE oturumlar SET son_gorulme = ? WHERE id = ?'),
    oturumSil: db.prepare('DELETE FROM oturumlar WHERE token_hash = ?'),
    oturumlariSil: db.prepare('DELETE FROM oturumlar WHERE kullanici_id = ?'),
    eskiOturumSil: db.prepare('DELETE FROM oturumlar WHERE bitis <= ?'),
    eskiKodSil: db.prepare('DELETE FROM kodlar WHERE bitis <= ?'),
    krediGuncelle: db.prepare('UPDATE kullanicilar SET kredi = kredi + ? WHERE id = ? AND kredi + ? >= 0'),
    hareketEkle: db.prepare('INSERT INTO kredi_hareketleri (kullanici_id, miktar, tur, aciklama, ref, bakiye_sonra, zaman) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    denetimEkle: db.prepare('INSERT INTO denetim (yonetici_id, islem, detay, ip, zaman) VALUES (?, ?, ?, ?, ?)'),
  };

  /** Krediyi işlem içinde değiştirir ve hareket kaydı bırakır. Yetersizse false. */
  function krediDegistir(kullaniciId, miktar, tur, aciklama, ref) {
    const r = q.krediGuncelle.run(miktar, kullaniciId, miktar);
    if (r.changes !== 1) return false;
    const { kredi } = q.kullaniciId.get(kullaniciId);
    q.hareketEkle.run(kullaniciId, miktar, tur, aciklama, ref, kredi, simdi());
    return true;
  }

  // ---------- Yöneticiye bildirim e-postaları (yeni üye, ödeme talebi, dekont) ----------
  const PANEL_URL = 'https://mac.anindaustam.com.tr/yonetim';
  /** Yöneticiye markalı e-posta gönderir; gönderilemezse yalnız günlüğe yazar (üyenin işlemi asla bozulmaz). */
  async function yoneticiyeYaz(olay, { konu, ekler = [], ...icerik }) {
    if (!yonetici || !smtp.yapilandirildi) return false;
    const { metin, html } = yoneticiPostasi({ uygulama: 'Anında Maç Analizi', panelUrl: PANEL_URL, ...icerik });
    try {
      await smtp.gonder({ kime: yonetici, konu, metin, html, ekler });
      log.log?.(`[eposta] yöneticiye gönderildi (${olay})`);
      return true;
    } catch (e) {
      log.error?.(`[eposta] yöneticiye gönderilemedi (${olay}): ${String(e?.message ?? e).slice(0, 160)}`);
      return false;
    }
  }

  // ---------- E-posta kodları ----------
  async function kodGonder(k, tur) {
    const anahtar = `${tur}:${k.id}`;
    if (sinir.kodGonderDk.engelli(anahtar) || sinir.kodGonderSaat.engelli(anahtar)) {
      log.log?.(`[eposta] sınır nedeniyle gönderilmedi (${tur}, kullanıcı ${k.id})`);
      return false;
    }
    sinir.kodGonderDk.say(anahtar); sinir.kodGonderSaat.say(anahtar);
    const kod = kodUret();
    islem(db, () => {
      q.kodSil.run(k.id, tur);
      q.kodEkle.run(k.id, tur, kodHash(gizli, kod), simdi() + KOD_OMRU, simdi());
    });
    const konular = {
      eposta: ['Anında Maç Analizi: e-posta doğrulama kodunuz', 'hesabınızı doğrulamak'],
      parola: ['Anında Maç Analizi: parola sıfırlama kodunuz', 'parolanızı sıfırlamak'],
      yonetici: ['Anında Maç Analizi: yönetici kurulum kodu', 'yönetici iki adımlı doğrulamasını kurmak'],
    };
    const [konu, amac] = konular[tur];
    const metin = `Merhaba,\n\n${amac} için kodunuz: ${kod}\n\nKod 15 dakika geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın.\n\nAnında Ustam tarafından yapılmıştır\nhttps://anindaustam.com.tr\n`;
    try {
      const cevap = await smtp.gonder({ kime: k.eposta, konu, metin });
      log.log?.(`[eposta] gönderildi (${tur}, kullanıcı ${k.id}): ${String(cevap).slice(0, 120)}`);
      return true;
    } catch (e) {
      log.error?.(`[eposta] gönderilemedi (${tur}, kullanıcı ${k.id}): ${String(e?.message ?? e).slice(0, 160)}`);
      throw hata(503, 'Doğrulama e-postası şu an gönderilemedi, lütfen biraz sonra tekrar deneyin.');
    }
  }

  function kodKontrol(k, tur, kod, ip) {
    if (sinir.kodDenemeIp.engelli(ip)) throw hata(429, 'Çok fazla deneme yaptınız, lütfen biraz bekleyin.');
    const r = q.kodAl.get(k.id, tur);
    if (!r || r.bitis <= simdi() || r.deneme >= KOD_DENEME) {
      sinir.kodDenemeIp.say(ip);
      throw hata(400, 'Kodun süresi dolmuş veya çok fazla yanlış deneme yapıldı. Yeni kod isteyin.');
    }
    if (!esitMi(r.kod_hash, kodHash(gizli, kod))) {
      q.kodDeneme.run(r.id);
      sinir.kodDenemeIp.say(ip);
      throw hata(400, `Kod hatalı. Kalan deneme: ${Math.max(0, KOD_DENEME - r.deneme - 1)}`);
    }
    q.kodSil.run(k.id, tur);
  }

  function oturumAc(k, tur, cihaz) {
    const { token, hash } = tokenUret();
    const t = simdi();
    q.oturumEkle.run(hash, k.id, tur, cihaz || null, t, t, t + (tur === 'yonetim' ? YONETIM_OMRU : OTURUM_OMRU));
    return token;
  }

  const kullaniciOzet = (k) => ({ eposta: k.eposta, kredi: k.kredi, dogrulandi: !!k.dogrulandi, ucretsizHak: k.ucretsiz_hak ?? 0, sinirsiz: !!k.sinirsiz });

  // ---------- İstek yardımcıları ----------
  function istemciIp(req) {
    const es = req.socket.remoteAddress ?? '';
    const yerel = es === '127.0.0.1' || es === '::1' || es === '::ffff:127.0.0.1';
    if (yerel) { const x = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(); if (x && x.length < 64) return x; }
    return es;
  }

  async function govdeOku(req, sinirBayt = MAKS_GOVDE) {
    const tur = String(req.headers['content-type'] ?? '');
    if (!tur.startsWith('application/json')) throw hata(415, 'İçerik türü application/json olmalı.');
    const parcalar = []; let boy = 0;
    for await (const p of req) {
      boy += p.length;
      if (boy > sinirBayt) throw hata(413, 'İstek çok büyük.');
      parcalar.push(p);
    }
    try {
      const v = JSON.parse(Buffer.concat(parcalar).toString('utf8') || '{}');
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
      return v;
    } catch { throw hata(400, 'Geçersiz JSON.'); }
  }

  const GUVENLIK_BASLIKLARI = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  function gonder(res, durum, veri, basliklar = {}) {
    const govde = JSON.stringify(veri);
    res.writeHead(durum, {
      ...GUVENLIK_BASLIKLARI,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      ...basliklar,
    });
    res.end(govde);
  }

  function bearer(req) {
    const h = String(req.headers.authorization ?? '');
    return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  }
  function cerez(req, ad) {
    for (const p of String(req.headers.cookie ?? '').split(';')) {
      const [k, ...v] = p.trim().split('=');
      if (k === ad) return v.join('=');
    }
    return '';
  }

  function kullaniciGerekli(req) {
    const token = bearer(req);
    if (!token || token.length > 100) throw hata(401, 'Oturum gerekli, lütfen giriş yapın.');
    const k = q.oturumAl.get(tokenHash(token), simdi());
    if (!k || k.oturum_tur !== 'uygulama') throw hata(401, 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.');
    if (k.engelli) throw hata(403, 'Hesabınız askıya alınmış. Destek için anindaustam.com.tr');
    if (simdi() - k.son_gorulme > SAAT) q.oturumDokun.run(simdi(), k.oturum_id);
    return k;
  }
  function dogrulanmisGerekli(req) {
    const k = kullaniciGerekli(req);
    if (!k.dogrulandi) throw hata(403, 'Önce e-posta adresinizi doğrulayın.', { dogrulanmadi: true });
    return k;
  }
  function yoneticiGerekli(req) {
    // CSRF koruması: çerez SameSite=Strict + tarayıcının başka siteden ekleyemeyeceği özel başlık
    if (req.headers['x-yonetim'] !== '1') throw hata(403, 'Geçersiz istek.');
    const token = cerez(req, 'yonetim');
    if (!token || token.length > 100) throw hata(401, 'Yönetici girişi gerekli.');
    const k = q.oturumAl.get(tokenHash(token), simdi());
    if (!k || k.oturum_tur !== 'yonetim' || !yonetici || k.eposta !== yonetici || !k.totp_acik) throw hata(401, 'Yönetici girişi gerekli.');
    return k;
  }
  /** Üye işlemleri de (giriş, ödeme talebi...) işlem kaydına düşer; yonetici_id yerine üye kimliği detayda tutulur. */
  const kayitDus = (uyeId, islemAdi, detay, req) => q.denetimEkle.run(null, `uye:${islemAdi}`, JSON.stringify({ uye: uyeId, ...(detay ?? {}) }), istemciIp(req), simdi());
  const denetim = (k, islemAdi, detay, req) => q.denetimEkle.run(k?.id ?? null, islemAdi, detay ? JSON.stringify(detay) : null, istemciIp(req), simdi());

  // =====================================================================
  //  UYGULAMA UÇLARI
  // =====================================================================
  const GENEL_MESAJ = 'Bu adres kayıtlıysa ve doğrulanmamışsa e-postanıza 6 haneli kod gönderildi.';

  async function kayit(req, g) {
    const ip = istemciIp(req);
    if (sinir.kayitIp.engelli(ip)) throw hata(429, 'Çok fazla kayıt denemesi, lütfen daha sonra tekrar deneyin.');
    sinir.kayitIp.say(ip);
    const eposta = epostaAl(g.eposta);
    const parola = parolaAl(g.parola);
    let k = q.kullaniciEposta.get(eposta);
    if (!k) {
      const ozet = await parolaHashle(parola);
      try { q.kullaniciEkle.run(eposta, ozet, simdi(), ayar.al('ucretsizAnaliz')); } catch { /* aynı anda iki kayıt */ }
      k = q.kullaniciEposta.get(eposta);
      if (k && k.eposta !== yonetici) {
        const toplam = db.prepare('SELECT COUNT(*) AS n FROM kullanicilar').get().n;
        yoneticiyeYaz(`yeni üye ${k.id}`, {
          konu: `Yeni üye: ${k.eposta}`, rozet: 'YENİ ÜYE', baslik: 'Yeni bir üye kayıt oldu',
          giris: 'Anında Maç Analizi uygulamasına yeni bir kullanıcı kaydoldu. Üye e-postasını doğruladığında ücretsiz analiz hakkıyla kullanmaya başlayabilir.',
          alanlar: [['E-posta', k.eposta], ['Kayıt zamanı', trZaman(k.olusturma)], ['Üye no', `#${k.id}`], ['Ücretsiz kredi', k.kredi], ['Toplam üye', toplam]],
        });
      }
      await kodGonder(k, 'eposta');
    } else if (!k.dogrulandi) {
      // Doğrulanmamış hesap yeniden kaydolursa parola güncellenir (adres sahibi kodu almadıkça işe yaramaz)
      db.prepare('UPDATE kullanicilar SET parola = ? WHERE id = ? AND dogrulandi = 0').run(await parolaHashle(parola), k.id);
      await kodGonder(k, 'eposta');
    } else {
      await sahteDogrula(parola);   // zamanlamadan hesabın varlığı anlaşılmasın
    }
    return { tamam: true, mesaj: GENEL_MESAJ };
  }

  async function dogrula(req, g) {
    const eposta = epostaAl(g.eposta);
    const kod = kodAl(g.kod);
    const k = q.kullaniciEposta.get(eposta);
    if (!k || k.dogrulandi) { sinir.kodDenemeIp.say(istemciIp(req)); throw hata(400, 'Kod hatalı veya süresi dolmuş.'); }
    kodKontrol(k, 'eposta', kod, istemciIp(req));
    db.prepare('UPDATE kullanicilar SET dogrulandi = 1, son_giris = ? WHERE id = ?').run(simdi(), k.id);
    kayitDus(k.id, 'eposta_dogrulandi', null, req);
    const token = oturumAc(k, 'uygulama', metinAl(g.cihaz, 'Cihaz', { maks: 60 }));
    return { token, kullanici: kullaniciOzet(q.kullaniciId.get(k.id)) };
  }

  async function kodTekrar(req, g) {
    const eposta = epostaAl(g.eposta);
    const k = q.kullaniciEposta.get(eposta);
    if (k && !k.dogrulandi && !(await kodGonder(k, 'eposta'))) {
      throw hata(429, 'Yeni kod için lütfen 1 dakika bekleyin.');
    }
    return { tamam: true, mesaj: GENEL_MESAJ };
  }

  async function giris(req, g) {
    const ip = istemciIp(req);
    const eposta = epostaAl(g.eposta);
    if (typeof g.parola !== 'string' || g.parola.length > 200) throw hata(400, 'Parola gerekli.');
    if (sinir.girisIp.engelli(ip)) throw hata(429, `Çok fazla hatalı giriş. ${Math.ceil(sinir.girisIp.kalanSaniye(ip) / 60)} dakika sonra tekrar deneyin.`);
    if (sinir.girisEposta.engelli(eposta)) throw hata(429, `Bu hesap için çok fazla hatalı giriş yapıldı. ${Math.ceil(sinir.girisEposta.kalanSaniye(eposta) / 60)} dakika sonra tekrar deneyin.`);
    const k = q.kullaniciEposta.get(eposta);
    const dogru = k ? await parolaDogrula(g.parola, k.parola) : await sahteDogrula(g.parola);
    if (!dogru) {
      sinir.girisIp.say(ip); sinir.girisEposta.say(eposta);
      kayitDus(k?.id ?? null, 'giris_hatali', { eposta: eposta.slice(0, 80) }, req);
      throw hata(401, 'E-posta veya parola hatalı.');
    }
    sinir.girisEposta.sifirla(eposta);
    if (k.engelli) throw hata(403, 'Hesabınız askıya alınmış. Destek için anindaustam.com.tr');
    if (!k.dogrulandi) {
      await kodGonder(k, 'eposta').catch(() => false);
      throw hata(403, 'E-posta adresiniz henüz doğrulanmadı. Size yeni bir kod gönderdik.', { dogrulanmadi: true });
    }
    db.prepare('UPDATE kullanicilar SET son_giris = ? WHERE id = ?').run(simdi(), k.id);
    const token = oturumAc(k, 'uygulama', metinAl(g.cihaz, 'Cihaz', { maks: 60 }));
    kayitDus(k.id, 'giris', null, req);
    return { token, kullanici: kullaniciOzet(k) };
  }

  async function cikis(req) {
    const token = bearer(req);
    if (token && token.length <= 100) q.oturumSil.run(tokenHash(token));
    return { tamam: true };
  }

  async function parolaUnuttum(req, g) {
    const eposta = epostaAl(g.eposta);
    const k = q.kullaniciEposta.get(eposta);
    if (k && !k.engelli) await kodGonder(k, 'parola').catch((e) => { if (e instanceof HttpHata && e.durum === 503) throw e; });
    return { tamam: true, mesaj: 'Bu adres kayıtlıysa parola sıfırlama kodu gönderildi.' };
  }

  async function parolaSifirla(req, g) {
    const eposta = epostaAl(g.eposta);
    const kod = kodAl(g.kod);
    const parola = parolaAl(g.parola);
    const k = q.kullaniciEposta.get(eposta);
    if (!k) { sinir.kodDenemeIp.say(istemciIp(req)); throw hata(400, 'Kod hatalı veya süresi dolmuş.'); }
    kodKontrol(k, 'parola', kod, istemciIp(req));
    const ozet = await parolaHashle(parola);
    islem(db, () => {
      // Parola değişince tüm cihazlardaki oturumlar kapanır. Kodu alan kişi adresin sahibi olduğundan e-posta da doğrulanmış olur.
      db.prepare('UPDATE kullanicilar SET parola = ?, dogrulandi = 1 WHERE id = ?').run(ozet, k.id);
      q.oturumlariSil.run(k.id);
    });
    sinir.girisEposta.sifirla(eposta);
    kayitDus(k.id, 'parola_sifirlandi', null, req);
    return { tamam: true, mesaj: 'Parolanız değiştirildi, yeni parolanızla giriş yapabilirsiniz.' };
  }

  async function ben(req) { return { kullanici: kullaniciOzet(kullaniciGerekli(req)) }; }

  async function paketler(req) {
    kullaniciGerekli(req);
    const a = ayar.hepsi();
    return { paketler: a.paketler, fiyatNormal: a.fiyatNormal, fiyatOzel: a.fiyatOzel, iban: a.iban, ibanAd: a.ibanAd, banka: a.banka };
  }

  async function odemeOlustur(req, g) {
    const k = dogrulanmisGerekli(req);
    if (sinir.odeme.engelli(String(k.id))) throw hata(429, 'Çok fazla ödeme talebi oluşturdunuz, lütfen daha sonra deneyin.');
    const a = ayar.hepsi();
    if (!a.iban) throw hata(503, 'Havale bilgileri henüz tanımlanmadı, lütfen daha sonra tekrar deneyin.');
    const p = a.paketler.find((x) => x.id === g.paketId);
    if (!p) throw hata(400, 'Geçersiz paket.');
    const bekleyen = db.prepare("SELECT COUNT(*) AS n FROM odemeler WHERE kullanici_id = ? AND durum = 'bekliyor'").get(k.id).n;
    if (bekleyen >= BEKLEYEN_ODEME_SINIRI) throw hata(409, 'Onay bekleyen en fazla 3 ödemeniz olabilir. Önce bekleyenleri tamamlayın veya iptal edin.');
    sinir.odeme.say(String(k.id));
    for (let i = 0; i < 5; i++) {
      const kod = odemeKoduUret();
      try {
        const r = db.prepare('INSERT INTO odemeler (kullanici_id, paket_id, tutar_tl, kredi, kod, olusturma) VALUES (?, ?, ?, ?, ?, ?)')
          .run(k.id, p.id, p.tutar, p.kredi, kod, simdi());
        kayitDus(k.id, 'odeme_talebi', { odeme: Number(r.lastInsertRowid), kod, tutar: p.tutar }, req);
        yoneticiyeYaz(`ödeme talebi ${r.lastInsertRowid}`, {
          konu: `Ödeme bildirimi: ${kod} - ${p.tutar} TL`, rozet: 'ÖDEME BİLDİRİMİ', baslik: `${p.tutar} TL ödeme bildirimi geldi`,
          giris: 'Bir üye kredi paketi seçti ve havale bilgilerini aldı. Havale hesabınıza geçince dekont da ayrıca gelecek; banka hesabınızı bu açıklama koduyla kontrol edin.',
          alanlar: [['Üye', k.eposta], ['Açıklama kodu', kod], ['Tutar', `${p.tutar} TL`], ['Kredi', p.kredi], ['Zaman', trZaman(simdi())], ['Durum', 'Onay bekliyor']],
          dugme: 'Panelde ödemeyi incele',
        });
        return { odeme: { id: Number(r.lastInsertRowid), kod, tutar: p.tutar, kredi: p.kredi, durum: 'bekliyor' }, iban: a.iban, ibanAd: a.ibanAd, banka: a.banka };
      } catch { /* çok nadir: kod çakıştı, yeniden üret */ }
    }
    throw hata(500, 'Ödeme kodu oluşturulamadı, lütfen tekrar deneyin.');
  }

  async function odemelerim(req) {
    const k = kullaniciGerekli(req);
    const liste = db.prepare('SELECT id, paket_id, tutar_tl AS tutar, kredi, kod, durum, olusturma, karar_zamani, dekont_sayisi FROM odemeler WHERE kullanici_id = ? ORDER BY id DESC LIMIT 50').all(k.id);
    const a = ayar.hepsi();
    return { odemeler: liste, iban: a.iban, ibanAd: a.ibanAd, banka: a.banka };
  }

  async function odemeIptal(req, g) {
    const k = kullaniciGerekli(req);
    const r = db.prepare("UPDATE odemeler SET durum = 'iptal', karar_zamani = ? WHERE id = ? AND kullanici_id = ? AND durum = 'bekliyor'").run(simdi(), idAl(g.id), k.id);
    if (r.changes !== 1) throw hata(404, 'Bekleyen böyle bir ödeme yok.');
    return { tamam: true };
  }

  /** Dosyanın gerçekten JPEG/PNG/PDF olduğunu ilk baytlarından denetler (uzantıya güvenilmez). */
  function dekontTuru(b) {
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
    return null;
  }

  async function dekontYukle(req, g) {
    const k = dogrulanmisGerekli(req);
    const id = idAl(g.id);
    if (sinir.dekont.engelli(String(k.id))) throw hata(429, 'Çok fazla dosya yüklediniz, lütfen daha sonra tekrar deneyin.');
    if (typeof g.veri !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(g.veri)) throw hata(400, 'Dosya okunamadı.');
    const veri = Buffer.from(g.veri, 'base64');
    if (veri.length < 100) throw hata(400, 'Dosya boş veya bozuk.');
    if (veri.length > MAKS_DEKONT) throw hata(413, 'Dosya çok büyük (en fazla 5 MB).');
    const tur = dekontTuru(veri);
    if (!tur) throw hata(415, 'Sadece JPG, PNG fotoğraf veya PDF yükleyebilirsiniz.');
    sinir.dekont.say(String(k.id));
    let o;
    islem(db, () => {
      o = db.prepare("SELECT * FROM odemeler WHERE id = ? AND kullanici_id = ?").get(id, k.id);
      if (!o) throw hata(404, 'Ödeme bulunamadı.');
      if (o.durum !== 'bekliyor') throw hata(409, 'Bu ödeme artık onay beklemiyor.');
      if (o.dekont_sayisi >= DEKONT_SINIRI) throw hata(409, 'Bu ödeme için en fazla 3 dekont yükleyebilirsiniz.');
      db.prepare('INSERT INTO dekontlar (odeme_id, tur, veri, boyut, zaman) VALUES (?, ?, ?, ?, ?)').run(id, tur, veri, veri.length, simdi());
      db.prepare('UPDATE odemeler SET dekont_sayisi = dekont_sayisi + 1 WHERE id = ?').run(id);
    });
    kayitDus(k.id, 'dekont_yuklendi', { odeme: id, kod: o.kod, boyut: veri.length }, req);
    // Dekont yöneticiye e-postayla (ekiyle) gider; e-posta gitmese de dekont panelde görünür
    const uzanti = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[tur];
    const eposta = await yoneticiyeYaz(`dekont, ödeme ${id}`, {
      konu: `Dekont: ${o.kod} - ${o.tutar_tl} TL`, rozet: 'ÖDEME YAPILDI', baslik: 'Üye "ödeme yaptım" dedi: dekont yüklendi',
      giris: 'Üye havaleyi yaptığını bildirdi ve dekontunu yükledi (bu e-postanın ekinde). Banka hesabınızda bu kod ve tutarla havaleyi kontrol edip panelden onaylayın.',
      alanlar: [['Üye', k.eposta], ['Açıklama kodu', o.kod], ['Tutar', `${o.tutar_tl} TL`], ['Kredi', o.kredi], ['Dekont', `dekont-${o.kod}.${uzanti}`], ['Zaman', trZaman(simdi())]],
      dugme: 'Panelde onayla / reddet',
      ekler: [{ ad: `dekont-${o.kod}.${uzanti}`, tur, veri }],
    });
    return { tamam: true, mesaj: 'Dekontunuz alındı. Ödemeniz kontrol edilip onaylandığında kredi hesabınıza eklenecek.', eposta };
  }

  // ---------- Ek ligler (TheSportsDB aracısı; anahtar uygulamaya hiç gitmez) ----------
  async function sporLigler(req) {
    kullaniciGerekli(req);
    if (!sportsdb) return { ligler: [], hazirlaniyor: false };
    return sportsdb.ligler();
  }

  async function sporSorgu(req, _g, _res, url, p) {
    const k = kullaniciGerekli(req);
    if (!sportsdb) throw hata(503, 'Ek lig kaynağı kapalı.');
    if (sinir.spor.engelli(String(k.id))) throw hata(429, 'Çok fazla istek, lütfen biraz bekleyin.');
    sinir.spor.say(String(k.id));
    try {
      return await sportsdb.getir(p[1], Object.fromEntries(url.searchParams));
    } catch (e) {
      if (/parametre|İzinsiz/.test(String(e?.message))) throw hata(400, 'Geçersiz sorgu.');
      throw hata(502, 'Maç verisi şu an alınamadı, lütfen tekrar deneyin.');
    }
  }

  // ---------- Basketbol, tenis, at yarışı listesi ----------
  async function sporMaclari(req, _g, _res, url) {
    const k = kullaniciGerekli(req);
    const spor = sporAl(url.searchParams.get('spor'));
    if (!spor || spor === 'futbol') throw hata(400, 'Geçersiz spor.');
    if (sinir.spor.engelli(String(k.id))) throw hata(429, 'Çok fazla istek, lütfen biraz bekleyin.');
    sinir.spor.say(String(k.id));
    if (!sporVeri) return { spor, ad: SPORLAR[spor], maclar: [], hazir: false, mesaj: `${SPORLAR[spor]} çok yakında eklenecek.` };
    try {
      return { spor, ad: SPORLAR[spor], ...(await sporVeri.maclar(spor)) };
    } catch (e) {
      log.warn?.(`[spor] ${spor}: ${String(e?.message ?? e).slice(0, 120)}`);
      throw hata(502, 'Maç listesi şu an alınamadı, lütfen tekrar deneyin.');
    }
  }

  async function hareketlerim(req) {
    const k = kullaniciGerekli(req);
    return { hareketler: db.prepare('SELECT miktar, tur, aciklama, bakiye_sonra, zaman FROM kredi_hareketleri WHERE kullanici_id = ? ORDER BY id DESC LIMIT 100').all(k.id) };
  }

  async function analizFiyat(req, g) {
    const k = kullaniciGerekli(req);
    const mac = macAl(g.mac);
    const f = fiyatHesapla(mac, ayar.hepsi());
    if (k.sinirsiz) {
      return { ...f, normalFiyat: f.fiyat, fiyat: 0, ucretsiz: true, sinirsiz: true, kalanUcretsiz: 0, aciklama: 'Sınırsız üyelik', kredi: k.kredi, yeterli: true };
    }
    if (k.ucretsiz_hak > 0) {
      return { ...f, normalFiyat: f.fiyat, fiyat: 0, ucretsiz: true, kalanUcretsiz: k.ucretsiz_hak, aciklama: 'Ücretsiz analiz', kredi: k.kredi, yeterli: true };
    }
    return { ...f, normalFiyat: f.fiyat, ucretsiz: false, kalanUcretsiz: 0, kredi: k.kredi, yeterli: k.kredi >= f.fiyat };
  }

  async function analiz(req, g) {
    const k = dogrulanmisGerekli(req);
    const istekId = metinAl(g.istekId, 'İstek kimliği', { min: 8, maks: 64, desen: /^[A-Za-z0-9-]+$/ });
    const mac = macAl(g.mac);
    if (!g.veri || typeof g.veri !== 'object' || Array.isArray(g.veri)) throw hata(400, 'Maç verisi gerekli.');
    const veriMetni = JSON.stringify(g.veri);
    if (veriMetni.length > MAKS_VERI) throw hata(413, 'Maç verisi çok büyük.');

    // Aynı istek tekrar gelirse (bağlantı koptu, tekrar denendi) ikinci kez kredi düşülmez
    const eski = db.prepare('SELECT * FROM analizler WHERE kullanici_id = ? AND istek_id = ?').get(k.id, istekId);
    if (eski) {
      if (eski.durum === 'tamam') return { sonuc: JSON.parse(eski.sonuc), kaynak: eski.kaynak, fiyat: eski.fiyat, kredi: q.kullaniciId.get(k.id).kredi };
      if (eski.durum === 'isleniyor') throw hata(409, 'Bu analiz zaten hazırlanıyor, lütfen bekleyin.');
      throw hata(409, 'Bu istek daha önce başarısız oldu ve krediniz iade edildi. Lütfen yeniden analiz başlatın.');
    }
    const f = fiyatHesapla(mac, ayar.hepsi());
    const guncel = q.kullaniciId.get(k.id);
    const sinirsiz = !!guncel.sinirsiz;
    const ucretsiz = sinirsiz || guncel.ucretsiz_hak > 0;
    const beklenen = ucretsiz ? 0 : f.fiyat;
    if (g.fiyat !== beklenen) {
      throw hata(409, ucretsiz ? 'Bu analiz ücretsiz hakkınızdan karşılanacak. Lütfen tekrar onaylayın.' : `Fiyat güncellendi: bu analiz ${f.fiyat} kredi. Lütfen tekrar onaylayın.`,
        { fiyat: beklenen, kategori: f.kategori, aciklama: f.aciklama });
    }
    if (calisanAnalizler.has(k.id)) throw hata(409, 'Devam eden bir analiziniz var, lütfen bitmesini bekleyin.');
    if (sinir.analiz.engelli(String(k.id))) throw hata(429, 'Saatlik analiz sınırına ulaştınız, lütfen biraz sonra tekrar deneyin.');

    // 1) Krediyi düş + analiz kaydını aç (tek işlemde)
    let analizId;
    islem(db, () => {
      if (sinirsiz) {
        q.hareketEkle.run(k.id, 0, 'analiz', `Sınırsız üyelik: ${mac.ev} - ${mac.deplasman}`, `istek:${istekId}`, q.kullaniciId.get(k.id).kredi, simdi());
      } else if (ucretsiz) {
        if (db.prepare('UPDATE kullanicilar SET ucretsiz_hak = ucretsiz_hak - 1 WHERE id = ? AND ucretsiz_hak > 0').run(k.id).changes !== 1) {
          throw hata(409, 'Ücretsiz analiz hakkınız bitti. Lütfen tekrar onaylayın.', { fiyat: f.fiyat });
        }
        q.hareketEkle.run(k.id, 0, 'analiz', `Ücretsiz analiz: ${mac.ev} - ${mac.deplasman}`, `istek:${istekId}`, q.kullaniciId.get(k.id).kredi, simdi());
      } else if (!krediDegistir(k.id, -f.fiyat, 'analiz', `${mac.ev} - ${mac.deplasman}`, `istek:${istekId}`)) {
        throw hata(402, `Ücretsiz analiz hakkınız bitti ve krediniz yetersiz. Bu analiz ${f.fiyat} kredi, bakiyeniz ${q.kullaniciId.get(k.id).kredi} kredi.`, { yetersiz: true });
      }
      analizId = Number(db.prepare("INSERT INTO analizler (kullanici_id, istek_id, mac_id, ev, deplasman, lig, kategori, fiyat, ucretsiz, durum, zaman) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'isleniyor', ?)")
        .run(k.id, istekId, mac.id, mac.ev, mac.deplasman, mac.spor && mac.spor !== 'futbol' ? `${SPORLAR[mac.spor]}: ${mac.lig}`.slice(0, 120) : mac.lig, f.kategori, beklenen, sinirsiz ? 2 : ucretsiz ? 1 : 0, simdi()).lastInsertRowid);
    });
    sinir.analiz.say(String(k.id));
    calisanAnalizler.add(k.id);
    try {
      // 2) Yapay zeka
      const { sonuc, kaynak } = await yzAnaliz(mac, await veriZenginlestir(mac, JSON.parse(veriMetni)));
      db.prepare("UPDATE analizler SET durum = 'tamam', sonuc = ?, kaynak = ?, bitis = ? WHERE id = ?").run(JSON.stringify(sonuc), kaynak, simdi(), analizId);
      if (mac.spor === 'futbol') try { takip.analizKaydet(analizId, mac); } catch (e) { log.warn?.(`[takip] ${e?.message ?? e}`); }
      const son = q.kullaniciId.get(k.id);
      return { sonuc, kaynak, fiyat: beklenen, ucretsiz, sinirsiz, kredi: son.kredi, ucretsizHak: son.ucretsiz_hak };
    } catch (e) {
      // 3) Hata: kredi iade
      analizIade(analizId, String(e?.message ?? e).slice(0, 200));
      throw hata(502, sinirsiz
        ? 'Analiz şu an yapılamadı. Lütfen biraz sonra tekrar deneyin.'
        : ucretsiz
        ? 'Analiz şu an yapılamadı. Ücretsiz hakkınız geri verildi. Lütfen biraz sonra tekrar deneyin.'
        : `Analiz şu an yapılamadı. ${f.fiyat} kredi hesabınıza iade edildi. Lütfen biraz sonra tekrar deneyin.`, { iade: beklenen, kredi: q.kullaniciId.get(k.id).kredi });
    } finally {
      calisanAnalizler.delete(k.id);
    }
  }

  /** Favori maç için sunucunun kendi başlattığı analiz (ilk 11 açıklanınca). Kredi şimdi düşer. */
  async function otomatikAnaliz(kullaniciId, mac, veri) {
    const k = q.kullaniciId.get(kullaniciId);
    if (!k || k.engelli) throw new Error('Hesap kullanılamıyor.');
    const f = fiyatHesapla(mac, ayar.hepsi());
    const sinirsiz = !!k.sinirsiz;
    const ucretsiz = sinirsiz || k.ucretsiz_hak > 0;
    const beklenen = ucretsiz ? 0 : f.fiyat;
    const istekId = `fav-${mac.id}-${simdi()}`;
    let analizId;
    islem(db, () => {
      if (sinirsiz) {
        q.hareketEkle.run(k.id, 0, 'analiz', `Sınırsız üyelik (favori): ${mac.ev} - ${mac.deplasman}`, `istek:${istekId}`, k.kredi, simdi());
      } else if (ucretsiz) {
        if (db.prepare('UPDATE kullanicilar SET ucretsiz_hak = ucretsiz_hak - 1 WHERE id = ? AND ucretsiz_hak > 0').run(k.id).changes !== 1) {
          throw Object.assign(new Error('Ücretsiz analiz hakkı bitti, kredi yetersiz.'), { kod: 'kredi' });
        }
        q.hareketEkle.run(k.id, 0, 'analiz', `Ücretsiz analiz (favori): ${mac.ev} - ${mac.deplasman}`, `istek:${istekId}`, k.kredi, simdi());
      } else if (!krediDegistir(k.id, -f.fiyat, 'analiz', `Favori: ${mac.ev} - ${mac.deplasman}`, `istek:${istekId}`)) {
        throw Object.assign(new Error(`Kredi yetersiz (${f.fiyat} kredi gerekli).`), { kod: 'kredi' });
      }
      analizId = Number(db.prepare("INSERT INTO analizler (kullanici_id, istek_id, mac_id, ev, deplasman, lig, kategori, fiyat, ucretsiz, durum, zaman) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'isleniyor', ?)")
        .run(k.id, istekId, mac.id, mac.ev, mac.deplasman, mac.spor && mac.spor !== 'futbol' ? `${SPORLAR[mac.spor]}: ${mac.lig}`.slice(0, 120) : mac.lig, f.kategori, beklenen, sinirsiz ? 2 : ucretsiz ? 1 : 0, simdi()).lastInsertRowid);
    });
    try {
      const { sonuc, kaynak } = await yzAnaliz(mac, veri);
      db.prepare("UPDATE analizler SET durum = 'tamam', sonuc = ?, kaynak = ?, bitis = ? WHERE id = ?").run(JSON.stringify(sonuc), kaynak, simdi(), analizId);
      try { takip.analizKaydet(analizId, mac); } catch { /* istatistik için, analiz yine geçerli */ }
      return { analizId };
    } catch (e) {
      analizIade(analizId, String(e?.message ?? e).slice(0, 200));
      throw new Error('Analiz şu an yapılamadı, kredi iade edildi.');
    }
  }
  let arkaPlanCalisiyor = false;
  async function arkaPlan() {
    if (arkaPlanCalisiyor) return;
    arkaPlanCalisiyor = true;
    try { await takip.favorileriIsle(otomatikAnaliz); await takip.sonuclariKontrol(); }
    catch (e) { log.warn?.(`[arka plan] ${e?.message ?? e}`); }
    finally { arkaPlanCalisiyor = false; }
  }

  async function favorilerim(req) { const k = kullaniciGerekli(req); return { favoriler: takip.favoriler(k.id) }; }
  async function favoriEkle(req, g) {
    const k = dogrulanmisGerekli(req);
    const mac = macAl(g.mac);
    if (mac.spor !== 'futbol') throw hata(400, 'Favori takibi (ilk 11 bildirimi) yalnız futbol maçlarında var.');
    try { return { favori: takip.favoriEkle(k.id, mac) }; } catch (e) { if (e instanceof HttpHata) throw e; throw hata(400, String(e?.message ?? e)); }
  }
  async function favoriSil(req, g) { const k = kullaniciGerekli(req); takip.favoriSil(k.id, idAl(g.id)); return { tamam: true }; }
  async function favoriOkundu(req, g) { const k = kullaniciGerekli(req); takip.okunduYap(k.id, idAl(g.id)); return { tamam: true }; }
  async function surumSorgu(_req, _g, _res, url) {
    const p = url.searchParams.get('platform');
    return (guncelleme && guncelleme.surumBilgisi(p)) || { yok: true };
  }
  async function surumIndir(_req, _g, res, _url, p) {
    if (!guncelleme) throw hata(404, 'Bulunamadı.');
    guncelleme.dosyaGonder(res, p[1]);
    return HAM_CEVAP;
  }
  async function yonetimTutma(req) { yoneticiGerekli(req); return takip.tutmaOrani({}); }
  async function yonetimSurum(req) { yoneticiGerekli(req); return surumYayinlayici ? surumYayinlayici.durum() : { yok: true }; }
  async function yonetimSurumYayinla(req, g) {
    const y = yoneticiGerekli(req);
    if (!surumYayinlayici) throw hata(503, 'Sürüm yayınlama bu sunucuda kapalı.');
    let sonuc;
    try { sonuc = await surumYayinlayici.yayinla(String(g.not ?? '').slice(0, 500)); }
    catch (e) { throw hata(502, String(e?.message ?? e).slice(0, 300)); }
    q.denetimEkle.run(y.id, 'surum-yayinla', `${sonuc.surum} (${sonuc.kod})`, istemciIp(req), simdi());
    return sonuc;
  }

  function analizIade(analizId, neden) {
    islem(db, () => {
      const a = db.prepare("SELECT * FROM analizler WHERE id = ? AND durum = 'isleniyor'").get(analizId);
      if (!a) return;
      db.prepare("UPDATE analizler SET durum = 'hata', hata = ?, bitis = ? WHERE id = ?").run(neden, simdi(), analizId);
      if (a.ucretsiz === 2) {
        // sınırsız üyelikte iade edilecek bir şey yok
      } else if (a.ucretsiz === 1) {
        db.prepare('UPDATE kullanicilar SET ucretsiz_hak = ucretsiz_hak + 1 WHERE id = ?').run(a.kullanici_id);
        q.hareketEkle.run(a.kullanici_id, 0, 'iade', `Ücretsiz hak iadesi: ${a.ev} - ${a.deplasman}`, `analiz:${a.id}`, q.kullaniciId.get(a.kullanici_id).kredi, simdi());
      } else {
        krediDegistir(a.kullanici_id, a.fiyat, 'iade', `İade: ${a.ev} - ${a.deplasman}`, `analiz:${a.id}`);
      }
    });
  }

  /** Sunucu kapanırken yarım kalan analizlerin kredisi iade edilir. */
  function takiliIade() {
    const liste = db.prepare("SELECT id FROM analizler WHERE durum = 'isleniyor' AND zaman <= ?").all(simdi() - TAKILI_ANALIZ);
    for (const a of liste) analizIade(a.id, 'Sunucu yeniden başladı veya analiz takıldı.');
    return liste.length;
  }

  // =====================================================================
  //  YÖNETİCİ UÇLARI
  // =====================================================================
  function geciciAl(g) {
    const t = typeof g.gecici === 'string' ? g.gecici : '';
    const kayit = geciciYonetim.get(tokenHash(t));
    if (!kayit || kayit.bitis <= simdi()) throw hata(401, 'Giriş süresi doldu, baştan giriş yapın.');
    return kayit;
  }
  function yonetimCerezi(token, omurSn) {
    return `yonetim=${token}; Path=/api/yonetim; HttpOnly; Secure; SameSite=Strict; Max-Age=${omurSn}`;
  }

  async function yonetimGiris(req, g) {
    const ip = istemciIp(req);
    if (sinir.yonetimIp.engelli(ip) || sinir.yonetimGenel.engelli('hepsi')) throw hata(429, 'Çok fazla deneme. 15 dakika sonra tekrar deneyin.');
    const eposta = epostaAl(g.eposta);
    if (typeof g.parola !== 'string' || g.parola.length > 200) throw hata(400, 'Parola gerekli.');
    const k = q.kullaniciEposta.get(eposta);
    const dogru = k && yonetici && eposta === yonetici && k.dogrulandi && !k.engelli
      ? await parolaDogrula(g.parola, k.parola) : await sahteDogrula(g.parola);
    if (!dogru) {
      sinir.yonetimIp.say(ip); sinir.yonetimGenel.say('hepsi');
      denetim(null, 'yonetim_giris_hatali', { eposta: eposta.slice(0, 80) }, req);
      throw hata(401, 'Giriş bilgileri hatalı.');
    }
    const { token, hash } = tokenUret();
    geciciYonetim.set(hash, { kullaniciId: k.id, bitis: simdi() + 5 * DK, deneme: 0 });
    if (k.totp_acik) return { adim: 'totp', gecici: token };
    await kodGonder(k, 'yonetici');
    return { adim: 'kurulum', gecici: token, mesaj: `${eposta} adresine kurulum kodu gönderildi.` };
  }

  async function yonetimKurulumKodu(req, g) {
    const gc = geciciAl(g);
    const k = q.kullaniciId.get(gc.kullaniciId);
    if (k.totp_acik) throw hata(409, 'İki adımlı doğrulama zaten kurulu.');
    kodKontrol(k, 'yonetici', kodAl(g.kod), istemciIp(req));
    const gizliAnahtar = totpGizliUret();
    gc.kurulumGizli = gizliAnahtar; gc.epostaOnayli = true;
    const uri = `otpauth://totp/${encodeURIComponent('Anında Maç Analizi:' + k.eposta)}?secret=${gizliAnahtar}&issuer=${encodeURIComponent('Anında Maç Analizi')}&digits=6&period=30`;
    return { gizli: gizliAnahtar, uri };
  }

  function totpDenemeSay(gc, ip) {
    gc.deneme++;
    sinir.yonetimIp.say(ip); sinir.yonetimGenel.say('hepsi');
    if (gc.deneme >= 5) gc.bitis = 0;
  }

  async function yonetimKurulumOnay(req, g, res) {
    const gc = geciciAl(g);
    if (!gc.epostaOnayli || !gc.kurulumGizli) throw hata(400, 'Önce e-posta kodunu girin.');
    const adim = totpDogrula(gc.kurulumGizli, String(g.totp ?? ''), simdi());
    if (adim == null) { totpDenemeSay(gc, istemciIp(req)); throw hata(401, 'Doğrulama uygulamasındaki kod hatalı.'); }
    db.prepare('UPDATE kullanicilar SET totp_gizli = ?, totp_acik = 1, totp_son_adim = ? WHERE id = ?').run(gc.kurulumGizli, adim, gc.kullaniciId);
    geciciYonetim.delete(tokenHash(g.gecici));
    const k = q.kullaniciId.get(gc.kullaniciId);
    denetim(k, 'totp_kuruldu', null, req);
    res.setHeader('Set-Cookie', yonetimCerezi(oturumAc(k, 'yonetim', 'panel'), YONETIM_OMRU / 1000));
    return { tamam: true };
  }

  async function yonetimTotp(req, g, res) {
    const gc = geciciAl(g);
    const k = q.kullaniciId.get(gc.kullaniciId);
    if (!k.totp_acik) throw hata(400, 'İki adımlı doğrulama kurulu değil.');
    const adim = totpDogrula(k.totp_gizli, String(g.totp ?? ''), simdi(), k.totp_son_adim);
    if (adim == null) { totpDenemeSay(gc, istemciIp(req)); throw hata(401, 'Doğrulama kodu hatalı.'); }
    db.prepare('UPDATE kullanicilar SET totp_son_adim = ? WHERE id = ?').run(adim, k.id);
    geciciYonetim.delete(tokenHash(g.gecici));
    sinir.yonetimIp.sifirla(istemciIp(req));
    denetim(k, 'yonetim_giris', null, req);
    res.setHeader('Set-Cookie', yonetimCerezi(oturumAc(k, 'yonetim', 'panel'), YONETIM_OMRU / 1000));
    return { tamam: true };
  }

  async function yonetimCikis(req, _g, res) {
    const token = cerez(req, 'yonetim');
    if (token && token.length <= 100) q.oturumSil.run(tokenHash(token));
    res.setHeader('Set-Cookie', yonetimCerezi('', 0));
    return { tamam: true };
  }

  async function yonetimOzet(req) {
    const y = yoneticiGerekli(req);
    const bugun = new Date(simdi()); bugun.setHours(0, 0, 0, 0);
    return {
      yonetici: y.eposta,
      uyeSayisi: db.prepare('SELECT COUNT(*) AS n FROM kullanicilar').get().n,
      dogrulanmisUye: db.prepare('SELECT COUNT(*) AS n FROM kullanicilar WHERE dogrulandi = 1').get().n,
      bekleyenOdeme: db.prepare("SELECT COUNT(*) AS n FROM odemeler WHERE durum = 'bekliyor'").get().n,
      toplamKredi: db.prepare('SELECT COALESCE(SUM(kredi), 0) AS n FROM kullanicilar').get().n,
      onaylananTl: db.prepare("SELECT COALESCE(SUM(tutar_tl), 0) AS n FROM odemeler WHERE durum = 'onaylandi'").get().n,
      bugunAnaliz: db.prepare("SELECT COUNT(*) AS n FROM analizler WHERE durum = 'tamam' AND zaman >= ?").get(bugun.getTime()).n,
      bugunHata: db.prepare("SELECT COUNT(*) AS n FROM analizler WHERE durum = 'hata' AND zaman >= ?").get(bugun.getTime()).n,
      yzHazir: yz.hazir(),
    };
  }

  async function yonetimUyeler(req, _g, _res, url) {
    yoneticiGerekli(req);
    const ara = metinAl(url.searchParams.get('ara') ?? '', 'Arama', { maks: 100 }).toLowerCase();
    const sayfa = Math.max(0, Math.min(10_000, Number.parseInt(url.searchParams.get('sayfa') ?? '0', 10) || 0));
    const desen = `%${ara.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const uyeler = db.prepare(`SELECT id, eposta, dogrulandi, kredi, ucretsiz_hak, sinirsiz, engelli, olusturma, son_giris,
        (SELECT COUNT(*) FROM analizler a WHERE a.kullanici_id = k.id AND a.durum = 'tamam') AS analiz_sayisi
      FROM kullanicilar k WHERE eposta LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 50 OFFSET ?`).all(desen, sayfa * 50);
    return { uyeler, sayfa };
  }

  async function yonetimUye(req, _g, _res, _url, p) {
    yoneticiGerekli(req);
    const id = idAl(p[1]);
    const k = db.prepare('SELECT id, eposta, dogrulandi, kredi, ucretsiz_hak, sinirsiz, engelli, olusturma, son_giris FROM kullanicilar WHERE id = ?').get(id);
    if (!k) throw hata(404, 'Üye bulunamadı.');
    return {
      uye: k,
      hareketler: db.prepare('SELECT miktar, tur, aciklama, bakiye_sonra, zaman FROM kredi_hareketleri WHERE kullanici_id = ? ORDER BY id DESC LIMIT 100').all(id),
      odemeler: db.prepare('SELECT id, tutar_tl, kredi, kod, durum, olusturma, karar_zamani, yonetici_notu FROM odemeler WHERE kullanici_id = ? ORDER BY id DESC LIMIT 50').all(id),
      analizler: db.prepare('SELECT id, ev, deplasman, lig, kategori, fiyat, durum, kaynak, zaman FROM analizler WHERE kullanici_id = ? ORDER BY id DESC LIMIT 50').all(id),
    };
  }

  async function yonetimKredi(req, g, _res, _url, p) {
    const y = yoneticiGerekli(req);
    const id = idAl(p[1]);
    const miktar = g.miktar;
    if (!Number.isSafeInteger(miktar) || miktar === 0 || Math.abs(miktar) > 100_000) throw hata(400, 'Miktar sıfırdan farklı tam sayı olmalı (en fazla 100000).');
    const aciklama = metinAl(g.aciklama, 'Açıklama', { min: 2, maks: 120 });
    islem(db, () => {
      if (!q.kullaniciId.get(id)) throw hata(404, 'Üye bulunamadı.');
      if (!krediDegistir(id, miktar, 'duzeltme', aciklama, `yonetici:${y.id}`)) throw hata(400, 'Bakiye sıfırın altına düşemez.');
      q.denetimEkle.run(y.id, 'kredi_duzeltme', JSON.stringify({ uye: id, miktar, aciklama }), istemciIp(req), simdi());
    });
    return { tamam: true, kredi: q.kullaniciId.get(id).kredi };
  }

  async function yonetimEngel(req, g, _res, _url, p) {
    const y = yoneticiGerekli(req);
    const id = idAl(p[1]);
    if (typeof g.engelli !== 'boolean') throw hata(400, 'engelli true/false olmalı.');
    if (id === y.id) throw hata(400, 'Kendi hesabınızı askıya alamazsınız.');
    islem(db, () => {
      const r = db.prepare('UPDATE kullanicilar SET engelli = ? WHERE id = ?').run(g.engelli ? 1 : 0, id);
      if (r.changes !== 1) throw hata(404, 'Üye bulunamadı.');
      if (g.engelli) q.oturumlariSil.run(id);
      q.denetimEkle.run(y.id, g.engelli ? 'uye_askiya_alindi' : 'uye_acildi', JSON.stringify({ uye: id }), istemciIp(req), simdi());
    });
    return { tamam: true };
  }

  async function yonetimSinirsiz(req, g, _res, _url, p) {
    const y = yoneticiGerekli(req);
    const id = idAl(p[1]);
    if (typeof g.sinirsiz !== 'boolean') throw hata(400, 'sinirsiz true/false olmalı.');
    islem(db, () => {
      if (db.prepare('UPDATE kullanicilar SET sinirsiz = ? WHERE id = ?').run(g.sinirsiz ? 1 : 0, id).changes !== 1) throw hata(404, 'Üye bulunamadı.');
      q.denetimEkle.run(y.id, g.sinirsiz ? 'sinirsiz_acildi' : 'sinirsiz_kapatildi', JSON.stringify({ uye: id }), istemciIp(req), simdi());
    });
    return { tamam: true };
  }

  async function yonetimOdemeler(req, _g, _res, url) {
    yoneticiGerekli(req);
    const durum = url.searchParams.get('durum') ?? 'bekliyor';
    if (!['bekliyor', 'onaylandi', 'reddedildi', 'iptal', 'hepsi'].includes(durum)) throw hata(400, 'Geçersiz durum.');
    const ara = metinAl(url.searchParams.get('ara') ?? '', 'Arama', { maks: 100 }).toUpperCase();
    const desen = `%${ara.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const odemeler = db.prepare(`SELECT o.id, o.kod, o.tutar_tl, o.kredi, o.durum, o.olusturma, o.karar_zamani, o.yonetici_notu, o.dekont_sayisi, k.eposta, k.id AS kullanici_id
      FROM odemeler o JOIN kullanicilar k ON k.id = o.kullanici_id
      WHERE (? = 'hepsi' OR o.durum = ?) AND (o.kod LIKE ? ESCAPE '\\' OR UPPER(k.eposta) LIKE ? ESCAPE '\\')
      ORDER BY o.id DESC LIMIT 200`).all(durum, durum, desen, desen);
    return { odemeler };
  }

  async function yonetimOdemeKarar(req, g, _res, _url, p) {
    const y = yoneticiGerekli(req);
    const id = idAl(p[1]);
    const onay = p[2] === 'onay';
    const not = metinAl(g.not, 'Not', { maks: 200 });
    let sonuc;
    islem(db, () => {
      const o = db.prepare('SELECT * FROM odemeler WHERE id = ?').get(id);
      if (!o) throw hata(404, 'Ödeme bulunamadı.');
      if (o.durum !== 'bekliyor') throw hata(409, `Bu ödeme zaten "${o.durum}" durumunda.`);
      db.prepare('UPDATE odemeler SET durum = ?, karar_zamani = ?, yonetici_notu = ? WHERE id = ? AND durum = \'bekliyor\'')
        .run(onay ? 'onaylandi' : 'reddedildi', simdi(), not || null, id);
      if (onay) krediDegistir(o.kullanici_id, o.kredi, 'yukleme', `Havale ${o.tutar_tl} TL (${o.kod})`, `odeme:${o.id}`);
      q.denetimEkle.run(y.id, onay ? 'odeme_onay' : 'odeme_red', JSON.stringify({ odeme: id, kod: o.kod, tutar: o.tutar_tl, kredi: o.kredi }), istemciIp(req), simdi());
      sonuc = { tamam: true, durum: onay ? 'onaylandi' : 'reddedildi' };
    });
    return sonuc;
  }

  async function yonetimDekontlar(req, _g, _res, _url, p) {
    yoneticiGerekli(req);
    return { dekontlar: db.prepare('SELECT id, tur, boyut, zaman FROM dekontlar WHERE odeme_id = ? ORDER BY id').all(idAl(p[1])) };
  }

  /** Dekont dosyasını olduğu gibi gönderir (sadece yönetici; tarayıcıda çalıştırılamaz şekilde). */
  async function yonetimDekont(req, _g, res, _url, p) {
    const y = yoneticiGerekli(req);
    const d = db.prepare('SELECT d.*, o.kod FROM dekontlar d JOIN odemeler o ON o.id = d.odeme_id WHERE d.id = ?').get(idAl(p[1]));
    if (!d) throw hata(404, 'Dekont bulunamadı.');
    denetim(y, 'dekont_goruntulendi', { dekont: d.id, kod: d.kod }, req);
    res.writeHead(200, {
      ...GUVENLIK_BASLIKLARI,
      'Content-Type': d.tur,
      'Content-Length': d.boyut,
      'Cache-Control': 'no-store',
      'Content-Disposition': 'inline',
      'Content-Security-Policy': "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; sandbox",
    });
    res.end(Buffer.from(d.veri));
    return HAM_CEVAP;
  }

  async function yonetimAyarlar(req) {
    yoneticiGerekli(req);
    return { ayarlar: ayar.hepsi(), yzHazir: yz.hazir() };
  }

  async function yonetimAyarla(req, g) {
    const y = yoneticiGerekli(req);
    if (typeof g.anahtar !== 'string') throw hata(400, 'Ayar adı gerekli.');
    let deger;
    try { deger = ayar.ayarla(g.anahtar, g.deger); } catch (e) { throw hata(400, e.message); }
    denetim(y, 'ayar_degisti', { anahtar: g.anahtar, deger }, req);
    return { tamam: true, deger };
  }

  async function yonetimAnalizler(req) {
    yoneticiGerekli(req);
    return {
      analizler: db.prepare(`SELECT a.id, a.ev, a.deplasman, a.lig, a.kategori, a.fiyat, a.durum, a.kaynak, a.hata, a.zaman, k.eposta
        FROM analizler a JOIN kullanicilar k ON k.id = a.kullanici_id ORDER BY a.id DESC LIMIT 200`).all(),
    };
  }

  async function yonetimDenetim(req) {
    yoneticiGerekli(req);
    return { kayitlar: db.prepare('SELECT islem, detay, ip, zaman FROM denetim ORDER BY id DESC LIMIT 200').all() };
  }

  // =====================================================================
  //  YÖNLENDİRME
  // =====================================================================
  const ROTALAR = [
    ['GET', /^\/api\/saglik$/, async () => ({ tamam: true, surum: SURUM, eposta: smtp.yapilandirildi, yz: yz.hazir().length > 0 })],
    ['POST', /^\/api\/kayit$/, kayit],
    ['POST', /^\/api\/dogrula$/, dogrula],
    ['POST', /^\/api\/kod-tekrar$/, kodTekrar],
    ['POST', /^\/api\/giris$/, giris],
    ['POST', /^\/api\/cikis$/, cikis],
    ['POST', /^\/api\/parola-unuttum$/, parolaUnuttum],
    ['POST', /^\/api\/parola-sifirla$/, parolaSifirla],
    ['GET', /^\/api\/ben$/, ben],
    ['GET', /^\/api\/paketler$/, paketler],
    ['POST', /^\/api\/odeme$/, odemeOlustur],
    ['GET', /^\/api\/odemelerim$/, odemelerim],
    ['POST', /^\/api\/odeme\/iptal$/, odemeIptal],
    ['GET', /^\/api\/hareketlerim$/, hareketlerim],
    ['POST', /^\/api\/odeme\/dekont$/, dekontYukle],
    ['GET', /^\/api\/spor\/ligler$/, sporLigler],
    ['GET', /^\/api\/sporlar\/maclar$/, sporMaclari],
    ['GET', /^\/api\/spor\/([a-z]{3,30}\.php)$/, sporSorgu],
    ['POST', /^\/api\/analiz\/fiyat$/, analizFiyat],
    ['POST', /^\/api\/analiz$/, analiz],
    ['POST', /^\/api\/yonetim\/giris$/, yonetimGiris],
    ['POST', /^\/api\/yonetim\/kurulum-kodu$/, yonetimKurulumKodu],
    ['POST', /^\/api\/yonetim\/kurulum-onay$/, yonetimKurulumOnay],
    ['POST', /^\/api\/yonetim\/totp$/, yonetimTotp],
    ['POST', /^\/api\/yonetim\/cikis$/, yonetimCikis],
    ['GET', /^\/api\/yonetim\/ozet$/, yonetimOzet],
    ['GET', /^\/api\/yonetim\/uyeler$/, yonetimUyeler],
    ['GET', /^\/api\/yonetim\/uye\/(\d{1,12})$/, yonetimUye],
    ['POST', /^\/api\/yonetim\/uye\/(\d{1,12})\/kredi$/, yonetimKredi],
    ['POST', /^\/api\/yonetim\/uye\/(\d{1,12})\/engel$/, yonetimEngel],
    ['POST', /^\/api\/yonetim\/uye\/(\d{1,12})\/sinirsiz$/, yonetimSinirsiz],
    ['GET', /^\/api\/yonetim\/odemeler$/, yonetimOdemeler],
    ['POST', /^\/api\/yonetim\/odeme\/(\d{1,12})\/(onay|red)$/, yonetimOdemeKarar],
    ['GET', /^\/api\/yonetim\/odeme\/(\d{1,12})\/dekontlar$/, yonetimDekontlar],
    ['GET', /^\/api\/yonetim\/dekont\/(\d{1,12})$/, yonetimDekont],
    ['GET', /^\/api\/yonetim\/ayarlar$/, yonetimAyarlar],
    ['POST', /^\/api\/yonetim\/ayarlar$/, yonetimAyarla],
    ['GET', /^\/api\/yonetim\/analizler$/, yonetimAnalizler],
    ['GET', /^\/api\/yonetim\/denetim$/, yonetimDenetim],
    ['GET', /^\/api\/yonetim\/tutma$/, yonetimTutma],
    ['GET', /^\/api\/yonetim\/surum$/, yonetimSurum],
    ['POST', /^\/api\/yonetim\/surum-yayinla$/, yonetimSurumYayinla],
    ['GET', /^\/api\/favoriler$/, favorilerim],
    ['POST', /^\/api\/favoriler$/, favoriEkle],
    ['POST', /^\/api\/favoriler\/sil$/, favoriSil],
    ['POST', /^\/api\/favoriler\/okundu$/, favoriOkundu],
    ['GET', /^\/api\/surum$/, surumSorgu],
    ['GET', /^\/indir\/([a-z0-9.-]{1,80}\.(?:apk|zip))$/, surumIndir],
  ];

  // Yönetici paneli dosyaları (sabit liste; dosya yolu kullanıcıdan alınmaz)
  const STATIK = {
    '/yonetim': ['yonetim.html', 'text/html; charset=utf-8'],
    '/yonetim/': ['yonetim.html', 'text/html; charset=utf-8'],
    '/yonetim/panel.js': ['panel.js', 'text/javascript; charset=utf-8'],
    '/yonetim/panel.css': ['panel.css', 'text/css; charset=utf-8'],
    '/yonetim/logo.png': ['anindaustam-logo.png', 'image/png'],
  };
  const statikOnbellek = new Map();
  function statikGonder(res, yol) {
    const [dosya, tur] = STATIK[yol];
    let icerik = statikOnbellek.get(dosya);
    if (!icerik) { icerik = readFileSync(new URL(dosya, publicDizini)); statikOnbellek.set(dosya, icerik); }
    res.writeHead(200, {
      ...GUVENLIK_BASLIKLARI,
      'Content-Type': tur,
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
    res.end(icerik);
  }

  async function isle(req, res) {
    let url;
    try { url = new URL(req.url, 'http://yerel'); } catch { return gonder(res, 400, { hata: 'Geçersiz adres.' }); }
    try {
      if (izinliHostlar) {
        const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
        if (!izinliHostlar.includes(host)) return gonder(res, 421, { hata: 'Bu adres Anında Maç Analizi sunucusuna ait değil.' });
      }
      const ip = istemciIp(req);
      if (sinir.genel.engelli(ip)) return gonder(res, 429, { hata: 'Çok fazla istek, lütfen biraz bekleyin.' });
      sinir.genel.say(ip);

      if (req.method === 'GET' && publicDizini && STATIK[url.pathname]) return statikGonder(res, url.pathname);
      // Ana adres ve yanlış yazımlar (büyük harf, ö, .html) panele yönlenir
      if (req.method === 'GET' && publicDizini) {
        let yol = url.pathname;
        try { yol = decodeURIComponent(yol); } catch { /* bozuk adres */ }
        yol = yol.toLocaleLowerCase('tr').replace(/ö/g, 'o').replace(/\/+$/, '');
        if (['', '/yonetim', '/yonetim.html', '/panel', '/admin'].includes(yol)) {
          res.writeHead(302, { ...GUVENLIK_BASLIKLARI, Location: '/yonetim', 'Cache-Control': 'no-store' });
          return res.end();
        }
      }

      let yolVar = false;
      for (const [yontem, desen, fn] of ROTALAR) {
        const p = desen.exec(url.pathname);
        if (!p) continue;
        yolVar = true;
        if (req.method !== yontem) continue;
        const g = req.method === 'POST' ? await govdeOku(req, url.pathname === '/api/odeme/dekont' ? MAKS_DEKONT_GOVDE : MAKS_GOVDE) : {};
        const sonuc = await fn(req, g, res, url, p);
        if (sonuc === HAM_CEVAP) return undefined;
        return gonder(res, 200, sonuc);
      }
      return yolVar ? gonder(res, 405, { hata: 'Yönteme izin verilmiyor.' }) : gonder(res, 404, { hata: 'Bulunamadı.' });
    } catch (e) {
      if (e instanceof HttpHata) return gonder(res, e.durum, { hata: e.message, ...e.ek });
      log.error?.(`[hata] ${req.method} ${url.pathname}: ${e?.stack ?? e}`);
      return gonder(res, 500, { hata: 'Sunucu hatası, lütfen tekrar deneyin.' });
    }
  }

  function temizle() {
    const t = simdi();
    q.eskiOturumSil.run(t); q.eskiKodSil.run(t);
    for (const s of Object.values(sinir)) s.temizle(t);
    for (const [h, g] of geciciYonetim) if (g.bitis <= t) geciciYonetim.delete(h);
  }

  return { isle, temizle, takiliIade, ayar, arkaPlan };
}

export const gizliUret = () => randomBytes(32).toString('base64url');
