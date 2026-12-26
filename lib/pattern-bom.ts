/**
 * 🧵 แพตเทิร์น → ร่างสูตร BOM — สูตรบริสุทธิ์ ไม่มีหน้าจอ (สเปก BOM §2 + §5 · เจ้าของเลือก 2026-12-07 "เอาตามตัวอย่าง + ข้อเสนอ 1–5")
 *
 *   ชิ้นจากไฟล์ (DXF/AI/PDF/SVG · ตัวนำเข้าเดิม) หรือจากรูป (PhotoModal เดิม) → ตรวจชิ้น/เติมวัสดุ → จัดวางผ้าด้วยตัวเดิม (lib/pattern-nest)
 *   → บรรทัดสูตรที่ส่งเข้าคิวขอแก้สูตร (bom_change_requests) — ไม่เขียน bom_lines ตรง
 *
 *   แยก 2 ค่าชัดเจน:
 *     · พื้นที่ชิ้นงาน = พื้นที่เส้นตัดจริง × จำนวนชิ้น (เก็บเป็นรูปทรงในบรรทัด: bom_lines.shape แบบ "คิดจากพื้นที่จริง")
 *     · ปริมาณเบิกจริง = ความยาวผ้าที่จัดวางได้จริง × หน้ากว้าง (รวมช่องว่าง/เศษ) + เผื่อเสียที่ผู้ใช้ใส่
 *   → เผื่อเสีย% ของบรรทัด = ส่วนต่างระหว่าง 2 ค่า — สูตรคำนวณเดิมของหน้า BOM (lib/bom-calc fabricQty) จึงได้ปริมาณเบิกจริงเท่ากันเป๊ะ
 *     แม้มีคนเปิดบรรทัดไปคำนวณใหม่ก็ไม่เพี้ยน
 *   เผื่อเย็บ: ชิ้นเก็บ "เส้นเย็บ + ค่าเผื่อ" แบบเดียวกับทั้งระบบ — ไฟล์ที่มีทั้งเส้นตัดและเส้นเย็บใช้ค่าจากไฟล์ (ไม่บวกซ้ำ)
 *
 * ใช้ที่: app/fabric-calc/pattern-bom.tsx · เทสต์ lib/__tests__/pattern-bom.test.ts · คู่มือ docs/pattern-to-bom.md
 */
import { fabricQty } from "@/lib/bom-calc";
import { cleanLineShape, flattenShape, pieceGeometry, polyD, type LineShape, type Pt, type Shape } from "@/lib/pattern-shape";
import { buildPatternDxf, buildPatternSvg, grainArrowSegs, shelfLayout, type PatternPiece } from "@/lib/pattern-sheet";
import type { NestItem, NestResult, NestRot } from "@/lib/pattern-nest";
import type { DxfPiece } from "@/lib/pattern-dxf-import";
import type { BomReqLine } from "@/app/api/bom/change-requests/route";

/** เผื่อเย็บมาจากไหน — file = ไฟล์มีทั้งเส้นตัด+เส้นเย็บ (ห้ามบวกเพิ่ม) · user = ผู้ใช้ใส่ · none = ไม่มี */
export type AllowSrc = "file" | "user" | "none";
export type PBMat = { sku: string; name: string; uom: string | null; group: string | null; face_width_cm: number | null; loss_percent: number | null; sheet_width_cm?: number | null; sheet_length_cm?: number | null; image_key?: string | null };
export type PBPiece = {
  id: string; name: string;
  /** ชิ้นต่อ 1 ใบ */ count: number;
  /** เส้นเย็บ (ขนาดสำเร็จ) ซม. */ shape: Shape; holes?: Shape[];
  allow: number; allowSrc: AllowSrc;
  grain: [Pt, Pt] | null; notches?: Pt[];
  /** หมุนตอนจัดวาง: grain = ตามทางผ้า (0/180°) · free = หมุนได้ทีละ 90° · none = ห้ามหมุน */
  rot: NestRot;
  mat: PBMat | null;
  /** ชื่อวัสดุที่ไฟล์เขียนไว้ — เอาไว้เสนอวัสดุให้เลือก ไม่ผูกเอง */ matHint?: string;
  /** มาจากไหน (ไฟล์/รูป) */ src?: string;
};
export type PBTrim = { key: string; sku: string; name: string; qty: number; uom: string | null };
export type PBGroupRule = { name: string; calc_method: string; divisor: number | null };

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;
let seq = 0;
export const pbId = (p = "pb") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

