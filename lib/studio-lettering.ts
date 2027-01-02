// ============================================================
// 🔤 ตัวหนังสือแต่งแบนเนอร์ (Creative Studio) — กติกาบริสุทธิ์ ใช้ทั้งหน้าเว็บ · API · มีเทสต์ (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-01)
//   2 ทาง: typed = พิมพ์คำเอง เปลี่ยนคำ/สไตล์/สีได้เสมอ · ai = คำเด่นที่ AI วาด (เป็นรูป แก้คำไม่ได้ ต้องมีคนตรวจคำสะกดก่อนทีมหยิบใช้)
//   ทั้งสองทางเก็บเป็น PNG พื้นใส 1 รูป → ใส่แทนหัวเรื่องในเทมเพลต Photoshop · ตำแหน่งคำนวณที่เว็บครั้งเดียว (letteringRect) Photoshop วางตามนั้น
//   ตัววาดในเบราว์เซอร์ = app/tasks/studio/lettering/lettering-render.ts · คู่มือ docs/studio-lettering.md
// ============================================================
import { isUuid } from "@/lib/creative-studio";
import { typeStyle } from "@/lib/creative-studio-type";
import { artStyle, cleanDecor } from "@/lib/studio-lettering-styles";
import { tr } from "@/lib/lang";

export const LETTERINGS_TABLE = "studio_letterings";
export const LETTERING_R2_PREFIX = "studio/lettering/";
export const LINE_MAX = 24;

// ─── สไตล์ที่พิมพ์คำเองได้ ───
export type LetteringStyleKey = "brush" | "duo" | "mix" | "fine";
export type FontRoleKey = "brush" | "wide" | "sign" | "heavy" | "lilt" | "fine" | "neon" | "round" | "comic" | "retro" | "serif" | "hand" | "sign2" | "play" | "slant";
/** w1/w2 = กว้างสุดของบรรทัด (ส่วนของกรอบ) · tilt = เอียง (เรเดียน) · gap = ช่องไฟระหว่างบรรทัด (ส่วนของความสูงกรอบ) */
export type LetteringStyle = { key: LetteringStyleKey; th: string; en: string; r1: FontRoleKey; r2: FontRoleKey; w1: number; w2: number; tilt: number; gap: number; split: boolean; dry: boolean; lean2: number };
export const LETTERING_STYLES: LetteringStyle[] = [
  { key: "brush", th: "พู่กันทอง", en: "Golden brush", r1: "brush", r2: "brush", w1: 0.74, w2: 0.95, tilt: -0.1, gap: 0.07, split: false, dry: true, lean2: 0 },
  { key: "duo", th: "ตัวใหญ่ + ลายเซ็น", en: "Big type + signature", r1: "wide", r2: "sign", w1: 1, w2: 0.9, tilt: 0, gap: -0.02, split: true, dry: false, lean2: -0.1 },
  { key: "mix", th: "คำผสม 2 ฟอนต์", en: "Two-font mix", r1: "lilt", r2: "heavy", w1: 0.74, w2: 0.9, tilt: -0.06, gap: 0.07, split: true, dry: false, lean2: 0 },
  { key: "fine", th: "เส้นบางอ่อนช้อย", en: "Fine and graceful", r1: "fine", r2: "fine", w1: 0.74, w2: 0.9, tilt: 0, gap: 0.07, split: false, dry: false, lean2: 0 },
];
export const letteringStyle = (k: unknown) => LETTERING_STYLES.find((s) => s.key === k) ?? LETTERING_STYLES[0];
/** ฟอนต์ต่อบทบาท: [อังกฤษ/เลข, ไทย, จีน] = [ตระกูล, น้ำหนัก, ตัวเอน?] — Google Fonts ใช้ขายได้ทั้งหมด */
export type RoleFont = [family: string, weight: number, italic?: "italic"];
export const ROLE_FONTS: Record<FontRoleKey, RoleFont[]> = {
  brush: [["Kaushan Script", 400], ["Charm", 700], ["Ma Shan Zheng", 400]],
  wide: [["Unbounded", 800], ["Kanit", 900], ["Noto Serif SC", 900]],
  sign: [["Mrs Saint Delafield", 400], ["Charmonman", 700], ["Ma Shan Zheng", 400]],
  heavy: [["Anton", 400], ["Kanit", 900], ["Noto Serif SC", 900]],
  lilt: [["Mr Dafoe", 400], ["Sriracha", 400], ["Ma Shan Zheng", 400]],
  fine: [["Pinyon Script", 400], ["Srisakdi", 700], ["Noto Serif SC", 900]],
  neon: [["Tilt Neon", 400], ["Mitr", 400], ["Noto Serif SC", 900]],
  round: [["Bagel Fat One", 400], ["Mali", 700], ["Noto Serif SC", 900]],
  comic: [["Bangers", 400], ["Kanit", 900], ["Noto Serif SC", 900]],
  retro: [["Shrikhand", 400], ["Chonburi", 400], ["Noto Serif SC", 900]],
  serif: [["Playfair Display", 900], ["Noto Serif Thai", 900], ["Noto Serif SC", 900]],
  hand: [["Caveat Brush", 400], ["Sriracha", 400], ["Ma Shan Zheng", 400]],
  sign2: [["Mr Dafoe", 400], ["Charmonman", 700], ["Ma Shan Zheng", 400]],
  play: [["Playball", 400], ["Charmonman", 700], ["Ma Shan Zheng", 400]],
  slant: [["Playfair Display", 600, "italic"], ["Charmonman", 700], ["Noto Serif SC", 900]],
};
export const fontFor = (role: FontRoleKey, text: string): RoleFont => ROLE_FONTS[role][/[\u0e00-\u0e7f]/.test(text) ? 1 : /[\u3400-\u9fff]/.test(text) ? 2 : 0];
/** ค่า font ของ canvas / document.fonts */
export const cssFontOf = (role: FontRoleKey, text: string, size: number) => { const [f, w, it] = fontFor(role, text); return `${it ? "italic " : ""}${w} ${size}px "${f}"`; };
/** ฟอนต์ตระกูลเดียวหลายน้ำหนัก/ตัวเอน = รวมเป็นรายการเดียว (Google Fonts ไม่รับชื่อซ้ำ) */
export const LETTERING_CSS = (() => {
  const by = new Map<string, Set<string>>();
  for (const [n, w, it] of Object.values(ROLE_FONTS).flat()) by.set(n, (by.get(n) ?? new Set()).add(`${it ? 1 : 0},${w}`));
  const one = (v: Set<string>) => { const a = [...v].sort((x, y) => x[0].localeCompare(y[0]) || Number(x.slice(2)) - Number(y.slice(2))); return a.some((x) => x[0] === "1") ? `:ital,wght@${a.join(";")}` : a.length === 1 && a[0] === "0,400" ? "" : `:wght@${a.map((x) => x.slice(2)).join(";")}`; };
  return `https://fonts.googleapis.com/css2?${[...by].map(([n, v]) => `family=${n.replace(/ /g, "+")}${one(v)}`).join("&")}&display=swap`;
})();

