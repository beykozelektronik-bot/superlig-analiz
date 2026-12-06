import 'dart:convert';
import 'package:flutter/material.dart';
import '../api/sunucu.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/footer.dart';
import 'analysis.dart';

class FavoritesScreen extends StatefulWidget {
  const FavoritesScreen({super.key});

  @override
  State<FavoritesScreen> createState() => _FavoritesScreenState();
}

class _FavoritesScreenState extends State<FavoritesScreen> {
  List<Favori>? _liste;
  bool _yukleniyor = true;
  String? _hata;

  @override
  void initState() {
    super.initState();
    _yukle();
  }

  Future<void> _yukle() async {
    setState(() {
      _yukleniyor = true;
      _hata = null;
    });
    try {
      final res = await SunucuApi.instance.favoriler();
      if (mounted) setState(() { _liste = res; _yukleniyor = false; });
    } catch (e) {
      if (mounted) setState(() { _hata = e.toString(); _yukleniyor = false; });
    }
  }

  void _okunduIsaretle(int id) {
    SunucuApi.instance.favoriOkundu(id).catchError((_) {});
  }

  Future<void> _sil(Favori f) async {
    final onay = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Favoriden Kaldır'),
        content: const Text('Favoriden kaldırılsın mı?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('İptal')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Sil', style: TextStyle(color: kDanger))),
        ],
      ),
    );
    if (onay == true) {
      try {
        await SunucuApi.instance.favoriSil(f.id);
        _yukle();
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Hata: $e')));
        }
      }
    }
  }

  String _tarihFormat(DateTime? dt) {
    if (dt == null) return '';
    final d = dt.toLocal();
    final gun = d.day.toString().padLeft(2, '0');
    final ay = d.month.toString().padLeft(2, '0');
    final saat = d.hour.toString().padLeft(2, '0');
    final dk = d.minute.toString().padLeft(2, '0');
    return '$gun.$ay $saat:$dk';
  }

  Color _durumRenk(String durum) {
    switch (durum) {
      case 'hazir':
        return kSuccess;
      case 'bitti':
        return kBrand;
      case 'kredi-yetersiz':
      case 'hata':
        return kDanger;
      default:
        return kWarning;
    }
  }

  Widget _buildOzetContent(Map<String, dynamic> ozet) {
    final items = <Widget>[];
    if (ozet['skor'] != null) items.add(Text('Skor: ${ozet['skor']}'));
    if (ozet['ilkYari'] != null) items.add(Text('İlk yarı: ${ozet['ilkYari']}'));
    if (ozet['ikinciYari'] != null) items.add(Text('İkinci yarı: ${ozet['ikinciYari']}'));
    if (ozet['golcular'] is List && (ozet['golcular'] as List).isNotEmpty) {
      items.add(const Padding(
        padding: EdgeInsets.only(top: 4, bottom: 2),
        child: Text('Golcüler:', style: TextStyle(fontWeight: FontWeight.bold)),
      ));
      for (final g in ozet['golcular']) {
        if (g is Map) {
          final oy = g['oyuncu'] ?? '';
          final dk = g['dakika'] ?? '';
          final tk = g['takim'] == 'ev' ? 'Ev sahibi' : 'Deplasman';
          items.add(Text('⚽ $dk\' $oy ($tk)'));
        }
      }
    }
    final k = ozet['korner'];
    if (k is Map && (k['ev'] != null || k['dep'] != null)) {
      items.add(Text('Korner: ${k['ev'] ?? 0} - ${k['dep'] ?? 0}'));
    }
    if (ozet['sariKart'] != null) items.add(Text('Sarı kart: ${ozet['sariKart']}'));
    if (ozet['kirmiziKart'] != null) items.add(Text('Kırmızı kart: ${ozet['kirmiziKart']}'));
    if (ozet['sut'] != null) items.add(Text('Şut: ${ozet['sut']}'));
    if (ozet['topaSahipOlma'] != null) items.add(Text('Topa sahip olma: %${ozet['topaSahipOlma']}'));

    if (items.isEmpty) {
      return const Text('Bu lig için maç detayı bulunamadı.', style: TextStyle(color: kTextSecondary));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: items);
  }

  Widget _buildBody() {
    if (_yukleniyor) return const Center(child: CircularProgressIndicator());
    if (_hata != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text('Hata oluştu: $_hata', textAlign: TextAlign.center, style: const TextStyle(color: kDanger)),
              const SizedBox(height: 12),
              ElevatedButton(onPressed: _yukle, child: const Text('Tekrar dene')),
            ],
          ),
        ),
      );
    }
    final liste = _liste ?? [];
    if (liste.isEmpty) {
      return SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        child: Container(
          padding: const EdgeInsets.all(24),
          alignment: Alignment.center,
          child: const Text(
            'Henüz favori maçınız yok. Maç listesinde yıldıza dokunarak ekleyebilirsiniz.',
            textAlign: TextAlign.center,
            style: TextStyle(color: kTextSecondary),
          ),
        ),
      );
    }

    return ListView.builder(
      itemCount: liste.length + 2,
      itemBuilder: (context, index) {
        if (index == 0) {
          return Card(
            color: kSurface,
            margin: const EdgeInsets.all(8),
            child: const Padding(
              padding: EdgeInsets.all(12),
              child: Text(
                'Favori maçın ilk 11\'i açıklanınca analiz otomatik yapılır ve bildirim gelir. Kredi analiz yapıldığında düşer. Küçük liglerde kadro bilgisi gelmeyebilir.',
                style: TextStyle(fontSize: 13, color: kText),
              ),
            ),
          );
        }
        if (index == liste.length + 1) {
          return const AppFooter();
        }
        final f = liste[index - 1];
        final lig = f.mac['lig']?.toString() ?? '';
        final tarihStr = _tarihFormat(f.baslangic);
        final altBaslik = [lig, tarihStr].where((s) => s.isNotEmpty).join(' • ');

        return Card(
          margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    if (!f.okundu)
                      Container(
                        width: 8,
                        height: 8,
                        margin: const EdgeInsets.only(right: 6),
                        decoration: const BoxDecoration(color: Colors.orange, shape: BoxShape.circle),
                      ),
                    Expanded(child: Text(f.baslik, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15))),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: _durumRenk(f.durum).withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(f.durumMetni, style: TextStyle(color: _durumRenk(f.durum), fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                    IconButton(icon: const Icon(Icons.delete_outline, color: kTextSecondary), onPressed: () => _sil(f)),
                  ],
                ),
                if (altBaslik.isNotEmpty) Text(altBaslik, style: const TextStyle(color: kTextSecondary, fontSize: 13)),
                if ((f.durum == 'kredi-yetersiz' || f.durum == 'hata') && f.hata != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(f.hata!, style: const TextStyle(color: kDanger, fontSize: 12)),
                  ),
                if (f.analiz != null) ...[
                  const SizedBox(height: 8),
                  ElevatedButton.icon(
                    icon: const Icon(Icons.analytics_outlined, size: 18),
                    label: const Text('Analizi gör'),
                    onPressed: () {
                      _okunduIsaretle(f.id);
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => AnalysisScreen(
                            saved: Analysis(
                              id: 'fav-${f.id}',
                              title: f.baslik,
                              provider: 'Anında Maç Analizi (favori)',
                              text: jsonEncode(f.analiz),
                              result: f.analiz!,
                              createdAt: DateTime.now(),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ],
                if (f.durum == 'bitti' && f.ozet != null)
                  ExpansionTile(
                    title: const Text('Maç özeti', style: TextStyle(fontSize: 14)),
                    tilePadding: EdgeInsets.zero,
                    onExpansionChanged: (open) {
                      if (open) _okunduIsaretle(f.id);
                    },
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: _buildOzetContent(f.ozet!),
                      ),
                    ],
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Favorilerim'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _yukle)],
      ),
      body: RefreshIndicator(onRefresh: _yukle, child: _buildBody()),
    );
  }
}
