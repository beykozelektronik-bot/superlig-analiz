// Basketbol ve tenis maç listesi ile analiz verisi (sunucuda toplanır, uygulamaya hazır gider).
// Kaynaklar: ESPN (NBA, WNBA, NCAA, ATP, WTA; NBA'de bahis oranı) ve TheSportsDB (dünyadaki tüm basketbol ligleri, günlük liste).
// At yarışı: TJK'nın herkese açık günlük CSV programı (tjk.js).
import { kosuVerisi } from './tjk.js';
import { ulkeBilgisi } from './sportsdb.js';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const DK = 60_000;

export const BASKETBOL_LIGLERI = [
  { slug: 'tsdb.4475', ad: 'Türkiye Basketbol Süper Ligi', kaynak: 'sportsdb', id: '4475', ulke: 'Türkiye' },
  { slug: 'tsdb.4546', ad: 'EuroLeague', kaynak: 'sportsdb', id: '4546', ulke: 'Avrupa' },
  { slug: 'tsdb.4547', ad: 'EuroCup', kaynak: 'sportsdb', id: '4547', ulke: 'Avrupa' },
  { slug: 'nba', ad: 'NBA', kaynak: 'espn', ulke: 'ABD' },
  { slug: 'wnba', ad: 'WNBA', kaynak: 'espn', ulke: 'ABD' },
  { slug: 'mens-college-basketball', ad: 'NCAA (ABD Üniversite)', kaynak: 'espn', ulke: 'ABD' },
];
export const TENIS_TURLARI = [
  { slug: 'atp', ad: 'ATP (Erkekler)' },
  { slug: 'wta', ad: 'WTA (Kadınlar)' },
];

