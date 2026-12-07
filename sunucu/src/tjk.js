// At yarışı verisi: Türkiye Jokey Kulübü'nün (TJK) sitesinde herkese açık yayımlanan "CSV Program" dosyası.
// Sunucu her hipodromun günlük programını en çok yarım saatte bir alır (önbellek); uygulamada "Kaynak: TJK" yazar.

const SITE = 'https://www.tjk.org';
const CDN = 'https://medya-cdn.tjk.org/raporftp/TJKPDF';
const DK = 60_000;
const TR_FARK = 3 * 60 * DK;   // Türkiye saati UTC+3 (yaz saati yok)
const BASLIK = { 'User-Agent': 'Mozilla/5.0 (compatible; AnindaMacAnalizi/4.1; +https://anindaustam.com.tr)' };

/** Türkiye saatine göre gün parçaları */
export function trGun(t) {
  const d = new Date(t + TR_FARK);
  const y = d.getUTCFullYear(), a = String(d.getUTCMonth() + 1).padStart(2, '0'), g = String(d.getUTCDate()).padStart(2, '0');
  return { y, a, g, noktali: `${g}.${a}.${y}`, egik: `${g}/${a}/${y}`, tireli: `${y}-${a}-${g}`, kisa: `${y}${a}${g}` };
}

const varlikCoz = (s) => String(s)
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** Günlük program sayfasından Türkiye hipodromlarını çıkarır (yabancı "YD" koşuları ve "Karma" hariç). */
export function sehirleriCoz(html) {
  const liste = [];
  const desen = /<a\s+id="([^"]{1,60})"\s+data-sehir-id="(\d{1,5})"[^>]*>([^<]{0,120})<\/a>/g;
  for (const m of String(html).matchAll(desen)) {
    const ad = varlikCoz(m[1]).trim();
    const yazi = varlikCoz(m[3]);
    if (!/Y\.G\./.test(yazi) || /\(YD/.test(yazi)) continue;
    if (!/^[A-Za-zÇĞİÖŞÜçğıöşü .-]{2,40}$/.test(ad)) continue;
    if (!liste.some((s) => s.id === m[2])) liste.push({ id: m[2], ad });
  }
  return liste;
}

