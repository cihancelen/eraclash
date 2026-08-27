// Kompozit sprite sheet dilimleyici — bağımlılıksız (saf Node + zlib).
// 1) PNG'yi çözer (8-bit RGB/RGBA, tüm satır filtreleri)
// 2) Arka planı (köşe renginden) saydamlaştırır
// 3) Bağlı bileşen analiziyle sprite kutularını bulur, etiket piluleleri ayıklar
// 4) Satır/sütun ızgarasına oturtup web/public/assets/units/... altına yazar
//
// Kullanım: node scripts/slice-sheet.mjs <sheet.png> [--dry]

import { deflateSync, inflateSync } from 'node:zlib';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

// ---------- PNG codec ----------
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG değil');
  let pos = 8;
  let w = 0, h = 0, colorType = 0, bitDepth = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(`desteklenmeyen format: depth=${bitDepth} color=${colorType} (8-bit RGB/RGBA bekleniyor)`);
      }
      if (data[12] !== 0) throw new Error('interlaced PNG desteklenmiyor');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(w * h * 4);
  const prev = Buffer.alloc(stride);
  const cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    raw.copy(cur, 0, y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = cur[i];
      if (filter === 1) v = (v + a) & 0xff;
      else if (filter === 2) v = (v + b) & 0xff;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      cur[i] = v;
    }
    cur.copy(prev);
    for (let x = 0; x < w; x++) {
      const si = x * bpp;
      const di = (y * w + x) * 4;
      out[di] = cur[si];
      out[di + 1] = cur[si + 1];
      out[di + 2] = cur[si + 2];
      out[di + 3] = bpp === 4 ? cur[si + 3] : 255;
    }
  }
  return { w, h, px: out };
}

function encodePng(w, h, px) {
  const rows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) px.copy(rows, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- analiz ----------
const inFile = process.argv[2];
const dry = process.argv.includes('--dry');
if (!inFile) {
  console.error('kullanım: node scripts/slice-sheet.mjs <sheet.png> [--dry]');
  process.exit(1);
}
const { w, h, px } = decodePng(readFileSync(inFile));
console.log(`girdi: ${w}x${h}`);

// arka plan rengi: dört köşenin ortalaması
const corner = (x, y) => px.subarray((y * w + x) * 4, (y * w + x) * 4 + 3);
const cs = [corner(2, 2), corner(w - 3, 2), corner(2, h - 3), corner(w - 3, h - 3)];
const bg = [0, 1, 2].map((i) => Math.round(cs.reduce((s, c) => s + c[i], 0) / 4));
console.log(`arka plan: rgb(${bg.join(',')})`);
const TOL = 26;
const isBg = (i) =>
  px[i + 3] < 20 ||
  (Math.abs(px[i] - bg[0]) < TOL && Math.abs(px[i + 1] - bg[1]) < TOL && Math.abs(px[i + 2] - bg[2]) < TOL);

// bağlı bileşenler (4'lü BFS, örnekleme adımı 1)
const label = new Int32Array(w * h).fill(-1);
const comps = [];
const qx = new Int32Array(w * h);
const qy = new Int32Array(w * h);
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const idx = y * w + x;
    if (label[idx] !== -1 || isBg(idx * 4)) continue;
    const id = comps.length;
    let head = 0, tail = 0;
    qx[tail] = x; qy[tail] = y; tail++;
    label[idx] = id;
    let minX = x, maxX = x, minY = y, maxY = y, area = 0;
    let sr = 0, sg = 0, sb = 0;
    while (head < tail) {
      const cx = qx[head], cy = qy[head];
      head++;
      const ci = (cy * w + cx) * 4;
      area++;
      sr += px[ci]; sg += px[ci + 1]; sb += px[ci + 2];
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      // 3px köprü: yakın parçaları aynı bileşende topla (göz/anten kopmasın)
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (label[ni] !== -1 || isBg(ni * 4)) continue;
          label[ni] = id;
          qx[tail] = nx; qy[tail] = ny; tail++;
        }
      }
    }
    comps.push({ minX, maxX, minY, maxY, area, r: sr / area, g: sg / area, b: sb / area });
  }
}
console.log(`${comps.length} bileşen bulundu`);

// sprite adayları: yeterince büyük, etiket pilulesi olmayan (pilüller koyu ve
// yassı), sayfanın SOL yarısındaki birim bölgesi
const minArea = (w * h) / 8000;
const isLabelPill = (c) => {
  const bw = c.maxX - c.minX, bh = c.maxY - c.minY;
  const dark = c.r < 70 && c.g < 80 && c.b < 95;
  return dark && bw > bh * 2.2;
};
const sprites = comps
  .filter((c) => c.area > minArea && !isLabelPill(c))
  .filter((c) => c.maxX < w * 0.52) // birim ızgarası sol yarıda
  .sort((a, b) => b.area - a.area)
  .slice(0, 18);
console.log(`${sprites.length} sprite adayı (etiketler ayıklandı)`);

// satırlara kümele (y merkezine göre)
const rows = [];
for (const c of sprites.sort((a, b) => (a.minY + a.maxY) / 2 - (b.minY + b.maxY) / 2)) {
  const cy = (c.minY + c.maxY) / 2;
  const row = rows.find((r) => Math.abs(r.cy - cy) < h * 0.07);
  if (row) {
    row.items.push(c);
    row.cy = row.items.reduce((s, i) => s + (i.minY + i.maxY) / 2, 0) / row.items.length;
  } else rows.push({ cy, items: [c] });
}
rows.sort((a, b) => a.cy - b.cy);
console.log(`satırlar: ${rows.map((r) => r.items.length).join(', ')}`);

const AB = ['1', '2A', '2B', '3A', '3B', '4A'];
const ROLES = ['tank', 'melee', 'ranged'];
const outRoot = path.resolve(path.dirname(inFile).includes('public') ? path.join(path.dirname(inFile), 'units') : 'public/assets/units');

let written = 0;
rows.forEach((row, ri) => {
  if (ri >= AB.length) return;
  const items = row.items.sort((a, b) => a.minX - b.minX).slice(0, 3);
  items.forEach((c, ci) => {
    if (ci >= ROLES.length) return;
    const pad = 6;
    const x0 = Math.max(0, c.minX - pad);
    const y0 = Math.max(0, c.minY - pad);
    const x1 = Math.min(w - 1, c.maxX + pad);
    const y1 = Math.min(h - 1, c.maxY + pad);
    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;
    const out = Buffer.alloc(cw * ch * 4);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const si = ((y0 + y) * w + (x0 + x)) * 4;
        const di = (y * cw + x) * 4;
        if (isBg(si)) continue; // saydam kalır
        out[di] = px[si];
        out[di + 1] = px[si + 1];
        out[di + 2] = px[si + 2];
        out[di + 3] = px[si + 3];
      }
    }
    const dest = path.join(outRoot, AB[ri], `${ROLES[ci]}.png`);
    console.log(`${dry ? '[dry] ' : ''}${AB[ri]}/${ROLES[ci]}.png ← (${x0},${y0}) ${cw}x${ch}`);
    if (!dry) {
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, encodePng(cw, ch, out));
      written++;
    }
  });
});
console.log(dry ? 'kuru koşu bitti' : `${written} sprite yazıldı → ${outRoot}`);
