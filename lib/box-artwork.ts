/**
 * 🎨 Box Studio — ลายบนกล่อง (สูตรล้วน ไม่มีหน้าจอ · ใช้ได้ทั้งเบราว์เซอร์/เซิร์ฟเวอร์/เทสต์)
 *
 *   เก็บใน doc.artwork (ไม่มีตารางใหม่) · ลายผูกกับ "แผง" ด้วย key `${รหัสชิ้น}:${รหัสแผง}` เช่น "body:front"
 *   ตำแหน่งชิ้นลาย (รูป/ข้อความ/QR) เก็บเป็น มม. จากกึ่งกลางแผง ใน "กรอบตั้งตรง" ของแผงนั้น
 *     → แก้ขนาดกล่องแล้วลายยังอยู่กลางแผง · ข้อความหันถูกทิศเมื่อพับเสร็จ (หมุนให้เองจากผลพับ 3D)
 *   มุมมองลาย = "มองจากด้านพิมพ์" (ด้านนอกกล่อง) — ถ้าแบบคลี่บนจอเป็นด้านใน จะกลับซ้าย-ขวาให้อัตโนมัติ (printFace)
 *   เส้นนำ: ขอบเผื่อตัดตก (bleed) ขยายเฉพาะขอบที่เป็นเส้นตัด · ระยะปลอดภัย (safe) หดเข้าทุกขอบรวมเส้นพับ
 *   ตรวจ: ชิ้นล้นเขตปลอดภัย · รูปความละเอียดต่ำเมื่อพิมพ์ขนาดจริง · QR/บาร์โค้ดเล็กเกินสแกน
 *
 *   ใช้ที่: lib/box-studio.ts (cleanDoc) · app/misc/box-studio/artwork-*.tsx · lib/box-artwork-render.ts · lib/box-artwork-pdf.ts
 *   เทสต์: lib/__tests__/box-artwork.test.ts · คู่มือ: docs/box-studio.md (หัวข้อ "ใส่ลาย")
 */
import type { Part, Panel, Pt } from "@/lib/box-studio";

export type Vec3 = [number, number, number];
export type ArtItemBase = {
  id: string;
  /** กึ่งกลางชิ้น (มม.) จากกึ่งกลางแผง ในกรอบตั้งตรง · y ลงล่าง */
  x: number; y: number;
  /** กว้าง/สูงของกรอบชิ้น (มม.) */
  w: number; h: number;
  /** หมุนตามเข็ม (องศา) */
  rot: number;
};
export type ArtImage = ArtItemBase & { kind: "image"; key: string; opacity: number };
export type ArtText = ArtItemBase & { kind: "text"; text: string; font: string; color: string; bold: boolean; align: "left" | "center" | "right" };
export type ArtCode = ArtItemBase & { kind: "code"; format: "qr" | "code128"; value: string; color: string; skuCode?: string | null };
export type ArtItem = ArtImage | ArtText | ArtCode;
export type PanelArt = { bg: string | null; items: ArtItem[] };
export type SheetArt = { key: string; fit: "cover" | "contain"; opacity: number };
export type BoxArtwork = {
  v: 1;
  panels: Record<string, PanelArt>;
  /** ลายพื้นผืนเดียวคลุมทั้งแผ่น (ใต้สีพื้น/ชิ้นของแต่ละแผง) */
  sheet: SheetArt | null;
  /** ขอบเผื่อตัดตก / ระยะปลอดภัย (มม.) */
  bleed: number; safe: number;
};

export const DEFAULT_BLEED = 3;
export const DEFAULT_SAFE = 4;
export const MIN_PRINT_DPI = 150;
export const GOOD_PRINT_DPI = 300;
export const MIN_QR_MM = 15;
export const MIN_BARCODE_MODULE_MM = 0.25;
/** บรรทัดข้อความ = ขนาดตัวอักษร × ค่านี้ */
export const TEXT_LINE = 1.25;

