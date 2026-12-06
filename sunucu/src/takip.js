export function takipKur({ db, espn, simdi = Date.now, log = console }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS analiz_sonuc (
      analiz_id INTEGER PRIMARY KEY, skor TEXT, tahmin_1x2 TEXT, gercek_1x2 TEXT,
      tuttu_1x2 INTEGER, tahmin_ust25 INTEGER, tuttu_ust25 INTEGER, kontrol INTEGER
    );
    CREATE TABLE IF NOT EXISTS favoriler (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kullanici_id INTEGER NOT NULL, mac_id TEXT NOT NULL,
      lig_slug TEXT, mac TEXT NOT NULL, baslangic INTEGER, durum TEXT NOT NULL DEFAULT 'bekliyor',
      analiz_id INTEGER, hata TEXT, ozet TEXT, okundu INTEGER NOT NULL DEFAULT 0, olusturma INTEGER NOT NULL,
      UNIQUE(kullanici_id, mac_id)
    );
    CREATE TABLE IF NOT EXISTS analiz_mac (
      analiz_id INTEGER PRIMARY KEY, lig_slug TEXT, mac_id TEXT, baslangic INTEGER
    );
  `);

  function macParse(str) {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  }

  function analizKaydet(analizId, mac) {
    const bas = typeof mac.tarih === 'number' ? mac.tarih : (mac.tarih ? Date.parse(mac.tarih) : simdi());
    db.prepare(`INSERT OR REPLACE INTO analiz_mac (analiz_id, lig_slug, mac_id, baslangic) VALUES (?, ?, ?, ?)`).run(
      analizId, mac.ligSlug || mac.lig_slug || '', mac.id || mac.macId || '', bas || simdi()
    );
  }

  async function sonuclariKontrol() {
    const simdiTs = simdi();
    const sinir25 = simdiTs - 2.5 * 3600 * 1000;
    const sinir7Gun = simdiTs - 7 * 86400 * 1000;
    const adaylar = db.prepare(`
      SELECT am.analiz_id, am.lig_slug, am.mac_id, am.baslangic, a.sonuc
      FROM analiz_mac am
      JOIN analizler a ON a.id = am.analiz_id
      LEFT JOIN analiz_sonuc ason ON ason.analiz_id = am.analiz_id
      WHERE ason.analiz_id IS NULL AND am.baslangic <= ?
      LIMIT 30
    `).all(sinir25);

    for (const item of adaylar) {
      try {
        if (item.baslangic <= sinir7Gun) {
          db.prepare(`INSERT INTO analiz_sonuc (analiz_id, skor, kontrol) VALUES (?, 'yok', ?)`).run(item.analiz_id, simdiTs);
          continue;
        }
        const ozet = await espn.ozet(item.lig_slug, item.mac_id);
        if (!ozet || ozet.durum !== 'post' || !ozet.sonuc) continue;

        const [evS, depS] = ozet.sonuc.skor.split('-').map(Number);
        if (isNaN(evS) || isNaN(depS)) continue;

        const gercek1x2 = evS > depS ? '1' : (evS < depS ? '2' : 'X');
        const gercekUst = (evS + depS) > 2.5 ? 1 : 0;

        let t1x2 = '1', tUst = 0;
        if (item.sonuc) {
          const s = typeof item.sonuc === 'string' ? JSON.parse(item.sonuc) : item.sonuc;
          if (s.macSonucu) t1x2 = Object.keys(s.macSonucu).reduce((a, b) => (s.macSonucu[a] || 0) > (s.macSonucu[b] || 0) ? a : b, '1');
          if (s.toplamGol?.ust25 >= 50) tUst = 1;
        }

        db.prepare(`
          INSERT INTO analiz_sonuc (analiz_id, skor, tahmin_1x2, gercek_1x2, tuttu_1x2, tahmin_ust25, tuttu_ust25, kontrol)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(item.analiz_id, ozet.sonuc.skor, t1x2, gercek1x2, t1x2 === gercek1x2 ? 1 : 0, tUst, tUst === gercekUst ? 1 : 0, simdiTs);
      } catch (err) {
        if (log?.warn) log.warn('sonuclariKontrol hata:', err);
      }
    }
  }

  function tutmaOrani({ gun = 30 } = {}) {
    const bas = simdi() - gun * 86400 * 1000;
    const satirlar = db.prepare(`
      SELECT ason.*, a.ev, a.deplasman, a.zaman
      FROM analiz_sonuc ason
      JOIN analizler a ON a.id = ason.analiz_id
      WHERE ason.skor != 'yok' AND ason.kontrol >= ?
      ORDER BY ason.kontrol DESC
    `).all(bas);

    const toplam = satirlar.length;
    const tutan1x2 = satirlar.filter(r => r.tuttu_1x2 === 1).length;
    const tutanUst = satirlar.filter(r => r.tuttu_ust25 === 1).length;

    return {
      toplam,
      tutan1x2,
      oran1x2: toplam ? Math.round((tutan1x2 / toplam) * 100) : 0,
      toplamUst: toplam,
      tutanUst,
      oranUst: toplam ? Math.round((tutanUst / toplam) * 100) : 0,
      son: satirlar.slice(0, 20).map(r => ({
        ev: r.ev,
        deplasman: r.deplasman,
        tarih: r.zaman,
        tahmin: r.tahmin_1x2,
        skor: r.skor,
        tuttu: r.tuttu_1x2 === 1
      }))
    };
  }

  function favoriEkle(kullaniciId, mac) {
    const mevcut = db.prepare(`SELECT * FROM favoriler WHERE kullanici_id = ? AND mac_id = ?`).get(kullaniciId, mac.id);
    if (mevcut) {
      db.prepare(`UPDATE favoriler SET durum = 'bekliyor', okundu = 0 WHERE id = ?`).run(mevcut.id);
      const guncel = db.prepare(`SELECT * FROM favoriler WHERE id = ?`).get(mevcut.id);
      return guncel ? { ...guncel, mac: macParse(guncel.mac) } : null;
    }

    const aktif = db.prepare(`SELECT COUNT(*) as c FROM favoriler WHERE kullanici_id = ? AND durum != 'kaldirildi'`).get(kullaniciId).c;
    if (aktif >= 30) throw new Error('En fazla 30 aktif favori ekleyebilirsiniz.');

    const bas = typeof mac.tarih === 'number' ? mac.tarih : (mac.tarih ? Date.parse(mac.tarih) : simdi());
    const macNesnesi = {
      id: mac.id,
      ev: mac.ev,
      deplasman: mac.deplasman,
      ligSlug: mac.ligSlug || mac.lig_slug,
      lig: mac.lig,
      tarih: mac.tarih,
      asama: mac.asama
    };
    const simdiTs = simdi();

    db.prepare(`
      INSERT INTO favoriler (kullanici_id, mac_id, lig_slug, mac, baslangic, durum, okundu, olusturma)
      VALUES (?, ?, ?, ?, ?, 'bekliyor', 0, ?)
    `).run(kullaniciId, mac.id, mac.ligSlug || mac.lig_slug || '', JSON.stringify(macNesnesi), bas || simdiTs, simdiTs);

    const eklenen = db.prepare(`SELECT * FROM favoriler WHERE kullanici_id = ? AND mac_id = ?`).get(kullaniciId, mac.id);
    return eklenen ? { ...eklenen, mac: macParse(eklenen.mac) } : null;
  }

  function favoriSil(kullaniciId, id) {
    db.prepare(`UPDATE favoriler SET durum = 'kaldirildi' WHERE kullanici_id = ? AND id = ?`).run(kullaniciId, id);
  }

  function favoriler(kullaniciId) {
    const satirlar = db.prepare(`
      SELECT f.*, a.sonuc AS analiz_sonuc_json
      FROM favoriler f
      LEFT JOIN analizler a ON a.id = f.analiz_id
      WHERE f.kullanici_id = ? AND f.durum != 'kaldirildi'
      ORDER BY f.baslangic ASC
    `).all(kullaniciId);

    return satirlar.map(r => ({
      id: r.id,
      mac: macParse(r.mac),
      durum: r.durum,
      analiz: r.analiz_sonuc_json ? JSON.parse(r.analiz_sonuc_json) : null,
      ozet: r.ozet ? JSON.parse(r.ozet) : null,
      okundu: r.okundu,
      baslangic: r.baslangic
    }));
  }

  function okunduYap(kullaniciId, id) {
    db.prepare(`UPDATE favoriler SET okundu = 1 WHERE kullanici_id = ? AND id = ?`).run(kullaniciId, id);
  }

  async function favorileriIsle(analizYap) {
    const simdiTs = simdi();
    db.prepare(`UPDATE favoriler SET durum = 'bitti' WHERE baslangic <= ? AND durum != 'bitti' AND durum != 'kaldirildi'`).run(simdiTs - 4 * 86400 * 1000);

    const liste = db.prepare(`SELECT * FROM favoriler WHERE durum NOT IN ('kaldirildi', 'bitti')`).all();

    for (const f of liste) {
      try {
        const kalanDk = (f.baslangic - simdiTs) / 60000;
        const ozet = f.lig_slug && f.mac_id ? await espn.ozet(f.lig_slug, f.mac_id) : null;

        if (ozet?.durum === 'post' && ozet.sonuc) {
          db.prepare(`UPDATE favoriler SET durum = 'bitti', ozet = ?, okundu = 0 WHERE id = ?`).run(JSON.stringify(ozet.sonuc), f.id);
          continue;
        }

        if (f.durum === 'bekliyor' && kalanDk <= 90) {
          if (ozet?.ilk11 || kalanDk <= 20) {
            db.prepare(`UPDATE favoriler SET durum = 'analiz-ediliyor' WHERE id = ?`).run(f.id);
            const macObj = macParse(f.mac);
            try {
              const res = await analizYap(f.kullanici_id, macObj, espnVeri(ozet));
              db.prepare(`UPDATE favoriler SET durum = 'hazir', analiz_id = ?, okundu = 0 WHERE id = ?`).run(res.analizId, f.id);
            } catch (err) {
              const durum = (err.kod === 'kredi' || err.message?.includes('kredi')) ? 'kredi-yetersiz' : 'hata';
              db.prepare(`UPDATE favoriler SET durum = ?, hata = ?, okundu = 0 WHERE id = ?`).run(durum, err.message || 'Analiz hatası', f.id);
            }
          }
        }
      } catch (err) {
        if (log?.warn) log.warn('favorileriIsle hata:', err);
      }
    }
  }

  function espnVeri(ozet) {
    if (!ozet) return { bahisOranlari: null, ilk11: null, puanDurumu: [], son5: null };
    return {
      bahisOranlari: ozet.oranlar || null,
      ilk11: ozet.ilk11 || null,
      puanDurumu: ozet.puanDurumu || [],
      son5: ozet.son5 || null
    };
  }

  return { analizKaydet, sonuclariKontrol, tutmaOrani, favoriEkle, favoriSil, favoriler, okunduYap, favorileriIsle, espnVeri };
}
