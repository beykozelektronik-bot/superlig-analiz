// Bağımlılıksız SMTP istemcisi (hosting e-posta sunucusu): 465 = doğrudan TLS, 587 = STARTTLS.
// Ayarlar /etc/mac-analiz/mac.env içinden: SMTP_HOST, SMTP_PORT, SMTP_KULLANICI, SMTP_PAROLA, SMTP_GONDEREN.
// Ayar boşsa yapilandirildi=false olur; e-posta gerektiren özellikler düzgün bir uyarı verir (çökmez).
import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const baslikKodla = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

/** Test ve üretim için tek giriş: guvenli=false yalnızca testte (düz bağlantı, TLS yok). */
export function smtpKur({ host = '', port = 465, kullanici = '', parola = '', gonderen = '', guvenli = true, sertifikaDogrula = true, log = console } = {}) {
  const yapilandirildi = !!(host && kullanici && parola);

  async function gonder({ kime, konu, metin, html = '', ekler = [] }) {
    if (!yapilandirildi) throw new Error('E-posta gönderimi yapılandırılmamış (SMTP ayarları boş).');
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(kime)) throw new Error('Geçersiz alıcı.');
    const kimden = gonderen || kullanici;
    const adres = (kimden.match(/<([^>]+)>/)?.[1] ?? kimden).trim();
    return new Promise((coz, red) => {
      let soket, tampon = '', adim = 0, bitti = false, starttlsYapildi = false, sonCevap = '';
      const bitir = (hata) => { if (bitti) return; bitti = true; try { hata ? soket.destroy() : soket.end(); } catch { /* kapali */ } hata ? red(hata) : coz(sonCevap || true); };
      const zaman = setTimeout(() => bitir(new Error('SMTP zaman aşımı')), ekler.length ? 60_000 : 20_000); zaman.unref?.();
      const yaz = (s) => soket.write(`${s}\r\n`);
      const satirla = (buf) => buf.toString('base64').match(/.{1,76}/g) ?? [];
      const ortak = [
        `From: ${baslikKodla(kimden.replace(/<.*>/, '').trim() || 'Anında Maç Analizi')} <${adres}>`, `To: <${kime}>`, `Subject: ${baslikKodla(konu)}`,
        `Message-ID: <${Date.now()}.${randomBytes(8).toString('hex')}@${adres.split('@')[1] || 'anindaustam.com.tr'}>`, 'MIME-Version: 1.0', `Date: ${new Date().toUTCString()}`,
      ];
      // Gövde: düz metin; HTML verildiyse multipart/alternative (metin + HTML); ek varsa hepsi multipart/mixed içinde
      const metinParca = ['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', ...satirla(Buffer.from(metin, 'utf8'))];
      let govde = metinParca;
      if (html) {
        const alt = `----=_AMA_ALT_${randomBytes(12).toString('hex')}`;
        govde = [`Content-Type: multipart/alternative; boundary="${alt}"`, '',
          `--${alt}`, ...metinParca,
          `--${alt}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', ...satirla(Buffer.from(html, 'utf8')),
          `--${alt}--`];
      }
      let mesaj;
      if (!ekler.length) {
        mesaj = [...ortak, ...govde].join('\r\n');
      } else {
        // Ekli e-posta (dekont görüntüsü): multipart/mixed
        const sinir = `----=_AMA_${randomBytes(12).toString('hex')}`;
        const parcalar = [...ortak, `Content-Type: multipart/mixed; boundary="${sinir}"`, '', `--${sinir}`, ...govde];
        for (const ek of ekler) {
          const ad = String(ek.ad).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);
          parcalar.push(`--${sinir}`, `Content-Type: ${ek.tur}; name="${ad}"`, 'Content-Transfer-Encoding: base64',
            `Content-Disposition: attachment; filename="${ad}"`, '', ...satirla(ek.veri));
        }
        parcalar.push(`--${sinir}--`);
        mesaj = parcalar.join('\r\n');
      }
      // Adım makinesi: her sunucu cevabı (3 haneli kod) bir sonraki komutu tetikler
      const adimlar = [
        /* 0 karşılama */ (k) => { if (k !== 220) return false; yaz('EHLO mac.anindaustam.com.tr'); return true; },
        /* 1 EHLO */ (k) => {
          if (k !== 250) return false;
          if (!guvenli || port === 465 || starttlsYapildi) { yaz(`AUTH PLAIN ${b64(`\0${kullanici}\0${parola}`)}`); return true; }
          yaz('STARTTLS'); adim = 10; return true;
        },
        /* 2 AUTH */ (k) => { if (k !== 235) return false; yaz(`MAIL FROM:<${adres}>`); return true; },
        /* 3 MAIL */ (k) => { if (k !== 250) return false; yaz(`RCPT TO:<${kime}>`); return true; },
        /* 4 RCPT */ (k) => { if (k !== 250 && k !== 251) return false; yaz('DATA'); return true; },
        /* 5 DATA */ (k) => { if (k !== 354) return false; yaz(`${mesaj.replace(/^\./gm, '..')}\r\n.`); return true; },
        /* 6 gönderildi */ (k, satir) => { if (k !== 250) return false; sonCevap = satir; yaz('QUIT'); clearTimeout(zaman); bitir(); return true; },
      ];
      const satirIsle = (satir) => {
        if (bitti) return;
        const m = /^(\d{3})([ -])/.exec(satir); if (!m || m[2] === '-') return;       // çok satırlı cevabın ara satırları
        const kod = Number(m[1]);
        if (adim === 10) {                                                            // STARTTLS cevabı
          if (kod !== 220) return bitir(new Error(`STARTTLS reddedildi: ${satir}`));
          soket = tls.connect({ socket: soket, servername: host, rejectUnauthorized: sertifikaDogrula }, () => { starttlsYapildi = true; adim = 1; yaz('EHLO mac.anindaustam.com.tr'); });
          soket.on('data', veriIsle); soket.on('error', (e) => bitir(e)); return;
        }
        const tamam = adimlar[adim](kod, satir);
        if (!tamam) return bitir(new Error(`SMTP hatası (${satir.slice(0, 120)})`));
        if (adim < 10 && adim !== 6) adim++; else if (adim === 6) adim = 99;
      };
      const veriIsle = (d) => { tampon += d.toString('utf8'); let i; while ((i = tampon.indexOf('\r\n')) >= 0) { const s = tampon.slice(0, i); tampon = tampon.slice(i + 2); satirIsle(s); } };
      const bagli = () => { soket.on('data', veriIsle); };
      try {
        soket = guvenli && port === 465 ? tls.connect({ host, port, servername: host, rejectUnauthorized: sertifikaDogrula }, bagli) : net.connect({ host, port }, bagli);
        soket.on('error', (e) => bitir(e)); soket.on('close', () => bitir(new Error('SMTP bağlantısı kapandı')));
      } catch (e) { bitir(e); }
    });
  }
  return { yapilandirildi, gonder };
}