export const ART_FONTS: { value: string; label: string; family: string; google?: boolean }[] = [
  { value: "Sarabun", label: "Sarabun", family: "Sarabun", google: true },
  { value: "Kanit", label: "Kanit", family: "Kanit", google: true },
  { value: "Prompt", label: "Prompt", family: "Prompt", google: true },
  { value: "Mitr", label: "Mitr", family: "Mitr", google: true },
  { value: "Noto Sans Thai", label: "Noto Sans Thai", family: "Noto Sans Thai", google: true },
  { value: "Chakra Petch", label: "Chakra Petch", family: "Chakra Petch", google: true },
  { value: "Bai Jamjuree", label: "Bai Jamjuree", family: "Bai Jamjuree", google: true },
];
export const ART_SWATCHES = ["#ffffff", "#f8f1e4", "#fde68a", "#fecaca", "#bbf7d0", "#bfdbfe", "#ddd6fe", "#1f2937", "#b91c1c", "#1d4ed8"];

export const emptyArtwork = (): BoxArtwork => ({ v: 1, panels: {}, sheet: null, bleed: DEFAULT_BLEED, safe: DEFAULT_SAFE });
export const artKey = (partCode: string, panelId: string) => `${partCode}:${panelId}`;
export const hasArtwork = (a: BoxArtwork | null | undefined) =>
  !!a && (!!a.sheet || Object.values(a.panels).some((p) => p.bg || p.items.length));
export const newArtId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ─── ทำความสะอาดข้อมูล (นำเข้า / API) ───
const num = (v: unknown, d: number, min = -1e5, max = 1e5) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const COLOR = /^#[0-9a-f]{6}$/i;
const color = (v: unknown, d: string) => (typeof v === "string" && COLOR.test(v) ? v.toLowerCase() : d);
const KEY_RE = /^[\w-]{1,40}:[\w-]{1,40}$/;

function cleanItem(raw: unknown): ArtItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const base: ArtItemBase = {
    id: str(r.id, 40) || newArtId(),
    x: num(r.x, 0), y: num(r.y, 0), w: num(r.w, 20, 0.5, 5000), h: num(r.h, 20, 0.5, 5000),
    rot: ((num(r.rot, 0) % 360) + 360) % 360,
  };
  if (r.kind === "image") {
    const key = str(r.key, 400).trim();
    if (!key) return null;
    return { ...base, kind: "image", key, opacity: num(r.opacity, 1, 0.05, 1) };
  }
  if (r.kind === "text") {
    const text = str(r.text, 500);
    if (!text.trim()) return null;
    const align = r.align === "left" || r.align === "right" ? r.align : "center";
    return { ...base, kind: "text", text, font: str(r.font, 60) || "Sarabun", color: color(r.color, "#1f2937"), bold: r.bold === true, align };
  }
  if (r.kind === "code") {
    const value = str(r.value, 300).trim();
    if (!value) return null;
    return { ...base, kind: "code", format: r.format === "code128" ? "code128" : "qr", value, color: color(r.color, "#000000"), skuCode: str(r.skuCode, 80) || null };
  }
  return null;
}

/** ลายจาก JSON → ข้อมูลที่ถูกต้อง (ทิ้งชิ้นที่เสีย · จำกัดจำนวน) · ไม่มีลาย = undefined (ไม่เก็บคีย์ว่าง) */
export function cleanArtwork(raw: unknown): BoxArtwork | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out = emptyArtwork();
  out.bleed = num(r.bleed, DEFAULT_BLEED, 0, 10);
  out.safe = num(r.safe, DEFAULT_SAFE, 0, 30);
  const panels = (r.panels && typeof r.panels === "object" ? r.panels : {}) as Record<string, unknown>;
  for (const k of Object.keys(panels).slice(0, 80)) {
    if (!KEY_RE.test(k)) continue;
    const p = panels[k] as Record<string, unknown> | null;
    if (!p || typeof p !== "object") continue;
    const items = (Array.isArray(p.items) ? p.items : []).slice(0, 60).map(cleanItem).filter((x): x is ArtItem => !!x);
    const bg = p.bg == null || p.bg === "" ? null : color(p.bg, "");
    if (!items.length && !bg) continue;
    out.panels[k] = { bg: bg || null, items };
  }
  const s = r.sheet as Record<string, unknown> | null | undefined;
  if (s && typeof s === "object" && str(s.key, 400).trim()) {
    out.sheet = { key: str(s.key, 400).trim(), fit: s.fit === "contain" ? "contain" : "cover", opacity: num(s.opacity, 1, 0.05, 1) };
  }
  return hasArtwork(out) || out.bleed !== DEFAULT_BLEED || out.safe !== DEFAULT_SAFE ? out : undefined;
}

