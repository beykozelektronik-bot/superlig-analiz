# Sürüm 2 sözleşmesi (PLAN.md ile çelişirse BU geçerli)

Uygulama adı "Maç Analizi". Eski firma ibaresi ve "Süper Lig Analiz" metni HİÇBİR yerde geçmez. Paket adı superlig_analiz aynı kalır.
Paketler: http, flutter_secure_storage, shared_preferences, url_launcher. Başka paket yok.

## Renkler (yalnızca koyu tema; açık tema ve tema seçimi KALDIRILDI)
lib/theme.dart: kBackground 0xFF0B1628, kSurface 0xFF13213D (üst bar, kart, panel), kBrand 0xFF1B3A6B (kenarlık, ikon zemini),
kAccent 0xFFF7841E (ana buton, seçili öğe), kAccentPressed 0xFFD96F12, kText beyaz, kTextSecondary 0xFFA9B8D0,
kSuccess 0xFF2ECC71, kWarning = kAccent, kDanger 0xFFE53935. ThemeData buildTheme(). Color probColor(int yuzde): >=50 kSuccess, >=30 kWarning, değilse kDanger.
Butonlar 12px yuvarlak; FilledButton basılıyken kAccentPressed. Kart kenarlığı kBrand. Material 3, cardTheme CardThemeData.

## Alt bilgi ve açılış
lib/widgets/footer.dart: AppFooter: beyaz (#FFFFFF) 16px yuvarlak kart içinde Image.asset('assets/anindaustam-logo.png', height: 36); kart altında küçük yazı "Anında Ustam tarafından yapıldı". Karta dokununca url_launcher ile https://anindaustam.com.tr (LaunchMode.externalApplication). SafeArea(top:false), Column(mainAxisSize.min). Her ekranın EN ALTINDA bulunur.
lib/screens/splash.dart: SplashScreen: kBackground zemin, ortada beyaz 16px yuvarlak kart içinde logo (genişlik en fazla 320); 1500 ms sonra HomeScreen'e pushReplacement (Timer, dispose'ta iptal).
lib/main.dart: SuperLigApp StatelessWidget, title 'Maç Analizi', theme: buildTheme(), home: SplashScreen().

## Modeller (lib/models.dart)
Team, Analysis aynı. Match'e yeni alanlar: final String leagueSlug, leagueName; final String? leagueLogo; (leagueSlug varsayılan '', leagueName varsayılan '').
class League { final String slug, name, id; final String? logo; final String source; // 'espn' | 'sportsdb'
 const League({required this.slug, required this.name, this.id='', this.logo, this.source='espn'}); factory League.fromJson(Map<String,dynamic>); Map<String,dynamic> toJson(); String get country; }
country: slug'ın ilk parçasına göre Türkçe ülke adı (tur Türkiye, eng İngiltere, esp İspanya, ita İtalya, ger Almanya, fra Fransa, ned Hollanda, por Portekiz, ... ); uefa/fifa/conmebol/caf/afc/concacaf/aff/club/global/friendly/nonfifa/campeones -> 'Uluslararası'. String? get flagUrl: https://flagcdn.com/w40/{iso2}.png (eng gb-eng, sco gb-sct, ksa sa, rsa za), uluslararası için null.

## Lig listesi
assets/leagues.json: [{id,slug,name,logo}] (ESPN, 220 lig). Ayrıca sportsdb ek ligleri koda sabit: slug 'tur.2' id '4676' 'Türkiye 1. Lig', slug 'tur.3' id '4679' 'Türkiye 2. Lig'.
lib/data/leagues.dart: class LeagueCatalog { static Future<List<League>> load({AssetBundle? bundle}); static const extra (2 ek lig); static const popular = ['tur.1','tur.2','tur.cup','uefa.champions','uefa.europa','uefa.europa.conf','eng.1','esp.1','ita.1','ger.1','fra.1','fifa.world','uefa.euro','uefa.nations','fifa.friendly']; } Türkçe ad eşlemesi popülerler için (ör. 'Süper Lig','Şampiyonlar Ligi','Avrupa Ligi','Konferans Ligi','Dünya Kupası','Avrupa Şampiyonası','Milli Maçlar (Hazırlık)'). Sıralama: popular sırası, sonra ülke+ad.

## Veri
lib/data/espn_source.dart: EspnSource([http.Client? client]);
 Future<List<Match>> today(List<League> catalog, {DateTime? now}) : GET .../soccer/all/scoreboard?dates=YYYYMMDD&limit=1000 . events[].uid içinde "~l:{ligId}~" -> catalog'da id eşleştir (bulunamazsa leagueName 'Diğer', slug 'all'). Yerel tarihi bugün olan maçlar dahil (dün+bugün+yarın sorgulanıp yerel güne göre süzülür), biten maçlar HARİÇ.
 Future<List<Match>> upcoming(League league, {DateTime? now}) : /{slug}/scoreboard?dates=YYYYMM bu ay + sonraki ay.
 matchData(Match m): mevcut mantık, ama taban yol m.leagueSlug ile (boş veya 'all' ise 'all').
 Tüm URL parçaları Uri.encodeComponent ile kodlanır.