// ─── สี ───  gold = ไล่เงาทอง · อื่น ๆ = สีทึบ
export const GOLD = "gold";
export const GOLD_STOPS = ["#f3e6b2", "#c9ae67", "#f6ebc0", "#c4a55c"];
export const LETTERING_COLORS: { value: string; hex: string; th: string; en: string }[] = [
  { value: GOLD, hex: "#d9c17c", th: "ทอง", en: "Gold" }, { value: "#fff6e3", hex: "#fff6e3", th: "ครีม", en: "Cream" }, { value: "#c4161c", hex: "#c4161c", th: "แดง", en: "Red" }, { value: "#1a1412", hex: "#1a1412", th: "ดำ", en: "Black" },
];
export const cleanLetteringColor = (v: unknown): string => (v === GOLD ? GOLD : typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : GOLD);
export const colorHex = (v: string) => (v === GOLD ? "#d9c17c" : v);
/** พื้นลองวางที่ทำให้อ่านออก: ตัวอ่อน → ฉากแดง · ตัวเข้ม → ฉากครีม */
export function backdropFor(color: string): "red" | "cream" {
  const n = parseInt(colorHex(color).slice(1), 16), lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 120 ? "red" : "cream";
}

// ─── วัดและจัดบรรทัด ───
/** ขอบหมึกจริงของคำ (actualBoundingBox) ไม่ใช่ความสูงฟอนต์ — สระบน/ล่างของไทยจึงไม่ชนบรรทัดอื่น */
export type Ink = { l: number; r: number; u: number; d: number };
export type Line = { text: string; role: FontRoleKey; size: number; l: number; u: number; w: number; h: number; x: number; y: number; lean: number };
/** คำ 2 บรรทัด → ขนาดและตำแหน่ง (จุดกลางกรอบ = 0,0) · บรรทัดว่างถูกข้าม · ว่างหมด = [] */
export function layoutLettering(st: LetteringStyle, line1: string, line2: string, W: number, H: number, measure: (text: string, role: FontRoleKey, size: number) => Ink): { lines: Line[]; total: number } {
  const fit = (text: string, role: FontRoleKey, maxW: number, maxH: number, lean: number): Line => {
    const a = measure(text, role, 200), k = Math.min(maxW / Math.max(1, a.l + a.r), maxH / Math.max(1, a.u + a.d)), size = 200 * k, m = measure(text, role, size);
    return { text, role, size, l: m.l, u: m.u, w: m.l + m.r, h: m.u + m.d, x: 0, y: 0, lean };
  };
  const t1 = line1.trim(), t2 = line2.trim(), lines: Line[] = [];
  // บรรทัดเดียว = ใช้ฟอนต์ของบรรทัดแรก ได้กรอบสูงกว่า
  if (t1) lines.push(fit(t1, st.r1, W * (t2 ? st.w1 : 0.95), H * (t2 ? 0.44 : 0.7), 0));
  if (t2) lines.push(fit(t2, t1 ? st.r2 : st.r1, W * st.w2, H * (t1 ? 0.46 : 0.7), t1 ? st.lean2 : 0));
  // คำไทยบรรทัดล่างมีวรรณยุกต์ลอยขึ้นไป → ไม่ให้เกยบรรทัดบน
  const gap = (/[\u0E00-\u0E7F]/.test(lines[1]?.text ?? "") ? Math.max(st.gap, 0.025) : st.gap) * H, total = lines.reduce((s, l) => s + l.h + gap, -gap);
  let y = -total / 2;
  lines.forEach((l, i) => { l.x = st.split && lines.length > 1 ? (i ? W / 2 - l.w : -W / 2) : -l.w / 2; l.y = y; y += l.h + gap; });
  return { lines: lines.length ? lines : [], total: lines.length ? total : 0 };
}

