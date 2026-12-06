import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../api/sunucu.dart';
import '../theme.dart';
import '../widgets/footer.dart';
import 'auth.dart';

/// Kredi bakiyesi, havale ile kredi yükleme ve ödeme geçmişi.
class CreditsScreen extends StatefulWidget {
  /// Üstte gösterilecek bilgi (ör. "Ücretsiz analiz hakkınız bitti").
  final String? mesaj;
  const CreditsScreen({super.key, this.mesaj});

  @override
  State<CreditsScreen> createState() => _CreditsScreenState();
}

class _CreditsScreenState extends State<CreditsScreen> {
  bool _yukleniyor = true;
  String? _hata;
  Kullanici? _kullanici;
  List<Paket> _paketler = [];
  List<Odeme> _odemeler = [];
  HavaleBilgisi _havale = const HavaleBilgisi();
  int _fiyatNormal = 10;
  int _fiyatOzel = 15;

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
      final api = SunucuApi.instance;
      final k = await api.ben();
      final (paketler, havale) = await api.paketler();
      final (odemeler, _) = await api.odemelerim();
      final fiyat = await api.fiyatlar();
      if (!mounted) return;
      setState(() {
        _kullanici = k;
        _paketler = paketler;
        _havale = havale;
        _odemeler = odemeler;
        _fiyatNormal = fiyat.$1;
        _fiyatOzel = fiyat.$2;
        _yukleniyor = false;
      });
    } on SunucuHata catch (e) {
      if (!mounted) return;
      if (e.oturumYok) return _girise();
      setState(() {
        _hata = e.mesaj;
        _yukleniyor = false;
      });
    }
  }

  void _girise() {
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute<void>(builder: (_) => const AuthScreen(mesaj: 'Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.')),
      (_) => false,
    );
  }

  Future<void> _paketSec(Paket p) async {
    final onay = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Havale ile kredi yükle'),
        content: Text('${p.tutar} TL havale yapacaksınız, onaylandığında hesabınıza ${p.kredi} kredi eklenecek.\n\n'
            'Bir sonraki ekranda IBAN ve size özel açıklama kodu gösterilecek.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Vazgeç')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Devam')),
        ],
      ),
    );
    if (onay != true || !mounted) return;
    try {
      final (odeme, havale) = await SunucuApi.instance.odemeOlustur(p.id);
      if (!mounted) return;
      await _havaleGoster(odeme, havale);
      _yukle();
    } on SunucuHata catch (e) {
      if (!mounted) return;
      if (e.oturumYok) return _girise();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.mesaj)));
    }
  }

  Future<void> _kopyala(String metin, String ad) async {
    await Clipboard.setData(ClipboardData(text: metin));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$ad kopyalandı')));
  }

  Widget _kopyaSatir(String baslik, String deger, {bool vurgu = false}) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(baslik, style: const TextStyle(color: kTextSecondary, fontSize: 13)),
      subtitle: SelectableText(
        deger,
        style: TextStyle(
          fontSize: vurgu ? 20 : 16,
          fontWeight: vurgu ? FontWeight.w800 : FontWeight.w600,
          color: vurgu ? kAccent : Colors.white,
          letterSpacing: vurgu ? 1.5 : 0,
        ),
      ),
      trailing: IconButton(tooltip: '$baslik kopyala', icon: const Icon(Icons.copy), onPressed: () => _kopyala(deger, baslik)),
    );
  }

  Future<void> _havaleGoster(Odeme o, HavaleBilgisi h) {
    return showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Havale bilgileri'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _kopyaSatir('Tutar', '${o.tutar} TL'),
              _kopyaSatir('IBAN', _ibanBicim(h.iban)),
              if (h.ibanAd.isNotEmpty) _kopyaSatir('Alıcı adı', h.ibanAd),
              if (h.banka.isNotEmpty) _kopyaSatir('Banka', h.banka),
              _kopyaSatir('Açıklama kodu', o.kod, vurgu: true),
              const SizedBox(height: 8),
              const Text(
                'Havale açıklamasına SADECE bu kodu yazın. Havaleyi yaptıktan sonra dekontun fotoğrafını veya PDF\'ini yükleyin. '
                'Ödemeniz kontrol edilip onaylandığında kredi hesabınıza eklenir.',
                style: TextStyle(color: kAccent, fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('Sonra yüklerim')),
          FilledButton.icon(
            onPressed: () {
              Navigator.pop(c);
              _dekontYukle(o);
            },
            icon: const Icon(Icons.upload_file),
            label: const Text('Dekont yükle'),
          ),
        ],
      ),
    );
  }

  bool _yukluyor = false;

  /// Dekont fotoğrafı veya PDF seçtirip sunucuya yükler.
  Future<void> _dekontYukle(Odeme o) async {
    if (_yukluyor) return;
    final mesajci = ScaffoldMessenger.of(context);
    try {
      final secim = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['jpg', 'jpeg', 'png', 'pdf'],
        withData: true,
      );
      final dosya = secim?.files.single;
      final veri = dosya?.bytes;
      if (veri == null) return;
      setState(() => _yukluyor = true);
      final m = await SunucuApi.instance.dekontYukle(o.id, veri);
      mesajci.showSnackBar(SnackBar(content: Text(m), duration: const Duration(seconds: 5)));
      _yukle();
    } on SunucuHata catch (e) {
      if (e.oturumYok && mounted) return _girise();
      mesajci.showSnackBar(SnackBar(content: Text(e.mesaj)));
    } catch (_) {
      mesajci.showSnackBar(const SnackBar(content: Text('Dosya seçilemedi, lütfen tekrar deneyin.')));
    } finally {
      if (mounted) setState(() => _yukluyor = false);
    }
  }

  String _ibanBicim(String iban) => iban.replaceAllMapped(RegExp(r'.{4}'), (m) => '${m.group(0)} ').trim();

  Future<void> _iptal(Odeme o) async {
    final onay = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Ödeme talebini iptal et'),
        content: Text('${o.kod} kodlu ${o.tutar} TL talebi iptal edilsin mi? Havaleyi yaptıysanız iptal etmeyin.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Vazgeç')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('İptal et')),
        ],
      ),
    );
    if (onay != true) return;
    try {
      await SunucuApi.instance.odemeIptal(o.id);
      _yukle();
    } on SunucuHata catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.mesaj)));
    }
  }

  Color _durumRenk(String d) => switch (d) {
        'onaylandi' => kSuccess,
        'reddedildi' => kDanger,
        'bekliyor' => kAccent,
        _ => kTextSecondary,
      };

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Kredim'), actions: [
        IconButton(tooltip: 'Yenile', icon: const Icon(Icons.refresh), onPressed: _yukle),
      ]),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: _govde(),
        ),
      ),
      bottomNavigationBar: const AppFooter(),
    );
  }

  Widget _govde() {
    if (_yukleniyor) return const Center(child: CircularProgressIndicator(color: kAccent));
    if (_hata != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.cloud_off, size: 56, color: kDanger),
            const SizedBox(height: 12),
            Text(_hata!, textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton.icon(onPressed: _yukle, icon: const Icon(Icons.refresh), label: const Text('Tekrar dene')),
          ]),
        ),
      );
    }
    final bekleyen = _odemeler.where((o) => o.durum == 'bekliyor').toList();
    return RefreshIndicator(
      onRefresh: _yukle,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (widget.mesaj != null) ...[
            Card(
              color: kBrand,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  const Icon(Icons.info_outline, color: kAccent),
                  const SizedBox(width: 10),
                  Expanded(child: Text(widget.mesaj!)),
                ]),
              ),
            ),
            const SizedBox(height: 8),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(children: [
                const Text('Bakiyeniz', style: TextStyle(color: kTextSecondary)),
                const SizedBox(height: 4),
                Text(_kullanici?.sinirsiz == true ? 'Sınırsız' : '${_kullanici?.kredi ?? 0} kredi',
                    style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800, color: kAccent)),
                if ((_kullanici?.ucretsizHak ?? 0) > 0 && _kullanici?.sinirsiz != true)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('+ ${_kullanici!.ucretsizHak} ücretsiz analiz hakkı', style: const TextStyle(color: kSuccess)),
                  ),
                const SizedBox(height: 6),
                Text('Normal maç analizi $_fiyatNormal kredi · Derbi, Şampiyonlar Ligi ve final $_fiyatOzel kredi',
                    textAlign: TextAlign.center, style: const TextStyle(color: kTextSecondary, fontSize: 13)),
              ]),
            ),
          ),
          const SizedBox(height: 16),
          const Text('Kredi yükle (havale / EFT)', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          if (_havale.iban.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(16),
                child: Text('Havale bilgileri henüz tanımlanmadı, lütfen daha sonra tekrar deneyin.'),
              ),
            )
          else
            ..._paketler.map((p) => Card(
                  child: ListTile(
                    leading: const Icon(Icons.account_balance_wallet_outlined, color: kAccent),
                    title: Text('${p.tutar} TL', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(p.kredi > p.tutar ? '${p.kredi} kredi (${p.kredi - p.tutar} kredi hediye)' : '${p.kredi} kredi'),
                    trailing: FilledButton(onPressed: () => _paketSec(p), child: const Text('Seç')),
                  ),
                )),
          if (bekleyen.isNotEmpty) ...[
            const SizedBox(height: 16),
            const Text('Onay bekleyen ödemeler', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            ...bekleyen.map((o) => Card(
                  child: ListTile(
                    title: Text('${o.tutar} TL · ${o.kod}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(o.dekontSayisi > 0
                        ? 'Dekont yüklendi, onay bekleniyor'
                        : 'Havaleyi yaptıysanız dekontu yükleyin. Bilgiler için dokunun.'),
                    onTap: () => _havaleGoster(o, _havale),
                    trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                      IconButton(
                        tooltip: 'Dekont yükle',
                        icon: _yukluyor
                            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: kAccent))
                            : const Icon(Icons.upload_file, color: kAccent),
                        onPressed: _yukluyor ? null : () => _dekontYukle(o),
                      ),
                      IconButton(tooltip: 'İptal et', icon: const Icon(Icons.close), onPressed: () => _iptal(o)),
                    ]),
                  ),
                )),
          ],
          if (_odemeler.any((o) => o.durum != 'bekliyor')) ...[
            const SizedBox(height: 16),
            const Text('Geçmiş ödemeler', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            ..._odemeler.where((o) => o.durum != 'bekliyor').map((o) => Card(
                  child: ListTile(
                    title: Text('${o.tutar} TL · ${o.kredi} kredi'),
                    subtitle: Text(o.kod),
                    trailing: Text(o.durumYazi, style: TextStyle(color: _durumRenk(o.durum), fontWeight: FontWeight.w600)),
                  ),
                )),
          ],
        ],
      ),
    );
  }
}
