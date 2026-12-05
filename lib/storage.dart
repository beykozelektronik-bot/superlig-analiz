import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'ai/ai_client.dart';
import 'models.dart';

class AppStorage {
  AppStorage._();
  static final AppStorage instance = AppStorage._();

  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage();

  static const String _keyProvider = 'ai_provider';
  static const String _keyWorkerUrl = 'worker_url';
  static const String _keyFavorites = 'favorite_leagues';
  static const String _keyHistory = 'analysis_history';

  String _apiKeyStorageKey(AiProvider p) => 'api_key_${p.name}';
  String _modelStorageKey(AiProvider p) => 'model_${p.name}';

  Future<String?> apiKey(AiProvider p) async {
    if (p == AiProvider.free) return '';
    return await _secureStorage.read(key: _apiKeyStorageKey(p));
  }

  Future<void> setApiKey(AiProvider p, String v) async {
    final key = _apiKeyStorageKey(p);
    if (v.trim().isEmpty) {
      await _secureStorage.delete(key: key);
    } else {
      await _secureStorage.write(key: key, value: v.trim());
    }
  }

  Future<AiProvider> provider() async {
    final prefs = await SharedPreferences.getInstance();
    final val = prefs.getString(_keyProvider);
    if (val == null) return AiProvider.free;
    return AiProvider.values.firstWhere(
      (e) => e.name == val,
      orElse: () => AiProvider.free,
    );
  }

  Future<void> setProvider(AiProvider p) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyProvider, p.name);
  }

  Future<String> workerUrl() async {
    final prefs = await SharedPreferences.getInstance();
    final val = prefs.getString(_keyWorkerUrl);
    if (val == null || val.trim().isEmpty) {
      return const String.fromEnvironment('WORKER_URL');
    }
    return val;
  }

  Future<void> setWorkerUrl(String v) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyWorkerUrl, v.trim());
  }

  Future<List<String>> favorites() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getStringList(_keyFavorites) ?? <String>[];
  }

  Future<void> setFavorites(List<String> favs) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_keyFavorites, favs);
  }

  Future<String> model(AiProvider p) async {
    final prefs = await SharedPreferences.getInstance();
    final val = prefs.getString(_modelStorageKey(p));
    if (val == null || val.trim().isEmpty) {
      return p.defaultModel;
    }
    return val;
  }

  Future<void> setModel(AiProvider p, String v) async {
    final prefs = await SharedPreferences.getInstance();
    final valueToSave = v.trim().isEmpty ? p.defaultModel : v.trim();
    await prefs.setString(_modelStorageKey(p), valueToSave);
  }

  Future<List<Analysis>> history() async {
    final prefs = await SharedPreferences.getInstance();
    final rawList = prefs.getStringList(_keyHistory);
    if (rawList == null) return [];

    final result = <Analysis>[];
    for (final raw in rawList) {
      try {
        final map = jsonDecode(raw) as Map<String, dynamic>;
        result.add(Analysis.fromJson(map));
      } catch (_) {
        // Bozuk geçmiş kaydı atlanır
      }
    }
    return result;
  }

  Future<void> addAnalysis(Analysis a) async {
    final currentHistory = await history();
    currentHistory.removeWhere((item) => item.id == a.id);
    currentHistory.insert(0, a);

    final trimmed = currentHistory.length > 100
        ? currentHistory.sublist(0, 100)
        : currentHistory;

    final encodedList = trimmed.map((e) => jsonEncode(e.toJson())).toList();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_keyHistory, encodedList);
  }

  Future<void> deleteAnalysis(String id) async {
    final currentHistory = await history();
    currentHistory.removeWhere((item) => item.id == id);

    final encodedList =
        currentHistory.map((e) => jsonEncode(e.toJson())).toList();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_keyHistory, encodedList);
  }
}
