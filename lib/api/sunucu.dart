import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:math';
import 'dart:typed_data';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import '../models.dart';
part 'sunucu_ek.dart';

/// Sunucudan gelen Türkçe hata mesajı.
class SunucuHata implements Exception {
  final String mesaj;
  final int durum;
  final Map<String, dynamic> ek;
  const SunucuHata(this.mesaj, {this.durum = 0, this.ek = const {}});

  bool get oturumYok => durum == 401;
  bool get dogrulanmadi => ek['dogrulanmadi'] == true;
  bool get yetersizKredi => ek['yetersiz'] == true;

  @override
  String toString() => mesaj;
}

class Kullanici {
  final String eposta;
  final int kredi;
  final bool dogrulandi;
  final int ucretsizHak;
  final bool sinirsiz;
  const Kullanici({required this.eposta, required this.kredi, required this.dogrulandi, this.ucretsizHak = 0, this.sinirsiz = false});

  factory Kullanici.fromJson(Map<String, dynamic> j) => Kullanici(
        eposta: j['eposta'] as String? ?? '',
        kredi: (j['kredi'] as num?)?.toInt() ?? 0,
        dogrulandi: j['dogrulandi'] == true,
        ucretsizHak: (j['ucretsizHak'] as num?)?.toInt() ?? 0,
        sinirsiz: j['sinirsiz'] == true,
      );

  /// Üst çubukta gösterilecek kısa bakiye yazısı
  String get bakiyeYazi => sinirsiz ? 'Sınırsız' : (ucretsizHak > 0 && kredi == 0 ? '$ucretsizHak ücretsiz' : '$kredi');
}

class Paket {
  final String id;
  final int tutar;
  final int kredi;
  const Paket({required this.id, required this.tutar, required this.kredi});
  factory Paket.fromJson(Map<String, dynamic> j) => Paket(
        id: j['id'] as String? ?? '',
        tutar: (j['tutar'] as num?)?.toInt() ?? 0,
        kredi: (j['kredi'] as num?)?.toInt() ?? 0,
      );
}

class HavaleBilgisi {
  final String iban;
  final String ibanAd;
  final String banka;
  const HavaleBilgisi({this.iban = '', this.ibanAd = '', this.banka = ''});
  factory HavaleBilgisi.fromJson(Map<String, dynamic> j) => HavaleBilgisi(
        iban: j['iban'] as String? ?? '',
        ibanAd: j['ibanAd'] as String? ?? '',
        banka: j['banka'] as String? ?? '',
      );
}

class Odeme {
  final int id;
  final String kod;
  final int tutar;
  final int kredi;
  final String durum;
  final DateTime? tarih;
  final int dekontSayisi;
  const Odeme({required this.id, required this.kod, required this.tutar, required this.kredi, required this.durum, this.tarih, this.dekontSayisi = 0});
  factory Odeme.fromJson(Map<String, dynamic> j) => Odeme(
        id: (j['id'] as num?)?.toInt() ?? 0,
        kod: j['kod'] as String? ?? '',
        tutar: (j['tutar'] as num?)?.toInt() ?? 0,
        kredi: (j['kredi'] as num?)?.toInt() ?? 0,
        durum: j['durum'] as String? ?? '',
        tarih: j['olusturma'] is num ? DateTime.fromMillisecondsSinceEpoch((j['olusturma'] as num).toInt()) : null,
        dekontSayisi: (j['dekont_sayisi'] as num?)?.toInt() ?? 0,
      );

  String get durumYazi => const {
        'bekliyor': 'Onay bekliyor',
        'onaylandi': 'Onaylandı',
        'reddedildi': 'Reddedildi',
        'iptal': 'İptal edildi',
      }[durum] ?? durum;
}

class FiyatBilgisi {
  final int fiyat;
  final String kategori;
  final String aciklama;
  final int kredi;
  final bool yeterli;
  final bool ucretsiz;
  final bool sinirsiz;
  final int kalanUcretsiz;
  final int normalFiyat;
  const FiyatBilgisi({required this.fiyat, required this.kategori, required this.aciklama, required this.kredi, required this.yeterli,
      this.ucretsiz = false, this.sinirsiz = false, this.kalanUcretsiz = 0, this.normalFiyat = 0});
  factory FiyatBilgisi.fromJson(Map<String, dynamic> j) => FiyatBilgisi(
        fiyat: (j['fiyat'] as num?)?.toInt() ?? 0,
        kategori: j['kategori'] as String? ?? 'normal',
        aciklama: j['aciklama'] as String? ?? '',
        kredi: (j['kredi'] as num?)?.toInt() ?? 0,
        yeterli: j['yeterli'] == true,
        ucretsiz: j['ucretsiz'] == true,
        sinirsiz: j['sinirsiz'] == true,
        kalanUcretsiz: (j['kalanUcretsiz'] as num?)?.toInt() ?? 0,
        normalFiyat: (j['normalFiyat'] as num?)?.toInt() ?? 0,
      );
}

