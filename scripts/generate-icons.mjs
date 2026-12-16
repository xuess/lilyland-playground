#!/usr/bin/env node
/**
 * 程序化生成 PWA 图标（纯 Node.js，无外部依赖）
 * 输出: public/icon-192.png, public/icon-512.png, public/apple-touch-icon.png
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'public');

// ─── 最小 PNG 编码器 ──────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeB = Buffer.from(type, 'ascii');
  const crcB = Buffer.alloc(4);
  crcB.writeUInt32BE(crc32(Buffer.concat([typeB, data])));
  return Buffer.concat([len, typeB, data, crcB]);
}

function encodePNG(width, height, pixels) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter: none
    pixels.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// ─── 绘图辅助 ────────────────────────────────────────────────────────────────

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function smooth(t) { return t * t * (3 - 2 * t); }

function mixColor(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t), lerp(c1[3], c2[3], t)];
}

function put(px, W, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= W || y >= px.length / (W * 4)) return;
  const i = (y * W + x) * 4;
  // alpha blend
  const srcA = a / 255;
  const dstA = px[i + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA < 0.001) return;
  px[i] = Math.round((r * srcA + px[i] * dstA * (1 - srcA)) / outA);
  px[i + 1] = Math.round((g * srcA + px[i + 1] * dstA * (1 - srcA)) / outA);
  px[i + 2] = Math.round((b * srcA + px[i + 2] * dstA * (1 - srcA)) / outA);
  px[i + 3] = Math.round(outA * 255);
}

function fillCircle(px, W, cx, cy, r, color, alpha = 255) {
  const r2 = r * r;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= cy + r; y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= cx + r; x++) {
      const dx = x - cx, dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) {
        const edge = smooth(clamp01((r - Math.sqrt(d2)) / 2));
        put(px, W, Math.round(x), Math.round(y), color[0], color[1], color[2], alpha * edge);
      }
    }
  }
}

function fillEllipse(px, W, cx, cy, rx, ry, rot, color, alpha = 255) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  for (let y = Math.max(0, Math.floor(cy - Math.max(rx, ry))); y <= cy + Math.max(rx, ry); y++) {
    for (let x = Math.max(0, Math.floor(cx - Math.max(rx, ry))); x <= cx + Math.max(rx, ry); x++) {
      const dx = x - cx, dy = y - cy;
      const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;
      const d = (u * u) / (rx * rx) + (v * v) / (ry * ry);
      if (d <= 1) {
        const edge = smooth(clamp01((1 - Math.sqrt(d)) / 0.15));
        put(px, W, Math.round(x), Math.round(y), color[0], color[1], color[2], alpha * edge);
      }
    }
  }
}

// ─── 图标绘制 ────────────────────────────────────────────────────────────────

function drawIcon(size) {
  const px = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const s = size / 512; // scale factor

  // 背景：奶油色到粉色的径向渐变
  const bgInner = [255, 250, 240];
  const bgOuter = [255, 158, 190];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / (size * 0.72);
      const bg = mixColor(bgInner, bgOuter, clamp01(d));
      const i = (y * size + x) * 4;
      px[i] = bg[0]; px[i + 1] = bg[1]; px[i + 2] = bg[2]; px[i + 3] = 255;
    }
  }

  // 装饰性小星星
  const starPositions = [
    [0.2, 0.2], [0.78, 0.18], [0.15, 0.78], [0.82, 0.75], [0.5, 0.08], [0.08, 0.5], [0.92, 0.5], [0.3, 0.88], [0.7, 0.9]
  ];
  for (const [sx, sy] of starPositions) {
    fillCircle(px, size, sx * size, sy * size, 6 * s, [255, 246, 200], 120);
  }

  // 五瓣花
  const petalColors = [
    [255, 140, 180], [255, 170, 90], [255, 220, 130],
    [255, 140, 180], [255, 170, 90],
  ];
  const flowerR = 110 * s;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const px_ = c + Math.cos(angle) * flowerR * 0.55;
    const py_ = c + Math.sin(angle) * flowerR * 0.55;
    const rot = angle + Math.PI / 2;
    // 花瓣（椭圆）
    fillEllipse(px, size, px_, py_, 72 * s, 42 * s, rot, petalColors[i], 235);
    // 花瓣描边
    fillEllipse(px, size, px_, py_, 62 * s, 34 * s, rot,
      mixColor(petalColors[i], [255, 255, 255], 0.3), 200);
  }

  // 花心（金色渐变）
  fillCircle(px, size, c, c, 48 * s, [255, 220, 120], 255);
  fillCircle(px, size, c, c - 6 * s, 40 * s, [255, 240, 170], 255);

  // 花心小点点
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    fillCircle(px, size, c + Math.cos(a) * 22 * s, c + Math.sin(a) * 22 * s, 5 * s, [230, 160, 60], 200);
  }

  // 小瓢虫（右下角）
  const bx = c + 95 * s, by = c + 100 * s;
  const bodyR = 32 * s;
  // 身体
  fillCircle(px, size, bx, by, bodyR, [230, 60, 80], 250);
  // 头
  fillCircle(px, size, bx - bodyR * 0.7, by - bodyR * 0.3, bodyR * 0.45, [70, 40, 60], 250);
  // 斑点
  fillCircle(px, size, bx + 5 * s, by - 8 * s, 6 * s, [50, 30, 45], 220);
  fillCircle(px, size, bx + 14 * s, by + 8 * s, 5 * s, [50, 30, 45], 220);
  fillCircle(px, size, bx - 2 * s, by + 12 * s, 4 * s, [50, 30, 45], 220);

  // 小蜜蜂（左上角）
  const ex = c - 95 * s, ey = c - 90 * s;
  const eR = 26 * s;
  fillCircle(px, size, ex, ey, eR, [255, 200, 60], 250);
  fillCircle(px, size, ex - 2 * s, ey + 4 * s, eR * 0.7, [255, 220, 100], 230);
  // 条纹
  fillCircle(px, size, ex + 8 * s, ey - 4 * s, 5 * s, [80, 50, 40], 200);
  fillCircle(px, size, ex - 6 * s, ey + 6 * s, 5 * s, [80, 50, 40], 200);
  // 翅膀
  fillEllipse(px, size, ex - 8 * s, ey - eR * 0.8, 14 * s, 8 * s, -0.4, [255, 255, 255], 160);
  fillEllipse(px, size, ex + 8 * s, ey - eR * 0.8, 14 * s, 8 * s, 0.4, [255, 255, 255], 160);

  // 圆角边框（柔和白色描边）
  const borderR = size * 0.47;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d > borderR) {
        const i = (y * size + x) * 4;
        const fade = clamp01((d - borderR) / (size * 0.03));
        px[i + 3] = Math.round(px[i + 3] * (1 - fade));
      }
    }
  }

  return encodePNG(size, size, px);
}

// ─── 生成各尺寸 ─────────────────────────────────────────────────────────────

mkdirSync(OUT, { recursive: true });
for (const size of [192, 512]) {
  const png = drawIcon(size);
  writeFileSync(join(OUT, `icon-${size}.png`), png);
  console.log(`✓ icon-${size}.png (${(png.length / 1024).toFixed(0)}KB)`);
}
// apple-touch-icon = 180×180
const apple = drawIcon(180);
writeFileSync(join(OUT, 'apple-touch-icon.png'), apple);
console.log(`✓ apple-touch-icon.png (${(apple.length / 1024).toFixed(0)}KB)`);
