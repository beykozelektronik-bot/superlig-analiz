// Basketbol, tenis ve at yarışı: yanıt doğrulama, ortak karar, TJK programı ve uçtan uca analiz.
// Dışarıya hiçbir bağlantı yapılmaz (sahte kaynaklar).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sporAl, sporSonucCoz, sporOrtakBirlestir, sporOranTahmin, ikiliOranYuzde } from '../src/sporlar.js';
import { ortakKararKur } from '../src/ortakKarar.js';
import { sporAyari, SISTEM_ISTEMI } from '../src/yz.js';
import { sehirleriCoz, programCoz, trGun, tjkKur, kosuMaci } from '../src/tjk.js';
import { sporVeriKur, basketbolOranlari, espnBasketbolMaclari, espnTenisMaclari, tenisVerisi, sdbBasketbolMaclari } from '../src/sporVeri.js';
import { dbAc } from '../src/db.js';
import { sunucuBaslat } from '../src/server.js';

const sessiz = { log() {}, warn() {}, error() {} };
const CSV = readFileSync(new URL('./veri/tjk-program.csv', import.meta.url));
const HTML = readFileSync(new URL('./veri/tjk-gunluk.html', import.meta.url), 'utf8');
const SIMDI = Date.parse('2026-12-07T08:00:00Z');   // Türkiye saatiyle 11.00

test('sporAl: boş futbol, bilinmeyen reddedilir', () => {
  assert.equal(sporAl(undefined), 'futbol');
  assert.equal(sporAl('Basketbol'), 'basketbol');
  assert.equal(sporAl('golf'), null);
});

test('yz: futbol istemi değişmedi, diğer sporlar kendi istemini kullanır', () => {
  assert.equal(sporAyari({ ev: 'A', deplasman: 'B' }, {}).sistem, SISTEM_ISTEMI);
  assert.equal(sporAyari({ ev: 'A', deplasman: 'B', spor: 'futbol' }, {}).sistem, SISTEM_ISTEMI);
  const b = sporAyari({ ev: 'Lakers', deplasman: 'Celtics', spor: 'basketbol', lig: 'NBA', tarih: 'x' }, { a: 1 });
  assert.match(b.sistem, /toplamSayi/);
  assert.doesNotMatch(b.sistem, /korner/);
  assert.match(b.kullanici, /Lakers/);
  assert.match(sporAyari({ spor: 'tenis', ev: 'A', deplasman: 'B' }, {}).sistem, /toplamOyun/);
  assert.match(sporAyari({ spor: 'at', ev: 'A', deplasman: 'B' }, {}).sistem, /AGF/);
});

test('sporSonucCoz: basketbol yüzdeleri 100 eder, eksik alan hata verir', () => {
  const s = sporSonucCoz('basketbol', 'tamam {"kazanan":{"ev":"70%","deplasman":40},"toplamSayi":{"cizgi":"221.5","ust":55},"handikap":{"cizgi":-4.5,"evKarsilar":52},"skorTahmini":"112-105","guven":"yuksek","yorum":"x"}');
  assert.equal(s.kazanan.ev + s.kazanan.deplasman, 100);
  assert.equal(s.toplamSayi.cizgi, 221.5);
  assert.equal(s.handikap.evKarsilar, 52);
  assert.equal(s.guven, 'Yüksek');
  assert.equal(s.korner, undefined, 'basketbolda korner olmamalı');
  assert.throws(() => sporSonucCoz('basketbol', '{"yorum":"x"}'));
  assert.throws(() => sporSonucCoz('golf', '{}'));
});

test('sporSonucCoz: tenis ve at', () => {
  const t = sporSonucCoz('tenis', '{"kazanan":{"ev":60,"deplasman":40},"setSkoru":"2-1","toplamOyun":{"cizgi":22.5,"ust":48}}');
  assert.equal(t.setSkoru, '2-1');
  assert.equal(t.ilkSet.ev, 60);
  const a = sporSonucCoz('at', '{"atlar":[{"no":1,"kazanma":30,"ilk3":60},{"no":2,"kazanma":30,"ilk3":50},{"no":2,"kazanma":5},{"no":"x"},{"no":3,"kazanma":20,"ilk3":40}]}');
  assert.equal(a.atlar.length, 3, 'tekrar eden ve geçersiz no atılmalı');
  assert.equal(a.atlar.reduce((s, x) => s + x.kazanma, 0), 100);
});

