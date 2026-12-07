import 'package:flutter/material.dart';
import '../theme.dart';

/// Basketbol, tenis ve at yarışı analiz sonucunu gösteren kartlar.
/// Futbol sonucu analiz ekranındaki eski kartlarla aynen gösterilir.
class SporSonucKartlari extends StatelessWidget {
  final Map<String, dynamic> result;
  const SporSonucKartlari({super.key, required this.result});

  static bool destekler(Map<String, dynamic> r) => const {'basketbol', 'tenis', 'at'}.contains(r['spor']);

  Map<String, dynamic>? _harita(String alan) {
    final v = result[alan];
    return v is Map ? Map<String, dynamic>.from(v) : null;
  }

  int _sayi(dynamic v, [int varsayilan = 0]) => v is num ? v.round() : int.tryParse('$v') ?? varsayilan;

  String _cizgi(dynamic v) {
    if (v is! num) return '-';
    final s = v == v.roundToDouble() ? v.toInt().toString() : v.toString();
    return s.replaceAll('.', ',');
  }

  String get _ev => (_harita('taraflar')?['ev'] ?? 'Ev sahibi').toString();
  String get _dep => (_harita('taraflar')?['deplasman'] ?? 'Deplasman').toString();

  @override
  Widget build(BuildContext context) {
    final spor = result['spor'];
    final kartlar = <Widget>[
      if (spor == 'basketbol') ..._basketbol(context),
      if (spor == 'tenis') ..._tenis(context),
      if (spor == 'at') ..._at(context),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final k in kartlar) ...[k, const SizedBox(height: 16)],
      ],
    );
  }

  // ---------- Basketbol ----------
  List<Widget> _basketbol(BuildContext context) {
    final kazanan = _harita('kazanan') ?? const {};
    final iy = _harita('ilkYari');
    final toplam = _harita('toplamSayi');
    final handikap = _harita('handikap');
    final skor = result['skorTahmini']?.toString() ?? '';
    return [
      _kart(context, 'Maçı Kim Kazanır? (uzatmalar dahil)', [
        _ikiliBar(_ev, _sayi(kazanan['ev'], 50), _dep, _sayi(kazanan['deplasman'], 50)),
        if (skor.isNotEmpty) ...[const SizedBox(height: 12), _satir('Skor tahmini', skor)],
      ]),
      if (iy != null) _kart(context, 'İlk Yarı', [_ikiliBar(_ev, _sayi(iy['ev'], 50), _dep, _sayi(iy['deplasman'], 50))]),
      if (toplam != null)
        _kart(context, 'Toplam Sayı', [
          _ikiliBar('${_cizgi(toplam['cizgi'])} Üst', _sayi(toplam['ust'], 50), '${_cizgi(toplam['cizgi'])} Alt', 100 - _sayi(toplam['ust'], 50)),
        ]),
      if (handikap != null)
        _kart(context, 'Handikap', [
          _ikiliBar('$_ev ${_isaretli(handikap['cizgi'])}', _sayi(handikap['evKarsilar'], 50), '$_dep ${_isaretli(handikap['cizgi'], ters: true)}',
              100 - _sayi(handikap['evKarsilar'], 50)),
        ]),
    ];
  }

  String _isaretli(dynamic v, {bool ters = false}) {
    if (v is! num) return '';
    final n = ters ? -v : v;
    return n > 0 ? '+${_cizgi(n)}' : _cizgi(n);
  }

  // ---------- Tenis ----------
  List<Widget> _tenis(BuildContext context) {
    final kazanan = _harita('kazanan') ?? const {};
    final ilkSet = _harita('ilkSet');
    final toplamSet = _harita('toplamSet');
    final toplamOyun = _harita('toplamOyun');
    final setSkoru = result['setSkoru']?.toString() ?? '';
    return [
      _kart(context, 'Maçı Kim Kazanır?', [
        _ikiliBar(_ev, _sayi(kazanan['ev'], 50), _dep, _sayi(kazanan['deplasman'], 50)),
        if (setSkoru.isNotEmpty) ...[const SizedBox(height: 12), _satir('Set skoru tahmini', setSkoru)],
      ]),
      if (ilkSet != null) _kart(context, 'İlk Set', [_ikiliBar(_ev, _sayi(ilkSet['ev'], 50), _dep, _sayi(ilkSet['deplasman'], 50))]),
      if (toplamSet != null || toplamOyun != null)
        _kart(context, 'Set ve Oyun Sayısı', [
          if (toplamSet != null)
            _ikiliBar('${_cizgi(toplamSet['cizgi'])} Set Üst', _sayi(toplamSet['ust'], 50), 'Alt', 100 - _sayi(toplamSet['ust'], 50)),
          if (toplamSet != null && toplamOyun != null) const SizedBox(height: 14),
          if (toplamOyun != null)
            _ikiliBar('${_cizgi(toplamOyun['cizgi'])} Oyun Üst', _sayi(toplamOyun['ust'], 50), 'Alt', 100 - _sayi(toplamOyun['ust'], 50)),
        ]),
    ];
  }

  // ---------- At yarışı ----------
  List<Widget> _at(BuildContext context) {
    final atlar = ((result['atlar'] as List?) ?? const []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    final ilk3 = ((result['ilk3'] as List?) ?? const []).map((e) => '$e').toList();
    final kazanan = result['kazanan'];
    String ad(dynamic no) {
      final a = atlar.firstWhere((x) => '${x['no']}' == '$no', orElse: () => const {});
      final s = (a['ad'] ?? '').toString();
      return s.isEmpty ? '$no numara' : '$no - $s';
    }

    return [
      _kart(context, 'Tahmin', [
        if (kazanan != null) _satir('Kazanan', ad(kazanan)),
        if (ilk3.isNotEmpty) ...[const SizedBox(height: 8), _satir('İlk 3', ilk3.join(' - '))],
      ]),
      _kart(context, 'Atların Kazanma Olasılığı', [
        for (final a in atlar) ...[
          Row(
            children: [
              SizedBox(
                width: 28,
                child: Text('${a['no']}', style: const TextStyle(color: kAccent, fontWeight: FontWeight.w800)),
              ),
              Expanded(
                child: Text((a['ad'] ?? '').toString(), maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w600)),
              ),
              Text('%${_sayi(a['kazanma'])}', style: const TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(width: 10),
              Text('İlk 3: %${_sayi(a['ilk3'])}', style: const TextStyle(color: kTextSecondary, fontSize: 12)),
            ],
          ),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: _sayi(a['kazanma']) / 100,
              minHeight: 6,
              backgroundColor: kBackground,
              color: probColor(_sayi(a['kazanma']) * 2),
            ),
          ),
          const SizedBox(height: 10),
        ],
        const Text('Kaynak: TJK günlük yarış programı', style: TextStyle(color: kTextSecondary, fontSize: 11)),
      ]),
    ];
  }

  // ---------- Ortak parçalar ----------
  Widget _kart(BuildContext context, String baslik, List<Widget> icerik) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(baslik, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
            const SizedBox(height: 14),
            ...icerik,
          ],
        ),
      ),
    );
  }

  Widget _satir(String ad, String deger) {
    return Row(
      children: [
        Text('$ad: ', style: const TextStyle(color: kTextSecondary)),
        Expanded(child: Text(deger, style: const TextStyle(fontWeight: FontWeight.w800, color: kAccent))),
      ],
    );
  }

  Widget _ikiliBar(String ad1, int v1, String ad2, int v2) {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: Text('$ad1 (%$v1)', maxLines: 2, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text('$ad2 (%$v2)', textAlign: TextAlign.end, maxLines: 2, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: SizedBox(
            height: 14,
            child: Row(
              children: [
                Expanded(flex: v1.clamp(1, 100), child: Container(color: probColor(v1))),
                const SizedBox(width: 2),
                Expanded(flex: v2.clamp(1, 100), child: Container(color: probColor(v2))),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
