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

class Match {
  final String id;
  final String source;
  final DateTime date;
  final Team home;
  final Team away;

  const Match({
    required this.id,
    required this.source,
    required this.date,
    required this.home,
    required this.away,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'source': source,
        'date': date.toIso8601String(),
        'home': home.toJson(),
        'away': away.toJson(),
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
