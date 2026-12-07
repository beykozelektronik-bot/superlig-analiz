// Ekran görüntüsü üretici: flutter test --update-goldens test_screens
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:superlig_analiz/api/sunucu.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:superlig_analiz/data/repository.dart';
import 'package:superlig_analiz/models.dart';
import 'package:superlig_analiz/screens/analysis.dart';
import 'package:superlig_analiz/screens/auth.dart';
import 'package:superlig_analiz/screens/credits.dart';
import 'package:superlig_analiz/screens/home.dart';
import 'package:superlig_analiz/screens/settings.dart';
import 'package:superlig_analiz/screens/splash.dart';
import 'package:superlig_analiz/theme.dart';

Match _mac(String id, String slug, String lig, String ev, String dep) => Match(
      id: id,
      source: 'espn',
      date: DateTime.now().add(const Duration(hours: 3)),
      home: Team(id: '${id}a', name: ev),
      away: Team(id: '${id}b', name: dep),
      leagueSlug: slug,
      leagueName: lig,
    );

class _OrnekRepo extends Repository {
  @override
  Future<List<Match>> today(List<League> catalog) async => [
        _mac('1', 'tur.1', 'Süper Lig', 'Örnek Ev A', 'Örnek Deplasman A'),
        _mac('2', 'tur.1', 'Süper Lig', 'Örnek Ev B', 'Örnek Deplasman B'),
        _mac('3', 'eng.1', 'Premier League', 'Örnek Ev C', 'Örnek Deplasman C'),
      ];
}

const _ligler = [
  League(slug: 'tur.1', name: 'Süper Lig', id: '1'),
  League(slug: 'uefa.champions', name: 'Şampiyonlar Ligi', id: '2'),
  League(slug: 'eng.1', name: 'Premier League', id: '3'),
];

Future<void> _fontlar() async {
  final kok = '${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts';
  Future<void> yukle(String aile, List<String> dosyalar) async {
    final l = FontLoader(aile);
    for (final d in dosyalar) {
      l.addFont(File('$kok/$d').readAsBytes().then((b) => ByteData.view(b.buffer)));
    }
    await l.load();
  }

  await yukle('Roboto', ['Roboto-Regular.ttf', 'Roboto-Medium.ttf', 'Roboto-Bold.ttf']);
  await yukle('MaterialIcons', ['MaterialIcons-Regular.otf']);
}