test('oranlar: iki seçenekli marj temizliği ve basketbol oran tahmini', () => {
  assert.equal(ikiliOranYuzde('-110', '-110'), 50);
  assert.equal(ikiliOranYuzde('-200', '+170'), 64);
  const o = sporOranTahmin('basketbol', { ev: '-200', dep: '+170', toplam: 221.5, ust: '-110', alt: '-110', handikap: -5.5, handikapEv: '-110', handikapDep: '-110' });
  assert.deepEqual(o.kazanan, { ev: 64, deplasman: 36 });
  assert.deepEqual(o.toplam, { cizgi: 221.5, ust: 50 });
  assert.deepEqual(o.handikap, { cizgi: -5.5, evKarsilar: 50 });
  assert.equal(sporOranTahmin('basketbol', { ev: null, dep: '+100' }), null);
});

test('basketbol ortak karar: oran %70, yapay zeka %30; çizgi orandan', () => {
  const yanit = (ev, cizgi, ust) => ({ ad: 's', model: 'm', sonuc: sporSonucCoz('basketbol', JSON.stringify({ kazanan: { ev, deplasman: 100 - ev }, toplamSayi: { cizgi, ust }, handikap: { cizgi: -3.5, evKarsilar: 60 }, skorTahmini: '110-100', yorum: `y${ev}` })) });
  const s = sporOrtakBirlestir('basketbol', [yanit(80, 221.5, 60), yanit(70, 221.5, 40), yanit(40, 230.5, 90)],
    { ev: 'Lakers', deplasman: 'Celtics' },
    { bahisOranlari: { ev: '-200', dep: '+170', toplam: 221.5, ust: '-110', alt: '-110', handikap: -5.5 } });
  // yapay zeka ortalaması 63.33 -> 0.3*63.33 + 0.7*64 = 63.8
  assert.deepEqual(s.kazanan, { ev: 64, deplasman: 36 });
  assert.equal(s.ortak.hemfikir, 2);
  assert.equal(s.ortak.secim, 'Lakers kazanır');
  assert.equal(s.toplamSayi.cizgi, 221.5);
  assert.equal(s.toplamSayi.ust, 50, '0.3*50 + 0.7*50');
  assert.equal(s.handikap.cizgi, -5.5);
  assert.equal(s.oranKaynakli, true);
  assert.equal(s.guven, 'Orta');
  assert.deepEqual(s.taraflar, { ev: 'Lakers', deplasman: 'Celtics' });
});

test('at ortak karar: AGF ile karışır, ilk 3 ve kazanan seçilir', () => {
  const y = (k) => ({ ad: 's', model: 'm', sonuc: sporSonucCoz('at', JSON.stringify({ atlar: k.map(([no, kazanma, ilk3]) => ({ no, kazanma, ilk3 })), yorum: 'x' })) });
  const s = sporOrtakBirlestir('at', [y([[1, 50, 80], [2, 30, 70], [3, 20, 40]]), y([[1, 40, 70], [2, 40, 75], [3, 20, 50]])],
    { ev: 'Bursa 1. Koşu', deplasman: '3 at' }, { atlar: [{ no: 1, ad: 'A', agf: 20 }, { no: 2, ad: 'B', agf: 70 }, { no: 3, ad: 'C', agf: 10 }] });
  assert.equal(s.atlar.reduce((t, a) => t + a.kazanma, 0), 100);
  assert.equal(s.kazanan, 2, 'AGF ağırlığıyla 2 numara öne geçmeli');
  assert.equal(s.atlar[0].ad, 'B');
  assert.equal(s.ilk3.length, 3);
  assert.equal(s.oranKaynakli, true);
  assert.match(s.ortak.secim, /^2 numara \(B\) kazanır$/);
});

