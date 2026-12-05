// Gerçek servislerle uçtan uca deneme (ağ gerekir, derlemeyi durdurmaz).
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:superlig_analiz/ai/ai_client.dart';
import 'package:superlig_analiz/ai/prompt.dart';
import 'package:superlig_analiz/data/repository.dart';
import 'package:superlig_analiz/models.dart';

void not(String m) => print('::notice::$m');

void main() {
  test('canli akis', () async {
    final katalog = [
      for (final j in jsonDecode(File('assets/leagues.json').readAsStringSync()) as List)
        League.fromJson(Map<String, dynamic>.from(j as Map))
    ];
    final repo = Repository();
    final bugun = await repo.today(katalog);
    not('bugun ${bugun.length} mac, ${bugun.map((m) => m.leagueSlug).toSet().length} lig');
    final lig = await repo.upcoming(katalog.firstWhere((l) => l.slug == 'tur.1'));
    expect(lig, isNotEmpty);
    final veri = await repo.matchData(lig.first);
    final ev = veri['evSahibi'] as Map?, dep = veri['deplasman'] as Map?;
    not('SuperLig ${lig.length} mac; son mac sayisi ev=${(ev?['sonMaclar'] as List?)?.length} dep=${(dep?['sonMaclar'] as List?)?.length} h2h=${(veri['aralarindakiMaclar'] as List?)?.length} korner=${ev?['ortalamaKorner']} faul=${ev?['ortalamaFaul']}');
    final ai = AiClient();
    final ham = await ai.complete(
        provider: AiProvider.free, apiKey: '', model: '', system: systemPrompt, user: buildUserPrompt(lig.first, veri));
    final sonuc = parseResult(ham);
    not('AI ${ai.lastSource}: macSonucu=${sonuc['macSonucu']} skor=${sonuc['skorTahmini']} korner=${sonuc['korner']}');
  }, timeout: const Timeout(Duration(minutes: 4)));
}
