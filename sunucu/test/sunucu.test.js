// Uçtan uca testler: gerçek HTTP sunucusu (rastgele port, 127.0.0.1), bellek içi veritabanı,
// sahte e-posta ve sahte yapay zeka. Dışarıya hiçbir bağlantı yapılmaz.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { dbAc } from '../src/db.js';
import { sunucuBaslat } from '../src/server.js';
import { totpKodu } from '../src/guvenlik.js';

const YONETICI = 'admin@anindaustam.com.tr';
const gelenKutusu = [];
const smtp = { yapilandirildi: true, async gonder(m) { gelenKutusu.push(m); return true; } };
let yzDavranis = 'iyi';
const yz = {
  hazir: () => ['sahte'],
  async analizEt(mac) {
    if (yzDavranis === 'hata') throw new Error('servis yok');
    return { sonuc: { macSonucu: { ev: 50, beraberlik: 25, deplasman: 25 }, yorum: `${mac.ev} analizi` }, kaynak: 'sahte' };
  },
};
const sportsdb = {
  ligler: () => ({ ligler: [{ id: '5504', slug: 'nzl.sdb5504', ad: 'NZ Lig', ulke: 'Yeni Zelanda', bayrak: 'nz', logo: null }], hazirlaniyor: false, premium: true }),
  async getir(dosya, p) { if (!/^\d+$/.test(p.id ?? '')) throw new Error('Geçersiz parametre'); return { events: [{ idEvent: '9', dosya }] }; },
};
let sunucu, adres, db;
const sessiz = { log() {}, warn() {}, error() {} };

before(async () => {
  db = dbAc(':memory:');
  const r = await sunucuBaslat({ port: 0, db, smtp, yz, sportsdb, gizli: 'x'.repeat(40), yoneticiEposta: YONETICI, izinliHostlar: null, publicDizini: new URL('../public/', import.meta.url), log: sessiz });
  sunucu = r.sunucu; adres = `http://127.0.0.1:${r.port}`;
});
after(() => sunucu.close());

async function istek(yol, { govde, token, cerez, basliklar = {}, yontem } = {}) {
  const r = await fetch(adres + yol, {
    method: yontem ?? (govde ? 'POST' : 'GET'),
    headers: {
      ...(govde ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cerez ? { Cookie: cerez } : {}),
      ...basliklar,
    },
    body: govde ? JSON.stringify(govde) : undefined,
  });
  return { durum: r.status, v: await r.json().catch(() => ({})), r };
}
const sonKod = (kime) => { const m = [...gelenKutusu].reverse().find((x) => x.kime === kime); return /(\d{6})/.exec(m.metin)[1]; };
const XFF = (ip) => ({ 'X-Forwarded-For': ip });

async function uyeOl(eposta, parola = 'Parola123', ip = '10.0.0.1') {
  const k = await istek('/api/kayit', { govde: { eposta, parola }, basliklar: XFF(ip) });
  assert.equal(k.durum, 200, JSON.stringify(k.v));
  const d = await istek('/api/dogrula', { govde: { eposta, kod: sonKod(eposta) } });
  assert.equal(d.durum, 200, JSON.stringify(d.v));
  return d.v.token;
}

test('sağlık', async () => {
  const { durum, v } = await istek('/api/saglik');
  assert.equal(durum, 200); assert.equal(v.tamam, true);
});

test('kayıt: zayıf parola ve hatalı e-posta reddedilir', async () => {
  assert.equal((await istek('/api/kayit', { govde: { eposta: 'a@b.co', parola: 'kisa' } })).durum, 400);
  assert.equal((await istek('/api/kayit', { govde: { eposta: 'a@b.co', parola: 'sadeceharf' } })).durum, 400);
  assert.equal((await istek('/api/kayit', { govde: { eposta: 'yanlis', parola: 'Parola123' } })).durum, 400);
  assert.equal((await istek('/api/kayit', { govde: { eposta: ['x'], parola: 'Parola123' } })).durum, 400);
});

