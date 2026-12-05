// Yapay zeka çağrıları SUNUCUDA yapılır; anahtarlar yalnızca ortam dosyasında durur, uygulamaya hiç gitmez.
// Sıra panelden ayarlanır; anahtarı olmayan sağlayıcı atlanır, biri hata verirse sıradakine geçilir.

// lib/ai/prompt.dart içindeki systemPrompt ile aynı (test/istem.test.js denetler).
export const SISTEM_ISTEMI = `Sen dünyadaki tüm liglerin ve turnuvaların futbol maçları için uzman bir veri analistisin. 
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

/** Uygulamadaki buildUserPrompt ile aynı biçim. */
export function kullaniciIstemi(mac, veri) {
  return [
    'ANALİZ EDİLECEK MAÇ BİLGİLERİ:',
    `Ev Sahibi: ${mac.ev}`,
    `Deplasman: ${mac.deplasman}`,
    `Tarih: ${mac.tarih}`,
    '',
    'DETAYLI İSTATİSTİK VERİLERİ (JSON):',
    JSON.stringify(veri, null, 2),
    '',
    'Yukarıdaki verileri analiz et ve belirtilen JSON formatında maç tahmin raporunu üret.',
    '',
  ].join('\n');
}

// ---------- Yanıtı doğrulama ve düzeltme (uygulamadaki parseResult ile aynı kurallar) ----------
const tamsayi = (v) => {
  let n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v.replace('%', '').trim()) : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
};
function ucluDuzelt(g) {
  if (!g || typeof g !== 'object') return { ev: 34, beraberlik: 33, deplasman: 33 };
  const ev = tamsayi(g.ev), ber = tamsayi(g.beraberlik), dep = tamsayi(g.deplasman);
  const top = ev + ber + dep;
  if (top <= 0) return { ev: 34, beraberlik: 33, deplasman: 33 };
  let r = [Math.round(ev / top * 100), Math.round(ber / top * 100), Math.round(dep / top * 100)];
  const fark = 100 - (r[0] + r[1] + r[2]);
  if (fark) { const i = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2; r[i] += fark; }
  r = r.map((x) => Math.min(100, Math.max(0, x)));
  return { ev: r[0], beraberlik: r[1], deplasman: r[2] };
}
const kisaMetin = (v, varsayilan, maks = 2000) => (v == null ? varsayilan : String(v).slice(0, maks));

/** Ham yapay zeka metnini doğrular; geçersizse Error fırlatır, geçerliyse temiz nesne döndürür. */
export function sonucCoz(ham) {
  let s = String(ham ?? '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('JSON bulunamadı');
  const p = JSON.parse(s.slice(a, b + 1));
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('JSON nesne değil');
  if (!p.macSonucu || typeof p.macSonucu !== 'object') throw new Error('macSonucu yok');
  const tg = p.toplamGol && typeof p.toplamGol === 'object' ? p.toplamGol : {};
  const g = String(p.guven ?? '').trim().toLocaleLowerCase('tr');
  return {
    macSonucu: ucluDuzelt(p.macSonucu),
    ilkYari: ucluDuzelt(p.ilkYari),
    ikinciYari: ucluDuzelt(p.ikinciYari),
    toplamGol: { ust15: tamsayi(tg.ust15), ust25: tamsayi(tg.ust25), ust35: tamsayi(tg.ust35) },
    skorTahmini: kisaMetin(p.skorTahmini, '1-1', 20),
    kgVar: tamsayi(p.kgVar),
    korner: kisaMetin(p.korner, '8-10', 20),
    tac: kisaMetin(p.tac, '35-45', 20),
    faul: kisaMetin(p.faul, '20-25', 20),
    yorum: kisaMetin(p.yorum, 'Analiz tamamlandı.'),
    guven: g === 'yüksek' || g === 'yuksek' ? 'Yüksek' : g === 'düşük' || g === 'dusuk' ? 'Düşük' : 'Orta',
    veriNotu: kisaMetin(p.veriNotu, ''),
  };
}

// ---------- Sağlayıcılar ----------
const MODEL_DESENI = /^[A-Za-z0-9._:/-]{1,100}$/;

async function istek(url, secenekler, sureMs, cagir) {
  const r = await cagir(url, { ...secenekler, signal: AbortSignal.timeout(sureMs) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** OpenAI uyumlu servisler: adres ve varsayılan model */
const UYUMLU = {
  groq: ['https://api.groq.com/openai/v1/chat/completions', 'llama-3.3-70b-versatile'],
  openrouter: ['https://openrouter.ai/api/v1/chat/completions', 'openrouter/free'],
  mistral: ['https://api.mistral.ai/v1/chat/completions', 'mistral-small-latest'],
  cerebras: ['https://api.cerebras.ai/v1/chat/completions', 'gpt-oss-120b'],
  openai: ['https://api.openai.com/v1/chat/completions', 'gpt-5-mini'],
};

function uyumluSaglayici(ad) {
  const [adres, varsayilanModel] = UYUMLU[ad];
  return async ({ anahtar, model, kullanici, cagir }) => {
    const v = await istek(adres, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anahtar}` },
      body: JSON.stringify({
        model: model || varsayilanModel,
        messages: [{ role: 'system', content: SISTEM_ISTEMI }, { role: 'user', content: kullanici }],
        response_format: { type: 'json_object' },
      }),
    }, 90_000, cagir);
    return v?.choices?.[0]?.message?.content ?? '';
  };
}