// ───────── ชิ้นจากตัวนำเข้าเดิม ─────────
export function fromDxf(ps: DxfPiece[], src: string): PBPiece[] {
  return ps.map((p, i) => ({
    id: pbId(), name: p.name || `ชิ้น ${i + 1}`, count: Math.max(1, p.count || 1), shape: p.shape, holes: p.holes,
    allow: p.allow || 0, allowSrc: p.cutOnly ? "none" : p.allow > 0 ? "file" : "none",
    grain: p.grain, notches: p.notches, rot: p.grain ? "grain" : "free", mat: null, ...(p.material ? { matHint: p.material } : {}), src,
  }));
}
/** ชิ้นแบบที่ตัวนำเข้า/ป๊อปรูปของหน้าคิดผ้าส่งมา (shape = เส้นเย็บ + allow) */
export function fromGeneric(ps: { name?: string; count?: number; shape: Shape; holes?: Shape[]; allow?: number; grain?: Pt[] | null; notches?: Pt[]; mats?: { name?: string }[] }[], src: string, allowSrc: AllowSrc): PBPiece[] {
  return ps.map((p, i) => ({
    id: pbId(), name: p.name || `ชิ้น ${i + 1}`, count: Math.max(1, p.count || 1), shape: p.shape, holes: p.holes,
    allow: p.allow || 0, allowSrc: (p.allow || 0) > 0 ? allowSrc : "none",
    grain: p.grain && p.grain.length >= 2 ? [p.grain[0], p.grain[1]] : null, notches: p.notches, rot: p.grain ? "grain" : "free", mat: null,
    ...(p.mats?.[0]?.name ? { matHint: p.mats[0].name } : {}), src,
  }));
}

// ───────── ขนาด ─────────
export type PieceStats = { cutW: number; cutH: number; sewW: number; sewH: number; cutArea: number; perimeter: number; cutPerimeter: number; cut: Pt[] };
export function pieceStats(p: Pick<PBPiece, "shape" | "holes" | "allow">): PieceStats {
  const g = pieceGeometry({ shape: p.shape, holes: p.holes, allow: p.allow });
  const len = (P: Pt[]) => P.reduce((s, q, i) => s + Math.hypot(P[(i + 1) % P.length][0] - q[0], P[(i + 1) % P.length][1] - q[1]), 0);
  return { cutW: r2(g.cutBox.w), cutH: r2(g.cutBox.h), sewW: r2(g.finished.w), sewH: r2(g.finished.h), cutArea: r2(g.cutArea), perimeter: r2(g.perimeter), cutPerimeter: r2(len(g.cut)), cut: g.cut };
}

/** ตั้งเผื่อเย็บใหม่ — ชิ้นที่ไฟล์บอกเผื่อมาแล้ว (file) ห้ามบวกซ้ำ: คืน null ถ้าผู้ใช้พยายามบวกเพิ่มบนชิ้นนั้น โดยไม่ยืนยัน */
export function setAllow(p: PBPiece, allow: number, force = false): PBPiece | null {
  if (p.allowSrc === "file" && !force && allow !== p.allow) return null;
  const a = Math.max(0, Math.min(5, Math.round(allow * 10) / 10));
  return { ...p, allow: a, allowSrc: a > 0 ? (p.allowSrc === "file" && force ? "user" : p.allowSrc === "file" ? "file" : "user") : "none" };
}

