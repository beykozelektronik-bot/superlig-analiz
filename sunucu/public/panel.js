'use strict';
// Yönetici paneli. Güvenlik: sunucudan gelen hiçbir veri HTML olarak yazılmaz (sadece textContent).
(() => {
  const $ = (id) => document.getElementById(id);
  let gecici = '';

  function el(etiket, ozellik = {}, ...cocuklar) {
    const e = document.createElement(etiket);
    for (const [k, v] of Object.entries(ozellik)) {
      if (k === 'sinif') e.className = v;
      else if (k === 'tikla') e.addEventListener('click', v);
      else e.setAttribute(k, v);
    }
    for (const c of cocuklar) e.append(c instanceof Node ? c : document.createTextNode(c == null ? '' : String(c)));
    return e;
  }
  const tarih = (t) => (t ? new Date(t).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '-');
  const DURUM = { bekliyor: 'Bekliyor', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi', iptal: 'İptal', tamam: 'Tamam', hata: 'Hata', isleniyor: 'İşleniyor' };

  async function api(yol, govde) {
    const r = await fetch(`/api/yonetim/${yol}`, {
      method: govde ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: { 'X-Yonetim': '1', ...(govde ? { 'Content-Type': 'application/json' } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    });
    let v = {};
    try { v = await r.json(); } catch { /* boş */ }
    if (r.status === 401 && !yol.startsWith('giris') && !yol.startsWith('totp') && !yol.startsWith('kurulum')) { girisGoster(); throw new Error('Oturum süresi doldu, tekrar giriş yapın.'); }
    if (!r.ok) throw new Error(v.hata || `Hata (${r.status})`);
    return v;
  }
  function mesaj(m, hataMi = false) {
    const p = $('panelMesaj');
    p.textContent = m; p.className = hataMi ? 'hata' : 'bilgi';
    if (m && !hataMi) setTimeout(() => { if (p.textContent === m) p.textContent = ''; }, 4000);
  }
  async function dene(fn) { try { await fn(); } catch (e) { mesaj(e.message, true); } }

  // ---------- Giriş ----------
  function formGoster(id) {
    for (const f of ['girisForm', 'totpForm', 'kurulumForm', 'kurulum2Form']) $(f).classList.toggle('gizli', f !== id);
    const ilk = $(id).querySelector('input'); if (ilk) { ilk.value = ''; ilk.focus(); }
  }
  function girisGoster() {
    $('girisBolum').classList.remove('gizli'); $('panelBolum').classList.add('gizli'); $('cikisBtn').classList.add('gizli');
    formGoster('girisForm'); $('gParola').value = '';
  }
  const girisHata = (m) => { $('girisHata').textContent = m; };

  $('girisForm').addEventListener('submit', (e) => {
    e.preventDefault(); girisHata('');
    api('giris', { eposta: $('gEposta').value, parola: $('gParola').value }).then((v) => {
      gecici = v.gecici; $('gParola').value = '';
      if (v.adim === 'totp') formGoster('totpForm');
      else { $('kurulumMesaj').textContent = `İlk giriş: iki adımlı doğrulama kurulacak. ${v.mesaj || ''}`; formGoster('kurulumForm'); }
    }).catch((x) => girisHata(x.message));
  });
  $('totpForm').addEventListener('submit', (e) => {
    e.preventDefault(); girisHata('');
    api('totp', { gecici, totp: $('tKod').value.trim() }).then(panelAc).catch((x) => girisHata(x.message));
  });
  $('kurulumForm').addEventListener('submit', (e) => {
    e.preventDefault(); girisHata('');
    api('kurulum-kodu', { gecici, kod: $('kEposta').value.trim() }).then((v) => {
      $('totpGizli').textContent = v.gizli.replace(/(.{4})/g, '$1 ').trim();
      formGoster('kurulum2Form');
    }).catch((x) => girisHata(x.message));
  });
  $('kurulum2Form').addEventListener('submit', (e) => {
    e.preventDefault(); girisHata('');
    api('kurulum-onay', { gecici, totp: $('k2Kod').value.trim() }).then(() => { $('totpGizli').textContent = ''; panelAc(); }).catch((x) => girisHata(x.message));
  });
  $('cikisBtn').addEventListener('click', () => dene(async () => { await api('cikis', {}); girisGoster(); }));

  function panelAc() {
    gecici = '';
    $('girisBolum').classList.add('gizli'); $('panelBolum').classList.remove('gizli'); $('cikisBtn').classList.remove('gizli');
    sekmeAc('ozet');
  }

  // ---------- Sekmeler ----------
  const yukleyiciler = { ozet: ozetYukle, odemeler: odemeYukle, uyeler: uyeYukle, analizler: analizYukle, ayarlar: ayarYukle, kayit: kayitYukle };
  function sekmeAc(ad) {
    for (const b of document.querySelectorAll('.sekmeler button')) b.classList.toggle('secili', b.dataset.sekme === ad);
    for (const s of document.querySelectorAll('.sekme')) s.classList.toggle('gizli', s.id !== `sekme-${ad}`);
    mesaj('');
    dene(yukleyiciler[ad]);
  }
  for (const b of document.querySelectorAll('.sekmeler button')) b.addEventListener('click', () => sekmeAc(b.dataset.sekme));

  function tablo(id, basliklar, satirlar) {
    const t = $(id); t.replaceChildren();
    t.append(el('thead', {}, el('tr', {}, ...basliklar.map((b) => el('th', {}, b)))));
    const g = el('tbody');
    if (!satirlar.length) g.append(el('tr', {}, el('td', { colspan: String(basliklar.length) }, 'Kayıt yok.')));
    for (const s of satirlar) g.append(s);
    t.append(g);
  }

  async function ozetYukle() {
    const v = await api('ozet');
    rozet(v.bekleyenOdeme);
    const kutu = (deger, ad) => el('div', { sinif: 'kutu' }, el('b', {}, deger), el('span', {}, ad));
    $('ozetKutular').replaceChildren(
      kutu(v.bekleyenOdeme, 'Onay bekleyen ödeme'),
      kutu(v.uyeSayisi, `Üye (${v.dogrulanmisUye} doğrulanmış)`),
      kutu(v.toplamKredi, 'Üyelerdeki toplam kredi'),
      kutu(`${v.onaylananTl} TL`, 'Onaylanan toplam havale'),
      kutu(v.bugunAnaliz, 'Bugünkü analiz'),
      kutu(v.bugunHata, 'Bugün hata verip iade edilen'),
      kutu(v.yzHazir.length, `Yapay zeka hazır: ${v.yzHazir.join(', ') || 'yok'}`),
    );
  }
  function rozet(n) { const r = $('bekleyenRozet'); r.textContent = String(n); r.classList.toggle('gizli', !n); }

  async function odemeYukle() {
    const durum = $('odemeDurum').value;
    const v = await api(`odemeler?durum=${encodeURIComponent(durum)}&ara=${encodeURIComponent($('odemeAra').value.trim())}`);
    tablo('odemeTablo', ['Tarih', 'Açıklama kodu', 'Üye', 'Tutar', 'Kredi', 'Dekont', 'Durum', 'İşlem'], v.odemeler.map((o) => {
      const dekontHucre = el('td');
      if (o.dekont_sayisi > 0) dekontHucre.append(el('button', { sinif: 'ikincil', tikla: () => dene(() => dekontAc(o)) }, `Gör (${o.dekont_sayisi})`));
      else dekontHucre.append('Yok');
      const islemler = el('td');
      if (o.durum === 'bekliyor') {
        islemler.append(
          el('button', { sinif: 'yesil', tikla: () => odemeKarar(o, true) }, 'Onayla'),
          el('button', { sinif: 'kirmizi', tikla: () => odemeKarar(o, false) }, 'Reddet'),
        );
      } else islemler.append(o.yonetici_notu || '');
      return el('tr', {}, el('td', {}, tarih(o.olusturma)), el('td', {}, el('span', { sinif: 'kod' }, o.kod)), el('td', {}, o.eposta),
        el('td', {}, `${o.tutar_tl} TL`), el('td', {}, o.kredi), dekontHucre, el('td', { sinif: `durum-${o.durum}` }, DURUM[o.durum] || o.durum), islemler);
    }));
  }
  /** Dekontları yeni sekmede açar (dosya, yönetici oturumuyla indirilir). */
  async function dekontAc(o) {
    const { dekontlar } = await api(`odeme/${o.id}/dekontlar`);
    for (const d of dekontlar) {
      const r = await fetch(`/api/yonetim/dekont/${d.id}`, { credentials: 'same-origin', headers: { 'X-Yonetim': '1' } });
      if (!r.ok) throw new Error('Dekont açılamadı.');
      const url = URL.createObjectURL(await r.blob());
      const pencere = window.open(url, '_blank');
      if (!pencere) {
        const a = el('a', { href: url, download: `dekont-${o.kod}-${d.id}` });
        document.body.append(a); a.click(); a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  }

  function odemeKarar(o, onay) {
    dene(async () => {
      let not = '';
      if (onay) {
        if (!confirm(`${o.kod} kodlu ${o.tutar_tl} TL havale hesabınıza geldi mi?\n\nOnaylarsanız ${o.eposta} hesabına ${o.kredi} kredi eklenecek.`)) return;
      } else {
        const n = prompt(`${o.kod} reddedilsin mi? İsterseniz kısa bir not yazın (üye görmez):`, '');
        if (n === null) return; not = n.slice(0, 200);
      }
      await api(`odeme/${o.id}/${onay ? 'onay' : 'red'}`, { not });
      mesaj(onay ? `${o.kod} onaylandı, ${o.kredi} kredi eklendi.` : `${o.kod} reddedildi.`);
      await odemeYukle();
      api('ozet').then((v) => rozet(v.bekleyenOdeme)).catch(() => {});
    });
  }
  $('odemeDurum').addEventListener('change', () => dene(odemeYukle));
  $('odemeYenile').addEventListener('click', () => dene(odemeYukle));
  $('odemeAra').addEventListener('keydown', (e) => { if (e.key === 'Enter') dene(odemeYukle); });

  async function uyeYukle() {
    $('uyeDetay').classList.add('gizli');
    const v = await api(`uyeler?ara=${encodeURIComponent($('uyeAra').value.trim())}`);
    tablo('uyeTablo', ['E-posta', 'Doğrulandı', 'Kredi', 'Ücretsiz hak', 'Analiz', 'Kayıt', 'Son giriş', 'Durum'], v.uyeler.map((u) => {
      const tr = el('tr', { sinif: 'tikla' }, el('td', {}, u.eposta), el('td', {}, u.dogrulandi ? 'Evet' : 'Hayır'), el('td', {}, u.sinirsiz ? 'Sınırsız' : u.kredi), el('td', {}, u.ucretsiz_hak),
        el('td', {}, u.analiz_sayisi), el('td', {}, tarih(u.olusturma)), el('td', {}, tarih(u.son_giris)), el('td', {}, u.engelli ? 'Askıda' : 'Aktif'));
      tr.addEventListener('click', () => dene(() => uyeDetay(u.id)));
      return tr;
    }));
  }
  $('uyeAraBtn').addEventListener('click', () => dene(uyeYukle));
  $('uyeAra').addEventListener('keydown', (e) => { if (e.key === 'Enter') dene(uyeYukle); });

  async function uyeDetay(id) {
    const v = await api(`uye/${id}`);
    const u = v.uye;
    const d = $('uyeDetay'); d.classList.remove('gizli'); d.replaceChildren();
    const miktar = el('input', { type: 'number', placeholder: 'Örn. 20 veya -10' });
    const aciklama = el('input', { maxlength: '120', placeholder: 'Neden (zorunlu)' });
    d.append(
      el('h3', {}, `${u.eposta} · ${u.sinirsiz ? 'Sınırsız kredi' : `${u.kredi} kredi`} · ${u.ucretsiz_hak} ücretsiz hak`),
      el('p', { sinif: 'kucuk' }, `Kayıt: ${tarih(u.olusturma)} · Son giriş: ${tarih(u.son_giris)} · ${u.dogrulandi ? 'E-posta doğrulandı' : 'E-posta doğrulanmadı'}`),
      el('div', { sinif: 'satir' },
        el('label', {}, 'Kredi ekle / düş', miktar),
        el('label', {}, 'Açıklama', aciklama),
        el('button', { tikla: () => dene(async () => {
          const m = Number(miktar.value);
          if (!Number.isInteger(m) || m === 0) throw new Error('Sıfırdan farklı tam sayı girin.');
          if (!confirm(`${u.eposta} hesabına ${m > 0 ? '+' : ''}${m} kredi uygulansın mı?`)) return;
          await api(`uye/${id}/kredi`, { miktar: m, aciklama: aciklama.value });
          mesaj('Kredi güncellendi.'); await uyeDetay(id);
        }) }, 'Uygula'),
        el('button', { sinif: u.sinirsiz ? 'kirmizi' : 'yesil', tikla: () => dene(async () => {
          if (!confirm(u.sinirsiz ? 'Sınırsız kredi kapatılsın mı? Üye normal kredisiyle devam eder.' : `${u.eposta} için sınırsız kredi açılsın mı? Kredi düşmeden istediği kadar analiz yapabilir.`)) return;
          await api(`uye/${id}/sinirsiz`, { sinirsiz: !u.sinirsiz });
          mesaj(u.sinirsiz ? 'Sınırsız kredi kapatıldı.' : 'Sınırsız kredi açıldı.'); await uyeDetay(id);
        }) }, u.sinirsiz ? 'Sınırsız krediyi kapat' : 'Sınırsız kredi ver'),
        el('button', { sinif: u.engelli ? 'yesil' : 'kirmizi', tikla: () => dene(async () => {
          if (!confirm(u.engelli ? 'Hesap yeniden açılsın mı?' : 'Hesap askıya alınsın mı? Tüm cihazlardan çıkış yapılır.')) return;
          await api(`uye/${id}/engel`, { engelli: !u.engelli });
          mesaj('Durum güncellendi.'); await uyeDetay(id);
        }) }, u.engelli ? 'Hesabı aç' : 'Askıya al'),
      ),
      el('h3', {}, 'Kredi hareketleri'),
    );
    const t1 = el('table'); d.append(el('div', { sinif: 'tablo-kap' }, t1));
    t1.id = 'detayHareket';
    tablo('detayHareket', ['Tarih', 'Miktar', 'Tür', 'Açıklama', 'Bakiye'], v.hareketler.map((h) =>
      el('tr', {}, el('td', {}, tarih(h.zaman)), el('td', {}, h.miktar > 0 ? `+${h.miktar}` : h.miktar), el('td', {}, h.tur), el('td', {}, h.aciklama), el('td', {}, h.bakiye_sonra))));
    d.scrollIntoView({ behavior: 'smooth' });
  }

  async function analizYukle() {
    const v = await api('analizler');
    tablo('analizTablo', ['Tarih', 'Üye', 'Maç', 'Lig', 'Fiyat', 'Durum', 'Kaynak'], v.analizler.map((a) =>
      el('tr', {}, el('td', {}, tarih(a.zaman)), el('td', {}, a.eposta), el('td', {}, `${a.ev} - ${a.deplasman}`), el('td', {}, a.lig),
        el('td', {}, a.fiyat), el('td', { sinif: `durum-${a.durum}`, title: a.hata || '' }, DURUM[a.durum] || a.durum), el('td', {}, a.kaynak || ''))));
    try { const t = await api('tutma'); $('tutmaOzet').textContent = t.toplam ? `Sonucu belli ${t.toplam} analiz: 1/X/2 tahmini ${t.tutan1x2} kez tuttu (%${t.oran1x2}). 2,5 üst/alt ${t.tutanUst}/${t.toplamUst} tuttu (%${t.oranUst}).` : 'Henüz sonucu belli olan analiz yok.'; tablo('tutmaTablo', ['Maç', 'Tahmin', 'Skor', 'Tuttu mu'], (t.son || []).map((s) => el('tr', {}, el('td', {}, `${s.ev} - ${s.deplasman}`), el('td', {}, s.tahmin === 'ev' ? '1' : s.tahmin === 'deplasman' ? '2' : s.tahmin === 'beraberlik' ? 'X' : String(s.tahmin ?? '')), el('td', {}, s.skor || ''), el('td', {}, s.tuttu ? 'Evet' : 'Hayır')))); } catch (e) { $('tutmaOzet').textContent = 'Tutma oranı alınamadı.'; }
  }

  async function ayarYukle() {
    const { ayarlar: a, yzHazir } = await api('ayarlar');
    $('fNormal').value = a.fiyatNormal; $('fOzel').value = a.fiyatOzel; $('fUcretsiz').value = a.ucretsizAnaliz;
    $('paketler').value = a.paketler.map((p) => `${p.tutar}=${p.kredi}`).join('\n');
    $('iban').value = a.iban; $('ibanAd').value = a.ibanAd; $('banka').value = a.banka;
    $('derbi').value = a.derbiTakimlari.join('\n');
    $('ozelLig').value = a.ozelLigler.join('\n');
    $('yzSirasi').value = a.yzSirasi.join(', ');
    $('yzHazir').textContent = yzHazir.join(', ') || 'yok';
    surumGoster();
  }
  async function surumGoster() {
    try {
      const s = await api('surum');
      $('surumDurum').textContent = s.yok ? 'Henüz yayınlanmış sürüm yok.' : `Yayındaki sürüm: ${s.surum} (kod ${s.kod})`;
    } catch (e) { $('surumDurum').textContent = 'Sürüm bilgisi alınamadı.'; }
  }
  $('surumYayinlaBtn').addEventListener('click', () => dene(async () => {
    if (!confirm('GitHub\'daki son sürüm indirilip müşterilere "Yeni sürüm var" olarak gösterilecek. Devam edilsin mi?')) return;
    const b = $('surumYayinlaBtn'); b.disabled = true; $('surumDurum').textContent = 'İndiriliyor, 1-2 dakika sürebilir...';
    try {
      const s = await api('surum-yayinla', { not: $('surumNot').value });
      $('surumDurum').textContent = `Yayınlandı: ${s.surum} (kod ${s.kod}). Müşteriler uygulamayı açınca güncelleme penceresini görecek.`;
    } finally { b.disabled = false; }
  }));
  const ayarla = (anahtar, deger) => api('ayarlar', { anahtar, deger });
  const satirlar = (id) => $(id).value.split('\n').map((s) => s.trim()).filter(Boolean);
  $('fiyatKaydet').addEventListener('click', () => dene(async () => {
    await ayarla('fiyatNormal', Number($('fNormal').value)); await ayarla('fiyatOzel', Number($('fOzel').value));
    await ayarla('ucretsizAnaliz', Number($('fUcretsiz').value));
    mesaj('Fiyatlar kaydedildi.');
  }));
  $('paketKaydet').addEventListener('click', () => dene(async () => {
    const p = satirlar('paketler').map((s) => {
      const m = /^(\d+)\s*=\s*(\d+)$/.exec(s);
      if (!m) throw new Error(`Hatalı satır: "${s}". Biçim: 100=110`);
      return { id: `p${m[1]}`, tutar: Number(m[1]), kredi: Number(m[2]) };
    });
    await ayarla('paketler', p); mesaj('Paketler kaydedildi.');
  }));
  $('ibanKaydet').addEventListener('click', () => dene(async () => {
    await ayarla('iban', $('iban').value); await ayarla('ibanAd', $('ibanAd').value); await ayarla('banka', $('banka').value);
    mesaj('Havale bilgileri kaydedildi.'); await ayarYukle();
  }));
  $('derbiKaydet').addEventListener('click', () => dene(async () => { await ayarla('derbiTakimlari', satirlar('derbi')); mesaj('Derbi takımları kaydedildi.'); }));
  $('ozelLigKaydet').addEventListener('click', () => dene(async () => { await ayarla('ozelLigler', satirlar('ozelLig')); mesaj('Özel ligler kaydedildi.'); }));
  $('yzKaydet').addEventListener('click', () => dene(async () => {
    await ayarla('yzSirasi', $('yzSirasi').value.split(',').map((s) => s.trim()).filter(Boolean)); mesaj('Yapay zeka sırası kaydedildi.');
  }));

  async function kayitYukle() {
    const v = await api('denetim');
    tablo('kayitTablo', ['Tarih', 'İşlem', 'Ayrıntı', 'IP'], v.kayitlar.map((k) =>
      el('tr', {}, el('td', {}, tarih(k.zaman)), el('td', {}, k.islem), el('td', {}, k.detay || ''), el('td', {}, k.ip || ''))));
  }

  // Açılışta: oturum hâlâ geçerliyse doğrudan panel
  api('ozet').then(panelAc).catch(() => girisGoster());
})();
// Anında Ustam tarafından yapılmıştır (https://anindaustam.com.tr)
