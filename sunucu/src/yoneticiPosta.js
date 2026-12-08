// Yöneticiye giden bildirim e-postaları (yeni üye, ödeme talebi, dekont): düz metin + markalı HTML.
// Renkler Anında Ustam markası: lacivert #0B1628/#13213D, turuncu #F7941D. Dış bağımlılık yok.

const kac = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Unix saniye veya ms'yi İstanbul saatine çevirir: "08.12.2026 17:53". */
export function trZaman(t = Date.now()) {
  const ms = t < 1e12 ? t * 1000 : t;
  try {
    return new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  } catch { return new Date(ms).toISOString().slice(0, 16).replace('T', ' '); }
}

/**
 * yoneticiPostasi({ uygulama, rozet, baslik, giris, alanlar: [[etiket, deger], ...], dugme, panelUrl, not })
 * → { metin, html }. Tüm değerler HTML'e kaçışlanarak girer (üye adı vb. güvenilmez).
 */
export function yoneticiPostasi({ uygulama, rozet, baslik, giris = '', alanlar = [], dugme = 'Yönetici paneline git', panelUrl = '', not = '' }) {
  const satirlar = alanlar.filter(([, d]) => d !== undefined && d !== null && d !== '');
  const metin = [
    `${baslik}`, '', giris, '',
    ...satirlar.map(([e, d]) => `${e}: ${d}`), '',
    ...(not ? [not, ''] : []),
    ...(panelUrl ? [`${dugme}: ${panelUrl}`, ''] : []),
    `${uygulama}`, 'Anında Ustam tarafından yapılmıştır', 'https://anindaustam.com.tr', '',
  ].join('\n');

  const tablo = satirlar.map(([e, d], i) => `
            <tr>
              <td style="padding:10px 14px;font-size:13px;color:#5B6478;width:38%;${i ? 'border-top:1px solid #E7EAF0;' : ''}">${kac(e)}</td>
              <td style="padding:10px 14px;font-size:14px;color:#0B1628;font-weight:600;word-break:break-word;${i ? 'border-top:1px solid #E7EAF0;' : ''}">${kac(d)}</td>
            </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${kac(baslik)}</title></head>
<body style="margin:0;padding:0;background:#EEF1F6;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1F6;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(11,22,40,.08);">
        <tr><td style="background:#0B1628;background:linear-gradient(135deg,#0B1628,#13213D);padding:22px 26px;">
          <div style="font-size:22px;font-weight:800;letter-spacing:.2px;color:#FFFFFF;">Anında<span style="color:#F7941D;">Ustam</span></div>
          <div style="font-size:13px;color:#AEB8CC;margin-top:4px;">${kac(uygulama)} · Yönetici bildirimi</div>
        </td></tr>
        <tr><td style="padding:26px 26px 8px;">
          <span style="display:inline-block;background:#FFF2E3;color:#C86A00;font-size:11px;font-weight:800;letter-spacing:.8px;padding:5px 10px;border-radius:999px;">${kac(rozet)}</span>
          <h1 style="margin:14px 0 8px;font-size:21px;line-height:1.3;color:#0B1628;">${kac(baslik)}</h1>
          ${giris ? `<p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#3A4358;">${kac(giris)}</p>` : ''}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F8FB;border:1px solid #E7EAF0;border-radius:10px;border-collapse:separate;">${tablo}
          </table>
          ${not ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#5B6478;">${kac(not)}</p>` : ''}
          ${panelUrl ? `<div style="margin:22px 0 6px;"><a href="${kac(panelUrl)}" style="display:inline-block;background:#F7941D;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:9px;">${kac(dugme)}</a></div>` : ''}
        </td></tr>
        <tr><td style="padding:18px 26px 24px;">
          <div style="border-top:1px solid #E7EAF0;padding-top:14px;font-size:12px;color:#8A93A6;line-height:1.6;">
            Bu e-posta yalnızca yöneticiye otomatik gönderildi.<br>
            <b style="color:#0B1628;">Anında Ustam</b> tarafından yapılmıştır · <a href="https://anindaustam.com.tr" style="color:#F7941D;text-decoration:none;">anindaustam.com.tr</a>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { metin, html };
}
