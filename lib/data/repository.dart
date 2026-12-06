import '../models.dart';
import 'espn_source.dart';
import 'leagues.dart';
import 'sportsdb_source.dart';

class Repository {
  final EspnSource _espn;
  final SportsDbSource _backup;

  Repository({EspnSource? espn, SportsDbSource? backup})
      : _espn = espn ?? EspnSource(),
        _backup = backup ?? SportsDbSource();

  Future<List<Match>> today(List<League> catalog) async {
    final List<Match> matches = [];
    final Set<String> seenIds = {};
    bool espnFailed = false;
    final now = DateTime.now();
    final localToday = DateTime(now.year, now.month, now.day);

    bool isToday(DateTime dt) {
      final local = dt.toLocal();
      return local.year == localToday.year &&
          local.month == localToday.month &&
          local.day == localToday.day;
    }

    try {
      final espnMatches = await _espn.today(catalog);
      for (final m in espnMatches) {
        if (seenIds.add(m.id)) {
          matches.add(m);
        }
      }
    } catch (_) {
      espnFailed = true;
    }

    final List<League> backupLeaguesToFetch = [];
    // Ek liglerin (yüzlerce) hepsi "Bugün" için taranmaz; onlar lig seçilince gelir.
    for (final l in catalog) {
      if (espnFailed && l.slug == 'tur.1') {
        backupLeaguesToFetch.add(l);
      }
    }

    for (final extraLeague in LeagueCatalog.extra) {
      if (!backupLeaguesToFetch.any((l) => l.slug == extraLeague.slug)) {
        backupLeaguesToFetch.add(extraLeague);
      }
    }

    if (espnFailed && !backupLeaguesToFetch.any((l) => l.slug == 'tur.1')) {
      backupLeaguesToFetch.add(const League(
        slug: 'tur.1',
        name: 'Süper Lig',
        id: '4339',
        source: 'sportsdb',
      ));
    }

    for (final league in backupLeaguesToFetch) {
      try {
        final extraMatches = await _backup.upcoming(league);
        for (final m in extraMatches) {
          if (isToday(m.date) && seenIds.add('${m.source}_${m.id}')) {
            matches.add(m);
          }
        }
      } catch (_) {
        // Hata yutulur
      }
    }

    if (matches.isEmpty && espnFailed) {
      throw Exception('Bugünkü maç verileri alınamadı.');
    }

    matches.sort((a, b) => a.date.compareTo(b.date));
    return matches;
  }

  Future<List<Match>> upcoming(League league) async {
    if (league.source == 'sportsdb') {
      try {
        return await _backup.upcoming(league);
      } catch (_) {
        return [];
      }
    }

    try {
      final matches = await _espn.upcoming(league);
      if (matches.isNotEmpty) {
        return matches;
      }
    } catch (_) {
      // ESPN isteğinde hata veya boş veri alındı, yedek kaynağa geçilecek.
    }

    try {
      return await _backup.upcoming(league);
    } catch (_) {
      return [];
    }
  }

  Future<Map<String, dynamic>> matchData(Match m) async {
    if (m.source == 'sportsdb') {
      try {
        final data = await _backup.matchData(m);
        final result = Map<String, dynamic>.from(data);
        result['kaynak'] = 'sportsdb';
        return result;
      } catch (_) {
        return {
          'evSahibi': {'ad': m.home.name, 'sonMaclar': []},
          'deplasman': {'ad': m.away.name, 'sonMaclar': []},
          'aralarindakiMaclar': [],
          'tac': 'veri yok',
          'sakatCezali': 'veri yok',
          'uyari': 'Maç detay verileri alınamadı.',
          'kaynak': 'sportsdb',
        };
      }
    }

    try {
      final data = await _espn.matchData(m);
      final result = Map<String, dynamic>.from(data);
      result['kaynak'] = 'espn';

      final evSon = (result['evSahibi'] as Map<String, dynamic>?)?['sonMaclar'] as List?;
      final depSon = (result['deplasman'] as Map<String, dynamic>?)?['sonMaclar'] as List?;

      if ((evSon == null || evSon.isEmpty) && (depSon == null || depSon.isEmpty)) {
        result['uyari'] = 'Maç detay verisi eksik.';
      }

      return result;
    } catch (_) {
      return {
        'evSahibi': {'ad': m.home.name, 'sonMaclar': []},
        'deplasman': {'ad': m.away.name, 'sonMaclar': []},
        'aralarindakiMaclar': [],
        'tac': 'veri yok',
        'sakatCezali': 'veri yok',
        'uyari': 'Maç detay verileri alınamadı.',
        'kaynak': 'espn',
      };
    }
  }
}