// ───────── จัดวาง (ตัวเดิม lib/pattern-nest) ─────────
/** วัสดุเดียว: ชิ้นทั้งหมด × จำนวนใบ → รายการให้ nestShapes (ชิ้นคู่ซ้าย-ขวา = ไม่พลิกเอง ใช้รูปตามไฟล์) */
export function nestItemsFor(pieces: PBPiece[], sets: number): NestItem[] {
  return pieces.map((p) => ({ key: p.id, label: p.name, outline: pieceStats(p).cut, qty: Math.max(1, p.count) * Math.max(1, sets), rot: p.rot }));
}
export type MatIssue = {
  sku: string; name: string; uom: string | null; faceWidth: number; sets: number;
  /** พื้นที่ชิ้นงานต่อใบ (ซม²) */ pieceArea: number;
  /** ยาวผ้าที่ใช้จริงต่อใบ (ซม.) จากการจัดวาง */ usedLenPerSet: number;
  /** พื้นที่ผ้าที่เบิกจริงต่อใบ (ซม²) = ยาวที่ใช้ × หน้ากว้าง × (1 + เผื่อเสีย) */ issueArea: number;
  /** ใช้ผ้าได้กี่ % */ efficiency: number;
  /** เผื่อเสียที่ผู้ใช้ใส่เพิ่ม (%) */ extraWaste: number;
  /** เผื่อเสีย% ที่ลงบรรทัด = (เบิกจริง ÷ พื้นที่ชิ้นงาน − 1) × 100 */ lineWaste: number;
  failed: string[];
};
export function issueFromNest(pieces: PBPiece[], mat: PBMat, faceWidth: number, sets: number, nest: Pick<NestResult, "length" | "failed">, extraWaste = 0): MatIssue {
  const pieceArea = r2(pieces.reduce((s, p) => s + pieceStats(p).cutArea * Math.max(1, p.count), 0));
  const usedLenPerSet = sets > 0 ? nest.length / sets : 0;
  const raw = usedLenPerSet * faceWidth, k = 1 + Math.max(0, extraWaste) / 100;
  const issueArea = r2(raw * k);
  return {
    sku: mat.sku, name: mat.name, uom: mat.uom, faceWidth, sets, pieceArea, usedLenPerSet: r2(usedLenPerSet), issueArea,
    efficiency: raw > 0 ? Math.round((pieceArea / raw) * 1000) / 10 : 0, extraWaste,
    lineWaste: pieceArea > 0 && issueArea > 0 ? r2(Math.max(0, (issueArea / pieceArea - 1) * 100)) : Math.max(0, extraWaste),
    failed: nest.failed,
  };
}

// ───────── บรรทัดสูตร ─────────
const AREA_METHODS = new Set(["area_face", "area_100", "area_sheet"]);
/** วิธีคิดของกลุ่มวัตถุดิบ (ตาราง material_groups) — ไม่รู้จัก = area_face ตัวหาร 90 (แบบผ้าม้วนทั่วไป) */
export function ruleFor(mat: PBMat, rules: PBGroupRule[]): { calc_method: string; divisor: number } {
  const g = rules.find((r) => r.name === mat.group);
  return { calc_method: g?.calc_method ?? "area_face", divisor: g?.divisor || 90 };
}
/** 1 ชิ้น = 1 บรรทัด (ชื่อชิ้น + จำนวน + ขนาดตัด + รูปทรง) · อะไหล่ = 1 บรรทัดต่อรายการ */
export function buildPatternLines(pieces: PBPiece[], issues: MatIssue[], trims: PBTrim[], rules: PBGroupRule[], opts: { attachShape?: boolean; startSeq?: number } = {}): BomReqLine[] {
  const out: BomReqLine[] = [];
  let s = opts.startSeq ?? 1;
  for (const p of pieces) {
    if (!p.mat) continue;
    const st = pieceStats(p), iss = issues.find((x) => x.sku === p.mat!.sku), rule = ruleFor(p.mat, rules);
    // เผื่อเสียจากการจัดวางใช้ได้กับกลุ่มที่คิดจากพื้นที่ (area_face/area_100/area_sheet) เท่านั้น
    //   กลุ่มคิดตามยาว (สาย/เทป) / นับชิ้น (อะไหล่) สูตรไม่ได้ใช้พื้นที่ → ใช้ %เผื่อเสียของวัสดุเอง (เช็กกับ material_groups จริง 2026-12-07)
    const byArea = AREA_METHODS.has(rule.calc_method);
    const face = iss?.faceWidth || p.mat.face_width_cm || 0, waste = iss && byArea ? iss.lineWaste : (p.mat.loss_percent ?? 0);
    const shape: LineShape | null = opts.attachShape === false ? null : cleanLineShape({ v: 1, shape: p.shape, basis: "area", allow: p.allow, ...(p.holes?.length ? { holes: p.holes } : {}), ...(p.grain ? { grain: p.grain } : {}), ...(p.notches?.length ? { notches: p.notches } : {}), name: p.name });
    const qty = fabricQty({ calc_method: rule.calc_method, divisor: rule.divisor, waste_percent: waste, pieces: p.count, cut_width: st.cutW, cut_length: st.cutH, face_width_cm: face, sheet_width: p.mat.sheet_width_cm ?? null, sheet_length: p.mat.sheet_length_cm ?? null, area_cm2: st.cutArea });
    out.push({
      slot_code: null, component_sku: p.mat.sku, component_name: p.mat.name, qty: qty ?? 0, uom: p.mat.uom, waste_percent: waste, is_optional: false,
      sequence: s++, source: "pattern_import", calc_mode: "manual", cut_block_id: null, cut_block_code: null, piece_name: p.name.slice(0, 80),
      pieces: p.count, cut_width: st.cutW, cut_length: st.cutH, face_width_cm: face || null, material_type: p.mat.group, size_variant: false, size_dim: "cut_length", size_values: {},
      no_rotate: p.rot === "none", ...(shape ? { shape } : {}),
    });
  }
  for (const t of trims) {
    if (!t.sku || !(t.qty > 0)) continue;
    out.push({ slot_code: null, component_sku: t.sku, component_name: t.name, qty: r4(t.qty), uom: t.uom, waste_percent: 0, is_optional: false, sequence: s++, source: "pattern_import", calc_mode: "manual", cut_block_id: null, cut_block_code: null, piece_name: null, pieces: null, cut_width: null, cut_length: null, face_width_cm: null, material_type: null, size_variant: false, size_dim: "cut_length", size_values: {}, no_rotate: false });
  }
  return out;
}

