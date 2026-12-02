/**
 * วาด "ทรงจริง" ของชิ้นลงในกรอบที่ตัววางผ้าจัดไว้ (เจ้าของขอ 2026-12-01: ผังการวางโชว์ทรง สี่เหลี่ยม / ทรงจริง / ทั้งคู่)
 *   ตัววาง (packFabric) วางเป็นกรอบสี่เหลี่ยม → เอาเส้นรอบชิ้น (outline ซม. เริ่ม 0,0) ย่อ/ขยายให้พอดีกรอบ · ชิ้นที่หมุน 90° = หมุนทรงตาม
 * ใช้ที่: components/design-sheet-detail/fabric-layout-preview · lib/fabric-buy-print · lib/fabric-cut-sheet
 */
export type Pt = [number, number];
export type ShapeMode = "box" | "shape" | "both";
export const SHAPE_MODES: { key: ShapeMode; label: string }[] = [
  { key: "box", label: "สี่เหลี่ยม" }, { key: "shape", label: "ทรงจริง" }, { key: "both", label: "ทั้งคู่" },
];
export const parseShapeMode = (v: unknown): ShapeMode | null => (v === "box" || v === "shape" || v === "both" ? v : null);

const bbox = (pts: Pt[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, w: Math.max(1e-6, x1 - x0), h: Math.max(1e-6, y1 - y0) };
};

/** พื้นที่รูปหลายเหลี่ยม (ตร.ซม.) */
export function polyArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}

/** สัดส่วนเศษรอบทรงในกรอบ (0–1) — 0 = ทรงเต็มกรอบ */
export function outlineWaste(outline: Pt[]): number {
  if (outline.length < 3) return 0;
  const b = bbox(outline);
  return Math.max(0, 1 - polyArea(outline) / (b.w * b.h));
}

/** จุดของทรงบนกระดาน (ซม.) ให้พอดีกรอบ item · rotated = หมุน 90° */
export function placedOutline(outline: Pt[], it: { x: number; y: number; w: number; h: number; rotated?: boolean }): Pt[] {
  const b = bbox(outline);
  const norm = outline.map(([x, y]): Pt => [x - b.x0, y - b.y0]);
  const rot = !!it.rotated;
  const srcW = rot ? b.h : b.w, srcH = rot ? b.w : b.h;   // ขนาดหลังหมุน (ก่อนย่อ)
  const sx = it.w / srcW, sy = it.h / srcH;
  return norm.map(([x, y]): Pt => {
    const [rx, ry] = rot ? [y, b.w - x] : [x, y];
    return [it.x + rx * sx, it.y + ry * sy];
  });
}

/** ใบพิมพ์: กรอบ + ทรง ของชิ้น 1 ชิ้นตามวิธีแสดง (สตริง SVG · หน่วย ซม. ของ viewBox) */
export function pieceBoxSvg(it: { key: string; x: number; y: number; w: number; h: number; rotated?: boolean; pts?: Pt[] }, fill: string, stroke: string, sw: number, sh?: { outlines?: Record<string, Pt[]>; mode?: ShapeMode } | null): string {
  const ol = sh?.outlines?.[it.key];
  const mode = sh?.mode ?? "box";
  const shaped = mode !== "box" && ((!!ol && ol.length >= 3) || (it.pts?.length ?? 0) >= 3);
  const rect = `<rect x="${it.x.toFixed(2)}" y="${it.y.toFixed(2)}" width="${it.w.toFixed(2)}" height="${it.h.toFixed(2)}" fill="${shaped && mode === "shape" ? "none" : fill}"${shaped && mode === "both" ? ` fill-opacity="0.45"` : ""} stroke="${stroke}" stroke-width="${sw.toFixed(3)}"${shaped ? ` stroke-opacity="0.5"${mode === "shape" ? ` stroke-dasharray="${(sw * 4).toFixed(3)} ${(sw * 4).toFixed(3)}"` : ""}` : ""}/>`;
  if (!shaped) return rect;
  return rect + `<polygon points="${ptsAttr(it.pts && it.pts.length >= 3 ? it.pts : placedOutline(ol!, it))}" fill="${stroke}" fill-opacity="${mode === "both" ? 0.45 : 0.3}" stroke="${stroke}" stroke-width="${(sw * 1.4).toFixed(3)}"/>`;
}

export const ptsAttr = (pts: Pt[], d = 2) => pts.map(([x, y]) => `${x.toFixed(d)},${y.toFixed(d)}`).join(" ");