test('kayıt + doğrulama + giriş + şifreler düz metin saklanmaz', async () => {
  const token = await uyeOl('uye1@ornek.com');
  const ben = await istek('/api/ben', { token });
  assert.equal(ben.v.kullanici.eposta, 'uye1@ornek.com');
  assert.equal(ben.v.kullanici.kredi, 0);
  const satir = db.prepare('SELECT parola FROM kullanicilar WHERE eposta = ?').get('uye1@ornek.com');
  assert.match(satir.parola, /^scrypt\$/);
  assert.ok(!satir.parola.includes('Parola123'));
  const g = await istek('/api/giris', { govde: { eposta: 'UYE1@ornek.com', parola: 'Parola123' } });
  assert.equal(g.durum, 200); assert.ok(g.v.token);
});

test('doğrulanmamış hesap giriş yapamaz, kod 5 yanlışta geçersizleşir', async () => {
  await istek('/api/kayit', { govde: { eposta: 'dog@ornek.com', parola: 'Parola123' }, basliklar: XFF('10.0.0.2') });
  const g = await istek('/api/giris', { govde: { eposta: 'dog@ornek.com', parola: 'Parola123' }, basliklar: XFF('10.0.0.2') });
  assert.equal(g.durum, 403); assert.equal(g.v.dogrulanmadi, true);
  const dogru = sonKod('dog@ornek.com');
  const yanlis = dogru === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await istek('/api/dogrula', { govde: { eposta: 'dog@ornek.com', kod: yanlis }, basliklar: XFF('10.0.0.2') });
  const d = await istek('/api/dogrula', { govde: { eposta: 'dog@ornek.com', kod: dogru }, basliklar: XFF('10.0.0.2') });
  assert.equal(d.durum, 400, 'beş yanlıştan sonra doğru kod da kabul edilmemeli');
});

test('giriş deneme sınırı: 10 yanlış parolada hesap kilitlenir', async () => {
  await uyeOl('kilit@ornek.com', 'Parola123', '10.0.0.3');
  for (let i = 0; i < 10; i++) {
    const r = await istek('/api/giris', { govde: { eposta: 'kilit@ornek.com', parola: 'Yanlis999' }, basliklar: XFF(`10.1.0.${i}`) });
    assert.equal(r.durum, 401);
  }
  const r = await istek('/api/giris', { govde: { eposta: 'kilit@ornek.com', parola: 'Parola123' }, basliklar: XFF('10.1.1.1') });
  assert.equal(r.durum, 429, 'doğru parola bile kilit süresince reddedilmeli');
});

test('parola sıfırlama tüm oturumları kapatır', async () => {
  const token = await uyeOl('sifre@ornek.com', 'Parola123', '10.0.0.4');
  await istek('/api/parola-unuttum', { govde: { eposta: 'sifre@ornek.com' } });
  const s = await istek('/api/parola-sifirla', { govde: { eposta: 'sifre@ornek.com', kod: sonKod('sifre@ornek.com'), parola: 'YeniParola1' } });
  assert.equal(s.durum, 200);
  assert.equal((await istek('/api/ben', { token })).durum, 401);
  assert.equal((await istek('/api/giris', { govde: { eposta: 'sifre@ornek.com', parola: 'YeniParola1' } })).durum, 200);
});

test('oturumsuz ve sahte oturumla erişim yok', async () => {
  assert.equal((await istek('/api/ben')).durum, 401);
  assert.equal((await istek('/api/ben', { token: 'uydurma' })).durum, 401);
  assert.equal((await istek('/api/analiz/fiyat', { govde: { mac: {} } })).durum, 401);
});

// ---------- Yönetici ----------
let yonetimCerez = '';
const Y = { 'X-Yonetim': '1' };
async function yonetim(yol, govde) { return istek(`/api/yonetim/${yol}`, { govde, cerez: yonetimCerez, basliklar: Y }); }