// ─── รายการที่เก็บไว้ ───
export type Lettering = {
  id: string; kind: "typed" | "ai"; line1: string; line2: string; style_key: string | null; color: string | null; /** รูปประกอบ (ชื่อชุด หรือ pic:<รูปของทีม>) */ decor: string | null;
  r2_key: string; width: number; height: number; prompt: string | null;
  asset_id: string | null; checked_at: string | null; checked_by_name: string | null; created_by_name: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};
export const letteringWords = (x: Pick<Lettering, "line1" | "line2">) => [x.line1, x.line2].filter(Boolean).join(" ");
/** พร้อมหยิบไปใช้: พิมพ์เอง = ทันที · AI วาด = หลังคนตรวจคำสะกด */
export const isReady = (x: Pick<Lettering, "kind" | "checked_at" | "deleted_at">) => !x.deleted_at && (x.kind === "typed" || !!x.checked_at);
export type LetteringAction = "check" | "uncheck" | "restore" | "edit";
export function canLettering(x: Pick<Lettering, "kind" | "checked_at" | "deleted_at">, a: LetteringAction): boolean {
  if (a === "restore") return !!x.deleted_at;
  if (x.deleted_at) return false;
  if (a === "check") return x.kind === "ai" && !x.checked_at;
  if (a === "uncheck") return x.kind === "ai" && !!x.checked_at;
  // คำของรูป AI ที่ตรวจแล้วห้ามแก้ — ต้องยกเลิกการตรวจก่อน ไม่งั้นคำที่จดไม่ตรงกับที่ตรวจ
  return x.kind === "typed" || !x.checked_at;
}

