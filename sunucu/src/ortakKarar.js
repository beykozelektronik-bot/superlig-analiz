import { oranlardanTahmin } from './oranlar.js';
import { sporOrtakBirlestir } from './sporlar.js';

function secim1X2(macSonucu) {
  if (!macSonucu) return '1';
  const ev = Number(macSonucu.ev) || 0;
  const ber = Number(macSonucu.beraberlik) || 0;
  const dep = Number(macSonucu.deplasman) || 0;

  if (ev > ber && ev > dep) return '1';
  if (dep > ev && dep > ber) return '2';
  if (ber > ev && ber > dep) return 'X';

  if (ev === ber && ev >= dep) return '1';
  if (ev === dep && ev >= ber) return '1';
  if (ber === dep && ber >= ev) return 'X';
  return '1';
}

function yuvarlaUclu(uclu) {
  let ev = Number(uclu.ev) || 0;
  let ber = Number(uclu.beraberlik) || 0;
  let dep = Number(uclu.deplasman) || 0;

  const sum = ev + ber + dep;
  if (sum > 0) {
    ev = (ev / sum) * 100;
    ber = (ber / sum) * 100;
    dep = (dep / sum) * 100;
  } else {
    ev = 34;
    ber = 33;
    dep = 33;
  }

  let rEv = Math.round(ev);
  let rBer = Math.round(ber);
  let rDep = Math.round(dep);

  const diff = 100 - (rEv + rBer + rDep);

  if (diff !== 0) {
    const diffs = [
      { key: 'ev', rem: ev - Math.floor(ev) },
      { key: 'ber', rem: ber - Math.floor(ber) },
      { key: 'dep', rem: dep - Math.floor(dep) }
    ];

    if (diff > 0) {
      diffs.sort((a, b) => b.rem - a.rem);
      for (let i = 0; i < diff; i++) {
        if (diffs[i].key === 'ev') rEv++;
        else if (diffs[i].key === 'ber') rBer++;
        else if (diffs[i].key === 'dep') rDep++;
      }
    } else {
      diffs.sort((a, b) => a.rem - b.rem);
      for (let i = 0; i < Math.abs(diff); i++) {
        if (diffs[i].key === 'ev') rEv--;
        else if (diffs[i].key === 'ber') rBer--;
        else if (diffs[i].key === 'dep') rDep--;
      }
    }
  }

  return { ev: rEv, beraberlik: rBer, deplasman: rDep };
}