/** สรุปความต่างของลาย (ลง audit) — ไม่ต่าง = [] */
export function artworkDiffText(a: BoxArtwork | undefined, b: BoxArtwork | undefined): string[] {
  const out: string[] = [];
  const ap = a?.panels ?? {}, bp = b?.panels ?? {};
  const keys = new Set([...Object.keys(ap), ...Object.keys(bp)]);
  for (const k of keys) {
    const x = ap[k], y = bp[k];
    if (JSON.stringify(x ?? null) === JSON.stringify(y ?? null)) continue;
    const name = k.split(":")[1];
    if (!y) out.push(`ลบลายด้าน ${name}`);
    else if (!x) out.push(`ใส่ลายด้าน ${name} (${y.items.length} ชิ้น)`);
    else out.push(`แก้ลายด้าน ${name} (${x.items.length} → ${y.items.length} ชิ้น)`);
  }
  if (JSON.stringify(a?.sheet ?? null) !== JSON.stringify(b?.sheet ?? null)) out.push(b?.sheet ? "ใส่/เปลี่ยนลายพื้นทั้งแผ่น" : "เอาลายพื้นทั้งแผ่นออก");
  if ((a?.bleed ?? DEFAULT_BLEED) !== (b?.bleed ?? DEFAULT_BLEED) || (a?.safe ?? DEFAULT_SAFE) !== (b?.safe ?? DEFAULT_SAFE)) out.push(`ขอบตัดตก/ระยะปลอดภัย ${b?.bleed ?? DEFAULT_BLEED}/${b?.safe ?? DEFAULT_SAFE} มม.`);
  return out;
}

// ─── เรขาคณิต ───
export function bounds(pts: Pt[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
export function polyArea(pts: Pt[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; }
  return s / 2;
}
export function pointInPoly([x, y]: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p); }
  if (out.length > 1) { const a = out[0], b = out[out.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) out.pop(); }
  return out;
}

/**
 * เลื่อนขอบรูปหลายเหลี่ยม: ขอบที่ i (จุด i → i+1) ออกนอกระยะ dist[i] (ลบ = หดเข้า) · มุมต่อกันแบบแหลม (miter จำกัด 4 เท่า)
 */
export function offsetPolygon(poly: Pt[], dist: number[] | number): Pt[] {
  const pts = dedupe(poly);
  const n = pts.length;
  if (n < 3) return pts;
  const ccw = polyArea(pts) > 0;   // y ลงล่าง: พื้นที่บวก = ตามเข็มบนจอ
  const d = (i: number) => (typeof dist === "number" ? dist : dist[i] ?? 0);
  // เส้นของขอบที่เลื่อนแล้ว: จุด + ทิศ
  const lines = pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    // ตั้งฉากชี้ออกนอก
    const nx = ccw ? dy / len : -dy / len, ny = ccw ? -dx / len : dx / len;
    return { p: [a[0] + nx * d(i), a[1] + ny * d(i)] as Pt, dir: [dx / len, dy / len] as Pt, n: [nx, ny] as Pt };
  });
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const L1 = lines[(i - 1 + n) % n], L2 = lines[i];
    const cross = L1.dir[0] * L2.dir[1] - L1.dir[1] * L2.dir[0];
    const corner = pts[i];
    if (Math.abs(cross) < 1e-9) { out.push([corner[0] + L2.n[0] * d(i), corner[1] + L2.n[1] * d(i)]); continue; }
    const t = ((L2.p[0] - L1.p[0]) * L2.dir[1] - (L2.p[1] - L1.p[1]) * L2.dir[0]) / cross;
    let q: Pt = [L1.p[0] + L1.dir[0] * t, L1.p[1] + L1.dir[1] * t];
    const maxD = Math.max(Math.abs(d((i - 1 + n) % n)), Math.abs(d(i))) * 4;
    const far = Math.hypot(q[0] - corner[0], q[1] - corner[1]);
    if (maxD > 0 && far > maxD) q = [corner[0] + ((q[0] - corner[0]) * maxD) / far, corner[1] + ((q[1] - corner[1]) * maxD) / far];
    out.push(q);
  }
  return out;
}

