// ============================================================
// 💎 เพชรสีของเทมเพลตอินโฟกราฟิก (เช่น สีมงคลตามวันเกิด) — เจ้าของเลือกข้อ 1–4 · 2027-01-02 · กติกาบริสุทธิ์ มีเทสต์
//   เพชร = เลเยอร์ "[สี <รหัส>] <กลุ่ม> · <ความหมาย>" ใน PSD (รูปทรงสีล้วน) · รหัสเดียวกันทุกขนาด เปลี่ยนสีครั้งเดียวได้ทุกขนาด
//   เก็บเฉพาะเม็ดที่ต่างจากตำรา (swatches = { รหัส: สี }) · กติกาเดียวกับ isgSwatches ใน host.jsx
//   ช่องรูปที่มี match = รหัสเพชรที่บอกสีของช่องนั้น → โยนหลายรูปทีเดียว ระบบเทียบสีรูปแล้ววางให้ตรงช่อง
// ============================================================
export type TplSwatch = { id: string; th: string; en: string; /** สีตามตำรา */ color: string; /** กรอบ x y w h (สัดส่วนของแผ่น) */ box: [number, number, number, number] };
export type SwatchColors = Record<string, string>;
export const SWATCH_MAX = 80;
const ID = /^[A-Za-z0-9]{1,12}(-[A-Za-z0-9]{1,12})?$/, HEX = /^#[0-9a-f]{6}$/i;
export const isSwatchId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const txt = (v: unknown) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, 80) : "");

/** รายการเพชรที่ส่งมากับเทมเพลต · เม็ดที่อ่านไม่ได้ถูกข้าม (แบบอื่นไม่มี = ว่าง) */
export function cleanSwatches(raw: unknown): TplSwatch[] {
  const out: TplSwatch[] = [];
  for (const it of (Array.isArray(raw) ? raw : []).slice(0, SWATCH_MAX)) {
    const r = (it ?? {}) as Record<string, unknown>, box = Array.isArray(r.box) && r.box.length === 4 && r.box.every((v) => typeof v === "number" && v >= -1 && v <= 2) ? (r.box as TplSwatch["box"]) : null;
    if (!isSwatchId(r.id) || out.some((x) => x.id === r.id) || typeof r.color !== "string" || !HEX.test(r.color) || !box || !(box[2] > 0 && box[3] > 0)) continue;
    out.push({ id: r.id, th: txt(r.th) || r.id, en: txt(r.en) || txt(r.th) || r.id, color: r.color.toLowerCase(), box });
  }
  return out;
}
/** สีที่ผู้ใช้เปลี่ยน · ids = เพชรที่แบบมี (ไม่ส่ง = รับทุกรหัสที่ถูกรูปแบบ) */
export function cleanSwatchColors(raw: unknown, ids?: readonly string[]): SwatchColors {
  const out: SwatchColors = {};
  for (const [id, v] of Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}).slice(0, SWATCH_MAX * 2)) if (isSwatchId(id) && (!ids || ids.includes(id)) && typeof v === "string" && HEX.test(v.trim())) out[id] = v.trim().toLowerCase();
  return out;
}
/** ตั้งสี 1 เม็ด · null หรือสีเดิมของตำรา = คืนค่า · ไม่เหลือเม็ดที่ต่าง = undefined */
export function setSwatch(cur: SwatchColors | undefined, s: Pick<TplSwatch, "id" | "color">, color: string | null): SwatchColors | undefined {
  const o = { ...cur }, c = color && HEX.test(color) ? color.toLowerCase() : null;
  if (!c || c === s.color) delete o[s.id]; else o[s.id] = c;
  return Object.keys(o).length ? o : undefined;
}
export type SwatchGroup = { key: string; th: string; en: string; items: (TplSwatch & { /** ความหมาย */ meanTh: string; meanEn: string })[] };
/** จัดกลุ่มตามชื่อหน้า " · " (วัน) เรียงตามแบบ */
export function swatchGroups(list: readonly TplSwatch[]): SwatchGroup[] {
  const out: SwatchGroup[] = [], cut = (v: string): [string, string] => { const i = v.indexOf(" · "); return i < 0 ? ["", v] : [v.slice(0, i), v.slice(i + 3)]; };
  for (const s of list) { const [th, meanTh] = cut(s.th), [en, meanEn] = cut(s.en), g = out.find((x) => x.key === th) ?? (out.push({ key: th, th, en, items: [] }), out[out.length - 1]); g.items.push({ ...s, meanTh, meanEn }); }
  return out;
}

