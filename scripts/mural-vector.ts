/**
 * ภาพหน้าเปิดลิงก์ลูกค้า (Good Goods) → เวกเตอร์ขอบคม สีเรียบ — วิธีรัน: docs/sample-customer-gallery.md หัวข้อ "ทำภาพใหม่"
 *   palette <งาน> <ภาพ> <แผ่นน้ำ|->          ชุดสีเดียวทั้งใบ + แยกพื้นดิน/ฟ้าเป็นเฉดเรียบ
 *   tile <งาน> <ภาพ> <แผ่นน้ำ|-> <x> <y>     แปลงทีละช่อง (หน่วย = พิกเซลภาพ ×2) → <งาน>/t_<x>_<y>.png
 * ใช้ตัวแปลงเส้นกลาง lib/vector-editor/trace.ts · ไม่ใช้ AI
 */
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { traceImage, contoursToPathD, type RawImage } from "@/lib/vector-editor/trace";

const sharp = createRequire(resolve("package.json"))("sharp");
const V = resolve("public/vendor/vectortracer-0.1.2");
Object.assign(globalThis, { __VTRACER_URL__: pathToFileURL(V + "/vectortracer_bg.js").href, __VTRACER_WASM__: new Uint8Array(readFileSync(V + "/vectortracer_bg.wasm")) });
const [op, dir, src, maskFile, X, Y] = process.argv.slice(2);
type F = Float32Array;
const K = 84, CORE = 1000, PAD = 150;

const morph = (a: F, w: number, h: number, r: number, max: boolean): F => {
  const line = (s: F, n: number, m: number, at: (i: number, j: number) => number) => {
    const o = new Float32Array(s.length);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { let v = s[at(i, j)]; for (let q = Math.max(0, i - r); q <= Math.min(n - 1, i + r); q++) { const x = s[at(q, j)]; if (max ? x > v : x < v) v = x; } o[at(i, j)] = v; }
    return o;
  };
  return line(line(a, w, h, (i, j) => j * w + i), h, w, (i, j) => i * w + j);
};
const blur = (a: F, w: number, h: number, s: number): F => {
  const r = Math.ceil(s * 2.5), g = Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / (2 * s * s)));
  const pass = (src: F, dx: number, dy: number) => { const o = new Float32Array(src.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0, n = 0; for (let i = -r; i <= r; i++) { const xx = x + dx * i, yy = y + dy * i; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = g[Math.abs(i)]; v += src[yy * w + xx] * q; n += q; } o[y * w + x] = v / n; } return o; };
  return pass(pass(a, 1, 0), 0, 1);
};
const lab = (r: number, g: number, b: number) => { const l = (c: number) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; }; const R = l(r), G = l(g), B = l(b), f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
const hex = ([L, a, b]: number[]) => { const y = (L + 16) / 116, x = y + a / 500, z = y - b / 200, f = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787), P = f(x) * 0.9505, Q = f(y), R = f(z) * 1.089; return "#" + [3.2406 * P - 1.5372 * Q - 0.4986 * R, -0.9689 * P + 1.8758 * Q + 0.0415 * R, 0.0557 * P - 0.204 * Q + 1.057 * R].map((c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))).toString(16).padStart(2, "0")).join(""); };
const channels = (d: Buffer, n: number, ch: number): F[] => { const o = [0, 1, 2].map(() => new Float32Array(n)); for (let i = 0; i < n; i++) { const q = lab(d[i * ch], d[i * ch + 1], d[i * ch + 2]); for (let c = 0; c < 3; c++) o[c][i] = q[c]; } return o; };
const bilateral = (cur: F[], w: number, h: number, times: number, r: number, sc: number): F[] => {
  for (let it = 0; it < times; it++) {
    const o = cur.map(() => new Float32Array(w * h)), [A, B, C] = cur;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; let s0 = 0, s1 = 0, s2 = 0, sw = 0;
      for (let v = Math.max(-r, -y); v <= Math.min(r, h - 1 - y); v++) for (let u = Math.max(-r, -x); u <= Math.min(r, w - 1 - x); u++) { const j = i + v * w + u, q = Math.exp(-((A[j] - A[i]) ** 2 + (B[j] - B[i]) ** 2 + (C[j] - C[i]) ** 2) / (2 * sc * sc) - (u * u + v * v) / 18); s0 += A[j] * q; s1 += B[j] * q; s2 += C[j] * q; sw += q; }
      o[0][i] = s0 / sw; o[1][i] = s1 / sw; o[2][i] = s2 / sw;
    }
    cur = o;
  }
  return cur;
};
/** เส้น = ส่วนที่มืดกว่ารอบ ๆ */
const lines = (L: F, w: number, h: number, s: number, r: number): F => { const f = blur(L, w, h, s), c = morph(morph(f, w, h, r, true), w, h, r, false); return c.map((v, i) => v - f[i]); };
const parts = (test: (i: number) => boolean, same: (i: number, j: number) => boolean, w: number, h: number, each: (px: Int32Array, edge: Map<number, number>) => void, label?: Uint8Array) => {
  const n = w * h, seen = new Uint8Array(n), st = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s] || !test(s)) continue;
    let a = 0, b = 1; st[0] = s; seen[s] = 1; const edge = new Map<number, number>();
    while (a < b) { const i = st[a++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) { if (j < 0 || j >= n) continue; if (test(j) && same(i, j)) { if (!seen[j]) { seen[j] = 1; st[b++] = j; } } else if (label) edge.set(label[j], (edge.get(label[j]) ?? 0) + 1); } }
    each(st.slice(0, b), edge);
  }
};