/** ขอบ a→b ทับเส้นพับไหม (อยู่บนเส้นเดียวกันและอยู่ในช่วง) */
function onSegment(p: Pt, a: Pt, b: Pt, tol = 0.05) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy || 1;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  if (t < -tol / Math.sqrt(len2) || t > 1 + tol / Math.sqrt(len2)) return false;
  const qx = a[0] + t * dx, qy = a[1] + t * dy;
  return Math.hypot(p[0] - qx, p[1] - qy) <= tol;
}
export function edgeIsCrease(a: Pt, b: Pt, part: Part) {
  return part.creases.some((c) => onSegment(a, c.a, c.b) && onSegment(b, c.a, c.b));
}
const samePoly = (p: Pt[], q: Pt[]) => p.length === q.length && p.every(([x, y], i) => Math.abs(x - q[i][0]) < 1e-6 && Math.abs(y - q[i][1]) < 1e-6);
/** แผงที่เป็นปีกกาว (ซ่อนในกล่อง) — ไม่ให้ใส่ลาย */
export const isGluePanel = (part: Part, pn: Panel) => part.glue.some((gp) => samePoly(gp, pn.poly));

// ─── ทิศแผง ───
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** ตำแหน่ง 3D ตอนพับเสร็จของจุดบนกระดาษ (null = แบบนี้ยังไม่มีข้อมูลพับ) */
export type FoldFn = (panelId: string, pt: Pt) => Vec3 | null;

type PanelFrameBasis = { c: Pt; ex: Vec3; ey: Vec3; c3: Vec3 };
function basis(pn: Panel, fold: FoldFn): PanelFrameBasis | null {
  const b = bounds(pn.poly);
  const c: Pt = [b.cx, b.cy];
  const c3 = fold(pn.id, c), x3 = fold(pn.id, [c[0] + 10, c[1]]), y3 = fold(pn.id, [c[0], c[1] + 10]);
  if (!c3 || !x3 || !y3) return null;
  return { c, c3, ex: norm3(sub(x3, c3)), ey: norm3(sub(y3, c3)) };
}

/**
 * ด้านพิมพ์ของชิ้น: "top" = ด้านที่เห็นบนจอแบบคลี่ · "bottom" = ด้านหลังกระดาษ (ต้องกลับซ้าย-ขวาตอนใส่ลาย)
 * ตัดสินจากแผงส่วนใหญ่ (ถ่วงตามพื้นที่): ผิวด้านหลังกระดาษหันออกนอกกล่องไหม · boxCenter = กึ่งกลางกล่อง (ชิ้นเสริมแผ่นเดียวต้องส่ง)
 *   voters = นับเฉพาะแผงเหล่านี้ (ชิ้นที่พับครอบขอบ เช่น ขานอก/ขาใน หันคนละทาง → ให้ขานอกตัดสิน)
 */
export function printFace(part: Part, fold: FoldFn | null, boxCenter?: Vec3, voters?: string[]): "top" | "bottom" {
  if (!fold) return "top";
  const panels = part.panels.filter((pn) => !isGluePanel(part, pn) && (!voters || voters.includes(pn.id)));
  const bs = panels.map((pn) => ({ pn, b: basis(pn, fold) })).filter((x): x is { pn: Panel; b: PanelFrameBasis } => !!x.b);
  if (!bs.length || (bs.length < 2 && !boxCenter)) return "top";
  const center: Vec3 = boxCenter ? [...boxCenter] : [0, 0, 0];
  if (!boxCenter) for (const { b } of bs) { center[0] += b.c3[0] / bs.length; center[1] += b.c3[1] / bs.length; center[2] += b.c3[2] / bs.length; }
  let vote = 0;
  for (const { pn, b } of bs) {
    const bottomNormal = cross3(b.ex, b.ey);   // ตอนราบ = (0,−1,0) = ผิวล่างของกระดาษ
    const out = dot3(bottomNormal, sub(b.c3, center));
    vote += Math.sign(out) * Math.abs(polyArea(pn.poly));
  }
  return vote > 0 ? "bottom" : "top";
}

