import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';

import { amerikanOlasilik, ucluOlasilik, poissonGol, oranlardanTahmin } from '../src/oranlar.js';
import { ortakKararKur } from '../src/ortakKarar.js';
import { takipKur } from '../src/takip.js';
import { guncellemeKur } from '../src/guncelleme.js';

test('oranlar: amerikanOlasilik', () => {
  assert.ok(Math.abs(amerikanOlasilik('+310') - 0.2439) < 0.001);
  assert.ok(Math.abs(amerikanOlasilik('-110') - 0.5238) < 0.001);
  assert.equal(amerikanOlasilik('x'), null);
});

test('oranlar: ucluOlasilik toplami 100', () => {
  const sonuc = ucluOlasilik({ ev: '+310', ber: '+255', dep: '-110' });
  assert.notEqual(sonuc, null);
  assert.equal(sonuc.ev + sonuc.beraberlik + sonuc.deplasman, 100);
});

test('oranlar: poissonGol ust25', () => {
  const sonuc = poissonGol(2.5, '-120', '+100');
  assert.equal(sonuc.ust25, 52);
});

test('oranlar: oranlardanTahmin 1X2 yoksa null', () => {
  const sonuc = oranlardanTahmin({ ev: null, ber: null, dep: null, cizgi: 2.5, ust: '-120', alt: '+100' });
  assert.equal(sonuc, null);
});

test('ortakKarar: 7 aday, biri hata firlatir -> toplam 5', async () => {
  const yzSahte = {
    adaylar: () => [
      ['s1', 'm1'], ['s2', 'm2'], ['s3', 'm3'], ['s4', 'm4'],
      ['s5', 'm5'], ['s6', 'm6'], ['s7', 'm7']
    ],
    tekAnaliz: async (s, m) => {
      if (s === 's2') throw new Error('Servis hatasi');
      return {
        macSonucu: { ev: 50, beraberlik: 30, deplasman: 20 },
        toplamGol: { ust15: 80, ust25: 60, ust35: 30 },
        kgVar: 55,
        skorTahmini: '2-1',
        korner: '9-11',
        tac: '30-35',
        faul: '20-22',
        yorum: 'Test yorumu'
      };
    }
  };

  const ok = ortakKararKur({ yz: yzSahte, log: { warn() {}, error() {}, info() {} } });
  const yanit = await ok.analizEt({ ev: 'TakimA', dep: 'TakimB' }, {});

  assert.equal(yanit.sonuc.ortak.toplam, 5);
  assert.ok(yanit.sonuc.uyari);
  assert.equal(yanit.sonuc.guven, 'Düşük');
  assert.equal(yanit.sonuc.oranKaynakli, false);
});

test('ortakKarar: hic yanit yoksa hata firlatir', async () => {
  const yzSahte = {
    adaylar: () => [['s1', 'm1']],
    tekAnaliz: async () => { throw new Error('Yapay zeka hatasi'); }
  };

  const ok = ortakKararKur({ yz: yzSahte, log: { warn() {}, error() {}, info() {} } });
  await assert.rejects(async () => {
    await ok.analizEt({ ev: 'TakimA', dep: 'TakimB' }, {});
  }, /Yapay zeka/);
});

test('ortakKarar: bahisOranlari varsa oranKaynakli true', async () => {
  const yzSahte = {
    adaylar: () => [['s1', 'm1']],
    tekAnaliz: async () => ({
      macSonucu: { ev: 40, beraberlik: 30, deplasman: 30 },
      toplamGol: { ust15: 70, ust25: 50, ust35: 20 },
      kgVar: 50,
      skorTahmini: '1-1',
      korner: '8-10',
      tac: '25-30',
      faul: '18-20',
      yorum: 'Oranli yorum'
    })
  };

  const ok = ortakKararKur({ yz: yzSahte, log: { warn() {}, error() {}, info() {} } });
  const veri = {
    bahisOranlari: { ev: '+100', ber: '+200', dep: '+300', cizgi: 2.5, ust: '-110', alt: '-110' }
  };
  const yanit = await ok.analizEt({ ev: 'TakimA', dep: 'TakimB' }, veri);

  assert.equal(yanit.sonuc.oranKaynakli, true);
});