test('yönetici: ilk giriş e-posta kodu + TOTP kurulumu, sonra TOTP ile giriş', async () => {
  await uyeOl(YONETICI, 'YoneticiParola1', '10.0.0.5');
  // Yönetici olmayan üye panele giremez
  const yabanci = await istek('/api/yonetim/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' }, basliklar: XFF('10.2.0.1') });
  assert.equal(yabanci.durum, 401);

  const g = await istek('/api/yonetim/giris', { govde: { eposta: YONETICI, parola: 'YoneticiParola1' }, basliklar: XFF('10.2.0.2') });
  assert.equal(g.durum, 200); assert.equal(g.v.adim, 'kurulum');
  const k = await istek('/api/yonetim/kurulum-kodu', { govde: { gecici: g.v.gecici, kod: sonKod(YONETICI) } });
  assert.equal(k.durum, 200); assert.ok(k.v.gizli);
  const yanlis = await istek('/api/yonetim/kurulum-onay', { govde: { gecici: g.v.gecici, totp: '000000' } });
  assert.equal(yanlis.durum, 401);
  const o = await istek('/api/yonetim/kurulum-onay', { govde: { gecici: g.v.gecici, totp: totpKodu(k.v.gizli, Math.floor(Date.now() / 30000)) } });
  assert.equal(o.durum, 200);
  const cerez = o.r.headers.get('set-cookie');
  assert.match(cerez, /HttpOnly/); assert.match(cerez, /Secure/); assert.match(cerez, /SameSite=Strict/);
  yonetimCerez = cerez.split(';')[0];

  // Özel başlık olmadan (CSRF) reddedilir
  assert.equal((await istek('/api/yonetim/ozet', { cerez: yonetimCerez })).durum, 403);
  assert.equal((await yonetim('ozet')).durum, 200);

  // Sonraki girişte TOTP istenir; aynı kod ikinci kez kullanılamaz
  const g2 = await istek('/api/yonetim/giris', { govde: { eposta: YONETICI, parola: 'YoneticiParola1' }, basliklar: XFF('10.2.0.3') });
  assert.equal(g2.v.adim, 'totp');
  const ayniKod = totpKodu(k.v.gizli, Math.floor(Date.now() / 30000));
  assert.equal((await istek('/api/yonetim/totp', { govde: { gecici: g2.v.gecici, totp: ayniKod } })).durum, 401, 'kullanılmış kod tekrar kabul edilmemeli');
  const sonraki = totpKodu(k.v.gizli, Math.floor(Date.now() / 30000) + 1);
  assert.equal((await istek('/api/yonetim/totp', { govde: { gecici: g2.v.gecici, totp: sonraki } })).durum, 200);

  // Uygulama oturumu panelde, panel çerezi uygulamada geçmez
  const uyeToken = (await istek('/api/giris', { govde: { eposta: YONETICI, parola: 'YoneticiParola1' } })).v.token;
  assert.equal((await istek('/api/yonetim/ozet', { token: uyeToken, basliklar: Y })).durum, 401);
});

test('ödeme: IBAN yokken talep açılamaz; ayarlar doğrulanır', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  assert.equal((await istek('/api/odeme', { govde: { paketId: 'p100' }, token })).durum, 503);
  assert.equal((await yonetim('ayarlar', { anahtar: 'iban', deger: 'TR000000000000000000000000' })).durum, 400, 'kontrol hanesi tutmayan IBAN');
  assert.equal((await yonetim('ayarlar', { anahtar: 'fiyatNormal', deger: -5 })).durum, 400);
  assert.equal((await yonetim('ayarlar', { anahtar: 'bilinmeyen', deger: 1 })).durum, 400);
  assert.equal((await yonetim('ayarlar', { anahtar: 'iban', deger: 'TR33 0006 1005 1978 6457 8413 26' })).durum, 200);
  assert.equal((await yonetim('ayarlar', { anahtar: 'ibanAd', deger: 'Enes Keskin' })).durum, 200);
});