const gunMetni = (t) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
};
const sayiAl = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object') return sayiAl(v.value ?? v.displayValue);
  const n = Number.parseFloat(String(v).replace(/^[ouOU]/, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const oranMetni = (v) => {
  if (v == null || v === '' || v === 'OFF' || v === 'EVEN') return v === 'EVEN' ? '+100' : null;
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? `+${n}` : String(n);
};
const kisa = (v, n = 80) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const logoAl = (t) => t?.logo || t?.logos?.[0]?.href || null;

/** ESPN basketbol oranları (scoreboard odds[0] ya da summary pickcenter[0]). */
export function basketbolOranlari(p) {
  if (!p || typeof p !== 'object') return null;
  const ev = oranMetni(p.moneyline?.home?.close?.odds ?? p.moneyline?.home?.open?.odds ?? p.homeTeamOdds?.moneyLine);
  const dep = oranMetni(p.moneyline?.away?.close?.odds ?? p.moneyline?.away?.open?.odds ?? p.awayTeamOdds?.moneyLine);
  const toplam = sayiAl(p.total?.over?.close?.line ?? p.total?.over?.open?.line ?? p.overUnder);
  const ust = oranMetni(p.total?.over?.close?.odds ?? p.total?.over?.open?.odds ?? p.overOdds);
  const alt = oranMetni(p.total?.under?.close?.odds ?? p.total?.under?.open?.odds ?? p.underOdds);
  let handikap = sayiAl(p.pointSpread?.home?.close?.line ?? p.pointSpread?.home?.open?.line);
  if (handikap == null && sayiAl(p.spread) != null) {
    // Eski biçimde 'spread' favori takımın çizgisidir; ev favori değilse işaret çevrilir
    const s = Math.abs(sayiAl(p.spread));
    handikap = p.awayTeamOdds?.favorite === true ? s : p.homeTeamOdds?.favorite === true ? -s : sayiAl(p.spread);
  }
  const handikapEv = oranMetni(p.pointSpread?.home?.close?.odds ?? p.pointSpread?.home?.open?.odds ?? p.homeTeamOdds?.spreadOdds);
  const handikapDep = oranMetni(p.pointSpread?.away?.close?.odds ?? p.pointSpread?.away?.open?.odds ?? p.awayTeamOdds?.spreadOdds);
  if (ev == null && dep == null && toplam == null && handikap == null) return null;
  return { ev, dep, toplam, ust, alt, handikap, handikapEv, handikapDep, saglayici: kisa(p.provider?.name ?? '', 40) || null };
}

/** ESPN basketbol scoreboard -> maç listesi */
export function espnBasketbolMaclari(veri, lig, simdi) {
  const liste = [];
  for (const e of Array.isArray(veri?.events) ? veri.events : []) {
    const c = e?.competitions?.[0];
    const durum = c?.status?.type?.state ?? e?.status?.type?.state;
    if (!c || durum === 'post' || !/^\d{1,12}$/.test(String(e.id))) continue;
    const ev = c.competitors?.find((x) => x?.homeAway === 'home');
    const dep = c.competitors?.find((x) => x?.homeAway === 'away');
    if (!ev || !dep) continue;
    const t = Date.parse(e.date);
    if (!Number.isFinite(t) || t < simdi - 3 * 60 * DK) continue;
    liste.push({
      id: String(e.id), spor: 'basketbol',
      ev: kisa(ev.team?.displayName ?? ev.team?.name), deplasman: kisa(dep.team?.displayName ?? dep.team?.name),
      evLogo: logoAl(ev.team), depLogo: logoAl(dep.team),
      ligSlug: lig.slug, lig: lig.ad, ulke: lig.ulke ?? '', tarih: new Date(t).toISOString(), asama: kisa(c.notes?.[0]?.headline ?? ''), durum,
    });
  }
  return liste;
}

// ESPN'den gelen ligler TheSportsDB listesinde tekrar gösterilmez
const ESPN_LIG_DESENI = /^(NBA|WNBA|NCAA)\b/i;
const TR_FARK = 3 * 60 * DK;
const trTarih = (t) => new Date(t + TR_FARK).toISOString().slice(0, 10);

/**
 * TheSportsDB eventsnextleague / eventsday -> maç listesi.
 * lig verilmezse her maçın kendi ligi ve ülkesi kullanılır (eventsday).
 */
export function sdbBasketbolMaclari(veri, lig, simdi) {
  const liste = [];
  for (const e of Array.isArray(veri?.events) ? veri.events : []) {
    if (!e || !/^\d{1,10}$/.test(String(e.idEvent)) || e.strPostponed === 'yes') continue;
    const zaman = e.strTimestamp ? Date.parse(/[zZ+]/.test(e.strTimestamp.slice(10)) ? e.strTimestamp : `${e.strTimestamp}Z`)
      : Date.parse(`${e.dateEvent}T${e.strTime || '00:00:00'}Z`);
    if (!Number.isFinite(zaman) || zaman < simdi - 3 * 60 * DK || zaman > simdi + 8 * 24 * 60 * DK) continue;
    if (!e.strHomeTeam || !e.strAwayTeam) continue;
    if (!lig && ESPN_LIG_DESENI.test(String(e.strLeague ?? ''))) continue;
    const l = lig ?? { slug: /^\d{1,7}$/.test(String(e.idLeague)) ? `tsdb.${e.idLeague}` : 'tsdb.0', ad: kisa(e.strLeague || 'Diğer', 60) };
    const ulke = lig?.ulke ?? (e.strCountry ? ulkeBilgisi(e.strCountry).ulke : '');
    liste.push({
      id: `sdb:${e.idEvent}`, spor: 'basketbol',
      ev: kisa(e.strHomeTeam), deplasman: kisa(e.strAwayTeam),
      evLogo: e.strHomeTeamBadge || null, depLogo: e.strAwayTeamBadge || null,
      ligSlug: l.slug, lig: l.ad, ulke, tarih: new Date(zaman).toISOString(), asama: e.intRound ? `${e.intRound}. hafta` : '', durum: 'pre',
      _ek: { evId: String(e.idHomeTeam ?? ''), depId: String(e.idAwayTeam ?? '') },
    });
  }
  return liste;
}

/** ESPN tenis scoreboard -> tekler maçları (başlamamış ve oynanan) */
export function espnTenisMaclari(veri, tur, simdi) {
  const liste = [];
  for (const e of Array.isArray(veri?.events) ? veri.events : []) {
    const turnuva = kisa(e?.name ?? e?.shortName ?? '', 60);
    for (const g of Array.isArray(e?.groupings) ? e.groupings : []) {
      const grup = `${g?.grouping?.slug ?? ''} ${g?.grouping?.displayName ?? ''}`.toLowerCase();
      if (!grup.includes('singles')) continue;
      const tumMaclar = Array.isArray(g.competitions) ? g.competitions : [];
      for (const c of tumMaclar) {
        const durum = c?.status?.type?.state;
        if (!c || durum === 'post' || !/^\d{1,12}$/.test(String(c.id))) continue;
        const oyuncular = [...(c.competitors ?? [])].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0));
        if (oyuncular.length !== 2) continue;
        const ad = (o) => kisa(o?.athlete?.displayName ?? o?.athlete?.fullName ?? o?.team?.displayName ?? '');
        if (!ad(oyuncular[0]) || !ad(oyuncular[1]) || /^tbd$/i.test(ad(oyuncular[0])) || /^tbd$/i.test(ad(oyuncular[1]))) continue;
        const t = Date.parse(c.date ?? e.date);
        if (!Number.isFinite(t) || t < simdi - 6 * 60 * DK) continue;
        const tur_ = kisa(c.round?.displayName ?? '', 30);
        liste.push({
          id: String(c.id), spor: 'tenis',
          ev: ad(oyuncular[0]), deplasman: ad(oyuncular[1]),
          evLogo: oyuncular[0]?.athlete?.flag?.href ?? null, depLogo: oyuncular[1]?.athlete?.flag?.href ?? null,
          ligSlug: tur.slug, lig: turnuva || tur.ad, ulke: tur.slug.toUpperCase(), tarih: new Date(t).toISOString(), asama: tur_, durum,
          _ek: { turnuva, tur: tur_, grup: g?.grouping?.displayName ?? '', mac: c, tumMaclar },
        });
      }
    }
  }
  return liste;
}

