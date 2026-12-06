// Panelden değiştirilebilen ayarlar (fiyatlar, paketler, IBAN, derbi takımları) ve fiyat hesabı.
import { SAGLAYICI_ADLARI } from './yz.js';

// Fiyat HER ZAMAN sunucuda hesaplanır; uygulamanın söylediği fiyata güvenilmez.

export const VARSAYILAN = Object.freeze({
  fiyatNormal: 10,
  ucretsizAnaliz: 2,
  fiyatOzel: 15,
  paketler: [
    { id: 'p100', tutar: 100, kredi: 110 },
    { id: 'p250', tutar: 250, kredi: 300 },
  ],
  ozelLigler: ['uefa.champions'],
  derbiTakimlari: ['Galatasaray', 'Fenerbahçe', 'Beşiktaş', 'Trabzonspor'],
  iban: '',
  ibanAd: '',
  banka: '',
  yzSirasi: ['gemini', 'groq', 'openrouter', 'mistral', 'cerebras', 'claude', 'openai', 'pollinations'],
});

const TAMSAYI = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const metinListesi = (v, maks, uzunluk) => Array.isArray(v) && v.length <= maks && v.every((s) => typeof s === 'string' && s.trim().length > 0 && s.length <= uzunluk);

/** Panelden gelen değeri doğrular; hatalıysa Türkçe mesajla Error fırlatır. */
export function ayarDogrula(anahtar, deger) {
  switch (anahtar) {
    case 'ucretsizAnaliz':
      if (!TAMSAYI(deger, 0, 20)) throw new Error('Ücretsiz analiz sayısı 0 ile 20 arasında olmalı.');
      return deger;
    case 'fiyatNormal': case 'fiyatOzel':
      if (!TAMSAYI(deger, 1, 10_000)) throw new Error('Fiyat 1 ile 10000 arasında tam sayı olmalı.');
      return deger;
    case 'paketler': {
      if (!Array.isArray(deger) || deger.length < 1 || deger.length > 8) throw new Error('1 ile 8 arasında paket olmalı.');
      const idler = new Set();
      return deger.map((p) => {
        if (!p || typeof p !== 'object') throw new Error('Paket biçimi hatalı.');
        const id = String(p.id ?? '');
        if (!/^[a-z0-9_-]{1,20}$/.test(id) || idler.has(id)) throw new Error('Paket kimliği hatalı veya tekrar ediyor.');
        idler.add(id);
        if (!TAMSAYI(p.tutar, 1, 100_000) || !TAMSAYI(p.kredi, 1, 1_000_000)) throw new Error('Paket tutarı ve kredisi pozitif tam sayı olmalı.');
        return { id, tutar: p.tutar, kredi: p.kredi };
      });
    }
    case 'ozelLigler':
      if (!metinListesi(deger, 100, 40) || !deger.every((s) => /^[a-z0-9._-]+$/.test(s))) throw new Error('Lig kodları küçük harf, rakam, nokta ve tire içerebilir (örn. uefa.champions).');
      return deger;
    case 'derbiTakimlari':
      if (!metinListesi(deger, 100, 60)) throw new Error('Takım adları 1-60 karakter olmalı (en fazla 100 takım).');
      return deger.map((s) => s.trim());
    case 'iban': {
      const s = String(deger ?? '').replace(/\s+/g, '').toUpperCase();
      if (s && !/^TR\d{24}$/.test(s)) throw new Error('IBAN TR ile başlamalı ve 26 karakter olmalı.');
      if (s && !ibanGecerli(s)) throw new Error('IBAN kontrol hanesi tutmuyor, lütfen kontrol edin.');
      return s;
    }
    case 'ibanAd': case 'banka': {
      const s = String(deger ?? '').trim();
      if (s.length > 80 || /[<>]/.test(s)) throw new Error('En fazla 80 karakter olmalı.');
      return s;
    }
    case 'yzSirasi':
      if (!Array.isArray(deger) || deger.length < 1 || !deger.every((s) => SAGLAYICI_ADLARI.includes(s)) || new Set(deger).size !== deger.length) {
        throw new Error(`Yapay zeka sırası şu değerlerden oluşmalı: ${SAGLAYICI_ADLARI.join(', ')}.`);
      }
      return deger;
    default:
      throw new Error('Bilinmeyen ayar.');
  }
}

/** IBAN mod-97 kontrolü */
export function ibanGecerli(iban) {
  const d = iban.slice(4) + iban.slice(0, 4);
  let kalan = 0;
  for (const c of d) {
    const v = /\d/.test(c) ? c : String(c.charCodeAt(0) - 55);
    for (const r of v) kalan = (kalan * 10 + Number(r)) % 97;
  }
  return kalan === 1;
}

export function ayarlarKur(db) {
  const oku = db.prepare('SELECT deger FROM ayarlar WHERE anahtar = ?');
  const yaz = db.prepare('INSERT INTO ayarlar (anahtar, deger) VALUES (?, ?) ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger');
  function al(anahtar) {
    const r = oku.get(anahtar);
    if (!r) return structuredClone(VARSAYILAN[anahtar]);
    try { return JSON.parse(r.deger); } catch { return structuredClone(VARSAYILAN[anahtar]); }
  }
  function hepsi() {
    const s = {};
    for (const k of Object.keys(VARSAYILAN)) s[k] = al(k);
    return s;
  }
  function ayarla(anahtar, deger) {
    if (!(anahtar in VARSAYILAN)) throw new Error('Bilinmeyen ayar.');
    const temiz = ayarDogrula(anahtar, deger);
    yaz.run(anahtar, JSON.stringify(temiz));
    return temiz;
  }
  return { al, hepsi, ayarla };
}

/** Türkçe karakterleri sadeleştirir: "Beşiktaş JK" -> "besiktas jk" */
export function sadelestir(s) {
  return String(s ?? '')
    .replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function takimEslesir(takim, liste) {
  const t = ` ${sadelestir(takim)} `;
  return liste.some((ad) => { const a = sadelestir(ad); return a && t.includes(` ${a} `); });
}

export function finalMi(asama) {
  const s = sadelestir(asama);
  if (!/\bfinal\b/.test(s)) return false;
  return !/(semi|quarter|yari|ceyrek|round|tur|1 2|1 4|1 8)/.test(s);
}

/** Maçın fiyatını ve kategorisini hesaplar. */
export function fiyatHesapla(mac, ayar) {
  const nedenler = [];
  if (ayar.ozelLigler.includes(mac.ligSlug)) nedenler.push(mac.ligSlug === 'uefa.champions' ? 'Şampiyonlar Ligi' : 'Özel lig');
  if (takimEslesir(mac.ev, ayar.derbiTakimlari) && takimEslesir(mac.deplasman, ayar.derbiTakimlari)) nedenler.push('Derbi');
  if (finalMi(mac.asama)) nedenler.push('Final');
  if (nedenler.length) return { kategori: 'ozel', aciklama: nedenler.join(', '), fiyat: ayar.fiyatOzel };
  return { kategori: 'normal', aciklama: 'Normal maç', fiyat: ayar.fiyatNormal };
}
