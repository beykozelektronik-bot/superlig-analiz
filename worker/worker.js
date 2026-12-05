export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/') {
      return new Response('Maç Analizi Worker aktif ve çalışıyor.', {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    if (request.method !== 'POST' || url.pathname !== '/analiz') {
      return new Response('Bulunamadı', { status: 404 });
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';
    if (!checkRateLimit(clientIp)) {
      return new Response(JSON.stringify({ error: 'Çok fazla istek, lütfen bekleyin.' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Geçersiz JSON' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    const prompt = body.prompt;
    if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > 30000) {
      return new Response(JSON.stringify({ error: 'Prompt 1 ile 30000 karakter arasında olmalıdır.' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    const systemPrompt = 'Sen uzman bir futbol maç analistisin. Sadece ve sadece geçerli JSON formatında yanıt üretmelisin, ek metin, açıklama veya markdown blokları (```json ... ``` gibi) kullanma. Yanıtın şu anahtarları içermelidir: evSahibiYuzde (int), deplasmanYuzde (int), beraberlikYuzde (int), macSkoru (string), ozet (string), riskDurumu (string), kilitOyuncular (dizi).';

    let resultText = null;
    let kaynak = null;

    if (env.GEMINI_API_KEY) {
      try {
        const geminiModel = env.GEMINI_MODEL || 'gemini-flash-latest';
        const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemPrompt}\n\nİstek: ${prompt}` }]
              }
            ],
            generationConfig: {
              responseMimeType: 'application/json'
            }
          }),
        });

        if (geminiRes.ok) {
          const data = await geminiRes.json();
          resultText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (resultText) {
            kaynak = 'gemini';
          }
        }
      } catch (err) {
        // Gemini hata verirse Groq'a düşecek
      }
    }

    if (!resultText && env.GROQ_API_KEY) {
      try {
        const groqModel = env.GROQ_MODEL || 'llama-3.3-70b-versatile';
        const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${env.GROQ_API_KEY}`,
          },
          body: JSON.stringify({
            model: groqModel,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: prompt }
            ],
            response_format: { type: 'json_object' }
          }),
        });

        if (groqRes.ok) {
          const data = await groqRes.json();
          resultText = data?.choices?.[0]?.message?.content;
          if (resultText) {
            kaynak = 'groq';
          }
        }
      } catch (err) {
        // Groq da başarısız olursa aşağıda 502 dönecek
      }
    }

    if (!resultText) {
      return new Response(JSON.stringify({ error: 'Yapay zeka servisinden yanıt alınamadı.' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    return new Response(JSON.stringify({ text: resultText, kaynak: kaynak }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
};

const rateLimitMap = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 6;

  let record = rateLimitMap.get(ip);
  if (!record || now > record.resetTime) {
    record = { count: 1, resetTime: now + windowMs };
    rateLimitMap.set(ip, record);
    return true;
  }

  if (record.count < maxRequests) {
    record.count++;
    return true;
  }

  return false;
}