test('ortakKarar: basketbol 5 yanıtı birleştirir, futbol alanı beklemez', async () => {
  const yzSahte = {
    adaylar: () => [['a', '1'], ['b', '2'], ['c', '3'], ['d', '4'], ['e', '5'], ['f', '6']],
    tekAnaliz: async (ad, _m, mac) => {
      assert.equal(mac.spor, 'basketbol');
      if (ad === 'b') throw new Error('hata');
      return sporSonucCoz('basketbol', '{"kazanan":{"ev":60,"deplasman":40},"yorum":"ok"}');
    },
  };
  const r = await ortakKararKur({ yz: yzSahte, log: sessiz }).analizEt({ ev: 'A', deplasman: 'B', spor: 'basketbol' }, {});
  assert.equal(r.kaynak, 'ortak-5');
  assert.equal(r.sonuc.spor, 'basketbol');
  assert.equal(r.sonuc.kazanan.ev, 60);
  assert.equal(r.sonuc.guven, 'Düşük', 'oran yoksa güven düşük');
  assert.equal(r.sonuc.macSonucu, undefined);
});

// ---------- TJK ----------
test('TJK: yalnız Türkiye hipodromları alınır', () => {
  assert.deepEqual(sehirleriCoz(HTML), [{ id: '4', ad: 'Bursa' }, { id: '6', ad: 'Şanlıurfa' }]);
});

test('TJK: CSV programı koşulara ve atlara ayrılır', () => {
  const gun = trGun(SIMDI);
  assert.equal(gun.noktali, '07.12.2026');
  const k = programCoz(new TextDecoder().decode(CSV), { sehir: 'Bursa', sehirId: '4', gun });
  assert.equal(k.length, 2);
  assert.equal(k[0].atlar.length, 12);
  assert.equal(k[1].atlar.length, 11);
  assert.equal(k[0].saat, '13.30');
  assert.equal(new Date(k[0].zaman).toISOString(), '2026-12-07T10:30:00.000Z');
  assert.equal(k[0].mesafe, '1300m');
  assert.equal(k[0].pist, 'Kum');
  assert.equal(k[0].cins, 'Maiden/DHÖW');
  const a = k[0].atlar[0];
  assert.equal(a.ad, 'SERTESEN KG DB');
  assert.equal(a.agf, 7.4);
  assert.equal(a.agfSira, 5);
  assert.equal(a.jokey, 'A.İNCİ');
  assert.equal(a.son6, 'K2K2K2K8K5K7');
  assert.equal(k[1].atlar[3].agf, 45.78);
  const m = kosuMaci(k[0], gun);
  assert.equal(m.id, 'at:4:20261207:1');
  assert.equal(m.ev, 'Bursa 1. Koşu');
  assert.match(m.deplasman, /^12 at · 1300m Kum$/);
  assert.match(m.id, /^[A-Za-z0-9._:-]+$/, 'sunucunun maç kimliği kuralına uymalı');
});

function sahteTjkCagir(istekler) {
  return async (url) => {
    istekler.push(url);
    if (url.includes('GunlukYarisProgrami?QueryParameter_Tarih=07%2F12%2F2026')) return new Response(HTML);
    if (url.endsWith('/2026/2026-12-07/CSV/GunlukYarisProgrami/07.12.2026-Bursa-GunlukYarisProgrami-TR.csv')) return new Response(CSV);
    return new Response('yok', { status: 404 });
  };
}

test('TJK: günlük koşular önbellekten gelir, kosuBul çalışır', async () => {
  const istekler = [];
  const tjk = tjkKur({ cagir: sahteTjkCagir(istekler), simdi: () => SIMDI, log: sessiz });
  const l = await tjk.kosular();
  assert.equal(l.length, 2);
  assert.ok(istekler.some((u) => u.includes('%C5%9Eanl%C4%B1urfa')), 'Türkçe şehir adı adreste kodlanmalı');
  const n = istekler.length;
  await tjk.kosular();
  assert.equal(istekler.length, n, 'ikinci çağrı önbellekten');
  const k = await tjk.kosuBul('at:4:20261207:2');
  assert.equal(k.atlar.length, 11);
  assert.equal(await tjk.kosuBul('at:4:20261208:2'), null);
  assert.equal(await tjk.kosuBul('../x'), null);
});