test('takip: analizKaydet, sonuclariKontrol, favori ve kredi islemleri', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE analizler (id INTEGER PRIMARY KEY, kullanici_id INTEGER, ev TEXT, deplasman TEXT, lig TEXT, durum TEXT, sonuc TEXT, zaman INTEGER)`);

  let t = 1000000000000;
  const mockEspn = {
    ozet: async (lig, id) => {
      if (id === 'mac-post') {
        return {
          durum: 'post',
          sonuc: { skor: '2-2' }
        };
      }
      return {
        durum: 'pre',
        ilk11: { ev: ['Player1'], dep: ['Player2'] }
      };
    }
  };

  const takip = takipKur({ db, espn: mockEspn, simdi: () => t, log: { warn() {}, error() {}, info() {} } });

  const sonucJson = JSON.stringify({
    macSonucu: { ev: 50, beraberlik: 30, deplasman: 20 },
    toplamGol: { ust25: 60 }
  });

  db.prepare(`INSERT INTO analizler (id, kullanici_id, ev, deplasman, lig, durum, sonuc, zaman) VALUES (1, 10, 'Ev', 'Dep', 'lig1', 'hazir', ?, ?)`).run(sonucJson, t - 3 * 3600 * 1000);
  takip.analizKaydet(1, { ligSlug: 'lig1', id: 'mac-post', tarih: new Date(t - 3 * 3600 * 1000).toISOString() });

  await takip.sonuclariKontrol();

  const stats = takip.tutmaOrani({ gun: 30 });
  assert.equal(stats.toplam, 1);
  assert.equal(stats.tutan1x2, 0);

  // Favoriler testleri
  const favMac = { id: 'mac-pre', ligSlug: 'lig1', ev: 'Ev', deplasman: 'Dep', mac: 'Ev - Dep', tarih: new Date(t + 30 * 60 * 1000).toISOString() };
  const fav = takip.favoriEkle(10, favMac);
  assert.ok(fav);

  let liste = takip.favoriler(10);
  assert.equal(liste.length, 1);

  // favorileriIsle: ilk11 varken hazir durumuna gecer
  await takip.favorileriIsle(async (kullaniciId, mac, veri) => {
    return { analizId: 50 };
  });

  liste = takip.favoriler(10);
  assert.equal(liste[0].durum, 'hazir');

  // favoriSil
  takip.favoriSil(10, liste[0].id);
  liste = takip.favoriler(10);
  assert.equal(liste.length, 0);

  // Kredi yetersiz hatasi durumu
  const favMac2 = { id: 'mac-kredi', ligSlug: 'lig1', ev: 'Ev2', deplasman: 'Dep2', mac: 'Ev2 - Dep2', tarih: new Date(t + 30 * 60 * 1000).toISOString() };
  takip.favoriEkle(10, favMac2);

  await takip.favorileriIsle(async () => {
    const err = new Error('Kredi Yetersiz');
    err.kod = 'kredi';
    throw err;
  });

  liste = takip.favoriler(10);
  assert.equal(liste[0].durum, 'kredi-yetersiz');
});

test('guncelleme: surumBilgisi ve dosyaGonder güvenlik kontrolü', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'surum-test-'));
  const surumJson = {
    android: {
      surum: '4.0.0',
      kod: 4,
      dosya: 'aninda-mac-analizi.apk',
      sha256: 'dummy-sha256',
      notlar: 'Test sürüm notları'
    }
  };

  fs.writeFileSync(path.join(tmpDir, 'surum.json'), JSON.stringify(surumJson), 'utf8');

  const guncelleme = guncellemeKur({ dizin: tmpDir, log: { warn() {}, error() {}, info() {} } });

  const androidBilgi = guncelleme.surumBilgisi('android');
  assert.ok(androidBilgi);
  assert.equal(androidBilgi.kod, 4);
  assert.ok(androidBilgi.adres.startsWith('https://mac.anindaustam.com.tr/indir/'));

  const iosBilgi = guncelleme.surumBilgisi('ios');
  assert.equal(iosBilgi, null);

  let yazilanKod = null;
  const sahteRes = {
    writeHead(code) {
      yazilanKod = code;
      return this;
    },
    end() {}
  };

  guncelleme.dosyaGonder(sahteRes, '../x.apk');
  assert.equal(yazilanKod, 404);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