const line = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, LINE_MAX) : "");
export type LetteringInput = { line1: string; line2: string; style_key: string; color: string; decor: string | null };
export function cleanLettering(body: Record<string, unknown>): { ok: true; input: LetteringInput } | { ok: false; error: string } {
  const line1 = line(body.line1), line2 = line(body.line2);
  if (!line1 && !line2) return { ok: false, error: tr("พิมพ์คำอย่างน้อย 1 บรรทัดก่อน", "Type at least 1 line first") };
  return { ok: true, input: { line1, line2, style_key: artStyle(body.style_key)?.key ?? letteringStyle(body.style_key).key, color: cleanLetteringColor(body.color), decor: cleanDecor(body.decor) } };
}
/** คำ + สไตล์ของรูปที่ AI วาด (สไตล์ชุดเดียวกับตัวหนังสือศิลป์ในโปรเจกต์) */
export function cleanHero(body: Record<string, unknown>): { ok: true; input: { line1: string; line2: string; style_key: string | null } } | { ok: false; error: string } {
  const line1 = line(body.line1), line2 = line(body.line2);
  if (!line1 && !line2) return { ok: false, error: tr("พิมพ์คำที่จะให้วาดก่อน", "Type the words to draw first") };
  return { ok: true, input: { line1, line2, style_key: typeStyle(typeof body.style_key === "string" ? body.style_key : null)?.key ?? null } };
}
/** ขนาดจริงของไฟล์ PNG (ไม่เชื่อค่าที่เบราว์เซอร์ส่งมา) · ไม่ใช่ PNG = null */
export function pngSize(b: Uint8Array): { w: number; h: number } | null {
  if (b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), w = v.getUint32(16), h = v.getUint32(20);
  return w > 0 && h > 0 && w <= 8000 && h <= 8000 ? { w, h } : null;
}

// ─── วางแทนหัวเรื่องในเทมเพลต Photoshop ───
/** ชั้นคำที่ถูกแทน (ซ่อน ไม่ลบ) */
export const isHeadText = (layerId: string) => /หัวเรื่อง|คำกลาง/.test(layerId);
export const hasHead = (texts: readonly { id: string }[]) => texts.some((x) => /หัวเรื่อง/.test(x.id));
type Box = [number, number, number, number];
/** กรอบของหัวเรื่องเดิม → กรอบที่ตัวหนังสือแต่งจะวาง · 2 บรรทัดชิดกัน = รวมกรอบ · ห่างกัน (คนละฝั่งรูป) = ใช้แถวบน กว้างเท่าบรรทัดที่กว้างสุด */
export function headBox(boxes: readonly Box[], H: number): Box | null {
  if (!boxes.length) return null;
  const s = [...boxes].sort((a, b) => a[1] - b[1]), x0 = Math.min(...s.map((b) => b[0])), x1 = Math.max(...s.map((b) => b[0] + b[2])), w = x1 - x0;
  let y0 = s[0][1], y1 = s[0][1] + s[0][3];
  for (const b of s.slice(1)) if (b[1] - y1 <= Math.max(b[3], y1 - y0) * 0.6) y1 = Math.max(y1, b[1] + b[3]);
  const far = s.some((b) => b[1] >= y1), want = far ? (y1 - y0) * 2.2 : Math.max(y1 - y0, w * 0.35);
  if (far) y0 = Math.max(H * 0.02, y1 - want);
  else { const c = (y0 + y1) / 2, h = Math.min(want, H * 0.96); y0 = Math.min(Math.max(H * 0.02, c - h / 2), H * 0.98 - h); y1 = y0 + h; }
  return [x0, y0, w, y1 - y0];
}
/** ขอบให้อ่านชัด: หนาเท่านี้ของด้านสั้นของแผ่น · เว็บกับ Photoshop ใช้เลขเดียวกัน */
export type Edge = "light" | "dark";
export const EDGE_SIZE = 0.007;
export const EDGE_COLORS: Record<Edge, string> = { light: "#fff6e3", dark: "#2a0d0d" };
/** ปรับจากหน้าเว็บ: size 30–400 % · x/y เลื่อน −100–100 % ของแผ่น · front = อยู่หน้ารูป · edge = ขอบให้อ่านชัด */
export type LetteringAdjust = { size: number; x: number; y: number; front: boolean; edge: Edge | null };
export const NO_ADJUST: LetteringAdjust = { size: 100, x: 0, y: 0, front: false, edge: null };
/** สัดส่วนของแผ่น 0–1 (ล้นขอบได้) — ใช้ตัวเลขชุดเดียวกันทั้งภาพตัวอย่างและ Photoshop */
export type Rect01 = { x: number; y: number; w: number; h: number };
export function letteringRect(box: Box, art: { width: number; height: number }, W: number, H: number, adj: LetteringAdjust): Rect01 {
  const k = Math.min(box[2] / art.width, box[3] / art.height) * (adj.size / 100), w = art.width * k, h = art.height * k;
  const mid = box[0] + box[2] / 2, left = mid < W * 0.4;   // หัวเรื่องเดิมอยู่ฝั่งซ้าย → ยึดขอบซ้าย ขยายแล้วไม่ล้นออกซ้าย
  const x = (left ? box[0] : mid - w / 2) + (adj.x / 100) * W, y = box[1] + box[3] / 2 - h / 2 + (adj.y / 100) * H, r = (v: number) => Math.round(v * 1e5) / 1e5;
  return { x: r(x / W), y: r(y / H), w: r(w / W), h: r(h / H) };
}
/** ที่เก็บในงาน Photoshop (สำเนา — ลบ/แก้ชุดในคลังทีหลัง งานที่ส่งไปแล้วไม่พัง) */
export type JobLettering = { id: string; key: string; label: string; width: number; height: number; adjust: LetteringAdjust; rect: Rect01; /** คำและสไตล์ของชุดที่พิมพ์เอง (lib/studio-type-art) */ type?: string };
const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
export function cleanAdjust(v: unknown): LetteringAdjust {
  const a = (v ?? {}) as Record<string, unknown>;
  return { size: Math.round(n(a.size, 30, 400, 100)), x: Math.round(n(a.x, -100, 100, 0) * 10) / 10, y: Math.round(n(a.y, -100, 100, 0) * 10) / 10, front: a.front === true, edge: a.edge === "light" || a.edge === "dark" ? a.edge : null };
}
/** ค่าที่หน้าเว็บส่งมากับงาน · null = ไม่ใช้ตัวหนังสือแต่ง · false = ข้อมูลผิด (ที่อยู่ไฟล์ไม่รับจากเบราว์เซอร์ — เซิร์ฟเวอร์หาจาก id เอง) */
export function cleanJobLettering(v: unknown): { id: string; adjust: LetteringAdjust; rect: Rect01 } | null | false {
  if (v == null) return null;
  const o = v as Record<string, unknown>, r = (o.rect ?? {}) as Record<string, unknown>;
  const ok = (["x", "y", "w", "h"] as const).every((k) => typeof r[k] === "number" && Number.isFinite(r[k] as number) && Math.abs(r[k] as number) <= 5);
  if (!isUuid(o.id) || !ok || !((r.w as number) > 0.005 && (r.h as number) > 0.005)) return false;
  return { id: o.id, adjust: cleanAdjust(o.adjust), rect: { x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number } };
}
export function jobLetteringFrom(v: unknown): JobLettering | null {
  const c = cleanJobLettering(v), o = v as Record<string, unknown> | null;
  return c && typeof o?.key === "string" && o.key.startsWith(LETTERING_R2_PREFIX) ? { ...c, key: o.key, label: String(o.label ?? ""), width: Number(o.width) || 1, height: Number(o.height) || 1, ...(typeof o.type === "string" ? { type: o.type.slice(0, 900) } : {}) } : null;
}