/** บรรทัดสูตรเดิม (GET /api/bom/<id>) → รูปที่ PATCH รับ — เก็บทุกคอลัมน์ (รวมรูปทรง/ชื่อชิ้น/ขนาดผืน) ไม่ให้หายตอนอนุมัติ */
export function rawToSaveLine(l: Record<string, unknown>, i: number): BomReqLine {
  const keep = ["slot_code", "component_sku", "component_name", "qty", "uom", "waste_percent", "is_optional", "source", "odoo_bom_line_id", "calc_mode", "cut_block_id", "cut_block_code", "piece_name", "pieces", "cut_width", "cut_length", "face_width_cm", "sheet_width", "sheet_length", "material_type", "size_variant", "size_dim", "size_values", "no_rotate", "supply_form", "shape", "sku_ack"];
  const o: Record<string, unknown> = {};
  for (const k of keep) if (l[k] !== undefined) o[k] = l[k];
  return { ...(o as BomReqLine), qty: Number(l.qty) || 0, sequence: i + 1 };
}
/** บรรทัดชิ้นตัด = มีขนาดตัดหรือรูปทรง (ผ้า/หนังที่ตัดเป็นชิ้น) */
export const isCutLine = (l: BomReqLine): boolean => !!l.shape || (Number(l.cut_width) > 0 && Number(l.cut_length) > 0);
/**
 * รวมกับสูตรเดิม · append = ต่อท้าย · replace_cut = ลบบรรทัดชิ้นตัดเดิมของวัสดุที่แพตเทิร์นนี้มี แล้วใส่ชุดใหม่ (อะไหล่เดิมคงไว้)
 * คืนรายการใหม่ + สรุปเพื่อโชว์ก่อนส่ง
 */
export function mergeLines(base: BomReqLine[], add: BomReqLine[], mode: "append" | "replace_cut"): { lines: BomReqLine[]; removed: BomReqLine[]; added: number } {
  const mats = new Set(add.filter(isCutLine).map((l) => l.component_sku));
  const removed = mode === "replace_cut" ? base.filter((l) => isCutLine(l) && mats.has(l.component_sku)) : [];
  const kept = base.filter((l) => !removed.includes(l));
  return { lines: [...kept, ...add].map((l, i) => ({ ...l, sequence: i + 1 })), removed, added: add.length };
}