test('TJK: başlamış koşular listede görünmez', async () => {
  const tjk = tjkKur({ cagir: sahteTjkCagir([]), simdi: () => Date.parse('2026-12-07T11:00:00Z'), log: sessiz });
  const l = await tjk.kosular();
  assert.deepEqual(l.map((m) => m.id), ['at:4:20261207:2']);
});

// ---------- ESPN / TheSportsDB ----------
test('basketbol oranları: pickcenter ve eski biçim', () => {
  const o = basketbolOranlari({
    provider: { name: 'ESPN BET' },
    moneyline: { home: { close: { odds: '-200' } }, away: { close: { odds: '+170' } } },
    pointSpread: { home: { close: { line: '-5.5', odds: '-110' } }, away: { close: { line: '+5.5', odds: '-110' } } },
    total: { over: { close: { line: 'o221.5', odds: '-110' } }, under: { close: { line: 'u221.5', odds: '-110' } } },
  });
  assert.deepEqual([o.ev, o.dep, o.toplam, o.handikap, o.saglayici], ['-200', '+170', 221.5, -5.5, 'ESPN BET']);
  const e = basketbolOranlari({ overUnder: 230, spread: 4, homeTeamOdds: { moneyLine: 150, favorite: false }, awayTeamOdds: { moneyLine: -180, favorite: true } });
  assert.deepEqual([e.ev, e.dep, e.toplam, e.handikap], ['+150', '-180', 230, 4]);
  assert.equal(basketbolOranlari({}), null);
});

test('ESPN basketbol ve tenis listesi', () => {
  const sb = { events: [
    { id: '401', date: '2026-12-07T23:30Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [
      { homeAway: 'home', team: { displayName: 'Los Angeles Lakers', logo: 'l.png' } }, { homeAway: 'away', team: { displayName: 'Boston Celtics' } }] }] },
    { id: '402', date: '2026-12-06T23:30Z', competitions: [{ status: { type: { state: 'post' } }, competitors: [] }] },
  ] };
  const b = espnBasketbolMaclari(sb, { slug: 'nba', ad: 'NBA' }, SIMDI);
  assert.equal(b.length, 1);
  assert.equal(b[0].ev, 'Los Angeles Lakers');
  assert.equal(b[0].spor, 'basketbol');

  const oyuncu = (id, order, ad, ek = {}) => ({ id, order, athlete: { displayName: ad, flag: { alt: 'Türkiye' } }, ...ek });
  const tsb = { events: [{ name: 'Antalya Open', groupings: [
    { grouping: { slug: 'mens-singles', displayName: "Men's Singles" }, competitions: [
      { id: '9001', date: '2026-12-07T09:00Z', status: { type: { state: 'post' } }, round: { displayName: 'Round 1' },
        competitors: [oyuncu('1', 1, 'Ali Yılmaz', { winner: true, linescores: [{ value: 6 }, { value: 6 }] }), oyuncu('3', 2, 'C D', { linescores: [{ value: 3 }, { value: 4 }] })] },
      { id: '9002', date: '2026-12-07T12:00Z', status: { type: { state: 'pre' } }, round: { displayName: 'Quarterfinal' },
        competitors: [oyuncu('2', 2, 'Can Kaya'), oyuncu('1', 1, 'Ali Yılmaz', { curatedRank: { current: 120 } })] },
      { id: '9003', date: '2026-12-07T12:00Z', status: { type: { state: 'pre' } }, competitors: [oyuncu('5', 1, 'TBD'), oyuncu('6', 2, 'X')] },
    ] },
    { grouping: { slug: 'mens-doubles', displayName: "Men's Doubles" }, competitions: [{ id: '9100', status: { type: { state: 'pre' } }, competitors: [] }] },
  ] }] };
  const t = espnTenisMaclari(tsb, { slug: 'atp', ad: 'ATP' }, SIMDI);
  assert.equal(t.length, 1);
  assert.equal(t[0].ev, 'Ali Yılmaz', 'sıra numarasına göre birinci oyuncu');
  assert.equal(t[0].lig, 'Antalya Open');
  assert.equal(t[0].asama, 'Quarterfinal');
  assert.equal(t[0].ulke, 'ATP');
  const v = tenisVerisi(t[0]);
  assert.equal(v.setSayisi, 3);
  assert.equal(v.oyuncu1.siralama, 120);
  assert.deepEqual(v.oyuncu1.buTurnuvadakiMaclari, [{ tur: 'Round 1', rakip: 'C D', sonuc: 'G', setler: '6-3 6-4' }]);
  assert.deepEqual(v.oyuncu2.buTurnuvadakiMaclari, []);
});

