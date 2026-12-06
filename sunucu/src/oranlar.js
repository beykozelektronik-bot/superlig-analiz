/**
 * Bahis oranları ve olasılık hesaplama modülü (saf ESM, dış bağımlılık yok).
 */

/**
 * Amerikan oranını olasılığa (0..1) dönüştürür.
 * @param {string|number} oran - "+310", "-110", 310, -110 vb.
 * @returns {number|null} 0..1 arası olasılık veya geçersizse null
 */
export function amerikanOlasilik(oran) {
  if (oran === null || oran === undefined || oran === '') return null;

  let sayi;
  if (typeof oran === 'number') {
    sayi = oran;
  } else if (typeof oran === 'string') {
    const temiz = oran.trim();
    if (!temiz) return null;
    sayi = Number(temiz);
  } else {
    return null;
  }

  if (!Number.isFinite(sayi) || sayi === 0) return null;

  if (sayi > 0) {
    return 100 / (sayi + 100);
  } else {
    const pozitif = -sayi;
    return pozitif / (pozitif + 100);
  }
}

/**
 * 3'lü Amerikan oranları marjdan arındırarak toplamı tam 100 olan yüzdelere çevirir.
 * @param {{ev: string|number, ber: string|number, dep: string|number}} oranlar
 * @returns {{ev: number, beraberlik: number, deplasman: number}|null}
 */
export function ucluOlasilik(oranlar) {
  if (!oranlar || typeof oranlar !== 'object') return null;

  const pEv = amerikanOlasilik(oranlar.ev);
  const pBer = amerikanOlasilik(oranlar.ber);
  const pDep = amerikanOlasilik(oranlar.dep);

  if (pEv === null || pBer === null || pDep === null) return null;

  const toplamP = pEv + pBer + pDep;
  if (toplamP <= 0) return null;

  const nEv = (pEv / toplamP) * 100;
  const nBer = (pBer / toplamP) * 100;
  const nDep = (pDep / toplamP) * 100;

  // En büyük kalan (Largest remainder) yöntemiyle tam sayı toplamı 100 yapılır
  const liste = [
    { anahtar: 'ev', taban: Math.floor(nEv), kesir: nEv - Math.floor(nEv) },
    { anahtar: 'beraberlik', taban: Math.floor(nBer), kesir: nBer - Math.floor(nBer) },
    { anahtar: 'deplasman', taban: Math.floor(nDep), kesir: nDep - Math.floor(nDep) }
  ];

  let kalan = 100 - (liste[0].taban + liste[1].taban + liste[2].taban);

  liste.sort((a, b) => b.kesir - a.kesir);
  for (let i = 0; i < kalan; i++) {
    liste[i].taban += 1;
  }

  const sonuc = {};
  for (const oge of liste) {
    sonuc[oge.anahtar] = oge.taban;
  }

  return {
    ev: sonuc.ev,
    beraberlik: sonuc.beraberlik,
    deplasman: sonuc.deplasman
  };
}

/**
 * Verilen lambda ile Poisson P(X > esik) değerini hesaplar.
 * @param {number} lambda
 * @param {number} esik
 * @returns {number}
 */
function poissonUst(lambda, esik) {
  if (lambda <= 0) return 0;
  const kMax = Math.floor(esik);
  let pToplam = 0;
  let terim = Math.exp(-lambda); // k=0 için
  pToplam += terim;

  for (let k = 1; k <= kMax; k++) {
    terim = (terim * lambda) / k;
    pToplam += terim;
  }

  const ust = 1 - pToplam;
  return Math.max(0, Math.min(1, ust));
}

/**
 * Toplam gol beklentisi lambda ve üst olasılıklarını hesaplar.
 * @param {number} cizgi
 * @param {string|number} [ustOrani]
 * @param {string|number} [altOrani]
 * @returns {{lambda: number, ust15: number, ust25: number, ust35: number}}
 */