test('ödeme → yönetici onayı → kredi; tekrar onay yapılamaz', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  const p = await istek('/api/paketler', { token });
  assert.deepEqual(p.v.paketler.map((x) => [x.tutar, x.kredi]), [[100, 110], [250, 300]]);
  assert.equal((await istek('/api/odeme', { govde: { paketId: 'uydurma' }, token })).durum, 400);
  const o = await istek('/api/odeme', { govde: { paketId: 'p100' }, token });
  assert.equal(o.durum, 200); assert.match(o.v.odeme.kod, /^AMA-[A-Z2-9]{6}$/); assert.equal(o.v.iban, 'TR330006100519786457841326');

  const bekleyen = await yonetim('odemeler?durum=bekliyor');
  const kayit = bekleyen.v.odemeler.find((x) => x.kod === o.v.odeme.kod);
  assert.ok(kayit);
  assert.equal((await yonetim(`odeme/${kayit.id}/onay`, {})).durum, 200);
  assert.equal((await yonetim(`odeme/${kayit.id}/onay`, {})).durum, 409, 'iki kez onaylanmamalı');
  assert.equal((await istek('/api/ben', { token })).v.kullanici.kredi, 110);

  // Üye sadece kendi ödemesini iptal edebilir
  const o2 = await istek('/api/odeme', { govde: { paketId: 'p250' }, token });
  const baska = await uyeOl('uye2@ornek.com', 'Parola123', '10.0.0.6');
  assert.equal((await istek('/api/odeme/iptal', { govde: { id: o2.v.odeme.id }, token: baska })).durum, 404);
  assert.equal((await istek('/api/odeme/iptal', { govde: { id: o2.v.odeme.id }, token })).durum, 200);
});

const MAC = { id: '401', ev: 'Galatasaray', deplasman: 'Fenerbahce', ligSlug: 'tur.1', lig: 'Süper Lig', tarih: '2026-12-07T17:00:00Z', asama: '' };

test('fiyat: derbi, Şampiyonlar Ligi, final 15; normal 10', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  const f = async (m) => (await istek('/api/analiz/fiyat', { govde: { mac: { ...MAC, ...m } }, token })).v.normalFiyat;
  assert.equal(await f({}), 15);
  assert.equal(await f({ deplasman: 'Kasımpaşa' }), 10);
  assert.equal(await f({ ev: 'Arsenal', deplasman: 'Inter', ligSlug: 'uefa.champions' }), 15);
  assert.equal(await f({ ev: 'Arsenal', deplasman: 'Chelsea', ligSlug: 'eng.fa', asama: 'Final' }), 15);
  assert.equal(await f({ ev: 'Arsenal', deplasman: 'Chelsea', ligSlug: 'eng.fa', asama: 'Semifinal' }), 10);
  assert.equal(await f({ ev: 'Beşiktaş JK', deplasman: 'Trabzonspor' }), 15);
});

test('yeni üyeye 2 ücretsiz analiz: hata olursa hak geri verilir, bitince kredi istenir', async () => {
  const token = await uyeOl('bedava@ornek.com', 'Parola123', '10.0.0.9');
  const ben = (await istek('/api/ben', { token })).v.kullanici;
  assert.equal(ben.ucretsizHak, 2); assert.equal(ben.kredi, 0);
  const fiyat = (await istek('/api/analiz/fiyat', { govde: { mac: MAC }, token })).v;
  assert.equal(fiyat.fiyat, 0); assert.equal(fiyat.ucretsiz, true); assert.equal(fiyat.kalanUcretsiz, 2); assert.equal(fiyat.normalFiyat, 15);
  // ücretli fiyatla gelirse reddedilir
  assert.equal((await istek('/api/analiz', { govde: { istekId: 'bedava-001', mac: MAC, veri: {}, fiyat: 15 }, token })).durum, 409);
  assert.equal((await istek('/api/analiz', { govde: { istekId: 'bedava-001', mac: MAC, veri: {}, fiyat: 0 }, token })).v.ucretsizHak, 1);
  yzDavranis = 'hata';
  const h = await istek('/api/analiz', { govde: { istekId: 'bedava-002', mac: MAC, veri: {}, fiyat: 0 }, token });
  yzDavranis = 'iyi';
  assert.equal(h.durum, 502);
  assert.equal((await istek('/api/ben', { token })).v.kullanici.ucretsizHak, 1, 'hata olunca hak geri gelmeli');
  assert.equal((await istek('/api/analiz', { govde: { istekId: 'bedava-003', mac: MAC, veri: {}, fiyat: 0 }, token })).durum, 200);
  const son = await istek('/api/analiz/fiyat', { govde: { mac: MAC }, token });
  assert.equal(son.v.ucretsiz, false); assert.equal(son.v.fiyat, 15); assert.equal(son.v.yeterli, false);
  const r = await istek('/api/analiz', { govde: { istekId: 'bedava-004', mac: MAC, veri: {}, fiyat: 15 }, token });
  assert.equal(r.durum, 402); assert.equal(r.v.yetersiz, true);
  // Testin geri kalanı ücretli akışı denediği için eski üyelerin ücretsiz hakları sıfırlanır
  db.exec("UPDATE kullanicilar SET ucretsiz_hak = 0");
});

