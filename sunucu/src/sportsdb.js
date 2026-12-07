// TheSportsDB aracısı: ESPN'de olmayan ligler (Yeni Zelanda, Polonya, Güney Kore...) bu kaynaktan gelir.
// Premium anahtar SADECE sunucuda durur (SPORTSDB_KEY); uygulama TheSportsDB'ye doğrudan değil, bize sorar.
// Sadece izin verilen birkaç sorgu geçer, cevaplar önbelleğe alınır, dakikalık istek sınırı aşılmaz.

const TABAN = 'https://www.thesportsdb.com/api/v1/json';

/** İzinli sorgular: dosya adı -> izinli parametreler ve önbellek süresi (ms) */
export const IZINLI = {
  'eventsnextleague.php': { parametreler: { id: /^\d{1,7}$/ }, sure: 20 * 60_000 },
  'eventspastleague.php': { parametreler: { id: /^\d{1,7}$/ }, sure: 60 * 60_000 },
  'eventslast.php': { parametreler: { id: /^\d{1,8}$/ }, sure: 60 * 60_000 },
  'eventsnext.php': { parametreler: { id: /^\d{1,8}$/ }, sure: 60 * 60_000 },
  'eventsday.php': { parametreler: { d: /^\d{4}-\d{2}-\d{2}$/, s: /^Basketball$/ }, sure: 10 * 60_000 },
  'lookuptable.php': { parametreler: { l: /^\d{1,7}$/, s: /^\d{4}(-\d{4})?$/ }, sure: 3 * 60 * 60_000 },
};

