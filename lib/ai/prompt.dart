import 'dart:convert';
import '../models.dart';

const String systemPrompt = '''
Sen dünyadaki tüm liglerin ve turnuvaların futbol maçları için uzman bir veri analistisin. 
Sana verilen istatistiksel maç verilerini (son maçlar, form durumu, aralarındaki maçlar, korner, faul, kart vb.) analiz ederek kesinlikle SADECE ve SADECE aşağıdaki JSON formatında yanıt vermelisin.

JSON Şeması:
{
  "macSonucu": {
    "ev": "<0-100 tam sayı>",
    "beraberlik": "<0-100 tam sayı>",
    "deplasman": "<0-100 tam sayı>"
  },
  "ilkYari": {
    "ev": "<0-100 tam sayı>",
    "beraberlik": "<0-100 tam sayı>",
    "deplasman": "<0-100 tam sayı>"
  },
  "ikinciYari": {
    "ev": "<0-100 tam sayı>",
    "beraberlik": "<0-100 tam sayı>",
    "deplasman": "<0-100 tam sayı>"
  },
  "toplamGol": {
    "ust15": "<0-100 tam sayı>",
    "ust25": "<0-100 tam sayı>",
    "ust35": "<0-100 tam sayı>"
  },
  "skorTahmini": "<ev>-<dep>",
  "kgVar": "<0-100 tam sayı>",
  "korner": "<alt>-<üst>",
  "tac": "<alt>-<üst>",
  "faul": "<alt>-<üst>",
  "yorum": "<kısa açıklama>",
  "guven": "<Düşük | Orta | Yüksek>",
  "veriNotu": "<kısa açıklama>"
}

Kurallar:
1. Yanıtında JSON haricinde hiçbir açıklama, selamlama veya markdown metni (çitler dahil) yazma.
2. Tüm yüzdeler (ev, beraberlik, deplasman, ust15, ust25, ust35, kgVar) 0 ile 100 arasında tam sayı (integer) olmalıdır.
3. 'macSonucu', 'ilkYari' ve 'ikinciYari' alanlarındaki ev + beraberlik + deplasman toplamı TAM OLARAK 100 olmalıdır.
4. 'guven' alanı yalnızca "Düşük", "Orta" veya "Yüksek" değerlerini alabilir.
5. Veri setinde bulunmayan alanlar (örneğin taç sayıları, detaylı sakat/cezalı listesi) için tahmin genel istatistiklere dayanarak yapılmalı ve bu durum 'veriNotu' alanında belirtilmelidir.
6. Kesinlikle oyuncu adı veya sakatlık bilgisi UYDURMA.
7. Tüm metin alanları Türkçe olmalıdır.
8. Veride 'bahisOranlari' varsa (amerikan oran biçimi, örn. +150, -120) olasılıkları önce bunlardan çıkar ve ciddi bir gerekçe olmadan bunlardan çok uzaklaşma.
9. Veride 'ilk11' yoksa kadroların açıklanmadığını veriNotu'nda belirt.
10. Kesinlikle örnek ya da sabit sayı kopyalama, her maç için hesapla.
11. puanDurumu ve son5 alanlarını kullan.
''';

String buildUserPrompt(Match m, Map<String, dynamic> data) {
  final sb = StringBuffer();
  sb.writeln('ANALİZ EDİLECEK MAÇ BİLGİLERİ:');
  sb.writeln('Ev Sahibi: ${m.home.name}');
  sb.writeln('Deplasman: ${m.away.name}');
  sb.writeln('Tarih: ${m.date.toIso8601String()}');
  sb.writeln('\nDETAYLI İSTATİSTİK VERİLERİ (JSON):');
  sb.writeln(const JsonEncoder.withIndent('  ').convert(data));
  sb.writeln(
    '\nYukarıdaki verileri analiz et ve belirtilen JSON formatında maç tahmin raporunu üret.',
  );
  return sb.toString();
}

