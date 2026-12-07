// Futbol dışındaki sporlar (basketbol, tenis, at yarışı): yapay zeka istemleri, yanıt doğrulama ve
// 5 yapay zekanın ortak kararını birleştirme. Futbol mevcut yz.js / ortakKarar.js akışıyla aynen çalışır.
import { amerikanOlasilik } from './oranlar.js';

export const SPORLAR = { futbol: 'Futbol', basketbol: 'Basketbol', tenis: 'Tenis', at: 'At Yarışı' };

/** Gelen spor değerini doğrular; boşsa futbol kabul edilir (eski uygulama sürümleri spor göndermez). */
export function sporAl(v) {
  if (v == null || v === '') return 'futbol';
  const s = String(v).trim().toLowerCase();
  return Object.hasOwn(SPORLAR, s) ? s : null;
}

const ORTAK_KURALLAR = `
Kurallar:
1. Yanıtında JSON haricinde hiçbir açıklama, selamlama veya markdown metni (çitler dahil) yazma.
2. Tüm yüzdeler 0 ile 100 arasında tam sayı olmalıdır. İki seçenekli alanlarda iki yüzdenin toplamı TAM OLARAK 100 olmalıdır.
3. 'guven' alanı yalnızca "Düşük", "Orta" veya "Yüksek" değerlerini alabilir.
4. Veride 'bahisOranlari' varsa (amerikan oran biçimi, örn. +150, -120) olasılıkları önce bunlardan çıkar ve ciddi bir gerekçe olmadan bunlardan çok uzaklaşma.
5. Veride olmayan bilgiyi (oyuncu adı, sakatlık, derece) UYDURMA. Eksik veriyi 'veriNotu' alanında belirt.
6. Kesinlikle örnek ya da sabit sayı kopyalama, her karşılaşma için hesapla.
7. Tüm metin alanları Türkçe olmalıdır.
`;

export const SPOR_ISTEMLERI = {
  basketbol: `Sen dünyadaki tüm basketbol ligleri (NBA, EuroLeague, Türkiye Basketbol Süper Ligi vb.) için uzman bir veri analistisin.
Sana verilen verileri (bahis oranları, takım dereceleri, son maçlar, sakatlar) analiz ederek SADECE aşağıdaki JSON formatında yanıt ver.

JSON Şeması:
{
  "kazanan": { "ev": "<0-100 tam sayı>", "deplasman": "<0-100 tam sayı>" },
  "ilkYari": { "ev": "<0-100 tam sayı>", "deplasman": "<0-100 tam sayı>" },
  "toplamSayi": { "cizgi": "<sayı, örn. 0.5 ile biten baraj>", "ust": "<0-100 tam sayı, toplam sayının bu barajı geçme olasılığı>" },
  "handikap": { "cizgi": "<ev sahibi için handikap, örn. -4.5 ya da +3.5>", "evKarsilar": "<0-100 tam sayı, ev sahibinin handikapı karşılama olasılığı>" },
  "skorTahmini": "<ev>-<dep>",
  "yorum": "<kısa açıklama>",
  "guven": "<Düşük | Orta | Yüksek>",
  "veriNotu": "<kısa açıklama>"
}
Basketbolda beraberlik yoktur (uzatma oynanır).
Veride bahisOranlari.toplam varsa toplamSayi.cizgi olarak AYNEN onu kullan; bahisOranlari.handikap varsa handikap.cizgi olarak AYNEN onu kullan.
${ORTAK_KURALLAR}`,

  tenis: `Sen ATP ve WTA tenis maçları için uzman bir veri analistisin.
Sana verilen verileri (oyuncular, sıralamalar, turnuva, tur, bu turnuvadaki önceki maçları, varsa bahis oranları) analiz ederek SADECE aşağıdaki JSON formatında yanıt ver.
"ev" birinci oyuncu, "deplasman" ikinci oyuncudur.

JSON Şeması:
{
  "kazanan": { "ev": "<0-100 tam sayı>", "deplasman": "<0-100 tam sayı>" },
  "ilkSet": { "ev": "<0-100 tam sayı>", "deplasman": "<0-100 tam sayı>" },
  "setSkoru": "<birinci oyuncunun setleri>-<ikinci oyuncunun setleri>",
  "toplamSet": { "cizgi": "<2.5 ya da 3.5>", "ust": "<0-100 tam sayı>" },
  "toplamOyun": { "cizgi": "<sayı, 0.5 ile biten baraj, örn. 22.5>", "ust": "<0-100 tam sayı>" },
  "yorum": "<kısa açıklama>",
  "guven": "<Düşük | Orta | Yüksek>",
  "veriNotu": "<kısa açıklama>"
}
Maç 3 set üzerinden oynanıyorsa toplamSet.cizgi 2.5, 5 set üzerinden oynanıyorsa 3.5 olmalıdır (veride 'setSayisi' verilir).
${ORTAK_KURALLAR}`,

  at: `Sen at yarışları (koşular) için uzman bir veri analistisin.
Sana verilen koşu verilerini (atlar, yaş, kilo, jokey, antrenör, start no, handikap puanı, son 6 yarış, en iyi derece, varsa AGF yüzdesi) analiz ederek SADECE aşağıdaki JSON formatında yanıt ver.

JSON Şeması:
{
  "atlar": [ { "no": <at no, tam sayı>, "kazanma": "<0-100 tam sayı>", "ilk3": "<0-100 tam sayı>" } ],
  "kazanan": <en olası kazananın at no'su>,
  "ilk3": [<at no>, <at no>, <at no>],
  "yorum": "<kısa açıklama>",
  "guven": "<Düşük | Orta | Yüksek>",
  "veriNotu": "<kısa açıklama>"
}
'atlar' listesinde koşudaki HER at bulunmalı; 'kazanma' yüzdelerinin toplamı 100 olmalıdır.
Veride AGF (ganyan oynanma yüzdesi) varsa bunu bahis oranı gibi kullan.
${ORTAK_KURALLAR}`,
};

