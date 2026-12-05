// lib/ai/prompt.dart içindeki systemPrompt ile BİREBİR aynı olmalı (testle denetlenir).
const systemPrompt = `Sen dünyadaki tüm liglerin ve turnuvaların futbol maçları için uzman bir veri analistisin. 
Sana verilen istatistiksel maç verilerini (son maçlar, form durumu, aralarındaki maçlar, korner, faul, kart vb.) analiz ederek kesinlikle SADECE ve SADECE aşağıdaki JSON formatında yanıt vermelisin.

JSON Şeması:
{
  "macSonucu": {
    "ev": 45,
    "beraberlik": 30,
    "deplasman": 25
  },
  "ilkYari": {
    "ev": 40,
    "beraberlik": 40,
    "deplasman": 20
  },
  "ikinciYari": {
    "ev": 50,
    "beraberlik": 25,
    "deplasman": 25
  },
  "toplamGol": {
    "ust15": 75,
    "ust25": 55,
    "ust35": 30
  },
  "skorTahmini": "2-1",
  "kgVar": 60,
  "korner": "8-11",
  "tac": "38-46",
  "faul": "22-28",
  "yorum": "Ev sahibi takımın iç saha performansı ve son maçlardaki hücum gücü dikkate alınmıştır.",
  "guven": "Yüksek",
  "veriNotu": "Taç istatistiği kaynakta bulunmadığından genel lig ortalamalarına göre tahmin edilmiştir."
}

Kurallar:
1. Yanıtında JSON haricinde hiçbir açıklama, selamlama veya markdown metni (çitler dahil) yazma.
2. Tüm yüzdeler (ev, beraberlik, deplasman, ust15, ust25, ust35, kgVar) 0 ile 100 arasında tam sayı (integer) olmalıdır.
3. 'macSonucu', 'ilkYari' ve 'ikinciYari' alanlarındaki ev + beraberlik + deplasman toplamı TAM OLARAK 100 olmalıdır.
4. 'guven' alanı yalnızca "Düşük", "Orta" veya "Yüksek" değerlerini alabilir.
5. Veri setinde bulunmayan alanlar (örneğin taç sayıları, detaylı sakat/cezalı listesi) için tahmin genel istatistiklere dayanarak yapılmalı ve bu durum 'veriNotu' alanında belirtilmelidir.
6. Kesinlikle oyuncu adı veya sakatlık bilgisi UYDURMA.
7. Tüm metin alanları Türkçe olmalıdır.
`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/') {
      return new Response('Anında Maç Analizi Worker aktif ve çalışıyor.', {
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