test('sınırsız kredi: yönetici açınca kredi düşmeden analiz, kapatınca normale döner', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'bedava@ornek.com', parola: 'Parola123' } })).v.token;
  const id = db.prepare('SELECT id FROM kullanicilar WHERE eposta = ?').get('bedava@ornek.com').id;
  assert.equal((await istek(`/api/yonetim/uye/${id}/sinirsiz`, { govde: { sinirsiz: true } })).durum, 403, 'oturumsuz açılamaz');
  assert.equal((await yonetim(`uye/${id}/sinirsiz`, { sinirsiz: true })).durum, 200);
  const f = (await istek('/api/analiz/fiyat', { govde: { mac: MAC }, token })).v;
  assert.equal(f.sinirsiz, true); assert.equal(f.fiyat, 0);
  for (let i = 0; i < 3; i++) {
    const r = await istek('/api/analiz', { govde: { istekId: `sinirsiz-0${i}`, mac: MAC, veri: {}, fiyat: 0 }, token });
    assert.equal(r.durum, 200); assert.equal(r.v.kredi, 0);
  }
  assert.equal((await yonetim(`uye/${id}/sinirsiz`, { sinirsiz: false })).durum, 200);
  assert.equal((await istek('/api/analiz/fiyat', { govde: { mac: MAC }, token })).v.fiyat, 15);
});

test('dekont: sahibi yükler, türü denetlenir, yöneticiye ekli e-posta gider, panelde görünür', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'bedava@ornek.com', parola: 'Parola123' } })).v.token;
  const oncekiTalep = gelenKutusu.length;
  const o = (await istek('/api/odeme', { govde: { paketId: 'p100' }, token })).v.odeme;
  await new Promise((c) => setTimeout(c, 20));
  const talep = gelenKutusu.slice(oncekiTalep).find((x) => x.kime === YONETICI);
  assert.ok(talep, 'ödeme talebi yöneticiye e-postayla bildirilir');
  assert.match(talep.konu, new RegExp(`Ödeme bildirimi: ${o.kod}`)); assert.match(talep.metin, /bedava@ornek\.com/); assert.match(talep.html, /ÖDEME BİLDİRİMİ/);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);
  assert.equal((await istek('/api/odeme/dekont', { govde: { id: o.id, veri: Buffer.from('<script>alert(1)</script>'.repeat(10)).toString('base64') }, token })).durum, 415);
  const baska = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  assert.equal((await istek('/api/odeme/dekont', { govde: { id: o.id, veri: png.toString('base64') }, token: baska })).durum, 404, 'başkasının ödemesine yüklenemez');
  const once = gelenKutusu.length;
  const r = await istek('/api/odeme/dekont', { govde: { id: o.id, veri: png.toString('base64') }, token });
  assert.equal(r.durum, 200, JSON.stringify(r.v)); assert.equal(r.v.eposta, true);
  const m = gelenKutusu[gelenKutusu.length - 1];
  assert.equal(gelenKutusu.length, once + 1); assert.equal(m.kime, YONETICI); assert.equal(m.ekler[0].tur, 'image/png');
  assert.match(m.metin, new RegExp(o.kod)); assert.match(m.html, /Anında Ustam/);
  const liste = await yonetim(`odeme/${o.id}/dekontlar`);
  assert.equal(liste.v.dekontlar.length, 1);
  const dosya = await fetch(`${adres}/api/yonetim/dekont/${liste.v.dekontlar[0].id}`, { headers: { Cookie: yonetimCerez, ...Y } });
  assert.equal(dosya.status, 200); assert.equal(dosya.headers.get('content-type'), 'image/png');
  assert.match(dosya.headers.get('content-security-policy'), /sandbox/);
  assert.ok(Buffer.from(await dosya.arrayBuffer()).equals(png));
  assert.equal((await fetch(`${adres}/api/yonetim/dekont/${liste.v.dekontlar[0].id}`, { headers: Y })).status, 401);
  for (let i = 0; i < 2; i++) await istek('/api/odeme/dekont', { govde: { id: o.id, veri: png.toString('base64') }, token });
  assert.equal((await istek('/api/odeme/dekont', { govde: { id: o.id, veri: png.toString('base64') }, token })).durum, 409, 'en fazla 3 dekont');
});

