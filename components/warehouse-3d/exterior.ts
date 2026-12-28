/**
 * 🏢 ตัวตึกจากข้างนอก + ของตกแต่งรอบตึก (หน้าสาขา · 2026-12-09 · เจ้าของเลือก หลังคาแบน + ข้อเสนอ 1-6) — pure ไม่มี three
 *
 * - ผนังแต่ละชั้น + ขอบแบ่งชั้น + ฐานตึก · ลายผนังตามวัสดุ (อิฐ = เส้นนอน · เมทัลชีท = ลอนตั้ง · กระจก = ผนังกระจก + เสาคั่น)
 * - หน้าต่าง/ประตูด้านนอก = อ่านจากโครงอาคารที่วางไว้ในชั้นนั้นจริง (erp_wh_floor_parts บนผนังรอบตึก) ตรงตำแหน่งเดียวกัน
 * - ชั้นที่ยังไม่วางหน้าต่าง/ประตูที่ผนังรอบตึกเลย + เปิดลายอัตโนมัติ → หน้าต่างเรียงทุก ~3.2 ม. (ชั้นล่างสุดมีประตูหน้ากลางด้านหน้า)
 * - หลังคา แบน (ขอบกันตก) / จั่ว (สันตามด้านยาว) / ฟันเลื่อย (ช่องแสงตั้งตรง) · ป้ายชื่อตึกบนผนังหน้า
 * - กลางคืน: ชั้นที่มีโคมเปิดอยู่ (ตามสวิตช์ในภาพจำลองของแต่ละคน) = หน้าต่างเรืองแสง · ชั้นที่ไม่มีไฟ = หน้าต่างมืด
 * ใช้โดย siteModel ใน models.ts เท่านั้น · ข้อมูลดีไซน์อ่านผ่าน buildingStyle() (lib/warehouse-layout)
 */
import type { StageBox, StageLabel, StagePlate, StagePrism } from "./engine";
import {
  buildingStyle, wallSegments, openingSeg, openingVert, isOpening, shade, floorHeight, floorBases, DECOR_DEF, WALL_T, partStyle,
  type WhBuilding, type WhFloor, type WhFloorPart, type WhDecor,
} from "@/lib/warehouse-layout";

export type ExtOut = { boxes: StageBox[]; plates: StagePlate[]; labels: StageLabel[]; prisms: StagePrism[] };
type Face = "n" | "s" | "e" | "w";
type Opening = { face: Face; a: number; len: number; sill: number; top: number; door: boolean; auto?: boolean; style?: string | null };

const GLASS_DAY = "#9FC7DE", GLASS_NIGHT = "#2E3B47", GLASS_LIT = "#FFD98A", DOOR_C = "#8B6B4A";
const BAND_H = 0.14;

/** หน้าต่าง/ประตูบนผนังรอบตึกของชั้นนี้ (ผนังภายในไม่นับ) */
export function perimeterOpenings(parts: WhFloorPart[], W: number, D: number, floorH: number): Opening[] {
  const segs = wallSegments(parts, W, D);
  const out: Opening[] = [];
  for (const p of parts) {
    if (!isOpening(p.kind) || p.kind === "gap") continue;   // ช่องโล่ง = ไม่วาดบนผนังนอก
    const s = openingSeg(p, segs);
    if (!s?.side) continue;
    const v = openingVert(p);
    const horiz = s.side === "n" || s.side === "s";
    out.push({ face: s.side, a: horiz ? p.pos_x : p.pos_y, len: horiz ? p.width : p.depth, sill: v.sill, top: Math.min(v.top, floorH - 0.25), door: p.kind === "door", style: partStyle(p) });
  }
  return out;
}

