/**
 * ขั้นสุดท้ายของภาพหน้าเปิด (ต่อจาก mural-vector.ts): วาดหน้าคนใหม่ + โลโก้จริงที่ป้ายศาลา/ผ้าคลุมช้าง → ไฟล์ที่เว็บใช้
 *   <ภาพเต็ม ×4> <แผ่นน้ำเดิม> <โฟลเดอร์ปลายทาง>      ฉาก → plate.webp plate-hd.webp mask.webp
 *   <แผ่นเรือ ×4> boats <โฟลเดอร์ปลายทาง>              เรือ → boats.webp
 */
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { GG_ELEPHANT, GG_ELEPHANT_W, GG_WORDMARK } from "@/components/customer-gallery/good-goods-logo";

const sharp = createRequire(resolve("package.json"))("sharp");
const [full, water, out] = process.argv.slice(2);
const U = 4, W = 1125, H = 2000;
/** กล่องหัว 44×44 หน่วย: [ซ้าย, บน, กลางหน้า x,y, ตาซ้าย x,y, ตาขวา x,y (0 = เห็นข้างเดียว), ปาก x,y, หันไปทาง −1/1] · จุดในกล่อง = หน่วย ×6 · ไม่มีตา = เก็บสีอย่างเดียว */
const FACES: number[][] = [
  [75, 376, 160, 150, 138, 143, 168, 136, 158, 178, -1], [154, 427, 115, 130, 100, 122, 127, 122, 108, 150, -1], [221, 335, 104, 95], [287, 395, 151, 160, 142, 158, 172, 152, 158, 192, 1], [340, 393, 120, 162, 97, 162, 127, 158, 118, 193, -1],
  [450, 288, 94, 137, 80, 134, 104, 131, 88, 161, -1], [519, 458, 159, 137, 166, 112, 0, 0, 172, 150, 1], [683, 418, 96, 157, 86, 142, 0, 0, 82, 182, -1], [773, 694, 150, 147, 143, 132, 176, 130, 162, 177, 1],
  [825, 696, 100, 154, 76, 146, 108, 146, 90, 188, -1], [999, 718, 142, 144, 126, 126, 164, 126, 146, 172, 1], [1040, 723, 104, 164, 84, 160, 114, 156, 98, 200, -1], [934, 768, 166, 144, 178, 124, 0, 0, 174, 158, 1],
  [630, 940, 176, 154, 188, 126, 0, 0, 192, 162, 1], [685, 920, 150, 131, 166, 108, 0, 0, 168, 146, 1], [733, 900, 152, 136, 166, 112, 0, 0, 168, 150, 1], [786, 881, 154, 156, 172, 132, 0, 0, 168, 174, 1],
  [839, 915, 126, 126, 92, 114, 130, 111, 111, 156, -1], [908, 900, 123, 136, 92, 132, 124, 120, 114, 173, -1], [990, 890, 112, 125, 80, 108, 120, 105, 99, 153, -1], [1046, 893, 97, 130, 66, 126, 104, 122, 87, 168, -1], [1028, 953, 127, 150, 100, 138, 134, 138, 116, 172, -1],
  [258, 946, 150, 158, 146, 148, 186, 156, 160, 195, 1], [318, 928, 168, 140, 166, 130, 202, 131, 178, 175, 1], [390, 928, 118, 138, 86, 140, 125, 131, 112, 176, -1], [475, 1056, 162, 140, 154, 130, 196, 130, 174, 177, 1],
  [47, 1086, 150, 140, 142, 120, 182, 120, 164, 166, 1], [106, 1084, 114, 150, 84, 132, 121, 132, 102, 180, -1], [213, 1104, 166, 152, 180, 128, 0, 0, 182, 170, 1], [320, 1114, 102, 130, 70, 124, 110, 124, 88, 174, -1],
  [433, 1184, 140, 158, 130, 144, 172, 153, 144, 188, 1], [490, 1216, 114, 130, 78, 120, 112, 121, 92, 157, -1], [811, 1570, 136, 154, 136, 132, 180, 135, 154, 178, 1], [950, 1570, 95, 134, 64, 134, 110, 123, 96, 179, -1],
  [1036, 1708, 115, 156, 72, 156, 122, 141, 108, 199, -1], [964, 1773, 157, 143, 148, 128, 196, 131, 168, 188, 1], [890, 1838, 164, 136, 146, 130, 188, 104, 182, 160, 1], [1010, 1848, 106, 166, 100, 151, 0, 0, 86, 190, -1],
];
const mix = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(v * (1 - k) + b[i] * k)).join(",")})`;
const INK = [44, 20, 10];

/** ล้างหน้าเดิม: สีผิวผืนเดียวในกรอบเส้นหน้า (ถมรูตา/จมูกเดิม) แล้ววาดหน้าใหม่ */
function face(px: Buffer, w: number, f: number[]): string {
  const [l, t, cx, cy, ax, ay, bx, by, mx, my, dir] = f, k = U / 6, X = l * U + cx * k, Y = t * U + cy * k, rx = 68 * k, ry = 80 * k, x0 = Math.floor(X - rx), y0 = Math.floor(Y - ry), bw = Math.ceil(rx * 2), bh = Math.ceil(ry * 2);
  const at = (i: number) => ((y0 + ((i / bw) | 0)) * w + x0 + (i % bw)) * 3, lum = (i: number) => 0.3 * px[at(i)] + 0.59 * px[at(i) + 1] + 0.11 * px[at(i) + 2];
  const inside = (i: number) => ((((i % bw) - rx) / rx) ** 2 + ((((i / bw) | 0) - ry) / ry) ** 2) < 1, on = new Uint8Array(bw * bh), warm = (i: number) => lum(i) > 222 || (lum(i) > 128 && px[at(i)] > px[at(i) + 2] + 55);
  let s = Math.round(ry) * bw + Math.round(rx); for (let r = 0; r < 40 && !warm(s); r++) s = Math.round(ry + r * Math.sin(r * 2.4)) * bw + Math.round(rx + r * Math.cos(r * 2.4));
  const st = [s], tally = new Map<string, number>(); on[s] = 1;
  while (st.length) { const i = st.pop()!, key = [px[at(i)] >> 2, px[at(i) + 1] >> 2, px[at(i) + 2] >> 2].join(); tally.set(key, (tally.get(key) ?? 0) + 1); for (const j of [i - 1, i + 1, i - bw, i + bw]) if (j >= 0 && j < on.length && !on[j] && inside(j) && warm(j)) { on[j] = 1; st.push(j); } }
  const skin = [...tally].sort((a, b) => b[1] - a[1])[0][0].split(",").map((v) => Number(v) * 4 + 2);
  // จุดมืดที่ลอยอยู่ในหน้า (ตา คิ้ว ปากเดิม) → ถม · เส้นคาง/หู/ผมที่ต่อออกนอกหน้าเก็บไว้
  const seen = on.slice();
  for (let i = 0; i < on.length; i++) { if (seen[i] || !inside(i)) continue; const c = [i]; let out = false; seen[i] = 1; for (let q = 0; q < c.length; q++) { const j0 = c[q]; if (!inside(j0)) { out = true; continue; } for (const j of [j0 - 1, j0 + 1, j0 - bw, j0 + bw]) if (j >= 0 && j < on.length && !seen[j]) { seen[j] = 1; c.push(j); } } if (!out && c.length < 1600) for (const j of c) on[j] = 1; }
  // จมูก/ตาเดิมที่ลากไปติดเส้นขอบ → ถมเฉพาะแถวตา–จมูก ที่มีผิวอยู่ทั้งสองข้าง
  if (ax !== undefined) {
    const loc = (x: number, y: number) => [l * U + x * k - x0, t * U + y * k - y0], a = loc(ax, ay), b = bx > 0 ? loc(bx, by) : a, c = loc(mx, my), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], R = 15 * k * 1.5;
    const near = (x: number, y: number, p: number[], q: number[]) => { const u = q[0] - p[0], v = q[1] - p[1], z = Math.max(0, Math.min(1, ((x - p[0]) * u + (y - p[1]) * v) / (u * u + v * v || 1))); return Math.hypot(x - p[0] - u * z, y - p[1] - v * z) < R; };
    const grow = (m: Uint8Array, r: number, v: number) => { const o = m.slice(); for (let i = 0; i < m.length; i++) if (m[i] === v) { const x = i % bw, y = (i / bw) | 0; for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) if (p * p + q * q <= r * r && x + p >= 0 && x + p < bw && y + q >= 0 && y + q < bh) o[i + q * bw + p] = v; } return o; };
    const shut = grow(grow(on, 11, 1), 11, 0);
    for (let i = 0; i < on.length; i++) if (shut[i]) { const x = i % bw, y = (i / bw) | 0; if (near(x, y, a, b) || near(x, y, mid, c)) on[i] = 1; }
  }
  for (let i = 0; i < on.length; i++) if (on[i]) { px[at(i)] = skin[0]; px[at(i) + 1] = skin[1]; px[at(i) + 2] = skin[2]; }
  if (ax === undefined) return "";
  const P = (x: number, y: number): [number, number] => [l * U + x * k, t * U + y * k], two = bx > 0, [e1, e2, m] = [P(ax, ay), P(bx, by), P(mx, my)];
  const gap = two ? Math.hypot(e2[0] - e1[0], e2[1] - e1[1]) : 25, z = Math.min(1.15, Math.max(0.72, gap / 27)), tilt = two ? (Math.atan2(e2[1] - e1[1], e2[0] - e1[0]) * 180) / Math.PI : 0;
  const rub = (x: number, y: number, a: number, b: number) => `<ellipse cx="${x}" cy="${y}" rx="${a * z}" ry="${b * z}" fill="rgb(${skin})"/>`;
  const line = (d: string, sw: number, c = `rgb(${INK})`) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const eye = (x: number, y: number, far: boolean) => { const a = (far ? 4.6 : 6.2), g = far ? 0.85 : 1; return `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${z * g} ${z})">${line(`M${-a} -.4Q0 4.4 ${a} -.8`, 2.5)}${line(`M${-a - 0.6} -8.2Q0 -12.6 ${a + 0.6} -8.6`, 1.9, mix(skin, INK, 0.82))}</g>`; };
  const mid = two ? [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2] : e1, nx = mid[0] + (m[0] - mid[0]) * 0.55 + dir * (two ? 2 : 0), ny = mid[1] + (m[1] - mid[1]) * 0.55;
  let g = (two ? [e1, e2] : [e1]).map(([x, y]) => rub(x, y - 3, 8, 11)).join("") + rub(nx, ny, 6, 10) + rub(m[0], m[1], 9, 6);
  g += eye(e1[0], e1[1], dir < 0 && two) + (two ? eye(e2[0], e2[1], dir > 0) : "");
  if (two) g += `<g transform="translate(${nx} ${ny}) rotate(${tilt}) scale(${z * dir} ${z})">${line("M-.6 -5Q3.8 1 3.4 3Q2 5 -1.4 3.8", 1.7, mix(skin, INK, 0.7))}</g>`;
  const a = two ? 5.6 : 3.6;
  g += `<g transform="translate(${m[0]} ${m[1]}) rotate(${tilt}) scale(${z})"><path d="M${-a} -1.2Q${-a / 2} -2.6 0 -1.4Q${a / 2} -2.6 ${a} -1.2Q0 5.4 ${-a} -1.2Z" fill="#b4483a"/>${line(`M${-a - 0.8} -1.4Q0 1.8 ${a + 0.8} -1.6`, 1.3, "#6d2318")}</g>`;
  return g;
}

