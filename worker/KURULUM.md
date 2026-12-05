# Cloudflare Worker kurulumu (ücretsiz, yaklaşık 10 dakika)

Bilgisayara hiçbir şey kurulmaz, her şey tarayıcıdan yapılır.

## 1. Ücretsiz anahtar alın (biri yeter, ikisi daha iyi)
- Gemini: https://aistudio.google.com → Google ile giriş → **Get API key** → **Create API key** → kopyalayın.
- Groq: https://console.groq.com → hesap açın → **API Keys** → **Create API Key** → kopyalayın (bir kez gösterilir).

## 2. Cloudflare hesabı
https://dash.cloudflare.com/sign-up → e-posta ve şifre → e-postanızı onaylayın. Kredi kartı istemez.

## 3. Worker oluşturun
1. Sol menü **Workers & Pages** (Compute altında) → **Create** → **Start with Hello World**.
2. Ad: `aninda-mac-analizi` → **Deploy**.
3. **Edit code** → soldaki dosyanın tamamını silin → bu klasördeki `worker.js` içeriğini yapıştırın → **Deploy**.

## 4. Anahtarları gizli olarak ekleyin
Worker sayfası → **Settings** → **Variables and Secrets** → **Add**:
- Type: **Secret**, Name: `GEMINI_API_KEY`, Value: Gemini anahtarı
- Type: **Secret**, Name: `GROQ_API_KEY`, Value: Groq anahtarı

**Deploy** deyin. Anahtarları başka hiçbir yere (uygulama, GitHub, sohbet) yazmayın.

## 5. Adresi uygulamaya bağlayın
Worker adresi şuna benzer: `https://aninda-mac-analizi.HESAPADI.workers.dev`
- Tarayıcıda açınca "aktif ve çalışıyor" yazmalı.
- Uygulamada **Ayarlar → Ücretsiz → Sunucu adresi** alanına yapıştırıp **Kaydet**.

Herkesin uygulamasında hazır gelsin isterseniz: GitHub reposu → **Settings → Secrets and variables → Actions → Variables → New repository variable**, ad `WORKER_URL`, değer Worker adresi. Sonra **Actions → Derle → Run workflow**.

## Bilmeniz gerekenler
- Worker adresini bilen herkes ücretsiz kotanızı kullanabilir. Dakikada 6 istek sınırı vardır ama kesin koruma değildir. Ücretli (kartlı) anahtar koymayın.
- Worker yoksa ya da kota dolarsa uygulama kendiliğinden anahtarsız Pollinations servisine geçer.
