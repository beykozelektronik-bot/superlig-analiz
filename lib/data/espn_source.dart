import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import '../models.dart';

class EspnSource {
  final http.Client _client;

  EspnSource([http.Client? client]) : _client = client ?? http.Client();

  String _baseUrlFor(String slug) {
    final cleanSlug = (slug.isEmpty || slug == 'all') ? 'all' : slug;
    return 'https://site.api.espn.com/apis/site/v2/sports/soccer/${Uri.encodeComponent(cleanSlug)}';
  }

  Future<Map<String, dynamic>> _getJson(String url) async {
    final uri = Uri.parse(url);
    final response =
        await _client.get(uri).timeout(const Duration(seconds: 20));
    if (response.statusCode != 200) {
      throw Exception('HTTP ${response.statusCode} for $url');
    }
    final body = utf8.decode(response.bodyBytes);
    return jsonDecode(body) as Map<String, dynamic>;
  }

  String? _parseLogo(Map<String, dynamic>? teamMap) {
    if (teamMap == null) return null;
    if (teamMap['logo'] is String) return teamMap['logo'] as String;
    if (teamMap['logos'] is List && (teamMap['logos'] as List).isNotEmpty) {
      final first = teamMap['logos'][0];
      if (first is Map && first['href'] is String) {
        return first['href'] as String;
      }
    }
    return null;
  }

  int _parseScore(dynamic raw) {
    if (raw == null) return 0;
    if (raw is num) return raw.toInt();
    if (raw is String) return int.tryParse(raw) ?? 0;
    if (raw is Map) {
      if (raw['value'] != null) {
        if (raw['value'] is num) return (raw['value'] as num).toInt();
        if (raw['value'] is String) {
          return int.tryParse(raw['value'] as String) ?? 0;
        }
      }
      if (raw['displayValue'] != null) {
        return int.tryParse(raw['displayValue'].toString()) ?? 0;
      }
    }
    return 0;
  }

  int _getStatValue(List<dynamic>? stats, String statName) {
    if (stats == null) return 0;
    for (final item in stats) {
      if (item is Map && item['name'] == statName) {
        final val = item['displayValue'] ?? item['value'];
        if (val != null) {
          return int.tryParse(val.toString()) ?? 0;
        }
      }
    }
    return 0;
  }

