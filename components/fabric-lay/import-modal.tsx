"use client";
/**
 * ✂️ โยนไฟล์แพทเทิร์น → เลือกชิ้นบนภาพไฟล์ + เช็กขนาด ก่อนเพิ่มเข้าแบบตัด (เจ้าของขอ 2026-11-30 · รอบ 2 "เลือกเองบนภาพ")
 *   อ่านได้: .ai (บันทึกแบบ PDF Compatible · .ai รุ่นเก่าแปลงผ่าน Ghostscript ให้เอง) · .eps · .pdf (ทุกหน้า สูงสุด 10) · .dxf (AAMA/ASTM จาก CLO3D หรือเส้นล้วน) · .svg
 *     .eps / .ai รุ่นเก่า → lib/eps-convert (Ghostscript ในเบราว์เซอร์ · โหลด ~16MB ครั้งแรก) → PDF → ทางเดียวกับ .pdf
 *     .ai/.pdf → lib/pdf-to-svg (MuPDF · โหลดตอนใช้) → lib/pattern-shape parseSvgShapes (ได้รูปปิด + เส้นเปิด) · .dxf → lib/pattern-dxf-import
 *   ภาพไฟล์ทั้งแผ่น: กดที่ชิ้นเพื่อเลือก/เอาออก · ลากกรอบ (เมาส์ · เริ่มจากพื้นว่างรอบภาพก็ได้) = เลือก/เอาออกหลายชิ้น
 *     พื้นที่งาน = ของกลาง WorkStage (2026-12-14): Ctrl+ลูกกลิ้ง/ถ่างนิ้ว ซูม · Space ค้าง/ปุ่มกลางเมาส์/ปุ่มมือ ลากเลื่อน · Ctrl+0 พอดี · แผนที่ย่อ · จำซูมต่อคน ("fabric-lay-import")
 *   รูปที่อยู่ในชิ้นที่เลือก (ช่องสอดหู · รูหมุด) = รูเจาะของชิ้นนั้นให้เอง · เส้นเปิดในชิ้น (เส้นพับ/เส้นกลาง) = เส้นใน (piece.inner)
 *   ชิ้นซ้อนกัน (เจ้าของขอ 2026-12-10): ป้าย "ซ้อน" บนภาพ · กดตรงที่ซ้อน = ป๊อปเลือก รวมเป็นชิ้นเดียว (เส้นนอกรวม · unionPolys) / ชิ้นเหมือนกัน → 1 ชิ้น ×จำนวน (sameOutline)
 *     / เลือกทีละชิ้น · "ย้อนการรวม" กู้กลับได้ · ชิ้นเล็กในชิ้นใหญ่ (กดที่รู) เลือกได้ว่าเป็น รูเจาะ / เส้นใน / ชิ้นแยก
 *   ขนาดอ่านจากไฟล์ (1:1) · ปรับ % ทั้งไฟล์ · "วัดเส้นจริง 1 ชิ้น" · แก้ทีละชิ้น · ชื่อชิ้นเลือก/พิมพ์ · ส่วนของกระเป๋าเดาจากชื่อแล้วจากรูปทรง
 *   รอบ 3 (เจ้าของขอ 2026-12-15):
 *     · ป้าย "ซ้อน" ซ่อนเป็นค่าเริ่มต้น (เหลือจุดส้ม) · ปุ่มโชว์ป้าย จำต่อคน
 *     · ShapeBuilder (lib/poly-faces): เลือกชิ้นที่ทับกัน → แบ่งเป็นช่อง · ลากผ่านช่อง = รวม · Alt/โหมดลบ = ลบช่อง · ปุ่มลัด รวม / ตัดส่วนที่ทับออก / เอาแค่ส่วนที่ทับ · ย้อนได้
 *     · แก้จุดชิ้นก่อนเพิ่ม = ตัววาดชิ้นกลาง ShapeEditor (initialEdit)
 *     · รายการขวาแบบแถวสั้น (กดแถว = เปิดช่องแก้) · ติ๊กหลายชิ้นแล้วตั้งส่วนพร้อมกัน
 *     · จำการเลือกต่อไฟล์ (saved / onState → lib/fabric-lay-import · หน้าแบบตัดเก็บใน defaults.imports) · ชิ้นที่เพิ่มไปแล้วขึ้น ✓
 * ใช้ที่: components/fabric-lay/pattern-editor (ปุ่ม "โยนไฟล์" + "เลือกชิ้นต่อ" ในไฟล์ต้นฉบับ) · components/pattern-studio (ปุ่ม "นำเข้าไฟล์") · app/fabric-calc/pattern-bom
 */
