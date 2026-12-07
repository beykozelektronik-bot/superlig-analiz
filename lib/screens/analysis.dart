import 'dart:convert';
import 'package:flutter/material.dart';
import '../ai/prompt.dart';
import '../api/sunucu.dart';
import '../data/repository.dart';
import '../models.dart';
import '../storage.dart';
import '../theme.dart';
import '../widgets/footer.dart';
import 'auth.dart';
import '../widgets/ortak_kart.dart';
import '../widgets/spor_sonuc.dart';
import 'credits.dart';

class AnalysisScreen extends StatefulWidget {
  final Match? match;
  final Analysis? saved;

  const AnalysisScreen({
    super.key,
    this.match,
    this.saved,
  });

  @override
  State<AnalysisScreen> createState() => _AnalysisScreenState();
}

class _AnalysisScreenState extends State<AnalysisScreen> {
  bool _isLoading = false;
  String _statusMessage = '';
  String? _errorMessage;
  bool _missingKey = false;
  Analysis? _analysis;

  @override
  void initState() {
    super.initState();
    if (widget.saved != null) {
      _analysis = widget.saved;
    } else if (widget.match != null) {
      _startAnalysis();
    }
  }

  String? _istekId;

  Future<void> _startAnalysis() async {
    if (!mounted) return;
    if (widget.match == null) return;
    final match = widget.match!;
    final api = SunucuApi.instance;

    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _missingKey = false;
      _statusMessage = 'Analiz ücreti hesaplanıyor...';
    });

    try {
      // 1) Fiyatı sunucudan al ve kullanıcıya onaylat
      final fiyat = await api.analizFiyat(match);
      if (!mounted) return;
      if (!fiyat.yeterli) {
        setState(() {
          _isLoading = false;
          _missingKey = true;
          _errorMessage =
              'Ücretsiz analiz hakkınız bitti.\nBu analiz ${fiyat.fiyat} kredi (${fiyat.aciklama}), bakiyeniz ${fiyat.kredi} kredi.';
        });
        // Doğrudan ödeme sayfasına geçilir
        await Navigator.of(context).push(MaterialPageRoute<void>(
          builder: (_) => const CreditsScreen(
            mesaj: 'Ücretsiz analiz hakkınız bitti. Analize devam etmek için aşağıdan bir paket seçip havale yapın ve dekontu yükleyin.',
          ),
        ));
        return;
      }
      final ucretYazi = fiyat.sinirsiz
          ? 'Sınırsız üyeliğiniz var, bu analiz için kredi düşülmez.'
          : fiyat.ucretsiz
              ? 'Bu analiz ücretsiz hakkınızdan karşılanacak (kalan ${fiyat.kalanUcretsiz} ücretsiz analiz).'
              : '${fiyat.aciklama}: ${fiyat.fiyat} kredi\nBakiyeniz: ${fiyat.kredi} kredi\n\n'
                  'Onaylarsanız ${fiyat.fiyat} kredi düşülür. Analiz yapılamazsa kredi otomatik iade edilir.';
      final onay = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (c) => AlertDialog(
          title: Text(fiyat.ucretsiz ? 'Ücretsiz analiz' : 'Analiz ücreti'),
          content: Text('${match.home.name} - ${match.away.name}\n\n$ucretYazi'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Vazgeç')),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: Text(fiyat.ucretsiz ? 'Analizi başlat' : 'Onayla (${fiyat.fiyat} kredi)'),
            ),
          ],
        ),
      );
      if (!mounted) return;
      if (onay != true) {
        Navigator.of(context).pop();
        return;
      }

      // 2) Maç verilerini topla
      setState(() {
        _statusMessage = 'Maç verileri ve istatistikler toplanıyor...';
      });
      // Basketbol, tenis ve at yarışı verisini sunucu kendisi toplar
      final Map<String, dynamic> matchDataMap = match.futbol ? await Repository().matchData(match) : {'spor': match.spor};
      if (!mounted) return;

      // 3) Analizi sunucuda yaptır (aynı istek kimliği tekrar denemede çift ücreti önler)
      setState(() {
        _statusMessage = 'Yapay zeka maçı analiz ediyor...';
      });
      _istekId ??= SunucuApi.istekIdUret();
      final sonuc = await api.analiz(match, matchDataMap, fiyat.fiyat, _istekId!);
      _istekId = null;
      if (!mounted) return;

      final rawResponse = jsonEncode(sonuc.sonuc);
      final parsedResult = !match.futbol || SporSonucKartlari.destekler(sonuc.sonuc)
          ? Map<String, dynamic>.from(sonuc.sonuc)
          : {
        ...parseResult(rawResponse),
        // Sürüm 4 ek alanları (ortak karar, oran, kadro, uyarı) korunur
        for (final k in const ['ortak', 'oranKaynakli', 'kadroAciklandi', 'uyari'])
          if (sonuc.sonuc.containsKey(k)) k: sonuc.sonuc[k],
      };
      final analysis = Analysis(
        id: DateTime.now().millisecondsSinceEpoch.toString(),
        title: match.spor == 'at' ? '${match.home.name} (${match.leagueName})' : '${match.home.name} - ${match.away.name}',
        provider: 'Anında Maç Analizi (${sonuc.kaynak})',
        text: rawResponse,
        result: parsedResult,
        createdAt: DateTime.now(),
      );

      await AppStorage.instance.addAnalysis(analysis);
      if (!mounted) return;

      setState(() {
        _analysis = analysis;
        _isLoading = false;
      });
    } on SunucuHata catch (e) {
      if (!mounted) return;
      if (e.oturumYok) {
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute<void>(builder: (_) => const AuthScreen(mesaj: 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.')),
          (_) => false,
        );
        return;
      }
      // Sunucu kesin cevap verdiyse (iade, fiyat değişti vb.) bir sonraki deneme yeni istek olur
      if (e.durum != 0 && e.durum != 409) _istekId = null;
      if (e.durum == 409 && e.ek.containsKey('fiyat')) _istekId = null;
      setState(() {
        _isLoading = false;
        _missingKey = e.yetersizKredi;
        _errorMessage = e.mesaj;
      });
    } catch (e) {
      if (!mounted) return;
      final displayError = (e is FormatException || e is TypeError)
          ? 'Analiz yanıtı okunamadı. Lütfen tekrar deneyin.'
          : 'Maç verileri alınamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.';
      setState(() {
        _isLoading = false;
        _errorMessage = displayError;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          _analysis != null ? _analysis!.title : 'Anında Maç Analizi',
        ),
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: _buildBody(context),
        ),
      ),
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_isLoading) {
      return Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 24),
            Text(
              _statusMessage,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            Text(
              'Lütfen bekleyin, derinlemesine veri analizi yapılıyor...',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
            ),
          ],
        ),
      );
    }

    if (_missingKey) {
      return Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.account_balance_wallet_outlined,
              size: 64,
              color: Theme.of(context).colorScheme.error,
            ),
            const SizedBox(height: 16),
            Text(
              'Kredi gerekli',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            Text(
              _errorMessage ?? 'Kredi yükleyip tekrar deneyin.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: () {
                Navigator.of(context)
                    .push(
                  MaterialPageRoute(
                    builder: (context) => const CreditsScreen(),
                  ),
                )
                    .then((_) {
                  if (!mounted) return;
                  if (widget.saved == null && widget.match != null) {
                    _startAnalysis();
                  }
                });
              },
              icon: const Icon(Icons.add_card),
              label: const Text('Kredi Yükle'),
            ),
          ],
        ),
      );
    }

    if (_errorMessage != null) {
      return Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.error_outline,
              size: 64,
              color: Theme.of(context).colorScheme.error,
            ),
            const SizedBox(height: 16),
            Text(
              'Analiz Oluşturulamadı',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            Text(
              _errorMessage!,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: _startAnalysis,
              icon: const Icon(Icons.refresh),
              label: const Text('Tekrar Dene'),
            ),
          ],
        ),
      );
    }

    if (_analysis == null) {
      return const Center(child: Text('Gösterilecek analiz verisi yok.'));
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildHeaderCard(context),
          const SizedBox(height: 16),
          OrtakKararKarti(result: _analysis!.result),
          const SizedBox(height: 16),
          if (SporSonucKartlari.destekler(_analysis!.result)) ...[
            SporSonucKartlari(result: _analysis!.result),
            _buildCommentCard(context),
            const SizedBox(height: 16),
            _buildMetaInfoCard(context),
          ] else ...[
          _buildMatchResultCard(context),
          const SizedBox(height: 16),
          _buildHalfResultsCard(context),
          const SizedBox(height: 16),
          _buildGoalsAndKgCard(context),
          const SizedBox(height: 16),
          _buildStatsCard(context),
          const SizedBox(height: 16),
          _buildCommentCard(context),
          const SizedBox(height: 16),
          _buildMetaInfoCard(context),
          ],
          const SizedBox(height: 16),
          Card(
            color: kSurface,
            elevation: 0,
            child: Padding(
              padding: const EdgeInsets.all(12.0),
              child: Text(
                'Bu tahminler bilgi amaçlıdır, bahis tavsiyesi değildir.',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: kTextSecondary,
                    ),
              ),
            ),
          ),
          const SizedBox(height: 16),
          const AppFooter(),
        ],
      ),
    );
  }

  Widget _buildHeaderCard(BuildContext context) {
    final theme = Theme.of(context);
    final dateStr =
        '${_analysis!.createdAt.day.toString().padLeft(2, '0')}.${_analysis!.createdAt.month.toString().padLeft(2, '0')}.${_analysis!.createdAt.year} ${_analysis!.createdAt.hour.toString().padLeft(2, '0')}:${_analysis!.createdAt.minute.toString().padLeft(2, '0')}';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          children: [
            Text(
              _analysis!.title,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Chip(
                  avatar: const Icon(Icons.smart_toy_outlined, size: 16),
                  label: Text(_analysis!.provider),
                  visualDensity: VisualDensity.compact,
                ),
                const SizedBox(width: 8),
                Text(
                  dateStr,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: kTextSecondary,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMatchResultCard(BuildContext context) {
    final res = _analysis!.result['macSonucu'] as Map<String, dynamic>? ?? {};
    final ev = (res['ev'] as num?)?.toInt() ?? 34;
    final ber = (res['beraberlik'] as num?)?.toInt() ?? 33;
    final dep = (res['deplasman'] as num?)?.toInt() ?? 33;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Maç Sonucu Tahmini (90 Dakika)',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 16),
            _buildThreeWayBar(
              context,
              label1: 'Ev (1)',
              val1: ev,
              label2: 'Beraberlik (X)',
              val2: ber,
              label3: 'Deplasman (2)',
              val3: dep,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHalfResultsCard(BuildContext context) {
    final iy = _analysis!.result['ilkYari'] as Map<String, dynamic>? ?? {};
    final iyEv = (iy['ev'] as num?)?.toInt() ?? 34;
    final iyBer = (iy['beraberlik'] as num?)?.toInt() ?? 33;
    final iyDep = (iy['deplasman'] as num?)?.toInt() ?? 33;

    final iiY = _analysis!.result['ikinciYari'] as Map<String, dynamic>? ?? {};
    final iiYEv = (iiY['ev'] as num?)?.toInt() ?? 34;
    final iiYBer = (iiY['beraberlik'] as num?)?.toInt() ?? 33;
    final iiYDep = (iiY['deplasman'] as num?)?.toInt() ?? 33;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Devre Tahminleri',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 16),
            Text(
              'İlk Yarı Sonucu (İY 1/X/2)',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
            ),
            const SizedBox(height: 8),
            _buildThreeWayBar(
              context,
              label1: 'İY 1',
              val1: iyEv,
              label2: 'İY X',
              val2: iyBer,
              label3: 'İY 2',
              val3: iyDep,
            ),
            const SizedBox(height: 20),
            Text(
              'İkinci Yarı Sonucu (2Y 1/X/2)',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
            ),
            const SizedBox(height: 8),
            _buildThreeWayBar(
              context,
              label1: '2Y 1',
              val1: iiYEv,
              label2: '2Y X',
              val2: iiYBer,
              label3: '2Y 2',
              val3: iiYDep,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildGoalsAndKgCard(BuildContext context) {
    final tg = _analysis!.result['toplamGol'] as Map<String, dynamic>? ?? {};
    final ust15 = (tg['ust15'] as num?)?.toInt() ?? 50;
    final ust25 = (tg['ust25'] as num?)?.toInt() ?? 50;
    final ust35 = (tg['ust35'] as num?)?.toInt() ?? 50;
    final kgVar = (_analysis!.result['kgVar'] as num?)?.toInt() ?? 50;
    final skorTahmini =
        _analysis!.result['skorTahmini']?.toString() ?? '1-1';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Gol ve Skor Tahminleri',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    'Öngörülen Skor Tahmini: ',
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color:
                          Theme.of(context).colorScheme.onPrimaryContainer,
                    ),
                  ),
                  Text(
                    skorTahmini,
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      color:
                          Theme.of(context).colorScheme.onPrimaryContainer,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            _buildTwoWayBar(context, '1.5 Gol', 'Üst %$ust15', ust15,
                'Alt %${100 - ust15}', 100 - ust15),
            const SizedBox(height: 12),
            _buildTwoWayBar(context, '2.5 Gol', 'Üst %$ust25', ust25,
                'Alt %${100 - ust25}', 100 - ust25),
            const SizedBox(height: 12),
            _buildTwoWayBar(context, '3.5 Gol', 'Üst %$ust35', ust35,
                'Alt %${100 - ust35}', 100 - ust35),
            const SizedBox(height: 12),
            _buildTwoWayBar(context, 'Karşılıklı Gol', 'Var %$kgVar', kgVar,
                'Yok %${100 - kgVar}', 100 - kgVar),
          ],
        ),
      ),
    );
  }

  Widget _buildStatsCard(BuildContext context) {
    final korner = _analysis!.result['korner']?.toString() ?? '-';
    final tac = _analysis!.result['tac']?.toString() ?? '-';
    final faul = _analysis!.result['faul']?.toString() ?? '-';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'İstatistik Tahmin Aralıkları',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: _buildStatItem(
                    context,
                    icon: Icons.flag_outlined,
                    title: 'Korner',
                    value: korner,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _buildStatItem(
                    context,
                    icon: Icons.sports_football_outlined,
                    title: 'Taç',
                    value: tac,
                    badge: 'tahmin',
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _buildStatItem(
                    context,
                    icon: Icons.sports_outlined,
                    title: 'Faul',
                    value: faul,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatItem(
    BuildContext context, {
    required IconData icon,
    required String title,
    required String value,
    String? badge,
  }) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: kBrand.withOpacity(0.3),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: kBrand),
      ),
      child: Column(
        children: [
          Icon(icon, size: 28, color: Theme.of(context).colorScheme.primary),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                title,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
              ),
              if (badge != null) ...[
                const SizedBox(width: 4),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.tertiaryContainer,
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    badge,
                    style: TextStyle(
                      fontSize: 9,
                      color: Theme.of(context)
                          .colorScheme
                          .onTertiaryContainer,
                    ),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: Theme.of(context).textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
          ),
        ],
      ),
    );
  }

  Widget _buildCommentCard(BuildContext context) {
    final yorum =
        _analysis!.result['yorum']?.toString() ?? 'Analiz detayı yok.';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.analytics_outlined,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Text(
                  'Yapay Zeka Uzman Yorumu',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              yorum,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    height: 1.4,
                  ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMetaInfoCard(BuildContext context) {
    final guven = _analysis!.result['guven']?.toString() ?? 'Orta';
    final veriNotu = _analysis!.result['veriNotu']?.toString() ?? '';

    Color guvenColor;
    if (guven.toLowerCase().contains('yüksek')) {
      guvenColor = kSuccess;
    } else if (guven.toLowerCase().contains('düşük')) {
      guvenColor = kDanger;
    } else {
      guvenColor = kWarning;
    }

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Text(
                  'Analiz Güveni: ',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: guvenColor.withOpacity(0.15),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: guvenColor),
                  ),
                  child: Text(
                    guven,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      color: guvenColor,
                    ),
                  ),
                ),
              ],
            ),
            if (veriNotu.isNotEmpty) ...[
              const SizedBox(height: 12),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.info_outline,
                    size: 18,
                    color: kTextSecondary,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Veri Notu: $veriNotu',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: kTextSecondary,
                          ),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildThreeWayBar(
    BuildContext context, {
    required String label1,
    required int val1,
    required String label2,
    required int val2,
    required String label3,
    required int val3,
  }) {
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('$label1 (%$val1)',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
            Text('$label2 (%$val2)',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
            Text('$label3 (%$val3)',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: SizedBox(
            height: 16,
            child: Row(
              children: [
                Expanded(
                  flex: val1.clamp(1, 100),
                  child: Container(color: probColor(val1)),
                ),
                const SizedBox(width: 2),
                Expanded(
                  flex: val2.clamp(1, 100),
                  child: Container(color: probColor(val2)),
                ),
                const SizedBox(width: 2),
                Expanded(
                  flex: val3.clamp(1, 100),
                  child: Container(color: probColor(val3)),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildTwoWayBar(
    BuildContext context,
    String title,
    String label1,
    int val1,
    String label2,
    int val2,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
            Text('$label1  |  $label2',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
          ],
        ),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: SizedBox(
            height: 12,
            child: Row(
              children: [
                Expanded(
                  flex: val1.clamp(1, 100),
                  child: Container(color: probColor(val1)),
                ),
                const SizedBox(width: 2),
                Expanded(
                  flex: val2.clamp(1, 100),
                  child: Container(
                      color: probColor(val2)),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
