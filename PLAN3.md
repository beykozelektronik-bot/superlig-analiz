# Sürüm 3 değişiklikleri (önceki planlarla çelişirse BU geçerli)

- Uygulama adı: "Anında Maç Analizi" (uygulama başlığı, ana ekran AppBar, analiz ekranı yedek başlığı, Android etiketi, Windows pencere adı, Worker durum yazısı, README).
- Dosya adları: aninda-mac-analizi.apk, aninda-mac-analizi-windows.zip, AnindaMacAnalizi.exe. Cloudflare Worker adı: aninda-mac-analizi.
- Dart paket adı superlig_analiz ve Android uygulama kimliği DEĞİŞMEZ.
- Alt yazı: "Anında Ustam tarafından yapılmıştır". Logoya dokununca https://anindaustam.com.tr açılır (mevcut davranış korunur).
- Yalnız istenen satırlar değişir; başka hiçbir kod, boşluk veya davranış değişmez. Dosya sonuna imza/yorum satırı EKLENMEZ.
- GitHub Actions içinde hiçbir yayın dosyası silinmez (gh release delete-asset satırları kaldırılır).
- Windows pencere adı C++ içinde L"Anında Maç Analizi" olarak yazılır.