  Future<List<Match>> today(List<League> catalog, {DateTime? now}) async {
    final targetNow = now ?? DateTime.now();
    final targetLocalDate =
        DateTime(targetNow.year, targetNow.month, targetNow.day);

    final datesToFetch = [
      targetNow.subtract(const Duration(days: 1)),
      targetNow,
      targetNow.add(const Duration(days: 1)),
    ];

    final List<Match> matches = [];
    final Set<String> seenIds = {};

    final Map<String, League> catalogById = {};
    for (final l in catalog) {
      if (l.id.isNotEmpty) {
        catalogById[l.id] = l;
      }
    }

    final leagueIdRegex = RegExp(r'~l:(\d+)~');

    for (final dt in datesToFetch) {
      final dateStr =
          '${dt.year}${dt.month.toString().padLeft(2, '0')}${dt.day.toString().padLeft(2, '0')}';
      try {
        final url =
            'https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${Uri.encodeComponent(dateStr)}&limit=1000';
        final data = await _getJson(url);
        final events = data['events'] as List<dynamic>? ?? [];

        for (final ev in events) {
          if (ev is! Map<String, dynamic>) continue;
          final id = ev['id']?.toString() ?? '';
          if (id.isEmpty || seenIds.contains(id)) continue;

          final status = ev['status'] as Map<String, dynamic>?;
          final type = status?['type'] as Map<String, dynamic>?;
          final completed = type?['completed'] == true;

          if (completed) continue;

          final rawDateStr = ev['date'] as String?;
          if (rawDateStr == null) continue;
          final matchUtcDate = DateTime.tryParse(rawDateStr)?.toUtc();
          if (matchUtcDate == null) continue;

          final matchLocalDate = matchUtcDate.toLocal();
          if (matchLocalDate.year != targetLocalDate.year ||
              matchLocalDate.month != targetLocalDate.month ||
              matchLocalDate.day != targetLocalDate.day) {
            continue;
          }

          final competitions = ev['competitions'] as List<dynamic>? ?? [];
          if (competitions.isEmpty) continue;
          final comp = competitions[0] as Map<String, dynamic>? ?? {};
          final competitors = comp['competitors'] as List<dynamic>? ?? [];

          Map<String, dynamic>? homeComp;
          Map<String, dynamic>? awayComp;
          for (final c in competitors) {
            if (c is Map<String, dynamic>) {
              if (c['homeAway'] == 'home') homeComp = c;
              if (c['homeAway'] == 'away') awayComp = c;
            }
          }

          if (homeComp == null || awayComp == null) continue;

          final homeTeamMap = homeComp['team'] as Map<String, dynamic>? ?? {};
          final awayTeamMap = awayComp['team'] as Map<String, dynamic>? ?? {};

          final homeTeam = Team(
            id: homeTeamMap['id']?.toString() ?? '',
            name: homeTeamMap['displayName']?.toString() ??
                homeTeamMap['name']?.toString() ??
                '',
            logo: _parseLogo(homeTeamMap),
          );

          final awayTeam = Team(
            id: awayTeamMap['id']?.toString() ?? '',
            name: awayTeamMap['displayName']?.toString() ??
                awayTeamMap['name']?.toString() ??
                '',
            logo: _parseLogo(awayTeamMap),
          );

          String leagueSlug = 'all';
          String leagueName = 'Diğer';
          String? leagueLogo;

          final uid = ev['uid']?.toString() ?? '';
          final match = leagueIdRegex.firstMatch(uid);
          if (match != null) {
            final ligId = match.group(1);
            if (ligId != null && catalogById.containsKey(ligId)) {
              final foundLeague = catalogById[ligId]!;
              leagueSlug = foundLeague.slug;
              leagueName = foundLeague.name;
              leagueLogo = foundLeague.logo;
            }
          }

          seenIds.add(id);
          matches.add(Match(
            id: id,
            source: 'espn',
            date: matchLocalDate,
            home: homeTeam,
            away: awayTeam,
            leagueSlug: leagueSlug,
            leagueName: leagueName,
            leagueLogo: leagueLogo,
            stage: _parseStage(comp),
          ));
        }
      } catch (_) {
        // Alt istek hata verirse o gün atlanır
      }
    }

    matches.sort((a, b) => a.date.compareTo(b.date));
    return matches;
  }

