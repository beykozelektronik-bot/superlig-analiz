export function espnKur({ cagir = fetch, simdi = Date.now, log = console } = {}) {
  const cache = new Map();

  async function ozet(ligSlug, macId) {
    if (!ligSlug || typeof ligSlug !== 'string' || !/^[a-z0-9._-]{1,40}$/.test(ligSlug)) {
      return null;
    }
    if (macId === null || macId === undefined || !/^\d{1,12}$/.test(String(macId))) {
      return null;
    }

    const cacheKey = `${ligSlug}:${macId}`;
    const now = simdi();

    if (cache.has(cacheKey)) {
      const cached = cache.get(cacheKey);
      if (now - cached.timestamp < cached.ttl) {
        return cached.data;
      }
      cache.delete(cacheKey);
    }

    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${ligSlug}/summary?event=${macId}`;
      const res = await cagir(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        return null;
      }
      const data = await res.json();
      if (!data) return null;

      const processed = islemYap(data);
      if (!processed) return null;

      let ttl = 10 * 60 * 1000;
      if (processed.durum === 'in') {
        ttl = 2 * 60 * 1000;
      } else if (processed.durum === 'post') {
        ttl = 24 * 60 * 60 * 1000;
      }

      if (cache.size >= 500) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) {
          cache.delete(oldestKey);
        }
      }

      cache.set(cacheKey, { timestamp: now, ttl, data: processed });
      return processed;
    } catch (err) {
      if (log && typeof log.error === 'function') {
        log.error(`espnSunucu hata (${ligSlug}/${macId}):`, err?.message || err);
      }
      return null;
    }
  }

  return { ozet };
}

function islemYap(summary) {
  if (!summary || typeof summary !== 'object') return null;

  const competition = summary?.header?.competitions?.[0];
  const competitors = Array.isArray(competition?.competitors) ? competition.competitors : [];

  const homeComp = competitors.find(c => c?.homeAway === 'home') || competitors[0];
  const awayComp = competitors.find(c => c?.homeAway === 'away') || competitors[1];

  const evAd = homeComp?.team?.displayName || homeComp?.team?.name || 'Ev Sahibi';
  const depAd = awayComp?.team?.displayName || awayComp?.team?.name || 'Deplasman';

  const state = competition?.status?.type?.state;
  let durum = 'pre';
  if (state === 'in' || state === 'post') {
    durum = state;
  }

  const baslangic = competition?.date || new Date().toISOString();

  let oranlar = null;
  const p = (Array.isArray(summary?.pickcenter) && summary.pickcenter[0]) ||
            (Array.isArray(summary?.odds) && summary.odds[0]) || null;

  if (p) {
    const homeClose = p?.moneyline?.home?.close?.odds;
    const homeOpen = p?.moneyline?.home?.open?.odds;
    const evOdds = homeClose ?? homeOpen ?? p?.homeTeamOdds?.moneyLine ?? null;

    const drawClose = p?.moneyline?.draw?.close?.odds;
    const drawOpen = p?.moneyline?.draw?.open?.odds;
    const berOdds = drawClose ?? drawOpen ?? p?.drawOdds?.moneyLine ?? null;

    const awayClose = p?.moneyline?.away?.close?.odds;
    const awayOpen = p?.moneyline?.away?.open?.odds;
    const depOdds = awayClose ?? awayOpen ?? p?.awayTeamOdds?.moneyLine ?? null;

    if (evOdds != null || berOdds != null || depOdds != null) {
      const cizgiRaw = p?.overUnder ?? p?.total?.over?.close?.line ?? p?.total?.over?.open?.line ?? null;
      const ustOdds = p?.total?.over?.close?.odds ?? p?.total?.over?.open?.odds ?? p?.overOdds ?? null;
      const altOdds = p?.total?.under?.close?.odds ?? p?.total?.under?.open?.odds ?? p?.underOdds ?? null;
      const saglayiciRaw = p?.provider?.name ?? p?.provider ?? 'DraftKings';

      oranlar = {
        ev: evOdds != null ? String(evOdds) : null,
        ber: berOdds != null ? String(berOdds) : null,
        dep: depOdds != null ? String(depOdds) : null,
        cizgi: typeof cizgiRaw === 'number' ? cizgiRaw : (cizgiRaw != null ? parseFloat(cizgiRaw) : null),
        ust: ustOdds != null ? String(ustOdds) : null,
        alt: altOdds != null ? String(altOdds) : null,
        saglayici: saglayiciRaw ? String(saglayiciRaw) : null
      };
    }
  }

  let ilk11 = null;
  const rosters = Array.isArray(summary?.rosters) ? summary.rosters : [];
  if (rosters.length >= 2) {
    const homeRosterObj = rosters.find(r => String(r?.team?.id) === String(homeComp?.team?.id)) || rosters[0];
    const awayRosterObj = rosters.find(r => String(r?.team?.id) === String(awayComp?.team?.id)) || rosters[1];

    const getStarters = (rosterObj) => {
      const rosterList = Array.isArray(rosterObj?.roster) ? rosterObj.roster : [];
      return rosterList
        .filter(player => player?.starter === true)
        .map(player => player?.athlete?.displayName || player?.athlete?.name || player?.displayName || '')
        .filter(Boolean);
    };

    const evStarters = getStarters(homeRosterObj);
    const depStarters = getStarters(awayRosterObj);

    if (evStarters.length === 11 && depStarters.length === 11) {
      ilk11 = {
        ev: evStarters,
        dep: depStarters
      };
    }
  }

  let puanDurumu = [];
  const standingsRaw = summary?.standings;
  let entries = [];
  if (Array.isArray(standingsRaw?.entries)) {
    entries = standingsRaw.entries;
  } else if (Array.isArray(standingsRaw?.groups?.[0]?.standings?.entries)) {
    entries = standingsRaw.groups[0].standings.entries;
  } else if (Array.isArray(standingsRaw)) {
    entries = standingsRaw;
  }

  if (Array.isArray(entries) && entries.length > 0) {
    puanDurumu = entries.slice(0, 24).map((e, idx) => {
      const stats = Array.isArray(e?.stats) ? e.stats : [];
      const getStatVal = (name) => {
        const item = stats.find(s => s?.name === name || s?.type === name);
        return item?.value ?? item?.displayValue ?? null;
      };

      const rank = getStatVal('rank') ?? (idx + 1);
      const points = getStatVal('points') ?? 0;
      const games = getStatVal('gamesPlayed') ?? 0;
      const diff = getStatVal('pointDifferential') ?? getStatVal('goalDifference') ?? 0;
      const takim = typeof e?.team === 'string' ? e.team : (e?.team?.displayName ?? e?.team?.name ?? '');

      return {
        sira: Number(rank) || (idx + 1),
        takim,
        puan: Number(points) || 0,
        oynanan: Number(games) || 0,
        averaj: Number(diff) || 0
      };
    });
  }

  const son5 = { ev: [], dep: [] };
  const lastFive = summary?.lastFiveGames;
  if (Array.isArray(lastFive)) {
    const homeLast = lastFive.find(l => String(l?.team?.id) === String(homeComp?.team?.id)) || lastFive[0];
    const awayLast = lastFive.find(l => String(l?.team?.id) === String(awayComp?.team?.id)) || lastFive[1];

    const parseGames = (teamLastObj) => {
      const games = Array.isArray(teamLastObj?.events || teamLastObj?.games) ? (teamLastObj.events || teamLastObj.games) : [];
      return games.map(g => {
        const rakip = g?.opponent?.displayName || g?.opponent?.name || g?.opponent || 'Rakip';
        const skor = g?.score || g?.displayValue || '-';
        let sonucRaw = (g?.result || g?.gameResult || '').toUpperCase();
        let sonuc = 'B';
        if (sonucRaw === 'W' || sonucRaw === 'WIN' || sonucRaw === 'G') sonuc = 'G';
        else if (sonucRaw === 'L' || sonucRaw === 'LOSS' || sonucRaw === 'M') sonuc = 'M';
        return { rakip, skor, sonuc };
      });
    };

    if (homeLast) son5.ev = parseGames(homeLast);
    if (awayLast) son5.dep = parseGames(awayLast);
  }

  let sonuc = null;
  if (durum === 'post' || durum === 'in') {
    const evSkorNum = parseInt(homeComp?.score ?? '0', 10);
    const depSkorNum = parseInt(awayComp?.score ?? '0', 10);
    const totalSkor = `${evSkorNum}-${depSkorNum}`;

    const homeLinescores = Array.isArray(homeComp?.linescores) ? homeComp.linescores : [];
    const awayLinescores = Array.isArray(awayComp?.linescores) ? awayComp.linescores : [];

    const evIYNum = parseInt(homeLinescores[0]?.displayValue ?? homeLinescores[0]?.value ?? '0', 10);
    const depIYNum = parseInt(awayLinescores[0]?.displayValue ?? awayLinescores[0]?.value ?? '0', 10);
    const ilkYariSkor = `${evIYNum}-${depIYNum}`;

    const ev2YNum = Math.max(0, evSkorNum - evIYNum);
    const dep2YNum = Math.max(0, depSkorNum - depIYNum);
    const ikinciYariSkor = `${ev2YNum}-${dep2YNum}`;

    const golcular = [];
    const keyEvents = Array.isArray(summary?.keyEvents) ? summary.keyEvents : [];
    keyEvents.forEach(evt => {
      const typeText = evt?.type?.text || evt?.type?.displayName || '';
      if (typeText.toLowerCase().includes('goal')) {
        const oyuncu = evt?.participants?.[0]?.athlete?.displayName || evt?.participants?.[0]?.athlete?.name || evt?.text || 'Oyuncu';
        const dakika = evt?.clock?.displayValue || (evt?.clock?.value != null ? `${evt.clock.value}'` : '');
        const evtTeamId = String(evt?.team?.id || '');
        const homeTeamId = String(homeComp?.team?.id || '');
        const takim = evtTeamId === homeTeamId ? 'ev' : 'dep';
        golcular.push({ oyuncu, dakika, takim });
      }
    });

    const boxTeams = Array.isArray(summary?.boxscore?.teams) ? summary.boxscore.teams : [];
    const homeBox = boxTeams.find(t => String(t?.team?.id) === String(homeComp?.team?.id)) || boxTeams[0];
    const awayBox = boxTeams.find(t => String(t?.team?.id) === String(awayComp?.team?.id)) || boxTeams[1];

    const getStat = (teamBox, statName) => {
      const stats = Array.isArray(teamBox?.statistics) ? teamBox.statistics : [];
      const item = stats.find(s => s?.name === statName || s?.abbreviation === statName);
      if (!item) return 0;
      const val = item?.displayValue ?? item?.value ?? 0;
      return typeof val === 'number' ? val : (parseFloat(val) || 0);
    };

    sonuc = {
      skor: totalSkor,
      ilkYari: ilkYariSkor,
      ikinciYari: ikinciYariSkor,
      golcular,
      korner: { ev: getStat(homeBox, 'wonCorners'), dep: getStat(awayBox, 'wonCorners') },
      sariKart: { ev: getStat(homeBox, 'yellowCards'), dep: getStat(awayBox, 'yellowCards') },
      kirmiziKart: { ev: getStat(homeBox, 'redCards'), dep: getStat(awayBox, 'redCards') },
      sut: { ev: getStat(homeBox, 'totalShots'), dep: getStat(awayBox, 'totalShots') },
      topaSahip: { ev: getStat(homeBox, 'possessionPct'), dep: getStat(awayBox, 'possessionPct') }
    };
  }

  return {
    durum,
    baslangic,
    ev: evAd,
    dep: depAd,
    oranlar,
    ilk11,
    puanDurumu,
    son5,
    sonuc
  };
}