void main() {
  setUpAll(() async {
    await _fontlar();
    TestWidgetsFlutterBinding.ensureInitialized().defaultBinaryMessenger.setMockMethodCallHandler(
          const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
          (call) async => null,
        );
    SharedPreferences.setMockInitialValues({});
    // Örnek sunucu cevapları (ekran görüntüleri için; gerçek sunucuya gidilmez)
    SunucuApi.instance.istemci = MockClient((r) async {
      final cevaplar = <String, Object>{
        '/api/ben': {'kullanici': {'eposta': 'ornek@ornek.com', 'kredi': 95, 'dogrulandi': true, 'ucretsizHak': 2}},
        '/api/paketler': {
          'paketler': [
            {'id': 'p100', 'tutar': 100, 'kredi': 110},
            {'id': 'p250', 'tutar': 250, 'kredi': 300},
          ],
          'fiyatNormal': 10, 'fiyatOzel': 15,
          'iban': 'TR000000000000000000000000', 'ibanAd': 'Örnek Ad', 'banka': 'Örnek Banka',
        },
        '/api/sporlar/maclar': {
          'hazir': true,
          'maclar': [
            {'id': '401', 'ev': 'Örnek Basket A', 'deplasman': 'Örnek Basket B', 'ligSlug': 'nba', 'lig': 'NBA', 'ulke': 'ABD', 'tarih': '2030-01-01T18:00:00Z', 'asama': ''},
            {'id': 'sdb:1', 'ev': 'Örnek Basket C', 'deplasman': 'Örnek Basket D', 'ligSlug': 'tsdb.4475', 'lig': 'Türkiye Basketbol Süper Ligi', 'ulke': 'Türkiye', 'tarih': '2030-01-01T17:00:00Z', 'asama': '11. hafta'},
            {'id': 'sdb:2', 'ev': 'Örnek Basket E', 'deplasman': 'Örnek Basket F', 'ligSlug': 'tsdb.4408', 'lig': 'Spanish Liga ACB', 'ulke': 'İspanya', 'tarih': '2030-01-01T19:00:00Z', 'asama': ''},
          ],
        },
        '/api/odemelerim': {
          'odemeler': [
            {'id': 2, 'kod': 'AMA-ORNEK2', 'tutar': 250, 'kredi': 300, 'durum': 'bekliyor', 'olusturma': 0, 'dekont_sayisi': 0},
            {'id': 1, 'kod': 'AMA-ORNEK1', 'tutar': 100, 'kredi': 110, 'durum': 'onaylandi', 'olusturma': 0},
          ],
          'iban': 'TR000000000000000000000000',
        },
      };
      final c = cevaplar[r.url.path];
      return c == null
          ? http.Response('{"hata":"yok"}', 404)
          : http.Response.bytes(utf8.encode(jsonEncode(c)), 200, headers: {'content-type': 'application/json'});
    });
  });

  Future<void> cek(WidgetTester t, String ad, Widget ekran) async {
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 2.75;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(debugShowCheckedModeBanner: false, theme: buildTheme(), home: ekran));
    await t.runAsync(() async {
      await precacheImage(const AssetImage('assets/anindaustam-logo.png'), t.element(find.byType(MaterialApp)));
      await Future<void>.delayed(const Duration(milliseconds: 300));
    });
    for (var i = 0; i < 5; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('cikti/$ad.png'));
    // açık zamanlayıcılar (açılış ekranı) bitsin
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 3));
  }

  testWidgets('acilis', (t) => cek(t, 'ekran-1-acilis', const SplashScreen()));
  testWidgets('ana', (t) => cek(t, 'ekran-2-ana', HomeScreen(repository: _OrnekRepo(), catalog: _ligler)));
  testWidgets('hesap', (t) => cek(t, 'ekran-3-hesap', const SettingsScreen()));
  testWidgets('giris', (t) => cek(t, 'ekran-4-giris', const AuthScreen()));
  testWidgets('kredi', (t) => cek(t, 'ekran-6-kredi', const CreditsScreen()));
  testWidgets('analiz', (t) {
    final a = Analysis(
      id: '1',
      title: 'Örnek Ev - Örnek Deplasman',
      provider: 'Örnek veri',
      text: '',
      createdAt: DateTime(2026, 12, 5, 12),
      result: const {
        'macSonucu': {'ev': 55, 'beraberlik': 25, 'deplasman': 20},
        'ilkYari': {'ev': 40, 'beraberlik': 42, 'deplasman': 18},
        'ikinciYari': {'ev': 48, 'beraberlik': 30, 'deplasman': 22},
        'toplamGol': {'ust15': 78, 'ust25': 52, 'ust35': 24},
        'skorTahmini': '2-1',
        'kgVar': 56,
        'korner': '8-11',
        'tac': '38-46',
        'faul': '22-28',
        'yorum': 'Bu ekran örnek veriyle oluşturulmuştur.',
        'guven': 'Orta',
        'veriNotu': 'Örnek.',
      },
    );
    return cek(t, 'ekran-5-analiz', AnalysisScreen(saved: a));
  });
  testWidgets('basketbol listesi', (t) => cek(t, 'ekran-7-basketbol', HomeScreen(repository: _OrnekRepo(), catalog: _ligler, spor: 'basketbol')));
  testWidgets('basketbol analiz', (t) {
    final a = Analysis(
      id: '2',
      title: 'Örnek Basket A - Örnek Basket B',
      provider: 'Örnek veri',
      text: '',
      createdAt: DateTime(2026, 12, 7, 12),
      result: const {
        'spor': 'basketbol',
        'taraflar': {'ev': 'Örnek Basket A', 'deplasman': 'Örnek Basket B'},
        'kazanan': {'ev': 64, 'deplasman': 36},
        'ilkYari': {'ev': 58, 'deplasman': 42},
        'toplamSayi': {'cizgi': 221.5, 'ust': 54},
        'handikap': {'cizgi': -5.5, 'evKarsilar': 51},
        'skorTahmini': '114-107',
        'ortak': {'toplam': 5, 'hemfikir': 4, 'secim': 'Örnek Basket A kazanır'},
        'oranKaynakli': true,
        'yorum': 'Bu ekran örnek veriyle oluşturulmuştur.',
        'guven': 'Orta',
        'veriNotu': 'Örnek.',
      },
    );
    return cek(t, 'ekran-8-basketbol-analiz', AnalysisScreen(saved: a));
  });
  testWidgets('at yarisi analiz', (t) {
    final a = Analysis(
      id: '3',
      title: 'Bursa 1. Koşu (Bursa Hipodromu)',
      provider: 'Örnek veri',
      text: '',
      createdAt: DateTime(2026, 12, 7, 12),
      result: const {
        'spor': 'at',
        'atlar': [
          {'no': 4, 'ad': 'ÖRNEK AT A', 'kazanma': 31, 'ilk3': 70},
          {'no': 2, 'ad': 'ÖRNEK AT B', 'kazanma': 24, 'ilk3': 62},
          {'no': 10, 'ad': 'ÖRNEK AT C', 'kazanma': 15, 'ilk3': 45},
          {'no': 7, 'ad': 'ÖRNEK AT D', 'kazanma': 12, 'ilk3': 38},
          {'no': 1, 'ad': 'ÖRNEK AT E', 'kazanma': 18, 'ilk3': 41},
        ],
        'kazanan': 4,
        'ilk3': [4, 2, 1],
        'ortak': {'toplam': 5, 'hemfikir': 3, 'secim': '4 numara (ÖRNEK AT A) kazanır'},
        'oranKaynakli': true,
        'yorum': 'Bu ekran örnek veriyle oluşturulmuştur.',
        'guven': 'Orta',
        'veriNotu': 'Örnek.',
      },
    );
    return cek(t, 'ekran-9-at-analiz', AnalysisScreen(saved: a));
  });
}