export function ortakKararKur({ yz, log = console }) {
  return {
    async analizEt(mac, veri) {
      const spor = mac?.spor && mac.spor !== 'futbol' ? mac.spor : 'futbol';
      const gecerli = (res) => (spor === 'futbol' ? !!res?.macSonucu : !!res?.spor);
      const bitisZamani = Date.now() + 100000;
      const tumAdaylar = (await yz.adaylar()) || [];
      const basarili = [];
      let nextIdx = 0;

      const runWorker = async () => {
        while (basarili.length < 5 && nextIdx < tumAdaylar.length && Date.now() < bitisZamani) {
          if (basarili.length >= 5) break;
          const currentIndex = nextIdx++;
          const [ad, model] = tumAdaylar[currentIndex];
          const kalanSure = Math.max(100, bitisZamani - Date.now());

          try {
            let timerId;
            const timerPromise = new Promise((_, reject) => {
              timerId = setTimeout(() => reject(new Error('Zaman aşımı')), kalanSure);
            });

            const analizPromise = yz.tekAnaliz(ad, model, mac, veri);
            const res = await Promise.race([analizPromise, timerPromise]);
            clearTimeout(timerId);

            if (gecerli(res)) {
              if (basarili.length < 5) {
                basarili.push({ ad, model, sonuc: res });
              }
              if (basarili.length >= 5) break;
            }
          } catch (err) {
            log.warn?.(`Yapay zeka hatasi (${ad}:${model}):`, err && err.message ? err.message : err);
          }
        }
      };

      const initialCount = Math.min(5, tumAdaylar.length);
      const workers = [];
      for (let i = 0; i < initialCount; i++) {
        workers.push(runWorker());
      }

      await Promise.all(workers);

      if (basarili.length === 0) {
        throw new Error('Yapay zeka servislerinden geçerli yanıt alınamadı.');
      }

      if (spor !== 'futbol') {
        return { sonuc: sporOrtakBirlestir(spor, basarili, mac, veri ?? {}), kaynak: 'ortak-' + basarili.length };
      }

      const toplam = basarili.length;

      const oranTahmin = veri && veri.bahisOranlari ? oranlardanTahmin(veri.bahisOranlari) : null;
      const varOran = !!oranTahmin;

      const aiMacSonucu = {
        ev: basarili.reduce((s, b) => s + (Number(b.sonuc.macSonucu?.ev) || 0), 0) / toplam,
        beraberlik: basarili.reduce((s, b) => s + (Number(b.sonuc.macSonucu?.beraberlik) || 0), 0) / toplam,
        deplasman: basarili.reduce((s, b) => s + (Number(b.sonuc.macSonucu?.deplasman) || 0), 0) / toplam
      };

      const aiIlkYari = {
        ev: basarili.reduce((s, b) => s + (Number(b.sonuc.ilkYari?.ev) || 0), 0) / toplam,
        beraberlik: basarili.reduce((s, b) => s + (Number(b.sonuc.ilkYari?.beraberlik) || 0), 0) / toplam,
        deplasman: basarili.reduce((s, b) => s + (Number(b.sonuc.ilkYari?.deplasman) || 0), 0) / toplam
      };

      const aiIkinciYari = {
        ev: basarili.reduce((s, b) => s + (Number(b.sonuc.ikinciYari?.ev) || 0), 0) / toplam,
        beraberlik: basarili.reduce((s, b) => s + (Number(b.sonuc.ikinciYari?.beraberlik) || 0), 0) / toplam,
        deplasman: basarili.reduce((s, b) => s + (Number(b.sonuc.ikinciYari?.deplasman) || 0), 0) / toplam
      };

      const aiToplamGol = {
        ust15: basarili.reduce((s, b) => s + (Number(b.sonuc.toplamGol?.ust15) || 0), 0) / toplam,
        ust25: basarili.reduce((s, b) => s + (Number(b.sonuc.toplamGol?.ust25) || 0), 0) / toplam,
        ust35: basarili.reduce((s, b) => s + (Number(b.sonuc.toplamGol?.ust35) || 0), 0) / toplam
      };

      const aiKgVar = basarili.reduce((s, b) => s + (Number(b.sonuc.kgVar) || 0), 0) / toplam;

      let macSonucuVal;
      let toplamGolVal;
      let kgVarVal;

      if (varOran) {
        macSonucuVal = yuvarlaUclu({
          ev: aiMacSonucu.ev * 0.3 + (Number(oranTahmin.macSonucu?.ev) || 0) * 0.7,
          beraberlik: aiMacSonucu.beraberlik * 0.3 + (Number(oranTahmin.macSonucu?.beraberlik) || 0) * 0.7,
          deplasman: aiMacSonucu.deplasman * 0.3 + (Number(oranTahmin.macSonucu?.deplasman) || 0) * 0.7
        });
        toplamGolVal = {
          ust15: Math.min(100, Math.max(0, Math.round(aiToplamGol.ust15 * 0.3 + (Number(oranTahmin.toplamGol?.ust15) || 0) * 0.7))),
          ust25: Math.min(100, Math.max(0, Math.round(aiToplamGol.ust25 * 0.3 + (Number(oranTahmin.toplamGol?.ust25) || 0) * 0.7))),
          ust35: Math.min(100, Math.max(0, Math.round(aiToplamGol.ust35 * 0.3 + (Number(oranTahmin.toplamGol?.ust35) || 0) * 0.7)))
        };
        kgVarVal = Math.min(100, Math.max(0, Math.round(aiKgVar * 0.3 + (Number(oranTahmin.kgVar) || 0) * 0.7)));
      } else {
        macSonucuVal = yuvarlaUclu(aiMacSonucu);
        toplamGolVal = {
          ust15: Math.min(100, Math.max(0, Math.round(aiToplamGol.ust15))),
          ust25: Math.min(100, Math.max(0, Math.round(aiToplamGol.ust25))),
          ust35: Math.min(100, Math.max(0, Math.round(aiToplamGol.ust35)))
        };
        kgVarVal = Math.min(100, Math.max(0, Math.round(aiKgVar)));
      }

      const ilkYariVal = yuvarlaUclu(aiIlkYari);
      const ikinciYariVal = yuvarlaUclu(aiIkinciYari);

      const secim = secim1X2(macSonucuVal);
      const hemfikir = basarili.filter((b) => secim1X2(b.sonuc.macSonucu) === secim).length;

      const secimAdayi = basarili.find((b) => secim1X2(b.sonuc.macSonucu) === secim) || basarili[0];
      const ilkSonuc = secimAdayi.sonuc;

      const kadroAciklandi = !!(veri && veri.ilk11);

      let guven = 'Orta';
      if (!varOran || toplam < 3) {
        guven = 'Düşük';
      } else if (varOran && hemfikir >= 4 && kadroAciklandi) {
        guven = 'Yüksek';
      }

      const servisler = basarili.map((b) => `${b.ad}:${b.model}`);

      return {
        sonuc: {
          macSonucu: macSonucuVal,
          ilkYari: ilkYariVal,
          ikinciYari: ikinciYariVal,
          toplamGol: toplamGolVal,
          skorTahmini: ilkSonuc.skorTahmini || '1-0',
          kgVar: kgVarVal,
          korner: ilkSonuc.korner ?? null,
          tac: ilkSonuc.tac ?? null,
          faul: ilkSonuc.faul ?? null,
          yorum: ilkSonuc.yorum || '',
          guven,
          veriNotu: ilkSonuc.veriNotu || '',
          ortak: {
            toplam,
            hemfikir,
            secim,
            servisler
          },
          oranKaynakli: varOran,
          kadroAciklandi,
          uyari: 'Bu tahmin kesin değildir. İstatistik ve bahis oranlarına dayanan bir olasılık hesabıdır.'
        },
        kaynak: 'ortak-' + toplam
      };
    }
  };
}