/** โลโก้จริง: ช้างครีมบนพื้นกรมท่า + ชื่อ · x,y = กึ่งกลาง · w = กว้างช้าง (หน่วยภาพ) */
function logo(x: number, y: number, w: number, word: number): string {
  const body = GG_ELEPHANT.slice(0, GG_ELEPHANT.indexOf("z") + 1), s = w / GG_ELEPHANT_W;
  return `<g transform="translate(${x - w / 2} ${y - w * 0.58}) scale(${s})"><path d="${body}" fill="#fdf0cf" stroke="#fdf0cf" stroke-width="16" stroke-linejoin="round"/><path d="${GG_ELEPHANT}" fill="#12304f" fill-rule="evenodd"/></g><g transform="translate(${x - word / 2} ${y + w * 0.06}) scale(${word / 960})"><path d="${GG_WORDMARK}" fill="#f3cf7a" fill-rule="evenodd"/></g>`;
}
/** ป้ายศาลา: กรอบทองหยัก วาดใหม่ทั้งป้าย */
function sign(cx: number, cy: number): string {
  const shape = (a: number, b: number, q: number) => { const c = q * 0.55, one = `M0 ${-b}Q${a * 0.13} ${-b + 7} ${a * 0.3} ${-b + 9}L${a - q * 1.9} ${-b + 9}Q${a - q * 1.75} ${-b + 9 + q} ${a - q * 0.8} ${-b + 9 + q}Q${a - q * 0.9} ${-c * 1.3} ${a} 0Q${a - q * 0.9} ${c * 1.3} ${a - q * 0.8} ${b - 9 - q}Q${a - q * 1.75} ${b - 9 - q} ${a - q * 1.9} ${b - 9}L${a * 0.3} ${b - 9}Q${a * 0.13} ${b - 7} 0 ${b}`; return one + one.replace(/^M0 [^Q]+/, `M0 ${-b}`).replace(/(-?[\d.]+(?:e-?\d+)?) (-?[\d.]+(?:e-?\d+)?)/g, (_, x, y) => `${-Number(x)} ${y}`) + "Z"; };
  const fl = (x: number, y: number) => `<g transform="translate(${x} ${y})" fill="#d9b968">${[0, 90, 180, 270].map((r) => `<path transform="rotate(${r})" d="M0 -.8C-2.4 -2.6 -1.8 -5 0 -6.6C1.8 -5 2.4 -2.6 0 -.8Z"/>`).join("")}<circle r="1.2"/></g>`;
  return `<g transform="translate(${cx} ${cy})"><path d="${shape(74, 44, 6)}" fill="#2c140a"/><path d="${shape(72.6, 42.4, 6)}" fill="#dca63f"/><path d="${shape(69.5, 39.5, 6)}" fill="#f6d98c"/><path d="${shape(67.6, 37.8, 6)}" fill="#9a6420"/><path d="${shape(66.4, 36.6, 6)}" fill="#12304f"/>${fl(-52, 0)}${fl(52, 0)}</g>${logo(cx, cy + 3, 56, 66)}`;
}

