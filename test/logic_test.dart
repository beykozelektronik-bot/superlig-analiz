import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:superlig_analiz/ai/ai_client.dart';
import 'package:superlig_analiz/ai/prompt.dart';
import 'package:superlig_analiz/data/espn_source.dart';
import 'package:superlig_analiz/data/repository.dart';
import 'package:superlig_analiz/data/sportsdb_source.dart';
import 'package:superlig_analiz/models.dart';

void main() {
  group('parseResult Tests', () {
    test('Parsea valid JSON response with markdown fences and normalizes values', () {
      final raw = '''
```json
{
  "macSonucu": {"ev": 50.4, "beraberlik": 30.1, "deplasman": "20%"},
  "ilkYari": {"ev": 40, "beraberlik": 40, "deplasman": 20},
  "ikinciYari": {"ev": 50, "beraberlik": 25, "deplasman": 25},
  "toplamGol": {"ust15": 75, "ust25": 55, "ust35": 30},
  "skorTahmini": "2-1",
  "kgVar": 60,
  "korner": "8-11",
  "tac": "38-46",
  "faul": "22-28",
  "yorum": "Test yorumu",
  "guven": "Yüksek",
  "veriNotu": "Test veri notu"
}
```
''';
      final result = parseResult(raw);
      expect(result['skorTahmini'], '2-1');
      expect(result['guven'], 'Yüksek');
      final macSonucu = result['macSonucu'] as Map<String, int>;
      expect(macSonucu['ev']! + macSonucu['beraberlik']! + macSonucu['deplasman']!, 100);
    });

    test('Throws FormatException when JSON is invalid or missing macSonucu', () {
      expect(() => parseResult('Gecersiz metin'), throwsFormatException);
      expect(() => parseResult('{"skorTahmini": "1-1"}'), throwsFormatException);
    });
  });

  group('Analysis JSON Serialization Tests', () {
    test('Analysis toJson and fromJson round-trip', () {
      final now = DateTime.now();
      final analysis = Analysis(
        id: 'an_123',
        title: 'Galatasaray - Fenerbahçe',
        provider: 'Gemini',
        text: '{"macSonucu": {"ev": 50, "beraberlik": 30, "deplasman": 20}}',
        result: {
          'macSonucu': {'ev': 50, 'beraberlik': 30, 'deplasman': 20},
          'skorTahmini': '2-1',
        },
        createdAt: now,
      );

      final jsonMap = analysis.toJson();
      final recreated = Analysis.fromJson(jsonMap);

      expect(recreated.id, analysis.id);
      expect(recreated.title, analysis.title);
      expect(recreated.provider, analysis.provider);
      expect(recreated.result['skorTahmini'], '2-1');
    });
  });

  group('ESPN Source Upcoming Tests', () {
    test('Fetches upcoming matches correctly', () async {
      final mockClient = MockClient((request) async {
        if (request.url.path.contains('/scoreboard')) {
          final jsonResponse = {
            'events': [
              {
                'id': '1001',
                'date': '2026-05-10T15:00:00Z',
                'status': {
                  'type': {'completed': false}
                },
                'competitions': [
                  {
                    'competitors': [
                      {
                        'homeAway': 'home',
                        'team': {
                          'id': '1',
                          'displayName': 'Galatasaray',
                          'logo': 'https://example.com/gs.png'
                        }
                      },
                      {
                        'homeAway': 'away',
                        'team': {
                          'id': '2',
                          'displayName': 'Fenerbahçe',
                          'logo': 'https://example.com/fb.png'
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          };
          return http.Response(
            jsonEncode(jsonResponse),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final espn = EspnSource(mockClient);
      final now = DateTime.parse('2026-05-01T00:00:00Z');
      final matches = await espn.upcoming(now: now);

      expect(matches.length, 1);
      expect(matches.first.id, '1001');
      expect(matches.first.home.name, 'Galatasaray');
      expect(matches.first.away.name, 'Fenerbahçe');
    });
  });

  group('Repository Fallback Tests', () {
    test('Falls back to SportsDB when ESPN fails or returns empty', () async {
      final espnClient = MockClient((request) async {
        return http.Response('Error', 500);
      });

      final sportsDbClient = MockClient((request) async {
        if (request.url.path.contains('eventsnextleague.php')) {
          final jsonResponse = {
            'events': [
              {
                'idEvent': '2001',
                'strTimestamp': '2026-06-01T18:00:00',
                'idHomeTeam': '10',
                'idAwayTeam': '20',
                'strHomeTeam': 'Beşiktaş',
                'strAwayTeam': 'Trabzonspor',
                'strHomeTeamBadge': 'https://example.com/bjk.png',
                'strAwayTeamBadge': 'https://example.com/ts.png'
              }
            ]
          };
          return http.Response(
            jsonEncode(jsonResponse),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final espn = EspnSource(espnClient);
      final sportsDb = SportsDbSource(sportsDbClient);
      final repo = Repository(espn: espn, backup: sportsDb);

      final matches = await repo.upcoming();
      expect(matches.length, 1);
      expect(matches.first.id, '2001');
      expect(matches.first.source, 'sportsdb');
      expect(matches.first.home.name, 'Beşiktaş');
    });
  });

  group('AiClient Response & Error Handling Tests', () {
    test('Gemini response completion works', () async {
      final mockClient = MockClient((request) async {
        expect(request.headers['x-goog-api-key'], 'test-gemini-key');
        final responseJson = {
          'candidates': [
            {
              'content': {
                'parts': [
                  {'text': '{"macSonucu":{"ev":50,"beraberlik":30,"deplasman":20}}'}
                ]
              }
            }
          ]
        };
        return http.Response(
          jsonEncode(responseJson),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final aiClient = AiClient(mockClient);
      final result = await aiClient.complete(
        provider: AiProvider.gemini,
        apiKey: 'test-gemini-key',
        model: 'gemini-flash-latest',
        system: 'System prompt',
        user: 'User prompt',
      );

      expect(result, contains('macSonucu'));
    });

    test('Claude response completion works', () async {
      final mockClient = MockClient((request) async {
        expect(request.headers['x-api-key'], 'test-claude-key');
        final responseJson = {
          'content': [
            {
              'type': 'text',
              'text': '{"macSonucu":{"ev":40,"beraberlik":30,"deplasman":30}}'
            }
          ]
        };
        return http.Response(
          jsonEncode(responseJson),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

      final aiClient = AiClient(mockClient);
      final result = await aiClient.complete(
        provider: AiProvider.claude,
        apiKey: 'test-claude-key',
        model: 'claude-sonnet-5-5',
        system: 'System prompt',
        user: 'User prompt',
      );

      expect(result, contains('macSonucu'));
    });

    test('AiClient throws AiException with "API anahtarı geçersiz" on 401 error', () async {
      final mockClient = MockClient((request) async {
        return http.Response('Unauthorized', 401);
      });

      final aiClient = AiClient(mockClient);

      expect(
        () async => await aiClient.complete(
          provider: AiProvider.openai,
          apiKey: 'invalid-key',
          model: 'gpt-5-mini',
          system: 'sys',
          user: 'usr',
        ),
        throwsA(isA<AiException>().having((e) => e.message, 'message', 'API anahtarı geçersiz')),
      );
    });
  });
}
