import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:superlig_analiz/guncelleme.dart';

void main() {
  test('uygulama sürüm kodu pubspec ile aynı (yoksa sürekli güncelleme ister)', () {
    final m = RegExp(r'^version:\s*\d+\.\d+\.\d+\+(\d+)', multiLine: true).firstMatch(File('pubspec.yaml').readAsStringSync());
    expect(m, isNotNull);
    expect(kUygulamaKodu, int.parse(m!.group(1)!));
  });
}