test('TheSportsDB basketbol listesi', () => {
  const l = sdbBasketbolMaclari({ events: [
    { idEvent: '2571282', strTimestamp: '2026-12-11T16:00:00', strHomeTeam: 'Besiktas Basketbol', strAwayTeam: 'Denizli Basket', intRound: '11', idHomeTeam: '135885', idAwayTeam: '144008' },
    { idEvent: '2', strTimestamp: '2027-03-11T16:00:00', strHomeTeam: 'A', strAwayTeam: 'B' },
  ] }, { slug: 'tsdb.4475', ad: 'Türkiye Basketbol Süper Ligi' }, SIMDI);
  assert.equal(l.length, 1, '8 günden uzak maçlar alınmaz');
  assert.equal(l[0].id, 'sdb:2571282');
  assert.equal(l[0].tarih, '2026-12-11T16:00:00.000Z');
});

test('TheSportsDB günlük liste: her maçın kendi ligi ve ülkesi, NBA tekrarlanmaz', () => {
  const l = sdbBasketbolMaclari({ events: [
    { idEvent: '11', idLeague: '4408', strLeague: 'Spanish Liga ACB', strCountry: 'Spain', strTimestamp: '2026-12-07T19:00:00', strHomeTeam: 'Real Madrid', strAwayTeam: 'Barcelona', idHomeTeam: '1', idAwayTeam: '2' },
    { idEvent: '12', idLeague: '4387', strLeague: 'NBA', strCountry: 'USA', strTimestamp: '2026-12-07T23:00:00', strHomeTeam: 'Lakers', strAwayTeam: 'Celtics' },
    { idEvent: '13', idLeague: '4999', strLeague: 'Bilinmeyen Lig', strCountry: 'Narnia', strTimestamp: '2026-12-07T17:00:00', strHomeTeam: 'A', strAwayTeam: 'B' },
  ] }, null, SIMDI);
  assert.deepEqual(l.map((m) => [m.id, m.ligSlug, m.lig, m.ulke]), [
    ['sdb:11', 'tsdb.4408', 'Spanish Liga ACB', 'İspanya'],
    ['sdb:13', 'tsdb.4999', 'Bilinmeyen Lig', 'Narnia'],
  ]);
});

