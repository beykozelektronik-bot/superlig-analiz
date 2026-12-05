import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;

enum AiProvider { gemini, groq, claude, openai }

extension AiProviderExtension on AiProvider {
  String get label {
    switch (this) {
      case AiProvider.gemini:
        return 'Gemini';
      case AiProvider.groq:
        return 'Groq';
      case AiProvider.claude:
        return 'Claude';
      case AiProvider.openai:
        return 'OpenAI';
    }
  }

  String get defaultModel {
    switch (this) {
      case AiProvider.gemini:
        return 'gemini-flash-latest';
      case AiProvider.groq:
        return 'llama-3.3-70b-versatile';
      case AiProvider.claude:
        return 'claude-sonnet-5-5';
      case AiProvider.openai:
        return 'gpt-5-mini';
    }
  }

  bool get isFree {
    switch (this) {
      case AiProvider.gemini:
      case AiProvider.groq:
        return true;
      case AiProvider.claude:
      case AiProvider.openai:
        return false;
    }
  }
}

class AiException implements Exception {
  final String message;
  const AiException(this.message);

  @override
  String toString() => message;
}

class AiClient {
  final http.Client _client;

  AiClient([http.Client? client]) : _client = client ?? http.Client();

  Future<String> complete({
    required AiProvider provider,
    required String apiKey,
    required String model,
    required String system,
    required String user,
  }) async {
    try {
      switch (provider) {
        case AiProvider.gemini:
          return await _completeGemini(
            apiKey: apiKey,
            model: model,
            system: system,
            user: user,
          );
        case AiProvider.groq:
          return await _completeGroq(
            apiKey: apiKey,
            model: model,
            system: system,
            user: user,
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
      throw const AiException('İstek zaman aşımına uğradı (90 sn)');
    } on AiException {
      rethrow;
    } catch (e) {
      throw AiException('Bağlantı hatası: $e');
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

  Future<String> _completeGemini({
    required String apiKey,
    required String model,
    required String system,
    required String user,
  }) async {
    final url = Uri.parse(
        'https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent');

    final headers = {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    };

    final body = jsonEncode({
      'systemInstruction': {
        'parts': [
          {'text': system}
        ]
      },
      'contents': [
        {
          'role': 'user',
          'parts': [
            {'text': user}
          ]
        }
      ],
      'generationConfig': {
        'responseMimeType': 'application/json',
      }
    });

    final response = await _client
        .post(url, headers: headers, body: body)
        .timeout(const Duration(seconds: 90));

    _handleStatusCode(response.statusCode);

    final responseBody = utf8.decode(response.bodyBytes);
    final data = jsonDecode(responseBody) as Map<String, dynamic>;

    final candidates = data['candidates'] as List?;
    if (candidates != null && candidates.isNotEmpty) {
      final content = candidates[0]['content'] as Map<String, dynamic>?;
      final parts = content?['parts'] as List?;
      if (parts != null && parts.isNotEmpty) {
        final text = parts[0]['text'] as String?;
        if (text != null && text.isNotEmpty) {
          return text;
        }
      }
    }

    throw const AiException('Gemini servisinden yanıt alınamadı');
  }

  Future<String> _completeGroq({
    required String apiKey,
    required String model,
    required String system,
    required String user,
  }) async {
    final url = Uri.parse('https://api.groq.com/openai/v1/chat/completions');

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
        return content;
      }
    }

    throw const AiException('Groq servisinden yanıt alınamadı');
  }

  Future<String> _completeClaude({
    required String apiKey,
    required String model,
    required String system,
    required String user,
  }) async {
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
        return content;
      }
    }

    throw const AiException('OpenAI servisinden yanıt alınamadı');
  }
}