/** Tenis analiz verisi: oyuncular, sıralama, bu turnuvadaki önceki maçları. */
export function tenisVerisi(m) {
  const c = m._ek.mac;
  const oyuncular = [...(c.competitors ?? [])].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0));
  const bilgi = (o) => ({
    ad: o?.athlete?.displayName ?? '',
    ulke: o?.athlete?.flag?.alt ?? o?.athlete?.citizenshipCountry ?? null,
    siralama: o?.curatedRank?.current ?? o?.rank ?? o?.seed ?? null,
  });
  const gecmis = (o) => {
    const id = String(o?.id ?? o?.athlete?.id ?? '');
    if (!id) return [];
    return m._ek.tumMaclar
      .filter((x) => x?.status?.type?.state === 'post' && x.competitors?.some((y) => String(y?.id ?? y?.athlete?.id) === id))
      .slice(-6)
      .map((x) => {
        const ben = x.competitors.find((y) => String(y?.id ?? y?.athlete?.id) === id);
        const rakip = x.competitors.find((y) => y !== ben);
        const setler = (ben?.linescores ?? []).map((s, i) => `${sayiAl(s) ?? '-'}-${sayiAl(rakip?.linescores?.[i]) ?? '-'}`).join(' ');
        return { tur: x.round?.displayName ?? '', rakip: rakip?.athlete?.displayName ?? '', sonuc: ben?.winner ? 'G' : 'M', setler };
      });
  };
  const grup = m._ek.grup.toLowerCase();
  const slam = /(australian open|roland garros|french open|wimbledon|us open)/i.test(m._ek.turnuva);
  const setSayisi = slam && grup.includes('men') && !grup.includes('women') ? 5 : 3;
  return {
    turnuva: m._ek.turnuva, tur: m._ek.tur, kategori: m._ek.grup, setSayisi,
    oyuncu1: { ...bilgi(oyuncular[0]), buTurnuvadakiMaclari: gecmis(oyuncular[0]) },
    oyuncu2: { ...bilgi(oyuncular[1]), buTurnuvadakiMaclari: gecmis(oyuncular[1]) },
    bahisOranlari: null,
    veriNotu: 'Tenis için ücretsiz kaynakta bahis oranı yok; yüzdeler sıralama ve form verisine dayanır.',
  };
}

