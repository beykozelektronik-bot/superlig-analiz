import { readFileSync, createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';

const DOSYA_DESENI = /^[a-z0-9.-]{1,80}\.(apk|zip)$/;

export function guncellemeKur({ dizin = '/var/lib/mac-analiz/surumler', log = console } = {}) {
  function surumBilgisi(platform) {
    if (platform !== 'android' && platform !== 'windows') {
      return null;
    }

    try {
      const dosyaYolu = join(dizin, 'surum.json');
      const hamIcerik = readFileSync(dosyaYolu, 'utf-8');
      const veriler = JSON.parse(hamIcerik);
      const platformVerisi = veriler?.[platform];

      if (!platformVerisi) {
        return null;
      }

      const { surum, kod, dosya, sha256, notlar } = platformVerisi;

      if (!dosya || typeof dosya !== 'string' || dosya.includes('..') || !DOSYA_DESENI.test(dosya)) {
        return null;
      }

      return {
        surum,
        kod,
        adres: 'https://mac.anindaustam.com.tr/indir/' + dosya,
        sha256,
        notlar
      };
    } catch (hata) {
      if (log?.error) {
        log.error('Sürüm bilgisi okunamadı:', hata?.message || hata);
      }
      return null;
    }
  }

  function dosyaGonder(res, ad) {
    if (!ad || typeof ad !== 'string' || ad.includes('..') || !DOSYA_DESENI.test(ad)) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ hata: 'Bulunamadı.' }));
      return false;
    }

    const tamYol = join(dizin, ad);

    try {
      const stat = statSync(tamYol);
      if (!stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ hata: 'Bulunamadı.' }));
        return false;
      }

      const contentType = ad.endsWith('.apk')
        ? 'application/vnd.android.package-archive'
        : 'application/zip';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${ad}"`,
        'Cache-Control': 'no-cache'
      });

      createReadStream(tamYol).pipe(res);
      return true;
    } catch {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ hata: 'Bulunamadı.' }));
      return false;
    }
  }

  return {
    surumBilgisi,
    dosyaGonder
  };
}
