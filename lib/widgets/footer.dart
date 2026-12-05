import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../theme.dart';

class AppFooter extends StatelessWidget {
  const AppFooter({super.key});

  static final Uri _siteUri = Uri.parse('https://anindaustam.com.tr');

  Future<void> _launchSite() async {
    try {
      await launchUrl(_siteUri, mode: LaunchMode.externalApplication);
    } catch (_) {
      // Bağlantı açılamazsa sessizce devam edilir
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12.0, horizontal: 16.0),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Card(
              color: const Color(0xFFFFFFFF),
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16.0),
              ),
              clipBehavior: Clip.antiAlias,
              margin: EdgeInsets.zero,
              child: InkWell(
                borderRadius: BorderRadius.circular(16.0),
                onTap: _launchSite,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 8.0),
                  child: Image.asset(
                    'assets/anindaustam-logo.png',
                    height: 36.0,
                    fit: BoxFit.contain,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 6.0),
            const Text(
              'Anında Ustam tarafından yapılmıştır',
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11.0,
                color: kTextSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