/** ตรวจก่อนส่ง — ข้อที่ต้องแก้ (ห้ามส่ง) */
export function draftProblems(pieces: PBPiece[], issues: MatIssue[], t: (th: string, en: string) => string = (th) => th): string[] {
  const out: string[] = [];
  const noMat = pieces.filter((p) => !p.mat).length;
  if (!pieces.length) out.push(t("ยังไม่มีชิ้นงาน", "No pieces yet"));
  if (noMat) out.push(t(`${noMat} ชิ้นยังไม่เลือกวัสดุ`, `${noMat} pieces have no material`));
  const mats = [...new Set(pieces.filter((p) => p.mat).map((p) => p.mat!.sku))];
  for (const m of mats) {
    const i = issues.find((x) => x.sku === m);
    if (!i) out.push(t(`วัสดุ ${m} ยังไม่ได้จัดวางผ้า`, `Material ${m} hasn't been nested`));
    else if (i.failed.length) out.push(t(`วัสดุ ${m}: ชิ้นใหญ่กว่าหน้ากว้าง ${i.failed.join(", ")}`, `Material ${m}: pieces wider than the fabric: ${i.failed.join(", ")}`));
  }
  return out;
}

// ───────── ส่งออกไฟล์ขนาดจริง (ตัวเดิม lib/pattern-sheet) ─────────
/** ชิ้น → ชิ้นของใบแพตเทิร์นเดิม (เส้นตัด + เส้นเย็บ + ทางผ้า · หน่วย ซม. เริ่มที่ 0,0) */
export function toPatternPieces(pieces: PBPiece[]): PatternPiece[] {
  return pieces.map((p, i) => {
    const st = pieceStats(p);
    const minX = Math.min(...st.cut.map((q) => q[0])), minY = Math.min(...st.cut.map((q) => q[1]));
    const mv = (P: Pt[]): Pt[] => P.map(([x, y]) => [r2(x - minX), r2(y - minY)] as Pt);
    const outline = mv(st.cut), sew = p.allow > 0 ? mv(flattenShape(p.shape)) : null, holes = p.holes?.length ? p.holes.map((h) => mv(flattenShape(h))) : null;
    const grainSegs = p.grain ? grainArrowSegs(mv([p.grain[0]])[0], mv([p.grain[1]])[0]) : null;
    return {
      id: `P${i + 1}`, name: p.name, material: p.mat?.name ?? "", group: p.mat?.group ?? "", w: st.cutW, h: st.cutH, count: p.count,
      faceWidth: p.mat?.face_width_cm ?? null, note: null, outline, sewOutline: sew, holes, grainSegs, area: st.cutArea, fin: { w: st.sewW, h: st.sewH },
      // SVG วาดจาก path (ไม่มี d = วาดเป็นสี่เหลี่ยม) · DXF ใช้ outline/holes/sewOutline
      d: polyD(outline) + (holes ?? []).map((h) => polyD(h)).join(""), sewD: sew ? polyD(sew) : null,
      marksD: grainSegs ? grainSegs.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join("") : null,
    };
  });
}
/** ไฟล์ขนาดจริง 1:1 — DXF (มม. · AAMA ได้) หรือ SVG · เรียงชิ้นเป็นแถวกว้างไม่เกิน maxWidth ซม. */
export function exportPatternFile(pieces: PBPiece[], kind: "dxf" | "dxf-aama" | "svg", maxWidth = 150): string {
  const lay = shelfLayout(toPatternPieces(pieces), maxWidth, 2);
  return kind === "svg" ? buildPatternSvg(lay) : buildPatternDxf(lay, { profile: kind === "dxf-aama" ? "aama" : undefined, stamp: "ERP pattern-bom" });
}

// ───────── ร่างงานนำเข้า (เก็บไว้เปิดแก้/ลบ/ทำซ้ำ) ─────────
export type PBDraft = { v: 1; title: string; pieces: PBPiece[]; trims: PBTrim[]; sets: number; extra: Record<string, number>; face: Record<string, number>; product: { sku: string; name: string } | null; source: string };
export function cleanDraft(raw: unknown): PBDraft | null {
  const o = raw as Partial<PBDraft> | null;
  if (!o || o.v !== 1 || !Array.isArray(o.pieces)) return null;
  const pieces = o.pieces.filter((p) => p && typeof p.id === "string" && p.shape && typeof p.shape === "object").slice(0, 200);
  return { v: 1, title: String(o.title ?? "").slice(0, 120), pieces, trims: (Array.isArray(o.trims) ? o.trims : []).slice(0, 100), sets: Math.max(1, Math.min(500, Number(o.sets) || 10)), extra: o.extra ?? {}, face: o.face ?? {}, product: o.product ?? null, source: String(o.source ?? "") };
}
