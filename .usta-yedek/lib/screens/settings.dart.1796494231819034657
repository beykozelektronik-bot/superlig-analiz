import 'package:flutter/material.dart';
import '../ai/ai_client.dart';
import '../main.dart';
import '../storage.dart';
import '../widgets/footer.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final AppStorage _storage = AppStorage.instance;

  AiProvider _selectedProvider = AiProvider.gemini;
  ThemeMode _selectedThemeMode = ThemeMode.system;

  final TextEditingController _apiKeyController = TextEditingController();
  final TextEditingController _modelController = TextEditingController();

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
    super.dispose();
  }

  Future<void> _loadSettings() async {
    setState(() => _isLoading = true);
    final provider = await _storage.provider();
    final theme = await _storage.themeMode();
    final key = await _storage.apiKey(provider) ?? '';
    final model = await _storage.model(provider);

    if (mounted) {
      setState(() {
        _selectedProvider = provider;
        _selectedThemeMode = theme;
        _apiKeyController.text = key;
        _modelController.text = model;
        _isLoading = false;
      });
    }
  }

  Future<void> _onProviderChanged(AiProvider? newProvider) async {
    if (newProvider == null || newProvider == _selectedProvider) return;

    // Mevcut formdaki değeri geçici kaydetmek yerine sağlayıcıyı değiştirip onun verisini yükleyelim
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

  Future<void> _onThemeChanged(ThemeMode? newMode) async {
    if (newMode == null) return;
    setState(() {
      _selectedThemeMode = newMode;
    });
    SuperLigApp.themeNotifier.value = newMode;
    await _storage.setThemeMode(newMode);
  }

  Future<void> _saveSettings() async {
    setState(() => _isSaving = true);

    await _storage.setProvider(_selectedProvider);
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

  String _getKeySourceUrl(AiProvider provider) {
    switch (provider) {
      case AiProvider.gemini:
        return 'https://aistudio.google.com';
      case AiProvider.groq:
        return 'https://console.groq.com';
      case AiProvider.claude:
        return 'https://console.anthropic.com';
      case AiProvider.openai:
        return 'https://platform.openai.com';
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
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: BorderSide(
                          color: theme.colorScheme.outlineVariant,
                        ),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Yapay Zeka Sağlayıcısı',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Ücretsiz Seçenekler',
                              style: TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                                color: Colors.grey,
                              ),
                            ),
                            RadioListTile<AiProvider>(
                              title: Text(AiProvider.gemini.label),
                              subtitle: const Text('Ücretsiz kullanım kotası'),
                              value: AiProvider.gemini,
                              groupValue: _selectedProvider,
                              onChanged: _onProviderChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<AiProvider>(
                              title: Text(AiProvider.groq.label),
                              subtitle: const Text('Hızlı ve ücretsiz erişim'),
                              value: AiProvider.groq,
                              groupValue: _selectedProvider,
                              onChanged: _onProviderChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            const Divider(),
                            const Text(
                              'Ücretli Seçenekler',
                              style: TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                                color: Colors.grey,
                              ),
                            ),
                            RadioListTile<AiProvider>(
                              title: Text(AiProvider.claude.label),
                              subtitle: const Text('Anthropic API hesabı gerekir'),
                              value: AiProvider.claude,
                              groupValue: _selectedProvider,
                              onChanged: _onProviderChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<AiProvider>(
                              title: Text(AiProvider.openai.label),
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
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: BorderSide(
                          color: theme.colorScheme.outlineVariant,
                        ),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${_selectedProvider.label} Yapılandırması',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 16),
                            TextField(
                              controller: _apiKeyController,
                              obscureText: _obscureApiKey,
                              decoration: InputDecoration(
                                labelText: 'API Anahtarı',
                                hintText: '${_selectedProvider.label} API anahtarınızı girin',
                                border: const OutlineInputBorder(),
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
                            const SizedBox(height: 8),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: theme.colorScheme.surfaceContainerHighest
                                    .withOpacity(0.5),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Icon(
                                    Icons.info_outline,
                                    size: 20,
                                    color: theme.colorScheme.primary,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          'API anahtarınızı aşağıdaki adresten alabilirsiniz:',
                                          style: theme.textTheme.bodySmall,
                                        ),
                                        const SizedBox(height: 4),
                                        SelectableText(
                                          _getKeySourceUrl(_selectedProvider),
                                          style: theme.textTheme.bodySmall
                                              ?.copyWith(
                                            color: theme.colorScheme.primary,
                                            fontWeight: FontWeight.bold,
                                            decoration: TextDecoration.underline,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 16),
                            TextField(
                              controller: _modelController,
                              decoration: InputDecoration(
                                labelText: 'Model Adı',
                                helperText:
                                    'Varsayılan: ${_selectedProvider.defaultModel}',
                                border: const OutlineInputBorder(),
                              ),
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
                    const SizedBox(height: 16),
                    Card(
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                        side: BorderSide(
                          color: theme.colorScheme.outlineVariant,
                        ),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Görünüm ve Tema',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 8),
                            RadioListTile<ThemeMode>(
                              title: const Text('Sistem Teması'),
                              subtitle: const Text('Cihaz ayarlarına uyum sağlar'),
                              value: ThemeMode.system,
                              groupValue: _selectedThemeMode,
                              onChanged: _onThemeChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<ThemeMode>(
                              title: const Text('Açık Tema'),
                              value: ThemeMode.light,
                              groupValue: _selectedThemeMode,
                              onChanged: _onThemeChanged,
                              contentPadding: EdgeInsets.zero,
                            ),
                            RadioListTile<ThemeMode>(
                              title: const Text('Koyu Tema'),
                              value: ThemeMode.dark,
                              groupValue: _selectedThemeMode,
                              onChanged: _onThemeChanged,
                              contentPadding: EdgeInsets.zero,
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
