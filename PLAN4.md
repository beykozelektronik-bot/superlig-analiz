# Sürüm 4 planı (önceki planlarla çelişirse BU geçerli)

Amaç: tahminler gerçek veriye dayansın, 5 yapay zeka ortak karar versin, tutma oranı izlensin,
favoriler + otomatik analiz + bildirim, uygulama içi güncelleme. Her şey ÜCRETSİZ kalır.
Sunucu: Node 22, yalnız yerleşik modüller (node:sqlite, fetch). ESM (import/export). Yeni npm paketi YOK.
Tüm metinler Türkçe. Hiçbir dosya silinmez. Anahtar/şifre asla günlüğe yazılmaz.

## Sunucu yeni dosyaları (sunucu/src/)

### oranlar.js (saf fonksiyonlar, ağ yok)
- `amerikanOlasilik(oran)` -> 0..1. "+310" / "-110" / 310 / -110 kabul. Geçersizse null.
  pozitif: 100/(o+100); negatif: -o/(-o+100).
- `ucluOlasilik({ev, ber, dep})` (amerikan oranlar) -> {ev, beraberlik, deplasman} tam sayı yüzde, toplam TAM 100,
  bahisçi payı (marj) oransal olarak temizlenir. Biri geçersizse null.
- `poissonGol(cizgi, ustOrani?, altOrani?)`: toplam gol beklentisi λ bulunur. Alt/üst oranları varsa marjsız
  P(üst cizgi) hesaplanır ve P(toplam > cizgi | Poisson λ) bu değere eşit olacak λ ikili aramayla bulunur;
  yoksa λ = cizgi + 0.1. Dönüş: {lambda, ust15, ust25, ust35} tam sayı yüzde.
- `kgVarYuzde(lambda, evPay)`: evPay = ev gol payı 0..1 (ev ve dep olasılıklarından: 0.5 + (ev-dep)/200 sınırlı 0.25..0.75).
  λev=lambda*evPay, λdep=lambda*(1-evPay); (1-e^-λev)(1-e^-λdep) -> tam sayı yüzde.
- `oranlardanTahmin(oranBilgisi)` oranBilgisi = {ev, ber, dep, cizgi, ust, alt} (espnSunucu.js biçimi) ->
  {macSonucu, toplamGol:{ust15,ust25,ust35}, kgVar, lambda} ya da 1X2 yoksa null.

### espnSunucu.js
- `espnKur({cagir=fetch, simdi=Date.now, log=console})` -> `{ ozet(ligSlug, macId) }`.
- `ozet` https://site.api.espn.com/apis/site/v2/sports/soccer/{ligSlug}/summary?event={macId} getirir (15 sn zaman aşımı,
  önbellek: maç 'pre' ise 10 dk, 'in' ise 2 dk, 'post' ise 24 saat; en çok 500 kayıt). ligSlug /^[a-z0-9._-]{1,40}$/,
  macId /^\d{1,12}$/ değilse null döner (istek yapılmaz). Hata olursa null.
- Dönüş nesnesi:
  ```
  { durum: 'pre'|'in'|'post', baslangic: ISO tarih, ev: 'Ad', dep: 'Ad',
    oranlar: { ev:'+310', ber:'+255', dep:'-110', cizgi:2.5, ust:'-120', alt:'+100', saglayici:'DraftKings' } | null,
    ilk11: { ev:['Oyuncu',...11], dep:[...11] } | null,      // rosters[].roster[] içinde starter=true olanlar; iki takımda da 11 yoksa null
    puanDurumu: [{sira, takim, puan, oynanan, averaj}] (en çok 24) | [],
    son5: { ev:[{rakip, skor, sonuc:'G'|'B'|'M'}], dep:[...] },   // lastFiveGames
    sonuc: { skor:'2-1', ilkYari:'1-0', ikinciYari:'1-1', golcular:[{oyuncu, dakika, takim:'ev'|'dep'}],
             korner:{ev, dep}, sariKart:{ev,dep}, kirmiziKart:{ev,dep}, sut:{ev,dep}, topaSahip:{ev,dep} } | null  // yalnız 'post' ve 'in'
  }
  ```
  Oran alanları: summary.pickcenter[0] veya summary.odds[0] içinde moneyline.home/draw/away.close.odds (yoksa .open.odds),
  overUnder (çizgi), total.over/under.close.odds. Bulunamayan alan null; hiç 1X2 yoksa oranlar=null.
  İlk yarı skoru: header.competitions[0].competitors[].linescores[0].displayValue; ikinci yarı = skor - ilk yarı.
  Golcüler: keyEvents içinde type.text 'Goal' içerenler (participants[0].athlete.displayName, clock.displayValue).
  Korner/kart/şut/topa sahip olma: boxscore.teams[].statistics (name: wonCorners, yellowCards, redCards, totalShots, possessionPct).