// ─── เทียบสีรูปกับช่อง ───
type Lab = [number, number, number];
export function toLab(h: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** ต่างกันแค่ไหน: เฉดสีสำคัญกว่าความสว่าง (เขียวอ่อนยังเป็นเขียว) */
export function colorGap(a: string, b: string): number {
  const p = toLab(a), q = toLab(b), cp = Math.hypot(p[1], p[2]), cq = Math.hypot(q[1], q[2]);
  let dh = Math.abs(Math.atan2(p[2], p[1]) - Math.atan2(q[2], q[1])); if (dh > Math.PI) dh = 2 * Math.PI - dh;
  const grey = Math.min(cp, cq) < 8 && Math.max(cp, cq) > 14 ? 25 : 0; // เทากับสีสด ห่างกันเสมอ แม้สว่างเท่ากัน
  return grey + Math.min(1, Math.min(cp, cq) / 18) * dh * 60 + Math.abs(cp - cq) * 0.45 + Math.abs(p[0] - q[0]) * 0.45;
}
/** จับคู่รูปกับช่องให้ผลรวมความต่างน้อยสุด · คืนเลขช่องของแต่ละรูป (รูปเกินช่อง = null) */
export function matchSlots(photos: readonly (string | null)[], slots: readonly { n: string; color: string }[]): (string | null)[] {
  // ลองทุกแบบที่เป็นไปได้ (ช่องไม่เกิน 9 = 512 ชุด) · ข้ามรูปแพงมาก จึงข้ามเฉพาะตอนรูปเกินช่อง
  const SKIP = 1e4, N = 1 << slots.length;
  let best: number[] = Array(N).fill(Infinity); best[0] = 0;
  const from: Int8Array[] = [];
  for (const p of photos) {
    const next: number[] = Array(N).fill(Infinity), via = new Int8Array(N).fill(-1);
    for (let m = 0; m < N; m++) {
      if (best[m] === Infinity) continue;
      if (best[m] + SKIP < next[m]) { next[m] = best[m] + SKIP; via[m] = -1; }
      slots.forEach((s, j) => { const k = m | (1 << j); if (k === m) return; const c = best[m] + (p ? colorGap(p, s.color) : 50); if (c < next[k]) { next[k] = c; via[k] = j; } });
    }
    best = next; from.push(via);
  }
  let m = best.indexOf(Math.min(...best)); const out: (string | null)[] = photos.map(() => null);
  for (let i = photos.length - 1; i >= 0; i--) { const j = from[i][m]; if (j >= 0) { out[i] = slots[j].n; m &= ~(1 << j); } }
  return out;
}
/** สีหลักของสินค้าในภาพ (พิกเซล RGBA) ไม่นับพื้นหลัง = สีที่ขอบภาพ · หาไม่ได้ = null */
export function mainColor(px: Uint8ClampedArray, w: number, h: number): string | null {
  const edge: number[][] = [[], [], []], at = (x: number, y: number) => (y * w + x) * 4;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = at(x, y); if (px[i + 3] > 200) for (let k = 0; k < 3; k++) edge[k].push(px[i + k]); }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = at(x, y); if (px[i + 3] > 200) for (let k = 0; k < 3; k++) edge[k].push(px[i + k]); }
  const bg = edge[0].length > w ? edge.map((v) => v.sort((a, b) => a - b)[v.length >> 1]) : null, bins = new Map<number, [number, number, number, number]>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = at(x, y); if (px[i + 3] < 200 || (bg && Math.max(Math.abs(px[i] - bg[0]), Math.abs(px[i + 1] - bg[1]), Math.abs(px[i + 2] - bg[2])) < 26)) continue;
    const k = ((px[i] >> 5) << 6) | ((px[i + 1] >> 5) << 3) | (px[i + 2] >> 5), b = bins.get(k) ?? [0, 0, 0, 0]; b[0]++; b[1] += px[i]; b[2] += px[i + 1]; b[3] += px[i + 2]; bins.set(k, b);
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0]; if (!top || top[0] < w * h * 0.01) return null;
  // รวมถังข้าง ๆ ที่สีใกล้กัน สีจะนิ่งขึ้นเมื่อรูปมีแสงเงา
  const c = [1, 2, 3].map((k) => top[k] / top[0]), sum = [0, 0, 0, 0];
  for (const b of bins.values()) if (Math.hypot(b[1] / b[0] - c[0], b[2] / b[0] - c[1], b[3] / b[0] - c[2]) < 48) for (let k = 0; k < 4; k++) sum[k] += b[k];
  return "#" + [1, 2, 3].map((k) => Math.round(sum[k] / sum[0]).toString(16).padStart(2, "0")).join("");
}
