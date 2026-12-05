import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../theme.dart';
import '../widgets/footer.dart';

class GuideScreen extends StatelessWidget {
  const GuideScreen({super.key});

  Future<void> _launchUrl(String url) async {
    final uri = Uri.parse(url);
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('API Anahtarı Rehberi'),
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: ListView(
            padding: const EdgeInsets.all(16.0),
            children: [
              const Text(
                'Yapay zeka modellerini kullanabilmeniz için gerekli API anahtarlarını nasıl alacağınızı ve nereye ekleyeceğinizi aşağıda bulabilirsiniz.',
                style: TextStyle(
                  fontSize: 14.0,
                  color: kTextSecondary,
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 16.0),
              
              // Gemini
              Card(
                child: ExpansionTile(
                  title: const Text(
                    'Gemini (Ücretsiz)',
                    style: TextStyle(fontWeight: FontWeight.w800, color: kText),
                  ),
                  subtitle: const Text(
                    'Google AI Studio üzerinden ücretsiz anahtar',
                    style: TextStyle(fontSize: 12.0, color: kTextSecondary),
                  ),
                  childrenPadding: const EdgeInsets.all(16.0),
                  expandedCrossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    InkWell(
                      onTap: () => _launchUrl('https://aistudio.google.com'),
                      child: const Text(
                        'https://aistudio.google.com',
                        style: TextStyle(
                          color: kAccent,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12.0),
                    const Text('1. Bağlantıya tıklayarak Google AI Studio hesabınıza giriş yapın.'),
                    const SizedBox(height: 6.0),
                    const Text('2. Sol üst veya orta alandaki "Get API key" (API anahtarı al) butonuna tıklayın.'),
                    const SizedBox(height: 6.0),
                    const Text('3. Yeni bir API anahtarı oluşturun ve kopyalayın.'),
                    const SizedBox(height: 6.0),
                    const Text('4. Bu anahtar uygulamaya DEĞİL, kullandığınız Cloudflare Worker\'a secret olarak (GEMINI_API_KEY adıyla) girilir.'),
                  ],
                ),
              ),
              const SizedBox(height: 12.0),

              // Groq
              Card(
                child: ExpansionTile(
                  title: const Text(
                    'Groq (Ücretsiz)',
                    style: TextStyle(fontWeight: FontWeight.w800, color: kText),
                  ),
                  subtitle: const Text(
                    'Groq Console üzerinden ücretsiz anahtar',
                    style: TextStyle(fontSize: 12.0, color: kTextSecondary),
                  ),
                  childrenPadding: const EdgeInsets.all(16.0),
                  expandedCrossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    InkWell(
                      onTap: () => _launchUrl('https://console.groq.com'),
                      child: const Text(
                        'https://console.groq.com',
                        style: TextStyle(
                          color: kAccent,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12.0),
                    const Text('1. Bağlantıya tıklayarak Groq Console sayfasına gidin ve hesap oluşturun/giriş yapın.'),
                    const SizedBox(height: 6.0),
                    const Text('2. Sol menüden "API Keys" bölümüne gidin.'),
                    const SizedBox(height: 6.0),
                    const Text('3. "Create API Key" butonuna basarak yeni bir anahtar oluşturun ve kopyalayın.'),
                    const SizedBox(height: 6.0),
                    const Text('4. Bu anahtar uygulamaya DEĞİL, kullandığınız Cloudflare Worker\'a secret olarak (GROQ_API_KEY adıyla) girilir.'),
                  ],
                ),
              ),
              const SizedBox(height: 12.0),

              // Claude
              Card(
                child: ExpansionTile(
                  title: const Text(
                    'Claude (Ücretli)',
                    style: TextStyle(fontWeight: FontWeight.w800, color: kText),
                  ),
                  subtitle: const Text(
                    'Anthropic Console üzerinden ücretli anahtar',
                    style: TextStyle(fontSize: 12.0, color: kTextSecondary),
                  ),
                  childrenPadding: const EdgeInsets.all(16.0),
                  expandedCrossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    InkWell(
                      onTap: () => _launchUrl('https://console.anthropic.com'),
                      child: const Text(
                        'https://console.anthropic.com',
                        style: TextStyle(
                          color: kAccent,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12.0),
                    const Text('1. Bağlantıya tıklayarak Anthropic Console platformuna üye olun.'),
                    const SizedBox(height: 6.0),
                    const Text('2. Hesabınıza ödeme yöntemi ekleyip bakiye yükleyin (Ücretli hizmettir).'),
                    const SizedBox(height: 6.0),
                    const Text('3. "API Keys" sekmesinden yeni bir anahtar oluşturun.'),
                    const SizedBox(height: 6.0),
                    const Text('4. Uygulamada Ayarlar sayfasına gidin, mod olarak Claude\'u seçin ve oluşturduğunuz API anahtarını ilgili alana yapıştırın.'),
                  ],
                ),
              ),
              const SizedBox(height: 12.0),

              // OpenAI
              Card(
                child: ExpansionTile(
                  title: const Text(
                    'OpenAI (Ücretli)',
                    style: TextStyle(fontWeight: FontWeight.w800, color: kText),
                  ),
                  subtitle: const Text(
                    'OpenAI Platform üzerinden ücretli anahtar',
                    style: TextStyle(fontSize: 12.0, color: kTextSecondary),
                  ),
                  childrenPadding: const EdgeInsets.all(16.0),
                  expandedCrossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    InkWell(
                      onTap: () => _launchUrl('https://platform.openai.com'),
                      child: const Text(
                        'https://platform.openai.com',
                        style: TextStyle(
                          color: kAccent,
                          decoration: TextDecoration.underline,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12.0),
                    const Text('1. Bağlantıya tıklayarak OpenAI platformuna giriş yapın.'),
                    const SizedBox(height: 6.0),
                    const Text('2. Faturalandırma (Billing) alanından hesabınıza bakiye yükleyin (Ücretli hizmettir).'),
                    const SizedBox(height: 6.0),
                    const Text('3. "API keys" bölümünden yeni bir gizli anahtar (secret key) oluşturun.'),
                    const SizedBox(height: 6.0),
                    const Text('4. Uygulamada Ayarlar sayfasına gidin, mod olarak OpenAI\'yi seçin ve aldığınız anahtarı ilgili alana yapıştırarak kaydedin.'),
                  ],
                ),
              ),
              const SizedBox(height: 24.0),
              const AppFooter(),
            ],
          ),
        ),
      ),
    );
  }
}

