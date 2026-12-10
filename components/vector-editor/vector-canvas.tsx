"use client";
/**
 * Vector Editor — ผ้าใบ (เซสชัน 2 · สเปก 2 · 4 · 22.4 · 22.5 · 22.6)
 *   วาดด้วย Canvas2D จากฉาก (lib/vector-editor/scene) · ระหว่างซูม/เลื่อน = ขยับ "ภาพถ่ายผ้าใบ" ด้วย CSS transform (การ์ดจอทำ ลื่นเสมอ)
 *   หยุด ~120 ms ค่อยวาดเต็มใหม่ (แบ่งวาดทีละช่วงต่อเฟรม — ไฟล์ใหญ่บนเครื่องอ่อนไม่ค้าง) แล้วสลับภาพ
 *   ลากชิ้น = ถ่ายภาพเฉพาะชิ้นที่ลากครั้งเดียว แล้วขยับภาพนั้น (ไม่วาดเส้นใหม่ทุกเฟรม) · ปล่อยเมาส์ = 1 คำสั่ง Undo
 *   เมาส์: ลูกกลิ้ง = ซูมที่ตำแหน่งเมาส์ (สลับเป็น "เลื่อน" ได้ · ทัชแพด 2 นิ้ว = เลื่อน · ถ่าง = ซูม) · ปุ่มกลาง/Space ค้าง/เครื่องมือมือ = เลื่อน
 *          เลือก (V ทั้งกลุ่ม · A ชิ้นในกลุ่ม) · Shift+คลิก เพิ่ม/เอาออก · ลากกรอบเลือก · Alt+คลิก เลือกชิ้นที่ถูกบัง
 *          ดับเบิลคลิกกลุ่ม = เข้าไปแก้ในกลุ่ม (ชิ้นอื่นจาง) · Esc ระหว่างลาก = ยกเลิก · Shift ระหว่างลาก = ล็อกแนว 0/45/90°
 *          ซูม (Z): คลิก = เข้า · Alt+คลิก = ออก · ลากกรอบ = ซูมตรงนั้น · วัดระยะ (I): ลากเส้นโชว์ระยะเป็นมม.
 *   มือถือ: นิ้วเดียวลากที่ว่าง = เลื่อน · แตะ = เลือก · ลากชิ้นที่เลือกอยู่ = ย้าย · สองนิ้ว = ถ่างซูม/เลื่อน
 *   ใช้ wheelAction ของชุดกระดานกลาง (components/board-kit) ตอนตั้ง "ลูกกลิ้ง = เลื่อน"
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx · app/design/vector/bench (ชุดวัดความลื่น)
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { wheelAction, isTypingTarget } from "@/lib/board-kit";
import { apply, boxEmpty, inv, matScale, mul, type Box, type Mat } from "@/lib/vector-editor/geometry";
import { polygonPoints, rotateAt, scaleAt } from "@/lib/vector-editor/scene-edit";
import { MM_PER, lenShort, unitLabel, type DocUnit } from "@/lib/vector-editor/units";
import { pointGrid, rulerStep, snapMove, snapPoints, snapTargets, type PointGrid, type SnapGuide, type SnapTargets } from "@/lib/vector-editor/snap";
import { imagePixelAt, pixelHex } from "@/lib/vector-editor/eyedrop";
import { artboardLabel, unionBoards } from "@/lib/vector-editor/artboards";
import { hitTest, marqueeHits, renderItems, type View, type VectorScene } from "@/lib/vector-editor/scene";
import { cloneSubs, node as pnode, reverseSub, transformSubs, type PNode, type SubPath } from "@/lib/vector-editor/path-model";

export type CanvasTool = "select" | "direct" | "hand" | "zoom" | "measure" | DrawShape | "eyedropper" | "text" | "pen" | "anchor" | "scissors" | "knife" | "shapeBuilder" | "artboard";
/** เส้นที่กำลังแก้จุด (เซสชัน 6a): พิกัดในชิ้น + เมทริกซ์ ชิ้น → เอกสาร */
export type PathEdit = { vid: string; subs: SubPath[]; m: Mat };
const NODE_TOOLS = new Set<CanvasTool>(["direct", "anchor", "scissors", "pen"]);
/** เครื่องมือวาดรูปทรง (เซสชัน 3a) */
export type DrawShape = "rect" | "ellipse" | "line" | "polygon";
const isDrawTool = (t: CanvasTool): t is DrawShape => t === "rect" || t === "ellipse" || t === "line" || t === "polygon";

/** จุดเริ่ม/จุดปลายที่ลาก (px จอ) → กรอบ/เส้นจริงหลังกด Shift (จัตุรัส/วงกลม · เส้น 45°) และ Alt (วาดจากกลาง) */
export function constrainDraw(shape: DrawShape, x: number, y: number, cx: number, cy: number, shift: boolean, alt: boolean): { a: { x: number; y: number }; b: { x: number; y: number } } {
  let dx = cx - x, dy = cy - y;
  if (shape === "polygon") return { a: { x, y }, b: { x: cx, y: cy } };
  if (shape === "line") {
    if (shift) { const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const len = Math.hypot(dx, dy); dx = Math.cos(ang) * len; dy = Math.sin(ang) * len; }
    return alt ? { a: { x: x - dx, y: y - dy }, b: { x: x + dx, y: y + dy } } : { a: { x, y }, b: { x: x + dx, y: y + dy } };
  }
  if (shift) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  return alt ? { a: { x: x - dx, y: y - dy }, b: { x: x + dx, y: y + dy } } : { a: { x, y }, b: { x: x + dx, y: y + dy } };
}
export type WheelMode = "zoom" | "pan";
export type Guides = { x: number[]; y: number[] };
/** จุดยึดของทุกชิ้นที่มองเห็น (ไม่เกิน 60,000 จุด) + มุม/กลางหน้า — เป้าดูดติดจุด */
function anchorTargets(sc: VectorScene, keep: (it: VectorScene["items"][number]) => boolean): number[] {
  const out: number[] = [], pg = sc.page;
  out.push(pg[0], pg[1], pg[2], pg[1], pg[2], pg[3], pg[0], pg[3], (pg[0] + pg[2]) / 2, (pg[1] + pg[3]) / 2);
  for (const it of sc.items) { if (out.length >= 120000) break; if (!it.hidden && keep(it)) sc.anchorsOf(it, out, 120000); }
  return out;
}
const RULER = 18;
/** จุดจับอาร์ตบอร์ด: (0=ซ้าย/บน · 1=กลาง · 2=ขวา/ล่าง) */
const AB_HANDLES: [number, number][] = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
export const ZOOM_MIN_PCT = 1;
export const ZOOM_MAX_PCT = 6400;
const SETTLE_MS = 120;
const FRAME_BUDGET_MS = 10;
const SEL = "#2B55C8";

export type CanvasApi = {
  fit: () => void;
  actual: () => void;
  zoomBy: (f: number, at?: { x: number; y: number }) => void;
  zoomToPct: (pct: number) => void;
  fitBox: (box: Box) => void;
  panBy: (dx: number, dy: number) => void;
  getView: () => View;
  /** % ซูม (100% = ขนาดจริงโดยประมาณ 96 จุดต่อนิ้ว) */
  zoomPct: () => number;
  /** สำหรับชุดวัดความลื่น */
  bench: {
    lastRenderMs: () => number;
    whenSettled: () => Promise<number>;
    dragStart: (vids: string[]) => number;
    dragTo: (dxPx: number, dyPx: number) => void;
    dragCancel: () => void;
  };
};

type Props = {
  scene: VectorScene | null;
  /** เปลี่ยนเมื่อฉากถูกแก้ (scene.rev) → วาดใหม่ */
  rev: number;
  selection: string[];
  hover?: string | null;
  tool: CanvasTool;
  isolate: string | null;
  wheelMode: WheelMode;
  /** ดูดติด / Smart Guides ตอนลากย้าย (Ctrl+U สลับ) */
  snap?: boolean;
  /** จำนวนเหลี่ยมของเครื่องมือรูปหลายเหลี่ยม */
  polySides?: number;
  /** ไม้บรรทัด (Ctrl+R) + เส้นไกด์ (ลากออกจากไม้บรรทัด · ลากกลับเข้าไม้บรรทัด = ลบ) — พิกัดเอกสาร */
  rulers?: boolean;
  /** หน่วยของไฟล์ (ไม้บรรทัด + ป้ายขนาดบนผ้าใบ) · lib/vector-editor/units · ไม่ส่ง = มม. */
  unit?: DocUnit;
  /** Live Corners: ลากจุดมุมของสี่เหลี่ยมที่เลือก → รัศมีมุม (หน่วยของสี่เหลี่ยมเอง) · key = รวม undo ทั้งการลาก */
  onCorner?: (vid: string, r: number, key: string) => void;
  /** เครื่องมืออาร์ตบอร์ด: ลากขอบหน้าเสร็จ → กรอบหน้าใหม่ (พิกัดเอกสาร) */
  onArtboard?: (box: Box) => void;
  guides?: Guides;
  onGuides?: (g: Guides) => void;
  darkBg?: boolean;
  /** สีอาร์ตบอร์ด (ดูอย่างเดียว · ไม่ใส่ = ขาว) — ตาม "สีพื้นหลังผ้าใบ" ตอนเปิด "อาร์ตบอร์ดใช้สีเดียวกัน" */
  pageFill?: string;
  outline?: boolean;
  phone?: boolean;
  pageLabel?: string;
  /** หลายอาร์ตบอร์ด: เลือกอาร์ตบอร์ด (คลิกป้าย / เครื่องมืออาร์ตบอร์ดคลิกในกรอบ) · ฉากตั้ง active ให้แล้ว */
  onArtboardPick?: (i: number) => void;
  /** เครื่องมืออาร์ตบอร์ด: ลากในกรอบ = ย้ายอาร์ตบอร์ด (ชิ้นงานในกรอบย้ายตาม แบบ Illustrator) */
  onArtboardMove?: (i: number, dx: number, dy: number) => void;
  /** จุดเตือนบนผ้าใบ (หน่วยเอกสาร) เช่น ปลายเส้น DXF ที่ไม่เชื่อม */
  markers?: { x: number; y: number }[] | null;
  onSelect?: (vids: string[], mode: "set" | "toggle" | "add") => void;
  onHover?: (vid: string | null) => void;
  onMoveCommit?: (vids: string[], dx: number, dy: number) => void;
  onLockedHit?: (vid: string) => void;
  onIsolate?: (vid: string | null) => void;
  onZoomChange?: (pct: number) => void;
  /** วาดรูปทรงเสร็จ (หน่วยเอกสาร) — a/b = มุมตรงข้ามของกรอบ หรือปลายเส้น */
  onDraw?: (shape: DrawShape, a: { x: number; y: number }, b: { x: number; y: number }) => void;
  /** ลากจุดจับย่อ/ขยาย/หมุนเสร็จ — เมทริกซ์ในพิกัดเอกสาร (ไม่ส่ง = ไม่โชว์จุดจับให้ลาก) */
  onTransformCommit?: (vids: string[], m: Mat, kind: "scale" | "rotate") => void;
  /** เครื่องมือดูดสี: คลิกชิ้น (index ใน scene.items) */
  /** หลอดดูดสี: คลิกชิ้นต้นแบบ (index ใน scene.items · -1 = ไม่โดนชิ้น ใช้แค่ pixel) · shift = ดูดสีเดียว · pixel = สีพิกเซลจริง (รูปถ่าย / Shift) */
  onEyedrop?: (itemIndex: number, opts: { shift: boolean; pixel?: string | null }) => void;
  /** เครื่องมือข้อความ: คลิกที่ว่าง = พิมพ์ใหม่ · คลิกข้อความเดิม = แก้ (vid) */
  /** เครื่องมือข้อความ: คลิก = พิมพ์ตรงจุดนั้น (textVid = คลิกโดนข้อความเดิม → แก้) · ลาก = กล่องข้อความ (box พิกัดเอกสาร) */
  onTextAt?: (at: { x: number; y: number }, textVid: string | null, box?: Box) => void;
  /** เซสชัน 6a — เส้นที่แก้จุดอยู่ (ไม่ส่ง = ไม่โชว์จุดโหนด) */
  pathEdit?: PathEdit | null;
  nodeSel?: string[];
  onNodeSel?: (keys: string[], mode: "set" | "toggle" | "add") => void;
  /** ลากจุด/มือจับเสร็จ — เส้นใหม่ในพิกัดชิ้น */
  onPathDrag?: (vid: string, subs: SubPath[], what: "node" | "handle") => void;
  /** เครื่องมือแก้จุด (+): คลิกบนเส้น = เพิ่ม · คลิกจุด = ลบ · Alt+คลิกจุด = มุม/โค้ง */
  onAnchorClick?: (vid: string, at: { x: number; y: number }, key: string | null, alt: boolean) => void;
  /** กรรไกร: คลิกบนเส้น (index ใน scene.items + พิกัดเอกสาร) */
  onScissors?: (itemIndex: number, at: { x: number; y: number }) => void;
  /** พรีวิวบนผ้าใบ (พิกัดเอกสาร) — เส้นจาง ๆ เช่น เครื่องมือโรงงานก่อนกดใช้ · fill = ระบายทึบ (พรีวิวแปลงรูป) · m = เมทริกซ์ของ d → เอกสาร */
  overlay?: { color: string; d: string; fill?: boolean; m?: [number, number, number, number, number, number] }[] | null;
  /** ดับเบิลคลิกรูป (เครื่องมือเลือก) — เช่น เปิดแผงแปลงรูปเป็นเส้น · at = จุดบนจอ */
  onImageOpen?: (vid: string, at: { x: number; y: number }) => void;
  /** คลิกขวาบนผ้าใบ — vid ของชิ้นใต้เมาส์ (null = ที่ว่าง) · at = จุดบนจอ */
  onItemContext?: (vid: string | null, at: { clientX: number; clientY: number }) => void;
  /** มีด: ลากผ่ารูปทรงเสร็จ (จุดตามรอยมีด พิกัดเอกสาร) */
  onKnife?: (pts: { x: number; y: number }[]) => void;
  /** Shape Builder: ลากผ่านส่วนที่แบ่งไว้ (พิกัดเอกสาร) · alt = ลบส่วนนั้น */
  onShapeBuild?: (pts: { x: number; y: number }[], alt: boolean) => void;
  /** ปากกาวาดเสร็จ (พิกัดเอกสาร) */
  onPen?: (nodes: PNode[], closed: boolean, cont: { vid: string; si: number } | null) => void;
  /** ชิ้นที่ลากอยู่/ขนาดที่ลาก — โชว์ข้างเมาส์ */
  className?: string;
};