/** ESPN basketbol summary -> analiz verisi */
export function basketbolOzetVerisi(oz) {
  const comp = oz?.header?.competitions?.[0];
  const takim = (ha) => {
    const c = comp?.competitors?.find((x) => x?.homeAway === ha);
    const kayit = (tur) => c?.record?.find((r) => r?.type === tur)?.summary ?? c?.records?.find((r) => r?.type === tur)?.summary ?? null;
    return { ad: c?.team?.displayName ?? '', id: String(c?.team?.id ?? ''), derece: kayit('total'), icSaha: kayit('home'), deplasmanda: kayit('road') };
  };
  const ev = takim('home'), dep = takim('away');
  const sakatlar = (id) => (oz?.injuries ?? [])
    .find((t) => String(t?.team?.id) === id)?.injuries?.slice(0, 10)
    .map((i) => `${i?.athlete?.displayName ?? ''} (${i?.status ?? i?.type?.description ?? ''})`) ?? [];
  return {
    evSahibi: { ad: ev.ad, derece: ev.derece, icSahaDerecesi: ev.icSaha, sakatlar: sakatlar(ev.id) },
    deplasman: { ad: dep.ad, derece: dep.derece, deplasmanDerecesi: dep.deplasmanda, sakatlar: sakatlar(dep.id) },
    sezonSerisi: oz?.seasonseries?.[0]?.summary ?? null,
    bahisOranlari: basketbolOranlari(oz?.pickcenter?.[0] ?? oz?.odds?.[0]),
    _ids: { ev: ev.id, dep: dep.id },
  };
}

/** ESPN takım fikstürü -> son 5 maç */
export function espnSon5(veri, takimId) {
  const bitmis = (veri?.events ?? []).filter((e) => e?.competitions?.[0]?.status?.type?.completed === true)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5);
  return bitmis.map((e) => {
    const cs = e.competitions[0].competitors ?? [];
    const ben = cs.find((c) => String(c?.team?.id ?? c?.id) === takimId);
    const rakip = cs.find((c) => c !== ben);
    const a = sayiAl(ben?.score), b = sayiAl(rakip?.score);
    return { tarih: String(e.date ?? '').slice(0, 10), rakip: rakip?.team?.displayName ?? '', evde: ben?.homeAway === 'home', skor: `${a ?? '-'}-${b ?? '-'}`, sonuc: a != null && b != null ? (a > b ? 'G' : 'M') : '' };
  });
}

/** TheSportsDB eventslast -> son 5 maç */
export function sdbSon5(veri, takimId) {
  return (veri?.results ?? []).slice(0, 5).map((e) => {
    const evde = String(e.idHomeTeam) === takimId;
    const a = sayiAl(evde ? e.intHomeScore : e.intAwayScore), b = sayiAl(evde ? e.intAwayScore : e.intHomeScore);
    return { tarih: e.dateEvent ?? '', rakip: evde ? e.strAwayTeam : e.strHomeTeam, evde, skor: `${a ?? '-'}-${b ?? '-'}`, sonuc: a != null && b != null ? (a > b ? 'G' : 'M') : '' };
  });
}

/**
 * sporVeriKur({ cagir, sportsdb, tjk, simdi, log })
 * -> { ligler(), maclar(spor), analizVerisi(mac) }
 */
