import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api/sunucu.dart';
import '../theme.dart';
import '../widgets/footer.dart';
import 'home.dart';

enum _Mod { giris, kayit, dogrula, unuttum, sifirla }

/// Giriş, kayıt, e-posta doğrulama ve parola sıfırlama ekranı.
class AuthScreen extends StatefulWidget {
  final String? mesaj;
  const AuthScreen({super.key, this.mesaj});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _form = GlobalKey<FormState>();
  final _eposta = TextEditingController();
  final _parola = TextEditingController();
  final _parola2 = TextEditingController();
  final _kod = TextEditingController();
  _Mod _mod = _Mod.giris;
  bool _bekliyor = false;
  bool _parolaGizli = true;
  String? _hata;
  String? _bilgi;

  @override
  void initState() {
    super.initState();
    _bilgi = widget.mesaj;
  }

  @override
  void dispose() {
    _eposta.dispose();
    _parola.dispose();
    _parola2.dispose();
    _kod.dispose();
    super.dispose();
  }

  void _modDegis(_Mod m, {String? bilgi}) {
    setState(() {
      _mod = m;
      _hata = null;
      _bilgi = bilgi;
      _kod.clear();
      if (m != _Mod.dogrula && m != _Mod.sifirla) {
        _parola.clear();
        _parola2.clear();
      }
    });
  }

  Future<void> _gonder() async {
    if (_bekliyor || !(_form.currentState?.validate() ?? false)) return;
    setState(() {
      _bekliyor = true;
      _hata = null;
    });
    final api = SunucuApi.instance;
    final eposta = _eposta.text.trim();
    try {
      switch (_mod) {
        case _Mod.giris:
          await api.giris(eposta, _parola.text);
          _anaEkran();
          return;
        case _Mod.kayit:
          final m = await api.kayit(eposta, _parola.text);
          _modDegis(_Mod.dogrula, bilgi: m);
        case _Mod.dogrula:
          await api.dogrula(eposta, _kod.text.trim());
          _anaEkran();
          return;
        case _Mod.unuttum:
          final m = await api.parolaUnuttum(eposta);
          _modDegis(_Mod.sifirla, bilgi: m);
        case _Mod.sifirla:
          final m = await api.parolaSifirla(eposta, _kod.text.trim(), _parola.text);
          _modDegis(_Mod.giris, bilgi: m);
      }
    } on SunucuHata catch (e) {
      if (!mounted) return;
      if (e.dogrulanmadi) {
        _modDegis(_Mod.dogrula, bilgi: e.mesaj);
      } else {
        setState(() => _hata = e.mesaj);
      }
    } finally {
      if (mounted) setState(() => _bekliyor = false);
    }
  }

  Future<void> _kodTekrar() async {
    setState(() => _hata = null);
    try {
      final m = _mod == _Mod.sifirla
          ? await SunucuApi.instance.parolaUnuttum(_eposta.text.trim())
          : await SunucuApi.instance.kodTekrar(_eposta.text.trim());
      if (mounted) setState(() => _bilgi = m);
    } on SunucuHata catch (e) {
      if (mounted) setState(() => _hata = e.mesaj);
    }
  }

