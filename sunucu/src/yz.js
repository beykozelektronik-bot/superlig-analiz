// Yapay zeka çağrıları SUNUCUDA yapılır; anahtarlar yalnızca ortam dosyasında durur, uygulamaya hiç gitmez.
// Sıra panelden ayarlanır; anahtarı olmayan sağlayıcı atlanır, biri hata verirse sıradakine geçilir.
import { SPOR_ISTEMLERI, sporKullaniciIstemi, sporSonucCoz } from './sporlar.js';

export const YEDEK_MODELLER = {
  gemini: ['gemini-flash-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
  groq: ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'qwen/qwen3-32b', 'meta-llama/llama-4-scout-17b-16e-instruct'],
  mistral: ['mistral-small-latest'],
  cerebras: ['gpt-oss-120b', 'llama-3.3-70b'],
  openai: ['gpt-5-mini'],
  claude: ['claude-sonnet-5-5'],
};

export const SISTEM_ISTEMI = `Sen dünyadaki tüm liglerin ve turnuvaların futbol maçları için uzman bir veri analistisin. 
Sana verilen istatistiksel maç verilerini (son maçlar, form durumu, aralarındaki maçlar, korner, faul, kart vb.) analiz ederek kesinlikle SADECE ve SADECE aşağıdaki JSON formatında yanıt vermelisin.

JSON Şeması:
{
  "macSonucu": {
    "ev": "<0-100 tam sayı>",
    "beraberlik": "<0-100 tam sayı>",
    "deplasman": "<0-100 tam sayı>"
  },
  "ilkYari": {
    "ev": "<0-100 tam sayı>",
    "beraberlik": "<0-100 tam sayı>",
    "deplasman": "<0-100 tam sayı>"
  },
  "ikinciYari": {
    "ev": "<0-100 tam sayı>",
    "beraberlik": "<0-100 tam sayı>",
    "deplasman": "<0-100 tam sayı>"
  },
  "toplamGol": {
    "ust15": "<0-100 tam sayı>",
    "ust25": "<0-100 tam sayı>",
    "ust35": "<0-100 tam sayı>"
  },
  "skorTahmini": "<ev>-<dep>",
  "kgVar": "<0-100 tam sayı>",
  "korner": "<alt>-<üst>",
  "tac": "<alt>-<üst>",
  "faul": "<alt>-<üst>",
  "yorum": "<kısa açıklama>",
  "guven": "<Düşük | Orta | Yüksek>",
  "veriNotu": "<kısa açıklama>"
}

Kurallar:
1. Yanıtında JSON haricinde hiçbir açıklama, selamlama veya markdown metni (çitler dahil) yazma.
2. Tüm yüzdeler (ev, beraberlik, deplasman, ust15, ust25, ust35, kgVar) 0 ile 100 arasında tam sayı (integer) olmalıdır.
3. 'macSonucu', 'ilkYari' ve 'ikinciYari' alanlarındaki ev + beraberlik + deplasman toplamı TAM OLARAK 100 olmalıdır.
4. 'guven' alanı yalnızca "Düşük", "Orta" veya "Yüksek" değerlerini alabilir.
5. Veri setinde bulunmayan alanlar (örneğin taç sayıları, detaylı sakat/cezalı listesi) için tahmin genel istatistiklere dayanarak yapılmalı ve bu durum 'veriNotu' alanında belirtilmelidir.
6. Kesinlikle oyuncu adı veya sakatlık bilgisi UYDURMA.
7. Tüm metin alanları Türkçe olmalıdır.
8. Veride 'bahisOranlari' varsa (amerikan oran biçimi, örn. +150, -120) olasılıkları önce bunlardan çıkar ve ciddi bir gerekçe olmadan bunlardan çok uzaklaşma.
9. Veride 'ilk11' yoksa kadroların açıklanmadığını veriNotu'nda belirt.
10. Kesinlikle örnek ya da sabit sayı kopyalama, her maç için hesapla.
11. puanDurumu ve son5 alanlarını kullan.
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
  let r = [Math.round((ev / top) * 100), Math.round((ber / top) * 100), Math.round((dep / top) * 100)];
  const fark = 100 - (r[0] + r[1] + r[2]);
  if (fark) {
    const i = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2;
    r[i] += fark;
  }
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

// ---------- OpenRouter Ücretsiz Modeller ----------
let openrouterOnbellek = null;
let openrouterZaman = 0;

export async function openrouterUcretsiz(anahtar = '', cagir = fetch) {
  const simdi = Date.now();
  if (openrouterOnbellek && simdi - openrouterZaman < 6 * 60 * 60 * 1000) {
    return openrouterOnbellek;
  }
  try {
    const headers = {};
    if (anahtar) headers.Authorization = `Bearer ${anahtar}`;
    const r = await cagir('https://openrouter.ai/api/v1/models', {
      headers,
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    const liste = (data?.data || [])
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          m.id.endsWith(':free') &&
          String(m.pricing?.prompt) === '0' &&
          String(m.pricing?.completion) === '0'
      )
      .sort((a, b) => (Number(b.context_length) || 0) - (Number(a.context_length) || 0))
      .map((m) => m.id)
      .slice(0, 8);
    const benzersiz = Array.from(new Set(liste.filter((x) => x !== 'openrouter/free')));
    benzersiz.push('openrouter/free');
    openrouterOnbellek = benzersiz;
    openrouterZaman = simdi;
    return openrouterOnbellek;
  } catch {
    return ['openrouter/free'];
  }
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
  return async ({ anahtar, model, kullanici, cagir, sistem = SISTEM_ISTEMI }) => {
    const v = await istek(
      adres,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${anahtar}` },
        body: JSON.stringify({
          model: model || varsayilanModel,
          messages: [
            { role: 'system', content: sistem },
            { role: 'user', content: kullanici },
          ],
          response_format: { type: 'json_object' },
        }),
      },
      90_000,
      cagir
    );
    return v?.choices?.[0]?.message?.content ?? '';
  };
}