/**
 * มุมหมุนให้ลาย "ตั้งตรงเมื่อพับเสร็จ" (0/90/180/270 ตามเข็ม บนมุมมองด้านพิมพ์)
 *   ผนังตั้ง → หัวลายชี้ขึ้นฟ้า · แผงนอน (ฐาน/ฝา) → หัวลายชี้ไปด้านหลังกล่อง (อ่านจากด้านหน้า)
 *   ไม่มีข้อมูลพับ → หัวลายชี้ออกจากเส้นพับที่ต่อกับแผงแม่
 */
export function uprightRotation(part: Part, pn: Panel, fold: FoldFn | null, mirrored: boolean): 0 | 90 | 180 | 270 {
  const opts = [0, 90, 180, 270] as const;
  const screenUp = (r: number): Pt => { const a = (r * Math.PI) / 180; return [Math.sin(a), -Math.cos(a)]; };
  const toPaper = ([sx, sy]: Pt): Pt => [mirrored ? -sx : sx, sy];
  const b = fold ? basis(pn, fold) : null;
  if (b) {
    const n = norm3(cross3(b.ex, b.ey));
    const vertical = Math.abs(n[1]) < 0.6;
    let best: 0 | 90 | 180 | 270 = 0, bestS = -Infinity;
    for (const r of opts) {
      const [px, py] = toPaper(screenUp(r));
      const up3: Vec3 = [b.ex[0] * px + b.ey[0] * py, b.ex[1] * px + b.ey[1] * py, b.ex[2] * px + b.ey[2] * py];
      const s = vertical ? up3[1] : -up3[2];
      if (s > bestS + 1e-6) { bestS = s; best = r; }
    }
    return best;
  }
  const c = part.creases.find((x) => x.panels[1] === pn.id);
  if (!c) return 0;
  const pb = bounds(pn.poly);
  const mid: Pt = [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
  const away: Pt = [pb.cx - mid[0], pb.cy - mid[1]];
  let best: 0 | 90 | 180 | 270 = 0, bestS = -Infinity;
  for (const r of opts) { const [px, py] = toPaper(screenUp(r)); const s = px * away[0] + py * away[1]; if (s > bestS) { bestS = s; best = r; } }
  return best;
}

// ─── แผงสำหรับใส่ลาย (พิกัดมุมมองด้านพิมพ์) ───
export type ArtPanel = {
  key: string; partCode: string; id: string; th: string; en: string;
  /** รูปแผง/ขอบเผื่อตัดตก/ระยะปลอดภัย ในพิกัดมุมมองด้านพิมพ์ (มม. · ระบบเดียวกับแบบคลี่ แต่อาจกลับซ้าย-ขวา) */
  poly: Pt[]; bleedPoly: Pt[]; safePoly: Pt[];
  /** ช่องเจาะในแผง (หน้าต่าง · รูหูหิ้ว) = เส้นตัด ลายตรงนั้นหายไป */
  holes: Pt[][];
  /** กึ่งกลางกรอบตั้งตรง + มุมหมุน + ขนาดกรอบ (กว้าง/สูง ตามทิศตั้งตรง) */
  cx: number; cy: number; rot: 0 | 90 | 180 | 270; frameW: number; frameH: number;
};
export type ArtSheet = {
  partCode: string; th: string; en: string; mirrored: boolean;
  /** แกนกลับซ้าย-ขวา: x' = mirrorAxis − x */
  mirrorAxis: number;
  outline: Pt[]; bleedOutline: Pt[];
  /** ช่องเจาะทั้งหมดในชิ้น (เส้นตัดเพิ่ม) */
  holes: Pt[][];
  creases: [Pt, Pt][];
  panels: ArtPanel[];
  bbox: ReturnType<typeof bounds>;
};

export function buildArtSheet(part: Part, fold: FoldFn | null, art: Pick<BoxArtwork, "bleed" | "safe">, boxCenter?: Vec3, voters?: string[]): ArtSheet {
  const ob = bounds(part.outline);
  const mirrored = printFace(part, fold, boxCenter, voters) === "bottom";
  const axis = ob.minX + ob.maxX;
  const M = (p: Pt): Pt => (mirrored ? [axis - p[0], p[1]] : p);
  const MP = (pts: Pt[]) => (mirrored ? pts.map(M).reverse() : pts);
  const panels: ArtPanel[] = [];
  for (const pn of part.panels) {
    if (isGluePanel(part, pn)) continue;
    const pts = dedupe(pn.poly);
    const dists = pts.map((a, i) => (edgeIsCrease(a, pts[(i + 1) % pts.length], part) ? 0 : art.bleed));
    const bleedPaper = offsetPolygon(pts, dists);
    const safePaper = offsetPolygon(pts, -art.safe);
    const poly = MP(pts);
    const rot = uprightRotation(part, pn, fold, mirrored);
    const b = bounds(poly);
    const swap = rot === 90 || rot === 270;
    panels.push({
      key: artKey(part.code, pn.id), partCode: part.code, id: pn.id, th: pn.th, en: pn.en,
      poly, bleedPoly: MP(bleedPaper), safePoly: MP(safePaper), holes: (pn.holes ?? []).map(MP),
      cx: b.cx, cy: b.cy, rot, frameW: swap ? b.h : b.w, frameH: swap ? b.w : b.h,
    });
  }
  const outline = MP(dedupe(part.outline));
  return {
    partCode: part.code, th: part.th, en: part.en, mirrored, mirrorAxis: axis, outline, bleedOutline: offsetPolygon(outline, art.bleed), holes: panels.flatMap((p) => p.holes),
    creases: part.creases.map((c) => [M(c.a), M(c.b)] as [Pt, Pt]), panels, bbox: ob,
  };
}

/** ชิ้นที่ใส่ลายได้ — ตอนนี้ตัวกล่อง (ชิ้นที่มีเส้นพับ) · ชิ้นแบนเล็ก ๆ (ราง/แผ่นกั้น/ชิ้นเสริม) ไม่ใส่ */
/** แผ่นนี้มีลายไหม (ลายพื้นทั้งแผ่น หรือด้านใดด้านหนึ่งมีสีพื้น/ชิ้น) */
export const sheetHasArt = (s: { partCode: string }, art: BoxArtwork | undefined) =>
  !!art && (!!art.sheet || Object.entries(art.panels).some(([k, p]) => k.startsWith(s.partCode + ":") && (!!p.bg || p.items.length > 0)));
export const printableParts = (parts: Part[]) => parts.filter((p) => p.creases.length > 0 && p.panels.length > 1);
/** ชิ้นที่ใส่ลายได้เมื่อแปะทับ (ไม่มีเส้นพับ) ต้องระบุเองในจุดต่อของแบบกล่อง */

// ─── แปลงพิกัดชิ้นลาย ───
const rotPt = ([x, y]: Pt, deg: number): Pt => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
/** กรอบตั้งตรง → มุมมองด้านพิมพ์ */
export const frameToSheet = (pn: ArtPanel, p: Pt): Pt => { const [x, y] = rotPt(p, pn.rot); return [pn.cx + x, pn.cy + y]; };
/** มุมมองด้านพิมพ์ → กรอบตั้งตรง */
export const sheetToFrame = (pn: ArtPanel, p: Pt): Pt => rotPt([p[0] - pn.cx, p[1] - pn.cy], -pn.rot);
/** ตำแหน่ง/มุมรวมของชิ้นบนมุมมองด้านพิมพ์ */
export function itemPlacement(pn: ArtPanel, it: ArtItemBase) {
  const [x, y] = frameToSheet(pn, [it.x, it.y]);
  return { x, y, rot: (pn.rot + it.rot) % 360 };
}
/** มุมทั้ง 4 ของชิ้น (มุมมองด้านพิมพ์) */
export function itemCorners(pn: ArtPanel, it: ArtItemBase): Pt[] {
  const hw = it.w / 2, hh = it.h / 2;
  return ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as Pt[]).map((p) => { const q = rotPt(p, it.rot); return frameToSheet(pn, [it.x + q[0], it.y + q[1]]); });
}