class AnalizSonucu {
  final Map<String, dynamic> sonuc;
  final String kaynak;
  final int kredi;
  const AnalizSonucu({required this.sonuc, required this.kaynak, required this.kredi});
}

/// Anında Maç Analizi sunucusu ile konuşan istemci. Tüm kredi işlemleri sunucuda yapılır.
class SunucuApi {
  SunucuApi._();
  static final SunucuApi instance = SunucuApi._();

  static const String adres = String.fromEnvironment('SUNUCU_URL', defaultValue: 'https://mac.anindaustam.com.tr');
  static const String _tokenAnahtari = 'oturum_token';

  final FlutterSecureStorage _depo = const FlutterSecureStorage();
  http.Client _istemci = http.Client();
  String? _token;

  /// Testler için
  set istemci(http.Client c) => _istemci = c;

  Future<String?> token() async => _token ??= await _depo.read(key: _tokenAnahtari);
  Future<bool> oturumVar() async => (await token())?.isNotEmpty == true;

  Future<void> _tokenKaydet(String? t) async {
    _token = t;
    if (t == null || t.isEmpty) {
      await _depo.delete(key: _tokenAnahtari);
    } else {
      await _depo.write(key: _tokenAnahtari, value: t);
    }
  }

  Future<Map<String, dynamic>> _istek(String yol, {Map<String, dynamic>? govde, Duration sure = const Duration(seconds: 25)}) async {
    final t = await token();
    final basliklar = <String, String>{
      if (govde != null) 'Content-Type': 'application/json',
      if (t != null && t.isNotEmpty) 'Authorization': 'Bearer $t',
    };
    final uri = Uri.parse('$adres$yol');
    http.Response r;
    try {
      r = govde == null
          ? await _istemci.get(uri, headers: basliklar).timeout(sure)
          : await _istemci.post(uri, headers: basliklar, body: jsonEncode(govde)).timeout(sure);
    } on TimeoutException {
      throw const SunucuHata('Sunucu zamanında cevap vermedi. İnternet bağlantınızı kontrol edip tekrar deneyin.');
    } catch (_) {
      throw const SunucuHata('Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.');
    }
    Map<String, dynamic> v = {};
    try {
      final d = jsonDecode(utf8.decode(r.bodyBytes));
      if (d is Map<String, dynamic>) v = d;
    } catch (_) {}
    if (r.statusCode >= 200 && r.statusCode < 300) return v;
    if (r.statusCode == 401 && t != null) await _tokenKaydet(null);
    throw SunucuHata(v['hata'] as String? ?? 'Beklenmeyen hata (${r.statusCode}).', durum: r.statusCode, ek: v);
  }

  // ---------- Hesap ----------
  Future<String> kayit(String eposta, String parola) async =>
      (await _istek('/api/kayit', govde: {'eposta': eposta, 'parola': parola}))['mesaj'] as String? ?? '';

  Future<Kullanici> dogrula(String eposta, String kod) async {
    final v = await _istek('/api/dogrula', govde: {'eposta': eposta, 'kod': kod, 'cihaz': _cihaz()});
    await _tokenKaydet(v['token'] as String?);
    return Kullanici.fromJson(v['kullanici'] as Map<String, dynamic>);
  }

  Future<String> kodTekrar(String eposta) async =>
      (await _istek('/api/kod-tekrar', govde: {'eposta': eposta}))['mesaj'] as String? ?? '';

  Future<Kullanici> giris(String eposta, String parola) async {
    final v = await _istek('/api/giris', govde: {'eposta': eposta, 'parola': parola, 'cihaz': _cihaz()});
    await _tokenKaydet(v['token'] as String?);
    return Kullanici.fromJson(v['kullanici'] as Map<String, dynamic>);
  }

  Future<void> cikis() async {
    try {
      await _istek('/api/cikis', govde: {});
    } catch (_) {}
    await _tokenKaydet(null);
  }

  Future<String> parolaUnuttum(String eposta) async =>
      (await _istek('/api/parola-unuttum', govde: {'eposta': eposta}))['mesaj'] as String? ?? '';

  Future<String> parolaSifirla(String eposta, String kod, String parola) async =>
      (await _istek('/api/parola-sifirla', govde: {'eposta': eposta, 'kod': kod, 'parola': parola}))['mesaj'] as String? ?? '';