type Drag =
  | { kind: "pan"; x: number; y: number; tx: number; ty: number }
  | { kind: "move"; x: number; y: number; vids: string[]; started: boolean; dx: number; dy: number; shift: boolean; /** ดูดติด: กรอบเดิม + เป้า + เส้นนำ */ box0?: Box; snapT?: SnapTargets; guides?: SnapGuide[]; ptG?: PointGrid; refs?: number[]; ptHit?: [number, number] | null }
  | { kind: "marquee"; x: number; y: number; cx: number; cy: number; add: boolean; zoom: boolean; /** เครื่องมือข้อความ (vid ข้อความที่คลิกโดน หรือ "") */ text?: string }
  | { kind: "measure"; x: number; y: number; cx: number; cy: number }
  | { kind: "draw"; shape: DrawShape; x: number; y: number; cx: number; cy: number; shift: boolean; alt: boolean }
  | { kind: "xf"; mode: "scale" | "rotate"; handle: Handle; x: number; y: number; vids: string[]; box: Box; started: boolean; m: Mat; info: string }
  | { kind: "pinch"; d: number; mx: number; my: number; s: number; tx: number; ty: number }
  | { kind: "node"; x: number; y: number; vid: string; keys: string[]; handle: { si: number; ni: number; side: "i" | "o" } | null; base: SubPath[]; preview: SubPath[] | null; alt: boolean; ptG?: PointGrid | null; ptHit?: [number, number] | null }
  | { kind: "pen"; idx: number }
  | { kind: "artboard"; h: number; x: number; y: number; box0: Box; box: Box; started: boolean }
  | { kind: "corner"; vid: string; iS: Mat; cx: number; cy: number; sx: number; sy: number; max: number; r: number; key: string; started: boolean; x: number; y: number; mm: number }
  | { kind: "guide"; axis: "x" | "y"; at: number; idx: number | null; over: boolean }
  | { kind: "knife"; pts: [number, number][]; /** Shape Builder (ไม่ใช่มีด) */ sb?: boolean; alt?: boolean };

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
/** ตำแหน่งจุดจับของกรอบ (จอ) · rot = ปุ่มหมุนเหนือขอบบน 22px */
function handlePos(s: Box, h: Handle): [number, number] {
  const cx = (s[0] + s[2]) / 2, cy = (s[1] + s[3]) / 2;
  switch (h) {
    case "nw": return [s[0], s[1]]; case "n": return [cx, s[1]]; case "ne": return [s[2], s[1]]; case "e": return [s[2], cy];
    case "se": return [s[2], s[3]]; case "s": return [cx, s[3]]; case "sw": return [s[0], s[3]]; case "w": return [s[0], cy];
    default: return [cx, s[1] - 22];
  }
}
const HANDLE_CURSOR: Record<Handle, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", rot: "grab" };

/** เมทริกซ์ย่อขยาย/หมุนจากการลากจุดจับ (พิกัดเอกสาร) */
export function handleMatrix(mode: "scale" | "rotate", h: Handle, box: Box, start: { x: number; y: number }, p: { x: number; y: number }, shift: boolean, alt: boolean): { m: Mat; sx: number; sy: number; deg: number } {
  const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  if (mode === "rotate") {
    let th = Math.atan2(p.y - cy, p.x - cx) - Math.atan2(start.y - cy, start.x - cx);
    if (shift) th = Math.round(th / (Math.PI / 12)) * (Math.PI / 12);
    const deg = (-th * 180) / Math.PI;
    return { m: rotateAt(deg, cx, cy), sx: 1, sy: 1, deg };
  }
  const hx = h.includes("e") ? box[2] : h.includes("w") ? box[0] : cx;
  const hy = h.includes("s") ? box[3] : h.includes("n") ? box[1] : cy;
  const ax = alt ? cx : h.includes("e") ? box[0] : h.includes("w") ? box[2] : cx;
  const ay = alt ? cy : h.includes("s") ? box[1] : h.includes("n") ? box[3] : cy;
  let sx = h.includes("e") || h.includes("w") ? (p.x - ax) / (hx - ax || 1e-9) : 1;
  let sy = h.includes("n") || h.includes("s") ? (p.y - ay) / (hy - ay || 1e-9) : 1;
  if (shift) {
    if (h.length === 2) { const k = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = sy = k; }
    else if (sx !== 1) sy = Math.abs(sx); else sx = Math.abs(sy);
  }
  if (Math.abs(sx) < 1e-4) sx = 1e-4 * Math.sign(sx || 1);
  if (Math.abs(sy) < 1e-4) sy = 1e-4 * Math.sign(sy || 1);
  return { m: scaleAt(sx, sy, ax, ay), sx, sy, deg: 0 };
}