/** ต่อท้ายพร้อมป์: ขอ PNG พื้นใสจริงเป็นหลัก · พื้นเขียวเป็นทางสำรองที่หน้าเว็บตัดออกให้ */
export const GREEN_LINE = "Output a PNG file with a real transparent background (true alpha channel). Do not draw a checkerboard pattern and do not add a background color. Only if real transparency is impossible, use one perfectly flat pure green #00FF00 background with no shadow or glow on it and no green in the lettering.";
/** มุมเป็นสีเขียวจอไหม [r,g,b,a] */
export const isGreen = (p: ArrayLike<number>) => p[3] > 200 && p[1] > 140 && p[1] - Math.max(p[0], p[2]) > 80;
/** ตัดพื้นเขียวออก (แก้ในที่เดิม): ขอบนุ่มไล่ใสตามปริมาณเขียว และดึงสีเขียวที่เปื้อนขอบออก */
export function keyGreen(d: Uint8ClampedArray, bg: ArrayLike<number>) {
  const full = bg[1] - Math.max(bg[0], bg[2]);
  for (let i = 0; i < d.length; i += 4) {
    const over = d[i + 1] - Math.max(d[i], d[i + 2]);
    if (over <= 0) continue;
    const a = Math.min(1, Math.max(0, 1 - over / full - 0.1) / 0.88);
    if (a < 0.02) { d[i + 3] = 0; continue; }
    for (let k = 0; k < 3; k++) d[i + k] = (d[i + k] - (1 - a) * bg[k]) / a;
    // ขอบตัวทองมักเหลือเขียวจาง ๆ → กดเขียวลงต่ำกว่าสีที่แรงสุดเล็กน้อย
    const hi = Math.max(d[i], d[i + 2]); d[i + 1] = Math.min(d[i + 1], (hi * 3 + d[i] + d[i + 2]) / 5); d[i + 3] = d[i + 3] * a;
  }
}
