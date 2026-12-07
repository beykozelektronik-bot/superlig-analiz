// Basketbol, tenis ve at yarışı kaynaklarını dener; her spor için kaç maç geldiğini ve hataları yazar.
// Çalıştırma:  sudo node /home/enes/projeler/superlig-analiz/sunucu/deploy/spor-dene.mjs
import { readFileSync } from 'node:fs';
import { sporVeriKur } from '../src/sporVeri.js';
import { sportsDbKur } from '../src/sportsdb.js';
import { tjkKur } from '../src/tjk.js';

const ayar = {};
try {
  for (const satir of readFileSync('/etc/mac-analiz/mac.env', 'utf8').split('\n')) {
    const m = /^([A-Z_]+)=(.*)$/.exec(satir.trim());
    if (m) ayar[m[1]] = m[2].trim();
  }
} catch { console.log('(ortam dosyası okunamadı, ücretsiz anahtarla denenecek)'); }

const log = { log: console.log, warn: (m) => console.log('  UYARI', m), error: (m) => console.log('  HATA', m) };
// Kaynağa giden her isteğin sonucunu yazar (anahtar adreste olduğu için adres yazılmaz, sadece site adı)
const cagir = async (url, sec) => {
  const site = new URL(url).hostname;
  try {
    const r = await fetch(url, sec);
    console.log(`  ${r.status} ${site} ${new URL(url).pathname.split('/').slice(-2).join('/').slice(0, 60)}`);
    return r;
  } catch (e) {
    console.log(`  BAĞLANTI HATASI ${site}: ${e?.cause?.code ?? e?.message ?? e}`);
    throw e;
  }
};
const sportsdb = sportsDbKur({ anahtar: ayar.SPORTSDB_KEY || '', cagir, log });
const sv = sporVeriKur({ cagir, sportsdb, tjk: tjkKur({ cagir, log }), log });
for (const spor of ['basketbol', 'tenis', 'at']) {
  console.log(`\n== ${spor} ==`);
  try {
    const r = await sv.maclar(spor);
    console.log(`  SONUÇ: ${r.maclar.length} maç${r.mesaj ? ` (${r.mesaj})` : ''}`);
    for (const m of r.maclar.slice(0, 3)) console.log(`   - ${m.tarih} ${m.lig}: ${m.ev} / ${m.deplasman}`);
  } catch (e) {
    console.log(`  HATA: ${e?.message ?? e}`);
  }
}