/** ประตู/หน้าต่างบนผนังพิเศษที่วางแทนผนังรอบตึก (เช่น ประตูกระจกหน้าร้าน) */
function openingsOnOutWalls(parts: WhFloorPart[], W: number, D: number, floorH: number): Opening[] {
  const segs = wallSegments(parts, W, D);
  return parts.flatMap((p) => {
    if (!isOpening(p.kind) || p.kind === "gap" || openingSeg(p, segs)?.side) return [];
    const face = edgeFace(p, W, D); if (!face) return [];
    const v = openingVert(p), horiz = face === "n" || face === "s";
    return [{ face, a: horiz ? p.pos_x : p.pos_y, len: horiz ? p.width : p.depth, sill: v.sill, top: Math.min(v.top, floorH - 0.25), door: p.kind === "door", style: partStyle(p) }];
  });
}
/** ช่องโล่งบนผนังรอบตึกของชั้นนี้ (ยางลบผนัง) → ด้าน → ช่วง [a0,a1] (เรียง · รวมช่วงที่ต่อกัน) */
export function perimeterGaps(parts: WhFloorPart[], W: number, D: number): Record<Face, [number, number][]> {
  const segs = wallSegments(parts, W, D);
  const out: Record<Face, [number, number][]> = { n: [], s: [], e: [], w: [] };
  for (const p of parts) {
    if (p.kind !== "gap") continue;
    const s = openingSeg(p, segs);
    if (!s?.side) continue;
    const horiz = s.side === "n" || s.side === "s", L = horiz ? W : D;
    const a0 = Math.max(0, horiz ? p.pos_x : p.pos_y), a1 = Math.min(L, a0 + (horiz ? p.width : p.depth));
    if (a1 - a0 > 0.05) out[s.side].push([a0, a1]);
  }
  for (const f of Object.keys(out) as Face[]) {
    const g = out[f].sort((x, y) => x[0] - y[0]), m: [number, number][] = [];
    for (const r of g) { const last = m[m.length - 1]; if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]); else m.push([r[0], r[1]]); }
    out[f] = m;
  }
  return out;
}
const OUT_WALL_H = 2.8, HALF_H = 1.1;
/** ชิ้นนี้อยู่บนแนวผนังรอบตึกด้านไหน (ผนังพิเศษที่วาดทับช่องโล่ง) · ไม่ใช่ = null */
function edgeFace(p: WhFloorPart, W: number, D: number): Face | null {
  const e = 0.02;
  if (p.width >= p.depth) return p.pos_y + p.depth <= WALL_T + e && p.pos_y < e ? "n" : p.pos_y >= D - e ? "s" : null;
  return p.pos_x + p.width <= WALL_T + e && p.pos_x < e ? "w" : p.pos_x >= W - e ? "e" : null;
}
/** ผนังพิเศษ (กระจก/ครึ่งตัว/รั้ว/ทึบ) ที่วางแทนผนังรอบตึกที่ลบไป → เห็นจากข้างนอกด้วย */
export function perimeterWalls(parts: WhFloorPart[], W: number, D: number): { face: Face; a: number; len: number; style: string | null }[] {
  const gaps = perimeterGaps(parts, W, D), out: { face: Face; a: number; len: number; style: string | null }[] = [];
  for (const p of parts) {
    const face = p.kind === "wall" ? edgeFace(p, W, D) : null; if (!face) continue;
    const horiz = face === "n" || face === "s", a0 = horiz ? p.pos_x : p.pos_y, a1 = a0 + (horiz ? p.width : p.depth);
    for (const [g0, g1] of gaps[face]) { const s = Math.max(a0, g0), e = Math.min(a1, g1); if (e - s > 0.05) out.push({ face, a: s, len: e - s, style: partStyle(p) }); }
  }
  return out;
}
/** ดาดฟ้าเปิดโล่ง: ลบผนังรอบตึกครบทั้ง 4 ด้าน และวาดขอบ/ผนังแทนไว้ (ใช้กับชั้นบนสุดเท่านั้น) */
export function isOpenDeck(parts: WhFloorPart[], W: number, D: number): boolean {
  const g = perimeterGaps(parts, W, D);
  return (["n", "s", "e", "w"] as Face[]).every((f) => !solidSpans(f === "n" || f === "s" ? W : D, g[f]).length) && parts.some((p) => p.kind === "wall" && partStyle(p) === "half" && edgeFace(p, W, D));
}
/** ช่วงผนังทึบของด้านยาว L หลังหักช่องโล่ง (สั้นกว่า 5 ซม. ไม่วาด) */
export function solidSpans(L: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let a = 0;
  for (const [g0, g1] of gaps) { if (g0 - a > 0.05) out.push([a, g0]); a = Math.max(a, g1); }
  if (L - a > 0.05) out.push([a, L]);
  return out;
}

