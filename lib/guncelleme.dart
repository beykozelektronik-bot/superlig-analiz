import 'dart:io';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';
import 'package:open_filex/open_filex.dart';
import 'api/sunucu.dart';
import 'theme.dart';

// pubspec.yaml içindeki "+" sonrası sayı ile AYNI olmalı (test denetler); yoksa uygulama sürekli "güncelle" der.
const int kUygulamaKodu = 7;

Future<void> guncellemeKontrol(BuildContext context) async {
  if (!Platform.isAndroid && !Platform.isWindows) return;
  try {
    final platform = Platform.isAndroid ? 'android' : 'windows';
    final bilgi = await SunucuApi.instance.surum(platform);
    if (bilgi == null || bilgi.kod <= kUygulamaKodu || !context.mounted) return;
    await showDialog(
      context: context,
      barrierDismissible: true,
      builder: (ctx) => _GuncellemeDialog(bilgi: bilgi),
    );
  } catch (_) {}
}

class _GuncellemeDialog extends StatefulWidget {
  final SurumBilgisi bilgi;
  const _GuncellemeDialog({required this.bilgi});

  @override
  State<_GuncellemeDialog> createState() => _GuncellemeDialogState();
}

class _GuncellemeDialogState extends State<_GuncellemeDialog> {
  bool _indiriliyor = false;
  double _ilerleme = 0.0;
  String? _hata;

  Future<void> _guncelle() async {
    setState(() {
      _indiriliyor = true;
      _ilerleme = 0.0;
      _hata = null;
    });

    try {
      final uri = Uri.parse(widget.bilgi.adres);
      final dosyaAdi = uri.pathSegments.isNotEmpty ? uri.pathSegments.last : 'guncelleme';
      final tempDir = await getTemporaryDirectory();
      final dosyaYolu = '${tempDir.path}/$dosyaAdi';
      final dosya = File(dosyaYolu);

      final client = http.Client();
      final istek = http.Request('GET', uri);
      final yanit = await client.send(istek);

      if (yanit.statusCode != 200) {
        throw Exception('İndirme başarısız (${yanit.statusCode})');
      }

      final toplamBayt = yanit.contentLength ?? 0;
      int alinanBayt = 0;
      final sink = dosya.openWrite();

      await for (final parca in yanit.stream) {
        sink.add(parca);
        alinanBayt += parca.length;
        if (toplamBayt > 0 && mounted) {
          setState(() => _ilerleme = alinanBayt / toplamBayt);
        }
      }
      await sink.flush();
      await sink.close();
      client.close();

      if (widget.bilgi.sha256.isNotEmpty) {
        final baytlar = await dosya.readAsBytes();
        final ozet = sha256.convert(baytlar).toString().toLowerCase();
        if (ozet != widget.bilgi.sha256.toLowerCase()) {
          if (await dosya.exists()) await dosya.delete();
          throw Exception('Dosya doğrulanamadı, lütfen tekrar deneyin.');
        }
      }

      if (Platform.isAndroid) {
        final sonuc = await OpenFilex.open(dosyaYolu, type: 'application/vnd.android.package-archive');
        if (sonuc.type != ResultType.done) {
          setState(() {
            _hata = "Kurulum açılamadı: ${sonuc.message}. Ayarlardan 'Bilinmeyen kaynaklardan yükleme' iznini verin.";
            _indiriliyor = false;
          });
        }
      } else if (Platform.isWindows) {
        final exeYolu = Platform.resolvedExecutable;
        final uygDizin = File(exeYolu).parent.path;
        final batYolu = '${tempDir.path}\\guncelle.bat';
        final batIcerik =
            '@echo off\r\n'
            'timeout /t 2 /nobreak >nul\r\n'
            'powershell -NoProfile -Command "Expand-Archive -LiteralPath \'$dosyaYolu\' -DestinationPath \'${tempDir.path}\\mac_guncelleme\' -Force"\r\n'
            'robocopy "${tempDir.path}\\mac_guncelleme" "$uygDizin" /E /NFL /NDL /NJH /NJS /R:3 /W:1 >nul\r\n'
            'start "" "$exeYolu"\r\n';
        await File(batYolu).writeAsString(batIcerik);
        await Process.start('cmd', ['/c', batYolu], mode: ProcessStartMode.detached);
        exit(0);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _indiriliyor = false;
          _hata = e.toString().replaceFirst('Exception: ', '');
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: kSurface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      title: const Text('Yeni sürüm var', style: TextStyle(color: kText, fontWeight: FontWeight.bold)),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!_indiriliyor && _hata == null)
              Text('Sürüm ${widget.bilgi.surum}\n\n${widget.bilgi.notlar}', style: const TextStyle(color: kTextSecondary)),
            if (_indiriliyor) ...[
              LinearProgressIndicator(
                value: _ilerleme > 0 ? _ilerleme : null,
                color: kAccent,
                backgroundColor: kBackground,
              ),
              const SizedBox(height: 12),
              Text(
                'İndiriliyor... %${(_ilerleme * 100).toInt()}',
                style: const TextStyle(color: kTextSecondary),
              ),
            ],
            if (_hata != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(_hata!, style: const TextStyle(color: Colors.redAccent, fontSize: 13)),
              ),
            const SizedBox(height: 16),
            const Center(
              child: Text(
                'Anında Ustam tarafından yapılmıştır',
                style: TextStyle(color: kTextSecondary, fontSize: 11),
              ),
            ),
          ],
        ),
      ),
      actions: _indiriliyor
          ? null
          : [
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Sonra', style: TextStyle(color: kTextSecondary)),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: kAccent, foregroundColor: Colors.white),
                onPressed: _guncelle,
                child: Text(_hata != null ? 'Tekrar Dene' : 'Güncelle'),
              ),
            ],
    );
  }
}