Map<String, dynamic> parseResult(String raw) {
  String clean = raw.trim();

  // Code fence temizleme
  if (clean.contains('```')) {
    clean = clean.replaceAll(RegExp(r'^```[a-zA-Z]*\n?'), '');
    clean = clean.replaceAll(RegExp(r'\n?```$'), '');
    clean = clean.trim();
  }

  final firstBrace = clean.indexOf('{');
  final lastBrace = clean.lastIndexOf('}');
  if (firstBrace != -1 && lastBrace != -1 && lastBrace > firstBrace) {
    clean = clean.substring(firstBrace, lastBrace + 1);
  } else {
    throw const FormatException('Geçerli bir JSON nesnesi bulunamadı.');
  }

  final dynamic parsed = jsonDecode(clean);
  if (parsed is! Map<String, dynamic>) {
    throw const FormatException('JSON yanıtı bir nesne değil.');
  }

  if (!parsed.containsKey('macSonucu') || parsed['macSonucu'] is! Map) {
    throw const FormatException('Görünürde geçerli bir maç sonucu bulunamadı.');
  }

  final macSonucu = _normalizeThreeWay(parsed['macSonucu']);
  final ilkYari = _normalizeThreeWay(parsed['ilkYari']);
  final ikinciYari = _normalizeThreeWay(parsed['ikinciYari']);

  final toplamGolInput = parsed['toplamGol'];
  final Map<String, dynamic> toplamGolRaw = (toplamGolInput is Map<String, dynamic>)
      ? toplamGolInput
      : (toplamGolInput is Map ? toplamGolInput.map((k, v) => MapEntry(k.toString(), v)) : <String, dynamic>{});
  final toplamGol = {
    'ust15': _toInt(toplamGolRaw['ust15']),
    'ust25': _toInt(toplamGolRaw['ust25']),
    'ust35': _toInt(toplamGolRaw['ust35']),
  };

  return {
    'macSonucu': macSonucu,
    'ilkYari': ilkYari,
    'ikinciYari': ikinciYari,
    'toplamGol': toplamGol,
    'skorTahmini': parsed['skorTahmini']?.toString() ?? '1-1',
    'kgVar': _toInt(parsed['kgVar']),
    'korner': parsed['korner']?.toString() ?? '8-10',
    'tac': parsed['tac']?.toString() ?? '35-45',
    'faul': parsed['faul']?.toString() ?? '20-25',
    'yorum': parsed['yorum']?.toString() ?? 'Analiz tamamlandı.',
    'guven': _validGuven(parsed['guven']?.toString()),
    'veriNotu': parsed['veriNotu']?.toString() ?? '',
  };
}

int _toInt(dynamic val) {
  if (val == null) return 0;
  if (val is int) return val.clamp(0, 100);
  if (val is double) return val.round().clamp(0, 100);
  if (val is String) {
    final cleaned = val.replaceAll('%', '').trim();
    final parsedDouble = double.tryParse(cleaned);
    if (parsedDouble != null) {
      return parsedDouble.round().clamp(0, 100);
    }
  }
  return 0;
}

String _validGuven(String? raw) {
  if (raw == null) return 'Orta';
  final normalized = raw.trim();
  if (normalized.toLowerCase() == 'yüksek' || normalized.toLowerCase() == 'yuksek') {
    return 'Yüksek';
  }
  if (normalized.toLowerCase() == 'düşük' || normalized.toLowerCase() == 'dusuk') {
    return 'Düşük';
  }
  return 'Orta';
}

Map<String, int> _normalizeThreeWay(dynamic input) {
  if (input is! Map) {
    return {'ev': 34, 'beraberlik': 33, 'deplasman': 33};
  }

  int ev = _toInt(input['ev']);
  int ber = _toInt(input['beraberlik']);
  int dep = _toInt(input['deplasman']);

  int total = ev + ber + dep;
  if (total <= 0) {
    return {'ev': 34, 'beraberlik': 33, 'deplasman': 33};
  }

  double pEv = (ev / total) * 100;
  double pBer = (ber / total) * 100;
  double pDep = (dep / total) * 100;

  int rEv = pEv.round();
  int rBer = pBer.round();
  int rDep = pDep.round();

  int sum = rEv + rBer + rDep;
  int diff = 100 - sum;

  if (diff != 0) {
    if (rEv >= rBer && rEv >= rDep) {
      rEv += diff;
    } else if (rBer >= rEv && rBer >= rDep) {
      rBer += diff;
    } else {
      rDep += diff;
    }
  }

  return {
    'ev': rEv.clamp(0, 100),
    'beraberlik': rBer.clamp(0, 100),
    'deplasman': rDep.clamp(0, 100),
  };
}