import { useEffect, useMemo, useRef, useState, type ComponentProps, type HTMLAttributes, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { WorkStage, useWorkStage, type WorkStageState } from "@/components/work-stage";
import { overflows } from "@/lib/work-stage";
import { useUserPref } from "@/lib/use-user-pref";
import {
  LAY_PARTS, MAX_COUNT, PIECE_NAMES, guessPartFromName, newId, partFromShapeType, partLabel, partLabelEn, pointInPoly, polyArea, polyBoxOf, polysOverlap, sameOutline, scalePctFromMeasure, scalePiece, unionPolys,
  type LayPart, type LayPiece,
} from "@/lib/fabric-lay";
import { flattenShape, moveShape, normalizeShape, parseSvgShapes, polyD, shapeArea, shapeBox, shapeInside, type Pt, type Shape } from "@/lib/pattern-shape";
import { parseDxfPattern, type DxfUnit } from "@/lib/pattern-dxf-import";
import { guessPieceTypes } from "@/lib/pattern-import-assist";
import { arrange, dissolve, facesFor, type Face, type Region } from "@/lib/poly-faces";
import { roundDeep, type ImportMeta, type ImportState } from "@/lib/fabric-lay-import";

const ShapeEditor = dynamic(() => import("@/components/pattern-sheet/shape-editor").then((m) => m.ShapeEditor), { ssr: false });

type Item = {
  id: string; src: string; shape: Shape; holes: Shape[]; poly: Pt[]; box: { x: number; y: number; w: number; h: number }; area: number;
  page: number; small: boolean; frame: boolean; parent: string | null;
  name: string; part: LayPart; count: number; allow: number | null;
};
type Data = { items: Item[]; lines: Pt[][]; W: number; H: number; pages: number; dxf: { unit: DxfUnit; detected: DxfUnit | null } | null };
type Meta = ImportMeta;
/** ShapeBuilder: ช่องจากชิ้นต้นทาง · group = ช่องไหนรวมกัน · del = ช่องที่ลบทิ้ง */
type Build = { src: string[]; faces: Face[]; group: number[]; del: boolean[]; hist: { group: number[]; del: boolean[] }[] };
const MAX_BUILD = 12;
const GROUP_FILL = ["#c7d2fe", "#bbf7d0", "#fde68a", "#fbcfe8", "#a5f3fc", "#ddd6fe", "#fed7aa", "#d9f99d"];

const r1 = (n: number) => Math.round(n * 10) / 10;
const SMALL = 3;          // ด้านยาวไม่ถึง 3 ซม. = น่าจะเป็นตัวหนังสือ / รอยบาก / รู
const PAGE_GAP = 6;       // ซม. ระหว่างหน้า (PDF หลายหน้า วางเรียงลงล่าง)
const DXF_UNITS: { key: DxfUnit; th: string }[] = [{ key: "mm", th: "มิลลิเมตร" }, { key: "cm", th: "เซนติเมตร" }, { key: "inch", th: "นิ้ว" }];
const extOf = (f: File) => f.name.split(".").pop()?.toLowerCase() ?? "";
export const IMPORT_EXTS = ["ai", "eps", "pdf", "dxf", "svg"];

type RawPage = { pieces: { shape: Shape; holes: Shape[]; name?: string; count?: number; allow?: number }[]; lines: Pt[][] };

async function readPages(file: File, unit: DxfUnit | null): Promise<{ pages: RawPage[]; dxf: Data["dxf"] }> {
  const ext = extOf(file);
  if (ext === "dxf") {
    const r = parseDxfPattern(await file.text(), unit ?? undefined);
    if (!r) throw new Error("อ่านไฟล์ DXF ไม่ได้ — ต้องเป็น DXF แบบข้อความ (ASCII) เช่น ส่งออกจาก CLO3D เป็น DXF (AAMA/ASTM)");
    const lines: Pt[][] = [];
    const pieces = r.pieces.map((p) => {
      const b = shapeBox(p.shape), dx = p.at[0] - b.x, dy = p.at[1] - b.y;   // ชิ้น DXF เก็บแยกกรอบ → วางตามตำแหน่งในไฟล์
      for (const L of p.inner) lines.push(L.pts.map(([x, y]) => [x + dx, y + dy] as Pt));
      return { shape: moveShape(p.shape, dx, dy), holes: p.holes.map((h) => moveShape(h, dx, dy)), name: p.name, count: p.count, allow: p.allow };
    });
    return { pages: [{ pieces, lines }], dxf: { unit: r.unit, detected: r.detected } };
  }
  if (ext === "svg") {
    const r = parseSvgShapes(await file.text());
    return { pages: [{ pieces: r?.pieces ?? [], lines: r?.lines ?? [] }], dxf: null };
  }
  if (ext === "ai" || ext === "pdf" || ext === "eps") {
    const raw = new Uint8Array(await file.arrayBuffer());
    const { pdfPagesToSvg } = await import("@/lib/pdf-to-svg");
    const viaGs = async () => { const { epsToPdf } = await import("@/lib/eps-convert"); return pdfPagesToSvg(await epsToPdf(raw), 10); };
    let svgs;
    try { svgs = ext === "eps" ? await viaGs() : await pdfPagesToSvg(raw, 10); }
    catch (e) {
      let m = e instanceof Error ? e.message : "";
      // .ai รุ่นเก่า (ไม่ได้ติ๊ก PDF Compatible) = ไฟล์ PostScript → ลองแปลงผ่าน Ghostscript อีกทาง
      if (ext === "ai" && !m.startsWith("โหลดตัวแปลง")) {
        try { svgs = await viaGs(); } catch (e2) { m = e2 instanceof Error && e2.message.startsWith("โหลดตัวแปลง") ? e2.message : ""; }
      }
      if (!svgs) throw new Error(m.startsWith("โหลดตัวแปลง") ? m : ext === "ai" ? "เปิดไฟล์ .ai นี้ไม่ได้ — ใน Illustrator ให้ Save As แล้วติ๊ก \"Create PDF Compatible File\" หรือส่งออกเป็น PDF/SVG" : ext === "eps" ? "เปิดไฟล์ .eps นี้ไม่ได้ — ลองส่งออกจาก Illustrator เป็น PDF หรือ SVG" : "เปิดไฟล์ PDF นี้ไม่ได้ — ไฟล์อาจเสียหรือมีรหัสผ่าน");
    }
    return { pages: svgs.map((pg) => { const r = parseSvgShapes(pg.svg); return { pieces: r?.pieces ?? [], lines: r?.lines ?? [] }; }), dxf: null };
  }
  throw new Error("รองรับไฟล์ AI · EPS · PDF · DXF · SVG");
}

/** รวมทุกหน้าเป็นแผ่นเดียว (เรียงลงล่าง) + หาว่ารูปไหนอยู่ในรูปไหน + เดาชื่อ/ส่วน */
function buildData(pages: RawPage[], file: File, takenBodies: number, dxf: Data["dxf"]): Data {
  const items: Item[] = [], lines: Pt[][] = [];
  let y0 = 0, W = 0;
  pages.forEach((pg, pi) => {
    const boxes = pg.pieces.map((p) => shapeBox(p.shape));
    const ph = Math.max(0, ...boxes.map((b) => b.y + b.h), ...pg.lines.flat().map((p) => p[1]));
    W = Math.max(W, ...boxes.map((b) => b.x + b.w), ...pg.lines.flat().map((p) => p[0]));
    pg.pieces.forEach((p, i) => {
      const shape = moveShape(p.shape, 0, y0), holes = p.holes.map((h) => moveShape(h, 0, y0));
      const box = shapeBox(shape);
      items.push({
        id: `s${pi}_${i}`, src: p.name || `${pages.length > 1 ? `หน้า ${pi + 1} · ` : ""}รูปที่ ${i + 1}`, shape, holes, poly: flattenShape(shape, 12), box, area: shapeArea(shape),
        page: pi, small: Math.max(box.w, box.h) < SMALL, frame: false, parent: null,
        name: "", part: "other", count: Math.max(1, Math.min(MAX_COUNT, p.count ?? 1)), allow: p.allow ?? null,
      });
    });
    for (const L of pg.lines) lines.push(L.map(([x, y]) => [x, y + y0] as Pt));
    y0 += ph + PAGE_GAP;
  });
  // พ่อ = รูปที่เล็กที่สุดที่ล้อมรูปนี้ไว้ (หน้าเดียวกัน)
  const bySize = [...items].sort((a, b) => a.area - b.area);
  for (const it of items) {
    const host = bySize.find((o) => o !== it && o.page === it.page && o.area > it.area && !sameOutline(it, o) && shapeInside(it.shape, o.shape));   // ชิ้นซ้ำวางทับเป๊ะ ≠ รูเจาะ
    it.parent = host?.id ?? null;
  }
  // กรอบหน้า = ล้อมรูปขนาดปกติไว้ตั้งแต่ 2 รูป
  for (const it of items) it.frame = items.filter((o) => o.parent === it.id && !o.small).length >= 2;
  // ชื่อ + ส่วน: เฉพาะรูปชั้นบน (ไม่อยู่ในชิ้นอื่น)
  const top = items.filter((it) => isTop(it, items));
  const types = guessPieceTypes(top.map((t) => ({ shape: t.shape, holes: t.holes })));
  const base = file.name.replace(/\.[a-z0-9]+$/i, "");
  let body = takenBodies, n = 0;
  top.forEach((it, i) => {
    const fileName = it.src.trim();
    const meaningful = !!fileName && !/^(หน้า \d+ · )?รูปที่ \d+$/.test(fileName) && !/^(pattern|piece|shape|path)?[\s_-]*\d+$/i.test(fileName);
    let part = meaningful ? guessPartFromName(fileName) : null;
    if (!part) part = partFromShapeType(types[i], body);
    if (part === "front" || part === "back") body++;
    n++;
    it.part = part;
    it.name = meaningful ? fileName.slice(0, 80) : "";   // ไม่มีชื่อในไฟล์ = เว้นว่าง ใช้รหัสอัตโนมัติ (F-1 …)
    void base;
  });
  for (const it of items) if (!it.name) it.name = `${base} ${++n}`;
  return { items, lines, W, H: Math.max(1, y0 - PAGE_GAP), pages: pages.length, dxf };
}
const isTop = (it: Item, items: Item[]) => {
  if (it.small || it.frame) return false;
  const p = it.parent ? items.find((o) => o.id === it.parent) : null;
  return !p || p.frame;
};
/** ชิ้นที่เลือก → รูเจาะ (รูปข้างในที่ไม่ได้เลือก) + เส้นใน (เส้นเปิดที่อยู่ในชิ้น · ให้ชิ้นเล็กสุดที่ล้อมไว้) */
function piecesOf(data: Data, sel: Set<string>, asInner: Set<string> = new Set()) {
  const chosen = data.items.filter((it) => sel.has(it.id));
  const holes = new Map<string, Shape[]>(), inner = new Map<string, Pt[][]>();
  for (const it of data.items) {
    if (sel.has(it.id) || it.frame || !it.parent || !sel.has(it.parent)) continue;
    if (asInner.has(it.id)) (inner.get(it.parent) ?? inner.set(it.parent, []).get(it.parent)!).push([...it.poly, it.poly[0]]);   // ชิ้นเล็กข้างใน = เส้นใน (วงปิด)
    else (holes.get(it.parent) ?? holes.set(it.parent, []).get(it.parent)!).push(it.shape);
  }
  const small = [...chosen].sort((a, b) => a.area - b.area);
  for (const L of data.lines) {
    const mid: Pt = L.length === 2 ? [(L[0][0] + L[1][0]) / 2, (L[0][1] + L[1][1]) / 2] : L[Math.floor(L.length / 2)];
    const host = small.find((c) => {
      const b = c.box, t = 0.2;
      return pointInPoly(mid, c.poly) && L.every(([x, y]) => x >= b.x - t && y >= b.y - t && x <= b.x + b.w + t && y <= b.y + b.h + t);
    });
    if (host) (inner.get(host.id) ?? inner.set(host.id, []).get(host.id)!).push(L);
  }
  // เรียงอ่าน: บนลงล่าง ซ้ายไปขวา (แถวละ ~ความสูงชิ้นเล็กสุด)
  const order = [...chosen].sort((a, b) => (Math.abs(a.box.y - b.box.y) > Math.min(a.box.h, b.box.h) / 2 ? a.box.y - b.box.y : a.box.x - b.box.x));
  return order.map((it) => ({ it, holes: [...it.holes, ...(holes.get(it.id) ?? [])], inner: inner.get(it.id) ?? [] }));
}
/** คู่ชิ้นที่ทับกัน (ไม่นับรูในชิ้น/กรอบหน้า) — ไว้โชว์ป้าย "ซ้อน" */
function overlapPairs(items: Item[]) {
  const c = items.filter((it) => !it.frame && !it.small);
  const out: { a: Item; b: Item; same: boolean; at: Pt }[] = [];
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const a = c[i], b = c[j];
    if (a.page !== b.page || a.parent === b.id || b.parent === a.id) continue;
    if (!polysOverlap(a.poly, b.poly)) continue;
    const x0 = Math.max(a.box.x, b.box.x), y0 = Math.max(a.box.y, b.box.y), x1 = Math.min(a.box.x + a.box.w, b.box.x + b.box.w), y1 = Math.min(a.box.y + a.box.h, b.box.y + b.box.h);
    out.push({ a, b, same: sameOutline(a, b), at: [(x0 + x1) / 2, Math.max(y0, (y0 + y1) / 2 - Math.min(a.box.h, b.box.h) * 0.3)] });
  }
  return out;
}
/** ใส่การแก้ที่จำไว้กลับเข้าไปในข้อมูลที่อ่านจากไฟล์ใหม่ (ลบรูปที่ถูกรวมไป · ใส่รูปใหม่ · หาว่ารูไหนอยู่ในชิ้นไหนใหม่) */
function applySaved(d: Data, s: ImportState): Data {
  const gone = new Set(s.removed);
  const items = d.items.filter((it) => !gone.has(it.id)).map((it) => ({ ...it }));
  const added = new Set<string>();
  for (const a of s.added) {
    if (items.some((x) => x.id === a.id)) continue;
    const box = shapeBox(a.shape), poly = flattenShape(a.shape, 12);
    if (poly.length < 3) continue;
    items.push({ id: a.id, src: a.src, shape: a.shape, holes: a.holes, poly, box, area: shapeArea(a.shape), page: a.page, small: Math.max(box.w, box.h) < SMALL, frame: false, parent: null, name: "", part: "other", count: 1, allow: null });
    added.add(a.id);
  }
  if (gone.size || added.size) {   // หาพ่อใหม่ทั้งหมด (สูตรเดียวกับตอนอ่านไฟล์ · ไม่แตะกรอบหน้า)
    const bySize = [...items].sort((a, b) => a.area - b.area);
    for (const it of items) {
      if (it.frame) continue;
      const host = bySize.find((o) => o !== it && o.page === it.page && o.area > it.area && !sameOutline(it, o) && shapeInside(it.shape, o.shape));
      it.parent = host?.id ?? null;
    }
  }
  return { ...d, items };
}
/** รูปจาก ShapeBuilder/ตัด/รวม → ชิ้นในรายการ (เส้นตรงตามจุด) */
function itemFromRegion(r: Region, base: Item, id: string): Item {
  const shape: Shape = { k: "path", nodes: r.outer.map(([x, y]) => ({ x, y })) };
  return {
    ...base, id, shape, poly: r.outer, box: polyBoxOf(r.outer), area: polyArea(r.outer), small: false, frame: false, parent: null,
    holes: r.holes.map((h) => ({ k: "path", nodes: h.map(([x, y]) => ({ x, y })) }) as Shape),
  };
}
const regionOf = (it: Item): Region => ({ outer: it.poly, holes: it.holes.map((h) => flattenShape(h, 12)) });
const stamp = () => Date.now().toString(36).slice(-6);
const keyOfState = (s: ImportState) => { const { at: _at, ...rest } = s; void _at; return JSON.stringify(rest); };