export function sporKullaniciIstemi(spor, mac, veri) {
  const baslik = spor === 'at'
    ? [`Koşu: ${mac.ev}`, `Bilgi: ${mac.deplasman}`]
    : spor === 'tenis'
      ? [`Birinci oyuncu (ev): ${mac.ev}`, `İkinci oyuncu (deplasman): ${mac.deplasman}`]
      : [`Ev Sahibi: ${mac.ev}`, `Deplasman: ${mac.deplasman}`];
  return [
    `ANALİZ EDİLECEK ${SPORLAR[spor].toLocaleUpperCase('tr')} KARŞILAŞMASI:`,
    ...baslik,
    `Lig/Turnuva: ${mac.lig || '-'}`,
    `Tarih: ${mac.tarih}`,
    '',
    'VERİLER (JSON):',
    JSON.stringify(veri, null, 2),
    '',
    'Yukarıdaki verileri analiz et ve belirtilen JSON formatında tahmin raporunu üret.',
    '',
  ].join('\n');
}

// ---------- Yardımcılar ----------
const tamsayi = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v.replace('%', '').replace(',', '.').trim()) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, Math.round(n)));
};
const sayi = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v.replace(',', '.').trim()) : NaN;
  return Number.isFinite(n) ? n : null;
};
const metin = (v, varsayilan, maks = 2000) => (v == null || v === '' ? varsayilan : String(v).slice(0, maks));
function guvenAl(v) {
  const g = String(v ?? '').trim().toLocaleLowerCase('tr');
  return g === 'yüksek' || g === 'yuksek' ? 'Yüksek' : g === 'düşük' || g === 'dusuk' ? 'Düşük' : 'Orta';
}
/** {ev, deplasman} -> toplamı 100 olan tam sayılar (geçersizse null) */
function ikiliDuzelt(g) {
  if (!g || typeof g !== 'object') return null;
  const ev = tamsayi(g.ev), dep = tamsayi(g.deplasman);
  if (ev == null && dep == null) return null;
  const a = ev ?? 100 - dep, b = dep ?? 100 - ev;
  const top = a + b;
  if (top <= 0) return { ev: 50, deplasman: 50 };
  const e = Math.round((a / top) * 100);
  return { ev: e, deplasman: 100 - e };
}
function barajAl(g, alanlar = ['cizgi', 'ust']) {
  if (!g || typeof g !== 'object') return null;
  const cizgi = sayi(g[alanlar[0]]);
  const ust = tamsayi(g[alanlar[1]]);
  if (ust == null) return null;
  return { cizgi, [alanlar[1]]: ust };
}

