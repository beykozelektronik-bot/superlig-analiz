import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'prompt.dart';

enum AiProvider { free, claude, openai }

extension AiProviderExtension on AiProvider {
  String get label {
    switch (this) {
      case AiProvider.free:
        return 'Ücretsiz';
      case AiProvider.claude:
        return 'Claude';
      case AiProvider.openai:
        return 'OpenAI';
    }
  }

  String get defaultModel {
    switch (this) {
      case AiProvider.free:
        return '';
      case AiProvider.claude:
        return 'claude-sonnet-5-5';
      case AiProvider.openai:
        return 'gpt-5-mini';
    }
  }

  bool get isFree => this == AiProvider.free;
  bool get needsKey => this != AiProvider.free;
}

class AiException implements Exception {
  final String message;
  const AiException(this.message);

  @override
  String toString() => message;
}

class AiClient {
  final http.Client _client;
  String lastSource = '';

  AiClient([http.Client? client]) : _client = client ?? http.Client();

  Future<String> complete({
    required AiProvider provider,
    required String apiKey,
    required String model,
    required String system,
    required String user,
    String workerUrl = '',
  }) async {
    try {
      if (provider != AiProvider.free) {
        final validModelRegex = RegExp(r'^[A-Za-z0-9._:/-]+$');
        if (!validModelRegex.hasMatch(model)) {
          throw const AiException('Geçersiz model adı');
        }
      }

      switch (provider) {
        case AiProvider.free:
          return await _completeFree(
            system: system,
            user: user,
            workerUrl: workerUrl,
          );
        case AiProvider.claude:
          return await _completeClaude(
            apiKey: apiKey,
            model: model,
            system: system,
            user: user,
          );
        case AiProvider.openai:
          return await _completeOpenAi(
            apiKey: apiKey,
            model: model,
            system: system,
            user: user,
          );
      }
    } on TimeoutException {
      throw const AiException('İstek zaman aşımına uğradı');
    } on AiException {
      rethrow;
    } catch (_) {
      throw const AiException('Bağlantı hatası oluştu');
    }
  }

  void _handleStatusCode(int statusCode) {
    if (statusCode == 401 || statusCode == 403) {
      throw const AiException('API anahtarı geçersiz');
    } else if (statusCode == 429) {
      throw const AiException('Kota doldu');
    } else if (statusCode == 404) {
      throw const AiException(
          "Model bulunamadı, Ayarlar'dan model adını değiştirin");
    } else if (statusCode < 200 || statusCode >= 300) {
      throw AiException('AI servis hatası (HTTP $statusCode)');
    }
  }

  Future<String> _completeFree({
    required String system,
    required String user,
    required String workerUrl,
  }) async {
    final trimmedWorkerUrl = workerUrl.trim();
    if (trimmedWorkerUrl.isNotEmpty && trimmedWorkerUrl.startsWith('https://')) {
      try {
        final cleanUrl = trimmedWorkerUrl.endsWith('/')
            ? trimmedWorkerUrl.substring(0, trimmedWorkerUrl.length - 1)
            : trimmedWorkerUrl;
        final url = Uri.parse('$cleanUrl/analiz');

        final response = await _client.post(
          url,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'prompt': user}),
        ).timeout(const Duration(seconds: 45));

        if (response.statusCode == 200) {
          final responseBody = utf8.decode(response.bodyBytes);
          final data = jsonDecode(responseBody) as Map<String, dynamic>;
          final text = data['text'] as String?;
          final kaynak = data['kaynak'] as String?;
          if (text != null && text.trim().isNotEmpty) {
            parseResult(text); // biçim yanlışsa yedeğe geç
            lastSource = 'Sunucu (${kaynak ?? 'gemini'})';
            return text;
          }
        }
      } catch (_) {
        // Worker çağrısında hata olursa doğrudan Pollinations fallback'ine geçilir.
      }
    }

    // Fallback: Pollinations AI
    final pollUrl = Uri.parse('https://text.pollinations.ai/openai');
    final pollResponse = await _client.post(
      pollUrl,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'model': 'openai',
        'messages': [
          {'role': 'system', 'content': system},
          {'role': 'user', 'content': user},
        ],
        'response_format': {'type': 'json_object'},
      }),
    ).timeout(const Duration(seconds: 90));

    if (pollResponse.statusCode == 200) {
      final responseBody = utf8.decode(pollResponse.bodyBytes);
      final data = jsonDecode(responseBody) as Map<String, dynamic>;
      final choices = data['choices'] as List?;
      if (choices != null && choices.isNotEmpty) {
        final message = choices[0]['message'] as Map<String, dynamic>?;
        final content = message?['content'] as String?;
        if (content != null && content.isNotEmpty) {
          lastSource = 'Pollinations';
          return content;
        }
      }
    }

    throw const AiException('Ücretsiz AI servisinden yanıt alınamadı');
  }

  Future<String> _completeClaude({
    required String apiKey,
    required String model,
    required String system,
    required String user,
  }) async {
    if (apiKey.trim().isEmpty) {
      throw const AiException('API anahtarı girilmedi');
    }

    final url = Uri.parse('https://api.anthropic.com/v1/messages');

    final headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    };

    final body = jsonEncode({
      'model': model,
      'max_tokens': 8000,
      'system': system,
      'messages': [
        {'role': 'user', 'content': user},
      ],
    });

    final response = await _client
        .post(url, headers: headers, body: body)
        .timeout(const Duration(seconds: 90));

    _handleStatusCode(response.statusCode);

    final responseBody = utf8.decode(response.bodyBytes);
    final data = jsonDecode(responseBody) as Map<String, dynamic>;

    final contentList = data['content'] as List?;
    if (contentList != null && contentList.isNotEmpty) {
      final textParts = <String>[];
      for (final item in contentList) {
        if (item is Map<String, dynamic> && item['type'] == 'text') {
          final text = item['text'] as String?;
          if (text != null && text.isNotEmpty) {
            textParts.add(text);
          }
        }
      }
      if (textParts.isNotEmpty) {
        lastSource = 'Claude';
        return textParts.join('\n');
      }
    }

    throw const AiException('Claude servisinden yanıt alınamadı');
  }

  Future<String> _completeOpenAi({
    required String apiKey,
    required String model,
    required String system,
    required String user,
  }) async {
    if (apiKey.trim().isEmpty) {
      throw const AiException('API anahtarı girilmedi');
    }

    final url = Uri.parse('https://api.openai.com/v1/chat/completions');

    final headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $apiKey',
    };

    final body = jsonEncode({
      'model': model,
      'messages': [
        {'role': 'system', 'content': system},
        {'role': 'user', 'content': user},
      ],
      'response_format': {'type': 'json_object'},
    });

    final response = await _client
        .post(url, headers: headers, body: body)
        .timeout(const Duration(seconds: 90));

    _handleStatusCode(response.statusCode);

    final responseBody = utf8.decode(response.bodyBytes);
    final data = jsonDecode(responseBody) as Map<String, dynamic>;

    final choices = data['choices'] as List?;
    if (choices != null && choices.isNotEmpty) {
      final message = choices[0]['message'] as Map<String, dynamic>?;
      final content = message?['content'] as String?;
      if (content != null && content.isNotEmpty) {
        lastSource = 'OpenAI';
        return content;
      }
    }

    throw const AiException('OpenAI servisinden yanıt alınamadı');
  }
}