/** ขนาดเริ่มต้นของชิ้นใหม่: ไม่เกิน 60% ของกรอบ */
export function defaultItemSize(pn: ArtPanel, aspect: number, frac = 0.6): { w: number; h: number } {
  const maxW = Math.max(5, pn.frameW * frac), maxH = Math.max(5, pn.frameH * frac);
  let w = maxW, h = w / (aspect || 1);
  if (h > maxH) { h = maxH; w = h * (aspect || 1); }
  return { w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 };
}
export const textLines = (s: string) => s.split(/\r?\n/);
/** ขนาดตัวอักษร (มม.) จากความสูงกรอบข้อความ */
export const textFontMm = (it: Pick<ArtText, "h" | "text">) => it.h / (Math.max(1, textLines(it.text).length) * TEXT_LINE);

// ─── ดูดเข้าแนว (ข้อเสนอ 1) ───
export type SnapGuide = { axis: "x" | "y"; at: number };
/** ดูดกึ่งกลางชิ้นเข้ากึ่งกลางแผง และขอบชิ้นเข้าขอบเขตปลอดภัย (ในกรอบตั้งตรง) */
export function snapItem(pn: ArtPanel, it: ArtItemBase, safe: number, tol: number): { x: number; y: number; guides: SnapGuide[] } {
  const guides: SnapGuide[] = [];
  const ext = Math.abs(Math.cos((it.rot * Math.PI) / 180)), exs = Math.abs(Math.sin((it.rot * Math.PI) / 180));
  const bw = it.w * ext + it.h * exs, bh = it.w * exs + it.h * ext;   // กรอบครอบหลังหมุน
  const sx = pn.frameW / 2 - safe, sy = pn.frameH / 2 - safe;
  const pick = (v: number, half: number, lim: number, axis: "x" | "y") => {
    const cands: { at: number; v: number }[] = [{ at: 0, v: 0 }, { at: -lim, v: -lim + half }, { at: lim, v: lim - half }];
    let best: { at: number; v: number } | null = null, bd = tol;
    for (const c of cands) { const d = Math.abs(v - c.v); if (d <= bd) { bd = d; best = c; } }
    if (best) { guides.push({ axis, at: best.at }); return best.v; }
    return v;
  };
  return { x: pick(it.x, bw / 2, sx, "x"), y: pick(it.y, bh / 2, sy, "y"), guides };
}