function jsonAl(ham) {
  const s = String(ham ?? '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('JSON bulunamadı');
  const p = JSON.parse(s.slice(a, b + 1));
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('JSON nesne değil');
  return p;
}

/** Ham yapay zeka metnini spora göre doğrular; geçersizse Error fırlatır. */
export function sporSonucCoz(spor, ham) {
  const p = jsonAl(ham);
  const ortak = { yorum: metin(p.yorum, 'Analiz tamamlandı.'), guven: guvenAl(p.guven), veriNotu: metin(p.veriNotu, '') };
  if (spor === 'basketbol') {
    const kazanan = ikiliDuzelt(p.kazanan);
    if (!kazanan) throw new Error('kazanan yok');
    const h = p.handikap && typeof p.handikap === 'object' ? p.handikap : {};
    return {
      spor,
      kazanan,
      ilkYari: ikiliDuzelt(p.ilkYari) ?? { ...kazanan },
      toplamSayi: barajAl(p.toplamSayi),
      handikap: tamsayi(h.evKarsilar) == null ? null : { cizgi: sayi(h.cizgi), evKarsilar: tamsayi(h.evKarsilar) },
      skorTahmini: metin(p.skorTahmini, '', 20),
      ...ortak,
    };
  }
  if (spor === 'tenis') {
    const kazanan = ikiliDuzelt(p.kazanan);
    if (!kazanan) throw new Error('kazanan yok');
    return {
      spor,
      kazanan,
      ilkSet: ikiliDuzelt(p.ilkSet) ?? { ...kazanan },
      setSkoru: metin(p.setSkoru, '', 10),
      toplamSet: barajAl(p.toplamSet),
      toplamOyun: barajAl(p.toplamOyun),
      ...ortak,
    };
  }
  if (spor === 'at') {
    if (!Array.isArray(p.atlar) || !p.atlar.length) throw new Error('atlar yok');
    const atlar = [];
    for (const a of p.atlar.slice(0, 30)) {
      const no = Number.parseInt(a?.no, 10);
      if (!Number.isSafeInteger(no) || no <= 0 || atlar.some((x) => x.no === no)) continue;
      atlar.push({ no, kazanma: tamsayi(a.kazanma) ?? 0, ilk3: tamsayi(a.ilk3) ?? 0 });
    }
    if (!atlar.length) throw new Error('atlar geçersiz');
    yuzdeyeTamamla(atlar, 'kazanma');
    return { spor, atlar, ...ortak };
  }
  throw new Error(`Bilinmeyen spor: ${spor}`);
}

/** Listedeki 'alan' yüzdelerini toplamı 100 olacak şekilde ölçekler (en büyük kalanlar yöntemi). */
function yuzdeyeTamamla(liste, alan) {
  const top = liste.reduce((s, x) => s + (Number(x[alan]) || 0), 0);
  if (top <= 0) { liste.forEach((x) => { x[alan] = 0; }); liste[0][alan] = 100; return; }
  const ham = liste.map((x) => ((Number(x[alan]) || 0) / top) * 100);
  const taban = ham.map(Math.floor);
  let fark = 100 - taban.reduce((s, x) => s + x, 0);
  const sira = ham.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; fark > 0 && k < sira.length; k++, fark--) taban[sira[k][1]]++;
  liste.forEach((x, i) => { x[alan] = taban[i]; });
}