export function sporVeriKur({ cagir = fetch, sportsdb = null, tjk = null, simdi = () => Date.now(), log = console } = {}) {
  const onbellek = new Map();   // anahtar -> { bitis, veri }
  const maclarKaydi = new Map(); // `${spor}:${id}` -> maç (iç bilgiler dahil), analiz verisi için

  async function json(url, sureMs) {
    const k = onbellek.get(url);
    if (k && k.bitis > simdi()) return k.veri;
    try {
      const r = await cagir(url, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const veri = await r.json();
      onbellek.set(url, { bitis: simdi() + sureMs, veri });
      if (onbellek.size > 400) for (const [a, d] of onbellek) if (d.bitis <= simdi()) onbellek.delete(a);
      return veri;
    } catch (e) {
      if (k) return k.veri;
      throw e;
    }
  }

  function kaydet(liste) {
    for (const m of liste) maclarKaydi.set(`${m.spor}:${m.ligSlug}:${m.id}`, m);
    if (maclarKaydi.size > 5000) maclarKaydi.clear();
    return liste.map(({ _ek, ...m }) => m);
  }

  async function basketbolMaclari() {
    const t = simdi();
    // Günün tüm basketbol maçları (Türkiye saatiyle bugün, yarın, öbür gün)
    const gunluk = sportsdb ? [0, 1, 2].map(async (g) => {
      try {
        return sdbBasketbolMaclari(await sportsdb.getir('eventsday.php', { d: trTarih(t + g * 24 * 60 * DK), s: 'Basketball' }), null, t);
      } catch (e) {
        log.warn?.(`[spor] basketbol günlük: ${String(e?.message ?? e).slice(0, 100)}`);
        return [];
      }
    }) : [];
    const isler = BASKETBOL_LIGLERI.map(async (lig) => {
      try {
        if (lig.kaynak === 'sportsdb') {
          if (!sportsdb) return [];
          return sdbBasketbolMaclari(await sportsdb.getir('eventsnextleague.php', { id: lig.id }), lig, t);
        }
        // ESPN tarih aralığı + limit sorgusunu 400 ile reddediyor: gün gün tek tarihle sorulur.
        const taban = `${ESPN}/basketball/${lig.slug}/scoreboard`;
        const gunler = await Promise.all([0, 1, 2].map(async (g) => {
          try {
            return espnBasketbolMaclari(await json(`${taban}?dates=${gunMetni(t + g * 24 * 60 * DK)}`, 5 * DK), lig, t);
          } catch (e) {
            log.warn?.(`[spor] ${lig.slug} gün ${g}: ${String(e?.message ?? e).slice(0, 100)}`);
            return null;
          }
        }));
        if (gunler.some((x) => x)) return gunler.filter(Boolean).flat();
        // Hiçbir gün gelmezse parametresiz (ESPN'in varsayılan günü) denenir
        return espnBasketbolMaclari(await json(taban, 5 * DK), lig, t);
      } catch (e) {
        log.warn?.(`[spor] ${lig.slug}: ${String(e?.message ?? e).slice(0, 100)}`);
        return [];
      }
    });
    // Aynı maç iki sorgudan gelirse bir kez gösterilir (ligin kendi listesi öncelikli)
    const gorulen = new Set();
    const sonuc = [];
    for (const m of [...(await Promise.all(isler)).flat(), ...(await Promise.all(gunluk)).flat()]) {
      if (gorulen.has(m.id)) continue;
      gorulen.add(m.id);
      sonuc.push(m);
    }
    return sonuc;
  }

  async function tenisMaclari() {
    const t = simdi();
    const isler = TENIS_TURLARI.map(async (tur) => {
      try {
        return espnTenisMaclari(await json(`${ESPN}/tennis/${tur.slug}/scoreboard`, 5 * DK), tur, t);
      } catch (e) {
        log.warn?.(`[spor] ${tur.slug}: ${String(e?.message ?? e).slice(0, 100)}`);
        return [];
      }
    });
    return (await Promise.all(isler)).flat();
  }

  async function maclar(spor) {
    let liste = [];
    if (spor === 'basketbol') liste = await basketbolMaclari();
    else if (spor === 'tenis') liste = await tenisMaclari();
    else if (spor === 'at') {
      if (!tjk) return { maclar: [], hazir: false, mesaj: 'At yarışı çok yakında eklenecek.' };
      try {
        liste = await tjk.kosular();
      } catch (e) {
        log.warn?.(`[spor] tjk: ${String(e?.message ?? e).slice(0, 100)}`);
        return { maclar: [], hazir: true, mesaj: 'TJK yarış programı şu an alınamadı, lütfen biraz sonra tekrar deneyin.', kaynak: 'TJK' };
      }
    }
    else return { maclar: [], hazir: false, mesaj: 'Bu spor desteklenmiyor.' };
    liste.sort((a, b) => Date.parse(a.tarih) - Date.parse(b.tarih));
    return { maclar: kaydet(liste.slice(0, 1000)), hazir: true, ...(spor === 'at' ? { kaynak: 'TJK' } : {}) };
  }

  /** Maç kaydını bulur; sunucu yeniden başladıysa listeyi bir kez yeniler. */
  async function macBul(mac) {
    const anahtar = `${mac.spor}:${mac.ligSlug}:${mac.id}`;
    if (!maclarKaydi.has(anahtar)) await maclar(mac.spor).catch(() => null);
    return maclarKaydi.get(anahtar) ?? null;
  }

  async function analizVerisi(mac) {
    try {
      if (mac.spor === 'at') {
        const k = tjk ? await tjk.kosuBul(mac.id) : null;
        return k ? kosuVerisi(k) : { veriNotu: 'Koşu bilgisi TJK programında bulunamadı.' };
      }
      if (mac.spor === 'tenis') {
        const m = await macBul(mac);
        return m ? tenisVerisi(m) : { veriNotu: 'Maç bilgisi kaynakta bulunamadı.' };
      }
      if (mac.spor === 'basketbol') {
        if (mac.ligSlug.startsWith('tsdb.')) {
          const m = await macBul(mac);
          if (!m || !sportsdb) return { veriNotu: 'Maç bilgisi kaynakta bulunamadı.' };
          const son = async (id) => (id ? sdbSon5(await sportsdb.getir('eventslast.php', { id }).catch(() => null), id) : []);
          const [s1, s2] = await Promise.all([son(m._ek.evId), son(m._ek.depId)]);
          return {
            evSahibi: { ad: m.ev, son5: s1 }, deplasman: { ad: m.deplasman, son5: s2 }, bahisOranlari: null,
            veriNotu: 'Bu lig için ücretsiz kaynakta bahis oranı yok; yüzdeler son maçlara dayanır.',
          };
        }
        if (!/^[a-z-]{2,40}$/.test(mac.ligSlug) || !/^\d{1,12}$/.test(mac.id)) return {};
        const oz = await json(`${ESPN}/basketball/${mac.ligSlug}/summary?event=${mac.id}`, 10 * DK);
        const { _ids, ...veri } = basketbolOzetVerisi(oz);
        const son = async (id) => (id ? espnSon5(await json(`${ESPN}/basketball/${mac.ligSlug}/teams/${id}/schedule`, 60 * DK).catch(() => null), id) : []);
        const [s1, s2] = await Promise.all([son(_ids.ev), son(_ids.dep)]);
        veri.evSahibi.son5 = s1;
        veri.deplasman.son5 = s2;
        return veri;
      }
    } catch (e) {
      log.warn?.(`[spor] analiz verisi ${mac.spor}/${mac.ligSlug}: ${String(e?.message ?? e).slice(0, 100)}`);
    }
    return {};
  }

  function ligler() {
    return {
      basketbol: BASKETBOL_LIGLERI.filter((l) => l.kaynak === 'espn' || sportsdb).map(({ slug, ad }) => ({ slug, ad })),
      tenis: TENIS_TURLARI,
      at: tjk ? [{ slug: 'tjk', ad: 'TJK (Türkiye)' }] : [],
    };
  }

  return { ligler, maclar, analizVerisi };
}
