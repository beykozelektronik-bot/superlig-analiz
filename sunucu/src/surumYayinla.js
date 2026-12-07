import { mkdirSync, copyFileSync, renameSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const API = 'https://api.github.com/repos/beykozelektronik-bot/superlig-analiz';
const GH_BASLIK = { Accept: 'application/vnd.github+json', 'User-Agent': 'AnindaMacAnalizi' };

export function surumYayinlaKur({ dizin = '/var/lib/mac-analiz/surumler', cagir = fetch, log = console, simdi = Date.now } = {}) {
  let calisiyor = false;

  async function sha256Hesapla(buf) {
    return createHash('sha256').update(buf).digest('hex');
  }

  async function dosyaIndir(url) {
    const res = await cagir(url, { redirect: 'follow', signal: AbortSignal.timeout(600000) });
    if (!res.ok) throw new Error(`Dosya indirilemedi: ${res.status}`);
    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  }

  return {
    async yayinla(notMetni = 'Yeni sürüm hazır.') {
      if (calisiyor) throw new Error('Yayınlama zaten sürüyor.');
      calisiyor = true;
      try {
        const notlar = String(notMetni || 'Yeni sürüm hazır.').slice(0, 500);
        
        // main'deki son değişikliğin derlemesi bitmeden yayınlanırsa surum.json yeni kodu,
        // indirilen dosyalar ise ESKİ derlemeyi taşır; uygulama sürekli "güncelle" der. Önce bunu denetle.
        const anaRes = await cagir(`${API}/commits/main`, { headers: GH_BASLIK });
        if (!anaRes.ok) throw new Error('GitHub son değişiklik bilgisi alınamadı.');
        const anaSha = (await anaRes.json()).sha;
        const isRes = await cagir(`${API}/actions/runs?branch=main&event=push&per_page=10`, { headers: GH_BASLIK });
        if (!isRes.ok) throw new Error('GitHub derleme durumu alınamadı.');
        const is = ((await isRes.json()).workflow_runs || []).find((r) => r.head_sha === anaSha);
        if (!is || is.status !== 'completed') {
          throw new Error('Yeni sürüm henüz derleniyor (GitHub). 10-15 dakika sonra tekrar "Yeni sürümü yayınla" deyin.');
        }
        if (is.conclusion !== 'success') throw new Error('Son derleme GitHub\'da başarısız oldu; yayınlanmadı.');

        const pubRes = await cagir(`https://raw.githubusercontent.com/beykozelektronik-bot/superlig-analiz/${anaSha}/pubspec.yaml`);
        if (!pubRes.ok) throw new Error('pubspec.yaml alınamadı.');
        const pubText = await pubRes.text();
        const match = pubText.match(/^version:\s*(\d+\.\d+\.\d+)\+(\d+)/m);
        if (!match) throw new Error('Sürüm bilgisi pubspec.yaml içinde bulunamadı.');
        const [_, surum, kodStr] = match;
        const kod = parseInt(kodStr, 10);

        const apkUrl = 'https://github.com/beykozelektronik-bot/superlig-analiz/releases/download/son/aninda-mac-analizi.apk';
        const zipUrl = 'https://github.com/beykozelektronik-bot/superlig-analiz/releases/download/son/aninda-mac-analizi-windows.zip';

        const apkBuf = await dosyaIndir(apkUrl);
        const zipBuf = await dosyaIndir(zipUrl);

        if (apkBuf.length < 1000000 || zipBuf.length < 1000000) {
          throw new Error('İndirilen dosyalar beklenen boyuttan küçük.');
        }

        mkdirSync(dizin, { recursive: true });
        const yedekDizin = join(dizin, 'yedek');
        mkdirSync(yedekDizin, { recursive: true });

        const simdiStr = new Date(simdi()).toISOString().replace(/[-:]/g, '').split('.')[0];

        const dosyalariIsle = async (buf, ad) => {
          const hedefYol = join(dizin, ad);
          if (existsSync(hedefYol)) {
            const uzanti = ad.split('.').pop();
            const adKisa = ad.slice(0, -uzanti.length - 1);
            const yedekYol = join(yedekDizin, `${adKisa}-${simdiStr}.${uzanti}`);
            copyFileSync(hedefYol, yedekYol);
          }
          const yeniYol = join(dizin, `${ad}.yeni`);
          writeFileSync(yeniYol, buf);
          renameSync(yeniYol, hedefYol);
          return { boyut: buf.length, sha256: await sha256Hesapla(buf) };
        };

        const androidSonuc = await dosyalariIsle(apkBuf, 'aninda-mac-analizi.apk');
        const windowsSonuc = await dosyalariIsle(zipBuf, 'aninda-mac-analizi-windows.zip');

        const veri = {
          android: { surum, kod, dosya: 'aninda-mac-analizi.apk', sha256: androidSonuc.sha256, notlar },
          windows: { surum, kod, dosya: 'aninda-mac-analizi-windows.zip', sha256: windowsSonuc.sha256, notlar }
        };

        const surumJsonYol = join(dizin, 'surum.json');
        const surumJsonYeni = join(dizin, 'surum.json.yeni');
        writeFileSync(surumJsonYeni, JSON.stringify(veri, null, 2));
        renameSync(surumJsonYeni, surumJsonYol);

        return {
          surum,
          kod,
          android: { boyut: androidSonuc.boyut, sha256: androidSonuc.sha256 },
          windows: { boyut: windowsSonuc.boyut, sha256: windowsSonuc.sha256 }
        };
      } finally {
        calisiyor = false;
      }
    },

    durum() {
      try {
        const surumJsonYol = join(dizin, 'surum.json');
        if (!existsSync(surumJsonYol)) return { yok: true };
        const icerik = JSON.parse(readFileSync(surumJsonYol, 'utf8'));
        return {
          surum: icerik.android?.surum || icerik.windows?.surum || '1.0.0',
          kod: icerik.android?.kod || icerik.windows?.kod || 1,
          android: !!icerik.android,
          windows: !!icerik.windows
        };
      } catch (e) {
        log?.error('Sürüm durum okuma hatası:', e);
        return { yok: true };
      }
    }
  };
}
// Anında Ustam tarafından yapılmıştır: https://anindaustam.com.tr
