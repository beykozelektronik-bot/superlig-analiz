import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SISTEM_ISTEMI, sonucCoz, yzKur } from '../src/yz.js';
import { totpKodu, totpDogrula, base32Kodla, parolaHashle, parolaDogrula } from '../src/guvenlik.js';
import { ibanGecerli, finalMi, sadelestir } from '../src/ayarlar.js';

test('sistem istemi uygulamadaki ile birebir aynı', () => {
  const dart = readFileSync(new URL('../../lib/ai/prompt.dart', import.meta.url), 'utf8');
  const m = /const String systemPrompt = '''\n([\s\S]*?)''';/.exec(dart);
  assert.ok(m); assert.equal(SISTEM_ISTEMI, m[1]);
});

test('TOTP: RFC 6238 test vektörü', () => {
  const gizli = base32Kodla(Buffer.from('12345678901234567890'));
  assert.equal(totpKodu(gizli, Math.floor(59 / 30)), '287082');
  assert.equal(totpKodu(gizli, Math.floor(1111111109 / 30)), '081804');
  assert.equal(totpDogrula(gizli, '081804', 1111111109 * 1000), Math.floor(1111111109 / 30));
  assert.equal(totpDogrula(gizli, '081804', 1111111109 * 1000, Math.floor(1111111109 / 30)), null, 'aynı adım tekrar kullanılamaz');
  assert.equal(totpDogrula(gizli, 'abc', 0), null);
});

test('parola özeti', async () => {
  const h = await parolaHashle('Gizli123');
  assert.equal(await parolaDogrula('Gizli123', h), true);
  assert.equal(await parolaDogrula('gizli123', h), false);
  assert.equal(await parolaDogrula('x', 'bozuk'), false);
});

test('IBAN, final ve Türkçe sadeleştirme', () => {
  assert.equal(ibanGecerli('TR330006100519786457841326'), true);
  assert.equal(ibanGecerli('TR330006100519786457841327'), false);
  assert.equal(finalMi('Final'), true);
  assert.equal(finalMi('UEFA Champions League - Final'), true);
  assert.equal(finalMi('Semifinal'), false);
  assert.equal(finalMi('Quarter-final'), false);
  assert.equal(finalMi(''), false);
  assert.equal(sadelestir('BEŞİKTAŞ JK'), 'besiktas jk');
});

test('yapay zeka yanıtı doğrulama', () => {
  const s = sonucCoz('```json\n{"macSonucu":{"ev":"50%","beraberlik":30,"deplasman":30},"guven":"yuksek"}\n```');
  assert.equal(s.macSonucu.ev + s.macSonucu.beraberlik + s.macSonucu.deplasman, 100);
  assert.equal(s.guven, 'Yüksek');
  assert.throws(() => sonucCoz('merhaba'));
  assert.throws(() => sonucCoz('{"yorum":"x"}'));
});

test('sağlayıcı sırası: hata verende sıradakine geçer, anahtarsızı atlar, anahtar günlüğe yazılmaz', async () => {
  const cagrilar = []; const gunluk = [];
  const cagir = async (url) => {
    cagrilar.push(new URL(url).host);
    if (url.includes('groq')) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"macSonucu":{"ev":1,"beraberlik":1,"deplasman":1}}' } }] }) };
  };
  const yz = yzKur({ anahtarlar: { groq: 'GIZLI-ANAHTAR', mistral: 'm', pollinations: 'kapali' }, cagir, log: { warn: (m) => gunluk.push(m) } });
  const r = await yz.analizEt({ ev: 'A', deplasman: 'B', tarih: 'x' }, {}, ['gemini', 'groq', 'mistral']);
  assert.equal(r.kaynak, 'mistral');
  assert.deepEqual(cagrilar, ['api.groq.com', 'api.mistral.ai']);
  assert.ok(!gunluk.join(' ').includes('GIZLI-ANAHTAR'));
  assert.deepEqual(yz.hazir(), ['groq', 'mistral']);
});
