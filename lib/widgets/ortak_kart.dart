import 'package:flutter/material.dart';
import '../theme.dart';

class OrtakKararKarti extends StatelessWidget {
  final Map<String, dynamic> result;

  const OrtakKararKarti({super.key, required this.result});

  String _ekGetir(int sayi) {
    const ekler = {
      0: "'ı",
      1: "'i",
      2: "'si",
      3: "'ü",
      4: "'ü",
      5: "'i",
      6: "'sı",
      7: "'si",
      8: "'i",
      9: "'u",
    };
    return ekler[sayi % 10] ?? "'i";
  }

  String _secimMetni(String? secim) {
    switch (secim) {
      case '1':
        return 'Tahmin: Ev sahibi kazanır';
      case 'X':
        return 'Tahmin: Beraberlik';
      case '2':
        return 'Tahmin: Deplasman kazanır';
      default:
        return secim != null ? 'Tahmin: $secim' : '';
    }
  }

  @override
  Widget build(BuildContext context) {
    final ortak = result['ortak'] is Map<String, dynamic>
        ? result['ortak'] as Map<String, dynamic>
        : (result['ortak'] is Map
            ? Map<String, dynamic>.from(result['ortak'])
            : null);

    final oranKaynakli = result['oranKaynakli'] as bool?;
    final kadroAciklandi = result['kadroAciklandi'] as bool?;
    final uyariMetni = (result['uyari'] as String?)?.isNotEmpty == true
        ? result['uyari'] as String
        : 'Bu tahmin kesin değildir. İstatistik ve bahis oranlarına dayanan bir olasılık hesabıdır.';

    return Card(
      color: kSurface,
      margin: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (ortak != null) ...[
              Row(
                children: [
                  const Icon(Icons.groups, color: kAccent),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      "${ortak['toplam'] ?? 0} yapay zekadan ${ortak['hemfikir'] ?? 0}${_ekGetir((ortak['hemfikir'] as num?)?.toInt() ?? 0)} aynı fikirde",
                      style: const TextStyle(
                        color: kText,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ),
              if (ortak['secim'] != null)
                Padding(
                  padding: const EdgeInsets.only(top: 4, left: 32),
                  child: Text(
                    _secimMetni(ortak['secim'].toString()),
                    style: const TextStyle(
                      color: kAccent,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              const SizedBox(height: 8),
            ],
            if (oranKaynakli != null) ...[
              Row(
                children: [
                  Icon(
                    Icons.analytics,
                    color: oranKaynakli ? kAccent : kWarning,
                    size: 18,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      oranKaynakli
                          ? 'Yüzdeler bahis oranlarından hesaplandı.'
                          : 'Bu maç için bahis oranı bulunamadı, yüzdeler yalnız istatistiğe dayanıyor.',
                      style: TextStyle(
                        color: oranKaynakli ? kTextSecondary : kWarning,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
            if (kadroAciklandi == false) ...[
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: kWarning.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Row(
                  children: [
                    Icon(Icons.schedule, color: kWarning, size: 18),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Kadrolar henüz açıklanmadı. Daha doğru analiz için maça 1 saat kala tekrar deneyin.',
                        style: TextStyle(color: kWarning, fontSize: 12),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
            ],
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                border: Border.all(color: kDanger),
                borderRadius: BorderRadius.circular(8),
                color: kDanger.withValues(alpha: 0.05),
              ),
              child: Row(
                children: [
                  const Icon(Icons.warning_amber, color: kDanger, size: 18),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      uyariMetni,
                      style: const TextStyle(color: kDanger, fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            const Center(
              child: Text(
                'Anında Ustam tarafından yapılmıştır',
                style: TextStyle(color: kTextSecondary, fontSize: 10),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
