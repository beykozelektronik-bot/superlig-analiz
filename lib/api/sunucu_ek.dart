part of 'sunucu.dart';

class Favori {
  final int id;
  final Map<String, dynamic> mac;
  final String durum;
  final Map<String, dynamic>? analiz;
  final Map<String, dynamic>? ozet;
  final bool okundu;
  final DateTime? baslangic;
  final String? hata;

  Favori({
    required this.id,
    required this.mac,
    required this.durum,
    this.analiz,
    this.ozet,
    required this.okundu,
    this.baslangic,
    this.hata,
  });

  factory Favori.fromJson(Map<String, dynamic> json) {
    final macHam = json['mac'];
    final macMap = macHam is Map<String, dynamic>
        ? macHam
        : (macHam is Map ? Map<String, dynamic>.from(macHam) : <String, dynamic>{});

    final analizHam = json['analiz'];
    final analizMap = analizHam is Map<String, dynamic>
        ? analizHam
        : (analizHam is Map ? Map<String, dynamic>.from(analizHam) : null);

    final ozetHam = json['ozet'];
    final ozetMap = ozetHam is Map<String, dynamic>
        ? ozetHam
        : (ozetHam is Map ? Map<String, dynamic>.from(ozetHam) : null);

    final baslangicHam = json['baslangic'];
    final DateTime? baslangicTarihi = baslangicHam is num
        ? DateTime.fromMillisecondsSinceEpoch(baslangicHam.toInt())
        : null;

    final okunduDeger = json['okundu'];
    final bool okunduMu = okunduDeger == 1 || okunduDeger == true;

    return Favori(
      id: (json['id'] as num?)?.toInt() ?? 0,
      mac: macMap,
      durum: json['durum'] as String? ?? 'bekliyor',
      analiz: analizMap,
      ozet: ozetMap,
      okundu: okunduMu,
      baslangic: baslangicTarihi,
      hata: json['hata'] as String?,
    );
  }

  String get durumMetni {
    switch (durum) {
      case 'bekliyor':
        return 'Kadro bekleniyor';
      case 'analiz-ediliyor':
        return 'Analiz ediliyor';
      case 'hazir':
        return 'Analiz hazır';
      case 'kredi-yetersiz':
        return 'Kredi yetersiz';
      case 'hata':
        return 'Analiz yapılamadı';
      case 'bitti':
        return 'Maç bitti';
      default:
        return durum;
    }
  }

  String get baslik => '${mac['ev'] ?? ''} - ${mac['deplasman'] ?? ''}';
}

class SurumBilgisi {
  final String surum;
  final int kod;
  final String adres;
  final String sha256;
  final String notlar;

  SurumBilgisi({
    required this.surum,
    required this.kod,
    required this.adres,
    required this.sha256,
    required this.notlar,
  });

  factory SurumBilgisi.fromJson(Map<String, dynamic> json) {
    return SurumBilgisi(
      surum: json['surum'] as String? ?? '',
      kod: (json['kod'] as num?)?.toInt() ?? 0,
      adres: json['adres'] as String? ?? '',
      sha256: json['sha256'] as String? ?? '',
      notlar: json['notlar'] as String? ?? '',
    );
  }
}

extension SunucuEk on SunucuApi {
  Future<List<Favori>> favoriler() async {
    final v = await _istek('/api/favoriler');
    final liste = v['favoriler'];
    if (liste is! List) return <Favori>[];
    return liste
        .whereType<Map>()
        .map((e) => Favori.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<Favori> favoriEkle(Match m) async {
    final v = await _istek(
      '/api/favoriler',
      govde: {'mac': SunucuApi.macBilgisi(m)},
    );
    final favoriJson = v['favori'];
    if (favoriJson is Map<String, dynamic>) {
      return Favori.fromJson(favoriJson);
    } else if (favoriJson is Map) {
      return Favori.fromJson(Map<String, dynamic>.from(favoriJson));
    }
    throw Exception('Favori verisi geçerli değil');
  }

  Future<void> favoriSil(int id) async {
    await _istek('/api/favoriler/sil', govde: {'id': id});
  }

  Future<void> favoriOkundu(int id) async {
    await _istek('/api/favoriler/okundu', govde: {'id': id});
  }

  Future<SurumBilgisi?> surum(String platform) async {
    final yol = '/api/surum?platform=' + Uri.encodeQueryComponent(platform);
    final v = await _istek(yol);
    if (v['yok'] == true) {
      return null;
    }
    return SurumBilgisi.fromJson(v);
  }
}

/// Basketbol, tenis ve at yarışı listesinin sunucudan gelen hali.
class SporListesi {
  final List<Match> maclar;
  final bool hazir;
  final String mesaj;
  final String kaynak;
  const SporListesi({required this.maclar, this.hazir = true, this.mesaj = '', this.kaynak = ''});

  /// Sunucu cevabını çözer (test edilebilsin diye ayrı).
  factory SporListesi.fromJson(String spor, Map<String, dynamic> v) {
    final liste = <Match>[];
    for (final e in (v['maclar'] as List?) ?? const []) {
      if (e is! Map) continue;
      final j = Map<String, dynamic>.from(e);
      final id = j['id']?.toString() ?? '';
      final tarih = DateTime.tryParse(j['tarih']?.toString() ?? '');
      if (id.isEmpty || tarih == null) continue;
      liste.add(Match(
        id: id,
        source: 'sunucu',
        spor: spor,
        date: tarih.toLocal(),
        home: Team(id: '', name: j['ev']?.toString() ?? '', logo: j['evLogo'] as String?),
        away: Team(id: '', name: j['deplasman']?.toString() ?? '', logo: j['depLogo'] as String?),
        leagueSlug: j['ligSlug']?.toString() ?? '',
        leagueName: j['lig']?.toString() ?? '',
        stage: j['asama']?.toString() ?? '',
        ulke: j['ulke']?.toString() ?? '',
      ));
    }
    return SporListesi(
      maclar: liste,
      hazir: v['hazir'] != false,
      mesaj: v['mesaj']?.toString() ?? '',
      kaynak: v['kaynak']?.toString() ?? '',
    );
  }
}

extension SunucuSpor on SunucuApi {
  /// spor: 'basketbol' | 'tenis' | 'at'
  Future<SporListesi> sporMaclari(String spor) async {
    try {
      final v = await _istek('/api/sporlar/maclar?spor=${Uri.encodeQueryComponent(spor)}', sure: const Duration(seconds: 40));
      return SporListesi.fromJson(spor, v);
    } on SunucuHata catch (e) {
      // Eski sunucuda bu uç nokta yok
      if (e.durum == 404) throw const SunucuHata('Sunucu henüz yeni sürüme güncellenmedi. Lütfen biraz sonra tekrar deneyin.', durum: 404);
      rethrow;
    }
  }
}