// ─── ตรวจลาย (ข้อเสนอ 1 + 2) ───
export type ArtIssue = { level: "warning" | "error"; panelKey: string; itemId?: string; th: string; en: string };
/** ขนาดรูปจริง (px) ต่อ r2 key — ยังไม่รู้ = ไม่ตรวจความละเอียด */
export type ImageSizes = Record<string, { w: number; h: number } | undefined>;

export const itemLabel = (it: ArtItem) =>
  it.kind === "text" ? `"${it.text.replace(/\s+/g, " ").slice(0, 18)}"` : it.kind === "code" ? (it.format === "qr" ? "QR" : "Barcode") : "รูป";

export function imageDpi(it: Pick<ArtImage, "w" | "h">, px: { w: number; h: number }) {
  return Math.min(px.w / (it.w / 25.4), px.h / (it.h / 25.4));
}

export function checkArtwork(art: BoxArtwork | undefined, sheets: ArtSheet[], sizes: ImageSizes = {}): ArtIssue[] {
  if (!art) return [];
  const out: ArtIssue[] = [];
  const byKey = new Map(sheets.flatMap((s) => s.panels.map((p) => [p.key, p] as const)));
  for (const [key, pa] of Object.entries(art.panels)) {
    const pn = byKey.get(key);
    const pname = (k: "th" | "en") => (pn ? pn[k] : key.split(":")[1]);
    if (!pn) { if (pa.items.length || pa.bg) out.push({ level: "warning", panelKey: key, th: `แบบกล่องนี้ไม่มีด้าน "${pname("th")}" แล้ว — ลายของด้านนี้จะไม่ถูกพิมพ์`, en: `This box no longer has panel "${pname("en")}" — its artwork won't print` }); continue; }
    for (const it of pa.items) {
      const label = itemLabel(it);
      const corners = itemCorners(pn, it);
      const inHole = it.kind !== "image" && pn.holes.some((h) => [...corners, frameToSheet(pn, [it.x, it.y])].some((c) => pointInPoly(c, h)));
      if (inHole) {
        out.push({ level: "warning", panelKey: key, itemId: it.id, th: `${label} ที่${pname("th")} ทับช่องเจาะ (หน้าต่าง/รู) — ส่วนนั้นจะถูกตัดออก`, en: `${label} on ${pname("en")} overlaps a cut-out — that part will be cut away` });
      } else if (it.kind !== "image" && corners.some((c) => !pointInPoly(c, pn.safePoly))) {
        out.push({ level: "warning", panelKey: key, itemId: it.id, th: `${label} ที่${pname("th")} ล้นเขตปลอดภัย — อาจโดนมีดตัดหรือพับทับ`, en: `${label} on ${pname("en")} crosses the safe area — may be cut or folded` });
      } else if (it.kind === "image" && corners.every((c) => !pointInPoly(c, pn.bleedPoly))) {
        out.push({ level: "warning", panelKey: key, itemId: it.id, th: `รูปที่${pname("th")} อยู่นอกแผงทั้งรูป — จะไม่ถูกพิมพ์`, en: `Image on ${pname("en")} is fully outside the panel — won't print` });
      }
      if (it.kind === "image") {
        const px = sizes[it.key];
        if (px) {
          const dpi = imageDpi(it, px);
          if (dpi < MIN_PRINT_DPI) out.push({ level: "warning", panelKey: key, itemId: it.id, th: `รูปที่${pname("th")} ละเอียด ${Math.round(dpi)} dpi เมื่อพิมพ์ขนาดจริง (ควร ≥ ${MIN_PRINT_DPI}, ดี ${GOOD_PRINT_DPI}) — ย่อรูปหรือใช้ไฟล์ใหญ่ขึ้น`, en: `Image on ${pname("en")} prints at ${Math.round(dpi)} dpi (need ≥ ${MIN_PRINT_DPI}, ideal ${GOOD_PRINT_DPI})` });
        }
      }
      if (it.kind === "code") {
        if (it.format === "qr" && Math.min(it.w, it.h) < MIN_QR_MM) out.push({ level: "warning", panelKey: key, itemId: it.id, th: `QR ที่${pname("th")} เล็กกว่า ${MIN_QR_MM} มม. — มือถืออาจสแกนไม่ติด`, en: `QR on ${pname("en")} is under ${MIN_QR_MM} mm — phones may not scan it` });
        if (it.format === "code128") {
          const modules = 11 * (it.value.length + 3) + 2 + 20;   // ประมาณ Code128 (+ ขอบว่าง)
          if (it.w / modules < MIN_BARCODE_MODULE_MM) out.push({ level: "warning", panelKey: key, itemId: it.id, th: `บาร์โค้ดที่${pname("th")} แคบเกิน (เส้นเล็กกว่า ${MIN_BARCODE_MODULE_MM} มม.) — ขยายให้กว้าง ≥ ${Math.ceil(modules * MIN_BARCODE_MODULE_MM)} มม.`, en: `Barcode on ${pname("en")} is too narrow — make it ≥ ${Math.ceil(modules * MIN_BARCODE_MODULE_MM)} mm wide` });
        }
      }
    }
  }
  return out;
}