export const VectorCanvas = forwardRef<CanvasApi, Props>(function VectorCanvas(p, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  /** ป้ายชื่ออาร์ตบอร์ดบนจอ (คลิก = เลือก · ดับเบิลคลิก = ซูมพอดีอันนั้น) */
  const labelRects = useRef<{ i: number; r: Box }[]>([]);
  /** หลอดดูดสี: แว่นขยายสีตามเมาส์ · ผ้าใบ 1×1 ไว้อ่านพิกเซลรูป */
  const loupe = useRef<{ x: number; y: number; hex: string | null } | null>(null);
  const sampleCtx = useRef<CanvasRenderingContext2D | null>(null);
  const dragCv = useRef<HTMLCanvasElement>(null);
  const ui = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement | null>(null);
  const hitCtx = useRef<CanvasRenderingContext2D | null>(null);
  const props = useRef(p);
  props.current = p;
  /** ป้ายระยะบนผ้าใบตามหน่วยของไฟล์ (lib/vector-editor/units) */
  const fu = (mmV: number) => lenShort(mmV, props.current.unit ?? "mm");
  const ul = () => unitLabel(props.current.unit ?? "mm");
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const view = useRef<View>({ s: 1, tx: 0, ty: 0 });
  const rendered = useRef<View>({ s: 1, tx: 0, ty: 0 });
  const fitted = useRef<VectorScene | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const job = useRef<{ id: number; raf: number } | null>(null);
  const jobSeq = useRef(0);
  const lastRenderMs = useRef(0);
  const settledWaiters = useRef<((ms: number) => void)[]>([]);
  const exclude = useRef<{ ranges: [number, number][] } | null>(null);
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  /** แตะค้าง (นิ้ว) = เมนูคลิกขวา (แผ่นล่าง) */
  const longPress = useRef<{ x: number; y: number; t: ReturnType<typeof setTimeout> } | null>(null);
  const cancelLongPress = () => { if (longPress.current) { clearTimeout(longPress.current.t); longPress.current = null; } };
  const space = useRef(false);
  const uiRaf = useRef(0);
  const hoverRaf = useRef(0);
  const lastHover = useRef<string | null>(null);
  const dragView = useRef<View | null>(null);
  // ปากกา: จุดที่วางแล้ว (พิกัดเอกสาร) + ตำแหน่งเมาส์ (จอ) สำหรับเส้นยาง
  const pen = useRef<PNode[]>([]);
  const penHover = useRef<{ x: number; y: number } | null>(null);
  /** ปากกาวาดต่อจากปลายเส้นเปิดที่เลือกอยู่ (E5) */
  const penCont = useRef<{ vid: string; si: number } | null>(null);
  const finishPen = useCallback((closed: boolean) => {
    const ns = pen.current, cont = penCont.current;
    pen.current = []; penHover.current = null; penCont.current = null;
    if (ns.length >= 2) props.current.onPen?.(ns, closed, cont);
  }, []);
  const zoomCb = useRef(0);

  const s100 = () => (1 / MM_PER.px) * (props.current.scene?.mmPerUnit ?? MM_PER.px);
  const pct = () => (view.current.s / s100()) * 100;

  // ── ภาพถ่ายระหว่างซูม/เลื่อน: CSS transform จากมุมมองที่วาดไว้ → มุมมองปัจจุบัน ──
  const applySnapshot = useCallback(() => {
    const r = rendered.current, v = view.current, cv = front.current;
    if (!cv) return;
    const k = v.s / r.s;
    const tx = v.tx - r.tx * k, ty = v.ty - r.ty * k;
    cv.style.transform = k === 1 && tx === 0 && ty === 0 ? "" : `translate(${tx}px, ${ty}px) scale(${k})`;
    const dv = dragView.current, dc = dragCv.current;
    if (dv && dc && drag.current?.kind !== "move" && drag.current?.kind !== "xf") {
      const k2 = v.s / dv.s;
      dc.style.transform = `translate(${v.tx - dv.tx * k2}px, ${v.ty - dv.ty * k2}px) scale(${k2})`;
    }
  }, []);

  const requestUi = useCallback(() => {
    if (uiRaf.current) return;
    uiRaf.current = requestAnimationFrame(() => { uiRaf.current = 0; drawUi(); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const notifyZoom = useCallback(() => {
    if (zoomCb.current) return;
    zoomCb.current = requestAnimationFrame(() => { zoomCb.current = 0; props.current.onZoomChange?.(pct()); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── วาดเต็ม (แบ่งช่วง) ลงผ้าหลัง แล้วสลับขึ้นหน้า ──
  const fullRender = useCallback((immediate = false) => {
    if (settleTimer.current) { clearTimeout(settleTimer.current); settleTimer.current = null; }
    const start = () => {
      const sc = props.current.scene, cv = front.current;
      if (!cv) return;
      if (job.current) cancelAnimationFrame(job.current.raf);
      const id = ++jobSeq.current;
      const { w, h, dpr } = size.current;
      if (!back.current) back.current = document.createElement("canvas");
      const bc = back.current;
      if (bc.width !== cv.width || bc.height !== cv.height) { bc.width = cv.width; bc.height = cv.height; }
      const ctx = bc.getContext("2d")!;
      const v = { ...view.current };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, bc.width, bc.height);
      const t0 = performance.now();
      if (sc) {
        // หน้า (อาร์ตบอร์ด) สีขาว
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
        ctx.fillStyle = props.current.pageFill ?? "#fff";
        for (const ab of sc.multiArtboard ? sc.artboards.map((a) => a.box) : [sc.page]) ctx.fillRect(ab[0] * v.s + v.tx, ab[1] * v.s + v.ty, (ab[2] - ab[0]) * v.s, (ab[3] - ab[1]) * v.s);
        ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      }
      const iso = props.current.isolate && sc ? sc.node(props.current.isolate) : null;
      const ex = exclude.current?.ranges ?? null;
      const opts = {
        w, h, dpr, outline: props.current.outline,
        dimOutside: iso ? ([iso.start, iso.end] as [number, number]) : null,
        filter: ex ? (_: unknown, i: number) => !ex.some((r) => i >= r[0] && i < r[1]) : undefined,
      };
      let i = 0;
      const step = () => {
        if (id !== jobSeq.current) return;
        if (sc) i = renderItems(ctx, sc, v, { ...opts, from: i }, FRAME_BUDGET_MS);
        if (sc && i < sc.items.length) { job.current = { id, raf: requestAnimationFrame(step) }; return; }
        job.current = null;
        const fctx = cv.getContext("2d")!;
        fctx.setTransform(1, 0, 0, 1, 0, 0);
        fctx.clearRect(0, 0, cv.width, cv.height);
        fctx.drawImage(bc, 0, 0);
        rendered.current = v;
        applySnapshot();
        lastRenderMs.current = performance.now() - t0;
        // ลากเสร็จแล้วรอภาพใหม่ก่อนค่อยเอาภาพลากออก (กันกะพริบ)
        if (!drag.current && dragView.current && !exclude.current) { dragView.current = null; const dc = dragCv.current; if (dc) { dc.style.display = "none"; dc.style.transform = ""; } }
        const waiters = settledWaiters.current; settledWaiters.current = [];
        waiters.forEach((f) => f(lastRenderMs.current));
        // ระหว่างวาดผู้ใช้ขยับต่อ → วาดใหม่อีกรอบ
        if (v.s !== view.current.s || v.tx !== view.current.tx || v.ty !== view.current.ty) scheduleSettle();
      };
      step();
    };
    if (immediate) start(); else settleTimer.current = setTimeout(start, SETTLE_MS);
  }, [applySnapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  const scheduleSettle = useCallback(() => {
    if (job.current) { cancelAnimationFrame(job.current.raf); job.current = null; jobSeq.current++; }
    fullRender(false);
  }, [fullRender]);

  const setView = useCallback((v: View, settle = true) => {
    const minS = (ZOOM_MIN_PCT / 100) * s100(), maxS = (ZOOM_MAX_PCT / 100) * s100();
    if (v.s < minS || v.s > maxS) {
      const s = Math.min(maxS, Math.max(minS, v.s));
      // คงจุดกลางจอไว้
      const { w, h } = size.current;
      const cx = (w / 2 - v.tx) / v.s, cy = (h / 2 - v.ty) / v.s;
      v = { s, tx: w / 2 - cx * s, ty: h / 2 - cy * s };
    }
    view.current = v;
    applySnapshot();
    requestUi();
    notifyZoom();
    if (settle) scheduleSettle();
  }, [applySnapshot, requestUi, notifyZoom, scheduleSettle]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = useCallback((f: number, x: number, y: number) => {
    const v = view.current;
    const s = v.s * f;
    setView({ s, tx: x - (x - v.tx) * f, ty: y - (y - v.ty) * f });
  }, [setView]);

  const fitBox = useCallback((b: Box) => {
    const { w, h } = size.current;
    if (!w || !h || boxEmpty(b)) return;
    const pad = props.current.phone ? 16 : 48;
    const bw = Math.max(b[2] - b[0], 1e-6), bh = Math.max(b[3] - b[1], 1e-6);
    const s = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
    setView({ s, tx: w / 2 - ((b[0] + b[2]) / 2) * s, ty: h / 2 - ((b[1] + b[3]) / 2) * s });
  }, [setView]);
  // พอดีจอ = เห็นทุกอาร์ตบอร์ด (แบบ Illustrator "Fit All")
  const fit = useCallback(() => { const sc = props.current.scene; if (sc) fitBox(sc.multiArtboard ? unionBoards(sc.artboards.map((a) => a.box)) : sc.page); }, [fitBox]);

  // ── ขนาดจอ ──
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      if (w === size.current.w && h === size.current.h && dpr === size.current.dpr) return;
      size.current = { w, h, dpr };
      for (const c of [front.current, dragCv.current, ui.current]) {
        if (!c) continue;
        c.width = w * dpr; c.height = h * dpr; c.style.width = `${w}px`; c.style.height = `${h}px`;
      }
      if (props.current.scene && fitted.current !== props.current.scene) { fitted.current = props.current.scene; fit(); }
      fullRender(true);
      requestUi();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, fullRender, requestUi]);

  // ── ฉากใหม่ = พอดีจอ · ฉากถูกแก้ = วาดใหม่ทันที ──
  useEffect(() => {
    const sc = p.scene;
    if (!sc) return;
    sc.onImageLoad = () => fullRender(true);
    if (fitted.current !== sc && size.current.w) { fitted.current = sc; fit(); }
    fullRender(true);
    requestUi();
  }, [p.scene, p.rev, p.isolate, p.outline, p.pageFill, fit, fullRender, requestUi]);
  useEffect(() => { requestUi(); }, [p.selection, p.hover, p.darkBg, p.pageLabel, p.markers, requestUi]);

  // ── วาดชั้นบน: กรอบเลือก · ชิ้นที่ชี้ · กรอบลาก · เส้นวัด ──
  function drawUi() {
    const c = ui.current, sc = props.current.scene;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const { dpr } = size.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    if (!sc) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = view.current;
    const toS = (b: Box): Box => [b[0] * v.s + v.tx, b[1] * v.s + v.ty, b[2] * v.s + v.tx, b[3] * v.s + v.ty];
    if (overlayRef.current.length) {
      ctx.save(); ctx.transform(v.s, 0, 0, v.s, v.tx, v.ty);
      for (const o of overlayRef.current) {
        if (!o.fill) continue;
        ctx.save(); if (o.m) ctx.transform(...o.m);
        ctx.globalAlpha = 1; ctx.fillStyle = o.color; ctx.fill(o.path, "evenodd"); ctx.restore();
      }
      ctx.globalAlpha = 0.6; ctx.lineWidth = 1.2 / v.s; ctx.setLineDash([]);
      for (const o of overlayRef.current) {
        if (o.fill) continue;
        ctx.strokeStyle = o.color;
        if (o.m) { ctx.save(); ctx.transform(...o.m); ctx.stroke(o.path); ctx.restore(); } else ctx.stroke(o.path);
      }
      ctx.restore();
    }
    // ป้ายหน้า
    ctx.font = "12px 'IBM Plex Sans Thai', system-ui, sans-serif";
    ctx.textBaseline = "bottom";
    labelRects.current = [];
    if (sc.multiArtboard) {
      sc.artboards.forEach((ab, i) => {
        const q = toS(ab.box), on = i === sc.active, txt = artboardLabel(i, ab.name);
        ctx.font = `${on ? "600 " : ""}12px 'IBM Plex Sans Thai', system-ui, sans-serif`;
        ctx.fillStyle = on ? (props.current.darkBg ? "#9DB5F5" : "#2B55C8") : props.current.darkBg ? "#C9C8C2" : "#6B6B66";
        ctx.fillText(txt, q[0], q[1] - 6);
        const tw = ctx.measureText(txt).width;
        labelRects.current.push({ i, r: [q[0] - 2, q[1] - 22, q[0] + tw + 4, q[1] - 2] });
        if (on) { ctx.strokeStyle = props.current.darkBg ? "#9DB5F5" : "#2B55C8"; ctx.lineWidth = 1; ctx.setLineDash([]); ctx.strokeRect(q[0] - 0.5, q[1] - 0.5, q[2] - q[0] + 1, q[3] - q[1] + 1); }
      });
    } else {
      const pg = toS(sc.page);
      ctx.fillStyle = props.current.darkBg ? "#C9C8C2" : "#6B6B66";
      ctx.fillText(props.current.pageLabel ?? "อาร์ตบอร์ด 1", pg[0], pg[1] - 6);
    }
    const mk = props.current.markers;
    if (mk?.length) {
      ctx.strokeStyle = "#D6336C"; ctx.lineWidth = 1.5; ctx.setLineDash([]);
      for (const m of mk) { const x = m.x * v.s + v.tx, y = m.y * v.s + v.ty; if (x < -10 || y < -10 || x > size.current.w + 10 || y > size.current.h + 10) continue; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke(); }
    }
    const d = drag.current;
    const moving = d?.kind === "move" && d.started ? d : null;
    // ชิ้นที่ชี้ (ไม่ได้เลือก)
    const hv = props.current.hover;
    if (hv && !props.current.selection.includes(hv) && !moving) {
      const b = sc.boxOf(hv);
      if (!boxEmpty(b)) { const s = toS(b); ctx.strokeStyle = SEL; ctx.lineWidth = 1; ctx.setLineDash([]); ctx.globalAlpha = 0.6; ctx.strokeRect(s[0] + 0.5, s[1] + 0.5, s[2] - s[0], s[3] - s[1]); ctx.globalAlpha = 1; }
    }
    // กรอบเลือก
    const sel = props.current.selection;
    if (sel.length) {
      let b = sc.boxOfMany(sel);
      if (!boxEmpty(b)) {
        if (moving) b = [b[0] + moving.dx, b[1] + moving.dy, b[2] + moving.dx, b[3] + moving.dy];
        const xfd = d?.kind === "xf" && d.started ? d : null;
        if (xfd) {
          // กรอบที่ย่อ/หมุนแล้ว (4 มุมผ่านเมทริกซ์)
          const q = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => apply(xfd.m, x, y)).map(([x, y]) => [x * v.s + v.tx, y * v.s + v.ty]);
          ctx.strokeStyle = SEL; ctx.lineWidth = 1.5; ctx.setLineDash([]);
          ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
          pill(ctx, xfd.info, (q[2][0] + q[3][0]) / 2, Math.max(...q.map((p) => p[1])) + 10);
          return;
        }
        const s = toS(b);
        ctx.strokeStyle = SEL; ctx.lineWidth = 1.5; ctx.setLineDash([]);
        ctx.strokeRect(s[0], s[1], s[2] - s[0], s[3] - s[1]);
        if (sel.length > 1) for (const vid of sel) { const bb = sc.boxOf(vid); if (boxEmpty(bb)) continue; const q = toS(moving ? [bb[0] + moving.dx, bb[1] + moving.dy, bb[2] + moving.dx, bb[3] + moving.dy] : bb); ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.strokeRect(q[0] + 0.5, q[1] + 0.5, q[2] - q[0], q[3] - q[1]); ctx.globalAlpha = 1; }
        ctx.fillStyle = "#fff";
        const canXf = !!props.current.onTransformCommit && !moving && (props.current.tool === "select" || (props.current.tool === "direct" && !props.current.pathEdit));
        const hs = canXf ? HANDLES : (["nw", "ne", "sw", "se"] as Handle[]);
        const hsz = props.current.phone ? 10 : 7;
        for (const h of hs) { const [x, y] = handlePos(s, h); ctx.fillRect(x - hsz / 2, y - hsz / 2, hsz, hsz); ctx.lineWidth = 1.5; ctx.strokeRect(x - hsz / 2, y - hsz / 2, hsz, hsz); }
        if (canXf) {
          const [rx, ry] = handlePos(s, "rot");
          ctx.beginPath(); ctx.moveTo((s[0] + s[2]) / 2, s[1]); ctx.lineTo(rx, ry + 5); ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); ctx.arc(rx, ry, props.current.phone ? 7 : 5, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
        }
        // ป้ายขนาด มม. (ลากอยู่ = ระยะที่ขยับ)
        const mm = sc.mmPerUnit;
        const label = moving
          ? `ย้าย ${fu(moving.dx * mm)}, ${fu(moving.dy * mm)} ${ul()}`
          : `${fu((b[2] - b[0]) * mm)} × ${fu((b[3] - b[1]) * mm)} ${ul()}`;
        pill(ctx, label, (s[0] + s[2]) / 2, s[3] + 10);
      }
    }
    if (d?.kind === "marquee") {
      const x = Math.min(d.x, d.cx), y = Math.min(d.y, d.cy), w = Math.abs(d.cx - d.x), h = Math.abs(d.cy - d.y);
      ctx.fillStyle = d.zoom ? "rgba(43,85,200,.06)" : "rgba(43,85,200,.08)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = SEL; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      ctx.setLineDash([]);
    }
    if (d?.kind === "draw") {
      const { a, b } = constrainDraw(d.shape, d.x, d.y, d.cx, d.cy, d.shift, d.alt);
      ctx.strokeStyle = SEL; ctx.lineWidth = 1.5; ctx.setLineDash([]);
      ctx.beginPath();
      if (d.shape === "line") { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      else if (d.shape === "polygon") { polygonPoints(a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y), props.current.polySides ?? 6).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
      else if (d.shape === "rect") ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      else ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      const mm = sc.mmPerUnit / v.s;
      pill(ctx, d.shape === "polygon" ? `รัศมี ${fu(Math.hypot(b.x - a.x, b.y - a.y) * mm)} ${ul()} · ${props.current.polySides ?? 6} เหลี่ยม` : d.shape === "line" ? `${fu(Math.hypot(b.x - a.x, b.y - a.y) * mm)} ${ul()}` : `${fu(Math.abs(b.x - a.x) * mm)} × ${fu(Math.abs(b.y - a.y) * mm)} ${ul()}`, (a.x + b.x) / 2, Math.max(a.y, b.y) + 12);
    }
    if (d?.kind === "measure") {
      ctx.strokeStyle = "#D68A00"; ctx.lineWidth = 1.5; ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.cx, d.cy); ctx.stroke();
      for (const [x, y] of [[d.x, d.y], [d.cx, d.cy]]) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = "#D68A00"; ctx.fill(); }
      const ux = (d.cx - d.x) / v.s * sc.mmPerUnit, uy = (d.cy - d.y) / v.s * sc.mmPerUnit;
      const dist = Math.hypot(ux, uy), ang = (Math.atan2(-uy, ux) * 180) / Math.PI;
      pill(ctx, `${fu(dist)} ${ul()} · ${Math.round(ang)}° · กว้าง ${fu(Math.abs(ux))} สูง ${fu(Math.abs(uy))}`, (d.x + d.cx) / 2, (d.y + d.cy) / 2 + 12, "#8A5A00");
    }
    if ((d?.kind === "move" || d?.kind === "node") && d.ptHit) {
      const v = view.current, x = d.ptHit[0] * v.s + v.tx, y = d.ptHit[1] * v.s + v.ty;
      ctx.save(); ctx.strokeStyle = "#E0338A"; ctx.fillStyle = "#fff"; ctx.lineWidth = 1.5; ctx.setLineDash([]);
      ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeRect(x - 4, y - 4, 8, 8);
      ctx.font = "11px system-ui, sans-serif"; ctx.fillStyle = "#E0338A"; ctx.fillText("จุด", x + 7, y - 6);
      ctx.restore();
    }
    if (d?.kind === "move" && d.started && d.guides?.length) {
      const v = view.current, { w, h } = size.current;
      ctx.strokeStyle = "#E0338A"; ctx.lineWidth = 1; ctx.setLineDash([]);
      ctx.beginPath();
      for (const g of d.guides) {
        if (g.axis === "x") { const x = Math.round(g.at * v.s + v.tx) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, h); }
        else { const y = Math.round(g.at * v.s + v.ty) + 0.5; ctx.moveTo(0, y); ctx.lineTo(w, y); }
      }
      ctx.stroke();
    }
    if (d?.kind === "knife" && (d.pts.length > 1 || d.sb)) {
      ctx.strokeStyle = d.sb ? (d.alt ? "#C92A2A" : "#2B55C8") : "#C92A2A"; ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]);
      ctx.beginPath(); d.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]);
    }
    drawNodes(ctx, d);
    drawPen(ctx);
    drawLoupe(ctx);
    drawCorners(ctx, d);
    drawArtboard(ctx, d);
    drawGuidesRulers(ctx, d);
  }

  /** เครื่องมืออาร์ตบอร์ด: กรอบหน้า + จุดจับ 8 จุด + ป้ายขนาด มม. */
  function drawArtboard(ctx: CanvasRenderingContext2D, d: Drag | null) {
    const sc = props.current.scene;
    if (!sc || props.current.tool !== "artboard") return;
    const v = view.current, b = d?.kind === "artboard" ? d.box : sc.page;
    const s = [b[0] * v.s + v.tx, b[1] * v.s + v.ty, b[2] * v.s + v.tx, b[3] * v.s + v.ty];
    ctx.save(); ctx.setLineDash(d?.kind === "artboard" ? [5, 4] : []); ctx.strokeStyle = SEL; ctx.lineWidth = 1.5;
    ctx.strokeRect(s[0], s[1], s[2] - s[0], s[3] - s[1]); ctx.setLineDash([]);
    for (const [x, y] of artboardHandles(b)) { ctx.fillStyle = "#fff"; ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeStyle = SEL; ctx.lineWidth = 1; ctx.strokeRect(x - 4, y - 4, 8, 8); }
    pill(ctx, `อาร์ตบอร์ด ${fu((b[2] - b[0]) * sc.mmPerUnit)} × ${fu((b[3] - b[1]) * sc.mmPerUnit)} ${ul()}`, (s[0] + s[2]) / 2, s[1] - 26);
    ctx.restore();
  }

  /** Live Corners: จุดวงกลมในมุมสี่เหลี่ยม (แบบ Illustrator) + ป้ายรัศมีตอนลาก */
  function drawCorners(ctx: CanvasRenderingContext2D, d: Drag | null) {
    if (d && d.kind !== "corner") return;
    const ci = cornerInfo();
    if (!ci) return;
    ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 1.2;
    for (const [x, y] of ci.pts) {
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = SEL; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fillStyle = SEL; ctx.fill();
    }
    if (d?.kind === "corner" && d.started) { const [x, y] = ci.pts[0]; pill(ctx, `มุมมน ${fu(d.r * d.mm)} ${ul()}`, x, y - 26); }
    ctx.restore();
  }

  /** เส้นไกด์ (ฟ้า) + ไม้บรรทัดบน/ซ้าย หน่วย มม. นับจากมุมซ้ายบนของหน้า */
  function drawGuidesRulers(ctx: CanvasRenderingContext2D, d: Drag | null) {
    const sc = props.current.scene;
    if (!sc || !props.current.rulers) return;
    const v = view.current, { w, h } = size.current, g = props.current.guides ?? { x: [], y: [] };
    ctx.save();
    ctx.strokeStyle = "rgba(0,170,220,.9)"; ctx.lineWidth = 1; ctx.setLineDash([]);
    ctx.beginPath();
    g.x.forEach((gx, i) => { if (d?.kind === "guide" && d.axis === "x" && d.idx === i) return; const x = Math.round(gx * v.s + v.tx) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, h); });
    g.y.forEach((gy, i) => { if (d?.kind === "guide" && d.axis === "y" && d.idx === i) return; const y = Math.round(gy * v.s + v.ty) + 0.5; ctx.moveTo(0, y); ctx.lineTo(w, y); });
    ctx.stroke();
    if (d?.kind === "guide") {
      ctx.strokeStyle = d.over ? "rgba(201,42,42,.8)" : "rgba(0,170,220,1)"; ctx.setLineDash([4, 3]);
      ctx.beginPath();
      if (d.axis === "x") { const x = Math.round(d.at * v.s + v.tx) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, h); } else { const y = Math.round(d.at * v.s + v.ty) + 0.5; ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke(); ctx.setLineDash([]);
      const mmv = ((d.at - (d.axis === "x" ? sc.page[0] : sc.page[1])) * sc.mmPerUnit);
      if (!d.over) pill(ctx, `${fu(mmv)} ${ul()}`, d.axis === "x" ? d.at * v.s + v.tx : RULER + 40, d.axis === "x" ? RULER + 14 : d.at * v.s + v.ty - 8);
    }
    // ไม้บรรทัด
    // หน่วยของไฟล์: นับเป็นหน่วยนั้น (pxPerMm = px ต่อ 1 หน่วยที่เลือก)
    const pxPerMm = (v.s / sc.mmPerUnit) * MM_PER[props.current.unit ?? "mm"], step = rulerStep(pxPerMm), minor = step / 5;
    ctx.fillStyle = "rgba(250,250,248,.96)"; ctx.fillRect(0, 0, w, RULER); ctx.fillRect(0, 0, RULER, h);
    ctx.strokeStyle = "#CFCEC8"; ctx.beginPath(); ctx.moveTo(0, RULER + 0.5); ctx.lineTo(w, RULER + 0.5); ctx.moveTo(RULER + 0.5, 0); ctx.lineTo(RULER + 0.5, h); ctx.stroke();
    ctx.fillStyle = "#6B6B66"; ctx.font = "9px system-ui, sans-serif"; ctx.textBaseline = "top";
    const ox = sc.page[0] * v.s + v.tx, oy = sc.page[1] * v.s + v.ty;
    ctx.beginPath();
    for (let m = Math.floor((RULER - ox) / pxPerMm / minor) * minor; ox + m * pxPerMm < w; m += minor) {
      const x = Math.round(ox + m * pxPerMm) + 0.5; if (x < RULER) continue;
      const major = Math.abs(m / step - Math.round(m / step)) < 1e-6;
      ctx.moveTo(x, major ? 4 : RULER - 5); ctx.lineTo(x, RULER);
      if (major) ctx.fillText(String(Math.round(m * 10) / 10), x + 2, 2);
    }
    for (let m = Math.floor((RULER - oy) / pxPerMm / minor) * minor; oy + m * pxPerMm < h; m += minor) {
      const y = Math.round(oy + m * pxPerMm) + 0.5; if (y < RULER) continue;
      const major = Math.abs(m / step - Math.round(m / step)) < 1e-6;
      ctx.moveTo(major ? 4 : RULER - 5, y); ctx.lineTo(RULER, y);
      if (major) { ctx.save(); ctx.translate(2, y + 2); ctx.rotate(Math.PI / 2); ctx.fillText(String(Math.round(m * 10) / 10), 0, -9); ctx.restore(); }
    }
    ctx.strokeStyle = "#8A8984"; ctx.stroke();
    ctx.fillStyle = "#EFEFEC"; ctx.fillRect(0, 0, RULER, RULER);
    ctx.restore();
  }

  /** จุดโหนด + มือจับของเส้นที่แก้อยู่ */
  function drawNodes(ctx: CanvasRenderingContext2D, d: Drag | null) {
    const pe = props.current.pathEdit;
    if (!pe || !NODE_TOOLS.has(props.current.tool)) return;
    const subs = d?.kind === "node" && d.preview ? d.preview : pe.subs;
    const S = screenM(pe.m);
    const sel = new Set(props.current.nodeSel ?? []);
    const hs = props.current.phone ? 9 : 6;
    ctx.save();
    ctx.setLineDash([]);
    // โครงเส้น
    ctx.strokeStyle = SEL; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const sp of subs) {
      sp.nodes.forEach((n, i) => {
        const [x, y] = apply(S, n.x, n.y);
        if (!i) { ctx.moveTo(x, y); return; }
        const pv = sp.nodes[i - 1], [ax, ay] = apply(S, pv.ox, pv.oy), [bx, by] = apply(S, n.ix, n.iy);
        ctx.bezierCurveTo(ax, ay, bx, by, x, y);
      });
      if (sp.closed && sp.nodes.length > 1) { const l = sp.nodes[sp.nodes.length - 1], f = sp.nodes[0]; const [ax, ay] = apply(S, l.ox, l.oy), [bx, by] = apply(S, f.ix, f.iy), [x, y] = apply(S, f.x, f.y); ctx.bezierCurveTo(ax, ay, bx, by, x, y); }
    }
    ctx.stroke();
    // มือจับของจุดที่เลือก
    subs.forEach((sp, si) => sp.nodes.forEach((n, ni) => {
      if (!sel.has(`${si}:${ni}`)) return;
      const [x, y] = apply(S, n.x, n.y);
      for (const [hx0, hy0] of [[n.ix, n.iy], [n.ox, n.oy]]) {
        if (Math.abs(hx0 - n.x) < 1e-9 && Math.abs(hy0 - n.y) < 1e-9) continue;
        const [hx, hy] = apply(S, hx0, hy0);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(hx, hy); ctx.strokeStyle = SEL; ctx.lineWidth = 1; ctx.stroke();
        ctx.beginPath(); ctx.arc(hx, hy, hs / 2, 0, Math.PI * 2); ctx.fillStyle = SEL; ctx.fill();
      }
    }));
    // จุด
    let count = 0;
    subs.forEach((sp, si) => sp.nodes.forEach((n, ni) => {
      if (++count > 5000) return;
      const [x, y] = apply(S, n.x, n.y);
      const on = sel.has(`${si}:${ni}`);
      ctx.fillStyle = on ? SEL : "#fff"; ctx.strokeStyle = SEL; ctx.lineWidth = 1;
      ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs); ctx.strokeRect(x - hs / 2 + 0.5, y - hs / 2 + 0.5, hs - 1, hs - 1);
    }));
    // ตำแหน่งจุดที่เลือก (มม.)
    if (sel.size === 1 && props.current.scene) {
      const [si, ni] = [...sel][0].split(":").map(Number), n = subs[si]?.nodes[ni];
      if (n) { const [dx, dy] = apply(pe.m, n.x, n.y), [x, y] = apply(S, n.x, n.y), mm = props.current.scene.mmPerUnit; pill(ctx, `X ${fu(dx * mm)} · Y ${fu(dy * mm)} ${ul()}`, x, y + 12); }
    }
    ctx.restore();
  }

  /** ปากกา: เส้นที่วางแล้ว + เส้นยางไปที่เมาส์ */
  /** แว่นขยายสีของหลอดดูดสี — วงสีเล็ก ๆ ข้างเคอร์เซอร์ + รหัสสี */
  function drawLoupe(ctx: CanvasRenderingContext2D) {
    const l = loupe.current;
    if (!l || props.current.tool !== "eyedropper") return;
    const x = l.x + 26, y = l.y - 26;
    ctx.save(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2);
    if (l.hex) { ctx.fillStyle = l.hex; ctx.fill(); }
    else { ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#C9C8C3"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 10, y + 10); ctx.lineTo(x + 10, y - 10); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); }
    ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.beginPath(); ctx.arc(x, y, 16.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    pill(ctx, l.hex ? l.hex.toUpperCase() : "ไม่มีสี", x, y + 30);
  }
  /** สีพิกเซลบนจอ (ภาพที่วาดแล้ว) · นอกงาน/ใส = null · อ่านไม่ได้ (รูปข้ามโดเมน) = undefined */
  const screenPixel = (x: number, y: number): string | null | undefined => {
    const cv = front.current;
    if (!cv) return undefined;
    const dpr = size.current.dpr;
    try { return pixelHex(cv.getContext("2d")!.getImageData(Math.floor(x * dpr), Math.floor(y * dpr), 1, 1).data); } catch { return undefined; }
  };
  /** สีพิกเซลของรูปเอง ณ จุดบนจอ · "clear" = ใส (ทะลุ) · undefined = อ่านไม่ได้ (ยังโหลดไม่เสร็จ/ข้ามโดเมน) */
  const imagePixel = (i: number, x: number, y: number): string | "clear" | undefined => {
    const sc = props.current.scene, it = sc?.items[i];
    if (!sc || !it || it.kind !== "image" || !it.img) return undefined;
    const im = sc.image(it.img.src);
    if (!im) return undefined;
    const v = view.current, m = it.m;
    const local = apply(inv([m[0], m[1], m[2], m[3], m[4] + it.ox, m[5] + it.oy]), (x - v.tx) / v.s, (y - v.ty) / v.s);
    const at = imagePixelAt(local, it.img, { w: im.naturalWidth, h: im.naturalHeight });
    if (!at) return "clear";
    if (!sampleCtx.current) { const c = document.createElement("canvas"); c.width = c.height = 1; sampleCtx.current = c.getContext("2d", { willReadFrequently: true }); }
    const cx = sampleCtx.current;
    if (!cx) return undefined;
    try {
      cx.clearRect(0, 0, 1, 1);
      cx.drawImage(im, at[0], at[1], 1, 1, 0, 0, 1, 1);
      return pixelHex(cx.getImageData(0, 0, 1, 1).data) ?? "clear";
    } catch { return undefined; }
  };
  /**
   * หลอดดูดสี: ชิ้นบนสุดที่ "มองเห็น" ตรงจุดนั้น (เข้าในกลุ่ม/กลุ่มตัดขอบ — hitTest เคารพ clip แล้ว)
   *   รูป: ใช้สีพิกเซลของรูป · ส่วนใสของรูป = ทะลุไปชิ้นล่าง · Shift = สีพิกเซลบนจอเสมอ
   */
  const eyedropPick = (x: number, y: number, shift: boolean): { i: number; pixel?: string | null } | null => {
    const sc = props.current.scene;
    if (!sc) return null;
    const skip = new Set<string>();
    const scr = () => screenPixel(x, y) ?? null;
    for (let guard = 0; guard < 32; guard++) {
      const i = hitAt(x, y, { includeLocked: true, skip });
      if (i < 0) break;
      const it = sc.items[i];
      if (it.kind === "image") {
        const p = imagePixel(i, x, y);
        if (p === "clear") { skip.add(it.vid); continue; }
        return { i, pixel: shift ? scr() : p ?? scr() };
      }
      return shift ? { i, pixel: scr() } : { i };
    }
    // คลิกในรูปทรงที่ไม่มีสีพื้น (เช่น สี่เหลี่ยมที่เพิ่งวาด) = นับเป็นชิ้นนั้น — ชิ้นบนสุดที่กรอบครอบจุดที่คลิก
    const v = view.current, dx = (x - v.tx) / v.s, dy = (y - v.ty) / v.s;
    for (let k = sc.items.length - 1; k >= 0; k--) { const it = sc.items[k]; if (!it.hidden && it.kind !== "image" && !skip.has(it.vid) && dx >= it.bb[0] && dx <= it.bb[2] && dy >= it.bb[1] && dy <= it.bb[3]) return shift ? { i: k, pixel: scr() } : { i: k }; }
    if (shift) { const p = scr(); if (p) return { i: -1, pixel: p }; }
    return null;
  };

  function drawPen(ctx: CanvasRenderingContext2D) {
    const ns = pen.current;
    if (props.current.tool !== "pen" || !ns.length) return;
    const v = view.current, S: Mat = [v.s, 0, 0, v.s, v.tx, v.ty];
    ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = SEL; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ns.forEach((n, i) => {
      const [x, y] = apply(S, n.x, n.y);
      if (!i) { ctx.moveTo(x, y); return; }
      const pv = ns[i - 1], [ax, ay] = apply(S, pv.ox, pv.oy), [bx, by] = apply(S, n.ix, n.iy);
      ctx.bezierCurveTo(ax, ay, bx, by, x, y);
    });
    const h = penHover.current;
    if (h && drag.current?.kind !== "pen") { const l = ns[ns.length - 1], [ax, ay] = apply(S, l.ox, l.oy); ctx.bezierCurveTo(ax, ay, h.x, h.y, h.x, h.y); }
    ctx.stroke();
    const hs = props.current.phone ? 9 : 6;
    ns.forEach((n, i) => {
      const [x, y] = apply(S, n.x, n.y);
      ctx.fillStyle = i === 0 && ns.length > 1 && h && Math.hypot(h.x - x, h.y - y) < 8 ? SEL : "#fff"; ctx.strokeStyle = SEL; ctx.lineWidth = 1;
      ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs); ctx.strokeRect(x - hs / 2 + 0.5, y - hs / 2 + 0.5, hs - 1, hs - 1);
    });
    const l = ns[ns.length - 1];
    if (Math.abs(l.ox - l.x) > 1e-9 || Math.abs(l.oy - l.y) > 1e-9) {
      const [x, y] = apply(S, l.x, l.y);
      for (const [hx0, hy0] of [[l.ix, l.iy], [l.ox, l.oy]]) { const [hx, hy] = apply(S, hx0, hy0); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(hx, hy); ctx.lineWidth = 1; ctx.stroke(); ctx.beginPath(); ctx.arc(hx, hy, hs / 2, 0, Math.PI * 2); ctx.fillStyle = SEL; ctx.fill(); }
    }
    if (h) { const mm = (props.current.scene?.mmPerUnit ?? 1) / v.s, [lx, ly] = apply(S, l.x, l.y); pill(ctx, `${fu(Math.hypot(h.x - lx, h.y - ly) * mm)} ${ul()} · Enter = จบ · คลิกจุดแรก = ปิดเส้น`, h.x, h.y + 16); }
    ctx.restore();
  }
  const screenM = (m: Mat): Mat => { const v = view.current; return mul([v.s, 0, 0, v.s, v.tx, v.ty], m); };
  /** จุดจับ 8 จุดของกรอบหน้า (จอ) — ลำดับตาม AB_HANDLES */
  const artboardHandles = (b0?: Box): [number, number][] => {
    const sc = props.current.scene; if (!sc) return [];
    const v = view.current, b = b0 ?? sc.page;
    return AB_HANDLES.map(([mx, my]) => [(b[0] + ((b[2] - b[0]) * mx) / 2) * v.s + v.tx, (b[1] + ((b[3] - b[1]) * my) / 2) * v.s + v.ty]);
  };
  /** Live Corners: สี่เหลี่ยม (rect) ที่เลือกอยู่ชิ้นเดียว + ใหญ่พอบนจอ → ตำแหน่งจุดมุม 4 จุด (จอ) */
  const cornerInfo = () => {
    const p = props.current, sc = p.scene;
    if (!sc || !p.onCorner || p.selection.length !== 1 || (p.tool !== "select" && p.tool !== "direct")) return null;
    const n = sc.node(p.selection[0]), el = n?.el;
    if (!n || !el || n.effLocked || n.effHidden || (el.localName || el.nodeName).toLowerCase() !== "rect") return null;
    const a = (k: string) => parseFloat(el.getAttribute(k) ?? "0") || 0;
    const x = a("x"), y = a("y"), w = a("width"), h = a("height");
    if (w <= 0 || h <= 0) return null;
    const S = screenM(sc.ctm(el)), ks = matScale(S);
    if (Math.min(w, h) * ks < 36) return null;
    const half = Math.min(w, h) / 2, rx = Math.min(parseFloat(el.getAttribute("rx") ?? el.getAttribute("ry") ?? "0") || 0, half);
    const off = Math.min(half, Math.max(rx, 14 / ks));
    const corners: [number, number, number, number][] = [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]];
    const pts = corners.map(([cx, cy, sx, sy]) => apply(S, cx + sx * off, cy + sy * off));
    return { vid: n.vid, S, w, h, rx, corners, pts, mm: sc.mmPerUnit * matScale(sc.ctm(el)) };
  };
  /** จุด/มือจับใต้เมาส์ของเส้นที่แก้อยู่ */
  const nodeHitAt = (x: number, y: number): { si: number; ni: number; side: "n" | "i" | "o" } | null => {
    const pe = props.current.pathEdit;
    if (!pe) return null;
    const S = screenM(pe.m), tol = props.current.phone ? 12 : 6, sel = new Set(props.current.nodeSel ?? []);
    let best: { si: number; ni: number; side: "n" | "i" | "o"; d: number } | null = null;
    pe.subs.forEach((sp, si) => sp.nodes.forEach((n, ni) => {
      const cands: ["n" | "i" | "o", number, number][] = [["n", n.x, n.y]];
      if (sel.has(`${si}:${ni}`)) cands.push(["i", n.ix, n.iy], ["o", n.ox, n.oy]);
      for (const [side, px, py] of cands) {
        if (side !== "n" && Math.abs(px - n.x) < 1e-9 && Math.abs(py - n.y) < 1e-9) continue;
        const [sx, sy] = apply(S, px, py), dd = Math.hypot(sx - x, sy - y);
        if (dd <= tol && (!best || dd < best.d || (side !== "n" && dd <= best.d))) best = { si, ni, side, d: dd };
      }
    }));
    return best;
  };

  // ── ลาก: ถ่ายภาพชิ้นที่ลากครั้งเดียว ──
  const beginMoveSnapshot = useCallback((vids: string[]) => {
    const sc = props.current.scene, dc = dragCv.current;
    if (!sc || !dc) return 0;
    const t0 = performance.now();
    const ranges: [number, number][] = [];
    for (const v of vids) { const n = sc.node(v); if (n && n.end > n.start) ranges.push([n.start, n.end]); }
    const ctx = dc.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, dc.width, dc.height);
    const { w, h, dpr } = size.current;
    for (const r of ranges) renderItems(ctx, sc, view.current, { w, h, dpr, from: r[0], to: r[1], outline: props.current.outline });
    dragView.current = { ...view.current };
    dc.style.transform = "";
    dc.style.display = "block";
    // ชิ้นเดิมหายจากภาพหลัก (วาดเบื้องหลัง ไม่รอ)
    exclude.current = { ranges };
    fullRender(true);
    return performance.now() - t0;
  }, [fullRender]);

  const endMove = useCallback((commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    exclude.current = null;
    if (d?.kind === "move" && d.started) {
      if (commit && (d.dx || d.dy)) {
        // ภาพลากค้างไว้ที่ตำแหน่งใหม่จนกว่าภาพหลักจะวาดเสร็จ (fullRender ตามมาจาก rev ใหม่)
        dragView.current = { s: view.current.s, tx: view.current.tx, ty: view.current.ty };
        const dc = dragCv.current;
        const shiftX = d.dx * view.current.s, shiftY = d.dy * view.current.s;
        if (dc) dc.style.transform = `translate(${shiftX}px, ${shiftY}px)`;
        props.current.onMoveCommit?.(d.vids, d.dx, d.dy);
        // ถ้าหน้าไม่ได้เปลี่ยน rev (ไม่ได้ย้ายจริง) ก็ยังต้องวาดใหม่
        fullRender(true);
      } else {
        fullRender(true);
      }
    }
    requestUi();
  }, [fullRender, requestUi]);

  const endXf = useCallback((commit: boolean) => {
    const d = drag.current;
    drag.current = null;
    exclude.current = null;
    if (d?.kind === "xf" && d.started) {
      if (commit) {
        dragView.current = { ...view.current };
        props.current.onTransformCommit?.(d.vids, d.m, d.mode);
      }
      if (!commit) { const dc = dragCv.current; if (dc) dc.style.transform = ""; }
      fullRender(true);
    }
    requestUi();
  }, [fullRender, requestUi]);

  useImperativeHandle(ref, () => ({
    fit,
    actual: () => { const { w, h } = size.current; zoomAt((s100()) / view.current.s, w / 2, h / 2); },
    zoomBy: (f, at) => { const { w, h } = size.current; zoomAt(f, at?.x ?? w / 2, at?.y ?? h / 2); },
    zoomToPct: (z) => { const { w, h } = size.current; zoomAt(((z / 100) * s100()) / view.current.s, w / 2, h / 2); },
    fitBox,
    panBy: (dx, dy) => setView({ ...view.current, tx: view.current.tx + dx, ty: view.current.ty + dy }),
    getView: () => ({ ...view.current }),
    zoomPct: pct,
    bench: {
      lastRenderMs: () => lastRenderMs.current,
      whenSettled: () => new Promise<number>((res) => { settledWaiters.current.push(res); if (!job.current && !settleTimer.current) fullRender(true); }),
      dragStart: (vids) => { drag.current = { kind: "move", x: 0, y: 0, vids, started: true, dx: 0, dy: 0, shift: false }; return beginMoveSnapshot(vids); },
      dragTo: (dxPx, dyPx) => { const d = drag.current; if (d?.kind !== "move") return; d.dx = dxPx / view.current.s; d.dy = dyPx / view.current.s; const dc = dragCv.current; if (dc) dc.style.transform = `translate(${dxPx}px, ${dyPx}px)`; requestUi(); },
      dragCancel: () => endMove(false),
    },
  }), [fit, fitBox, zoomAt, setView, beginMoveSnapshot, endMove, fullRender, requestUi]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Space ค้าง = เลื่อน ──
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTypingTarget(e.target as HTMLElement)) {
        if (!space.current) { space.current = true; setCursor(); }
        if ((e.target as HTMLElement)?.tagName !== "BUTTON") e.preventDefault();
      }
      if ((e.key === "Enter" || e.key === "Escape") && pen.current.length && !isTypingTarget(e.target as HTMLElement)) { e.stopPropagation(); e.preventDefault(); finishPen(false); requestUi(); return; }
      if (e.key === "Escape" && drag.current) { e.stopPropagation(); if (drag.current.kind === "move") endMove(false); else if (drag.current.kind === "xf") endXf(false); else { drag.current = null; requestUi(); } }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { space.current = false; setCursor(); } };
    const blur = () => { space.current = false; setCursor(); };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, [endMove, endXf, requestUi, finishPen]); // eslint-disable-line react-hooks/exhaustive-deps
  // เปลี่ยนเครื่องมือกลางคัน = จบเส้นปากกาที่วาดค้าง
  useEffect(() => { if (p.tool !== "pen" && pen.current.length) { finishPen(false); requestUi(); } }, [p.tool, finishPen, requestUi]);
  useEffect(() => { requestUi(); }, [p.pathEdit, p.nodeSel, p.overlay, requestUi]);
  const overlayPaths = useMemo(() => (p.overlay ?? []).map((o) => ({ color: o.color, path: new Path2D(o.d), fill: !!o.fill, m: o.m })), [p.overlay]);
  const overlayRef = useRef(overlayPaths);
  overlayRef.current = overlayPaths;

  /** จุดจับใต้เมาส์ (จอ) */
  const handleAt = (x: number, y: number): Handle | null => {
    const sc = props.current.scene, sel = props.current.selection;
    if (!sc || !sel.length || !props.current.onTransformCommit) return null;
    const t = props.current.tool;
    if (t !== "select" && t !== "direct") return null;
    if (t === "direct" && props.current.pathEdit) return null;
    const b = sc.boxOfMany(sel);
    if (boxEmpty(b)) return null;
    const v = view.current, sb: Box = [b[0] * v.s + v.tx, b[1] * v.s + v.ty, b[2] * v.s + v.tx, b[3] * v.s + v.ty];
    const tol = props.current.phone ? 14 : 6;
    for (const h of ["rot", ...HANDLES] as Handle[]) { const [hx, hy] = handlePos(sb, h); if (Math.abs(x - hx) <= tol && Math.abs(y - hy) <= tol) return h; }
    return null;
  };

  function setCursor(over?: "item" | null) {
    const el = wrap.current;
    if (!el) return;
    const t = props.current.tool;
    el.style.cursor = drag.current?.kind === "pan" ? "grabbing"
      : space.current || t === "hand" ? "grab"
      : t === "zoom" ? "zoom-in"
      : t === "measure" || isDrawTool(t) || t === "pen" || t === "anchor" || t === "scissors" || t === "knife" || t === "shapeBuilder" ? "crosshair"
      : t === "text" ? "text"
      : t === "eyedropper" ? "copy"
      : over === "item" ? "move" : "default";
  }
  useEffect(() => { setCursor(); }, [p.tool]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── ลูกกลิ้ง ──
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
      const dx = e.deltaX * unit, dy = e.deltaY * unit;
      const ctrl = e.ctrlKey || e.metaKey;
      // ทัชแพด: เลื่อนสองนิ้วส่ง deltaX / ค่าทศนิยม / ค่าเล็ก ๆ — เมาส์ลูกกลิ้งส่งเป็นก้าวใหญ่
      const trackpad = e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 40);
      const zoom = props.current.wheelMode === "pan" ? wheelAction(ctrl) === "zoom" : ctrl || e.altKey || !trackpad;
      if (zoom) zoomAt(Math.exp(-dy * (ctrl && trackpad ? 0.01 : 0.0015)), x, y);
      else {
        const v = view.current;
        setView(e.shiftKey && !dx ? { ...v, tx: v.tx - dy } : { ...v, tx: v.tx - dx, ty: v.ty - dy });
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, setView]);

  // ── เมาส์/นิ้ว ──
  const local = (e: { clientX: number; clientY: number }) => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const hitAt = (x: number, y: number, opts: { skip?: Set<string>; includeLocked?: boolean } = {}) => {
    const sc = props.current.scene;
    if (!sc) return -1;
    if (!hitCtx.current) hitCtx.current = document.createElement("canvas").getContext("2d");
    const iso = props.current.isolate ? sc.node(props.current.isolate) : null;
    return hitTest(hitCtx.current!, sc, view.current, x, y, { tolPx: props.current.phone ? 10 : 4, skipVids: opts.skip, includeLocked: opts.includeLocked, range: iso ? [iso.start, iso.end] : null });
  };
  const mode = () => (props.current.tool === "direct" ? "direct" : "group") as "group" | "direct";

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const sc = props.current.scene;
    if (!sc) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const pt = local(e);
    pointers.current.set(e.pointerId, { ...pt, type: e.pointerType });
    if (pointers.current.size === 2) {
      if (drag.current?.kind === "move") endMove(false);
      if (drag.current?.kind === "xf") endXf(false);
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, ...view.current };
      requestUi();
      return;
    }
    if (pointers.current.size > 2) return;
    const tool = props.current.tool;
    const touch = e.pointerType === "touch";
    const panNow = e.button === 1 || space.current || tool === "hand";
    if (panNow) { e.preventDefault(); drag.current = { kind: "pan", x: pt.x, y: pt.y, tx: view.current.tx, ty: view.current.ty }; setCursor(); return; }
    if (e.button !== 0) return;
    // ป้ายชื่ออาร์ตบอร์ด: คลิก = เลือกอันนั้น (ดับเบิลคลิก = ซูมพอดี · onDoubleClick)
    if (sc.multiArtboard) {
      const lh = labelRects.current.find((l) => pt.x >= l.r[0] && pt.x <= l.r[2] && pt.y >= l.r[1] && pt.y <= l.r[3]);
      if (lh) { if (lh.i !== sc.active) { sc.setActiveArtboard(lh.i); props.current.onArtboardPick?.(lh.i); } requestUi(); return; }
    }
    if (touch && props.current.onItemContext && (tool === "select" || tool === "direct") && pointers.current.size === 1) {
      cancelLongPress();
      const sx = pt.x, sy = pt.y, cx = e.clientX, cy = e.clientY;
      longPress.current = { x: sx, y: sy, t: setTimeout(() => {
        longPress.current = null;
        const sc2 = props.current.scene;
        if (pointers.current.size !== 1 || !sc2) return;
        drag.current = null;
        const i = hitAt(sx, sy);
        props.current.onItemContext?.(i < 0 ? null : sc2.items[i].vid, { clientX: cx, clientY: cy });
        requestUi();
      }, 500) };
    }
    // ไม้บรรทัด/เส้นไกด์: กดที่ไม้บรรทัด = ลากเส้นไกด์ใหม่ · กดใกล้เส้นไกด์ (เครื่องมือเลือก) = ลากย้าย/ลากกลับไม้บรรทัดเพื่อลบ
    if (props.current.rulers && props.current.onGuides) {
      const v = view.current, g = props.current.guides ?? { x: [], y: [] };
      if (pt.y < RULER && pt.x > RULER) { drag.current = { kind: "guide", axis: "y", at: (pt.y - v.ty) / v.s, idx: null, over: true }; requestUi(); return; }
      if (pt.x < RULER && pt.y > RULER) { drag.current = { kind: "guide", axis: "x", at: (pt.x - v.tx) / v.s, idx: null, over: true }; requestUi(); return; }
      if (tool === "select" || tool === "direct") {
        const ix = g.x.findIndex((gx) => Math.abs(gx * v.s + v.tx - pt.x) <= 4), iy = ix < 0 ? g.y.findIndex((gy) => Math.abs(gy * v.s + v.ty - pt.y) <= 4) : -1;
        if ((ix >= 0 || iy >= 0) && hitAt(pt.x, pt.y) < 0) { drag.current = ix >= 0 ? { kind: "guide", axis: "x", at: g.x[ix], idx: ix, over: false } : { kind: "guide", axis: "y", at: g.y[iy], idx: iy, over: false }; requestUi(); return; }
      }
    }
    if (tool === "artboard") {
      const k = artboardHandles().findIndex(([x, y]) => Math.hypot(x - pt.x, y - pt.y) <= (touch ? 14 : 8));
      if (k >= 0 && props.current.onArtboard) { drag.current = { kind: "artboard", h: k, x: pt.x, y: pt.y, box0: [...sc.page] as Box, box: [...sc.page] as Box, started: false }; requestUi(); return; }
      // คลิกในกรอบอาร์ตบอร์ด = เลือกอันนั้น · ลาก = ย้าย (ชิ้นงานในกรอบย้ายตาม)
      if (sc.multiArtboard) {
        const v = view.current, qx = (pt.x - v.tx) / v.s, qy = (pt.y - v.ty) / v.s;
        let ai = -1;
        for (let j = sc.artboards.length - 1; j >= 0; j--) { const b = sc.artboards[j].box; if (qx >= b[0] && qx <= b[2] && qy >= b[1] && qy <= b[3]) { ai = j; break; } }
        if (ai >= 0) {
          if (ai !== sc.active) { sc.setActiveArtboard(ai); props.current.onArtboardPick?.(ai); }
          if (props.current.onArtboardMove) drag.current = { kind: "artboard", h: -1, x: pt.x, y: pt.y, box0: [...sc.page] as Box, box: [...sc.page] as Box, started: false };
          requestUi();
        }
      }
      return;
    }
    if (tool === "zoom") { drag.current = { kind: "marquee", x: pt.x, y: pt.y, cx: pt.x, cy: pt.y, add: false, zoom: true }; return; }
    if (tool === "measure") { drag.current = { kind: "measure", x: pt.x, y: pt.y, cx: pt.x, cy: pt.y }; return; }
    if (tool === "eyedropper") {
      const pick = eyedropPick(pt.x, pt.y, e.shiftKey);
      if (pick) props.current.onEyedrop?.(pick.i, { shift: e.shiftKey, pixel: pick.pixel });
      return;
    }
    if (tool === "text") {
      const i = hitAt(pt.x, pt.y);
      let tv: string | null = null;
      for (let n = i >= 0 ? sc.node(sc.items[i].vid) : null; n; n = n.parent) if (n.type === "text") { tv = n.vid; break; }
      drag.current = { kind: "marquee", x: pt.x, y: pt.y, cx: pt.x, cy: pt.y, add: false, zoom: false, text: tv ?? "" };
      return;
    }
    const docPt = { x: (pt.x - view.current.tx) / view.current.s, y: (pt.y - view.current.ty) / view.current.s };
    if (tool === "pen") {
      const ns = pen.current;
      if (ns.length > 1) { const f = ns[0], v = view.current; if (Math.hypot(f.x * v.s + v.tx - pt.x, f.y * v.s + v.ty - pt.y) < (touch ? 14 : 8)) { finishPen(true); requestUi(); return; } }
      // เริ่มที่ปลายเส้นเปิดของชิ้นที่เลือก = วาดต่อจากเส้นนั้น
      const peC = props.current.pathEdit;
      if (!ns.length && peC) {
        const S = screenM(peC.m), tol = touch ? 14 : 8;
        for (let si = 0; si < peC.subs.length && !penCont.current; si++) {
          const sp = peC.subs[si];
          if (sp.closed || sp.nodes.length < 2) continue;
          for (const atStart of [false, true]) {
            const n = atStart ? sp.nodes[0] : sp.nodes[sp.nodes.length - 1];
            const [sx, sy] = apply(S, n.x, n.y);
            if (Math.hypot(sx - pt.x, sy - pt.y) > tol) continue;
            const docSub = transformSubs([atStart ? reverseSub(sp) : sp], peC.m)[0];
            pen.current = docSub.nodes;
            penCont.current = { vid: peC.vid, si };
            requestUi();
            return;
          }
        }
      }
      let q = docPt;
      if (e.shiftKey && ns.length) { const l = ns[ns.length - 1], dx = q.x - l.x, dy = q.y - l.y, a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy); q = { x: l.x + Math.cos(a) * len, y: l.y + Math.sin(a) * len }; }
      ns.push(pnode(q.x, q.y));
      drag.current = { kind: "pen", idx: ns.length - 1 };
      requestUi();
      return;
    }
    if (tool === "scissors") { const i = hitAt(pt.x, pt.y); if (i >= 0) props.current.onScissors?.(i, docPt); return; }
    if (tool === "knife") { drag.current = { kind: "knife", pts: [[pt.x, pt.y]] }; requestUi(); return; }
    if (tool === "shapeBuilder") { drag.current = { kind: "knife", pts: [[pt.x, pt.y]], sb: true, alt: e.altKey }; requestUi(); return; }
    const pe = props.current.pathEdit;
    if (pe && (tool === "direct" || tool === "anchor")) {
      const nh = nodeHitAt(pt.x, pt.y);
      if (tool === "anchor") {
        if (nh && nh.side === "n") { props.current.onAnchorClick?.(pe.vid, docPt, `${nh.si}:${nh.ni}`, e.altKey); return; }
        const i = hitAt(pt.x, pt.y);
        if (i >= 0 && sc.items[i].vid === pe.vid) { props.current.onAnchorClick?.(pe.vid, docPt, null, false); return; }
      } else if (nh) {
        const key = `${nh.si}:${nh.ni}`;
        if (nh.side === "n" && e.altKey) { props.current.onAnchorClick?.(pe.vid, docPt, key, true); return; }
        const cur = props.current.nodeSel ?? [];
        let keys = cur;
        if (nh.side === "n") {
          if (e.shiftKey) { props.current.onNodeSel?.([key], "toggle"); return; }
          if (!cur.includes(key)) { keys = [key]; props.current.onNodeSel?.(keys, "set"); }
        }
        drag.current = { kind: "node", x: pt.x, y: pt.y, vid: pe.vid, keys: nh.side === "n" ? keys : [], handle: nh.side === "n" ? null : { si: nh.si, ni: nh.ni, side: nh.side }, base: cloneSubs(pe.subs), preview: null, alt: e.altKey };
        return;
      }
    }
    if (tool === "anchor") { const i = hitAt(pt.x, pt.y); if (i >= 0) props.current.onSelect?.([sc.items[i].vid], "set"); return; }
    if (isDrawTool(tool)) { drag.current = { kind: "draw", shape: tool, x: pt.x, y: pt.y, cx: pt.x, cy: pt.y, shift: e.shiftKey, alt: e.altKey }; return; }
    // Live Corners: ลากจุดมุมมนของสี่เหลี่ยม
    const ci = space.current ? null : cornerInfo();
    if (ci) {
      const k = ci.pts.findIndex(([x, y]) => Math.hypot(x - pt.x, y - pt.y) <= (touch ? 12 : 6));
      if (k >= 0) {
        const [cx, cy, sx, sy] = ci.corners[k];
        drag.current = { kind: "corner", vid: ci.vid, iS: inv(ci.S), cx, cy, sx, sy, max: Math.min(ci.w, ci.h) / 2, r: ci.rx, key: `corner:${ci.vid}:${Date.now()}`, started: false, x: pt.x, y: pt.y, mm: ci.mm };
        return;
      }
    }
    // จุดจับย่อขยาย/หมุน
    const hh = space.current ? null : handleAt(pt.x, pt.y);
    if (hh) {
      const sel0 = props.current.selection.filter((v) => !sc.node(v)?.effLocked);
      if (sel0.length) { drag.current = { kind: "xf", mode: hh === "rot" ? "rotate" : "scale", handle: hh, x: pt.x, y: pt.y, vids: sel0, box: sc.boxOfMany(sel0), started: false, m: [1, 0, 0, 1, 0, 0], info: "" }; return; }
    }
    // เลือก
    const sel = props.current.selection;
    const idx = hitAt(pt.x, pt.y, e.altKey ? { skip: new Set(sel.flatMap((v) => leafVidsOf(sc, v))) } : {});
    if (idx < 0) {
      const lockedIdx = hitAt(pt.x, pt.y, { includeLocked: true });
      if (lockedIdx >= 0 && sc.items[lockedIdx].locked && !touch) props.current.onLockedHit?.(sc.items[lockedIdx].vid);
      if (touch) { drag.current = { kind: "pan", x: pt.x, y: pt.y, tx: view.current.tx, ty: view.current.ty }; return; }
      drag.current = { kind: "marquee", x: pt.x, y: pt.y, cx: pt.x, cy: pt.y, add: e.shiftKey, zoom: false };
      return;
    }
    const target = sc.pickTarget(sc.items[idx].vid, mode(), props.current.isolate);
    if (!target) return;
    if (e.shiftKey) { props.current.onSelect?.([target], "toggle"); return; }
    const already = sel.includes(target);
    if (touch && !already) { props.current.onSelect?.([target], "set"); drag.current = { kind: "pan", x: pt.x, y: pt.y, tx: view.current.tx, ty: view.current.ty }; return; }
    if (!already) props.current.onSelect?.([target], "set");
    const vids = (already ? sel : [target]).filter((v) => !sc.node(v)?.effLocked);
    drag.current = { kind: "move", x: pt.x, y: pt.y, vids, started: false, dx: 0, dy: 0, shift: false };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = local(e);
    if (longPress.current && (Math.hypot(pt.x - longPress.current.x, pt.y - longPress.current.y) > 8 || pointers.current.size > 1)) cancelLongPress();
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { ...pt, type: e.pointerType });
    const d = drag.current;
    if (!d && props.current.tool === "pen" && pen.current.length) { penHover.current = pt; requestUi(); return; }
    if (!d && props.current.tool === "eyedropper" && e.pointerType !== "touch") { loupe.current = { ...pt, hex: screenPixel(pt.x, pt.y) ?? null }; requestUi(); }
    if (d?.kind === "pen") {
      const n = pen.current[d.idx];
      if (!n) return;
      const v = view.current, q = { x: (pt.x - v.tx) / v.s, y: (pt.y - v.ty) / v.s };
      if (Math.hypot(q.x - n.x, q.y - n.y) * v.s < 3) return;
      n.ox = q.x; n.oy = q.y; n.ix = 2 * n.x - q.x; n.iy = 2 * n.y - q.y;
      requestUi();
      return;
    }
    if (d?.kind === "node") {
      const pe = props.current.pathEdit;
      if (!pe) return;
      if (!d.preview && Math.hypot(pt.x - d.x, pt.y - d.y) < 3) return;
      const v = view.current, im = inv(pe.m);
      let ddx = (pt.x - d.x) / v.s, ddy = (pt.y - d.y) / v.s;
      if (e.shiftKey && !d.handle) { const a = Math.round(Math.atan2(ddy, ddx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(ddx, ddy) * Math.cos(Math.atan2(ddy, ddx) - a); ddx = Math.cos(a) * len; ddy = Math.sin(a) * len; }
      // ดูดติดจุด: จุดที่ลากดูดเข้าหาจุดยึดของชิ้นอื่น/จุดอื่นในเส้นเดียวกัน (Ctrl ค้าง = ปิด)
      d.ptHit = null;
      const sc0 = props.current.scene;
      if (!d.handle && d.keys.length && sc0 && props.current.snap !== false && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (d.ptG === undefined) {
          const pts = anchorTargets(sc0, (it) => it.vid !== d.vid), sel = new Set(d.keys);
          d.base.forEach((sp, si) => sp.nodes.forEach((n, ni) => { if (!sel.has(`${si}:${ni}`)) { const [x, y] = apply(pe.m, n.x, n.y); pts.push(x, y); } }));
          d.ptG = pointGrid(pts, 12 / v.s);
        }
        const [si, ni] = d.keys[0].split(":").map(Number), n0 = d.base[si]?.nodes[ni];
        if (n0 && d.ptG) { const r = snapPoints(apply(pe.m, n0.x, n0.y), ddx, ddy, d.ptG, 6 / v.s); if (r.hit) { ddx = r.dx; ddy = r.dy; d.ptHit = r.hit; } }
      }
      const lx = im[0] * ddx + im[2] * ddy, ly = im[1] * ddx + im[3] * ddy;
      const subs = cloneSubs(d.base);
      if (d.handle) {
        const n = subs[d.handle.si]?.nodes[d.handle.ni];
        if (n) {
          if (d.handle.side === "o") { n.ox += lx; n.oy += ly; if (!d.alt && !e.altKey) { const len = Math.hypot(n.ix - n.x, n.iy - n.y), ang = Math.atan2(n.oy - n.y, n.ox - n.x); if (len > 1e-9) { n.ix = n.x - Math.cos(ang) * len; n.iy = n.y - Math.sin(ang) * len; } } }
          else { n.ix += lx; n.iy += ly; if (!d.alt && !e.altKey) { const len = Math.hypot(n.ox - n.x, n.oy - n.y), ang = Math.atan2(n.iy - n.y, n.ix - n.x); if (len > 1e-9) { n.ox = n.x - Math.cos(ang) * len; n.oy = n.y - Math.sin(ang) * len; } } }
        }
      } else for (const k of d.keys) { const [si, ni] = k.split(":").map(Number), n = subs[si]?.nodes[ni]; if (!n) continue; n.x += lx; n.y += ly; n.ix += lx; n.iy += ly; n.ox += lx; n.oy += ly; }
      d.preview = subs;
      requestUi();
      return;
    }
    if (!d) {
      // ชี้เมาส์ = ไฮไลต์ชิ้น (ทำเฟรมละครั้ง)
      if (e.pointerType === "mouse" && !hoverRaf.current && (props.current.tool === "select" || props.current.tool === "direct") && !space.current) {
        hoverRaf.current = requestAnimationFrame(() => {
          hoverRaf.current = 0;
          const sc = props.current.scene;
          if (!sc) return;
          const ci = cornerInfo();
          if (ci && ci.pts.some(([x, y]) => Math.hypot(x - pt.x, y - pt.y) <= 6)) { if (wrap.current) wrap.current.style.cursor = "pointer"; return; }
          const hh = handleAt(pt.x, pt.y);
          if (hh) { if (wrap.current) wrap.current.style.cursor = HANDLE_CURSOR[hh]; return; }
          const i = hitAt(pt.x, pt.y);
          const t = i >= 0 ? sc.pickTarget(sc.items[i].vid, mode(), props.current.isolate) : null;
          setCursor(t ? "item" : null);
          if (t !== lastHover.current) { lastHover.current = t; props.current.onHover?.(t); }
        });
      }
      return;
    }
    if (d.kind === "pinch") {
      const ps = [...pointers.current.values()];
      if (ps.length < 2) return;
      const [a, b] = ps;
      const dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const f = dist / Math.max(d.d, 1);
      const s = d.s * f;
      setView({ s, tx: mx - (d.mx - d.tx) * f, ty: my - (d.my - d.ty) * f });
      return;
    }
    if (d.kind === "pan") { setView({ ...view.current, tx: d.tx + pt.x - d.x, ty: d.ty + pt.y - d.y }); return; }
    if (d.kind === "marquee" || d.kind === "measure") { d.cx = pt.x; d.cy = pt.y; requestUi(); return; }
    if (d.kind === "artboard") {
      if (!d.started && Math.hypot(pt.x - d.x, pt.y - d.y) < 2) return;
      d.started = true;
      const v = view.current, dx = (pt.x - d.x) / v.s, dy = (pt.y - d.y) / v.s, b = [...d.box0] as Box;
      if (d.h < 0) { d.box = [d.box0[0] + dx, d.box0[1] + dy, d.box0[2] + dx, d.box0[3] + dy]; requestUi(); return; }
      const [mx, my] = AB_HANDLES[d.h];
      if (mx === 0) b[0] = Math.min(b[0] + dx, b[2] - 1e-3); else if (mx === 2) b[2] = Math.max(b[2] + dx, b[0] + 1e-3);
      if (my === 0) b[1] = Math.min(b[1] + dy, b[3] - 1e-3); else if (my === 2) b[3] = Math.max(b[3] + dy, b[1] + 1e-3);
      if (e.shiftKey && mx !== 1 && my !== 1) { // มุม + Shift = คงสัดส่วน
        const r = (d.box0[2] - d.box0[0]) / (d.box0[3] - d.box0[1]), w = b[2] - b[0], h = b[3] - b[1];
        if (w / h > r) { const nh = w / r; if (my === 0) b[1] = b[3] - nh; else b[3] = b[1] + nh; } else { const nw = h * r; if (mx === 0) b[0] = b[2] - nw; else b[2] = b[0] + nw; }
      }
      d.box = b; requestUi();
      return;
    }
    if (d.kind === "corner") {
      if (!d.started && Math.hypot(pt.x - d.x, pt.y - d.y) < 2) return;
      d.started = true;
      const [lx, ly] = apply(d.iS, pt.x, pt.y);
      d.r = Math.max(0, Math.min(d.max, ((lx - d.cx) * d.sx + (ly - d.cy) * d.sy) / 2));
      props.current.onCorner?.(d.vid, d.r, d.key);
      requestUi();
      return;
    }
    if (d.kind === "guide") { const v = view.current; d.at = d.axis === "x" ? (pt.x - v.tx) / v.s : (pt.y - v.ty) / v.s; d.over = d.axis === "x" ? pt.x < RULER : pt.y < RULER; requestUi(); return; }
    if (d.kind === "knife") { const l = d.pts[d.pts.length - 1]; if (Math.hypot(pt.x - l[0], pt.y - l[1]) >= 3) { d.pts.push([pt.x, pt.y]); requestUi(); } return; }
    if (d.kind === "xf") {
      if (!d.started) { if (Math.hypot(pt.x - d.x, pt.y - d.y) < 3) return; d.started = true; beginMoveSnapshot(d.vids); }
      const v = view.current, doc = (x: number, y: number) => ({ x: (x - v.tx) / v.s, y: (y - v.ty) / v.s });
      const r = handleMatrix(d.mode, d.handle, d.box, doc(d.x, d.y), doc(pt.x, pt.y), e.shiftKey, e.altKey);
      d.m = r.m;
      const mm = props.current.scene?.mmPerUnit ?? 1;
      d.info = d.mode === "rotate" ? `หมุน ${Math.round(r.deg * 10) / 10}°` : `${fu(Math.abs((d.box[2] - d.box[0]) * r.sx) * mm)} × ${fu(Math.abs((d.box[3] - d.box[1]) * r.sy) * mm)} ${ul()}`;
      const V: Mat = [v.s, 0, 0, v.s, v.tx, v.ty];
      const sm = mul(mul(V, r.m), inv(V));
      const dc = dragCv.current;
      if (dc) dc.style.transform = `matrix(${sm.join(",")})`;
      requestUi();
      return;
    }
    if (d.kind === "draw") { d.cx = pt.x; d.cy = pt.y; d.shift = e.shiftKey; d.alt = e.altKey; requestUi(); return; }
    if (d.kind === "move") {
      let dxp = pt.x - d.x, dyp = pt.y - d.y;
      if (!d.started) {
        if (Math.hypot(dxp, dyp) < (e.pointerType === "touch" ? 8 : 3)) return;
        if (!d.vids.length) { const sc = props.current.scene; const lv = props.current.selection.find((v) => sc?.node(v)?.effLocked); if (lv) props.current.onLockedHit?.(lv); drag.current = null; return; }
        d.started = true;
        beginMoveSnapshot(d.vids);
        const sc = props.current.scene;
        if (sc && props.current.snap !== false) {
          const moving = new Set<string>();
          const add = (v: string) => { const n = sc.node(v); if (!n || moving.has(v)) return; moving.add(v); n.children.forEach((c) => add(c.vid)); };
          d.vids.forEach(add);
          d.box0 = sc.boxOfMany(d.vids);
          d.snapT = snapTargets([...(sc.multiArtboard ? sc.artboards.map((a) => a.box) : [sc.page]), ...sc.items.filter((it) => !it.hidden && !moving.has(it.vid)).map((it) => it.bb)], 30000, props.current.guides);
          // ดูดติดจุด: จุดยึดของชิ้นที่ลาก → จุดยึดของชิ้นอื่น (จำกัด 60,000 จุดกันช้า)
          d.ptG = pointGrid(anchorTargets(sc, (it) => !moving.has(it.vid)), 12 / view.current.s);
          const refs: number[] = [], b0 = d.box0;
          for (const it of sc.items) if (moving.has(it.vid) && !it.hidden) sc.anchorsOf(it, refs, 4000);
          refs.push(b0[0], b0[1], b0[2], b0[1], b0[2], b0[3], b0[0], b0[3], (b0[0] + b0[2]) / 2, (b0[1] + b0[3]) / 2);
          d.refs = refs;
        }
      }
      if (e.shiftKey) { // ล็อกแนว 0 / 45 / 90°
        const ang = Math.round(Math.atan2(dyp, dxp) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dxp, dyp) * Math.cos(Math.atan2(dyp, dxp) - ang);
        dxp = Math.round(Math.cos(ang) * len); dyp = Math.round(Math.sin(ang) * len);
      }
      d.dx = dxp / view.current.s; d.dy = dyp / view.current.s;
      d.guides = undefined; d.ptHit = null;
      if (d.box0 && d.snapT && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        // ดูดติด (กด Ctrl ค้าง = ปิดชั่วคราว) — จุดชนจุดก่อน แล้วค่อยขอบ/กลางกรอบ
        const pr = d.ptG && d.refs ? snapPoints(d.refs, d.dx, d.dy, d.ptG, 6 / view.current.s) : null;
        if (pr?.hit) { d.dx = pr.dx; d.dy = pr.dy; d.ptHit = pr.hit; }
        else { const r = snapMove(d.box0, d.dx, d.dy, d.snapT, 6 / view.current.s); d.dx = r.dx; d.dy = r.dy; d.guides = r.guides; }
        dxp = d.dx * view.current.s; dyp = d.dy * view.current.s;
      }
      const dc = dragCv.current;
      if (dc) dc.style.transform = `translate(${dxp}px, ${dyp}px)`;
      requestUi();
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelLongPress();
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pinch") { if (pointers.current.size < 2) drag.current = null; return; }
    if (d.kind === "pen") { drag.current = null; requestUi(); return; }
    if (d.kind === "node") { drag.current = null; if (d.preview) props.current.onPathDrag?.(d.vid, d.preview, d.handle ? "handle" : "node"); requestUi(); return; }
    const sc = props.current.scene;
    if (d.kind === "pan") {
      drag.current = null; setCursor();
      // แตะที่ว่างบนมือถือ (ไม่ได้ลาก) = เลิกเลือก
      const pt = local(e);
      if (e.pointerType === "touch" && Math.hypot(pt.x - d.x, pt.y - d.y) < 6 && sc && hitAt(pt.x, pt.y) < 0 && props.current.selection.length) props.current.onSelect?.([], "set");
      return;
    }
    if (d.kind === "move") {
      if (d.started) endMove(true);
      else drag.current = null;
      return;
    }
    if (d.kind === "xf") { if (d.started) endXf(true); else { drag.current = null; requestUi(); } return; }
    if (d.kind === "measure") { drag.current = null; requestUi(); return; }
    if (d.kind === "corner") { drag.current = null; requestUi(); return; }
    if (d.kind === "artboard") {
      drag.current = null; requestUi();
      if (!d.started) return;
      if (d.h < 0) props.current.onArtboardMove?.(props.current.scene?.active ?? 0, d.box[0] - d.box0[0], d.box[1] - d.box0[1]);
      else props.current.onArtboard?.(d.box);
      return;
    }
    if (d.kind === "guide") {
      drag.current = null; requestUi();
      const g = props.current.guides ?? { x: [], y: [] };
      const list = [...g[d.axis]];
      if (d.idx != null) list.splice(d.idx, 1);
      if (!d.over) list.push(Math.round(d.at * 1000) / 1000);
      if (d.idx != null || !d.over) props.current.onGuides?.({ ...g, [d.axis]: list });
      return;
    }
    if (d.kind === "knife") {
      drag.current = null; requestUi();
      const v = view.current;
      const ptsDoc = d.pts.map(([x, y]) => ({ x: (x - v.tx) / v.s, y: (y - v.ty) / v.s }));
      if (d.sb) props.current.onShapeBuild?.(ptsDoc, !!d.alt);
      else if (d.pts.length >= 2) props.current.onKnife?.(ptsDoc);
      return;
    }
    if (d.kind === "draw") {
      drag.current = null; requestUi();
      const { a, b } = constrainDraw(d.shape, d.x, d.y, d.cx, d.cy, d.shift, d.alt);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 4) return;
      const v = view.current, doc = (q: { x: number; y: number }) => ({ x: (q.x - v.tx) / v.s, y: (q.y - v.ty) / v.s });
      props.current.onDraw?.(d.shape, doc(a), doc(b));
      return;
    }
    if (d.kind === "marquee") {
      drag.current = null;
      const w = Math.abs(d.cx - d.x), h = Math.abs(d.cy - d.y);
      const v = view.current;
      if (d.text !== undefined) {
        // คลิก = ข้อความจุด (หรือแก้ข้อความเดิม) · ลาก = กล่องข้อความ
        if (w < 6 && h < 6) props.current.onTextAt?.({ x: (d.x - v.tx) / v.s, y: (d.y - v.ty) / v.s }, d.text || null);
        else {
          const box: Box = [(Math.min(d.x, d.cx) - v.tx) / v.s, (Math.min(d.y, d.cy) - v.ty) / v.s, (Math.max(d.x, d.cx) - v.tx) / v.s, (Math.max(d.y, d.cy) - v.ty) / v.s];
          props.current.onTextAt?.({ x: box[0], y: box[1] }, null, box);
        }
        requestUi();
        return;
      }
      if (d.zoom) {
        if (w < 5 && h < 5) zoomAt(e.altKey ? 0.5 : 2, d.x, d.y);
        else fitBox([(Math.min(d.x, d.cx) - v.tx) / v.s, (Math.min(d.y, d.cy) - v.ty) / v.s, (Math.max(d.x, d.cx) - v.tx) / v.s, (Math.max(d.y, d.cy) - v.ty) / v.s]);
        requestUi();
        return;
      }
      const pe = props.current.pathEdit;
      if (pe && props.current.tool === "direct" && !(w < 3 && h < 3)) {
        const S = screenM(pe.m), x0 = Math.min(d.x, d.cx), x1 = Math.max(d.x, d.cx), y0 = Math.min(d.y, d.cy), y1 = Math.max(d.y, d.cy);
        const keys: string[] = [];
        pe.subs.forEach((sp, si) => sp.nodes.forEach((n, ni) => { const [x, y] = apply(S, n.x, n.y); if (x >= x0 && x <= x1 && y >= y0 && y <= y1) keys.push(`${si}:${ni}`); }));
        if (keys.length) { props.current.onNodeSel?.(keys, d.add ? "add" : "set"); requestUi(); return; }
      }
      if (w < 3 && h < 3) { if (pe && props.current.nodeSel?.length && props.current.tool === "direct") { props.current.onNodeSel?.([], "set"); requestUi(); return; } if (!d.add) props.current.onSelect?.([], "set"); requestUi(); return; }
      if (sc) {
        const box: Box = [(Math.min(d.x, d.cx) - v.tx) / v.s, (Math.min(d.y, d.cy) - v.ty) / v.s, (Math.max(d.x, d.cx) - v.tx) / v.s, (Math.max(d.y, d.cy) - v.ty) / v.s];
        props.current.onSelect?.(marqueeHits(sc, box, mode(), props.current.isolate), d.add ? "add" : "set");
      }
      requestUi();
    }
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const sc = props.current.scene;
    const t = props.current.tool;
    if (!sc) return;
    { const lp = local(e), lh = labelRects.current.find((l) => lp.x >= l.r[0] && lp.x <= l.r[2] && lp.y >= l.r[1] && lp.y <= l.r[3]); if (lh && sc.artboards[lh.i]) { fitBox(sc.artboards[lh.i].box); return; } }
    if (t === "hand") { fit(); return; }
    if (t === "pen") { if (pen.current.length > 2) pen.current.pop(); finishPen(false); requestUi(); return; }
    if (t === "zoom") { const { w, h } = size.current; zoomAt(s100() / view.current.s, w / 2, h / 2); return; }
    if (t !== "select" && t !== "direct") return;
    const pt = local(e);
    const i = hitAt(pt.x, pt.y);
    if (i < 0) { if (props.current.isolate) props.current.onIsolate?.(null); return; }
    const hitNode = sc.node(sc.items[i].vid);
    // ดับเบิลคลิกข้อความ = พิมพ์แก้ตรงบนผ้าใบ (แบบ Illustrator)
    for (let n = hitNode; n && props.current.onTextAt; n = n.parent) if (n.type === "text" && !n.effLocked) { const v = view.current; props.current.onTextAt({ x: (pt.x - v.tx) / v.s, y: (pt.y - v.ty) / v.s }, n.vid); return; }
    if (hitNode?.type === "image" && props.current.onImageOpen) { props.current.onImageOpen(hitNode.vid, { x: e.clientX, y: e.clientY }); return; }
    const target = sc.pickTarget(sc.items[i].vid, "group", props.current.isolate);
    const n = sc.node(target);
    if (n && n.children.length) props.current.onIsolate?.(n.vid);
  };
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const sc = props.current.scene, cb = props.current.onItemContext;
    if (!sc || !cb) return;
    const pt = local(e);
    const i = hitAt(pt.x, pt.y);
    cb(i < 0 ? null : sc.items[i].vid, { clientX: e.clientX, clientY: e.clientY });
  };

  useEffect(() => () => {
    if (job.current) cancelAnimationFrame(job.current.raf);
    if (settleTimer.current) clearTimeout(settleTimer.current);
    cancelAnimationFrame(uiRaf.current); cancelAnimationFrame(hoverRaf.current); cancelAnimationFrame(zoomCb.current); uiRaf.current = 0; hoverRaf.current = 0; zoomCb.current = 0;
  }, []);

  return (
    <div ref={wrap} className={`absolute inset-0 select-none overflow-hidden ${p.className ?? ""}`} style={{ touchAction: "none", overscrollBehavior: "contain" }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onPointerLeave={() => { if (loupe.current) { loupe.current = null; requestUi(); } if (!drag.current && lastHover.current) { lastHover.current = null; props.current.onHover?.(null); } }}
      onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}
      role="application" aria-label="ผ้าใบ Vector Editor">
      <canvas ref={front} className="pointer-events-none absolute left-0 top-0" style={{ transformOrigin: "0 0", willChange: "transform" }} />
      <canvas ref={dragCv} className="pointer-events-none absolute left-0 top-0" style={{ transformOrigin: "0 0", display: "none", willChange: "transform" }} />
      <canvas ref={ui} className="pointer-events-none absolute left-0 top-0" />
    </div>
  );
});

function leafVidsOf(sc: VectorScene, vid: string): string[] {
  const out: string[] = [];
  const n = sc.node(vid);
  if (!n) return out;
  for (let i = n.start; i < n.end; i++) out.push(sc.items[i].vid);
  return out;
}

export function fmtMm(v: number): string {
  const a = Math.abs(v);
  return String(parseFloat(v.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : 2)));
}

function pill(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, bg = SEL) {
  ctx.font = "11px 'IBM Plex Sans Thai', system-ui, sans-serif";
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = bg;
  const x = cx - w / 2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, 18, 4); else ctx.rect(x, y, w, 18);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 6, y + 9.5);
}