async function palette() {
  const { data, info } = await sharp(src).flatten({ background: "#fff" }).resize({ width: Math.round((await sharp(src).metadata()).width / 2) }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, n = w * h, raw = channels(data, n, 3), ink = lines(raw[0], w, h, 0.6, 2), cur = bilateral(raw, w, h, 2, 3, 7);
  const water = maskFile === "-" ? null : await sharp(maskFile).resize(w, h).removeAlpha().extractChannel(0).raw().toBuffer();
  // พื้นดิน/ฟ้า: ผืนใหญ่สีน้ำตาลอ่อนที่ไม่มีเส้นคั่น → เฉดเรียบไม่กี่ขั้น
  const [L, A, B] = cur, wash = new Uint8Array(n), steps: number[][] = [];
  if (water) {
    const land = (i: number) => water[i] < 60 && ink[i] < 3.5 && L[i] > 60 && L[i] < 95 && A[i] > -1 && A[i] < 17 && B[i] > 10 && B[i] < 42, big = new Float32Array(n);
    parts(land, () => true, w, h, (px) => { if (px.length > 5000) for (const i of px) big[i] = 1; });
    const soft = blur(big, w, h, 13), tone = blur(L.map((v, i) => v * big[i]), w, h, 13), full = morph(morph(big, w, h, 2, true), w, h, 2, false);
    const at = [90, 85, 80, 75, 70, 0], sum = at.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) if (big[i]) { const v = i < w * 195 ? 87 : tone[i] / soft[i], s = at.findIndex((q) => v >= q); wash[i] = s + 1; const m = sum[s]; m[0] += L[i]; m[1] += A[i]; m[2] += B[i]; m[3]++; } else if (full[i] && L[i] > 60 && B[i] > 10) wash[i] = 0;
    sum.forEach((m) => steps.push(m[3] ? [m[0] / m[3], m[1] / m[3], m[2] / m[3]] : [80, 6, 26]));
  }
  const pool: number[] = []; for (let i = 0; i < n; i += 3) if (!wash[i] && !(water && water[i] > 60)) pool.push(i);
  const D = (i: number, c: number[]) => (L[i] - c[0]) ** 2 + (A[i] - c[1]) ** 2 + (B[i] - c[2]) ** 2, cent: number[][] = [], best = new Float64Array(pool.length).fill(1e9);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let p = pool[pool.length >> 1]; cent.length < K; ) { const c = [L[p], A[p], B[p]]; cent.push(c); let sum = 0; pool.forEach((i, q) => { best[q] = Math.min(best[q], D(i, c)); sum += best[q]; }); let q = rnd() * sum; for (let j = 0; j < pool.length; j++) { q -= best[j]; if (q <= 0) { p = pool[j]; break; } } }
  const area = new Array(K).fill(0);
  for (let it = 0; it < 14; it++) { const s = cent.map(() => [0, 0, 0, 0]); for (const i of pool) { let b = 0, bd = 1e9; for (let j = 0; j < K; j++) { const q = D(i, cent[j]); if (q < bd) { bd = q; b = j; } } const m = s[b]; m[0] += L[i]; m[1] += A[i]; m[2] += B[i]; m[3]++; } cent.forEach((c, j) => { area[j] = s[j][3]; if (s[j][3]) for (let q = 0; q < 3; q++) c[q] = s[j][q] / s[j][3]; }); }
  writeFileSync(`${dir}/palette.json`, JSON.stringify({ cent, area, steps, w, h }));
  await sharp(Buffer.from(wash.map((v) => v * 40)), { raw: { width: w, height: h, channels: 1 } }).png().toFile(`${dir}/wash.png`);
  console.log(w, h, steps.map(hex).join(" "));
}