/** เรือกระเป๋า good goods: หน้าคนพาย + โลโก้จริงบนป้ายกระเป๋า */
async function boats() {
  const el = (x: number, y: number, w: number) => { const s = w / GG_ELEPHANT_W; return `<path transform="translate(${x - w / 2} ${y - w * 0.29}) scale(${s})" d="${GG_ELEPHANT}" fill="#12304f" fill-rule="evenodd"/>`; };
  const tag = (x0: number, y0: number, x1: number, y1: number) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="4" fill="#fffaf0" stroke="#2c140a" stroke-width="4"/>${el((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 0.8)}`;
  const eye = (x: number) => `<path d="M${x - 9} 789Q${x} 797 ${x + 9} 789M${x - 9} 779Q${x} 773 ${x + 9} 779" fill="none" stroke="#2c140a" stroke-width="3.4" stroke-linecap="round"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1696" height="2260"><path d="M384 776L458 776Q462 800 452 814Q438 830 418 830Q396 828 388 808Z" fill="#fbeccb"/>${eye(405)}${eye(439)}<path d="M424 792Q429 802 421 804" fill="none" stroke="#7a4a30" stroke-width="2.6" stroke-linecap="round"/><path d="M411 812Q422 821 434 811Q422 816 411 812Z" fill="#b4483a" stroke="#6d2318" stroke-width="2"/>${tag(760, 1036, 886, 1112)}${tag(1030, 1032, 1142, 1106)}</svg>`;
  const a = await sharp(full).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
  await Promise.all([sharp(a).toFile(`${out}/boats.png`), sharp(a).resize({ width: 1272, kernel: "lanczos3" }).webp({ quality: 88, alphaQuality: 95, effort: 5 }).toFile(`${out}/boats.webp`)]);
}

(async () => {
  if (water === "boats") return boats();
  const { data, info } = await sharp(full, { limitInputPixels: false }).flatten({ background: "#fff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true }), w = info.width as number;
  const drawn = FACES.map((f) => face(data, w, f)).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * U}" height="${H * U}">${drawn}<g transform="scale(${U})">${sign(862, 376)}<path d="M630 604.5Q655 596 684.5 599Q680.5 630 682 661.5L621.5 661.5Q622 630 630 604.5Z" fill="#dca63f" stroke="#2c140a" stroke-width="1.2" stroke-linejoin="round"/><path d="M633 607.5Q656 600 681 602.5Q677.5 631 678.6 658.4L625 658.4Q625.6 630 633 607.5Z" fill="#12304f"/>${logo(653, 636, 38, 40)}</g></svg>`;
  const pic = await sharp(await sharp(data, { raw: { width: w, height: info.height, channels: 3 }, limitInputPixels: false }).composite([{ input: Buffer.from(svg) }]).png({ compressionLevel: 1 }).toBuffer()).toBuffer();
  const size = (x: number) => sharp(pic, { limitInputPixels: false }).resize({ width: x, kernel: "lanczos3" });
  // แผ่นน้ำ (แดง) เดิม · ลายเส้น (เขียว) คิดจากภาพใหม่
  const g = await size(W).greyscale().raw().toBuffer(), wide = await size(W).greyscale().blur(3.2).raw().toBuffer(), red = await sharp(water).resize(W, H).removeAlpha().extractChannel(0).median(7).raw().toBuffer(), m = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) { const d = red[i] > 128 ? g[i] - wide[i] : wide[i] - g[i]; m[i * 3] = red[i]; m[i * 3 + 1] = Math.round(255 * (1 - Math.min(1, Math.max(0, (d - 4) / 26)))); }
  await Promise.all([
    sharp(pic, { limitInputPixels: false }).png({ compressionLevel: 1 }).toFile(`${out}/finished.png`),
    size(2250).webp({ quality: 84, smartSubsample: true, effort: 5 }).toFile(`${out}/plate.webp`),
    size(3375).webp({ quality: 80, smartSubsample: true, effort: 5 }).toFile(`${out}/plate-hd.webp`),
    sharp(m, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 78, smartSubsample: true }).toFile(`${out}/mask.webp`),
  ]);
})().catch((e) => { console.error(e); process.exit(1); });
