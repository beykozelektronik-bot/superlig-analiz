import 'package:flutter_test/flutter_test.dart';
import 'package:superlig_analiz/ai/prompt.dart';

void main() {
  group('parseResult Hata ve Uyum Testleri', () {
    test('toplamGol metin veya liste olunca hata vermeden ust15/ust25/ust35 0 olur', () {
      // toplamGol string olarak verilmiş
      final jsonWithTextGoal = '''
      {
        "macSonucu": {"ev": 40, "beraberlik": 30, "deplasman": 30},
        "toplamGol": "cok gol olur"
      }
      ''';

      final result1 = parseResult(jsonWithTextGoal);
      expect(result1['toplamGol'], isA<Map<String, dynamic>>());
      expect(result1['toplamGol']['ust15'], 0);
      expect(result1['toplamGol']['ust25'], 0);
      expect(result1['toplamGol']['ust35'], 0);

      // toplamGol liste olarak verilmiş
      final jsonWithListGoal = '''
      {
        "macSonucu": {"ev": 40, "beraberlik": 30, "deplasman": 30},
        "toplamGol": [70, 50, 20]
      }
      ''';

      final result2 = parseResult(jsonWithListGoal);
      expect(result2['toplamGol'], isA<Map<String, dynamic>>());
      expect(result2['toplamGol']['ust15'], 0);
      expect(result2['toplamGol']['ust25'], 0);
      expect(result2['toplamGol']['ust35'], 0);
    });

    test('JSON olmayan yanıt FormatException atar', () {
      final notJson = 'Bu kesinlikle bir JSON metni degildir.';
      expect(() => parseResult(notJson), throwsA(isA<FormatException>()));
    });

    test('macSonucu olmayan yanıt FormatException atar', () {
      final jsonWithoutMatchResult = '''
      {
        "toplamGol": {"ust15": 70, "ust25": 50, "ust35": 20}
      }
      ''';
      expect(() => parseResult(jsonWithoutMatchResult), throwsA(isA<FormatException>()));
    });
  });
}
