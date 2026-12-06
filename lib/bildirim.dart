import 'dart:io';
import 'package:flutter/widgets.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:workmanager/workmanager.dart';
import 'api/sunucu.dart';

final FlutterLocalNotificationsPlugin _bildirim = FlutterLocalNotificationsPlugin();

Future<void> _bildirimHazirla() async {
  const android = AndroidInitializationSettings('@mipmap/ic_launcher');
  await _bildirim.initialize(const InitializationSettings(android: android));
}

Future<int> favoriBildirimleriniGonder() async {
  try {
    if (!await SunucuApi.instance.oturumVar()) return 0;
    final favoriler = await SunucuApi.instance.favoriler();
    final prefs = await SharedPreferences.getInstance();
    int gonderilen = 0;

    const detay = NotificationDetails(
      android: AndroidNotificationDetails(
        'favoriler',
        'Favori maçlar',
        importance: Importance.high,
        priority: Priority.high,
      ),
    );

    for (final f in favoriler) {
      if (f.okundu) continue;
      String? baslik;
      String? govde;

      if (f.durum == 'hazir') {
        baslik = 'Analiziniz hazır';
        govde = '${f.baslik}: ilk 11 açıklandı, analiziniz hazır.';
      } else if (f.durum == 'bitti') {
        baslik = 'Maç bitti';
        govde = '${f.baslik} maçı bitti. Skor: ${f.ozet?['skor'] ?? '-'}';
      } else if (f.durum == 'kredi-yetersiz') {
        baslik = 'Kredi yetersiz';
        govde = '${f.baslik} için otomatik analiz yapılamadı, kredi yükleyin.';
      }

      if (baslik != null && govde != null) {
        final anahtar = 'bildirildi_${f.id}_${f.durum}';
        if (prefs.getBool(anahtar) != true) {
          await _bildirim.show(f.id, baslik, govde, detay);
          await prefs.setBool(anahtar, true);
          gonderilen++;
        }
      }
    }
    return gonderilen;
  } catch (_) {
    return 0;
  }
}

@pragma('vm:entry-point')
void bildirimArkaPlan() {
  Workmanager().executeTask((gorev, veri) async {
    WidgetsFlutterBinding.ensureInitialized();
    await _bildirimHazirla();
    await favoriBildirimleriniGonder();
    return true;
  });
}

Future<void> bildirimBaslat() async {
  if (!Platform.isAndroid) return;
  try {
    await _bildirimHazirla();
    await _bildirim
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.requestNotificationsPermission();
    await Workmanager().initialize(bildirimArkaPlan);
    await Workmanager().registerPeriodicTask(
      'favori-kontrol',
      'favoriKontrol',
      frequency: const Duration(minutes: 15),
      existingWorkPolicy: ExistingPeriodicWorkPolicy.keep,
      constraints: Constraints(networkType: NetworkType.connected),
    );
  } catch (_) {}
}

// Anında Ustam tarafından yapılmıştır (https://anindaustam.com.tr)
