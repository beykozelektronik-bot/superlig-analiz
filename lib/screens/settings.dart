import 'package:flutter/material.dart';
import '../api/sunucu.dart';
import '../theme.dart';
import '../widgets/footer.dart';
import 'auth.dart';
import 'credits.dart';

/// Hesap ve ayarlar: e-posta, kredi, kredi yükleme ve çıkış.
/// Yapay zeka anahtarları artık sunucuda tutulur; uygulamada anahtar girilmez.
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  Kullanici? _kullanici;
  String? _hata;
  bool _yukleniyor = true;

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
      final k = await SunucuApi.instance.ben();
      if (mounted) setState(() => _kullanici = k);
    } on SunucuHata catch (e) {
      if (!mounted) return;
      if (e.oturumYok) return _girise();
      setState(() => _hata = e.mesaj);
    } finally {
      if (mounted) setState(() => _yukleniyor = false);
    }
  }

  void _girise([String? mesaj]) {
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute<void>(builder: (_) => AuthScreen(mesaj: mesaj)),
      (_) => false,
    );
  }

  Future<void> _cikis() async {
    final onay = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Çıkış yap'),
        content: const Text('Bu cihazdaki oturumunuz kapatılacak. Krediniz hesabınızda kalır.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Vazgeç')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Çıkış yap')),
        ],
      ),
    );
    if (onay != true) return;
    await SunucuApi.instance.cikis();
    if (mounted) _girise('Çıkış yapıldı.');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Hesabım')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: _yukleniyor
                    ? const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator(color: kAccent)))
                    : _hata != null
                        ? ListTile(
                            leading: const Icon(Icons.cloud_off, color: kDanger),
                            title: Text(_hata!),
                            trailing: IconButton(icon: const Icon(Icons.refresh), tooltip: 'Tekrar dene', onPressed: _yukle),
                          )
                        : Column(children: [
                            ListTile(
                              leading: const Icon(Icons.person_outline, color: kAccent),
                              title: const Text('E-posta'),
                              subtitle: Text(_kullanici?.eposta ?? ''),
                            ),
                            ListTile(
                              leading: const Icon(Icons.account_balance_wallet_outlined, color: kAccent),
                              title: const Text('Kredi'),
                              subtitle: Text(_kullanici?.sinirsiz == true
                                  ? 'Sınırsız'
                                  : '${_kullanici?.kredi ?? 0} kredi${(_kullanici?.ucretsizHak ?? 0) > 0 ? ' + ${_kullanici!.ucretsizHak} ücretsiz analiz' : ''}'),
                            ),
                          ]),
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: () async {
                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CreditsScreen()));
                  _yukle();
                },
                icon: const Icon(Icons.add_card),
                label: const Text('Kredi yükle'),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _cikis,
                icon: const Icon(Icons.logout),
                label: const Text('Çıkış yap'),
              ),
              const SizedBox(height: 20),
              const Text(
                'Analizler sunucumuzda birden fazla yapay zeka ile yapılır; uygulamaya anahtar girmeniz gerekmez. '
                'Tahminler bilgi amaçlıdır, bahis tavsiyesi değildir.',
                textAlign: TextAlign.center,
                style: TextStyle(color: kTextSecondary, fontSize: 12),
              ),
            ],
          ),
        ),
      ),
      bottomNavigationBar: const AppFooter(),
    );
  }
}