  Future<List<Match>> upcoming(League league, {DateTime? now}) async {
    final targetNow = now ?? DateTime.now();
    final currMonthStr =
        '${targetNow.year}${targetNow.month.toString().padLeft(2, '0')}';
    final nextMonthDate = DateTime(targetNow.year, targetNow.month + 1, 1);
    final nextMonthStr =
        '${nextMonthDate.year}${nextMonthDate.month.toString().padLeft(2, '0')}';

    final List<Match> matches = [];
    final Set<String> seenIds = {};

    final baseUrl = _baseUrlFor(league.slug);

    for (final monthStr in [currMonthStr, nextMonthStr]) {
      try {
        final url =
            '$baseUrl/scoreboard?dates=${Uri.encodeComponent(monthStr)}';
        final data = await _getJson(url);
        final events = data['events'] as List<dynamic>? ?? [];

        for (final ev in events) {
          if (ev is! Map<String, dynamic>) continue;
          final id = ev['id']?.toString() ?? '';
          if (id.isEmpty || seenIds.contains(id)) continue;

          final status = ev['status'] as Map<String, dynamic>?;
          final type = status?['type'] as Map<String, dynamic>?;
          final completed = type?['completed'] == true;

          if (completed) continue;

          final dateStr = ev['date'] as String?;
          if (dateStr == null) continue;
          final matchDate = DateTime.tryParse(dateStr)?.toUtc();
          if (matchDate == null) continue;

          if (matchDate
              .isBefore(targetNow.subtract(const Duration(hours: 3)))) {
            continue;
          }

          final competitions = ev['competitions'] as List<dynamic>? ?? [];
          if (competitions.isEmpty) continue;
          final comp = competitions[0] as Map<String, dynamic>? ?? {};
          final competitors = comp['competitors'] as List<dynamic>? ?? [];

          Map<String, dynamic>? homeComp;
          Map<String, dynamic>? awayComp;
          for (final c in competitors) {
            if (c is Map<String, dynamic>) {
              if (c['homeAway'] == 'home') homeComp = c;
              if (c['homeAway'] == 'away') awayComp = c;
            }
          }

          if (homeComp == null || awayComp == null) continue;

          final homeTeamMap = homeComp['team'] as Map<String, dynamic>? ?? {};
          final awayTeamMap = awayComp['team'] as Map<String, dynamic>? ?? {};

          final homeTeam = Team(
            id: homeTeamMap['id']?.toString() ?? '',
            name: homeTeamMap['displayName']?.toString() ??
                homeTeamMap['name']?.toString() ??
                '',
            logo: _parseLogo(homeTeamMap),
          );

          final awayTeam = Team(
            id: awayTeamMap['id']?.toString() ?? '',
            name: awayTeamMap['displayName']?.toString() ??
                awayTeamMap['name']?.toString() ??
                '',
            logo: _parseLogo(awayTeamMap),
          );

          seenIds.add(id);
          matches.add(Match(
            id: id,
            source: 'espn',
            date: matchDate.toLocal(),
            home: homeTeam,
            away: awayTeam,
            leagueSlug: league.slug,
            leagueName: league.name,
            leagueLogo: league.logo,
            stage: _parseStage(comp),
          ));
        }
      } catch (_) {
        // Alt istek hata verirse o ay atlanır
      }
    }

    matches.sort((a, b) => a.date.compareTo(b.date));
    return matches;
  }

  Future<List<Map<String, dynamic>>> _fetchTeamScheduleEvents(
      String leagueSlug, String teamId, int currentSeasonYear) async {
    final List<Map<String, dynamic>> allEvents = [];
    final Set<String> seenIds = {};

    final baseUrl = _baseUrlFor(leagueSlug);

    final seasonsToFetch = [
      currentSeasonYear,
      currentSeasonYear - 1,
      currentSeasonYear - 2,
      currentSeasonYear - 3,
    ];

    for (int i = 0; i < seasonsToFetch.length; i++) {
      final season = seasonsToFetch[i];
      final encodedTeamId = Uri.encodeComponent(teamId);
      final url = i == 0
          ? '$baseUrl/teams/$encodedTeamId/schedule'
          : '$baseUrl/teams/$encodedTeamId/schedule?season=$season';

      try {
        final data = await _getJson(url);
        final events = data['events'] as List<dynamic>? ?? [];
        for (final ev in events) {
          if (ev is Map<String, dynamic>) {
            final id = ev['id']?.toString() ?? '';
            if (id.isNotEmpty && !seenIds.contains(id)) {
              seenIds.add(id);
              allEvents.add(ev);
            }
          }
        }
      } catch (_) {
        // Sezon isteği başarısız olursa atla
      }
    }

    return allEvents;
  }

  Future<Map<String, dynamic>> _fetchSummary(
      String leagueSlug, String matchId) async {
    try {
      final baseUrl = _baseUrlFor(leagueSlug);
      final url = '$baseUrl/summary?event=${Uri.encodeComponent(matchId)}';
      return await _getJson(url);
    } catch (_) {
      return {};
    }
  }