const sayi = (v) => {
  const n = Number.parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** TJK CSV programını koşulara ayırır. */
export function programCoz(metin, { sehir, sehirId, gun }) {
  const satirlar = String(metin).replace(/^﻿/, '').split(/\r?\n/);
  const kosular = [];
  let kosu = null;
  let atSatirlari = false;
  for (const satir of satirlar) {
    const baslik = satir.match(/^(\d{1,2})\.\s*Kosu\s*:\s*(\d{1,2})[.:](\d{2})\s*;(.*)$/i);
    if (baslik) {
      const p = baslik[4].split(';').map((x) => x.trim());
      const no = Number(baslik[1]);
      const saat = Number(baslik[2]), dakika = Number(baslik[3]);
      const zaman = Date.UTC(gun.y, Number(gun.a) - 1, Number(gun.g), saat, dakika) - TR_FARK;
      kosu = {
        no, saat: `${String(saat).padStart(2, '0')}.${String(dakika).padStart(2, '0')}`, zaman,
        cins: (p[0] ?? '').slice(0, 60), grup: (p[1] ?? '').slice(0, 60),
        kilo: (p[2] ?? '').replace(/^kg$/i, '').slice(0, 20), mesafe: (p[3] ?? '').slice(0, 10), pist: (p[4] ?? '').slice(0, 20),
        rekor: (p.find((x) => /Rekor/i.test(x)) ?? '').replace(/^.*?:/, '').trim().slice(0, 12),
        atlar: [], sehir, sehirId,
      };
      kosular.push(kosu);
      atSatirlari = false;
      continue;
    }
    if (!kosu) continue;
    if (/^At No;/i.test(satir)) { atSatirlari = true; continue; }
    if (!atSatirlari) continue;
    const s = satir.split(';');
    if (!/^\d{1,2}$/.test(s[0]?.trim() ?? '') || s.length < 12) { atSatirlari = false; continue; }
    const agf = s[10]?.match(/%\s*([\d.,]+)\s*(?:\((\d+)\))?/);
    kosu.atlar.push({
      no: Number(s[0]), ad: s[1].trim().slice(0, 60), yas: s[2].replace(/\s+/g, ' ').trim().slice(0, 20),
      baba: s[3].trim().slice(0, 40), anne: s[4].trim().slice(0, 40), kilo: s[5].trim().slice(0, 15),
      jokey: s[6].trim().slice(0, 40), antrenor: s[8].trim().slice(0, 40), start: s[9].trim().slice(0, 10),
      agf: agf ? sayi(agf[1]) : null, agfSira: agf?.[2] ? Number(agf[2]) : null,
      hp: sayi(s[11]), son6: (s[12] ?? '').trim().slice(0, 20), kgs: sayi(s[13]), s20: sayi(s[14]), enIyiDerece: (s[15] ?? '').trim().slice(0, 12),
    });
  }
  return kosular.filter((k) => k.atlar.length >= 2);
}

/** Koşuyu uygulamanın maç listesi biçimine çevirir. */
export function kosuMaci(k, gun) {
  return {
    id: `at:${k.sehirId}:${gun.kisa}:${k.no}`, spor: 'at',
    ev: `${k.sehir} ${k.no}. Koşu`, deplasman: `${k.atlar.length} at · ${k.mesafe} ${k.pist}`.trim(),
    evLogo: null, depLogo: null,
    ligSlug: `tjk.${k.sehirId}`, lig: `${k.sehir} Hipodromu`, tarih: new Date(k.zaman).toISOString(),
    asama: [k.cins, k.grup].filter(Boolean).join(' · ').slice(0, 80), durum: 'pre',
  };
}

/** Analiz için yapay zekaya gidecek koşu verisi. */
export function kosuVerisi(k) {
  return {
    kaynak: 'TJK günlük yarış programı',
    hipodrom: k.sehir, kosuNo: k.no, saat: k.saat, cins: k.cins, grup: k.grup, mesafe: k.mesafe, pist: k.pist, kilo: k.kilo, rekorDerece: k.rekor,
    atlar: k.atlar,
    aciklama: 'son6: son 6 yarıştaki dereceler (harf pist: K kum, Ç çim, S sentetik; rakam derece, 0 = ilk 9 dışı). agf: ganyan oynanma yüzdesi. hp: handikap puanı. kgs: son koşudan beri geçen gün. s20: son 20 yarış puanı.',
  };
}

/**
 * tjkKur({ cagir, simdi, log }) -> { kosular(), kosuBul(id) }
 */
export function tjkKur({ cagir = fetch, simdi = () => Date.now(), log = console } = {}) {
  const onbellek = new Map();

  async function metinGetir(url, sureMs) {
    const k = onbellek.get(url);
    if (k && k.bitis > simdi()) return k.veri;
    try {
      const r = await cagir(url, { headers: BASLIK, signal: AbortSignal.timeout(20_000) });
      if (r.status === 404) { onbellek.set(url, { bitis: simdi() + sureMs, veri: null }); return null; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const veri = new TextDecoder('utf-8').decode(await r.arrayBuffer());
      onbellek.set(url, { bitis: simdi() + sureMs, veri });
      if (onbellek.size > 200) for (const [a, d] of onbellek) if (d.bitis <= simdi()) onbellek.delete(a);
      return veri;
    } catch (e) {
      if (k) return k.veri;
      throw e;
    }
  }

  /** Bugünün Türkiye koşuları (tüm hipodromlar). */
  async function gunlukKosular(t = simdi()) {
    const gun = trGun(t);
    const html = await metinGetir(`${SITE}/TR/YarisSever/Info/Page/GunlukYarisProgrami?QueryParameter_Tarih=${encodeURIComponent(gun.egik)}`, 30 * DK);
    const sehirler = sehirleriCoz(html ?? '');
    const sonuc = await Promise.all(sehirler.map(async (s) => {
      try {
        const url = `${CDN}/${gun.y}/${gun.tireli}/CSV/GunlukYarisProgrami/${gun.noktali}-${encodeURIComponent(s.ad)}-GunlukYarisProgrami-TR.csv`;
        const csv = await metinGetir(url, 15 * DK);
        return csv ? programCoz(csv, { sehir: s.ad, sehirId: s.id, gun }) : [];
      } catch (e) {
        log.warn?.(`[tjk] ${s.ad}: ${String(e?.message ?? e).slice(0, 100)}`);
        return [];
      }
    }));
    return { gun, kosular: sonuc.flat() };
  }

  async function kosular() {
    const { gun, kosular: liste } = await gunlukKosular();
    return liste.filter((k) => k.zaman > simdi() - 10 * DK).map((k) => kosuMaci(k, gun));
  }

  async function kosuBul(id) {
    const m = /^at:(\d{1,5}):(\d{8}):(\d{1,2})$/.exec(String(id));
    if (!m) return null;
    const { gun, kosular: liste } = await gunlukKosular();
    if (gun.kisa !== m[2]) return null;
    return liste.find((k) => k.sehirId === m[1] && k.no === Number(m[3])) ?? null;
  }

  return { kosular, kosuBul };
}
