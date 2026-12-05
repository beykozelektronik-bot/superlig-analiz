import 'dart:convert';
import 'package:flutter/services.dart';
import '../models.dart';

class LeagueCatalog {
  static const List<League> extra = [
    League(
      slug: 'tur.2',
      id: '4676',
      name: 'Türkiye 1. Lig',
      source: 'sportsdb',
    ),
    League(
      slug: 'tur.3',
      id: '4679',
      name: 'Türkiye 2. Lig',
      source: 'sportsdb',
    ),
  ];

  static const List<String> popular = [
    'tur.1',
    'tur.2',
    'tur.cup',
    'uefa.champions',
    'uefa.europa',
    'uefa.europa.conf',
    'eng.1',
    'esp.1',
    'ita.1',
    'ger.1',
    'fra.1',
    'fifa.world',
    'uefa.euro',
    'uefa.nations',
    'fifa.friendly',
  ];

  static const Map<String, String> _turkishNames = {
    'tur.1': 'Süper Lig',
    'tur.2': 'Türkiye 1. Lig',
    'tur.3': 'Türkiye 2. Lig',
    'tur.cup': 'Türkiye Kupası',
    'uefa.champions': 'Şampiyonlar Ligi',
    'uefa.europa': 'Avrupa Ligi',
    'uefa.europa.conf': 'Konferans Ligi',
    'eng.1': 'Premier League',
    'esp.1': 'LaLiga',
    'ita.1': 'Serie A',
    'ger.1': 'Bundesliga',
    'fra.1': 'Ligue 1',
    'fifa.world': 'Dünya Kupası',
    'uefa.euro': 'Avrupa Şampiyonası',
    'uefa.nations': 'Uluslar Ligi',
    'fifa.friendly': 'Milli Maçlar (Hazırlık)',
  };

  static Future<List<League>> load({AssetBundle? bundle}) async {
    final effectiveBundle = bundle ?? rootBundle;
    final Map<String, League> leagueMap = {};

    try {
      final jsonString = await effectiveBundle.loadString('assets/leagues.json');
      final dynamic decoded = jsonDecode(jsonString);
      if (decoded is List) {
        for (final item in decoded) {
          if (item is Map<String, dynamic>) {
            final parsed = League.fromJson(item);
            if (parsed.slug.isNotEmpty) {
              final turkishName = _turkishNames[parsed.slug] ?? parsed.name;
              leagueMap[parsed.slug] = League(
                slug: parsed.slug,
                name: turkishName,
                id: parsed.id,
                logo: parsed.logo,
                source: parsed.source,
              );
            }
          }
        }
      }
    } catch (_) {
      // JSON yuklenemezse extra liglerle devam edilir
    }

    for (final extraLeague in extra) {
      final current = leagueMap[extraLeague.slug];
      if (current == null) {
        final turkishName = _turkishNames[extraLeague.slug] ?? extraLeague.name;
        leagueMap[extraLeague.slug] = League(
          slug: extraLeague.slug,
          name: turkishName,
          id: extraLeague.id,
          logo: extraLeague.logo,
          source: extraLeague.source,
        );
      }
    }

    final popularOrder = {
      for (int i = 0; i < popular.length; i++) popular[i]: i,
    };

    final List<League> allLeagues = leagueMap.values.toList();

    allLeagues.sort((a, b) {
      final aPopIndex = popularOrder[a.slug];
      final bPopIndex = popularOrder[b.slug];

      if (aPopIndex != null && bPopIndex != null) {
        return aPopIndex.compareTo(bPopIndex);
      }
      if (aPopIndex != null) {
        return -1;
      }
      if (bPopIndex != null) {
        return 1;
      }

      final countryCompare = a.country.compareTo(b.country);
      if (countryCompare != 0) {
        return countryCompare;
      }
      return a.name.compareTo(b.name);
    });

    return allLeagues;
  }
}