export const SAGLAYICI_ADLARI = ['gemini', 'groq', 'openrouter', 'mistral', 'cerebras', 'claude', 'openai', 'pollinations'];
/** Anahtar istemeyen sağlayıcılar (en sona yedek olarak konur) */
const ANAHTARSIZ = new Set(['pollinations']);

const SAGLAYICILAR = {
  async gemini({ anahtar, model, kullanici, cagir }) {
    const m = model || 'gemini-flash-latest';
    const v = await istek(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': anahtar },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SISTEM_ISTEMI }] },
        contents: [{ role: 'user', parts: [{ text: kullanici }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }, 90_000, cagir);
    return v?.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? '';
  },
  groq: uyumluSaglayici('groq'),
  openrouter: uyumluSaglayici('openrouter'),
  mistral: uyumluSaglayici('mistral'),
  cerebras: uyumluSaglayici('cerebras'),
  openai: uyumluSaglayici('openai'),
  async claude({ anahtar, model, kullanici, cagir }) {
    const v = await istek('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': anahtar, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: model || 'claude-sonnet-5-5', max_tokens: 4000, system: SISTEM_ISTEMI,
        messages: [{ role: 'user', content: kullanici }],
      }),
    }, 120_000, cagir);
    return (v?.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('\n');
  },
  async pollinations({ kullanici, cagir }) {
    const v = await istek('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: [{ role: 'system', content: SISTEM_ISTEMI }, { role: 'user', content: kullanici }],
        response_format: { type: 'json_object' },
      }),
    }, 90_000, cagir);
    return v?.choices?.[0]?.message?.content ?? '';
  },
};

/**
 * yzKur({ anahtarlar: {gemini, groq, openrouter, ...}, modeller: {...}, cagir: fetch })
 * Pollinations anahtarsızdır; anahtarlar.pollinations === 'kapali' ise kullanılmaz.
 * analizEt(mac, veri, sira) -> { sonuc, kaynak }  (hepsi başarısızsa Error)
 */
export function yzKur({ anahtarlar = {}, modeller = {}, cagir = fetch, log = console } = {}) {
  const kullanilabilir = (ad) => ANAHTARSIZ.has(ad) ? anahtarlar[ad] !== 'kapali' : !!anahtarlar[ad];
  const hazir = () => SAGLAYICI_ADLARI.filter(kullanilabilir);
  async function analizEt(mac, veri, sira) {
    const kullanici = kullaniciIstemi(mac, veri);
    const denenen = [];
    for (const ad of sira) {
      if (!SAGLAYICILAR[ad] || !kullanilabilir(ad)) continue;
      const model = modeller[ad] && MODEL_DESENI.test(modeller[ad]) ? modeller[ad] : '';
      try {
        const ham = await SAGLAYICILAR[ad]({ anahtar: anahtarlar[ad], model, kullanici, cagir });
        return { sonuc: sonucCoz(ham), kaynak: ad };
      } catch (e) {
        // Anahtar veya ham istek ASLA günlüğe yazılmaz; sadece sağlayıcı adı ve kısa hata
        denenen.push(ad);
        log.warn?.(`[yz] ${ad} başarısız: ${String(e?.message ?? e).slice(0, 120)}`);
      }
    }
    throw new Error(denenen.length ? 'Yapay zeka servislerinden geçerli yanıt alınamadı.' : 'Sunucuda yapay zeka anahtarı tanımlı değil.');
  }
  return { analizEt, hazir };
}