test('analiz: kredi düşer; aynı istek ikinci kez ücretlenmez; hata olursa iade', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  const veri = { form: [1, 2, 3] };
  // Yanlış fiyatla gelirse kredi düşmez
  const yanlisFiyat = await istek('/api/analiz', { govde: { istekId: 'istek-0001', mac: MAC, veri, fiyat: 10 }, token });
  assert.equal(yanlisFiyat.durum, 409); assert.equal(yanlisFiyat.v.fiyat, 15);

  const a = await istek('/api/analiz', { govde: { istekId: 'istek-0001', mac: MAC, veri, fiyat: 15 }, token });
  assert.equal(a.durum, 200, JSON.stringify(a.v)); assert.equal(a.v.kredi, 95);
  const tekrar = await istek('/api/analiz', { govde: { istekId: 'istek-0001', mac: MAC, veri, fiyat: 15 }, token });
  assert.equal(tekrar.durum, 200); assert.equal(tekrar.v.kredi, 95, 'aynı istek iki kez ücretlenmemeli');

  yzDavranis = 'hata';
  const h = await istek('/api/analiz', { govde: { istekId: 'istek-0002', mac: MAC, veri, fiyat: 15 }, token });
  yzDavranis = 'iyi';
  assert.equal(h.durum, 502); assert.equal(h.v.iade, 15); assert.equal(h.v.kredi, 95);
  const har = (await istek('/api/hareketlerim', { token })).v.hareketler.map((x) => x.tur);
  assert.deepEqual(har.slice(0, 4), ['iade', 'analiz', 'analiz', 'yukleme']);
});

test('analiz: yetersiz kredi, doğrulanmamış hesap, büyük veri reddedilir', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'uye2@ornek.com', parola: 'Parola123' } })).v.token;
  const r = await istek('/api/analiz', { govde: { istekId: 'istek-0003', mac: MAC, veri: {}, fiyat: 15 }, token });
  assert.equal(r.durum, 402); assert.equal(r.v.yetersiz, true);
  const buyuk = await istek('/api/analiz', { govde: { istekId: 'istek-0004', mac: MAC, veri: { x: 'a'.repeat(150_000) }, fiyat: 15 }, token });
  assert.equal(buyuk.durum, 413);
  const zararli = await istek('/api/analiz', { govde: { istekId: 'istek-0005', mac: { ...MAC, ligSlug: "x'; DROP TABLE" }, veri: {}, fiyat: 15 }, token });
  assert.equal(zararli.durum, 400);
});

test('eşzamanlı çift analiz isteğinde kredi bir kez düşer', async () => {
  const token = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  const once = (await istek('/api/ben', { token })).v.kullanici.kredi;
  const m = { ...MAC, deplasman: 'Kasımpaşa' };
  const [a, b] = await Promise.all([
    istek('/api/analiz', { govde: { istekId: 'paralel-01', mac: m, veri: {}, fiyat: 10 }, token }),
    istek('/api/analiz', { govde: { istekId: 'paralel-01', mac: m, veri: {}, fiyat: 10 }, token }),
  ]);
  const sonra = (await istek('/api/ben', { token })).v.kullanici.kredi;
  assert.equal(once - sonra, 10, `durumlar: ${a.durum}, ${b.durum}`);
});