// ---------- Bahis oranından olasılık ----------
/** İki seçenekli amerikan oranlardan marjı temizlenmiş yüzde (ilk seçenek). */
export function ikiliOranYuzde(a, b) {
  const pa = amerikanOlasilik(a), pb = amerikanOlasilik(b);
  if (pa == null || pb == null || pa + pb <= 0) return null;
  return Math.round((pa / (pa + pb)) * 100);
}

/** Bahis oranı bilgisinden spora göre olasılıklar. */
export function sporOranTahmin(spor, o) {
  if (!o || typeof o !== 'object') return null;
  if (spor === 'basketbol' || spor === 'tenis') {
    const ev = ikiliOranYuzde(o.ev, o.dep);
    if (ev == null) return null;
    const sonuc = { kazanan: { ev, deplasman: 100 - ev } };
    const toplam = sayi(o.toplam);
    if (toplam != null) sonuc.toplam = { cizgi: toplam, ust: ikiliOranYuzde(o.ust, o.alt) ?? 50 };
    const handikap = sayi(o.handikap);
    if (handikap != null) sonuc.handikap = { cizgi: handikap, evKarsilar: ikiliOranYuzde(o.handikapEv, o.handikapDep) ?? 50 };
    return sonuc;
  }
  return null;
}

// ---------- Ortak karar ----------
const ort = (liste) => (liste.length ? liste.reduce((s, x) => s + x, 0) / liste.length : null);
const karistir = (yz, oran) => (oran == null ? yz : yz == null ? oran : yz * 0.3 + oran * 0.7);
const sinirla = (n) => Math.min(100, Math.max(0, Math.round(n)));
function enSikDeger(liste) {
  const say = new Map();
  for (const x of liste) if (x != null) say.set(x, (say.get(x) ?? 0) + 1);
  let en = null, n = 0;
  for (const [d, k] of say) if (k > n) { en = d; n = k; }
  return en;
}

/**
 * basarili: [{ad, model, sonuc}] (sporSonucCoz çıktıları), mac: {ev, deplasman}, veri: analiz verisi.
 * -> sonuc nesnesi (uygulamaya giden)
 */