async function tile() {
  const pal = JSON.parse(readFileSync(`${dir}/palette.json`, "utf8")) as { cent: number[][]; area: number[]; steps: number[][]; w: number; h: number };
  const FW = pal.w * 4, FH = pal.h * 4, cx = Number(X), cy = Number(Y), x0 = Math.max(0, cx - PAD), y0 = Math.max(0, cy - PAD), x1 = Math.min(FW, cx + CORE + PAD), y1 = Math.min(FH, cy + CORE + PAD), w = x1 - x0, h = y1 - y0, n = w * h;
  const box = { left: x0 / 2, top: y0 / 2, width: w / 2, height: h / 2 };
  const grab = async (file: string, kernel = "lanczos3") => sharp(await sharp(file).resize(FW / 2, FH / 2, { kernel }).extract(box).png().toBuffer()).resize(w, h, { kernel }).raw().toBuffer({ resolveWithObject: true });
  const { data, info } = await grab(src), ch = info.channels, raw = channels(data, n, ch);
  const thin = lines(raw[0], w, h, 0.9, 5);
  let wet: F | null = null;
  if (maskFile !== "-") {
    const m = await grab(maskFile, "cubic"), f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = m.data[i * m.info.channels] / 255;
    let cur = morph(morph(f, w, h, 7, true), w, h, 7, false).map((v) => (v > 0.5 ? 1 : 0)) as F;
    // แผ่นน้ำเดิมไม่ชิดขอบ → ขยายไปตามสีน้ำเงินที่ติดกัน
    for (let k = 0; k < 9; k++) { const g = morph(cur, w, h, 2, true); cur = cur.map((v, i) => (v || (g[i] && raw[2][i] < -9 && raw[1][i] < 6) ? 1 : 0)) as F; }
    wet = blur(morph(morph(cur, w, h, 5, true), w, h, 5, false), w, h, 2.2); for (let i = 0; i < n; i++) if (wet[i] > 0.5) thin[i] = 0;
  }
  // เส้นจาง ๆ ลอย ๆ ที่ไม่ต่อกับเส้นจริง = รอยเปื้อน ไม่วาด
  parts((i) => thin[i] > 3.5, () => true, w, h, (px) => { let top = 0; for (const i of px) if (thin[i] > top) top = thin[i]; if (top < 10 || (wet && px.length < 170 && y0 + ((px[0] / w) | 0) < 620)) for (const i of px) thin[i] = 0; });
  // ถมทับเส้นด้วยสีข้าง ๆ ก่อนลดสี
  const hole = morph(thin, w, h, 2, true).map((v) => (v > 5 ? 1 : 0)) as F;
  for (let it = 0, left = 1; it < 14 && left; it++) { left = 0; const nh = hole.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!hole[i]) continue; let a = 0, b = 0, c = 0, m = 0; for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (!hole[j]) { a += raw[0][j]; b += raw[1][j]; c += raw[2][j]; m++; } if (m) { raw[0][i] = a / m; raw[1][i] = b / m; raw[2][i] = c / m; nh[i] = 0; } else left++; } hole.set(nh); }
  const [L, A, B] = bilateral(raw, w, h, 3, 4, 7), cent = [...pal.cent, ...pal.steps], k = cent.length;
  let lbl = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let b = 0, bd = 1e9; for (let j = 0; j < pal.cent.length; j++) { const c = cent[j], q = (L[i] - c[0]) ** 2 + (A[i] - c[1]) ** 2 + (B[i] - c[2]) ** 2; if (q < bd) { bd = q; b = j; } } lbl[i] = b; }
  const vote = (s: Uint8Array, r: number) => { const o = new Uint8Array(n), cnt = new Float32Array(k); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { cnt.fill(0); let b = 0; for (let v = Math.max(-r, -y); v <= Math.min(r, h - 1 - y); v++) for (let u = Math.max(-r, -x); u <= Math.min(r, w - 1 - x); u++) { const c = s[(y + v) * w + x + u]; cnt[c] += 1 / (1 + u * u + v * v); if (cnt[c] > cnt[b]) b = c; } o[y * w + x] = b; } return o; };
  lbl = vote(vote(lbl, 2), 1) as Uint8Array<ArrayBuffer>;
  const melt = (min: number, near: number, hard: number) => parts(() => true, (i, j) => lbl[i] === lbl[j], w, h, (px, edge) => { if (px.length >= min || !edge.size) return; const c = lbl[px[0]], t = [...edge].sort((a, b) => b[1] - a[1])[0][0]; if (px.length < hard || Math.hypot(...cent[c].map((v, q) => v - cent[t][q])) < near) for (const i of px) lbl[i] = t; }, lbl);
  melt(6000, 9, 26); melt(6000, 9, 60); melt(9000, 10, 60);
  if (pal.steps.length) { // พื้นดิน/ฟ้าเฉดเรียบ
    const wd = await sharp(`${dir}/wash.png`).extractChannel(0).raw().toBuffer(), up = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) up[y * w + x] = Math.round(wd[((y + y0) >> 2) * pal.w + ((x + x0) >> 2)] / 40);
    const sm = vote(up, 4); for (let i = 0; i < n; i++) if (sm[i]) lbl[i] = pal.cent.length + sm[i] - 1;
    melt(400, 14, 90);
    // ขอบขาวบาง ๆ รอบคน/ของที่วางบนพื้น → กลืนเป็นสีพื้น
    parts(() => true, (i, j) => lbl[i] === lbl[j], w, h, (px, edge) => { const c = lbl[px[0]]; if (c >= pal.cent.length || px.length > 5000 || !edge.size) return; const [t] = [...edge].filter(([e]) => e >= pal.cent.length).sort((a, b) => b[1] - a[1])[0] ?? [-1]; if (t < 0 || cent[c][0] < cent[t][0] || Math.hypot(...cent[c].map((v, q) => v - cent[t][q])) > 38) return; let all = 0; for (const v of edge.values()) all += v; if (px.length / all < 2.4) for (const i of px) lbl[i] = t; }, lbl);
  }
  const area = [...pal.area, ...pal.steps.map(() => 1e9)], order = cent.map((_, i) => i).sort((a, b) => area[b] - area[a]), rank = new Array(k).fill(0); order.forEach((c, r) => (rank[c] = r));
  const has = new Set(lbl), used = order.filter((c) => has.has(c));
  const mask = (f: F, t: number): RawImage => { const o = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const v = f[i] > t ? 0 : 255; o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; o[i * 4 + 3] = 255; } return { data: o, width: w, height: h }; };
  const trace = async (f: F, t: number, speckle = 5) => contoursToPathD((await traceImage(mask(f, t), { cornerDeg: 60, lengthThreshold: 4, spliceDeg: 45, filterSpeckle: speckle })).contours);
  const col = (c: number) => hex([cent[c][0], cent[c][1] * 1.1, cent[c][2] * 1.1]);
  let svg = `<rect width="${w}" height="${h}" fill="${col(used[0])}"/>`;
  for (const c of used.slice(1)) { const f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = rank[lbl[i]] >= rank[c] ? 1 : 0; svg += `<path fill="${col(c)}" d="${await trace(blur(f, w, h, 0.9), 0.5)}"/>`; }
  if (wet) { // น้ำ = ลายเกล็ดวาดใหม่ วงเท่ากันทุกวง
    const d = await trace(wet, 0.5, 12), R = 104, disc = (x: number, y: number) => `<g transform="translate(${x} ${y})"><circle r="${R}" fill="#17415f"/><circle r="${R - 2}" fill="none" stroke="#8fb4c9" stroke-width="4"/>${[0.8, 0.62, 0.44, 0.26].map((q) => `<circle r="${R * q}" fill="none" stroke="#47799a" stroke-width="3"/>`).join("")}</g>`;
    if (d) svg += `<defs><pattern id="p" width="${R * 2}" height="${R}" patternUnits="userSpaceOnUse" patternTransform="translate(${-(x0 % (R * 2))} ${-(y0 % R)})">${[-1, 0, 1, 2, 3, 4].map((i) => (i & 1 ? [0, R * 2] : [R]).map((x) => disc(x, (i * R) / 2)).join("")).join("")}</pattern><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${1600 - y0}" y2="${FH - y0}"><stop stop-color="#5b93b5" stop-opacity=".2"/><stop offset=".45" stop-color="#17415f" stop-opacity="0"/><stop offset="1" stop-color="#071f33" stop-opacity=".5"/></linearGradient></defs><path fill="url(#p)" d="${d}"/><path fill="url(#g)" d="${d}"/>`;
  }
  for (const [t, o] of [[4.5, 0.3], [9, 0.45], [17, 0.65]]) svg += `<path fill="#2c140a" fill-opacity="${o}" d="${await trace(thin, t, 7)}"/>`;
  let img = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`), { unlimited: true });
  if (ch === 4) { const al = new Float32Array(n); for (let i = 0; i < n; i++) al[i] = data[i * 4 + 3] / 255; const d = await trace(blur(morph(al, w, h, 5, false), w, h, 5), 0.5, 200); img = sharp(await img.png().toBuffer()).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${d}"/></svg>`), blend: "dest-in" }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${d}" fill="none" stroke="#2c140a" stroke-width="5" stroke-linejoin="round"/></svg>`) }]); }
  const out = await img.png().toBuffer();
  await sharp(out).extract({ left: cx - x0, top: cy - y0, width: Math.min(CORE, FW - cx), height: Math.min(CORE, FH - cy) }).png().toFile(`${dir}/t_${cx}_${cy}.png`);
}
(op === "palette" ? palette() : tile()).catch((e) => { console.error(e); process.exit(1); });
