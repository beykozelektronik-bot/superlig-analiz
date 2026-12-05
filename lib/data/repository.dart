import '../models.dart';
import 'espn_source.dart';
import 'sportsdb_source.dart';

class Repository {
  final EspnSource _espn;
  final SportsDbSource _backup;

  Repository({EspnSource? espn, SportsDbSource? backup})
      : _espn = espn ?? EspnSource(),
        _backup = backup ?? SportsDbSource();

  Future<List<Match>> upcoming() async {
    try {
      final matches = await _espn.upcoming();
      if (matches.isNotEmpty) {
        return matches;
      }
    } catch (_) {
      // ESPN isteğinde hata alındı, yedek kaynağa geçilecek.
    }

    try {
      final matches = await _backup.upcoming();
      if (matches.isNotEmpty) {
        return matches;
      }
    } catch (_) {
      // Yedek kaynak da hata verdi.
    }

    throw Exception('Gelecek maç verisi alınamadı.');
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
