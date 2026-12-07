# Anında Maç Analizi sunucusu

Node.js 22 + SQLite (node:sqlite), dış paket yok. Sadece 127.0.0.1:8096 dinler, dışarıya Caddy (HTTPS) ile `mac.anindaustam.com.tr` olarak açılır.

- Kurulum / güncelleme: `sudo bash sunucu/deploy/kurulum.sh`
- Ayarlar ve anahtarlar: `sudo nano /etc/mac-analiz/mac.env`, sonra `sudo systemctl restart mac-analiz`
- Günlükler: `journalctl -u mac-analiz -n 100`
- Testler: `cd sunucu && npm test`
- Yönetici paneli: https://mac.anindaustam.com.tr/yonetim (YONETICI_EPOSTA hesabı + doğrulama uygulaması)
- Veritabanı: /var/lib/mac-analiz/mac.db, günlük yedekler /var/lib/mac-analiz/yedek/ (silinmez)

## Yedekten geri dönüş
1. `sudo systemctl stop mac-analiz`
2. `sudo cp /var/lib/mac-analiz/mac.db /var/lib/mac-analiz/mac.db.bozuk-$(date +%F)` (mevcut hali sakla)
3. `sudo cp /var/lib/mac-analiz/yedek/mac-GUN.db /var/lib/mac-analiz/mac.db && sudo chown mac-analiz: /var/lib/mac-analiz/mac.db`
4. `sudo systemctl start mac-analiz`

## Telefon kaybolursa (yönetici iki adımlı doğrulamayı sıfırlama)
`sudo -u mac-analiz sqlite3 /var/lib/mac-analiz/mac.db "UPDATE kullanicilar SET totp_acik=0, totp_gizli=NULL WHERE eposta='anindaustam@gmail.com'"`
Sonraki girişte e-posta kodu ile yeniden kurulur.

Anında Ustam tarafından yapılmıştır — https://anindaustam.com.tr

## Basketbol, tenis ve at yarışı (sürüm 4.1)
- Basketbol: NBA, WNBA, NCAA (ESPN; bahis oranı, derece, sakatlar, son 5 maç) ve Türkiye Basketbol Süper Ligi, EuroLeague, EuroCup (TheSportsDB; son 5 maç).
- Tenis: ATP ve WTA tekler (ESPN; sıralama, turnuvadaki önceki maçlar). Ücretsiz kaynakta oran yok.
- At yarışı: TJK'nın sitesinde herkese açık "CSV Program" dosyası, Türkiye hipodromları. AGF yüzdesi bahis oranı gibi kullanılır. Kapatmak için ortam dosyasına `AT_YARISI=0`.
- Uç nokta: `GET /api/sporlar/maclar?spor=basketbol|tenis|at` (giriş gerekli). Analizde `mac.spor` gönderilir; verilmezse futbol sayılır (eski uygulamalar etkilenmez).
- Korner, faul, ilk 11 ve favori bildirimi yalnız futbolda.
