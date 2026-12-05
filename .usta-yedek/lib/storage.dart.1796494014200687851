import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'ai/ai_client.dart';
import 'models.dart';

class AppStorage {
  AppStorage._();
  static final AppStorage instance = AppStorage._();

  final FlutterSecureStorage _secureStorage = const FlutterSecureStorage();

  static const String _keyProvider = 'ai_provider';
  static const String _keyThemeMode = 'theme_mode';
  static const String _keyHistory = 'analysis_history';

  String _apiKeyStorageKey(AiProvider p) => 'api_key_${p.name}';
  String _modelStorageKey(AiProvider p) => 'model_${p.name}';

  Future<String?> apiKey(AiProvider p) async {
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
    if (val == null) return AiProvider.gemini;
    return AiProvider.values.firstWhere(
      (e) => e.name == val,
      orElse: () => AiProvider.gemini,
    );
  }

  Future<void> setProvider(AiProvider p) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyProvider, p.name);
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

  Future<ThemeMode> themeMode() async {
    final prefs = await SharedPreferences.getInstance();
    final val = prefs.getString(_keyThemeMode);
    if (val == null) return ThemeMode.system;
    return ThemeMode.values.firstWhere(
      (e) => e.name == val,
      orElse: () => ThemeMode.system,
    );
  }

  Future<void> setThemeMode(ThemeMode m) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyThemeMode, m.name);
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