/** ลายหน้าต่างอัตโนมัติ: ทุกด้าน ~3.2 ม./บาน · ชั้นล่างสุด = ประตูหน้ากลางด้านหน้า (s) แล้วเว้นหน้าต่างตรงนั้น */
export function autoOpenings(W: number, D: number, floorH: number, ground: boolean): Opening[] {
  const out: Opening[] = [];
  const door = ground ? { a: W / 2 - 1.1, len: 2.2 } : null;
  if (door && W >= 3) out.push({ face: "s", a: door.a, len: door.len, sill: 0, top: Math.min(2.1, floorH - 0.6), door: true, auto: true });
  const sill = 0.9, top = Math.min(2.0, floorH - 0.6);
  for (const face of ["n", "s", "e", "w"] as Face[]) {
    const L = face === "n" || face === "s" ? W : D;
    const n = Math.max(1, Math.floor(L / 3.2)), step = L / n, len = Math.min(1.4, step * 0.55);
    for (let k = 0; k < n; k++) {
      const a = step * k + (step - len) / 2;
      if (door && face === "s" && a < door.a + door.len + 0.3 && a + len > door.a - 0.3) continue;
      out.push({ face, a, len, sill, top, door: false, auto: true });
    }
  }
  return out;
}

/** กล่องแปะผนังด้าน face (off = ยื่นออกนอกผนัง · thick = ความหนา) */
function faceBox(b: WhBuilding, face: Face, a: number, len: number, z: number, h: number, thick: number, off: number, color: string, extra: Partial<StageBox> = {}): StageBox {
  const { pos_x: x, pos_y: y, width: W, depth: D } = b;
  const base = { z, h, color, edges: false, ...extra };
  if (face === "n") return { x: x + a, y: y - off - thick, w: len, d: thick, ...base };
  if (face === "s") return { x: x + a, y: y + D + off, w: len, d: thick, ...base };
  if (face === "w") return { x: x - off - thick, y: y + a, w: thick, d: len, ...base };
  return { x: x + W + off, y: y + a, w: thick, d: len, ...base };
}

export type ExtOpts = {
  /** ตึกที่เลือก (โหมดจัดผัง) */ sel: boolean;
  editable: boolean;
  night: boolean;
  /** ชั้นที่ไฟเปิดอยู่ (กลางคืน = หน้าต่างเรืองแสง) */ lit: Set<string>;
  /** ข้อเสนอ 6: ชั้นที่กำลังเปิดดูข้างใน (index) → ชั้นนี้ไม่วาดผนัง (ข้างในวาดแทน) · ชั้นบนยกขึ้น lift ม. และโปร่ง */
  peek?: { index: number; lift: number } | null;
};

