class Team {
  final String id;
  final String name;
  final String? logo;

  const Team({
    required this.id,
    required this.name,
    this.logo,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'logo': logo,
      };

  factory Team.fromJson(Map<String, dynamic> json) {
    return Team(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      logo: json['logo'] as String?,
    );
  }
}

class League {
  final String slug;
  final String name;
  final String id;
  final String? logo;
  final String source; // 'espn' | 'sportsdb'
  final String ulke; // ek ligler için sunucunun verdiği Türkçe ülke adı
  final String bayrak; // ek ligler için bayrak kodu (ör. nz)

  const League({
    required this.slug,
    required this.name,
    this.id = '',
    this.logo,
    this.source = 'espn',
    this.ulke = '',
    this.bayrak = '',
  });

  factory League.fromJson(Map<String, dynamic> json) {
    return League(
      slug: json['slug'] as String? ?? '',
      name: json['name'] as String? ?? '',
      id: json['id']?.toString() ?? '',
      logo: json['logo'] as String?,
      source: json['source'] as String? ?? 'espn',
      ulke: json['ulke'] as String? ?? '',
      bayrak: json['bayrak'] as String? ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'slug': slug,
        'name': name,
        'id': id,
        'logo': logo,
        'source': source,
        'ulke': ulke,
        'bayrak': bayrak,
      };

  static const Set<String> _internationalPrefixes = {
    'uefa',
    'fifa',
    'conmebol',
    'caf',
    'afc',
    'concacaf',
    'aff',
    'club',
    'global',
    'friendly',
    'nonfifa',
    'campeones',
    'all',
  };

  static const Map<String, String> _countryMap = {
    'tur': 'Türkiye',
    'eng': 'İngiltere',
    'esp': 'İspanya',
    'ita': 'İtalya',
    'ger': 'Almanya',
    'fra': 'Fransa',
    'ned': 'Hollanda',
    'por': 'Portekiz',
    'bel': 'Belçika',
    'sco': 'İskoçya',
    'gre': 'Yunanistan',
    'aut': 'Avusturya',
    'sui': 'İsviçre',
    'den': 'Danimarka',
    'swe': 'İsveç',
    'nor': 'Norveç',
    'rus': 'Rusya',
    'ukr': 'Ukrayna',
    'pol': 'Polonya',
    'cze': 'Çekya',
    'cro': 'Hırvatistan',
    'srb': 'Sırbistan',
    'rou': 'Romanya',
    'bul': 'Bulgaristan',
    'hun': 'Macaristan',
    'arg': 'Arjantin',
    'bra': 'Brezilya',
    'usa': 'ABD',
    'mex': 'Meksika',
    'jpn': 'Japonya',
    'kor': 'Güney Kore',
    'ksa': 'Suudi Arabistan',
    'sau': 'Suudi Arabistan',
    'rsa': 'Güney Afrika',
    'aus': 'Avustralya',
    'egy': 'Mısır',
    'mar': 'Fas',
    'col': 'Kolombiya',
    'chi': 'Şili',
    'uru': 'Uruguay',
    'par': 'Paraguay',
    'per': 'Peru',
    'ecu': 'Ekvador',
    'wal': 'Galler',
    'nir': 'Kuzey İrlanda',
    'irl': 'İrlanda',
    'fin': 'Finlandiya',
    'isl': 'İzlanda',
    'cyp': 'Kıbrıs',
    'isr': 'İsrail',
    'chn': 'Çin',
    'ind': 'Hindistan',
    'qat': 'Katar',
    'uae': 'Birleşik Arap Emirlikleri',
  };

  static const Map<String, String> _flagMap = {
    'tur': 'tr',
    'eng': 'gb-eng',
    'sco': 'gb-sct',
    'wal': 'gb-wls',
    'nir': 'gb-nir',
    'irl': 'ie',
    'esp': 'es',
    'ita': 'it',
    'ger': 'de',
    'fra': 'fr',
    'ned': 'nl',
    'por': 'pt',
    'bel': 'be',
    'gre': 'gr',
    'aut': 'at',
    'sui': 'ch',
    'den': 'dk',
    'swe': 'se',
    'nor': 'no',
    'rus': 'ru',
    'ukr': 'ua',
    'pol': 'pl',
    'cze': 'cz',
    'cro': 'hr',
    'srb': 'rs',
    'rou': 'ro',
    'bul': 'bg',
    'hun': 'hu',
    'arg': 'ar',
    'bra': 'br',
    'usa': 'us',
    'mex': 'mx',
    'jpn': 'jp',
    'kor': 'kr',
    'ksa': 'sa',
    'sau': 'sa',
    'rsa': 'za',
    'aus': 'au',
    'egy': 'eg',
    'mar': 'ma',
    'col': 'co',
    'chi': 'cl',
    'uru': 'uy',
    'par': 'py',
    'per': 'pe',
    'ecu': 'ec',
    'fin': 'fi',
    'isl': 'is',
    'cyp': 'cy',
    'isr': 'il',
    'chn': 'cn',
    'ind': 'in',
    'qat': 'qa',
    'uae': 'ae',
  };

  String get country {
    if (ulke.isNotEmpty) return ulke;
    final prefix = slug.contains('.') ? slug.split('.').first.toLowerCase() : slug.toLowerCase();
    if (_internationalPrefixes.contains(prefix)) {
      return 'Uluslararası';
    }
    return _countryMap[prefix] ?? (prefix.isNotEmpty ? prefix[0].toUpperCase() + prefix.substring(1) : 'Diğer');
  }

  String? get flagUrl {
    if (bayrak.isNotEmpty) {
      return RegExp(r'^[a-z]{2}(-[a-z]{3})?$').hasMatch(bayrak) ? 'https://flagcdn.com/w40/$bayrak.png' : null;
    }
    final prefix = slug.contains('.') ? slug.split('.').first.toLowerCase() : slug.toLowerCase();
    if (_internationalPrefixes.contains(prefix)) {
      return null;
    }
    final iso2 = _flagMap[prefix];
    if (iso2 == null) {
      return null;
    }
    return 'https://flagcdn.com/w40/$iso2.png';
  }
}

class Match {
  final String id;
  final String source;
  final DateTime date;
  final Team home;
  final Team away;
  final String leagueSlug;
  final String leagueName;
  final String? leagueLogo;
  final String stage; // turnuva aşaması (ör. "Final"); fiyat hesabında kullanılır
  final String spor; // 'futbol' | 'basketbol' | 'tenis' | 'at'
  final String ulke; // basketbol/tenis listesinde gruplama için (ör. 'İspanya', 'ATP')

