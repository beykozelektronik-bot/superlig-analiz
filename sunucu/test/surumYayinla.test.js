import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { surumYayinlaKur } from '../src/surumYayinla.js';

function sahte(is) {
  return async (url) => {
    if (url.endsWith('/commits/main')) return Response.json({ sha: 'abc' });
    if (url.includes('/actions/runs')) return Response.json({ workflow_runs: is ? [is] : [] });
    if (url.includes('raw.githubusercontent.com') && url.includes('/abc/')) return new Response('version: 4.2.0+7\n');
    if (url.includes('/releases/download/son/')) return new Response(Buffer.alloc(1_100_000));
    return new Response('', { status: 404 });
  };
}
const sessiz = { error() {} };

test('derleme bitmeden yayınlanmaz (eski APK yeni kodla dağıtılmasın)', async () => {
  const dizin = mkdtempSync(join(tmpdir(), 'sy-'));
  const y = surumYayinlaKur({ dizin, cagir: sahte({ head_sha: 'abc', status: 'in_progress', conclusion: null }), log: sessiz });
  await assert.rejects(y.yayinla(), /derleniyor/);
  assert.equal(existsSync(join(dizin, 'surum.json')), false);
  const y2 = surumYayinlaKur({ dizin, cagir: sahte(null), log: sessiz });
  await assert.rejects(y2.yayinla(), /derleniyor/);
  const y3 = surumYayinlaKur({ dizin, cagir: sahte({ head_sha: 'abc', status: 'completed', conclusion: 'failure' }), log: sessiz });
  await assert.rejects(y3.yayinla(), /başarısız/);
});

test('derleme bitince yayınlanır, kod pubspec ile aynı', async () => {
  const dizin = mkdtempSync(join(tmpdir(), 'sy-'));
  const y = surumYayinlaKur({ dizin, cagir: sahte({ head_sha: 'abc', status: 'completed', conclusion: 'success' }), log: sessiz });
  const r = await y.yayinla();
  assert.equal(r.kod, 7);
  const j = JSON.parse(readFileSync(join(dizin, 'surum.json'), 'utf8'));
  assert.equal(j.android.kod, 7);
  assert.equal(j.windows.surum, '4.2.0');
});
