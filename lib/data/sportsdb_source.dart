import 'dart:convert';
import 'package:http/http.dart' as http;
import '../api/sunucu.dart';
import '../models.dart';

class SportsDbSource {
  final http.Client _client;

  SportsDbSource([http.Client? client]) : _client = client ?? http.Client();

  /// TheSportsDB'ye doğrudan değil, kendi sunucumuz üzerinden gidilir (premium anahtar sunucuda durur).
  static const String _baseUrl = '${SunucuApi.adres}/api/spor';

  Future<Map<String, String>> _basliklar() async {
    try {
      final t = await SunucuApi.instance.token();
      return (t == null || t.isEmpty) ? const {} : {'Authorization': 'Bearer $t'};
    } catch (_) {
      return const {};
    }
  }

  Future<List<Match>> upcoming(League league) async {
    String? sportsDbId;
    if (league.id.isNotEmpty) {
      sportsDbId = league.id;
    } else {
      switch (league.slug) {
        case 'tur.1':
          sportsDbId = '4339';
          break;
        case 'eng.1':
          sportsDbId = '4328';
          break;
        case 'esp.1':
          sportsDbId = '4335';
          break;
        case 'ita.1':
          sportsDbId = '4332';
          break;
        case 'ger.1':
          sportsDbId = '4331';
          break;
        case 'fra.1':
          sportsDbId = '4334';
          break;
        case 'uefa.champions':
          sportsDbId = '4480';
          break;
        default:
          sportsDbId = null;
      }
    }

    if (sportsDbId == null || sportsDbId.isEmpty) {
      return [];
    }

    final uri = Uri.parse('$_baseUrl/eventsnextleague.php?id=$sportsDbId');
    try {
      final response = await _client.get(uri, headers: await _basliklar()).timeout(const Duration(seconds: 20));
      if (response.statusCode != 200) {
        throw Exception('SportsDB HTTP ${response.statusCode}');
      }
      final decoded = json.decode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
      final events = decoded['events'] as List<dynamic>?;
      if (events == null) return [];

      final List<Match> matches = [];
      for (final event in events) {
        if (event is! Map<String, dynamic>) continue;

        final id = (event['idEvent'] ?? '').toString();
        final rawTs = event['strTimestamp'] as String? ?? '';
        DateTime date;
        if (rawTs.isNotEmpty) {
          final formattedTs = rawTs.endsWith('Z') ? rawTs : '${rawTs}Z';
          date = DateTime.tryParse(formattedTs)?.toLocal() ?? DateTime.now();
        } else {
          date = DateTime.now();
        }

        final home = Team(
          id: (event['idHomeTeam'] ?? '').toString(),
          name: (event['strHomeTeam'] ?? '').toString(),
          logo: event['strHomeTeamBadge'] as String?,
        );

        final away = Team(
          id: (event['idAwayTeam'] ?? '').toString(),
          name: (event['strAwayTeam'] ?? '').toString(),
          logo: event['strAwayTeamBadge'] as String?,
        );

        matches.add(Match(
          id: id,
          source: 'sportsdb',
          date: date,
          home: home,
          away: away,
          leagueSlug: league.slug,
          leagueName: league.name,
          leagueLogo: league.logo,
        ));
      }
      return matches;
    } catch (e) {
      if (e is Exception) rethrow;
      throw Exception('SportsDB upcoming hatası: $e');
    }
  }

  Future<Map<String, dynamic>> matchData(Match m) async {
    final homeEvents = await _fetchLastEvents(m.home.id);
    final awayEvents = await _fetchLastEvents(m.away.id);

    final homeProcessed = _processTeamData(m.home.name, m.home.id, homeEvents);
    final awayProcessed = _processTeamData(m.away.name, m.away.id, awayEvents);

    final h2h = _findH2H(homeEvents, awayEvents, m.home.id, m.away.id, m.home.name, m.away.name);

    return {
      'evSahibi': homeProcessed,
      'deplasman': awayProcessed,
      'aralarindakiMaclar': h2h,
      'tac': 'veri yok',
      'sakatCezali': 'veri yok',
    };
  }

  Future<List<Map<String, dynamic>>> _fetchLastEvents(String teamId) async {
    if (teamId.isEmpty) return [];
    try {
      final uri = Uri.parse('$_baseUrl/eventslast.php?id=$teamId');
      final response = await _client.get(uri, headers: await _basliklar()).timeout(const Duration(seconds: 20));
      if (response.statusCode != 200) return [];

      final decoded = json.decode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
      final results = decoded['results'] as List<dynamic>?;
      if (results == null) return [];

      return results.whereType<Map<String, dynamic>>().toList();
    } catch (_) {
      return [];
    }
  }