  Future<Kullanici> ben() async => Kullanici.fromJson((await _istek('/api/ben'))['kullanici'] as Map<String, dynamic>);

  // ---------- Kredi ----------
  int _fiyatNormal = 10;
  int _fiyatOzel = 15;

  /// Son paketler() çağrısında öğrenilen analiz fiyatları (normal, özel).
  Future<(int, int)> fiyatlar() async => (_fiyatNormal, _fiyatOzel);

  Future<(List<Paket>, HavaleBilgisi)> paketler() async {
    final v = await _istek('/api/paketler');
    _fiyatNormal = (v['fiyatNormal'] as num?)?.toInt() ?? _fiyatNormal;
    _fiyatOzel = (v['fiyatOzel'] as num?)?.toInt() ?? _fiyatOzel;
    final liste = (v['paketler'] as List? ?? []).whereType<Map<String, dynamic>>().map(Paket.fromJson).toList();
    return (liste, HavaleBilgisi.fromJson(v));
  }

  Future<(Odeme, HavaleBilgisi)> odemeOlustur(String paketId) async {
    final v = await _istek('/api/odeme', govde: {'paketId': paketId});
    return (Odeme.fromJson(v['odeme'] as Map<String, dynamic>), HavaleBilgisi.fromJson(v));
  }

  Future<(List<Odeme>, HavaleBilgisi)> odemelerim() async {
    final v = await _istek('/api/odemelerim');
    final liste = (v['odemeler'] as List? ?? []).whereType<Map<String, dynamic>>().map(Odeme.fromJson).toList();
    return (liste, HavaleBilgisi.fromJson(v));
  }

  Future<void> odemeIptal(int id) async => _istek('/api/odeme/iptal', govde: {'id': id});

  /// Havale dekontunu (JPG, PNG veya PDF, en fazla 5 MB) yükler; yöneticiye e-postayla gider.
  Future<String> dekontYukle(int odemeId, Uint8List veri) async {
    if (veri.length > 5 * 1024 * 1024) throw const SunucuHata('Dosya çok büyük (en fazla 5 MB).');
    final v = await _istek('/api/odeme/dekont',
        govde: {'id': odemeId, 'veri': base64Encode(veri)}, sure: const Duration(seconds: 90));
    return v['mesaj'] as String? ?? 'Dekontunuz alındı.';
  }

  // ---------- Ek ligler ----------
  /// ESPN'de olmayan ligler (sunucu TheSportsDB'den toplar). Oturum yoksa boş liste.
  Future<List<League>> ekLigler() async {
    if (!await oturumVar()) return const [];
    final v = await _istek('/api/spor/ligler');
    final liste = <League>[];
    for (final l in (v['ligler'] as List? ?? const [])) {
      if (l is! Map) continue;
      final slug = l['slug']?.toString() ?? '';
      final id = l['id']?.toString() ?? '';
      if (slug.isEmpty || id.isEmpty) continue;
      liste.add(League(
        slug: slug,
        name: l['ad']?.toString() ?? '',
        id: id,
        logo: l['logo'] as String?,
        source: 'sportsdb',
        ulke: l['ulke']?.toString() ?? '',
        bayrak: l['bayrak']?.toString() ?? '',
      ));
    }
    return liste;
  }

  // ---------- Analiz ----------
  static Map<String, dynamic> macBilgisi(Match m) => {
        'id': m.id.length > 40 ? m.id.substring(0, 40) : m.id,
        'ev': m.home.name,
        'deplasman': m.away.name,
        'ligSlug': m.leagueSlug,
        'lig': m.leagueName,
        'tarih': m.date.toUtc().toIso8601String(),
        'asama': m.stage,
        'spor': m.spor,
      };

  Future<FiyatBilgisi> analizFiyat(Match m) async =>
      FiyatBilgisi.fromJson(await _istek('/api/analiz/fiyat', govde: {'mac': macBilgisi(m)}));

  Future<AnalizSonucu> analiz(Match m, Map<String, dynamic> veri, int fiyat, String istekId) async {
    final v = await _istek('/api/analiz',
        govde: {'istekId': istekId, 'mac': macBilgisi(m), 'veri': veri, 'fiyat': fiyat}, sure: const Duration(seconds: 170));
    return AnalizSonucu(
      sonuc: (v['sonuc'] as Map<String, dynamic>?) ?? {},
      kaynak: v['kaynak'] as String? ?? '',
      kredi: (v['kredi'] as num?)?.toInt() ?? 0,
    );
  }

  static String istekIdUret() {
    final r = Random.secure();
    return List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
  }

  String _cihaz() {
    try {
      return Platform.operatingSystem;
    } catch (_) {
      return 'uygulama';
    }
  }
}