export const SAGLAYICI_ADLARI = ['gemini', 'groq', 'openrouter', 'mistral', 'cerebras', 'claude', 'openai', 'pollinations'];
/** Anahtar istemeyen sağlayıcılar (en sona yedek olarak konur) */
const ANAHTARSIZ = new Set(['pollinations']);

const SAGLAYICILAR = {
  async gemini({ anahtar, model, kullanici, cagir, sistem = SISTEM_ISTEMI }) {
    const m = model || 'gemini-flash-latest';
    const v = await istek(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': anahtar },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sistem }] },
          contents: [{ role: 'user', parts: [{ text: kullanici }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      },
      90_000,
      cagir
    );
    return v?.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? '';
  },
  groq: uyumluSaglayici('groq'),
  openrouter: uyumluSaglayici('openrouter'),
  mistral: uyumluSaglayici('mistral'),
  cerebras: uyumluSaglayici('cerebras'),
  openai: uyumluSaglayici('openai'),
  async claude({ anahtar, model, kullanici, cagir, sistem = SISTEM_ISTEMI }) {
    const v = await istek(
      'https://api.anthropic.com/v1/messages',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': anahtar, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: model || 'claude-sonnet-5-5',
          max_tokens: 4000,
          system: sistem,
          messages: [{ role: 'user', content: kullanici }],
        }),
      },
      120_000,
      cagir
    );
    return (v?.content ?? [])
      .filter((x) => x.type === 'text')
      .map((x) => x.text)
      .join('\n');
  },
  async pollinations({ kullanici, cagir, sistem = SISTEM_ISTEMI }) {
    const v = await istek(
      'https://text.pollinations.ai/openai',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'openai',
          messages: [
            { role: 'system', content: sistem },
            { role: 'user', content: kullanici },
          ],
          response_format: { type: 'json_object' },
        }),
      },
      90_000,
      cagir
    );
    return v?.choices?.[0]?.message?.content ?? '';
  },
};

/**
 * yzKur({ anahtarlar: {gemini, groq, openrouter, ...}, modeller: {...}, cagir: fetch, log: console })
 * Pollinations anahtarsızdır; anahtarlar.pollinations === 'kapali' ise kullanılmaz.
 * analizEt(mac, veri, sira) -> { sonuc, kaynak }  (hepsi başarısızsa Error)
 * hazir() -> kullanılabilir sağlayıcı adları dizisi
 * adaylar() -> kullanılabilir [ad, model] çiftleri dizisi
 * tekAnaliz(ad, model, mac, veri) -> sonucCoz(ham)
 */
/** Maçın sporuna göre sistem istemi, kullanıcı istemi ve yanıt çözücü (futbol: eski akış aynen). */
export function sporAyari(mac, veri) {
  const spor = mac?.spor && mac.spor !== 'futbol' && SPOR_ISTEMLERI[mac.spor] ? mac.spor : 'futbol';
  if (spor === 'futbol') return { sistem: SISTEM_ISTEMI, kullanici: kullaniciIstemi(mac, veri), coz: sonucCoz };
  return { sistem: SPOR_ISTEMLERI[spor], kullanici: sporKullaniciIstemi(spor, mac, veri), coz: (h) => sporSonucCoz(spor, h) };
}