// ─── ใช้ลายซ้ำกับหลายด้าน ───
/** คัดลอกลาย (สีพื้น + ชิ้น) ไปด้านอื่น · ชิ้นที่ใหญ่กว่ากรอบปลายทางย่อลงให้พอดีทั้งชุด · id ใหม่ทุกชิ้น */
export function copyPanelArt(art: BoxArtwork, from: ArtPanel, to: ArtPanel[]): BoxArtwork {
  const src = art.panels[from.key];
  if (!src) return art;
  const panels = { ...art.panels };
  for (const dst of to) {
    if (dst.key === from.key) continue;
    let k = 1;
    for (const it of src.items) {
      const ext = Math.abs(Math.cos((it.rot * Math.PI) / 180)), exs = Math.abs(Math.sin((it.rot * Math.PI) / 180));
      const bw = it.w * ext + it.h * exs, bh = it.w * exs + it.h * ext;
      const needX = (Math.abs(it.x) + bw / 2) / (dst.frameW / 2), needY = (Math.abs(it.y) + bh / 2) / (dst.frameH / 2);
      k = Math.min(k, 1 / Math.max(needX, needY, 1e-9));
    }
    k = Math.min(1, k);
    const r = (v: number) => Math.round(v * k * 100) / 100;
    panels[dst.key] = { bg: src.bg, items: src.items.map((it) => ({ ...it, id: newArtId(), x: r(it.x), y: r(it.y), w: r(it.w), h: r(it.h) })) };
  }
  return { ...art, panels };
}