### ortakKarar.js
- `ortakKararKur({ yz, log })` -> `{ analizEt(mac, veri) }`. yz = yz.js içindeki yzKur() sonucu (tekAnaliz ve adaylar kullanır).
- 5 farklı yapay zekadan (yz.adaylar() listesindeki [saglayici, model] çiftleri, sırayla) aynı veriyle ayrı ayrı analiz ister:
  önce ilk 5 aday paralel denenir; başarısız olanın yerine sıradaki aday denenir; 5 başarılı yanıt ya da adaylar bitene
  ya da toplam 100 sn dolana kadar. En az 1 yanıt yoksa Error('Yapay zeka servislerinden geçerli yanıt alınamadı.').
- Her yanıtın 1X2 seçimi: macSonucu içindeki en büyük alan ('1','X','2').
- Birleştirme: çoğunluk seçimi, `hemfikir` = o seçimi yapan sayı, `toplam` = yanıt sayısı. Yüzde alanları yanıtların ortalaması.
  skorTahmini, korner, tac, faul: çoğunluk seçimini yapanlardan ilkinin değeri. yorum: çoğunluktan ilk yanıtın yorumu.
- Bahis oranı varsa (veri.bahisOranlari, oranlar.js -> oranlardanTahmin): macSonucu, toplamGol, kgVar ORANDAN gelir
  (yapay zeka ortalaması %30, oran %70 ağırlık; sonuç tam sayı, üçlü toplam 100).
- `guven`: oran yok ya da toplam < 3 -> 'Düşük'; oran var ve hemfikir >= 4 ve veri.ilk11 var -> 'Yüksek'; diğer -> 'Orta'.
- Dönüş: `{ sonuc, kaynak }`. sonuc = yz.js sonucCoz biçimi + şu ek alanlar:
  `ortak: { toplam, hemfikir, secim:'1'|'X'|'2', servisler:['gemini', 'openrouter:...'] }`,
  `oranKaynakli: true|false`, `kadroAciklandi: true|false`,
  `uyari: 'Bu tahmin kesin değildir. İstatistik ve bahis oranlarına dayanan bir olasılık hesabıdır.'`.
  kaynak = 'ortak-' + toplam (örn. 'ortak-5').

### takip.js
- `takipKur({ db, espn, simdi, log })` tablo oluşturur (CREATE TABLE IF NOT EXISTS):
  - `analiz_sonuc(analiz_id INTEGER PRIMARY KEY, skor TEXT, tahmin_1x2 TEXT, gercek_1x2 TEXT, tuttu_1x2 INTEGER,
     tahmin_ust25 INTEGER, tuttu_ust25 INTEGER, kontrol INTEGER)`
  - `favoriler(id INTEGER PRIMARY KEY, kullanici_id INTEGER NOT NULL, mac_id TEXT NOT NULL, lig_slug TEXT, mac TEXT NOT NULL,
     baslangic INTEGER, durum TEXT NOT NULL DEFAULT 'bekliyor', analiz_id INTEGER, hata TEXT, ozet TEXT,
     okundu INTEGER NOT NULL DEFAULT 0, olusturma INTEGER NOT NULL, UNIQUE(kullanici_id, mac_id))`
     durum: 'bekliyor' | 'analiz-ediliyor' | 'hazir' | 'kredi-yetersiz' | 'hata' | 'bitti'.
  - Ayrıca `analizler` tablosuna dokunmaz; maç başlangıcı için `analiz_mac(analiz_id PRIMARY KEY, lig_slug, mac_id, baslangic)` tutar.
- `analizKaydet(analizId, mac)`: analiz_mac satırı (mac.ligSlug, mac.id, Date.parse(mac.tarih)).
- `sonuclariKontrol()`: başlangıcından 2.5 saat geçmiş ve analiz_sonuc kaydı olmayan analizler (en çok 30) için espn.ozet;
  durum 'post' ise analizler.sonuc JSON'undan tahmin_1x2 (en büyük yüzde) ve toplamGol.ust25 >= 50 alınır, gerçek ile
  karşılaştırılır, kaydedilir. 7 günü geçen ve hâlâ sonuç yoksa skor='yok' ile kapatılır (istatistiğe girmez).
