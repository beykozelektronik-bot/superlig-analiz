// E-posta ayarlarını dener: /etc/mac-analiz/mac.env içindeki SMTP bilgileriyle bir deneme e-postası gönderir.
// Çalıştırma:  sudo node /home/enes/projeler/superlig-analiz/sunucu/deploy/eposta-dene.mjs alici@ornek.com
// Parola ekrana YAZILMAZ.
import { readFileSync } from 'node:fs';
import { smtpKur } from '../src/smtp.js';

const kime = process.argv[2];
if (!kime) { console.log('Kullanım: sudo node eposta-dene.mjs alici@ornek.com'); process.exit(1); }

const ayar = {};
for (const satir of readFileSync('/etc/mac-analiz/mac.env', 'utf8').split('\n')) {
  const m = /^([A-Z_]+)=(.*)$/.exec(satir.trim());
  if (m) ayar[m[1]] = m[2].trim();
}
console.log(`Sunucu: ${ayar.SMTP_HOST}:${ayar.SMTP_PORT || 465}  Kullanıcı: ${ayar.SMTP_KULLANICI}  Parola: ${ayar.SMTP_PAROLA ? '(dolu)' : '(BOŞ)'}`);

const smtp = smtpKur({
  host: ayar.SMTP_HOST || '', port: Number(ayar.SMTP_PORT || 465), kullanici: ayar.SMTP_KULLANICI || '',
  parola: ayar.SMTP_PAROLA || '', gonderen: ayar.SMTP_GONDEREN || '', sertifikaDogrula: ayar.SMTP_SERTIFIKA_DOGRULA !== '0',
});
try {
  const cevap = await smtp.gonder({ kime, konu: 'Anında Maç Analizi: deneme e-postası', metin: 'Bu bir deneme e-postasıdır. E-posta ayarları doğru çalışıyor.\n\nAnında Ustam tarafından yapılmıştır\n' });
  console.log(`Sunucu cevabı: ${cevap}`);
  console.log(`BAŞARILI: ${kime} adresine deneme e-postası gönderildi. Gelen kutusunu (ve gereksiz klasörünü) kontrol edin.`);
} catch (e) {
  const m = String(e?.message ?? e);
  console.log(`HATA: ${m}`);
  if (/535|auth/i.test(m)) console.log('İpucu: Kullanıcı adı veya parola yanlış. SMTP_PAROLA satırına e-postanın kendi parolasını yazın.');
  process.exit(1);
}