  Map<String, int> _calcForm(
      List<Map<String, dynamic>> matches, bool targetIsHome) {
    final filtered = matches.where((m) => m['evMi'] == targetIsHome).toList();
    int played = filtered.length;
    int wins = 0;
    int draws = 0;
    int losses = 0;
    int gf = 0;
    int ga = 0;

    for (final m in filtered) {
      final att = m['attigi'] as int? ?? 0;
      final yed = m['yedigi'] as int? ?? 0;
      gf += att;
      ga += yed;
      if (att > yed) {
        wins++;
      } else if (att == yed) {
        draws++;
      } else {
        losses++;
      }
    }

    return {
      'oynanan': played,
      'galibiyet': wins,
      'beraberlik': draws,
      'maglubiyet': losses,
      'attigi': gf,
      'yedigi': ga,
    };
  }

  Future<Map<String, dynamic>> _processTeamData(
    String leagueSlug,
    String teamId,
    String teamName,
    List<Map<String, dynamic>> scheduleEvents,
  ) async {
    final List<Map<String, dynamic>> completedEvents = [];

    for (final ev in scheduleEvents) {
      final competitions = ev['competitions'] as List<dynamic>? ?? [];
      if (competitions.isEmpty) continue;
      final comp = competitions[0] as Map<String, dynamic>? ?? {};
      final status = comp['status'] as Map<String, dynamic>? ??
          ev['status'] as Map<String, dynamic>?;
      final type = status?['type'] as Map<String, dynamic>?;
      final completed = type?['completed'] == true;

      if (completed) {
        completedEvents.add(ev);
      }
    }

    completedEvents.sort((a, b) {
      final da = DateTime.tryParse(a['date']?.toString() ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0);
      final db = DateTime.tryParse(b['date']?.toString() ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0);
      return db.compareTo(da);
    });

    final List<Map<String, dynamic>> allBasicMatches = [];
    for (final ev in completedEvents) {
      final competitions = ev['competitions'] as List<dynamic>? ?? [];
      if (competitions.isEmpty) continue;
      final comp = competitions[0] as Map<String, dynamic>? ?? {};
      final competitors = comp['competitors'] as List<dynamic>? ?? [];

      Map<String, dynamic>? targetComp;
      Map<String, dynamic>? oppComp;

      for (final c in competitors) {
        if (c is Map<String, dynamic>) {
          final tMap = c['team'] as Map<String, dynamic>? ?? {};
          if (tMap['id']?.toString() == teamId) {
            targetComp = c;
          } else {
            oppComp = c;
          }
        }
      }

      if (targetComp == null || oppComp == null) continue;

      final isHome = targetComp['homeAway'] == 'home';
      final att = _parseScore(targetComp['score']);
      final yed = _parseScore(oppComp['score']);
      final oppTeamMap = oppComp['team'] as Map<String, dynamic>? ?? {};
      final oppName = oppTeamMap['displayName']?.toString() ??
          oppTeamMap['name']?.toString() ??
          '';

      final dateStr = ev['date']?.toString() ?? '';
      final formattedDate =
          dateStr.length >= 10 ? dateStr.substring(0, 10) : dateStr;

      allBasicMatches.add({
        'id': ev['id']?.toString() ?? '',
        'tarih': formattedDate,
        'evMi': isHome,
        'rakip': oppName,
        'attigi': att,
        'yedigi': yed,
      });
    }

    final icSahaFormu = _calcForm(allBasicMatches, true);
    final deplasmanFormu = _calcForm(allBasicMatches, false);

    final top8Basic = allBasicMatches.take(8).toList();

    final List<Future<Map<String, dynamic>>> summaryFutures = top8Basic
        .map((m) => _fetchSummary(leagueSlug, m['id'] as String))
        .toList();

    final summaries = await Future.wait(summaryFutures);

    final List<Map<String, dynamic>> sonMaclar = [];
    double totalCorners = 0;
    double totalFouls = 0;
    int statsCount = 0;
    int lastRedCards = 0;

    for (int i = 0; i < top8Basic.length; i++) {
      final basic = top8Basic[i];
      final summary = summaries[i];

      int htAtt = 0;
      int htYed = 0;
      int corners = 0;
      int fouls = 0;
      int yellow = 0;
      int red = 0;

      if (summary.isNotEmpty) {
        final boxscore = summary['boxscore'] as Map<String, dynamic>?;
        final teams = boxscore?['teams'] as List<dynamic>? ?? [];
        for (final t in teams) {
          if (t is Map<String, dynamic>) {
            final tMap = t['team'] as Map<String, dynamic>? ?? {};
            if (tMap['id']?.toString() == teamId) {
              final stats = t['statistics'] as List<dynamic>?;
              corners = _getStatValue(stats, 'wonCorners');
              if (corners == 0) corners = _getStatValue(stats, 'corners');
              fouls = _getStatValue(stats, 'foulsCommitted');
              yellow = _getStatValue(stats, 'yellowCards');
              red = _getStatValue(stats, 'redCards');
              statsCount++;
              break;
            }
          }
        }

        final header = summary['header'] as Map<String, dynamic>?;
        final hCompetitions = header?['competitions'] as List<dynamic>? ?? [];
        if (hCompetitions.isNotEmpty) {
          final hComp = hCompetitions[0] as Map<String, dynamic>? ?? {};
          final hCompetitors = hComp['competitors'] as List<dynamic>? ?? [];

          for (final c in hCompetitors) {
            if (c is Map<String, dynamic>) {
              final tMap = c['team'] as Map<String, dynamic>? ?? {};
              final linescores = c['linescores'] as List<dynamic>?;
              int firstHalfVal = 0;
              if (linescores != null && linescores.isNotEmpty) {
                final ls0 = linescores[0];
                if (ls0 is Map) {
                  firstHalfVal =
                      _parseScore(ls0['displayValue'] ?? ls0['value']);
                }
              }

              if (tMap['id']?.toString() == teamId) {
                htAtt = firstHalfVal;
              } else {
                htYed = firstHalfVal;
              }
            }
          }
        }
      }

      totalCorners += corners;
      totalFouls += fouls;

      if (i == 0) {
        lastRedCards = red;
      }

      sonMaclar.add({
        'tarih': basic['tarih'],
        'evMi': basic['evMi'],
        'rakip': basic['rakip'],
        'attigi': basic['attigi'],
        'yedigi': basic['yedigi'],
        'ilkYariAttigi': htAtt,
        'ilkYariYedigi': htYed,
        'korner': corners,
        'faul': fouls,
        'sari': yellow,
        'kirmizi': red,
      });
    }

    final double avgCorners = statsCount > 0
        ? double.parse((totalCorners / statsCount).toStringAsFixed(1))
        : 0.0;
    final double avgFouls = statsCount > 0
        ? double.parse((totalFouls / statsCount).toStringAsFixed(1))
        : 0.0;

    return {
      'ad': teamName,
      'sonMaclar': sonMaclar,
      'icSahaFormu': icSahaFormu,
      'deplasmanFormu': deplasmanFormu,
      'ortalamaKorner': avgCorners,
      'ortalamaFaul': avgFouls,
      'sonMactaKirmiziKartSayisi': lastRedCards,
    };
  }

