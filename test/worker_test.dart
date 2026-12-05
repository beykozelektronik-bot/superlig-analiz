import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:superlig_analiz/ai/ai_client.dart';
import 'package:superlig_analiz/ai/prompt.dart';

void main() {
  test('Worker talimatı uygulamadakiyle aynı', () {
    final js = File('worker/worker.js').readAsStringSync().replaceAll('\r\n', '\n');
    expect(js.contains('const systemPrompt = `${systemPrompt.replaceAll('\r\n', '\n')}`;'), isTrue);
  });

  test('Worker yanlış biçim dönerse Pollinations kullanılır', () async {
    const dogru = '{"macSonucu":{"ev":50,"beraberlik":30,"deplasman":20}}';
    final client = AiClient(MockClient((r) async {
      final govde = r.url.host == 'example.com'
          ? {'text': '{"evSahibiYuzde":50}', 'kaynak': 'gemini'}
          : {
              'choices': [
                {
                  'message': {'content': dogru}
                }
              ]
            };
      return http.Response.bytes(utf8.encode(jsonEncode(govde)), 200);
    }));
    final yanit = await client.complete(
        provider: AiProvider.free,
        apiKey: '',
        model: '',
        system: 's',
        user: 'u',
        workerUrl: 'https://example.com');
    expect(yanit, dogru);
    expect(client.lastSource, 'Pollinations');
  });
}