/** ตึก 1 หลัง (ทุกชั้น + หลังคา + ป้าย) · คืนความสูงรวม (ม.) */
export function drawBuildingExterior(b: WhBuilding, floors: WhFloor[], partsOf: (floorId: string) => WhFloorPart[], o: ExtOpts, out: ExtOut): number {
  const st = buildingStyle(b);
  const bases = floorBases(floors), W = b.width, D = b.depth;
  const n = Math.max(floors.length, 1);
  const dragId = o.editable ? b.id : undefined;
  const wallC = o.night ? shade(st.wall, -0.45) : st.wall;
  const band = shade(st.wall, o.night ? -0.6 : -0.25);
  const frame = o.night ? shade(st.frame, -0.3) : st.frame;
  const glassWall = st.material === "glass";
  const peek = o.peek ?? null;
  let topZ = 0;
  const topParts = floors.length > 1 ? partsOf(floors[floors.length - 1].id) : [];
  const deck = topParts.length > 0 && isOpenDeck(topParts, W, D);   // ชั้นบนสุดเป็นดาดฟ้า = ไม่มีผนังเต็ม/หลังคา
  // ฐานตึก
  out.boxes.push({ x: b.pos_x - 0.1, y: b.pos_y - 0.1, z: 0, w: W + 0.2, d: D + 0.2, h: 0.18, color: shade(st.wall, o.night ? -0.65 : -0.35), edges: false, pick: `b:${b.id}`, dragId });
  for (let i = 0; i < n; i++) {
    const f = floors[i], FH = floorHeight(f), base = bases[i] ?? 0;   // สูงตามชั้นจริง
    if (peek && i === peek.index) { topZ = base + FH; continue; }
    const lifted = peek && i > peek.index;
    const z = base + (lifted ? peek!.lift : 0);
    const op = lifted ? 0.35 : 1;
    const pick = f ? `bf:${f.id}` : `b:${b.id}`;
    const lit = !!f && o.night && o.lit.has(f.id);
    const parts = f ? partsOf(f.id) : [];
    const isDeck = deck && i === n - 1;
    // ผนังรอบตึกที่ลบในหน้าชั้น (ยางลบ = ช่องโล่ง) → ด้านนอกเปิดโล่งตรงนั้นด้วย · ไม่มีช่อง = ก้อนทึบแบบเดิม
    const gaps = perimeterGaps(parts, W, D);
    const faces: [Face, number][] = [["n", W], ["s", W], ["w", D], ["e", D]];
    const spans = new Map(faces.map(([face, L]) => [face, solidSpans(L, gaps[face])]));
    const open = faces.some(([face]) => gaps[face].length > 0);
    const wallFill = glassWall ? (lit ? shade(GLASS_LIT, -0.1) : o.night ? GLASS_NIGHT : wallC) : wallC, wallOp = glassWall ? Math.min(op, 0.9) : op;
    if (!open) {
      // ผนังทั้งชั้น (ก้อนเดียว · กดแล้วรู้ว่าชั้นไหน)
      out.boxes.push({ x: b.pos_x, y: b.pos_y, z, w: W, d: D, h: FH, color: wallFill, opacity: wallOp, glow: glassWall && lit, edges: false, pick, dragId });
    } else {
      // พื้นชั้น + ผนังทึบเฉพาะช่วงที่ไม่ได้ลบ (เพดาน = ขอบแบ่งชั้นด้านล่าง)
      out.boxes.push({ x: b.pos_x, y: b.pos_y, z, w: W, d: D, h: 0.12, color: shade(st.wall, o.night ? -0.6 : -0.3), opacity: op, edges: false, pick, dragId });
      for (const [face] of faces) for (const [s0, s1] of spans.get(face)!) out.boxes.push(faceBox(b, face, s0, s1 - s0, z, FH, WALL_T, -WALL_T, wallFill, { opacity: wallOp, glow: glassWall && lit, pick, dragId }));
    }
    // ผนังพิเศษที่วางแทนผนังรอบตึก (กระจกหน้าร้าน · ขอบกันตก) — เห็นจากข้างนอกตามจริง
    const FHW = isDeck ? OUT_WALL_H : FH - BAND_H;
    const outWall = (box: (z0: number, h: number, color: string, x: Partial<StageBox>) => StageBox, style: string | null) => {
      const base = { opacity: op, pick, dragId }, glass = { opacity: Math.min(op, 0.6), glow: lit, pick, dragId }, gc = lit ? GLASS_LIT : o.night ? GLASS_NIGHT : GLASS_DAY;
      if (style === "glass") out.boxes.push(box(0, FHW, gc, glass));
      else if (style === "half") out.boxes.push(box(0, HALF_H, wallC, base));
      else if (style === "fence") out.boxes.push(box(0, FHW, frame, { ...base, opacity: Math.min(op, 0.35) }));
      else if (style === "half_glass" || style === "smart") out.boxes.push(box(0, HALF_H, wallC, base), box(HALF_H, FHW - HALF_H, gc, glass));
      else out.boxes.push(box(0, FHW, wallC, base));
    };
    for (const w of perimeterWalls(parts, W, D)) outWall((z0, h, color, x) => faceBox(b, w.face, w.a, w.len, z + z0, h, WALL_T, -WALL_T, color, x), w.style);
    if (isDeck) {
      // ห้องบันไดบนดาดฟ้า: ผนังข้างใน + ประตู เห็นจากข้างนอก (ไม่มีหลังคาคลุมทั้งชั้น)
      for (const p of parts) {
        if (edgeFace(p, W, D)) continue;
        if (p.kind === "wall") outWall((z0, h, color, x) => ({ x: b.pos_x + p.pos_x, y: b.pos_y + p.pos_y, z: z + z0, w: p.width, d: p.depth, h, color, edges: false, ...x }), partStyle(p));
        else if (p.kind === "door") out.boxes.push({ x: b.pos_x + p.pos_x - (p.width < p.depth ? 0.03 : 0), y: b.pos_y + p.pos_y - (p.width < p.depth ? 0 : 0.03), z, w: p.width + (p.width < p.depth ? 0.06 : 0), d: p.depth + (p.width < p.depth ? 0 : 0.06), h: openingVert(p).top, color: "#8E8C85", opacity: op, edges: false, pick, dragId });
      }
    }
    // ทาสีผนังด้านนอกตึก (รอบ 4b · ข้อเสนอ 2): ต่อชั้น ต่อด้าน · สองสี = แบ่งที่ความสูง sh ของชั้นนั้น
    if (f?.wall_paint && !glassWall) for (const [face] of faces) {
      const sp = f.wall_paint[face]?.o;
      if (!sp) continue;
      const bands: [number, number, string][] = sp.c2 && sp.sh != null ? [[0, Math.min(FH, sp.sh), sp.c2], [Math.min(FH, sp.sh), FH - BAND_H, sp.c]] : [[0, FH - BAND_H, sp.c]];
      for (const [z0, z1, c] of bands) if (z1 - z0 > 0.01) for (const [s0, s1] of spans.get(face)!)
        out.boxes.push(faceBox(b, face, s0, s1 - s0, z + z0, z1 - z0, 0.01, 0.002, o.night ? shade(c, -0.45) : c, { opacity: op, pick, dragId, ...(sp.f ? { tex: sp.f } : {}) }));
    }
    if (isDeck) { topZ = z; continue; }   // ดาดฟ้า: ไม่มีขอบเพดาน/หน้าต่าง
    // ขอบแบ่งชั้น
    out.boxes.push({ x: b.pos_x - 0.08, y: b.pos_y - 0.08, z: z + FH - BAND_H, w: W + 0.16, d: D + 0.16, h: BAND_H, color: band, opacity: op, edges: false, pick, dragId });
    if (lifted) { topZ = z + FH; continue; }
    // ลายผนังตามวัสดุ (เฉพาะช่วงผนังทึบ)
    const inSpan = (face: Face, a0: number, a1: number) => spans.get(face)!.some(([s0, s1]) => a0 >= s0 - 1e-6 && a1 <= s1 + 1e-6);
    if (st.material === "brick") {
      for (const [face] of faces) for (const [s0, s1] of spans.get(face)!) for (let lz = 0.45; lz < FH - BAND_H - 0.1; lz += 0.45) out.boxes.push(faceBox(b, face, s0, s1 - s0, z + lz, 0.025, 0.012, 0, shade(wallC, -0.18), { pick, dragId }));
    } else if (st.material === "metal") {
      for (const [face, L] of faces) for (let a = 0.4; a < L - 0.1; a += 0.8) if (inSpan(face, a - 0.03, a + 0.03)) out.boxes.push(faceBox(b, face, a - 0.03, 0.06, z, FH - BAND_H, 0.035, 0, shade(wallC, -0.12), { pick, dragId }));
    } else if (glassWall) {
      for (const [face, L] of faces) for (let a = 0; a <= L + 1e-6; a += Math.max(1.2, L / Math.max(1, Math.round(L / 1.5)))) { const c = Math.min(a, L); if (inSpan(face, c, c)) out.boxes.push(faceBox(b, face, c - 0.04, 0.08, z, FH - BAND_H, 0.05, 0, frame, { pick, dragId })); }
    }
    // หน้าต่าง/ประตู: ของจริงในชั้นนี้ → ไม่มีเลย + เปิดลายอัตโนมัติ = ลายอัตโนมัติ (ไม่วางบนช่วงที่ลบผนัง)
    let ops = [...perimeterOpenings(parts, W, D, FH), ...openingsOnOutWalls(parts, W, D, FH)];
    if (!ops.length && st.autoWindows) ops = autoOpenings(W, D, FH, i === 0).filter((w) => inSpan(w.face, w.a, w.a + w.len));
    for (const w of ops) {
      if (glassWall && !w.door) continue;   // ผนังกระจกทั้งด้านอยู่แล้ว
      const h = w.top - w.sill;
      if (h <= 0.1 || w.len <= 0.1) continue;
      out.boxes.push(faceBox(b, w.face, w.a - 0.06, w.len + 0.12, z + w.sill - (w.door ? 0 : 0.06), h + (w.door ? 0.06 : 0.12), 0.04, 0, frame, { pick, dragId }));
      if (w.door) {
        // แบบประตู (2026-12-10): ม้วนเหล็ก = ลอนแนวนอน · กระจก = ใส · เหล็ก = เทา · บานเปิด = ไม้
        // รอบ 4: หนีไฟ = แดง · ช่องโล่ง = มืด (มองเข้าไปข้างใน)
        const dc = w.style === "glass" ? (o.night ? GLASS_NIGHT : GLASS_DAY) : w.style === "roller" || w.style === "steel_hinged" || w.style === "steel_sliding" ? "#8E8C85" : w.style === "fire" ? "#B91C1C" : w.style === "open" ? "#2C2C2A" : DOOR_C;
        out.boxes.push(faceBox(b, w.face, w.a, w.len, z + w.sill, h, 0.04, 0.03, o.night ? shade(dc, -0.4) : dc, { pick, dragId }));
        if (w.style === "roller") for (let k = 0.3; k < h - 0.1; k += 0.3) out.boxes.push(faceBox(b, w.face, w.a, w.len, z + w.sill + k, 0.025, 0.02, 0.07, frame, { pick, dragId }));
        else if (w.len > 1.6) out.boxes.push(faceBox(b, w.face, w.a + w.len / 2 - 0.02, 0.04, z, h, 0.02, 0.07, frame, { pick, dragId }));
      } else {
        out.boxes.push(faceBox(b, w.face, w.a, w.len, z + w.sill, h, 0.03, 0.04, lit ? GLASS_LIT : o.night ? GLASS_NIGHT : GLASS_DAY, { pick, dragId, glow: lit }));
        if (w.len > 1.6) out.boxes.push(faceBox(b, w.face, w.a + w.len / 2 - 0.025, 0.05, z + w.sill, h, 0.02, 0.07, frame, { pick, dragId }));
      }
    }
    topZ = z + FH;
  }
  // หลังคา (ยกตามชั้นบนสุดถ้ากำลังเปิดดูข้างใน)
  const T = topZ, roofOp = peek && peek.index < n - 1 ? 0.35 : peek ? 0.2 : 1;
  const roofC = o.night ? shade(st.roofColor, -0.45) : st.roofColor;
  const rp = `b:${b.id}`;
  let roofH = 0.5;
  if (deck) roofH = HALF_H;   // ดาดฟ้า: ขอบกันตกมาจากผนังครึ่งตัวที่วางในชั้น
  else if (st.roof === "flat") {
    out.plates.push({ x: b.pos_x, y: b.pos_y, z: T + 0.005, w: W, d: D, color: roofC, opacity: roofOp, pick: rp, dragId });
    const pc = shade(wallC, -0.12), t = 0.18, ph = 0.5;
    for (const r of [{ x: 0, y: 0, w: W, d: t }, { x: 0, y: D - t, w: W, d: t }, { x: 0, y: 0, w: t, d: D }, { x: W - t, y: 0, w: t, d: D }])
      out.boxes.push({ x: b.pos_x + r.x, y: b.pos_y + r.y, z: T, w: r.w, d: r.d, h: ph, color: pc, opacity: roofOp, edges: false, pick: rp, dragId });
  } else if (st.roof === "gable") {
    const axis = D >= W ? "y" : "x", span = axis === "y" ? W : D;
    roofH = Math.min(3, Math.max(0.8, span * 0.28));
    out.prisms.push({ x: b.pos_x, y: b.pos_y, z: T, w: W, d: D, h: roofH * 0.97, axis, peak: 0.5, color: wallC, opacity: roofOp, pick: rp, dragId });
    out.prisms.push({ x: b.pos_x - 0.35, y: b.pos_y - 0.35, z: T + 0.02, w: W + 0.7, d: D + 0.7, h: roofH + 0.1, axis, peak: 0.5, color: roofC, opacity: roofOp, pick: rp, dragId });
  } else {
    // ฟันเลื่อย: สันขวางด้านยาว ซ้ำทุก ~3.5 ม. · ด้านตั้งตรงเป็นช่องแสง
    const along = D >= W ? "y" : "x", L = along === "y" ? D : W, cross = along === "y" ? W : D;
    const k = Math.max(1, Math.round(L / 3.5)), tl = L / k;
    roofH = Math.min(1.6, Math.max(0.6, tl * 0.35));
    out.plates.push({ x: b.pos_x, y: b.pos_y, z: T + 0.005, w: W, d: D, color: shade(roofC, -0.1), opacity: roofOp, pick: rp, dragId });
    const topLit = o.night && floors.length > 0 && o.lit.has(floors[floors.length - 1].id);
    for (let i = 0; i < k; i++) {
      const a = i * tl;
      out.prisms.push(along === "y"
        ? { x: b.pos_x, y: b.pos_y + a, z: T, w: W, d: tl, h: roofH, axis: "x", peak: 0, color: roofC, opacity: roofOp, pick: rp, dragId }
        : { x: b.pos_x + a, y: b.pos_y, z: T, w: tl, d: D, h: roofH, axis: "y", peak: 0, color: roofC, opacity: roofOp, pick: rp, dragId });
      const g = { z: T + 0.12, h: roofH * 0.78, color: topLit ? GLASS_LIT : o.night ? GLASS_NIGHT : GLASS_DAY, opacity: roofOp, glow: topLit, edges: false, pick: rp, dragId };
      out.boxes.push(along === "y" ? { x: b.pos_x + 0.2, y: b.pos_y + a - 0.02, w: cross - 0.4, d: 0.04, ...g } : { x: b.pos_x + a - 0.02, y: b.pos_y + 0.2, w: 0.04, d: cross - 0.4, ...g });
    }
  }
  // ป้ายชื่อตึกบนผนังหน้า (หลังคาแบน = บนขอบกันตก · แบบอื่น = ชั้นบนสุดใต้ขอบหลังคา) · ชั้นบนสุดกำลังถูกเปิดดู = ไม่วาด
  if (st.sign && !(peek && peek.index >= n - 1)) {
    const sw = Math.min(W * 0.7, Math.max(2, b.name.length * 0.32 + 1)), sz = deck || st.roof === "flat" ? T + 0.03 : T - BAND_H - 0.55;
    out.boxes.push(faceBox(b, "s", W / 2 - sw / 2, sw, sz, 0.45, 0.06, 0.03, "#2C2C2A", { pick: rp, dragId, opacity: roofOp }));
    out.labels.push({ text: b.name, x: b.pos_x + W / 2, y: b.pos_y + D + 0.3, z: sz + 0.23, size: 0.55, color: "#F1EFE8", bg: "none" });
  }
  if (o.sel) out.boxes.push({ x: b.pos_x - 0.15, y: b.pos_y - 0.15, z: 0, w: W + 0.3, d: D + 0.3, h: T + roofH, color: "#000000", opacity: 0, outline: "sel", dragId });
  return T + roofH;
}