  void _anaEkran() {
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute<void>(builder: (_) => HomeScreen()),
      (_) => false,
    );
  }

  String get _baslik => switch (_mod) {
        _Mod.giris => 'Giriş yap',
        _Mod.kayit => 'Üye ol',
        _Mod.dogrula => 'E-postanı doğrula',
        _Mod.unuttum => 'Parolamı unuttum',
        _Mod.sifirla => 'Yeni parola belirle',
      };

  String get _butonYazi => switch (_mod) {
        _Mod.giris => 'Giriş yap',
        _Mod.kayit => 'Üye ol',
        _Mod.dogrula => 'Doğrula ve başla',
        _Mod.unuttum => 'Kod gönder',
        _Mod.sifirla => 'Parolayı değiştir',
      };

  String? _epostaKontrol(String? v) {
    final s = (v ?? '').trim();
    if (s.isEmpty) return 'E-posta girin';
    if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$').hasMatch(s)) return 'Geçerli bir e-posta girin';
    return null;
  }

  String? _parolaKontrol(String? v) {
    final s = v ?? '';
    if (_mod == _Mod.giris) return s.isEmpty ? 'Parola girin' : null;
    if (s.length < 8) return 'En az 8 karakter';
    if (!RegExp(r'[A-Za-zÇĞİÖŞÜçğıöşü]').hasMatch(s) || !RegExp(r'\d').hasMatch(s)) return 'En az bir harf ve bir rakam içermeli';
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final epostaGoster = _mod != _Mod.dogrula && _mod != _Mod.sifirla;
    final parolaGoster = _mod == _Mod.giris || _mod == _Mod.kayit || _mod == _Mod.sifirla;
    final kodGoster = _mod == _Mod.dogrula || _mod == _Mod.sifirla;
    final tekrarGoster = _mod == _Mod.sifirla;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _form,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Card(
                        color: const Color(0xFFFFFFFF),
                        elevation: 0,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(16),
                          onTap: () => launchUrl(Uri.parse('https://anindaustam.com.tr'), mode: LaunchMode.externalApplication),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                            child: Image.asset('assets/anindaustam-logo.png', height: 56),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    const Text('Anında Maç Analizi',
                        textAlign: TextAlign.center, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 20),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(_baslik, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                            const SizedBox(height: 14),
                            if (_bilgi != null && _bilgi!.isNotEmpty) ...[
                              Text(_bilgi!, style: const TextStyle(color: kSuccess)),
                              const SizedBox(height: 12),
                            ],
                            if (!epostaGoster)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 12),
                                child: Text(_eposta.text.trim(), style: const TextStyle(color: kTextSecondary)),
                              ),
                            if (epostaGoster) ...[
                              TextFormField(
                                controller: _eposta,
                                keyboardType: TextInputType.emailAddress,
                                autofillHints: const [AutofillHints.email],
                                maxLength: 254,
                                decoration: const InputDecoration(labelText: 'E-posta', counterText: '', prefixIcon: Icon(Icons.mail_outline)),
                                validator: _epostaKontrol,
                              ),
                              const SizedBox(height: 12),
                            ],
                            if (kodGoster) ...[
                              TextFormField(
                                controller: _kod,
                                keyboardType: TextInputType.number,
                                autofillHints: const [AutofillHints.oneTimeCode],
                                inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                                decoration: const InputDecoration(labelText: 'E-postadaki 6 haneli kod', prefixIcon: Icon(Icons.pin_outlined)),
                                validator: (v) => RegExp(r'^\d{6}$').hasMatch(v ?? '') ? null : '6 haneli kodu girin',
                              ),
                              const SizedBox(height: 12),
                            ],
                            if (parolaGoster) ...[
                              TextFormField(
                                controller: _parola,
                                obscureText: _parolaGizli,
                                maxLength: 200,
                                autofillHints: [_mod == _Mod.giris ? AutofillHints.password : AutofillHints.newPassword],
                                decoration: InputDecoration(
                                  labelText: _mod == _Mod.sifirla ? 'Yeni parola' : 'Parola',
                                  counterText: '',
                                  prefixIcon: const Icon(Icons.lock_outline),
                                  suffixIcon: IconButton(
                                    tooltip: _parolaGizli ? 'Parolayı göster' : 'Parolayı gizle',
                                    icon: Icon(_parolaGizli ? Icons.visibility : Icons.visibility_off),
                                    onPressed: () => setState(() => _parolaGizli = !_parolaGizli),
                                  ),
                                ),
                                validator: _parolaKontrol,
                                onFieldSubmitted: (_) => _gonder(),
                              ),
                              const SizedBox(height: 12),
                            ],
                            if (_mod == _Mod.kayit || _mod == _Mod.sifirla) ...[
                              TextFormField(
                                controller: _parola2,
                                obscureText: _parolaGizli,
                                maxLength: 200,
                                decoration: const InputDecoration(labelText: 'Parola (tekrar)', counterText: '', prefixIcon: Icon(Icons.lock_outline)),
                                validator: (v) => v == _parola.text ? null : 'Parolalar aynı değil',
                              ),
                              const SizedBox(height: 12),
                            ],
                            if (_hata != null) ...[
                              Text(_hata!, style: const TextStyle(color: kDanger)),
                              const SizedBox(height: 12),
                            ],
                            FilledButton(
                              onPressed: _bekliyor ? null : _gonder,
                              child: _bekliyor
                                  ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                                  : Text(_butonYazi),
                            ),
                            if (tekrarGoster || _mod == _Mod.dogrula)
                              TextButton(onPressed: _bekliyor ? null : _kodTekrar, child: const Text('Kodu tekrar gönder')),
                            const SizedBox(height: 4),
                            if (_mod == _Mod.giris) ...[
                              TextButton(onPressed: () => _modDegis(_Mod.kayit), child: const Text('Hesabın yok mu? Üye ol')),
                              TextButton(onPressed: () => _modDegis(_Mod.unuttum), child: const Text('Parolamı unuttum')),
                            ] else
                              TextButton(onPressed: () => _modDegis(_Mod.giris), child: const Text('Girişe dön')),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Aynı hesapla telefonda ve bilgisayarda giriş yapabilirsiniz.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: kTextSecondary, fontSize: 12),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
      bottomNavigationBar: const AppFooter(),
    );
  }
}