  Map<String, dynamic> _processTeamData(String teamName, String teamId, List<Map<String, dynamic>> events) {
    final List<Map<String, dynamic>> sonMaclar = [];

    int icOynanan = 0, icGalibiyet = 0, icBeraberlik = 0, icMaglubiyet = 0, icAttigi = 0, icYedigi = 0;
    int depOynanan = 0, depGalibiyet = 0, depBeraberlik = 0, depMaglubiyet = 0, depAttigi = 0, depYedigi = 0;

    for (final event in events) {
      final homeId = (event['idHomeTeam'] ?? '').toString();
      final strHome = (event['strHomeTeam'] ?? '').toString();
      final strAway = (event['strAwayTeam'] ?? '').toString();

      final isHome = homeId == teamId || strHome.toLowerCase() == teamName.toLowerCase();
      final rakip = isHome ? strAway : strHome;

      final homeScore = int.tryParse((event['intHomeScore'] ?? '').toString()) ?? 0;
      final awayScore = int.tryParse((event['intAwayScore'] ?? '').toString()) ?? 0;

      final attigi = isHome ? homeScore : awayScore;
      final yedigi = isHome ? awayScore : homeScore;

      final dateStr = (event['dateEvent'] ?? '').toString();

      if (sonMaclar.length < 8) {
        sonMaclar.add({
          'tarih': dateStr,
          'evMi': isHome,
          'rakip': rakip,
          'attigi': attigi,
          'yedigi': yedigi,
          'ilkYariAttigi': null,
          'ilkYariYedigi': null,
          'korner': null,
          'faul': null,
          'sari': null,
          'kirmizi': null,
        });
      }

      if (isHome) {
        icOynanan++;
        icAttigi += attigi;
        icYedigi += yedigi;
        if (attigi > yedigi) {
          icGalibiyet++;
        } else if (attigi == yedigi) {
          icBeraberlik++;
        } else {
          icMaglubiyet++;
        }
      } else {
        depOynanan++;
        depAttigi += attigi;
        depYedigi += yedigi;
        if (attigi > yedigi) {
          depGalibiyet++;
        } else if (attigi == yedigi) {
          depBeraberlik++;
        } else {
          depMaglubiyet++;
        }
      }
    }

    return {
      'ad': teamName,
      'sonMaclar': sonMaclar,
      'icSahaFormu': {
        'oynanan': icOynanan,
        'galibiyet': icGalibiyet,
        'beraberlik': icBeraberlik,
        'maglubiyet': icMaglubiyet,
        'attigi': icAttigi,
        'yedigi': icYedigi,
      },
      'deplasmanFormu': {
        'oynanan': depOynanan,
        'galibiyet': depGalibiyet,
        'beraberlik': depBeraberlik,
        'maglubiyet': depMaglubiyet,
        'attigi': depAttigi,
        'yedigi': depYedigi,
      },
      'ortalamaKorner': null,
      'ortalamaFaul': null,
      'sonMactaKirmiziKartSayisi': 0,
    };
  }

  List<Map<String, dynamic>> _findH2H(
    List<Map<String, dynamic>> homeEvents,
    List<Map<String, dynamic>> awayEvents,
    String homeId,
    String awayId,
    String homeName,
    String awayName,
  ) {
    final List<Map<String, dynamic>> h2h = [];
    final Set<String> seenEventIds = {};

    final allEvents = [...homeEvents, ...awayEvents];

    for (final event in allEvents) {
      final eventId = (event['idEvent'] ?? '').toString();
      if (seenEventIds.contains(eventId)) continue;
      seenEventIds.add(eventId);

      final hId = (event['idHomeTeam'] ?? '').toString();
      final aId = (event['idAwayTeam'] ?? '').toString();
      final hName = (event['strHomeTeam'] ?? '').toString().toLowerCase();
      final aName = (event['strAwayTeam'] ?? '').toString().toLowerCase();

      final isHomeMatch = (hId == homeId || hName == homeName.toLowerCase()) &&
          (aId == awayId || aName == awayName.toLowerCase());

      final isAwayMatch = (hId == awayId || hName == awayName.toLowerCase()) &&
          (aId == homeId || aName == homeName.toLowerCase());

      if (isHomeMatch || isAwayMatch) {
        final homeScore = int.tryParse((event['intHomeScore'] ?? '').toString()) ?? 0;
        final awayScore = int.tryParse((event['intAwayScore'] ?? '').toString()) ?? 0;
        final dateStr = (event['dateEvent'] ?? '').toString();

        h2h.add({
          'tarih': dateStr,
          'ev': event['strHomeTeam'] ?? '',
          'deplasman': event['strAwayTeam'] ?? '',
          'evGol': homeScore,
          'depGol': awayScore,
        });

        if (h2h.length >= 6) break;
      }
    }

    return h2h;
  }
}
