// Parola, oturum anahtarı, doğrulama kodu ve iki adımlı doğrulama (TOTP) işlemleri.
// Sadece Node'un kendi 'crypto' modülü kullanılır.
import { scrypt, randomBytes, randomInt, timingSafeEqual, createHash, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
// scrypt: belleği yoran (bcrypt/argon2 sınıfı) parola özeti. N=2^15 ≈ 32 MB bellek, tek denemede ~50-100 ms.
const N = 32768, R = 8, P = 1, ANAHTAR_UZUNLUGU = 32, MAKS_BELLEK = 64 * 1024 * 1024;

export async function parolaHashle(parola) {
  const tuz = randomBytes(16);
  const h = await scryptAsync(parola.normalize('NFKC'), tuz, ANAHTAR_UZUNLUGU, { N, r: R, p: P, maxmem: MAKS_BELLEK });
  return `scrypt$${N}$${R}$${P}$${tuz.toString('base64')}$${h.toString('base64')}`;
}

export async function parolaDogrula(parola, kayit) {
  const parcalar = String(kayit).split('$');
  if (parcalar.length !== 6 || parcalar[0] !== 'scrypt') return false;
  const [, n, r, p, tuz, hash] = parcalar;
  const beklenen = Buffer.from(hash, 'base64');
  const h = await scryptAsync(parola.normalize('NFKC'), Buffer.from(tuz, 'base64'), beklenen.length,
    { N: Number(n), r: Number(r), p: Number(p), maxmem: MAKS_BELLEK });
  return h.length === beklenen.length && timingSafeEqual(h, beklenen);
}

// Bilinmeyen e-postada da aynı süreyi harcamak için (zamanlama farkından e-posta sızmasın)
let sahteKayit = null;
export async function sahteDogrula(parola) {
  sahteKayit ??= await parolaHashle('sahte-parola-zamanlama-icin');
  await parolaDogrula(parola, sahteKayit);
  return false;
}

export const tokenHash = (t) => createHash('sha256').update(String(t)).digest('hex');

export function tokenUret() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: tokenHash(token) };
}

/** 6 haneli e-posta kodu. Veritabanında sunucu gizlisiyle HMAC'lenmiş olarak saklanır. */
export const kodUret = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const kodHash = (gizli, kod) => createHmac('sha256', gizli).update(String(kod)).digest('hex');

export function esitMi(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Havale açıklama kodu: karışmayan harf/rakamlar (0/O, 1/I yok). Örnek: AMA-7K3PXR */
const KOD_HARFLERI = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
export function odemeKoduUret() {
  let s = '';
  for (let i = 0; i < 6; i++) s += KOD_HARFLERI[randomInt(0, KOD_HARFLERI.length)];
  return `AMA-${s}`;
}

// ---------- TOTP (RFC 6238; Google Authenticator, Microsoft Authenticator vb.) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Kodla(buf) {
  let bit = 0, deger = 0, s = '';
  for (const b of buf) {
    deger = (deger << 8) | b; bit += 8;
    while (bit >= 5) { s += B32[(deger >>> (bit - 5)) & 31]; bit -= 5; }
  }
  if (bit > 0) s += B32[(deger << (5 - bit)) & 31];
  return s;
}
export function base32Coz(s) {
  const temiz = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bit = 0, deger = 0; const cikti = [];
  for (const c of temiz) {
    deger = (deger << 5) | B32.indexOf(c); bit += 5;
    if (bit >= 8) { cikti.push((deger >>> (bit - 8)) & 255); bit -= 8; }
  }
  return Buffer.from(cikti);
}
export const totpGizliUret = () => base32Kodla(randomBytes(20));

export function totpKodu(gizli, adim) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(adim));
  const h = createHmac('sha1', base32Coz(gizli)).update(b).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Kod doğruysa kullanılan adımı döndürür (aynı kodun tekrar kullanılmasını engellemek için), değilse null. */
export function totpDogrula(gizli, kod, simdi = Date.now(), sonKullanilanAdim = -1) {
  if (!/^\d{6}$/.test(String(kod ?? ''))) return null;
  const adim = Math.floor(simdi / 30_000);
  for (const fark of [0, -1, 1]) {
    const a = adim + fark;
    if (a <= sonKullanilanAdim) continue;
    if (esitMi(totpKodu(gizli, a), kod)) return a;
  }
  return null;
}

/** Basit bellek içi hız sınırı: anahtar başına `limit` deneme / `pencereMs`. */
export class HizSiniri {
  constructor(limit, pencereMs) { this.limit = limit; this.pencereMs = pencereMs; this.kayit = new Map(); }
  _al(anahtar, simdi) {
    let k = this.kayit.get(anahtar);
    if (!k || k.bitis <= simdi) { k = { sayi: 0, bitis: simdi + this.pencereMs }; this.kayit.set(anahtar, k); }
    return k;
  }
  engelli(anahtar, simdi = Date.now()) { return this._al(anahtar, simdi).sayi >= this.limit; }
  kalanSaniye(anahtar, simdi = Date.now()) { return Math.max(1, Math.ceil((this._al(anahtar, simdi).bitis - simdi) / 1000)); }
  say(anahtar, simdi = Date.now()) { this._al(anahtar, simdi).sayi++; }
  sifirla(anahtar) { this.kayit.delete(anahtar); }
  temizle(simdi = Date.now()) { for (const [a, k] of this.kayit) if (k.bitis <= simdi) this.kayit.delete(a); }
}