- `tutmaOrani({gun=30})` -> `{ toplam, tutan1x2, oran1x2, toplamUst, tutanUst, oranUst, son:[{ev,deplasman,tarih,tahmin,skor,tuttu}] (son 20) }`.
- Favori fonksiyonları: `favoriEkle(kullaniciId, mac)` (en çok 30 açık favori), `favoriSil(kullaniciId, id)`
  (durum 'bitti' olmayan; satırı silmek yerine durum='kaldirildi' yapar), `favoriler(kullaniciId)` -> liste
  [{id, mac, durum, analiz (analizler.sonuc JSON ya da null), ozet (JSON ya da null), okundu, baslangic}] ('kaldirildi' hariç),
  `okunduYap(kullaniciId, id)`.
- `favorileriIsle(analizYap)`: 'bekliyor' favoriler için: başlangıca 90 dk'dan az kaldıysa espn.ozet; ilk11 varsa YA DA
  başlangıca 20 dk'dan az kaldıysa `await analizYap(kullaniciId, mac, veri)` çağrılır (veri = espnVeri(ozet)) ->
  {analizId} veya Error(kod:'kredi') ; durum 'hazir'/'kredi-yetersiz'/'hata', okundu=0. Maç bitince ('post') ozet.sonuc
  JSON olarak `ozet` alanına yazılır, durum 'bitti', okundu=0. Başlangıcından 4 gün geçmiş 'bitti' olmayan favori durum='bitti'.
- `espnVeri(ozet)` -> yapay zekaya gidecek veri: {bahisOranlari, ilk11, puanDurumu, son5}.

### guncelleme.js
- `guncellemeKur({ dizin, log })`: dizin = SURUM_DIZINI (varsayılan /var/lib/mac-analiz/surumler).
- `surumBilgisi(platform)`: dizin/surum.json okur: {"android":{"surum":"4.0.0","kod":4,"dosya":"aninda-mac-analizi.apk",
  "sha256":"...","notlar":"..."},"windows":{...}}; platform yoksa null.
- `dosyaGonder(res, ad)`: yalnız /^[a-z0-9.-]{1,80}\.(apk|zip)$/ adlar, dizin içinden akışla gönderir, Content-Type
  application/vnd.android.package-archive veya application/zip, Content-Disposition attachment. Yoksa 404.

### Rotalar (uygulama.js'ye Claude ekler)
- GET  /api/surum?platform=android|windows -> {surum, kod, adres:'https://mac.anindaustam.com.tr/indir/<dosya>', sha256, notlar} | {yok:true}
- GET  /indir/<dosya>
- GET  /api/favoriler  (giriş gerekli) -> {favoriler:[...]}
- POST /api/favoriler {mac} -> {favori}
- POST /api/favoriler/sil {id}, POST /api/favoriler/okundu {id}
- GET  /api/yonetim/tutma -> tutmaOrani()

## Mevcut dosya değişiklikleri
- yz.js: sistem istemindeki örnek SAYILAR kaldırılır (yer tutucu), "verilen bahis oranlarını ve ilk 11'i dikkate al" kuralı,
  `tekAnaliz(ad, model, mac, veri)` ve `adaylar()` dışa açılır; 404/429/503 alan model için yedek model listesi.
  OpenRouter ücretsiz modelleri /api/v1/models listesinden (fiyatı 0, id ':free' ile biten) dinamik seçilir (6 saat önbellek).
- uygulama.js (Claude): analiz -> ortakKarar; veri ESPN ile zenginleştirilir; analiz kaydı takip'e bildirilir; yeni rotalar;
  arka plan döngüsü server.js'de 10 dk'da bir.

## Uygulama (Flutter, lib/)
- sürüm 4.0.0+4. Yeni paketler: flutter_local_notifications, workmanager, open_filex, path_provider, crypto.
- lib/guncelleme.dart: açılışta /api/surum; yeni sürüm varsa "Yeni sürüm var" penceresi, "Güncelle" ile indirir,
  SHA-256 kontrol; Android: APK'yı açar (kurulum ekranı); Windows: zip'i geçici klasöre açar, uygulama kapanınca dosyaları
  kopyalayıp yeniden başlatan .bat çalıştırır.