export function sporOrtakBirlestir(spor, basarili, mac, veri = {}) {
  const toplam = basarili.length;
  const sonuclar = basarili.map((b) => b.sonuc);
  const servisler = basarili.map((b) => `${b.ad}:${b.model}`);
  const taraflar = { ev: mac.ev, deplasman: mac.deplasman };
  const uyari = 'Bu tahmin kesin değildir. İstatistik ve bahis oranlarına dayanan bir olasılık hesabıdır.';

  if (spor === 'at') {
    const nolar = [...new Set(sonuclar.flatMap((s) => s.atlar.map((a) => a.no)))];
    const agf = new Map((Array.isArray(veri.atlar) ? veri.atlar : []).map((a) => [Number(a.no), sayi(a.agf)]));
    const agfVar = [...agf.values()].some((x) => x != null && x > 0);
    const atlar = nolar.map((no) => {
      const k = ort(sonuclar.map((s) => s.atlar.find((a) => a.no === no)?.kazanma ?? 0));
      const i3 = ort(sonuclar.map((s) => s.atlar.find((a) => a.no === no)?.ilk3 ?? 0));
      const bilgi = (Array.isArray(veri.atlar) ? veri.atlar : []).find((a) => Number(a.no) === no);
      return { no, ad: bilgi?.ad ? String(bilgi.ad).slice(0, 60) : '', kazanma: agfVar ? karistir(k, agf.get(no) ?? 0) : k, ilk3: sinirla(i3) };
    });
    yuzdeyeTamamla(atlar, 'kazanma');
    atlar.sort((a, b) => b.kazanma - a.kazanma || b.ilk3 - a.ilk3);
    const secim = atlar[0].no;
    const hemfikir = sonuclar.filter((s) => [...s.atlar].sort((a, b) => b.kazanma - a.kazanma)[0]?.no === secim).length;
    const ilk3 = [...atlar].sort((a, b) => b.ilk3 - a.ilk3 || b.kazanma - a.kazanma).slice(0, 3).map((a) => a.no);
    const ilk = sonuclar.find((s) => [...s.atlar].sort((a, b) => b.kazanma - a.kazanma)[0]?.no === secim) ?? sonuclar[0];
    return {
      spor, taraflar, atlar, kazanan: secim, ilk3,
      yorum: ilk.yorum, veriNotu: ilk.veriNotu,
      guven: toplam < 3 || !agfVar ? 'Düşük' : hemfikir >= 4 ? 'Yüksek' : 'Orta',
      ortak: { toplam, hemfikir, secim: `${secim} numara${atlar[0].ad ? ` (${atlar[0].ad})` : ''} kazanır`, servisler },
      oranKaynakli: agfVar,
      uyari,
    };
  }

  // Basketbol ve tenis: iki taraflı
  const oran = sporOranTahmin(spor, veri.bahisOranlari);
  const kazananEv = sinirla(karistir(ort(sonuclar.map((s) => s.kazanan.ev)), oran?.kazanan.ev));
  const kazanan = { ev: kazananEv, deplasman: 100 - kazananEv };
  const secimEv = kazanan.ev >= kazanan.deplasman;
  const hemfikir = sonuclar.filter((s) => (s.kazanan.ev >= s.kazanan.deplasman) === secimEv).length;
  const ilk = sonuclar.find((s) => (s.kazanan.ev >= s.kazanan.deplasman) === secimEv) ?? sonuclar[0];
  const ikiliOrt = (alan) => {
    const l = sonuclar.map((s) => s[alan]?.ev).filter((x) => x != null);
    if (!l.length) return null;
    const e = sinirla(ort(l));
    return { ev: e, deplasman: 100 - e };
  };
  /** Barajlı alanlar: oran varsa çizgi orandan; yapay zekanın aynı çizgideki tahminleri ortalanır. */
  const barajOrt = (alan, oranB, yuzdeAlani = 'ust') => {
    const l = sonuclar.map((s) => s[alan]).filter((x) => x && x[yuzdeAlani] != null);
    const cizgi = oranB?.cizgi ?? enSikDeger(l.map((x) => x.cizgi));
    if (cizgi == null && !l.length) return null;
    const ayni = l.filter((x) => x.cizgi === cizgi);
    const yz = ort((ayni.length ? ayni : l).map((x) => x[yuzdeAlani]));
    const v = karistir(yz, oranB?.[yuzdeAlani]);
    return v == null ? null : { cizgi, [yuzdeAlani]: sinirla(v) };
  };

  const ad = secimEv ? mac.ev : mac.deplasman;
  const sonuc = {
    spor, taraflar, kazanan,
    yorum: ilk.yorum, veriNotu: ilk.veriNotu,
    guven: !oran || toplam < 3 ? 'Düşük' : hemfikir >= 4 ? 'Yüksek' : 'Orta',
    ortak: { toplam, hemfikir, secim: `${ad} kazanır`, servisler },
    oranKaynakli: !!oran,
    uyari,
  };
  if (spor === 'basketbol') {
    sonuc.ilkYari = ikiliOrt('ilkYari') ?? { ...kazanan };
    sonuc.toplamSayi = barajOrt('toplamSayi', oran?.toplam);
    sonuc.handikap = barajOrt('handikap', oran?.handikap, 'evKarsilar');
    sonuc.skorTahmini = ilk.skorTahmini || '';
  } else {
    sonuc.ilkSet = ikiliOrt('ilkSet') ?? { ...kazanan };
    sonuc.setSkoru = ilk.setSkoru || '';
    sonuc.toplamSet = barajOrt('toplamSet', null);
    sonuc.toplamOyun = barajOrt('toplamOyun', oran?.toplam);
  }
  return sonuc;
}