test('basketbol listesi: günlük sorgu 3 gün, tekrar eden maç bir kez', async () => {
  const sorgular = [];
  const sahteSdb = {
    async getir(dosya, p) {
      sorgular.push(`${dosya}?${new URLSearchParams(p)}`);
      if (dosya === 'eventsday.php') return { events: [{ idEvent: '2571282', idLeague: '4475', strLeague: 'Turkish Basketbol Super Ligi', strCountry: 'Turkey', strTimestamp: '2026-12-07T17:00:00', strHomeTeam: 'Besiktas', strAwayTeam: 'Denizli' }] };
      return { events: [{ idEvent: '2571282', strTimestamp: '2026-12-07T17:00:00', strHomeTeam: 'Besiktas', strAwayTeam: 'Denizli' }] };
    },
  };
  const sv = sporVeriKur({ cagir: async () => Response.json({ events: [] }), sportsdb: sahteSdb, simdi: () => SIMDI, log: sessiz });
  const r = await sv.maclar('basketbol');
  assert.deepEqual(sorgular.filter((x) => x.startsWith('eventsday')).sort(), [
    'eventsday.php?d=2026-12-07&s=Basketball', 'eventsday.php?d=2026-12-08&s=Basketball', 'eventsday.php?d=2026-12-09&s=Basketball']);
  assert.equal(r.maclar.filter((m) => m.id === 'sdb:2571282').length, 1);
  assert.equal(r.maclar.find((m) => m.id === 'sdb:2571282').lig, 'Türkiye Basketbol Süper Ligi', 'sabit ligin Türkçe adı öncelikli');
});