- lib/screens/favorites.dart: "Favorilerim": durum rozetleri, hazır analiz, bitmiş maç özeti (skor, İY/İY2, golcüler, korner, kart).
- lib/bildirim.dart: Android'de 15 dk'da bir arka planda /api/favoriler, okundu=0 ve durum hazir/bitti olanlar için yerel
  bildirim ("X - Y ilk 11'i açıklandı, analiziniz hazır"). Firebase YOK.
- Analiz ekranı: "5 yapay zekadan 4'ü aynı fikirde", "Bu tahmin kesin değildir" uyarısı, kadro açıklanmadıysa
  "Kadrolar henüz açıklanmadı, daha doğru analiz için maça 1 saat kala tekrar deneyin".
- Ana ekran: maç satırında yıldız (favori), üstte "Favorilerim" düğmesi.
- Android imzası sabit anahtarla (GitHub secret ANDROID_KEYSTORE) yapılır; yoksa debug.

## Uygulama sözleşmesi (Dart)
- lib/api/sunucu.dart SunucuApi'ye eklenir (mevcut _istek ile; GET için govde null):
  `Future<List<Favori>> favoriler()` (GET /api/favoriler), `Future<Favori> favoriEkle(Match m)` (POST /api/favoriler {mac: macBilgisi(m)}),
  `Future<void> favoriSil(int id)`, `Future<void> favoriOkundu(int id)`, `Future<SurumBilgisi?> surum(String platform)` (GET /api/surum?platform=..; {yok:true} ise null).
  `class Favori { int id; Map<String,dynamic> mac; String durum; Map<String,dynamic>? analiz; Map<String,dynamic>? ozet; bool okundu; DateTime? baslangic; String? hata }`
  (baslangic sunucuda milisaniye). `class SurumBilgisi { String surum; int kod; String adres; String sha256; String notlar; }`
- Favori.mac alanları: id, ev, deplasman, ligSlug, lig, tarih, asama.
- Favori.durum metinleri: bekliyor -> "Kadro bekleniyor", analiz-ediliyor -> "Analiz ediliyor", hazir -> "Analiz hazır",
  kredi-yetersiz -> "Kredi yetersiz", hata -> "Analiz yapılamadı", bitti -> "Maç bitti".
- Analiz sonucu ek alanları: ortak{toplam,hemfikir,secim,servisler}, oranKaynakli, kadroAciklandi, uyari.
- Renkler: lib/theme.dart sabitleri kBackground, kSurface, kBrand (lacivert), kAccent (turuncu), kText, kTextSecondary, kSuccess.

### surumYayinla.js (panelden "Yeni sürümü yayınla")
- `surumYayinlaKur({ dizin = '/var/lib/mac-analiz/surumler', cagir = fetch, log = console, simdi = Date.now })` -> `{ yayinla(not), durum() }`.
- `yayinla(not)`: aynı anda tek çalışma (çalışıyorsa Error('Yayınlama zaten sürüyor.')).
  1) https://raw.githubusercontent.com/beykozelektronik-bot/superlig-analiz/main/pubspec.yaml -> /^version:\s*(\d+\.\d+\.\d+)\+(\d+)/m ile surum, kod.
  2) Dosyalar: aninda-mac-analizi.apk ve aninda-mac-analizi-windows.zip,
     https://github.com/beykozelektronik-bot/superlig-analiz/releases/download/son/<dosya> (yönlendirme izlenir, 10 dk zaman aşımı).
     İçerik ArrayBuffer -> Buffer; ilk iki bayt 'PK' değilse veya 1_000_000 bayttan küçükse Error (hiçbir dosya değişmez).
  3) dizin yoksa mkdirSync(recursive). Eski dosya varsa dizin/yedek/<ad-uzantısız>-<YYYYMMDD-HHMMSS>.<uzantı> olarak copyFileSync (silme yok).
     Yeni dosya önce <ad>.yeni yazılır, renameSync ile yerine konur. sha256 (node:crypto).
  4) surum.json: {"android":{surum,kod,dosya,sha256,notlar},"windows":{...}} önce surum.json.yeni, sonra rename.
  5) Dönüş { surum, kod, android: {boyut, sha256}, windows: {boyut, sha256} }.
  Not boşsa 'Yeni sürüm hazır.'; 500 karakterle sınırlı.
- `durum()`: surum.json okunur -> {surum, kod, android: bool, windows: bool} ya da { yok: true }.