export function yzKur({ anahtarlar = {}, modeller = {}, cagir = fetch, log = console } = {}) {
  const kullanilabilir = (ad) => (ANAHTARSIZ.has(ad) ? anahtarlar[ad] !== 'kapali' : !!anahtarlar[ad]);
  const hazir = () => SAGLAYICI_ADLARI.filter(kullanilabilir);

  async function analizEt(mac, veri, sira) {
    const { sistem, kullanici, coz } = sporAyari(mac, veri);
    const denenen = [];
    for (const ad of sira) {
      if (!SAGLAYICILAR[ad] || !kullanilabilir(ad)) continue;
      const model = modeller[ad] && MODEL_DESENI.test(modeller[ad]) ? modeller[ad] : '';
      try {
        const ham = await SAGLAYICILAR[ad]({ anahtar: anahtarlar[ad], model, kullanici, cagir, sistem });
        return { sonuc: coz(ham), kaynak: ad };
      } catch (e) {
        // Anahtar veya ham istek ASLA günlüğe yazılmaz; sadece sağlayıcı adı ve kısa hata
        denenen.push(ad);
        (log.warn || log.error || log.log)?.(`[yz] ${ad} başarısız: ${String(e?.message ?? e).slice(0, 120)}`);
      }
    }
    throw new Error(denenen.length ? 'Yapay zeka servislerinden geçerli yanıt alınamadı.' : 'Sunucuda yapay zeka anahtarı tanımlı değil.');
  }

  async function adaylar() {
    const orModeller = kullanilabilir('openrouter')
      ? await openrouterUcretsiz(anahtarlar.openrouter, cagir)
      : ['openrouter/free'];

    const providerModels = (ad) => {
      const list = [];
      if (modeller[ad] && MODEL_DESENI.test(modeller[ad])) {
        list.push(modeller[ad]);
      }
      if (ad === 'openrouter') {
        list.push(...orModeller);
      } else if (ad === 'pollinations') {
        list.push('openai');
      } else if (YEDEK_MODELLER[ad]) {
        list.push(...YEDEK_MODELLER[ad]);
      }
      return Array.from(new Set(list));
    };

    const eklenen = new Set();
    const sonuc = [];

    const ekle = (ad, model) => {
      if (!kullanilabilir(ad) || !model) return;
      const key = `${ad}:${model}`;
      if (!eklenen.has(key)) {
        eklenen.add(key);
        sonuc.push([ad, model]);
      }
    };

    // İlk modeller çeşitlilik sırasıyla:
    const gM = providerModels('gemini');
    if (gM[0]) ekle('gemini', gM[0]);

    const grM = providerModels('groq');
    if (grM[0]) ekle('groq', grM[0]);

    const orM = providerModels('openrouter');
    if (orM[0]) ekle('openrouter', orM[0]);
    if (orM[1]) ekle('openrouter', orM[1]);
    if (orM[2]) ekle('openrouter', orM[2]);

    const cM = providerModels('cerebras');
    if (cM[0]) ekle('cerebras', cM[0]);

    const mM = providerModels('mistral');
    if (mM[0]) ekle('mistral', mM[0]);

    const pM = providerModels('pollinations');
    if (pM[0]) ekle('pollinations', pM[0]);

    // Kalan yedekler:
    for (let i = 1; i < gM.length; i++) ekle('gemini', gM[i]);
    for (let i = 1; i < grM.length; i++) ekle('groq', grM[i]);
    for (let i = 3; i < orM.length; i++) ekle('openrouter', orM[i]);
    for (let i = 1; i < cM.length; i++) ekle('cerebras', cM[i]);
    for (let i = 1; i < mM.length; i++) ekle('mistral', mM[i]);

    const clM = providerModels('claude');
    for (const m of clM) ekle('claude', m);

    const oaM = providerModels('openai');
    for (const m of oaM) ekle('openai', m);

    return sonuc;
  }

  async function tekAnaliz(ad, model, mac, veri) {
    if (!SAGLAYICILAR[ad] || !kullanilabilir(ad)) {
      throw new Error(`Sağlayıcı kullanılamaz: ${ad}`);
    }
    if (model && !MODEL_DESENI.test(model)) {
      throw new Error(`Geçersiz model: ${model}`);
    }
    const { sistem, kullanici, coz } = sporAyari(mac, veri);
    try {
      const ham = await SAGLAYICILAR[ad]({ anahtar: anahtarlar[ad], model, kullanici, cagir, sistem });
      return coz(ham);
    } catch (e) {
      const kisaHata = String(e?.message ?? e).slice(0, 120);
      (log.warn || log.error || log.log)?.(`[yz] ${ad}:${model} başarısız: ${kisaHata}`);
      throw e;
    }
  }

  return { analizEt, hazir, adaylar, tekAnaliz };
}