// ---------- Uçtan uca ----------
let sunucu, adres, sonMac, sonVeri;
const yz = {
  hazir: () => ['sahte'],
  async analizEt(mac, veri) {
    sonMac = mac; sonVeri = veri;
    if (mac.spor === 'basketbol') return { sonuc: { spor: 'basketbol', kazanan: { ev: 60, deplasman: 40 } }, kaynak: 'sahte' };
    if (mac.spor === 'at') return { sonuc: { spor: 'at', atlar: [{ no: 1, kazanma: 100 }] }, kaynak: 'sahte' };
    return { sonuc: { macSonucu: { ev: 50, beraberlik: 25, deplasman: 25 } }, kaynak: 'sahte' };
  },
};
const sporVeri = sporVeriKur({
  cagir: async (url) => {
    if (url.includes('/basketball/nba/scoreboard')) return Response.json({ events: [{ id: '401', date: '2026-12-07T23:30Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [{ homeAway: 'home', team: { displayName: 'Lakers' } }, { homeAway: 'away', team: { displayName: 'Celtics' } }] }] }] });
    if (url.includes('/basketball/nba/summary?event=401')) return Response.json({ header: { competitions: [{ competitors: [{ homeAway: 'home', team: { id: '13', displayName: 'Lakers' }, record: [{ type: 'total', summary: '15-8' }] }, { homeAway: 'away', team: { id: '2', displayName: 'Celtics' } }] }] }, pickcenter: [{ overUnder: 221.5, homeTeamOdds: { moneyLine: -200 }, awayTeamOdds: { moneyLine: 170 } }] });
    return new Response('{}', { status: 404 });
  },
  tjk: tjkKur({ cagir: sahteTjkCagir([]), simdi: () => SIMDI, log: sessiz }),
  simdi: () => SIMDI,
  log: sessiz,
});
const gelen = [];
const smtp = { yapilandirildi: true, async gonder(m) { gelen.push(m); return true; } };

before(async () => {
  const r = await sunucuBaslat({ port: 0, db: dbAc(':memory:'), smtp, yz, sporVeri, gizli: 'y'.repeat(40), izinliHostlar: null, log: sessiz });
  sunucu = r.sunucu; adres = `http://127.0.0.1:${r.port}`;
});
after(() => sunucu?.close());

async function istek(yol, { govde, token } = {}) {
  const r = await fetch(adres + yol, {
    method: govde ? 'POST' : 'GET',
    headers: { ...(govde ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: govde ? JSON.stringify(govde) : undefined,
  });
  return { durum: r.status, v: await r.json().catch(() => ({})) };
}

test('uçtan uca: spor listesi, basketbol ve at yarışı analizi, favori yalnız futbol', async () => {
  await istek('/api/kayit', { govde: { eposta: 'spor@ornek.com', parola: 'Parola123' } });
  const kod = /(\d{6})/.exec(gelen.at(-1).metin)[1];
  const token = (await istek('/api/dogrula', { govde: { eposta: 'spor@ornek.com', kod } })).v.token;

  assert.equal((await istek('/api/sporlar/maclar?spor=basketbol')).durum, 401);
  assert.equal((await istek('/api/sporlar/maclar?spor=golf', { token })).durum, 400);
  const b = await istek('/api/sporlar/maclar?spor=basketbol', { token });
  assert.equal(b.durum, 200);
  assert.equal(b.v.maclar.length, 1);
  assert.equal(b.v.maclar[0]._ek, undefined, 'iç alanlar uygulamaya gitmez');
  const at = await istek('/api/sporlar/maclar?spor=at', { token });
  assert.equal(at.v.kaynak, 'TJK');
  assert.equal(at.v.maclar.length, 2);

  const m = b.v.maclar[0];
  const mac = { id: m.id, ev: m.ev, deplasman: m.deplasman, ligSlug: m.ligSlug, lig: m.lig, tarih: m.tarih, asama: m.asama, spor: 'basketbol' };
  const a = await istek('/api/analiz', { govde: { istekId: 'spor-basket-1', mac, veri: { uygulama: 'gonderdi' }, fiyat: 0 }, token });
  assert.equal(a.durum, 200, JSON.stringify(a.v));
  assert.equal(a.v.sonuc.spor, 'basketbol');
  assert.equal(sonMac.spor, 'basketbol');
  assert.equal(sonVeri.uygulama, undefined, 'basketbol verisini sunucu kendisi toplar');
  assert.equal(sonVeri.bahisOranlari.ev, '-200');
  assert.equal(sonVeri.evSahibi.derece, '15-8');

  const k = at.v.maclar[0];
  const r = await istek('/api/analiz', { govde: { istekId: 'spor-at-1', mac: { ...k, spor: 'at' }, veri: {}, fiyat: 0 }, token });
  assert.equal(r.durum, 200, JSON.stringify(r.v));
  assert.equal(sonVeri.atlar.length, 12);
  assert.equal(sonVeri.kaynak, 'TJK günlük yarış programı');

  assert.equal((await istek('/api/favoriler', { govde: { mac }, token })).durum, 400);
  assert.equal((await istek('/api/analiz/fiyat', { govde: { mac: { ...mac, spor: 'golf' } }, token })).durum, 400);
  // spor alanı olmayan eski uygulama isteği futbol sayılır
  const { spor, ...eski } = mac;
  assert.equal((await istek('/api/analiz/fiyat', { govde: { mac: eski }, token })).durum, 200);
});

test('ESPN basketbol: gün gün tek tarihle sorulur, aralık/limit yok; hepsi düşerse parametresiz denenir', async () => {
  const istenen = [];
  const olay = { id: '501', date: '2026-12-08T00:30Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [{ homeAway: 'home', team: { displayName: 'Knicks' } }, { homeAway: 'away', team: { displayName: 'Bulls' } }] }] };
  const sv = sporVeriKur({
    cagir: async (url) => {
      istenen.push(url);
      if (url.includes('/basketball/nba/scoreboard?dates=')) return Response.json({ events: [olay] });
      if (url.includes('/basketball/wnba/scoreboard?dates=')) return new Response('{}', { status: 400 });
      if (url.endsWith('/basketball/wnba/scoreboard')) return Response.json({ events: [{ ...olay, id: '601' }] });
      return new Response('{}', { status: 404 });
    },
    simdi: () => Date.parse('2026-12-07T12:00:00Z'),
    log: { info() {}, warn() {}, error() {} },
  });
  const r = await sv.maclar('basketbol');
  const espn = istenen.filter((u) => u.includes('/scoreboard'));
  assert.ok(espn.every((u) => !u.includes('limit=') && !/dates=\d{8}-/.test(u)), espn.join('\n'));
  assert.ok(espn.some((u) => u.endsWith('nba/scoreboard?dates=20261207')));
  assert.ok(espn.some((u) => u.endsWith('nba/scoreboard?dates=20261209')));
  const maclar = r.maclar ?? r;
  assert.equal(maclar.filter((m) => m.id.endsWith('501')).length, 1, 'aynı maç bir kez');
  assert.ok(maclar.some((m) => m.id.endsWith('601')), 'parametresiz yedek çalışır');
});
