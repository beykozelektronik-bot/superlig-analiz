import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:superlig_analiz/api/sunucu.dart';
import 'package:superlig_analiz/models.dart';
import 'package:superlig_analiz/theme.dart';
import 'package:superlig_analiz/widgets/spor_sonuc.dart';

void main() {
  test('Match spor alanı: eski kayıtlar futbol sayılır', () {
    final eski = Match.fromJson({'id': '1', 'home': {'name': 'A'}, 'away': {'name': 'B'}});
    expect(eski.spor, 'futbol');
    expect(eski.futbol, isTrue);
    final m = Match.fromJson({...eski.toJson(), 'spor': 'tenis'});
    expect(m.spor, 'tenis');
    expect(SunucuApi.macBilgisi(m)['spor'], 'tenis');
  });

  test('SporListesi sunucu cevabını çözer', () {
    final l = SporListesi.fromJson('at', {
      'hazir': true,
      'kaynak': 'TJK',
      'maclar': [
        {'ulke': 'Türkiye', 'id': 'at:4:20261207:1', 'ev': 'Bursa 1. Koşu', 'deplasman': '12 at · 1300m Kum', 'ligSlug': 'tjk.4', 'lig': 'Bursa Hipodromu', 'tarih': '2026-12-07T10:30:00.000Z', 'asama': 'Maiden'},
        {'id': '', 'tarih': 'x'},
        'bozuk',
      ],
    });
    expect(l.maclar, hasLength(1));
    expect(l.kaynak, 'TJK');
    final m = l.maclar.first;
    expect(m.spor, 'at');
    expect(m.home.name, 'Bursa 1. Koşu');
    expect(m.ulke, 'Türkiye');
    expect(m.date.toUtc(), DateTime.utc(2026, 12, 7, 10, 30));
    expect(SporListesi.fromJson('tenis', {'hazir': false, 'mesaj': 'yakında'}).mesaj, 'yakında');
  });

  Future<void> goster(WidgetTester t, Map<String, dynamic> r) async {
    await t.pumpWidget(MaterialApp(theme: buildTheme(), home: Scaffold(body: SingleChildScrollView(child: SporSonucKartlari(result: r)))));
  }

  testWidgets('basketbol, tenis ve at yarışı kartları', (t) async {
    expect(SporSonucKartlari.destekler({'macSonucu': {}}), isFalse);
    await goster(t, {
      'spor': 'basketbol',
      'taraflar': {'ev': 'Lakers', 'deplasman': 'Celtics'},
      'kazanan': {'ev': 64, 'deplasman': 36},
      'toplamSayi': {'cizgi': 221.5, 'ust': 54},
      'handikap': {'cizgi': -5.5, 'evKarsilar': 51},
      'skorTahmini': '114-107',
    });
    expect(find.text('Lakers (%64)'), findsOneWidget);
    expect(find.text('221,5 Üst (%54)'), findsOneWidget);
    expect(find.text('Lakers -5,5 (%51)'), findsOneWidget);
    expect(find.text('Celtics +5,5 (%49)'), findsOneWidget);
    expect(find.textContaining('Korner'), findsNothing);

    await goster(t, {
      'spor': 'tenis',
      'taraflar': {'ev': 'Ali', 'deplasman': 'Can'},
      'kazanan': {'ev': 55, 'deplasman': 45},
      'setSkoru': '2-1',
      'toplamOyun': {'cizgi': 22.5, 'ust': 48},
    });
    expect(find.text('2-1'), findsOneWidget);
    expect(find.text('22,5 Oyun Üst (%48)'), findsOneWidget);

    await goster(t, {
      'spor': 'at',
      'atlar': [
        {'no': 4, 'ad': 'KARANİMO', 'kazanma': 60, 'ilk3': 80},
        {'no': 2, 'ad': 'AÇAKIZ', 'kazanma': 40, 'ilk3': 70},
      ],
      'kazanan': 4,
      'ilk3': [4, 2],
    });
    expect(find.text('4 - KARANİMO'), findsOneWidget);
    expect(find.text('4 - 2'), findsOneWidget);
    expect(find.textContaining('Kaynak: TJK'), findsOneWidget);
  });
}