  Future<Map<String, dynamic>> matchData(Match m) async {
    final now = DateTime.now();
    final currentSeasonYear = now.month >= 7 ? now.year : now.year - 1;
    final leagueSlug = m.leagueSlug;

    final homeEventsFuture =
        _fetchTeamScheduleEvents(leagueSlug, m.home.id, currentSeasonYear);
    final awayEventsFuture =
        _fetchTeamScheduleEvents(leagueSlug, m.away.id, currentSeasonYear);

    final results = await Future.wait([homeEventsFuture, awayEventsFuture]);
    final homeScheduleEvents = results[0];
    final awayScheduleEvents = results[1];

    final homeDataFuture = _processTeamData(
        leagueSlug, m.home.id, m.home.name, homeScheduleEvents);
    final awayDataFuture = _processTeamData(
        leagueSlug, m.away.id, m.away.name, awayScheduleEvents);

    final teamResults = await Future.wait([homeDataFuture, awayDataFuture]);
    final homeData = teamResults[0];
    final awayData = teamResults[1];

    final List<Map<String, dynamic>> h2hMatches = [];
    final Set<String> seenH2hIds = {};

    for (final ev in homeScheduleEvents) {
      final competitions = ev['competitions'] as List<dynamic>? ?? [];
      if (competitions.isEmpty) continue;
      final comp = competitions[0] as Map<String, dynamic>? ?? {};
      final status = comp['status'] as Map<String, dynamic>? ??
          ev['status'] as Map<String, dynamic>?;
      final type = status?['type'] as Map<String, dynamic>?;
      final completed = type?['completed'] == true;

      if (!completed) continue;

      final competitors = comp['competitors'] as List<dynamic>? ?? [];
      Map<String, dynamic>? homeComp;
      Map<String, dynamic>? awayComp;

      for (final c in competitors) {
        if (c is Map<String, dynamic>) {
          final tMap = c['team'] as Map<String, dynamic>? ?? {};
          final tId = tMap['id']?.toString() ?? '';
          if (tId == m.home.id) {
            homeComp = c;
          } else if (tId == m.away.id) {
            awayComp = c;
          }
        }
      }

      if (homeComp != null && awayComp != null) {
        final evId = ev['id']?.toString() ?? '';
        if (evId.isNotEmpty && !seenH2hIds.contains(evId)) {
          seenH2hIds.add(evId);

          final dateStr = ev['date']?.toString() ?? '';
          final formattedDate =
              dateStr.length >= 10 ? dateStr.substring(0, 10) : dateStr;

          final hName =
              (homeComp['team'] as Map?)?['displayName']?.toString() ??
                  (homeComp['team'] as Map?)?['name']?.toString() ??
                  m.home.name;
          final aName =
              (awayComp['team'] as Map?)?['displayName']?.toString() ??
                  (awayComp['team'] as Map?)?['name']?.toString() ??
                  m.away.name;

          final isTargetHome = homeComp['homeAway'] == 'home';
          final hScore = _parseScore(homeComp['score']);
          final aScore = _parseScore(awayComp['score']);

          h2hMatches.add({
            'tarih': formattedDate,
            'ev': isTargetHome ? hName : aName,
            'deplasman': isTargetHome ? aName : hName,
            'evGol': isTargetHome ? hScore : aScore,
            'depGol': isTargetHome ? aScore : hScore,
            '_rawDate': DateTime.tryParse(dateStr) ??
                DateTime.fromMillisecondsSinceEpoch(0),
          });
        }
      }
    }

    h2hMatches.sort((a, b) {
      final da = a['_rawDate'] as DateTime;
      final db = b['_rawDate'] as DateTime;
      return db.compareTo(da);
    });

    final formattedH2h = h2hMatches.take(6).map((m) {
      return {
        'tarih': m['tarih'],
        'ev': m['ev'],
        'deplasman': m['deplasman'],
        'evGol': m['evGol'],
        'depGol': m['depGol'],
      };
    }).toList();

    return {
      'evSahibi': homeData,
      'deplasman': awayData,
      'aralarindakiMaclar': formattedH2h,
      'tac': 'veri yok',
      'sakatCezali':
          'Kaynakta sakatlık verisi yok; yalnızca son maçtaki kırmızı kartlar cezalı ipucudur',
    };
  }

  /// ESPN "notes" alanındaki aşama bilgisi (ör. "Final", "Semifinal").
  static String _parseStage(Map<String, dynamic> comp) {
    final notes = comp['notes'];
    if (notes is! List) return '';
    final parts = <String>[];
    for (final n in notes) {
      if (n is Map && n['headline'] is String) parts.add(n['headline'] as String);
    }
    final s = parts.join(' - ');
    return s.length > 80 ? s.substring(0, 80) : s;
  }
}