// İngilizce ülke adı -> [Türkçe ad, 3 harfli kod (uygulamadaki lig kodu öneki), bayrak iso2]
const ULKELER = {
  'New Zealand': ['Yeni Zelanda', 'nzl', 'nz'], Poland: ['Polonya', 'pol', 'pl'], 'Czech Republic': ['Çekya', 'cze', 'cz'], Czechia: ['Çekya', 'cze', 'cz'],
  Switzerland: ['İsviçre', 'sui', 'ch'], Croatia: ['Hırvatistan', 'cro', 'hr'], Serbia: ['Sırbistan', 'srb', 'rs'], Ukraine: ['Ukrayna', 'ukr', 'ua'],
  Romania: ['Romanya', 'rou', 'ro'], Hungary: ['Macaristan', 'hun', 'hu'], Bulgaria: ['Bulgaristan', 'bul', 'bg'], Slovakia: ['Slovakya', 'svk', 'sk'],
  Slovenia: ['Slovenya', 'svn', 'si'], Cyprus: ['Kıbrıs', 'cyp', 'cy'], Israel: ['İsrail', 'isr', 'il'], Azerbaijan: ['Azerbaycan', 'aze', 'az'],
  Kazakhstan: ['Kazakistan', 'kaz', 'kz'], Georgia: ['Gürcistan', 'geo', 'ge'], Finland: ['Finlandiya', 'fin', 'fi'], Iceland: ['İzlanda', 'isl', 'is'],
  Ireland: ['İrlanda', 'irl', 'ie'], 'Republic of Ireland': ['İrlanda', 'irl', 'ie'], Wales: ['Galler', 'wal', 'gb-wls'], 'Northern Ireland': ['Kuzey İrlanda', 'nir', 'gb-nir'],
  'Bosnia and Herzegovina': ['Bosna Hersek', 'bih', 'ba'], Albania: ['Arnavutluk', 'alb', 'al'], 'North Macedonia': ['Kuzey Makedonya', 'mkd', 'mk'],
  Montenegro: ['Karadağ', 'mne', 'me'], Belarus: ['Belarus', 'blr', 'by'], Lithuania: ['Litvanya', 'ltu', 'lt'], Latvia: ['Letonya', 'lva', 'lv'],
  Estonia: ['Estonya', 'est', 'ee'], Malta: ['Malta', 'mlt', 'mt'], Luxembourg: ['Lüksemburg', 'lux', 'lu'], Moldova: ['Moldova', 'mda', 'md'],
  Armenia: ['Ermenistan', 'arm', 'am'], Turkey: ['Türkiye', 'tur', 'tr'], England: ['İngiltere', 'eng', 'gb-eng'], Spain: ['İspanya', 'esp', 'es'],
  Italy: ['İtalya', 'ita', 'it'], Germany: ['Almanya', 'ger', 'de'], France: ['Fransa', 'fra', 'fr'], Netherlands: ['Hollanda', 'ned', 'nl'],
  Portugal: ['Portekiz', 'por', 'pt'], Belgium: ['Belçika', 'bel', 'be'], Scotland: ['İskoçya', 'sco', 'gb-sct'], Greece: ['Yunanistan', 'gre', 'gr'],
  Austria: ['Avusturya', 'aut', 'at'], Denmark: ['Danimarka', 'den', 'dk'], Sweden: ['İsveç', 'swe', 'se'], Norway: ['Norveç', 'nor', 'no'],
  Russia: ['Rusya', 'rus', 'ru'], 'South Korea': ['Güney Kore', 'kor', 'kr'], Japan: ['Japonya', 'jpn', 'jp'], China: ['Çin', 'chn', 'cn'],
  'United Arab Emirates': ['BAE', 'uae', 'ae'], Qatar: ['Katar', 'qat', 'qa'], Iran: ['İran', 'irn', 'ir'], Iraq: ['Irak', 'irq', 'iq'],
  Uzbekistan: ['Özbekistan', 'uzb', 'uz'], Thailand: ['Tayland', 'tha', 'th'], Vietnam: ['Vietnam', 'vie', 'vn'], Indonesia: ['Endonezya', 'idn', 'id'],
  Malaysia: ['Malezya', 'mas', 'my'], 'Saudi Arabia': ['Suudi Arabistan', 'ksa', 'sa'], India: ['Hindistan', 'ind', 'in'], Australia: ['Avustralya', 'aus', 'au'],
  Egypt: ['Mısır', 'egy', 'eg'], Morocco: ['Fas', 'mar', 'ma'], Tunisia: ['Tunus', 'tun', 'tn'], Algeria: ['Cezayir', 'alg', 'dz'],
  Nigeria: ['Nijerya', 'nga', 'ng'], Ghana: ['Gana', 'gha', 'gh'], 'South Africa': ['Güney Afrika', 'rsa', 'za'], Canada: ['Kanada', 'can', 'ca'],
  USA: ['ABD', 'usa', 'us'], 'United States': ['ABD', 'usa', 'us'], Mexico: ['Meksika', 'mex', 'mx'], Brazil: ['Brezilya', 'bra', 'br'],
  Argentina: ['Arjantin', 'arg', 'ar'], Chile: ['Şili', 'chi', 'cl'], Colombia: ['Kolombiya', 'col', 'co'], Uruguay: ['Uruguay', 'uru', 'uy'],
  Paraguay: ['Paraguay', 'par', 'py'], Peru: ['Peru', 'per', 'pe'], Ecuador: ['Ekvador', 'ecu', 'ec'], Bolivia: ['Bolivya', 'bol', 'bo'],
  Venezuela: ['Venezuela', 'ven', 've'], Jordan: ['Ürdün', 'jor', 'jo'], Kuwait: ['Kuveyt', 'kuw', 'kw'], Bahrain: ['Bahreyn', 'bhr', 'bh'],
  Oman: ['Umman', 'oma', 'om'], Lebanon: ['Lübnan', 'lbn', 'lb'], Syria: ['Suriye', 'syr', 'sy'], Singapore: ['Singapur', 'sgp', 'sg'],
  'Hong Kong': ['Hong Kong', 'hkg', 'hk'], Kenya: ['Kenya', 'ken', 'ke'], Cameroon: ['Kamerun', 'cmr', 'cm'], Senegal: ['Senegal', 'sen', 'sn'],
  'Ivory Coast': ['Fildişi Sahili', 'civ', 'ci'], 'Costa Rica': ['Kosta Rika', 'crc', 'cr'], Jamaica: ['Jamaika', 'jam', 'jm'],
  Honduras: ['Honduras', 'hon', 'hn'], Guatemala: ['Guatemala', 'gua', 'gt'], 'El Salvador': ['El Salvador', 'slv', 'sv'],
  Kosovo: ['Kosova', 'kos', 'xk'], 'Faroe Islands': ['Faroe Adaları', 'fro', 'fo'], Andorra: ['Andorra', 'and', 'ad'], 'San Marino': ['San Marino', 'smr', 'sm'],
  Gibraltar: ['Cebelitarık', 'gib', 'gi'],
};

export function ulkeBilgisi(ad) {
  const u = ULKELER[ad];
  if (u) return { ulke: u[0], kod: u[1], bayrak: u[2] };
  const kod = String(ad).toLowerCase().replace(/[^a-z]/g, '').slice(0, 3) || 'xxx';
  return { ulke: String(ad).slice(0, 40), kod, bayrak: '' };
}

/**
 * sportsDbKur({ anahtar, db, cagir, log, simdi })
 * -> { getir(dosya, parametreler) , ligler(), ligListesiYenile(), premium }
 */