test('yönetici kredi düzeltmesi bakiyeyi sıfırın altına düşüremez; işlem kaydı değiştirilemez', async () => {
  const uye = db.prepare('SELECT id, kredi FROM kullanicilar WHERE eposta = ?').get('uye2@ornek.com');
  assert.equal((await yonetim(`uye/${uye.id}/kredi`, { miktar: -5, aciklama: 'deneme' })).durum, 400);
  assert.equal((await yonetim(`uye/${uye.id}/kredi`, { miktar: 20, aciklama: 'hediye' })).durum, 200);
  assert.throws(() => db.exec('DELETE FROM kredi_hareketleri'), /silinemez/);
  assert.throws(() => db.exec("UPDATE denetim SET islem = 'x'"), /değiştirilemez/);
  assert.equal((await yonetim(`uye/${uye.id}/engel`, { engelli: true })).durum, 200);
  assert.equal((await istek('/api/giris', { govde: { eposta: 'uye2@ornek.com', parola: 'Parola123' } })).durum, 403);
});

test('genel: bilinmeyen yol, yanlış yöntem, bozuk JSON, yanlış içerik türü, güvenlik başlıkları', async () => {
  assert.equal((await istek('/api/yok')).durum, 404);
  assert.equal((await istek('/api/ben', { yontem: 'POST', govde: {} })).durum, 405);
  const bozuk = await fetch(`${adres}/api/giris`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bozuk' });
  assert.equal(bozuk.status, 400);
  const tur = await fetch(`${adres}/api/giris`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(tur.status, 415);
  const r = await fetch(`${adres}/api/saglik`);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('strict-transport-security'), /max-age/);
  for (const y of ['/', '/Yonetim', '/y%C3%B6netim', '/admin']) {
    const r2 = await fetch(adres + y, { redirect: 'manual' });
    assert.equal(r2.status, 302, y); assert.equal(r2.headers.get('location'), '/yonetim');
  }
  const panel = await fetch(`${adres}/yonetim`);
  assert.equal(panel.status, 200);
  assert.match(panel.headers.get('content-security-policy'), /script-src 'self'/);
});

test('ek ligler: sadece üyeler, geçersiz sorgu reddedilir', async () => {
  assert.equal((await istek('/api/spor/ligler')).durum, 401);
  const token = (await istek('/api/giris', { govde: { eposta: 'uye1@ornek.com', parola: 'Parola123' } })).v.token;
  const l = await istek('/api/spor/ligler', { token });
  assert.equal(l.durum, 200); assert.equal(l.v.ligler[0].slug, 'nzl.sdb5504');
  const m = await istek('/api/spor/eventsnextleague.php?id=5504', { token });
  assert.equal(m.durum, 200); assert.equal(m.v.events[0].idEvent, '9');
  assert.equal((await istek('/api/spor/eventsnextleague.php?id=abc', { token })).durum, 400);
  assert.equal((await istek('/api/spor/%2e%2e%2fben', { token })).durum, 404);
});

test('yeni üye kaydı yöneticiye e-postayla bildirilir; adres HTML içinde kaçışlanır', async () => {
  const once = gelenKutusu.length;
  await uyeOl('yeni.uye@ornek.com', 'Parola123', '10.0.0.77');
  const m = gelenKutusu.slice(once).find((x) => x.kime === YONETICI);
  assert.ok(m, 'yöneticiye yeni üye e-postası gider');
  assert.equal(m.konu, 'Yeni üye: yeni.uye@ornek.com');
  assert.match(m.metin, /E-posta: yeni\.uye@ornek\.com/); assert.match(m.html, /YENİ ÜYE/);
  // Aynı adres doğrulanmışken tekrar kaydolursa yeni bildirim gitmez
  const ikinci = gelenKutusu.length;
  await istek('/api/kayit', { govde: { eposta: 'yeni.uye@ornek.com', parola: 'Parola123' }, basliklar: XFF('10.0.0.78') });
  assert.equal(gelenKutusu.slice(ikinci).filter((x) => x.kime === YONETICI).length, 0);
});

test('yönetici e-posta şablonu: üye verisi HTML olarak çalışmaz', async () => {
  const { yoneticiPostasi } = await import('../src/yoneticiPosta.js');
  const { html, metin } = yoneticiPostasi({ uygulama: 'X', rozet: 'R', baslik: 'B', alanlar: [['Ad', '<img src=x onerror=alert(1)>']] });
  assert.ok(!html.includes('<img src=x')); assert.match(html, /&lt;img/); assert.match(metin, /Ad: <img/);
});
