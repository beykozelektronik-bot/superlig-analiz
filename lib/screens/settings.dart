import 'package:flutter/material.dart';
import '../ai/ai_client.dart';
import '../storage.dart';
import '../widgets/footer.dart';
import 'guide.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final AppStorage _storage = AppStorage.instance;

  AiProvider _selectedProvider = AiProvider.free;

  final TextEditingController _apiKeyController = TextEditingController();
  final TextEditingController _modelController = TextEditingController();
  final TextEditingController _workerUrlController = TextEditingController();

  bool _obscureApiKey = true;
  bool _isLoading = true;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  @override
  void dispose() {
    _apiKeyController.dispose();
    _modelController.dispose();
    _workerUrlController.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    setState(() => _isLoading = true);
    final provider = await _storage.provider();
    final key = await _storage.apiKey(provider) ?? '';
    final model = await _storage.model(provider);
    final workerUrl = await _storage.workerUrl();

    if (mounted) {
      setState(() {
        _selectedProvider = provider;
        _apiKeyController.text = key;
        _modelController.text = model;
        _workerUrlController.text = workerUrl;
        _isLoading = false;
      });
    }
  }

  Future<void> _onProviderChanged(AiProvider? newProvider) async {
    if (newProvider == null || newProvider == _selectedProvider) return;

    setState(() {
      _selectedProvider = newProvider;
    });

    final key = await _storage.apiKey(newProvider) ?? '';
    final model = await _storage.model(newProvider);

    if (mounted) {
      setState(() {
        _apiKeyController.text = key;
        _modelController.text = model;
      });
    }
  }

  Future<void> _saveSettings() async {
    setState(() => _isSaving = true);

    await _storage.setProvider(_selectedProvider);
    await _storage.setWorkerUrl(_workerUrlController.text);
    await _storage.setApiKey(_selectedProvider, _apiKeyController.text);
    await _storage.setModel(_selectedProvider, _modelController.text);

    if (mounted) {
      setState(() => _isSaving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Ayarlar başarıyla kaydedildi'),
          duration: Duration(seconds: 2),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Ayarlar'),
        centerTitle: true,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 720),
                child: ListView(
                  padding: const EdgeInsets.all(16.0),
                  children: [
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Yapay Zeka Sağlayıcısı',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 12),
                            RadioListTile<AiProvider>(
                              title: const Text('Ücretsiz (anahtar gerekmez)'),
                              subtitle: const Text('Cloudflare Worker veya Pollinations AI'),
                              value: AiProvider.free,
                              groupValue: _selectedProvider,
                              onChanged: _onProviderChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<AiProvider>(
                              title: const Text('Ücretli: Claude'),
                              subtitle: const Text('Anthropic API hesabı gerekir'),
                              value: AiProvider.claude,
                              groupValue: _selectedProvider,
                              onChanged: _onProviderChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<AiProvider>(
                              title: const Text('Ücretli: OpenAI'),
                              subtitle: const Text('OpenAI API kredisi gerekir'),
                              value: AiProvider.openai,
                              groupValue: _selectedProvider,
                              onChanged: _onProviderChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${_selectedProvider.label} Yapılandırması',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 16),
                            if (_selectedProvider.isFree) ...[
                              TextField(
                                controller: _workerUrlController,
                                decoration: const InputDecoration(
                                  labelText: 'Sunucu adresi (Worker, isteğe bağlı)',
                                  hintText: 'https://...',
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                'Boş bırakılırsa varsayılan ücretsiz sunucular ve yedek sistemler kullanılır.',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.colorScheme.onSurface.withOpacity(0.7),
                                ),
                              ),
                            ] else ...[
                              TextField(
                                controller: _apiKeyController,
                                obscureText: _obscureApiKey,
                                decoration: InputDecoration(
                                  labelText: 'API Anahtarı',
                                  hintText: '${_selectedProvider.label} API anahtarınızı girin',
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      _obscureApiKey
                                          ? Icons.visibility
                                          : Icons.visibility_off,
                                    ),
                                    onPressed: () {
                                      setState(() {
                                        _obscureApiKey = !_obscureApiKey;
                                      });
                                    },
                                  ),
                                ),
                              ),
                              const SizedBox(height: 16),
                              TextField(
                                controller: _modelController,
                                decoration: InputDecoration(
                                  labelText: 'Model Adı',
                                  helperText:
                                      'Varsayılan: ${_selectedProvider.defaultModel}',
                                ),
                              ),
                            ],
                            const SizedBox(height: 16),
                            ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: Icon(
                                Icons.help_outline,
                                color: theme.colorScheme.primary,
                              ),
                              title: const Text('API anahtarı nasıl alınır?'),
                              subtitle: const Text('Adım adım rehber için dokunun'),
                              trailing: const Icon(Icons.chevron_right),
                              onTap: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) => const GuideScreen(),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 16),
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                onPressed: _isSaving ? null : _saveSettings,
                                icon: _isSaving
                                    ? const SizedBox(
                                        width: 18,
                                        height: 18,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: Colors.white,
                                        ),
                                      )
                                    : const Icon(Icons.save),
                                label: Text(_isSaving ? 'Kaydediliyor...' : 'Kaydet'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 24),
                    const AppFooter(),
                  ],
                ),
              ),
            ),
    );
  }
}