export function sportsDbKur({ anahtar = '', db = null, cagir = fetch, log = console, simdi = () => Date.now(), beklemeMs = null } = {}) {
  const key = /^[A-Za-z0-9]{1,40}$/.test(anahtar) ? anahtar : '123';
  const premium = key !== '123';
  const aralik = beklemeMs ?? Math.ceil(60_000 / (premium ? 90 : 25));   // sınırın biraz altında kalınır
  const onbellek = new Map();
  let sonIstek = 0;
  let kuyruk = Promise.resolve();

  /** İstekler sırayla ve aralıklı gönderilir (dakikalık sınır aşılmasın). */
  function sirala(fn) {
    const is = kuyruk.then(async () => {
      const bekle = sonIstek + aralik - simdi();
      if (bekle > 0) await new Promise((r) => setTimeout(r, bekle));
      sonIstek = simdi();
      return fn();
    });
    kuyruk = is.catch(() => {});
    return is;
  }

  async function ham(dosya, parametreler) {
    const url = `${TABAN}/${key}/${dosya}?${new URLSearchParams(parametreler)}`;
    return sirala(async () => {
      const r = await cagir(url, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`TheSportsDB HTTP ${r.status}`);
      const metin = await r.text();
      try { return JSON.parse(metin); } catch { throw new Error('TheSportsDB geçersiz cevap'); }
    });
  }

  /** İzinli bir sorguyu (önbellekten veya kaynaktan) getirir. Parametreler önceden doğrulanmış olmalı. */
  async function getir(dosya, parametreler) {
    const kural = IZINLI[dosya];
    if (!kural) throw new Error('İzinsiz sorgu');
    const temiz = {};
    for (const [ad, desen] of Object.entries(kural.parametreler)) {
      const v = parametreler[ad];
      if (v == null || v === '') { if (ad === 's') continue; throw new Error('Eksik parametre'); }
      if (!desen.test(String(v))) throw new Error('Geçersiz parametre');
      temiz[ad] = String(v);
    }
    const anahtarAd = `${dosya}?${new URLSearchParams(temiz)}`;
    const k = onbellek.get(anahtarAd);
    if (k && k.bitis > simdi()) return k.veri;
    try {
      const veri = await ham(dosya, temiz);
      onbellek.set(anahtarAd, { veri, bitis: simdi() + kural.sure });
      if (onbellek.size > 5000) for (const [a, d] of onbellek) if (d.bitis <= simdi()) onbellek.delete(a);
      return veri;
    } catch (e) {
      if (k) return k.veri;               // kaynak geçici olarak cevap vermezse eski veri kullanılır
      throw e;
    }
  }

  // ---------- Lig listesi (haftada bir yenilenir, veritabanında saklanır) ----------
  const LISTE_OMRU = 7 * 24 * 60 * 60_000;
  let liste = null;
  let yenileniyor = null;   // devam eden yenileme (aynı anda ikinci kez başlatılmaz)
  if (db) {
    try {
      const r = db.prepare("SELECT deger FROM ayarlar WHERE anahtar = 'sportsdbLigleri'").get();
      if (r) liste = JSON.parse(r.deger);
    } catch { /* yok */ }
  }

  function ligListesiYenile() {
    yenileniyor ??= listeyiKur().finally(() => { yenileniyor = null; });
    return yenileniyor;
  }

  async function listeyiKur() {
    try {
      const ulkeler = (await ham('all_countries.php', {}))?.countries ?? [];
      const sonuc = [];
      const gorulen = new Set();
      for (const u of ulkeler) {
        const ad = u?.name_en;
        if (!ad || typeof ad !== 'string') continue;
        let v;
        try { v = await ham('search_all_leagues.php', { c: ad, s: 'Soccer' }); } catch { continue; }
        for (const l of v?.countries ?? v?.countrys ?? []) {
          if (l?.strSport !== 'Soccer' || !/^\d{1,7}$/.test(String(l.idLeague)) || gorulen.has(l.idLeague)) continue;
          gorulen.add(l.idLeague);
          const b = ulkeBilgisi(l.strCountry || ad);
          sonuc.push({
            id: String(l.idLeague), slug: `${b.kod}.sdb${l.idLeague}`, ad: String(l.strLeague).slice(0, 80),
            ulke: b.ulke, bayrak: b.bayrak, logo: typeof l.strBadge === 'string' && l.strBadge.startsWith('https://') ? l.strBadge : null,
            kadin: l.strGender === 'Female',
          });
        }
      }
      if (sonuc.length) {
        liste = { zaman: simdi(), premium, ligler: sonuc };
        db?.prepare("INSERT INTO ayarlar (anahtar, deger) VALUES ('sportsdbLigleri', ?) ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger").run(JSON.stringify(liste));
        log.log?.(`[sportsdb] lig listesi yenilendi: ${sonuc.length} lig (${premium ? 'premium' : 'ücretsiz'} anahtar)`);
      }
    } catch (e) {
      log.error?.(`[sportsdb] lig listesi alınamadı: ${String(e?.message ?? e).slice(0, 120)}`);
    }
  }

  function ligler() {
    if (!liste || simdi() - liste.zaman > LISTE_OMRU || (premium && !liste.premium)) ligListesiYenile();
    return { ligler: liste?.ligler ?? [], hazirlaniyor: !liste, premium };
  }

  return { getir, ligler, ligListesiYenile, premium };
}
