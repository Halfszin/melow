// Draws Maru into the PNG/ICO set Tauri needs. No dependencies: the icons are
// rasterised here and encoded with node:zlib, so the app icon stays "drawn in
// code" like the character itself.
//
//   node scripts/gen-icons.mjs

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri", "icons");

// ── Maru ─────────────────────────────────────────────────────────────────────
// The white cat face of BotEngine (engine.ts): ears, round eyes with a sparkle,
// nose, "w" mouth and cheeks, seen from the front.

const BASE_TOP = [250, 250, 251]; // #FAFAFB
const BASE_BOTTOM = [212, 214, 219]; // #D4D6DB
const INK = [58, 34, 26]; // #3A221A
const EAR_INNER = [255, 160, 170];
const NOSE = [232, 96, 110];
const BLUSH = [255, 120, 150];
const WHITE = [255, 255, 255];
const RIM = INK; // dark outline so the tray icon reads on light themes

const SS = 4; // supersampling factor

/** Superellipse (exponent 2.7) test in body-local coordinates. */
function insideBody(x, y, rx, ry) {
  const n = 2.7;
  return Math.pow(Math.abs(x / rx), n) + Math.pow(Math.abs(y / ry), n) <= 1;
}

const insideEllipse = (x, y, a, b) => (x / a) ** 2 + (y / b) ** 2 <= 1;

/** Ear-local test: a triangle with its base on y = 0 and its tip at (0, -h). */
function insideEar(x, y, w, h) {
  if (y > 0 || y < -h) return false;
  return Math.abs(x) <= w * (1 + y / h);
}

function renderMaru(size) {
  const px = new Uint8Array(size * size * 4);
  const R = size * 0.32;
  const rx = R * 1.14;
  const ry = R * 0.88;
  const cx = size / 2;
  const cy = size / 2 + R * 0.24; // room above for the ears
  const rim = R * 0.055;

  // Ears — same placement as BotEngine.drawEars at rest.
  const earW = R * 0.32;
  const earH = R * 0.74;
  const ears = [-1, 1].map((sd) => ({ sd, bx: sd * rx * 0.5, by: -ry * 0.6, c: Math.cos(-sd * 0.35), s: Math.sin(-sd * 0.35) }));
  const earLocal = (e, x, y) => {
    const dx = x - e.bx;
    const dy = y - e.by;
    return [dx * e.c - dy * e.s, dx * e.s + dy * e.c];
  };

  // Eyes — same geometry as BotEngine (yaw ±0.37, pitch −0.12).
  const cp = Math.cos(-0.12);
  const ex = Math.sin(0.37) * cp * rx;
  const ey = -Math.sin(-0.12) * ry;
  const fx = Math.max(0.18, Math.cos(0.37));
  const eA = ((R * 0.25 * 1.15) / 2) * fx;
  const eB = ((R * 0.27) / 2) * 1.05 * cp;

  // Nose and mouth — BotEngine.drawFace (pitch −0.42).
  const fy = -Math.sin(-0.42) * ry;
  const s = R * 0.07;
  const lw = Math.max(size / 64, R * 0.045);

  function sample(x, y) {
    let col = null;
    let inRim = insideBody(x, y, rx + rim, ry + rim);
    for (const e of ears) {
      const [lx, ly] = earLocal(e, x, y);
      if (insideEar(lx, ly - rim * 0.5, earW + rim * 1.6, earH + rim * 2.2)) inRim = true;
    }
    if (!inRim) return null;
    col = RIM;
    const t = Math.min(1, Math.max(0, ((x * -0.6 + y * 0.8) / (2 * ry)) + 0.5));
    const body = [0, 1, 2].map((i) => BASE_TOP[i] + (BASE_BOTTOM[i] - BASE_TOP[i]) * t);
    for (const e of ears) {
      const [lx, ly] = earLocal(e, x, y);
      if (insideEar(lx, ly, earW, earH)) col = body;
      if (insideEar(lx, ly + earH * 0.12, earW * 0.55, earH * 0.72)) col = EAR_INNER;
    }
    if (!insideBody(x, y, rx, ry)) return col;
    col = body;
    for (const sd of [-1, 1]) {
      if (insideEllipse(x - sd * rx * 0.55, y - ry * 0.2, R * 0.17, R * 0.1)) col = col.map((c, i) => c * 0.6 + BLUSH[i] * 0.4);
      const lx = x - sd * ex;
      const ly = y - ey;
      if (insideEllipse(lx, ly, eA, eB)) {
        col = INK;
        if ((lx + eA * 0.32) ** 2 + (ly + eB * 0.4) ** 2 <= (eA * 0.34) ** 2) col = WHITE;
        if ((lx - eA * 0.28) ** 2 + (ly - eB * 0.36) ** 2 <= (eA * 0.14) ** 2) col = WHITE;
      }
    }
    const nx = x;
    const ny = y - fy;
    if (insideEllipse(nx, ny + s * 0.05, s, s * 0.6)) col = NOSE;
    for (const sd of [-1, 1]) {
      // Each half of the "w" is the lower half of a small circle.
      const mx = nx - sd * s * 0.8;
      const my = ny - s * 0.9;
      if (my >= 0 && Math.abs(Math.hypot(mx, my) - s * 0.8) <= lw / 2) col = INK;
    }
    return col;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      let hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample(x + (sx + 0.5) / SS - cx, y + (sy + 0.5) / SS - cy);
          if (!c) continue;
          hits++;
          for (let i = 0; i < 3; i++) acc[i] += c[i];
        }
      }
      if (hits === 0) continue;
      const o = (y * size + x) * 4;
      for (let i = 0; i < 3; i++) px[o + i] = Math.round(acc[i] / hits);
      px[o + 3] = Math.round((hits / (SS * SS)) * 255);
    }
  }
  return px;
}

// ── PNG ───────────────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ── ICO (PNG-in-ICO, Vista and later) ─────────────────────────────────────────

function encodeICO(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dir = Buffer.alloc(16 * entries.length);
  let offset = header.length + dir.length;
  entries.forEach((e, i) => {
    const o = i * 16;
    dir[o] = e.size >= 256 ? 0 : e.size;
    dir[o + 1] = e.size >= 256 ? 0 : e.size;
    dir[o + 2] = 0;
    dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(e.png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += e.png.length;
  });
  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

// ── Go ────────────────────────────────────────────────────────────────────────

mkdirSync(OUT, { recursive: true });

const png = (size) => encodePNG(size, renderMaru(size));

const files = {
  "32x32.png": png(32),
  "128x128.png": png(128),
  "128x128@2x.png": png(256),
  "icon.png": png(512),
};
for (const [name, data] of Object.entries(files)) {
  writeFileSync(join(OUT, name), data);
  console.log(`${name} — ${data.length} bytes`);
}

const ico = encodeICO([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, png: png(size) })));
writeFileSync(join(OUT, "icon.ico"), ico);
console.log(`icon.ico — ${ico.length} bytes`);