type Snap = { data: Data; sel: Set<string>; meta: Record<string, Meta> };
type Pop = { kind: "stack"; ids: string[]; x: number; y: number } | { kind: "hole"; id: string; x: number; y: number };

export function PatternImportModal({ file, sizeLabel, takenBodies, room, onClose, onImport, into, saved, onState }: {
  file: File | null; sizeLabel: string; takenBodies: number;
  /** ข้อความปลายทาง (ไม่ส่ง = "ไซส์ {sizeLabel}") เช่น "กระดานวาดชิ้น" */ into?: string;
  /** เพิ่มได้อีกกี่ชิ้น (เพดานต่อแบบตัด) */ room: number;
  onClose: () => void; onImport: (ps: LayPiece[]) => void;
  /** การเลือกที่จำไว้ของไฟล์นี้ (เปิดไฟล์เดิมซ้ำ) */ saved?: ImportState | null;
  /** ส่งการเลือกล่าสุดกลับไปเก็บ (ตอนปิด/ตอนเพิ่มชิ้น) · ไม่ส่ง = ไม่จำ */ onState?: (s: ImportState) => void;
}) {
  const t = useT();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const [pct, setPct] = useState("100");
  const [allow, setAllow] = useState("1");
  const [refRow, setRefRow] = useState("");
  const [realW, setRealW] = useState("");
  const [hover, setHover] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; sx: number; sy: number; id: string | null; hole: string | null } | null>(null);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [asInner, setAsInner] = useState<Set<string>>(new Set());   // ชิ้นเล็กข้างในที่ให้เป็น "เส้นใน" แทนรูเจาะ
  const [hist, setHist] = useState<Snap[]>([]);                      // ย้อนการรวมชิ้น
  const [pop, setPop] = useState<Pop | null>(null);
  const [popErr, setPopErr] = useState<string | null>(null);
  // รอบ 3
  const [bld, setBld] = useState<Build | null>(null);
  const [bldErr, setBldErr] = useState<string | null>(null);
  const [erase, setErase] = useState(false);                          // โหมดลบช่อง (มือถือ/ไม่มีปุ่ม Alt)
  const stroke = useRef<{ faces: Set<number>; erase: boolean } | null>(null);
  const [strokeView, setStrokeView] = useState<Set<number>>(new Set());
  const [showOv, setShowOv] = useUserPref<boolean>("fabric_lay_import_overlap_labels", false, (v) => (typeof v === "boolean" ? v : null));
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [editId, setEditId] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());           // เพิ่มเข้าแบบตัดไปแล้ว (จากรอบก่อน)
  const baseIds = useRef<Set<string>>(new Set());                    // รูปที่อ่านได้จากไฟล์ตรง ๆ (ไว้หาว่าอะไรถูกรวม/เกิดใหม่)
  const savedKey = useRef("");                                        // สิ่งที่จำไว้ล่าสุด (ไม่เปลี่ยน = ปิดแล้วไม่ต้องบันทึก)

  const load = async (f: File, unit: DxfUnit | null, restore: ImportState | null = null) => {
    setData(null); setErr(null); setBld(null); setTicked(new Set()); setOpenRow(null);
    try {
      const r = await readPages(f, unit);
      if (!r.pages.some((p) => p.pieces.length)) throw new Error(t("ไม่พบรูปปิดในไฟล์นี้ — ชิ้นต้องเป็นเส้นปิด (ไม่ใช่รูปภาพ หรือเส้นที่ต่อไม่ครบวง)", "No closed shapes in this file — pieces must be closed outlines (not images or open lines)"));
      const d0 = buildData(r.pages, f, takenBodies, r.dxf);
      baseIds.current = new Set(d0.items.map((it) => it.id));
      const d = restore ? applySaved(d0, restore) : d0;
      const dn = new Set((restore?.done ?? []).filter((id) => d.items.some((x) => x.id === id)));
      setData(d); setHist([]); setAsInner(new Set(restore?.asInner ?? [])); setPop(null); setDone(dn);
      setSel(new Set(d.items.filter((it) => isTop(it, d.items) && !dn.has(it.id)).map((it) => it.id)));
      setMeta(Object.fromEntries(d.items.map((it) => [it.id, restore?.meta[it.id] ?? { name: it.name, part: it.part, count: it.count, k: null }])));
    } catch (e) { setErr(e instanceof Error ? e.message : t("เปิดไฟล์ไม่สำเร็จ", "Could not open the file")); }
  };
  useEffect(() => {
    if (!file) return;
    setPct(saved?.pct ?? "100"); setAllow(saved?.allow ?? "1"); setRealW("");   // ซูม: พื้นที่งานเปิดใหม่ทุกไฟล์ (ใช้ระดับที่จำไว้ต่อคน)
    savedKey.current = saved ? keyOfState(saved) : "";
    void load(file, saved?.unit ?? null, saved ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  /** การเลือกตอนนี้ → เก็บไว้ (รูปที่เกิดใหม่เก็บเป็นรูป · รูปจากไฟล์เก็บแค่รหัส) */
  const stateNow = (extraDone: string[] = []): ImportState | null => {
    if (!data) return null;
    const ids = new Set(data.items.map((x) => x.id));
    const added = data.items.filter((x) => !baseIds.current.has(x.id)).map((x) => ({ id: x.id, src: x.src, page: x.page, shape: x.shape, holes: x.holes }));
    return {
      v: 1, pct, allow, unit: data.dxf?.unit ?? null,
      meta: Object.fromEntries(Object.entries(meta).filter(([id]) => ids.has(id))),
      asInner: [...asInner].filter((id) => ids.has(id)),
      removed: [...baseIds.current].filter((id) => !ids.has(id)),
      added: roundDeep(added, 3),
      done: [...new Set([...done, ...extraDone])].filter((id) => ids.has(id)),
      at: new Date().toISOString(),
    };
  };
  const pushState = (extraDone: string[] = []) => {
    if (!onState) return;
    const s = stateNow(extraDone);
    if (!s) return;
    const k = keyOfState(s);
    if (k === savedKey.current) return;
    savedKey.current = k;
    onState(s);
  };
  const close = () => { if (!bld) pushState(); onClose(); };

  const rows = useMemo(() => (data ? piecesOf(data, sel, asInner) : []), [data, sel, asInner]);
  const pairs = useMemo(() => (data ? overlapPairs(data.items) : []), [data]);
  /** ภาพย่อในแผนที่ย่อของพื้นที่งาน (เส้นนอกของทุกรูป · วาดครั้งเดียวต่อไฟล์) */
  const mini = useMemo(() => data && (
    <svg viewBox={`-1 -1 ${data.W + 2} ${data.H + 2}`} preserveAspectRatio="none" className="block h-full w-full">
      {data.items.filter((it) => !it.frame).map((it) => <path key={it.id} d={polyD(it.poly)} fill="#e0e7ff" stroke="#64748b" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
    </svg>
  ), [data]);
  useEffect(() => { if (rows.length && !rows.some((r) => r.it.id === refRow)) setRefRow(rows[0].it.id); }, [rows, refRow]);
  const k = Math.max(0.01, (Number(pct) || 100) / 100);
  const isDxf = !!data?.dxf;
  const over = rows.length > room;
  const num = new Map(rows.map((r, i) => [r.it.id, i + 1]));
  const setM = (id: string, p: Partial<Meta>) => setMeta((m) => ({ ...m, [id]: { ...m[id], ...p } }));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // ── กด / ลากกรอบบนภาพ ──
  const toWorld = (cx: number, cy: number): Pt => {
    const svg = svgRef.current, m = svg?.getScreenCTM();
    if (!svg || !m) return [0, 0];
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  /** ผูกที่กล่องเลื่อนของพื้นที่งาน (ไม่ใช่ที่ภาพ) → ลากกรอบเริ่มจากพื้นว่างรอบภาพได้เหมือนเดิม · canPan = งานล้นจอ → ลากพื้นหลัง = เลื่อนงาน (WorkStage ทำเอง) */
  const onDown = (e: RPointerEvent<Element>, canPan: boolean) => {
    if (e.button !== 0) return;
    const el = e.target as Element;
    if (canPan && !el.closest("svg")) return;
    if (bld) {   // ShapeBuilder: กด/ลากผ่านช่อง
      const f = el.closest("[data-face]")?.getAttribute("data-face");
      if (f == null) return;
      const s = new Set([Number(f)]);
      stroke.current = { faces: s, erase: e.altKey || erase };
      setStrokeView(new Set(s));
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      return;
    }
    const id = el.closest("[data-id]")?.getAttribute("data-id") ?? null;
    const hole = el.closest("[data-hole]")?.getAttribute("data-hole") ?? null;
    const [x, y] = toWorld(e.clientX, e.clientY);
    drag.current = { x, y, sx: e.clientX, sy: e.clientY, id, hole };
    if (e.pointerType === "mouse") (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<Element>) => {
    if (stroke.current) {
      const f = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-face]")?.getAttribute("data-face");
      if (f != null && !stroke.current.faces.has(Number(f))) { stroke.current.faces.add(Number(f)); setStrokeView(new Set(stroke.current.faces)); }
      return;
    }
    const d = drag.current;
    if (!d || e.pointerType !== "mouse") return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5 && !rect) return;
    const [x, y] = toWorld(e.clientX, e.clientY);
    setRect({ x: Math.min(x, d.x), y: Math.min(y, d.y), w: Math.abs(x - d.x), h: Math.abs(y - d.y) });
  };
  const onUp = () => {
    if (stroke.current) { const s = stroke.current; stroke.current = null; setStrokeView(new Set()); applyStroke(s.faces, s.erase); return; }
    const d = drag.current; drag.current = null;
    if (!data || !d) return;
    if (rect) {
      const inside = data.items.filter((it) => !it.frame && it.box.x >= rect.x && it.box.y >= rect.y && it.box.x + it.box.w <= rect.x + rect.w && it.box.y + it.box.h <= rect.y + rect.h);
      // ในกรอบ: เอาเฉพาะชั้นบนสุดของสิ่งที่อยู่ในกรอบ (รูในชิ้นยังเป็นรู)
      const tops = inside.filter((it) => !inside.some((o) => o.id === it.parent));
      if (tops.length) setSel((s) => { const n = new Set(s); const allOn = tops.every((t) => n.has(t.id)); for (const t of tops) { if (allOn) n.delete(t.id); else n.add(t.id); } return n; });
      setRect(null);
    } else if (d.hole || d.id) {
      const wr = wrapRef.current?.getBoundingClientRect();
      const px = wr ? d.sx - wr.left : 0, py = wr ? d.sy - wr.top : 0;
      setPopErr(null);
      if (d.hole) { setPop({ kind: "hole", id: d.hole, x: px, y: py }); return; }
      // ชิ้นที่ซ้อนกันตรงจุดที่กด (ไม่นับรู/ชิ้นที่ซ้อนแบบอยู่ในกัน) ≥ 2 ชิ้น → ป๊อปให้เลือก
      const under = data.items.filter((it) => !it.frame && !holeIds.has(it.id) && pointInPoly([d.x, d.y], it.poly));
      const stack = under.filter((it) => !under.some((o) => o.id === it.parent && !sameOutline(it, o))).sort((a, b) => a.area - b.area);
      if (stack.length >= 2) setPop({ kind: "stack", ids: stack.map((s) => s.id), x: px, y: py });
      else toggle(d.id!);
    }
  };

  // ── รวมชิ้นที่ซ้อนกัน (ย้อนได้ด้วย "ย้อนการรวม") ──
  const snapshot = () => { if (data) setHist((h) => [...h.slice(-19), { data, sel, meta }]); };
  const undoMerge = () => setHist((h) => {
    const last = h[h.length - 1]; if (!last) return h;
    setData(last.data); setSel(last.sel); setMeta(last.meta); setPop(null);
    return h.slice(0, -1);
  });
  const replaceItems = (drop: string[], put: Item | null, keepId: string) => {
    if (!data) return;
    const gone = new Set(drop);
    const items = data.items.filter((it) => !gone.has(it.id)).map((it) => (it.parent && gone.has(it.parent) ? { ...it, parent: keepId } : it));
    if (put) items.push(put);
    setData({ ...data, items });
    setSel((s) => { const n = new Set([...s].filter((x) => !gone.has(x))); n.add(keepId); return n; });
  };
  const mergeOutline = (ids: string[]) => {
    if (!data) return;
    const its = ids.map((id) => data.items.find((x) => x.id === id)).filter((x): x is Item => !!x);
    let acc: Pt[] = its[0].poly, extraHoles: Pt[][] = [];
    for (const it of its.slice(1)) {
      const u = unionPolys(acc, it.poly);
      if (!u) { setPopErr("รวมเส้นนอกไม่ได้ — ลองเลือกทีละชิ้นแทน"); return; }
      acc = u.outer; extraHoles = [...extraHoles.filter((h) => pointInPoly(h[0], acc)), ...u.holes];
    }
    snapshot();
    const base = its[0], id = `m${its.map((x) => x.id).join("+")}`;
    const shape: Shape = { k: "path", nodes: acc.map(([x, y]) => ({ x, y })) };
    const box = polyBoxOf(acc);
    const merged: Item = { ...base, id, src: base.src, shape, poly: acc, box, area: polyArea(acc), small: false, frame: false,
      holes: [...its.flatMap((x) => x.holes), ...extraHoles.map((h) => ({ k: "path", nodes: h.map(([x, y]) => ({ x, y })) }) as Shape)] };
    setMeta((m) => ({ ...m, [id]: { ...m[base.id], k: null } }));
    replaceItems(ids, merged, id);
    setPop(null);
  };
  const mergeSame = (ids: string[]) => {
    if (!data) return;
    snapshot();
    const keep = ids[0], total = Math.min(MAX_COUNT, ids.reduce((s, id) => s + (meta[id]?.count ?? 1), 0));
    setMeta((m) => ({ ...m, [keep]: { ...m[keep], count: total } }));
    replaceItems(ids.slice(1), null, keep);
    setPop(null);
  };
  /** แทนหลายชิ้นด้วยชิ้นใหม่หลายชิ้น (รูข้างในย้ายไปอยู่กับชิ้นใหม่ที่ครอบ) */
  const replaceMany = (drop: string[], puts: Item[], putMeta: Record<string, Meta>) => {
    if (!data) return;
    const gone = new Set(drop);
    const items = data.items.filter((it) => !gone.has(it.id)).map((it) => {
      if (!it.parent || !gone.has(it.parent)) return it;
      const host = puts.find((p) => pointInPoly(it.poly[0], p.poly));
      return { ...it, parent: host?.id ?? null };
    });
    items.push(...puts);
    setMeta((m) => ({ ...m, ...putMeta }));
    setData({ ...data, items });
    setSel((s) => { const n = new Set([...s].filter((x) => !gone.has(x))); for (const p of puts) n.add(p.id); return n; });
    setTicked((s) => new Set([...s].filter((x) => !gone.has(x))));
  };
  /** รูปผลลัพธ์ → ชิ้นใหม่ (ชื่อ/ส่วนตามชิ้นต้นทาง · ได้หลายชิ้น = ต่อท้าย (2) (3)) */
  const putsFrom = (regions: { r: Region; owner: Item }[], tag: string) => {
    const s = stamp(), puts: Item[] = [], pm: Record<string, Meta> = {}, used = new Map<string, number>();
    regions.forEach(({ r, owner }, i) => {
      const id = `${tag}${s}_${i}`, n = (used.get(owner.id) ?? 0) + 1; used.set(owner.id, n);
      puts.push(itemFromRegion(r, owner, id));
      const m = meta[owner.id] ?? { name: owner.name, part: owner.part, count: 1, k: null };
      pm[id] = { ...m, k: null, name: n > 1 && m.name ? `${m.name} (${n})`.slice(0, 80) : m.name };
    });
    return { puts, pm };
  };
  /** ปุ่มลัด: ตัดส่วนที่ทับออก (ชิ้นใหญ่สุด − ชิ้นอื่น) · เอาแค่ส่วนที่ทับ */
  const opDirect = (ids: string[], op: "subtract" | "intersect") => {
    if (!data) return;
    const its = ids.map((id) => data.items.find((x) => x.id === id)).filter((x): x is Item => !!x);
    if (its.length < 2) return;
    const faces = arrange(its.map(regionOf));
    const base = its.reduce((bi, x, i) => (x.area > its[bi].area ? i : bi), 0);
    const regs = dissolve(faces, facesFor(faces, op, its.length, base));
    if (!regs.length) { setPopErr(op === "intersect" ? t("ชิ้นเหล่านี้ไม่มีส่วนที่ทับกันทุกชิ้น", "These pieces have no area shared by all") : t("ตัดแล้วไม่เหลือชิ้น", "Nothing left after cutting")); return; }
    snapshot();
    const owner = op === "subtract" ? its[base] : its.reduce((a, b) => (b.area < a.area ? b : a));
    const { puts, pm } = putsFrom(regs.map((r) => ({ r, owner })), op === "subtract" ? "d" : "x");
    replaceMany(ids, puts, pm);
    setPop(null);
  };

  // ── ShapeBuilder ──
  const startBuild = (ids?: string[]) => {
    if (!data) return;
    setBldErr(null); setPop(null);
    const pick = (ids ?? rows.map((r) => r.it.id)).map((id) => data.items.find((x) => x.id === id)).filter((x): x is Item => !!x && !x.frame);
    const lap = pick.filter((a) => pick.some((b) => b !== a && polysOverlap(a.poly, b.poly)));
    if (lap.length < 2) { setBldErr(t("เลือกชิ้นที่ทับกันอย่างน้อย 2 ชิ้นก่อน แล้วค่อยกด ShapeBuilder", "Select at least 2 overlapping pieces first, then press ShapeBuilder")); return; }
    if (lap.length > MAX_BUILD) { setBldErr(t(`ทำได้ครั้งละไม่เกิน ${MAX_BUILD} ชิ้น — เอาบางชิ้นออกจากที่เลือกก่อน`, `Up to ${MAX_BUILD} pieces at a time — deselect some first`)); return; }
    const faces = arrange(lap.map(regionOf));
    if (faces.length < 2) { setBldErr(t("แบ่งช่องไม่ได้ — ลองใช้ปุ่มรวมเป็นชิ้นเดียวแทน", "Could not split into regions — try merging instead")); return; }
    setBld({ src: lap.map((x) => x.id), faces, group: faces.map((_, i) => i), del: faces.map(() => false), hist: [] });
  };
  const bldStep = (fn: (b: Build) => Pick<Build, "group" | "del">) => setBld((b) => (b ? { ...b, ...fn(b), hist: [...b.hist.slice(-39), { group: b.group, del: b.del }] } : b));
  const applyStroke = (faces: Set<number>, del: boolean) => {
    if (!faces.size) return;
    bldStep((b) => {
      if (del) return { group: b.group, del: b.del.map((d, i) => d || faces.has(i)) };
      const gs = new Set([...faces].map((i) => b.group[i])), to = Math.min(...gs);
      return { group: b.group.map((g) => (gs.has(g) ? to : g)), del: b.del.map((d, i) => (faces.has(i) ? false : d)) };
    });
  };
  const presetBuild = (op: "union" | "subtract" | "intersect") => bldStep((b) => {
    const its = b.src.map((id) => data?.items.find((x) => x.id === id)).filter((x): x is Item => !!x);
    const base = its.reduce((bi, x, i) => (x.area > its[bi].area ? i : bi), 0);
    const keep = new Set(facesFor(b.faces, op, b.src.length, base));
    return { group: b.faces.map(() => 0), del: b.faces.map((_, i) => !keep.has(i)) };
  });
  const bldUndo = () => setBld((b) => { const h = b?.hist[b.hist.length - 1]; return b && h ? { ...b, ...h, hist: b.hist.slice(0, -1) } : b; });
  const commitBuild = () => {
    if (!bld || !data) return;
    const its = bld.src.map((id) => data.items.find((x) => x.id === id)).filter((x): x is Item => !!x);
    const groups = new Map<number, number[]>();
    bld.faces.forEach((_, i) => { if (!bld.del[i]) (groups.get(bld.group[i]) ?? groups.set(bld.group[i], []).get(bld.group[i])!).push(i); });
    const regs: { r: Region; owner: Item }[] = [];
    for (const fids of groups.values()) {
      const votes = new Map<number, number>();
      for (const i of fids) for (const s of bld.faces[i].inside) votes.set(s, (votes.get(s) ?? 0) + bld.faces[i].area);
      const ow = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
      for (const r of dissolve(bld.faces, fids)) regs.push({ r, owner: its[ow] ?? its[0] });
    }
    snapshot();
    const { puts, pm } = putsFrom(regs, "b");
    replaceMany(bld.src, puts, pm);
    setBld(null); setErase(false);
  };
  // ── แก้จุด (ShapeEditor กลาง) → ชิ้นใหม่แทนตัวเดิม (ย้อนได้) ──
  const applyEdit = (it: Item, shape: Shape, holes: Shape[]) => {
    const sb = shapeBox(shape), dx = it.box.x - sb.x, dy = it.box.y - sb.y;
    const s2 = moveShape(shape, dx, dy), poly = flattenShape(s2, 12);
    if (poly.length < 3) return;
    snapshot();
    const id = `e${stamp()}`;
    const put: Item = { ...it, id, shape: s2, holes: holes.map((h) => moveShape(h, dx, dy)), poly, box: shapeBox(s2), area: shapeArea(s2) };
    replaceMany([it.id], [put], { [id]: { ...(meta[it.id] ?? { name: it.name, part: it.part, count: it.count }), k: null } });
    if (openRow === it.id) setOpenRow(id);
  };

  const measure = () => {
    const r = rows.find((x) => x.it.id === refRow);
    const p = r ? scalePctFromMeasure(r.it.box.w, Number(realW)) : null;
    if (!p || p < 1 || p > 10000) return;
    setPct(String(p)); setMeta((m) => Object.fromEntries(Object.entries(m).map(([id, v]) => [id, { ...v, k: null }])));
  };
  const confirm = () => {
    if (!data || !rows.length || over || bld) return;
    pushState(rows.map((r) => r.it.id));
    const a = Math.max(0, Math.min(5, Number(allow) || 0));
    onImport(rows.map(({ it, holes, inner }) => {
      const mt = meta[it.id], f = mt.k ?? k, b = it.box;
      const base = { shape: normalizeShape(it.shape), holes: holes.map((h) => moveShape(h, -b.x, -b.y)), inner: inner.map((L) => L.map(([x, y]) => [x - b.x, y - b.y] as Pt)) };
      const sc = scalePiece(base, f);
      const p: LayPiece = {
        id: newId("p"), part: mt.part, name: mt.name.trim(), shape: sc.shape, count: mt.count, mirror: false,
        allow: isDxf && it.allow != null ? Math.min(5, it.allow) : a, src: isDxf ? "dxf" : "svg",
      };
      if (sc.holes?.length) p.holes = sc.holes;
      if (sc.inner?.length) p.inner = sc.inner;
      p.at = [r1(b.x * f), r1(b.y * f)];   // ตำแหน่งในไฟล์ → มุมมองขนาดจริงวางตามไฟล์
      return p;
    }));
  };

  const title = file ? t(`เลือกชิ้นจาก ${file.name}`, `Pick pieces from ${file.name}`) : t("เลือกชิ้น", "Pick pieces");
  const dest = into ?? t(`ไซส์ ${sizeLabel}`, `size ${sizeLabel}`);
  const sw = data ? Math.max(data.W, data.H) / 500 : 0.1;
  const drawOrder = data ? [...data.items].sort((a, b) => b.area - a.area) : [];
  const holeIds = new Set(data ? data.items.filter((it) => !sel.has(it.id) && !it.frame && it.parent && sel.has(it.parent)).map((it) => it.id) : []);
  const tick = (id: string) => setTicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const doneSel = rows.filter((r) => done.has(r.it.id)).length;
  const tb = "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs";
  const tbOff = `${tb} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`, tbOn = `${tb} border-indigo-300 bg-indigo-50 font-medium text-indigo-700`;
  const pick1 = rows.length === 1 ? rows[0].it : null;
  return (
    <ERPModal open={!!file} onClose={close} title={title} size="xl"
      description={t(`เพิ่มเข้า${dest} · กดที่ชิ้นบนภาพเพื่อเลือก/เอาออก · รูข้างในชิ้น = รูเจาะของชิ้นนั้นให้เอง · เส้นแดง = เส้นพับ/เส้นใน`, `Add to ${dest} · click a piece to select/remove · shapes inside a piece = its holes · red lines = fold/inner lines`)}
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className={`text-xs ${over ? "text-rose-600" : "text-slate-500"}`}>{bld ? t("กำลังใช้ ShapeBuilder — กด \"เสร็จ\" หรือ \"ยกเลิก\" ก่อน", "ShapeBuilder is open — press Done or Cancel first") : over ? t(`แบบตัดนี้เพิ่มได้อีก ${room} ชิ้น — เอาออกบ้าง`, `Only ${room} more pieces fit — remove some`) : t(`เลือก ${rows.length} ชิ้น`, `${rows.length} selected`) + (doneSel ? t(` · ${doneSel} ชิ้นเคยเพิ่มแล้ว`, ` · ${doneSel} added before`) : "")}</span>
        <div className="flex gap-2">
          <button type="button" onClick={close} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={!rows.length || over || !!bld} onClick={confirm} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">{t(`เพิ่ม ${rows.length} ชิ้นเข้า${dest}`, `Add ${rows.length} pieces to ${dest}`)}</button>
        </div>
      </div>}>
      {err ? <ErrorState title={err} onRetry={file ? () => void load(file, data?.dxf?.unit ?? null) : undefined} /> : !data ? <LoadingState label={file && ["ai", "pdf"].includes(extOf(file)) ? t("กำลังอ่านเส้นจากไฟล์ (ครั้งแรกโหลดตัวแปลง ~10MB)…", "Reading lines from the file (first time loads a ~10MB converter)…") : t("กำลังอ่านไฟล์…", "Reading the file…")} /> : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-slate-50 p-2 text-xs">
            <span className="text-slate-500">{t(`ในไฟล์มี ${data.items.length} รูป`, `${data.items.length} shapes in file`)}{data.pages > 1 ? t(` · ${data.pages} หน้า`, ` · ${data.pages} pages`) : ""} · {t(`เส้นใน ${data.lines.length} เส้น`, `${data.lines.length} inner lines`)}{saved ? <span className="ml-1 rounded-full bg-emerald-50 px-1.5 py-px text-emerald-700">{t("ใช้การตั้งค่าที่จำไว้", "Using saved settings")}</span> : null}</span>
            {data.dxf && (
              <label className="flex items-center gap-1">{t("หน่วยในไฟล์", "Unit in file")}
                <select value={data.dxf.unit} onChange={(e) => file && void load(file, e.target.value as DxfUnit)} className="h-7 rounded border border-slate-200 bg-white px-1">
                  {DXF_UNITS.map((u) => <option key={u.key} value={u.key}>{t(u.th, u.key)}{data.dxf?.detected === u.key ? t(" (ตามไฟล์)", " (from file)") : ""}</option>)}
                </select>
              </label>
            )}
            <label className="flex items-center gap-1">{t("ปรับทั้งไฟล์", "Scale whole file")}
              <input type="number" min={1} max={10000} step={0.1} value={pct} onChange={(e) => { setPct(e.target.value); setMeta((m) => Object.fromEntries(Object.entries(m).map(([id, v]) => [id, { ...v, k: null }]))); }} className="h-7 w-20 rounded border border-slate-200 bg-white px-1 text-right tabular-nums" />%
            </label>
            {!isDxf && (
              <label className="flex items-center gap-1" title="เส้นในไฟล์ = เส้นเย็บ (ขนาดสำเร็จ) · ใส่ 0 ถ้าเส้นในไฟล์เป็นเส้นตัดที่รวมเผื่อแล้ว">เผื่อเย็บรอบชิ้น
                <input type="number" min={0} max={5} step={0.1} value={allow} onChange={(e) => setAllow(e.target.value)} className="h-7 w-14 rounded border border-slate-200 bg-white px-1 text-right" /> ซม.
              </label>
            )}
            {rows.length > 0 && (
              <span className="flex flex-wrap items-center gap-1">
                <span className="font-medium text-slate-600">{t("วัดเส้นจริง:", "Measure:")}</span>
                <select value={refRow} onChange={(e) => setRefRow(e.target.value)} className="h-7 max-w-[11rem] rounded border border-slate-200 bg-white px-1">
                  {rows.map((r, i) => <option key={r.it.id} value={r.it.id}>{i + 1}. {meta[r.it.id]?.name} ({t("ไฟล์", "file")} {r1(r.it.box.w)} {t("ซม.", "cm")})</option>)}
                </select>
                <input type="number" min={0.1} step={0.1} value={realW} onChange={(e) => setRealW(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") measure(); }} className="h-7 w-20 rounded border border-slate-200 bg-white px-1 text-right" placeholder={t("กว้างจริง", "Real width")} aria-label={t("กว้างจริง ซม.", "Real width cm")} />
                <button type="button" onClick={measure} disabled={!(Number(realW) > 0)} className="h-7 rounded border border-indigo-200 bg-white px-2 text-indigo-700 hover:bg-indigo-50 disabled:opacity-40">{t("คำนวณ %", "Work out %")}</button>
              </span>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            {/* ภาพไฟล์ */}
            <div className="relative" ref={wrapRef}>
              {/* แถบเครื่องมือบนภาพ */}
              {!bld ? (
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span className={tbOn}><Icon value="i:pointer" size={14} /> {t("เลือก", "Select")}</span>
                  <button type="button" onClick={() => startBuild()} className={tbOff} title={t("เลือกชิ้นที่ทับกันก่อน แล้วกดเพื่อแบ่งเป็นช่อง · ลากผ่านช่อง = รวม · Alt = ลบช่อง", "Select overlapping pieces, then split them into regions · drag across = merge · Alt = delete region")}><Icon value="i:shape" size={14} /> ShapeBuilder</button>
                  <button type="button" disabled={!pick1} onClick={() => pick1 && setEditId(pick1.id)} className={`${tbOff} disabled:opacity-40`} title={t("เลือกไว้ 1 ชิ้น แล้วกดเพื่อลากจุด/ลบจุด/ทำมุมโค้ง (หรือกด แก้จุด ในแถวด้านขวา)", "Select one piece to move/delete points or round corners (or use Edit points in its row)")}><Icon value="i:vector-bezier" size={14} /> {t("แก้จุด", "Edit points")}</button>
                  <span className="flex-1" />
                  {pairs.length > 0 && <button type="button" onClick={() => setShowOv(!showOv)} className={showOv ? tbOn : tbOff} title={t("ป้ายบอกตรงที่ชิ้นทับกัน", "Labels where pieces overlap")}><Icon value={showOv ? "i:eye" : "i:eye-off"} size={14} /> {t(`ป้ายซ้อน (${pairs.length})`, `Overlap labels (${pairs.length})`)}</button>}
                </div>
              ) : (
                <div className="mb-1.5 space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 p-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-indigo-800"><Icon value="i:shape" size={14} /> ShapeBuilder · {bld.src.length} {t("ชิ้น", "pieces")}</span>
                    <button type="button" onClick={() => presetBuild("union")} className={tbOff}><Icon value="i:shape" size={14} /> {t("รวมทั้งหมด", "Merge all")}</button>
                    <button type="button" onClick={() => presetBuild("subtract")} className={tbOff}><Icon value="i:scissors" size={14} /> {t("ตัดส่วนที่ทับออก", "Cut overlap out")}</button>
                    <button type="button" onClick={() => presetBuild("intersect")} className={tbOff}><Icon value="i:layers-subtract" size={14} /> {t("เอาแค่ส่วนที่ทับ", "Keep overlap only")}</button>
                    <button type="button" onClick={() => setErase(!erase)} className={erase ? `${tb} border-rose-300 bg-rose-50 font-medium text-rose-700` : tbOff}><Icon value="i:eraser" size={14} /> {t("โหมดลบช่อง", "Delete mode")}</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-600">{erase ? t("กด/ลากผ่านช่อง = ลบช่องนั้น", "Click/drag across regions = delete them") : t("ลากผ่านช่อง = รวมเป็นชิ้นเดียว · Alt ค้าง = ลบช่อง · สีเดียวกัน = ชิ้นเดียวกัน", "Drag across regions = merge · hold Alt = delete · same colour = same piece")}</span>
                    <span className="flex-1" />
                    <button type="button" disabled={!bld.hist.length} onClick={bldUndo} className={`${tbOff} disabled:opacity-40`}><Icon name="history" size={12} /> {t("ย้อน", "Undo")}</button>
                    <button type="button" onClick={() => { setBld(null); setErase(false); }} className={tbOff}>{t("ยกเลิก", "Cancel")}</button>
                    <button type="button" onClick={commitBuild} className={`${tb} border-indigo-600 bg-indigo-600 font-medium text-white hover:bg-indigo-700`}><Icon name="check" size={12} /> {t("เสร็จ", "Done")}</button>
                  </div>
                </div>
              )}
              {bldErr && !bld && <p className="mb-1 text-[11px] text-rose-600">{bldErr}</p>}
              {/* พื้นที่งานกลาง (WorkStage): ซูม · เลื่อน · แผนที่ย่อ — กด/ลากกรอบผูกที่กล่องเลื่อน (เริ่มจากพื้นว่างได้) */}
              <SheetStage className="h-[44vh] rounded-lg border border-slate-200 lg:h-[58vh]" viewportClassName="bg-slate-50" minimap={mini}
                opts={{ prefKey: "fabric-lay-import", content: { w: data.W + 2, h: data.H + 2 }, pad: 10 }}
                viewportProps={(ws) => ({ onPointerDown: (e) => onDown(e, overflows(ws.geom, ws.vp)), onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: () => { drag.current = null; setRect(null); } })}>
                {(ws) => (
                <svg ref={svgRef} viewBox={`${-1} ${-1} ${data.W + 2} ${data.H + 2}`} width={(data.W + 2) * ws.scale} height={(data.H + 2) * ws.scale} style={{ touchAction: "pan-x pan-y pinch-zoom" }}
                  className="block select-none" role="img" aria-label={t("ภาพแพทเทิร์นในไฟล์", "Pattern drawing in the file")}>
                  {drawOrder.map((it) => {
                    const on = sel.has(it.id), hole = holeIds.has(it.id), hv = hover === it.id, was = done.has(it.id) && !on;
                    if (bld && bld.src.includes(it.id)) return null;   // ShapeBuilder วาดเป็นช่องแทน
                    if (it.frame) return <path key={it.id} d={polyD(it.poly)} fill="none" stroke="#cbd5e1" strokeWidth={sw} strokeDasharray={`${sw * 4} ${sw * 3}`} pointerEvents="none" />;
                    return (
                      <path key={it.id} data-id={hole ? undefined : it.id} data-hole={hole ? it.id : undefined} d={polyD(it.poly) + it.holes.map((h) => polyD(flattenShape(h, 12))).join("")} fillRule="evenodd"
                        fill={hole ? (asInner.has(it.id) ? "none" : "#ffffff") : on ? (hv ? "#c7d2fe" : "#e0e7ff") : was ? (hv ? "#d1fae5" : "#ecfdf5") : hv ? "#f1f5f9" : "#ffffff"}
                        stroke={hole && asInner.has(it.id) ? "#dc2626" : on || hole ? "#4f46e5" : was ? "#059669" : "#64748b"} strokeWidth={sw * (on ? 2 : 1)} strokeDasharray={hole ? `${sw * 2} ${sw * 1.5}` : undefined}
                        opacity={bld ? 0.35 : 1}
                        pointerEvents={bld ? "none" : hole ? "visible" : "visiblePainted"} className="cursor-pointer"
                        onPointerEnter={() => setHover(it.id)} onPointerLeave={() => setHover((h) => (h === it.id ? null : h))} />
                    );
                  })}
                  {data.lines.map((L, i) => <polyline key={i} points={L.map((p) => p.join(",")).join(" ")} fill="none" stroke="#dc2626" strokeWidth={sw} pointerEvents="none" />)}
                  {/* ShapeBuilder: ช่อง (สีเดียวกัน = ชิ้นเดียวกัน · ลายขีด = ลบ) */}
                  {bld && bld.faces.map((f, i) => {
                    const inStroke = strokeView.has(i), dead = bld.del[i];
                    const fill = dead ? "#fff1f2" : GROUP_FILL[bld.group[i] % GROUP_FILL.length];
                    return (
                      <path key={`f${i}`} data-face={i} d={polyD(f.poly) + f.holes.map((h) => polyD(h)).join("")} fillRule="evenodd"
                        fill={inStroke ? (stroke.current?.erase ? "#fecdd3" : "#a5b4fc") : fill} fillOpacity={dead && !inStroke ? 0.6 : 0.85}
                        stroke={dead ? "#e11d48" : "#4338ca"} strokeWidth={sw * 1.2} strokeDasharray={dead ? `${sw * 2} ${sw * 2}` : undefined} className="cursor-crosshair" />
                    );
                  })}
                  {!bld && rows.map((r, i) => {
                    const fs = Math.max(sw * 9, Math.min(r.it.box.w, r.it.box.h) * 0.35, 1);
                    return <text key={r.it.id} x={r.it.box.x + r.it.box.w / 2} y={r.it.box.y + r.it.box.h / 2} fontSize={Math.min(fs, Math.max(data.W, data.H) / 18)} textAnchor="middle" dominantBaseline="central" fill="#3730a3" fontWeight={600} pointerEvents="none">{i + 1}</text>;
                  })}
                  {!bld && data.items.filter((it) => done.has(it.id) && !sel.has(it.id)).map((it) => {
                    const fs = Math.min(Math.max(sw * 9, Math.min(it.box.w, it.box.h) * 0.3, 1), Math.max(data.W, data.H) / 22);
                    return <text key={`d${it.id}`} x={it.box.x + it.box.w / 2} y={it.box.y + it.box.h / 2} fontSize={fs} textAnchor="middle" dominantBaseline="central" fill="#059669" fontWeight={600} pointerEvents="none">✓</text>;
                  })}
                  {!bld && pairs.map((p) => {
                    const fs = Math.max(sw * 8, Math.max(data.W, data.H) / 45);
                    if (!showOv) return <circle key={`${p.a.id}~${p.b.id}`} cx={p.at[0]} cy={p.at[1]} r={fs * 0.32} fill="#f59e0b" stroke="#fffbeb" strokeWidth={fs * 0.08} pointerEvents="none" />;
                    return <text key={`${p.a.id}~${p.b.id}`} x={p.at[0]} y={p.at[1]} fontSize={fs} textAnchor="middle" dominantBaseline="central" fill="#b45309" stroke="#fffbeb" strokeWidth={fs * 0.25} paintOrder="stroke" fontWeight={600} pointerEvents="none">{p.same ? t("ซ้อนเหมือนกัน", "same, stacked") : t("ซ้อน 2", "overlap 2")}</text>;
                  })}
                  {rect && <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="#6366f122" stroke="#6366f1" strokeWidth={sw} strokeDasharray={`${sw * 3} ${sw * 2}`} pointerEvents="none" />}
                </svg>
                )}
              </SheetStage>
              {pop && (() => {
                const cls = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-50";
                const left = Math.max(4, Math.min(pop.x, (wrapRef.current?.clientWidth ?? 300) - 244));
                if (pop.kind === "hole") {
                  const it = data.items.find((x) => x.id === pop.id);
                  const mode = sel.has(pop.id) ? "piece" : asInner.has(pop.id) ? "inner" : "hole";
                  const setMode = (m: "hole" | "inner" | "piece") => {
                    setAsInner((s) => { const n = new Set(s); if (m === "inner") n.add(pop.id); else n.delete(pop.id); return n; });
                    setSel((s) => { const n = new Set(s); if (m === "piece") n.add(pop.id); else n.delete(pop.id); return n; });
                    setPop(null);
                  };
                  return (
                    <div className="absolute z-20 w-60 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg" style={{ left, top: pop.y + 8 }}>
                      <div className="flex items-center justify-between px-2 pb-1 text-xs font-medium text-slate-700">{t("ชิ้นเล็กข้างในชิ้น", "Small shape inside a piece")}{it ? ` (${r1(it.box.w)}×${r1(it.box.h)} ${t("ซม.", "cm")})` : ""}<button type="button" onClick={() => setPop(null)} aria-label={t("ปิด", "Close")} className="text-slate-400 hover:text-slate-600"><Icon name="x" /></button></div>
                      {([["hole", "เป็นรูเจาะ (ตัดทะลุ)", "A hole (cut through)", "i:circle-dashed"], ["inner", "เป็นเส้นใน (เส้นเย็บ/วาง ไม่ตัด)", "An inner line (sew/place, not cut)", "i:line-dashed"], ["piece", "เป็นชิ้นแยกอีกชิ้น", "A separate piece", "i:files"]] as const).map(([k, th, en, ic]) => (
                        <button key={k} type="button" onClick={() => setMode(k)} className={`${cls} ${mode === k ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-700"}`}><Icon value={ic} size={14} /> {t(th, en)}</button>
                      ))}
                    </div>
                  );
                }
                const its = pop.ids.map((id) => data.items.find((x) => x.id === id)).filter((x): x is Item => !!x);
                const same = its.length >= 2 && its.every((x) => sameOutline(x, its[0]));
                return (
                  <div className="absolute z-20 w-60 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg" style={{ left, top: pop.y + 8 }}>
                    <div className="flex items-center justify-between px-2 pb-1 text-xs font-medium text-slate-700">{t(`ตรงนี้มี ${its.length} ชิ้นซ้อนกัน`, `${its.length} pieces overlap here`)}<button type="button" onClick={() => setPop(null)} aria-label={t("ปิด", "Close")} className="text-slate-400 hover:text-slate-600"><Icon name="x" /></button></div>
                    {same && <button type="button" onClick={() => mergeSame(pop.ids)} className={`${cls} text-slate-700`}><Icon value="i:copy" size={14} /> {t(`เหมือนกัน → 1 ชิ้น จำนวน ×${its.reduce((s, x) => s + (meta[x.id]?.count ?? 1), 0)}`, `Same → 1 piece ×${its.reduce((s, x) => s + (meta[x.id]?.count ?? 1), 0)}`)}</button>}
                    <button type="button" onClick={() => mergeOutline(pop.ids)} className={`${cls} text-slate-700`}><Icon value="i:shape" size={14} /> {t("รวมเป็นชิ้นเดียว (เส้นนอกรวม)", "Merge into one piece (outer outline)")}</button>
                    {!same && <button type="button" onClick={() => opDirect(pop.ids, "subtract")} className={`${cls} text-slate-700`}><Icon value="i:scissors" size={14} /> {t("ตัดส่วนที่ทับออก (ชิ้นใหญ่ − ชิ้นเล็ก)", "Cut the overlap out (big − small)")}</button>}
                    {!same && <button type="button" onClick={() => opDirect(pop.ids, "intersect")} className={`${cls} text-slate-700`}><Icon value="i:layers-subtract" size={14} /> {t("เอาแค่ส่วนที่ทับ", "Keep only the overlap")}</button>}
                    {!same && <button type="button" onClick={() => startBuild(pop.ids)} className={`${cls} text-slate-700`}><Icon value="i:shape" size={14} /> {t("ShapeBuilder (ลากรวม/ลบทีละช่อง)", "ShapeBuilder (drag to merge/delete regions)")}</button>}
                    <button type="button" onClick={() => { setSel((s) => { const n = new Set(s); its.forEach((x) => n.add(x.id)); return n; }); setPop(null); }} className={`${cls} text-slate-700`}><Icon value="i:files" size={14} /> {t(`เลือกทั้ง ${its.length} ชิ้นแยกกัน`, `Select all ${its.length} separately`)}</button>
                    <div className="mt-1 border-t border-slate-100 px-2 pt-1 text-[11px] text-slate-400">{t("หรือเลือกทีละชิ้น (บน → ล่าง)", "Or pick one by one (top → bottom)")}</div>
                    {its.map((x) => (
                      <label key={x.id} className={`${cls} cursor-pointer text-slate-700`} onPointerEnter={() => setHover(x.id)} onPointerLeave={() => setHover(null)}>
                        <input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} />
                        <span className="min-w-0 flex-1 truncate">{meta[x.id]?.name || x.name}</span><span className="shrink-0 text-slate-400">{r1(x.box.w)}×{r1(x.box.h)}</span>
                      </label>
                    ))}
                    {popErr && <p className="px-2 pt-1 text-[11px] text-rose-600">{popErr}</p>}
                  </div>
                );
              })()}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>{t("กดที่ชิ้น = เลือก/เอาออก · ลากกรอบ = หลายชิ้น · จุดส้ม (ตรงที่ซ้อน) กด = เลือก/รวม/ตัดชิ้น · กดที่รู = รูเจาะ/เส้นใน/ชิ้นแยก · Ctrl+ลูกกลิ้ง / ถ่างนิ้ว = ซูม · Space ค้าง/ปุ่มกลางเมาส์ = ลากเลื่อน",
                  "Click a piece = select/remove · drag a box = several pieces · click an orange dot (overlap) = pick/merge/cut pieces · click a hole = hole/inner line/separate piece · Ctrl+wheel / pinch = zoom · hold Space / middle mouse = pan")}</span>
                <span className="flex gap-2">
                  {hist.length > 0 && <button type="button" onClick={undoMerge} className="inline-flex items-center gap-1 text-amber-700 hover:underline"><Icon name="history" size={12} /> {t(`ย้อนการรวม (${hist.length})`, `Undo merge (${hist.length})`)}</button>}
                  <button type="button" onClick={() => setSel(new Set(data.items.filter((it) => isTop(it, data.items)).map((it) => it.id)))} className="text-indigo-700 hover:underline">{t("เลือกชิ้นหลักทั้งหมด", "Select all main pieces")}</button>
                  <button type="button" onClick={() => setSel(new Set())} className="hover:underline">{t("ล้าง", "Clear")}</button>
                </span>
              </div>
            </div>

            {/* รายการชิ้นที่เลือก */}
            <div className="min-w-0">
              <datalist id="fl-piece-names">{PIECE_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
              <div className="flex items-center justify-between gap-2 px-1 pb-1 text-xs text-slate-500">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={rows.length > 0 && rows.every((r) => ticked.has(r.it.id))} onChange={(e) => setTicked(e.target.checked ? new Set(rows.map((r) => r.it.id)) : new Set())} aria-label={t("ติ๊กทั้งหมด", "Tick all")} />
                  {t(`ชิ้นที่เลือก ${rows.length}`, `${rows.length} selected`)}
                </label>
                <span>{t("กดแถว = แก้ชื่อ/ส่วน/ขนาด", "Click a row to edit")}</span>
              </div>
              {ticked.size > 0 && (
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-2 py-1.5 text-xs">
                  <span className="font-medium text-indigo-800">{t(`ติ๊ก ${ticked.size} ชิ้น`, `${ticked.size} ticked`)}</span>
                  <select value="" onChange={(e) => { const v = e.target.value as LayPart; if (!v) return; setMeta((m) => { const n = { ...m }; for (const id of ticked) if (n[id]) n[id] = { ...n[id], part: v }; return n; }); }} className="h-7 rounded border border-slate-200 bg-white px-1" aria-label={t("ตั้งส่วนให้ที่ติ๊ก", "Set part for ticked")}>
                    <option value="">{t("ตั้งส่วนให้ที่ติ๊ก…", "Set part for ticked…")}</option>
                    {LAY_PARTS.map((x) => <option key={x.key} value={x.key}>{t(x.th, x.en)}</option>)}
                  </select>
                  <button type="button" onClick={() => { setSel((s) => new Set([...s].filter((x) => !ticked.has(x)))); setTicked(new Set()); }} className="h-7 rounded border border-slate-200 bg-white px-2 text-slate-700 hover:bg-rose-50 hover:text-rose-700">{t("เอาออกจากที่เลือก", "Deselect")}</button>
                  <button type="button" onClick={() => setTicked(new Set())} className="h-7 px-1 text-slate-500 hover:underline">{t("ล้างติ๊ก", "Clear ticks")}</button>
                </div>
              )}
              <div className="max-h-[58vh] divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
                {!rows.length && <p className="p-4 text-center text-xs text-slate-500">{t("ยังไม่ได้เลือก — กดที่ชิ้นบนภาพ", "Nothing selected — click pieces on the drawing")}</p>}
                {rows.map((r) => (
                  <RowView key={r.it.id} n={num.get(r.it.id) ?? 0} it={r.it} holes={r.holes.length} inner={r.inner.length} m={meta[r.it.id]} k={k} hl={hover === r.it.id}
                    open={openRow === r.it.id} onOpen={() => setOpenRow((o) => (o === r.it.id ? null : r.it.id))} ticked={ticked.has(r.it.id)} onTick={() => tick(r.it.id)} was={done.has(r.it.id)}
                    onEditPoints={() => setEditId(r.it.id)}
                    onHover={(on) => setHover(on ? r.it.id : null)} onChange={(p) => setM(r.it.id, p)} onRemove={() => toggle(r.it.id)} />
                ))}
              </div>
              {done.size > 0 && <p className="mt-1 px-1 text-[11px] text-emerald-700">{t(`✓ บนภาพ = เพิ่มเข้าแบบตัดไปแล้ว ${done.size} ชิ้น (กดเลือกซ้ำได้)`, `✓ on the drawing = already added (${done.size}) · you can pick them again`)}</p>}
            </div>
          </div>
        </div>
      )}
      {editId && data && (() => {
        const it = data.items.find((x) => x.id === editId);
        if (!it) return null;
        const b = it.box;
        return (
          <ShapeEditor open initialEdit title={t(`แก้จุด: ${meta[it.id]?.name || it.name} (ขนาดในไฟล์)`, `Edit points: ${meta[it.id]?.name || it.name} (file size)`)} onClose={() => setEditId(null)}
            initial={[{ shape: moveShape(it.shape, -b.x, -b.y), holes: it.holes.map((h) => moveShape(h, -b.x, -b.y)), count: 1, allow: 0, name: meta[it.id]?.name || it.name }]}
            onSave={(res) => { setEditId(null); const p = res.pieces[0]; if (p) applyEdit(it, p.shape, p.holes ?? []); }} />
        );
      })()}
    </ERPModal>
  );
}

/** พื้นที่งานกลาง (WorkStage) ของภาพไฟล์ — แยกเป็นลูก เพราะ useWorkStage วัดกล่องตอน mount (ภาพโผล่หลังอ่านไฟล์เสร็จ · อยู่ในป๊อป)
 *  viewportProps รับ ws → รู้ว่างานล้นจอไหม (ลากพื้นหลังตอนล้น = เลื่อนงาน ไม่ใช่ลากกรอบ) */
function SheetStage({ opts, children, viewportProps, ...rest }: {
  opts: Parameters<typeof useWorkStage>[0]; children: (ws: WorkStageState) => ReactNode; viewportProps?: (ws: WorkStageState) => HTMLAttributes<HTMLDivElement>;
} & Omit<ComponentProps<typeof WorkStage>, "ws" | "children" | "viewportProps">) {
  const ws = useWorkStage(opts);
  return <WorkStage ws={ws} viewportProps={viewportProps?.(ws)} {...rest}>{children(ws)}</WorkStage>;
}

/** แถวชิ้นแบบสั้น: ติ๊ก · เลข · ชื่อ/รหัส · ส่วน · ขนาด · จำนวน — กดแถว = เปิดช่องแก้ (ชื่อ · ส่วน · ขนาด · จำนวน · แก้จุด) */
function RowView({ n, it, holes, inner, m, k, hl, open, onOpen, ticked, onTick, was, onEditPoints, onHover, onChange, onRemove }: {
  n: number; it: Item; holes: number; inner: number; m: Meta; k: number; hl: boolean;
  open: boolean; onOpen: () => void; ticked: boolean; onTick: () => void; was: boolean; onEditPoints: () => void;
  onHover: (on: boolean) => void; onChange: (p: Partial<Meta>) => void; onRemove: () => void;
}) {
  const t = useT();
  const f = m.k ?? k;
  const W = r1(it.box.w * f), H = r1(it.box.h * f);
  const [w, setW] = useState(String(W)), [h, setH] = useState(String(H));
  useEffect(() => { setW(String(W)); setH(String(H)); }, [W, H]);
  const commit = (v: string, side: "w" | "h") => {
    const x = Number(v), base = side === "w" ? it.box.w : it.box.h;
    if (x > 0 && x <= 500 && base > 0) onChange({ k: x / base }); else { setW(String(W)); setH(String(H)); }
  };
  const inp = "h-8 w-full rounded border border-slate-200 bg-white px-1.5 text-sm";
  const extra = [holes ? t(`รูเจาะ ${holes} รู`, `${holes} holes`) : "", inner ? t(`เส้นใน ${inner} เส้น`, `${inner} inner lines`) : ""].filter(Boolean).join(" · ");
  return (
    <div onPointerEnter={() => onHover(true)} onPointerLeave={() => onHover(false)} className={`${hl ? "bg-indigo-50/60" : ""} ${open ? "bg-slate-50" : ""}`}>
      <div className="flex items-center gap-2 px-2 py-1.5">
        <input type="checkbox" checked={ticked} onChange={onTick} aria-label={t(`ติ๊ก ${m.name}`, `Tick ${m.name}`)} />
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-800">{n}</span>
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <span className="min-w-0 truncate text-[13px] text-slate-800">{m.name || <span className="text-slate-400">{t("(รหัสอัตโนมัติ)", "(auto code)")}</span>}</span>
          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-px text-[11px] text-slate-600">{t(partLabel(m.part), partLabelEn(m.part))}</span>
          {was && <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 py-px text-[11px] text-emerald-700">{t("เคยเพิ่มแล้ว", "added before")}</span>}
          <span className="ml-auto shrink-0 text-[11px] tabular-nums text-slate-500">{W}×{H}{m.count > 1 ? ` ×${m.count}` : ""}</span>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={12} />
        </button>
        <button type="button" onClick={onRemove} aria-label={t(`เอา ${m.name} ออก`, `Remove ${m.name}`)} className="h-6 w-6 shrink-0 rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="x" /></button>
      </div>
      {open && (
        <div className="space-y-1.5 px-2 pb-2 pl-9">
          <div className="grid grid-cols-2 gap-1">
            <input list="fl-piece-names" value={m.name} onChange={(e) => onChange({ name: e.target.value.slice(0, 80) })} placeholder={t("ไม่ใส่ = รหัสอัตโนมัติ", "Empty = auto code")} className={inp} aria-label={t("ชื่อชิ้น", "Piece name")} />
            <select value={m.part} onChange={(e) => onChange({ part: e.target.value as LayPart })} className={inp} aria-label={t("ส่วนของกระเป๋า", "Bag part")}>
              {LAY_PARTS.map((x) => <option key={x.key} value={x.key}>{t(x.th, x.en)}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <input value={w} onChange={(e) => setW(e.target.value)} onBlur={() => commit(w, "w")} onKeyDown={(e) => { if (e.key === "Enter") commit(w, "w"); }} className={`${inp} w-16 text-right tabular-nums`} aria-label={t("กว้าง ซม.", "Width cm")} />
            <span className="text-slate-400">×</span>
            <input value={h} onChange={(e) => setH(e.target.value)} onBlur={() => commit(h, "h")} onKeyDown={(e) => { if (e.key === "Enter") commit(h, "h"); }} className={`${inp} w-16 text-right tabular-nums`} aria-label={t("สูง ซม.", "Height cm")} />
            <span className="ml-1 whitespace-nowrap text-xs text-slate-400">{t("ซม. · จำนวน", "cm · qty")}</span>
            <input type="number" min={1} max={MAX_COUNT} value={m.count} onChange={(e) => onChange({ count: Math.max(1, Math.min(MAX_COUNT, Math.round(Number(e.target.value) || 1))) })} className={`${inp} w-14`} aria-label={t("จำนวน", "Quantity")} />
            <button type="button" onClick={onEditPoints} className="ml-auto inline-flex h-8 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:vector-bezier" size={14} /> {t("แก้จุด", "Edit points")}</button>
          </div>
          {(extra || m.k != null) && (
            <div className="flex gap-2 text-[11px] text-slate-500">{extra}{m.k != null && <button type="button" onClick={() => onChange({ k: null })} className="text-indigo-600 hover:underline">{t("คืนขนาดตาม % ทั้งไฟล์", "Reset to whole-file %")}</button>}</div>
          )}
        </div>
      )}
    </div>
  );
}
