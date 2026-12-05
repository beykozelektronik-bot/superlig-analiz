# Süper Lig Maç Analizi (Flutter, Android + Windows)

Arayüz tamamen Türkçe. Paket adı: superlig_analiz. Null-safe Dart 3, Material 3. Yalnızca şu paketler:
http, flutter_secure_storage, shared_preferences. Başka paket yok (intl yok).

## Dosyalar ve sözleşme

### lib/models.dart (saf Dart)
- class Team { final String id, name; final String? logo; const Team({required this.id, required this.name, this.logo}); }
- class Match { final String id, source; final DateTime date; final Team home, away; const Match({required ...}); } source: 'espn' | 'sportsdb'
- class Analysis { final String id, title, provider, text; final Map<String,dynamic> result; final DateTime createdAt; const Analysis({required ...}); Map<String,dynamic> toJson(); factory Analysis.fromJson(Map<String,dynamic>); }
  title = "Ev - Deplasman", text = ham AI yanıtı, result = ayrıştırılmış JSON.

### lib/data/espn_source.dart  (anahtarsız, birincil)
class EspnSource { EspnSource([http.Client? client]); Future<List<Match>> upcoming({DateTime? now}); Future<Map<String,dynamic>> matchData(Match m); }
- Taban: https://site.api.espn.com/apis/site/v2/sports/soccer/tur.1
- Fikstür: /scoreboard?dates=YYYYMM (YALNIZCA aylık biçim çalışıyor, tarih aralığı 400 döner, limit parametresi verme). Bu ay + sonraki ay. events[].id, .date (ISO UTC), .status.type.completed, .competitions[0].competitors[] {homeAway:'home'|'away', team:{id,displayName,logo}, score, linescores:[{displayValue}] (ilk eleman ilk yarı golü)}
- upcoming: completed==false ve tarihi now-3 saatten sonra olanlar, tarihe göre sıralı.
- Takım geçmişi: /teams/{id}/schedule ve /teams/{id}/schedule?season=(yıl) ; events[] içinde competitions[0].competitors[].score bir nesne {value, displayValue} olabilir ya da string; ikisini de işle. Tamamlanma: competitions[0].status.type.completed.
- Maç detayı: /summary?event={id} ; boxscore.teams[] {team:{id,displayName}, statistics:[{name,displayValue}]} içinde foulsCommitted, wonCorners, yellowCards, redCards; header.competitions[0].competitors[] {homeAway, score, linescores, team:{id}}
- season yılı = ay>=7 ? yıl : yıl-1. H2H için bu sezon ve önceki 3 sezonun ev sahibi takım programı taranır.
- matchData dönüşü (Map, JSON'a çevrilebilir):
  {'evSahibi': {ad, sonMaclar:[{tarih,evMi,rakip,attigi,yedigi,ilkYariAttigi,ilkYariYedigi,korner,faul,sari,kirmizi}] (en fazla 8, yeniden eskiye), icSahaFormu:{oynanan,galibiyet,beraberlik,maglubiyet,attigi,yedigi}, deplasmanFormu:{...}, ortalamaKorner, ortalamaFaul, sonMactaKirmiziKartSayisi},
   'deplasman': {aynı yapı}, 'aralarindakiMaclar': [{tarih,ev,deplasman,evGol,depGol}] (en fazla 6),
   'tac': 'veri yok', 'sakatCezali': 'Kaynakta sakatlık verisi yok; yalnızca son maçtaki kırmızı kartlar cezalı ipucudur'}
- Her alt istek hata verirse o alan atlanır, tüm analiz düşmez. İlk yarı/istatistik için son 8 maçın summary'si paralel (Future.wait) çekilir.
- Zaman aşımı 20 sn. Yanıt utf8.decode(response.bodyBytes) ile okunur. HTTP 200 değilse Exception.

### lib/data/sportsdb_source.dart  (yedek)
class SportsDbSource { SportsDbSource([http.Client? client]); Future<List<Match>> upcoming(); Future<Map<String,dynamic>> matchData(Match m); }
- https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4339 -> events[] {idEvent, strTimestamp (UTC, 'Z' yok), idHomeTeam, idAwayTeam, strHomeTeam, strAwayTeam, strHomeTeamBadge, strAwayTeamBadge}
- matchData: eventslast.php?id={takimId} -> results[] {dateEvent,idHomeTeam,strHomeTeam,strAwayTeam,intHomeScore,intAwayScore}; aynı üst yapı ('evSahibi':{ad,sonMaclar}, 'deplasman', 'aralarindakiMaclar', 'tac':'veri yok', 'sakatCezali':'veri yok').

### lib/data/repository.dart
class Repository { Repository({EspnSource? espn, SportsDbSource? backup}); Future<List<Match>> upcoming(); Future<Map<String,dynamic>> matchData(Match m); }
- upcoming: ESPN dene; hata verirse ya da boşsa SportsDB. İkisi de hata verirse Exception.
- matchData: m.source'a göre ilgili kaynak. ESPN maçında detay tamamen başarısızsa (sonMaclar iki takımda da boş) takım adı eşleşmesi yapmadan, boş veriyle devam edilir ve Map'e 'uyari' eklenir.
- matchData sonucuna 'kaynak' alanı eklenir.

### lib/ai/prompt.dart (saf Dart)
const String systemPrompt; String buildUserPrompt(Match m, Map<String,dynamic> data); Map<String,dynamic> parseResult(String raw);
- AI yalnızca JSON döndürür, Türkçe. Şema:
  {"macSonucu":{"ev":int,"beraberlik":int,"deplasman":int},
   "ilkYari":{"ev":int,"beraberlik":int,"deplasman":int}, "ikinciYari":{"ev":int,"beraberlik":int,"deplasman":int},
   "toplamGol":{"ust15":int,"ust25":int,"ust35":int}, "skorTahmini":"2-1", "kgVar":int,
   "korner":"8-11", "tac":"38-46", "faul":"22-28", "yorum":"...", "guven":"Düşük|Orta|Yüksek", "veriNotu":"..."}
  Yüzdeler 0-100 tam sayı. Veri olmayan alanlar (taç, sakatlık) için genel tahmin yapıldığı veriNotu'nda belirtilir; oyuncu adı/sakatlık UYDURULMAZ.
- parseResult: ```json çitlerini ve çevre metni temizler (ilk '{' - son '}'), macSonucu yoksa FormatException. Yüzdeler string/double gelse de int'e çevirir, 0-100'e kırpar. 3'lü gruplar toplamı 100 olacak şekilde normalize edilir.

### lib/ai/ai_client.dart
enum AiProvider { gemini, groq, claude, openai } ; extension: String get label; String get defaultModel; bool get isFree;
 modeller: gemini 'gemini-flash-latest', groq 'llama-3.3-70b-versatile', claude 'claude-sonnet-5-5', openai 'gpt-5-mini'
class AiClient { AiClient([http.Client? client]); Future<String> complete({required AiProvider provider, required String apiKey, required String model, required String system, required String user}); }
- gemini: POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent, başlık x-goog-api-key (anahtar URL'ye KONMAZ), systemInstruction, contents, generationConfig.responseMimeType 'application/json'
- groq: https://api.groq.com/openai/v1/chat/completions ; openai: https://api.openai.com/v1/chat/completions ; Bearer. temperature GÖNDERME.
- claude: https://api.anthropic.com/v1/messages ; x-api-key, anthropic-version: 2023-06-01 ; max_tokens 8000 ; yanıt content[] içinden type=='text' olanların text'i birleştirilir.
- Hata: class AiException implements Exception { final String message; toString()=>message } ; 401/403 'API anahtarı geçersiz', 429 'Kota doldu', 404 'Model bulunamadı, Ayarlar'dan model adını değiştirin'. Hata mesajında anahtar yok. Zaman aşımı 90 sn.

### lib/storage.dart
class AppStorage { static final AppStorage instance; 
 Future<String?> apiKey(AiProvider p); Future<void> setApiKey(AiProvider p, String v) (boşsa sil) — flutter_secure_storage;
 Future<AiProvider> provider(); Future<void> setProvider(AiProvider p);
 Future<String> model(AiProvider p) (kayıt yoksa defaultModel); Future<void> setModel(AiProvider p, String v);
 Future<ThemeMode> themeMode(); Future<void> setThemeMode(ThemeMode m);
 Future<List<Analysis>> history() (yeniden eskiye); Future<void> addAnalysis(Analysis a) (en fazla 100); Future<void> deleteAnalysis(String id); }
 Anahtar dışındakiler shared_preferences. Bozuk geçmiş kaydı atlanır.

### lib/theme.dart
const Color kPrimary = Color(0xFF0B6E4F), kSecondary = Color(0xFFF2A900), kBackgroundLight = Color(0xFFF5F7F6), kBackgroundDark = Color(0xFF0F1512);
ThemeData buildTheme(Brightness b);

### lib/widgets/footer.dart
class AppFooter extends StatelessWidget : küçük ortalanmış yazı "Anında Yazılım tarafından yapılmıştır" ve altında seçilebilir metin "https://anindaustam.com.tr" (SelectableText). SafeArea(top:false) içinde.

### lib/main.dart
void main() ; class SuperLigApp extends StatefulWidget; static final ValueNotifier<ThemeMode> themeNotifier; açılışta AppStorage'dan tema okunur; MaterialApp(home: const HomeScreen()), debug bandı kapalı.

### lib/screens/home.dart
class HomeScreen : açılışta Repository().upcoming(); yükleniyor/hata+Tekrar dene/liste; yenile düğmesi. Maçlar kart: takımlar, logo (hata verirse ikon), tarih yerel saat "06.12.2026 13:30". Kart seçilince vurgulanır; altta "Analiz Et" FilledButton (seçim yoksa pasif) -> AnalysisScreen(match: m). AppBar: Geçmiş ve Ayarlar düğmeleri. bottomNavigationBar: buton + AppFooter (Column mainAxisSize.min). Geniş ekranda içerik en fazla 720 px.

### lib/screens/analysis.dart
class AnalysisScreen extends StatefulWidget { final Match? match; final Analysis? saved; const AnalysisScreen({super.key, this.match, this.saved}); }
- saved varsa doğrudan gösterir. Yoksa: sağlayıcı, anahtar (yoksa "Ayarlar'dan API anahtarı girin" + Ayarlar düğmesi), Repository().matchData, AiClient.complete(system: systemPrompt, user: buildUserPrompt), parseResult, Analysis oluştur, addAnalysis. Aşama yazısı gösterilir. Hata -> Tekrar dene.
- Gösterim: maç sonucu 1/X/2 yüzde çubukları (beraberlik açıkça), ilk yarı, ikinci yarı, 1.5/2.5/3.5 Üst ve Alt (alt=100-üst), skor tahmini, KG Var/Yok, korner, taç ("tahmin" etiketiyle), faul, yorum, güven, veri notu, kullanılan AI, en altta "Bu tahminler bilgi amaçlıdır, bahis tavsiyesi değildir." + AppFooter. En fazla 720 px.

### lib/screens/settings.dart
class SettingsScreen : sağlayıcı seçimi (Ücretsiz: Gemini, Groq / Ücretli: Claude, OpenAI), seçili sağlayıcı için gizli API anahtarı alanı (göster/gizle), model adı alanı, Kaydet; anahtarın nereden alınacağı metni (aistudio.google.com, console.groq.com, console.anthropic.com, platform.openai.com); tema seçimi Sistem/Açık/Koyu (SuperLigApp.themeNotifier güncellenir ve kaydedilir). AppFooter.

### lib/screens/history.dart
class HistoryScreen : kayıtlı analiz listesi, dokununca AnalysisScreen(saved: a), silme düğmesi, boşsa bilgi yazısı. AppFooter.
