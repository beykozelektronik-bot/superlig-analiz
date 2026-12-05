import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:superlig_analiz/api/sunucu.dart';
import 'package:superlig_analiz/models.dart';

http.Response _json(Object v, [int durum = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(v)), durum, headers: {'content-type': 'application/json'});

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final depo = <String, String>{};
  setUpAll(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
      (call) async {
        final a = call.arguments as Map;
        switch (call.method) {
          case 'write':
            depo[a['key'] as String] = a['value'] as String;
            return null;
          case 'read':
            return depo[a['key'] as String];
          case 'delete':
            depo.remove(a['key'] as String);
            return null;
        }
        return null;
      },
    );
  });

  final mac = Match(
    id: '401',
    source: 'espn',
    date: DateTime.utc(2026, 12, 7, 17),
    home: const Team(id: '1', name: 'Galatasaray'),
    away: const Team(id: '2', name: 'Fenerbahçe'),
    leagueSlug: 'tur.1',
    leagueName: 'Süper Lig',
    stage: 'Final',
  );

  test('giriş oturum anahtarını saklar ve sonraki isteklerde gönderir', () async {
    String? yetki;
    SunucuApi.instance.istemci = MockClient((r) async {
      if (r.url.path == '/api/giris') {
        return _json({'token': 'abc', 'kullanici': {'eposta': 'a@b.co', 'kredi': 5, 'dogrulandi': true}});
      }
      yetki = r.headers['Authorization'];
      return _json({'kullanici': {'eposta': 'a@b.co', 'kredi': 5, 'dogrulandi': true}});
    });
    final k = await SunucuApi.instance.giris('a@b.co', 'Parola123');
    expect(k.kredi, 5);
    expect(await SunucuApi.instance.oturumVar(), isTrue);
    await SunucuApi.instance.ben();
    expect(yetki, 'Bearer abc');
  });

  test('401 gelince oturum silinir ve Türkçe hata verilir', () async {
    SunucuApi.instance.istemci = MockClient((r) async => _json({'hata': 'Oturumunuzun süresi doldu'}, 401));
    try {
      await SunucuApi.instance.ben();
      fail('hata bekleniyordu');
    } on SunucuHata catch (e) {
      expect(e.oturumYok, isTrue);
      expect(e.mesaj, contains('süresi doldu'));
    }
    expect(await SunucuApi.instance.oturumVar(), isFalse);
  });

  test('yetersiz kredi ve iade bilgisi okunur', () async {
    SunucuApi.instance.istemci = MockClient((r) async => _json({'hata': 'Krediniz yetersiz', 'yetersiz': true}, 402));
    try {
      await SunucuApi.instance.analiz(mac, {}, 15, 'istek-1');
      fail('hata bekleniyordu');
    } on SunucuHata catch (e) {
      expect(e.yetersizKredi, isTrue);
    }
  });

  test('maç bilgisi doğru alanlarla gönderilir', () async {
    Map<String, dynamic>? giden;
    SunucuApi.instance.istemci = MockClient((r) async {
      giden = jsonDecode(r.body) as Map<String, dynamic>;
      return _json({'fiyat': 15, 'kategori': 'ozel', 'aciklama': 'Derbi, Final', 'kredi': 20, 'yeterli': true});
    });
    final f = await SunucuApi.instance.analizFiyat(mac);
    expect(f.fiyat, 15);
    expect(f.yeterli, isTrue);
    final m = giden!['mac'] as Map<String, dynamic>;
    expect(m['ev'], 'Galatasaray');
    expect(m['ligSlug'], 'tur.1');
    expect(m['asama'], 'Final');
    expect(m['tarih'], '2026-12-07T17:00:00.000Z');
  });

  test('bağlantı hatası anlaşılır mesaj verir', () async {
    SunucuApi.instance.istemci = MockClient((r) async => throw Exception('ağ yok'));
    expect(() => SunucuApi.instance.paketler(), throwsA(isA<SunucuHata>()));
  });

  test('istek kimliği rastgele ve sunucunun kabul edeceği biçimde', () {
    final a = SunucuApi.istekIdUret();
    expect(a, matches(RegExp(r'^[0-9a-f]{32}$')));
    expect(a, isNot(SunucuApi.istekIdUret()));
  });
}
