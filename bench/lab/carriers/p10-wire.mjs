// Probe 10: what do carriers cost ON THE WIRE (gzip/brotli HTML), not just raw bytes?
// Builds a realistic page with 60 <img> tags, adds random B-bit payloads in each carrier, reports marginal bytes/image.
import { gzipSync, brotliCompressSync, constants } from "node:zlib";
import { randomBytes } from "node:crypto";
const IMGS = 60;
const words = "the quick brown fox jumps over lazy dog mountain river sunset portrait city street night forest ocean bridge market garden".split(" ");
const pick = (r) => words[r % words.length];
function randBits(bits) { let n = 0n; const b = randomBytes(Math.ceil(bits / 8)); for (const x of b) n = (n << 8n) | BigInt(x); return n & ((1n << BigInt(bits)) - 1n); }
function page(payloadFor) {
  let s = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Gallery</title><link rel="stylesheet" href="/a.css"></head><body><main class="grid">\n`;
  for (let i = 0; i < IMGS; i++) {
    const w = 400 + ((i * 37) % 9) * 100, h = 300 + ((i * 53) % 7) * 100;
    s += `<figure><img src="/img/${pick(i * 7)}-${pick(i * 3 + 1)}-${(i * 2654435761 >>> 0).toString(36)}.jpg" width="${w}" height="${h}" alt="${pick(i)} ${pick(i + 5)} ${pick(i * 11)}" loading="lazy"${payloadFor ? " " + payloadFor(i) : ""}><figcaption>${pick(i + 2)} ${pick(i * 5)}</figcaption></figure>\n`;
  }
  return s + `</main></body></html>`;
}
const size = (s) => ({ raw: Buffer.byteLength(s), gz: gzipSync(s, { level: 9 }).length, br: brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length, br5: brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length });
const base = size(page(null));
const B94 = [...Array(95)].map((_, i) => String.fromCharCode(32 + i)).filter((c) => c !== '"' && c !== "&" && c !== "<").join(""); // 92 symbols
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function toBase(n, alphabet, len) { let s = ""; const b = BigInt(alphabet.length); for (let i = 0; i < len; i++) { s = alphabet[Number(n % b)] + s; n /= b; } return s; }
const carriers = {
  'style="--l:DEC,DEC"': (bits) => { const parts = []; for (let r = bits; r > 0; r -= 53) parts.push(randBits(Math.min(53, r)).toString()); return `style="--l:${parts.join(",")}"`; },
  'l="DEC,DEC"': (bits) => { const parts = []; for (let r = bits; r > 0; r -= 53) parts.push(randBits(Math.min(53, r)).toString()); return `l="${parts.join(",")}"`; },
  'l="--q(DEC,..)"': (bits) => { const parts = []; for (let r = bits; r > 0; r -= 53) parts.push(randBits(Math.min(53, r)).toString()); return `l="--q(${parts.join(",")})"`; },
  'l="#hex8,#hex8"': (bits) => { const parts = []; for (let r = bits; r > 0; r -= 32) parts.push("#" + randBits(32).toString(16).padStart(8, "0")); return `l="${parts.join(",")}"`; },
  'l="base64"': (bits) => `l="${toBase(randBits(bits), B64, Math.ceil(bits / 6))}"`,
  'l="base92"': (bits) => `l="${toBase(randBits(bits), B94, Math.ceil(bits / Math.log2(B94.length)))}"`,
};
console.log("base page:", base, "\nmarginal bytes per image (raw | gzip-9 | brotli-11 | brotli-5), and wire bits-per-payload-bit");
for (const bits of [20, 32, 53, 64, 96, 106, 128, 159, 212, 318]) {
  console.log(`--- ${bits} bits (information-theoretic minimum ${(bits / 8).toFixed(1)} B)`);
  for (const [name, fn] of Object.entries(carriers)) {
    // average over 4 random pages
    let acc = { raw: 0, gz: 0, br: 0, br5: 0 };
    for (let t = 0; t < 4; t++) { const s = size(page(() => fn(bits))); for (const k in acc) acc[k] += (s[k] - base[k]) / IMGS / 4; }
    console.log(`${name.padEnd(22)} raw ${acc.raw.toFixed(1).padStart(6)} | gz ${acc.gz.toFixed(1).padStart(6)} | br ${acc.br.toFixed(1).padStart(6)} | br5 ${acc.br5.toFixed(1).padStart(6)}   overhead vs entropy: gz x${(acc.gz * 8 / bits).toFixed(2)} br x${(acc.br * 8 / bits).toFixed(2)}`);
  }
}
