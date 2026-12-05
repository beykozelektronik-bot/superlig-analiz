// Yönetici hesabını (veya herhangi bir üyeliği) sunucu üzerinden açar; parola ekranda görünmez, sohbete yazılmaz.
// Çalıştırma:  node /home/enes/projeler/superlig-analiz/sunucu/deploy/yonetici-ac.mjs
// Yerel sunucuya (127.0.0.1:8096) bağlanır; dışarıya çıkmaz.
import readline from 'node:readline';
import http from 'node:http';

const ADRES = 'http://127.0.0.1:8096';
const HOST = 'mac.anindaustam.com.tr';

// Tek okuyucu: giriş kapanırsa (Ctrl+C / Ctrl+D) anlaşılır bir mesajla çıkılır
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY === true });
let gizliMod = false;
const asilYaz = rl._writeToOutput.bind(rl);
rl._writeToOutput = (s) => {
  if (!gizliMod) return asilYaz(s);
  if (s.includes('\n') || s.includes('\r')) return asilYaz('\n');
  return asilYaz('*'.repeat(s.length));
};
rl.on('close', () => { console.log('\nİptal edildi. Tekrar başlatmak için komutu yeniden çalıştırın.'); process.exit(1); });

function sor(soru, gizli = false) {
  return new Promise((coz) => {
    gizliMod = false;
    rl.question(soru, (c) => { gizliMod = false; coz(c.trim()); });
    gizliMod = gizli;
  });
}

function istek(yol, govde) {
  const veri = JSON.stringify(govde);
  return new Promise((coz, red) => {
    const r = http.request(ADRES + yol, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(veri), Host: HOST },
    }, (yanit) => {
      let g = '';
      yanit.on('data', (p) => { g += p; });
      yanit.on('end', () => {
        let v = {};
        try { v = JSON.parse(g); } catch { /* boş */ }
        if (yanit.statusCode >= 200 && yanit.statusCode < 300) coz(v); else red(new Error(v.hata || `HTTP ${yanit.statusCode}`));
      });
    });
    r.on('error', () => red(new Error('Sunucuya bağlanılamadı (mac-analiz çalışıyor mu?)')));
    r.end(veri);
  });
}

try {
  const eposta = (await sor('E-posta [anindaustam@gmail.com]: ')) || 'anindaustam@gmail.com';
  const parola = await sor('Parola (en az 8 karakter, harf ve rakam): ', true);
  const tekrar = await sor('Parola tekrar: ', true);
  if (parola !== tekrar) throw new Error('Parolalar aynı değil.');
  const k = await istek('/api/kayit', { eposta, parola });
  console.log(k.mesaj);
  for (let i = 0; i < 3; i++) {
    const kod = await sor('E-postaya gelen 6 haneli kod: ');
    try {
      await istek('/api/dogrula', { eposta, kod, cihaz: 'kurulum' });
      console.log(`BAŞARILI: ${eposta} hesabı açıldı ve doğrulandı.`);
      console.log(`Şimdi tarayıcıda https://${HOST}/yonetim adresine bu e-posta ve parolayla girin.`);
      rl.removeAllListeners('close'); rl.close(); process.exit(0);
    } catch (e) { console.log(`HATA: ${e.message}`); }
  }
  rl.removeAllListeners('close'); rl.close(); process.exit(1);
} catch (e) {
  console.log(`HATA: ${e.message}`);
  rl.removeAllListeners('close'); rl.close(); process.exit(1);
}