/** ของตกแต่ง 1 ชิ้น (ต้นไม้ · พุ่มไม้ · รถ · ที่จอด · ถนน) · pick d:<id> */
export function drawDecor(dc: WhDecor, o: { sel: boolean; editable: boolean; night: boolean }, out: ExtOut) {
  const def = DECOR_DEF[dc.kind];
  const pick = `d:${dc.id}`, dragId = o.editable ? dc.id : undefined;
  const base = dc.color ?? def.color;
  const c = (hex: string) => (o.night ? shade(hex, -0.45) : hex);
  const B = (x: number, y: number, z: number, w: number, d: number, h: number, color: string, extra: Partial<StageBox> = {}) =>
    out.boxes.push({ x: dc.x + x, y: dc.y + y, z, w, d, h, color: c(color), edges: false, pick, dragId, ...extra });
  const { w, d } = dc;
  if (dc.kind === "tree") {
    const s = Math.min(w, d);
    B(w / 2 - s * 0.08, d / 2 - s * 0.08, 0, s * 0.16, s * 0.16, 1.1, "#854F0B");
    B(w * 0.05, d * 0.05, 1.0, w * 0.9, d * 0.9, 1.3, base);
    B(w * 0.2, d * 0.2, 2.3, w * 0.6, d * 0.6, 0.8, shade(base, 0.15));
  } else if (dc.kind === "bush") {
    B(0, 0, 0, w, d, 0.7, base);
  } else if (dc.kind === "car") {
    const long = d >= w;
    B(0, 0, 0.25, w, d, 0.65, base);
    if (long) B(w * 0.08, d * 0.28, 0.9, w * 0.84, d * 0.45, 0.5, "#B5D4F4"); else B(w * 0.28, d * 0.08, 0.9, w * 0.45, d * 0.84, 0.5, "#B5D4F4");
    const t = 0.25;
    for (const [x, y] of long ? [[-0.04, d * 0.15], [w - t + 0.04, d * 0.15], [-0.04, d * 0.75], [w - t + 0.04, d * 0.75]] : [[w * 0.15, -0.04], [w * 0.15, d - t + 0.04], [w * 0.75, -0.04], [w * 0.75, d - t + 0.04]])
      B(x, y, 0, long ? t : 0.55, long ? 0.55 : t, 0.5, "#2C2C2A");
  } else if (dc.kind === "parking") {
    out.plates.push({ x: dc.x, y: dc.y, z: 0.006, w, d, color: c(shade(base, 0.35)), pick, dragId });
    const long = d >= w, t = 0.1;
    if (long) { B(0, 0, 0, t, d, 0.012, "#FFFFFF"); B(w - t, 0, 0, t, d, 0.012, "#FFFFFF"); } else { B(0, 0, 0, w, t, 0.012, "#FFFFFF"); B(0, d - t, 0, w, t, 0.012, "#FFFFFF"); }
  } else {
    out.plates.push({ x: dc.x, y: dc.y, z: 0.004, w, d, color: c(base), pick, dragId });
    const long = d >= w, L = long ? d : w;
    for (let a = 0.5; a + 1.5 <= L - 0.3; a += 3) {
      if (long) B(w / 2 - 0.06, a, 0, 0.12, 1.5, 0.012, "#F1EFE8"); else B(a, d / 2 - 0.06, 0, 1.5, 0.12, 0.012, "#F1EFE8");
    }
  }
  if (o.sel) out.boxes.push({ x: dc.x - 0.05, y: dc.y - 0.05, z: 0, w: w + 0.1, d: d + 0.1, h: dc.kind === "tree" ? 3.2 : dc.kind === "car" ? 1.5 : 0.1, color: "#000000", opacity: 0, outline: "sel", dragId });
}