export function poissonGol(cizgi, ustOrani, altOrani) {
  const cizgiSayi = typeof cizgi === 'number' && Number.isFinite(cizgi) ? cizgi : Number(cizgi) || 2.5;

  let lambda;
  const pUst = ustOrani !== undefined ? amerikanOlasilik(ustOrani) : null;
  const pAlt = altOrani !== undefined ? amerikanOlasilik(altOrani) : null;

  if (pUst !== null && pAlt !== null && pUst + pAlt > 0) {
    const hedefPUst = pUst / (pUst + pAlt);

    // İkili arama ile P(X > cizgiSayi | lambda) = hedefPUst sağlayan lambda bulunur
    let alt = 0.05;
    let ust = 10.0;
    for (let i = 0; i < 40; i++) {
      const orta = (alt + ust) / 2;
      const val = poissonUst(orta, cizgiSayi);
      if (val < hedefPUst) {
        alt = orta;
      } else {
        ust = orta;
      }
    }
    lambda = Number(((alt + ust) / 2).toFixed(2));
  } else {
    lambda = Number((cizgiSayi + 0.1).toFixed(2));
  }

  const u15 = Math.round(poissonUst(lambda, 1.5) * 100);
  const u25 = Math.round(poissonUst(lambda, 2.5) * 100);
  const u35 = Math.round(poissonUst(lambda, 3.5) * 100);

  return {
    lambda,
    ust15: Math.max(0, Math.min(100, u15)),
    ust25: Math.max(0, Math.min(100, u25)),
    ust35: Math.max(0, Math.min(100, u35))
  };
}

/**
 * Karşılıklı Gol Var yüzdesini hesaplar.
 * @param {number} lambda
 * @param {number} evPay - 0..1 arası ev gol payı
 * @returns {number} 0-100 tam sayı
 */
export function kgVarYuzde(lambda, evPay) {
  const pay = Math.max(0.25, Math.min(0.75, typeof evPay === 'number' ? evPay : 0.5));
  const lEv = lambda * pay;
  const lDep = lambda * (1 - pay);

  const pEvGol = 1 - Math.exp(-lEv);
  const pDepGol = 1 - Math.exp(-lDep);
  const kgVarOlasilik = pEvGol * pDepGol;

  const yuzde = Math.round(kgVarOlasilik * 100);
  return Math.max(0, Math.min(100, yuzde));
}

/**
 * ESPN bahis oran bilgisi nesnesinden maç tahmini üretir.
 * @param {{ev: any, ber: any, dep: any, cizgi?: number, ust?: any, alt?: any}} oranBilgisi
 * @returns {{macSonucu: {ev: number, beraberlik: number, deplasman: number}, toplamGol: {ust15: number, ust25: number, ust35: number}, kgVar: number, lambda: number}|null}
 */
export function oranlardanTahmin(oranBilgisi) {
  if (!oranBilgisi || typeof oranBilgisi !== 'object') return null;

  const macSonucu = ucluOlasilik({
    ev: oranBilgisi.ev,
    ber: oranBilgisi.ber,
    dep: oranBilgisi.dep
  });

  if (!macSonucu) return null;

  const cizgi = oranBilgisi.cizgi !== undefined && oranBilgisi.cizgi !== null
    ? Number(oranBilgisi.cizgi)
    : 2.5;

  const gol = poissonGol(cizgi, oranBilgisi.ust, oranBilgisi.alt);

  // evPay = 0.5 + (ev - dep) / 200, 0.25..0.75 aralığına sınırlı
  const fark = macSonucu.ev - macSonucu.deplasman;
  const evPay = Math.max(0.25, Math.min(0.75, 0.5 + fark / 200));

  const kgVar = kgVarYuzde(gol.lambda, evPay);

  return {
    macSonucu,
    toplamGol: {
      ust15: gol.ust15,
      ust25: gol.ust25,
      ust35: gol.ust35
    },
    kgVar,
    lambda: gol.lambda
  };
}