lib/data/sportsdb_source.dart: Future<List<Match>> upcoming(League league) : eventsnextleague.php?id={league.id (extra ise) ; tur.1 -> 4339, eng.1 4328, esp.1 4335, ita.1 4332, ger.1 4331, fra.1 4334, uefa.champions 4480; eşleme yoksa boş liste}. matchData aynı.
lib/data/repository.dart: class Repository { Repository({EspnSource? espn, SportsDbSource? backup});
 Future<List<Match>> today(List<League> catalog) : ESPN today + extra liglerin bugünkü maçları (hata yutulur). ESPN hata verirse yalnız yedek (tur.1 ve extra); hiç sonuç yok ve hata varsa Exception.
 Future<List<Match>> upcoming(League l) : l.source=='sportsdb' ise yedek; değilse ESPN, hata/boşsa yedek.
 Future<Map<String,dynamic>> matchData(Match m) : mevcut davranış. }

## Ana ekran (lib/screens/home.dart)
HomeScreen({Repository? repository, List<League>? catalog}). AppBar 'Maç Analizi', Geçmiş, Ayarlar, yenile. Üstte yatay lig seçici (chip: bayrak veya lig logosu + ad): ilk 'Bugün', sonra favoriler, popülerler; ve 'Tüm ligler' chip'i -> alt sayfa (modal bottom sheet): arama kutusu, 'Favori ligler' bölümü, tüm ligler; her satırda logo, ad, ülke bayrağı, yıldız (favori ekle/çıkar, AppStorage.favorites/setFavorites).
Ana listede arama kutusu (takım/lig adı süzer). 'Bugün' görünümü: maçlar ülke -> lig başlıklarıyla gruplu; Süper Lig (tur.1) EN ÜSTTE, sonra favori ligler, sonra Türkiye, Uluslararası, diğer ülkeler alfabetik. Bir lig seçilince o ligin yaklaşan maçları. Maç kartı: logolar, adlar, yerel tarih-saat. Seçili kart turuncu kenarlık. Altta 'Analiz Et' butonu + AppFooter. Resim hatasında ikon (errorBuilder). En fazla 720 px genişlik. Geniş listeler ListView.builder.

## Yapay zeka
lib/ai/ai_client.dart: enum AiProvider { free, claude, openai }; label ('Ücretsiz', 'Claude', 'OpenAI'), defaultModel (free '', claude 'claude-sonnet-5-5', openai 'gpt-5-mini'), bool get isFree, bool get needsKey.
class AiClient { AiClient([http.Client? client]); Future<String> complete({required AiProvider provider, required String apiKey, required String model, required String system, required String user, String workerUrl = ''}); String lastSource = ''; }
 free: workerUrl boş değil ve https ise POST {workerUrl}/analiz gövde {"prompt": user} yanıt {"text": "...", "kaynak": "gemini|groq"} (45 sn). Her türlü hata/boş yanıtta -> Pollinations: POST https://text.pollinations.ai/openai {"model":"openai","messages":[system,user],"response_format":{"type":"json_object"}} yanıt choices[0].message.content (90 sn). lastSource 'Sunucu (gemini)' / 'Pollinations'. Anahtar kullanılmaz.
 claude/openai: PLAN.md'deki gibi. Model adı RegExp ^[A-Za-z0-9._:/-]+$ değilse AiException. AiException hata metinlerine ham istisna veya anahtar koyma. gemini ve groq doğrudan çağrıları KALDIRILDI.
lib/storage.dart: themeMode kaldırıldı. Yeni: Future<String> workerUrl() (kayıt yoksa const String.fromEnvironment('WORKER_URL')), setWorkerUrl; Future<List<String>> favorites(), setFavorites(List<String>). Kayıtlı sağlayıcı tanınmıyorsa free. apiKey free için ''.
lib/screens/analysis.dart: free ise anahtar isteme; workerUrl geçir; kullanılan kaynak client.lastSource; Analysis.provider buna göre. Yüzde çubuk renkleri probColor.
lib/screens/settings.dart: Mod seçimi 'Ücretsiz (anahtar gerekmez)' / 'Ücretli: Claude' / 'Ücretli: OpenAI'. Ücretsizde yalnız 'Sunucu adresi (Worker, isteğe bağlı)' alanı. Ücretlide gizli anahtar + model. Kaydet. 'API anahtarı nasıl alınır?' ListTile -> GuideScreen. AppFooter.
lib/screens/guide.dart: GuideScreen: 4 ExpansionTile (Gemini ücretsiz https://aistudio.google.com , Groq ücretsiz https://console.groq.com , Claude ücretli https://console.anthropic.com , OpenAI ücretli https://platform.openai.com). Her birinde tıklanabilir link (url_launcher), numaralı Türkçe adımlar: hesap açma, anahtar oluşturma, nereye yapıştırılacağı. Gemini/Groq anahtarı UYGULAMAYA DEĞİL Cloudflare Worker'a secret olarak (GEMINI_API_KEY / GROQ_API_KEY) girilir; Claude/OpenAI anahtarı uygulamada Ayarlar > mod seç > API anahtarı alanına. Claude/OpenAI için bakiye/ödeme yöntemi gerektiği yazılır. AppFooter.
lib/screens/history.dart: değişmez, yalnız yeni tema ile uyumlu.