  const Match({
    required this.id,
    required this.source,
    required this.date,
    required this.home,
    required this.away,
    this.leagueSlug = '',
    this.leagueName = '',
    this.leagueLogo,
    this.stage = '',
    this.spor = 'futbol',
    this.ulke = '',
  });

  bool get futbol => spor == 'futbol';

  Map<String, dynamic> toJson() => {
        'id': id,
        'source': source,
        'spor': spor,
        'ulke': ulke,
        'stage': stage,
        'date': date.toIso8601String(),
        'home': home.toJson(),
        'away': away.toJson(),
        'leagueSlug': leagueSlug,
        'leagueName': leagueName,
        'leagueLogo': leagueLogo,
      };

  factory Match.fromJson(Map<String, dynamic> json) {
    return Match(
      id: json['id'] as String? ?? '',
      source: json['source'] as String? ?? '',
      date: json['date'] != null
          ? DateTime.tryParse(json['date'] as String) ?? DateTime.now()
          : DateTime.now(),
      home: Team.fromJson((json['home'] as Map<String, dynamic>?) ?? {}),
      away: Team.fromJson((json['away'] as Map<String, dynamic>?) ?? {}),
      stage: json['stage'] as String? ?? '',
      spor: json['spor'] as String? ?? 'futbol',
      ulke: json['ulke'] as String? ?? '',
      leagueSlug: json['leagueSlug'] as String? ?? '',
      leagueName: json['leagueName'] as String? ?? '',
      leagueLogo: json['leagueLogo'] as String?,
    );
  }
}

class Analysis {
  final String id;
  final String title;
  final String provider;
  final String text;
  final Map<String, dynamic> result;
  final DateTime createdAt;

  const Analysis({
    required this.id,
    required this.title,
    required this.provider,
    required this.text,
    required this.result,
    required this.createdAt,
  });

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'title': title,
      'provider': provider,
      'text': text,
      'result': result,
      'createdAt': createdAt.toIso8601String(),
    };
  }

  factory Analysis.fromJson(Map<String, dynamic> json) {
    return Analysis(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      provider: json['provider'] as String? ?? '',
      text: json['text'] as String? ?? '',
      result: (json['result'] as Map<String, dynamic>?) ?? <String, dynamic>{},
      createdAt: json['createdAt'] != null
          ? DateTime.tryParse(json['createdAt'] as String) ?? DateTime.now()
          : DateTime.now(),
    );
  }
}
