/**
 * 🧵 วัสดุของกระเป๋า 1 ใบในแผนวาง (เจ้าของเลือก 2026-12-22 แบบ A + ข้อ 1-4) — เลือกวัสดุตรง ๆ (หนัง · แคนวาส · ไนลอน · PU + ลายผิว) แทน "กลุ่มวัสดุ"
 *   ข้อมูลข้างใต้ยังเป็นกลุ่มของแบบตัด (LayGroup) + ค่าที่ใบเปลี่ยน (bag.groups / bag.fills) → แผนเก่าเปิดได้เหมือนเดิม
 *   ทุกตัวคืน patch ของใบเดียว → ย้อนกลับ (Ctrl+Z) ครั้งเดียวทั้งก้อน
 */
import { FINISHES_3D, MATERIALS_3D, fillOf, isLining, type LayBag, type LayFill, type LayGroup, type LayPiece, type Look3d, type Mat3dKey, type PlainFill } from "@/lib/fabric-lay";

type BagPart = Pick<LayBag, "fills" | "groups">;
export type StylePatch = Pick<Partial<LayBag>, "fills" | "groups">;
/** ค่าที่เปลี่ยนได้ของชิ้นสีพื้น */
export type StyleSet = { color?: string; th?: string; en?: string; look?: Look3d };

/** วัสดุของหน้าตานี้ (ค่าเก่า: หนังเงา/หนังด้าน = หนัง · แคนวาส = แคนวาส · กำมะหยี่/ยังไม่เลือก = null) */
export const matOf = (l: Look3d | null | undefined): Mat3dKey | null =>
  l?.mat ?? (l?.finish === "glossy" || l?.finish === "matte" ? "leather" : l?.finish === "canvas" ? "canvas" : null);
/** เลือกวัสดุ (ลายแรกถ้าไม่ระบุ) — คงความสว่างเดิม · ความเงาเริ่มตามลายใหม่ · ขนาดลายคงไว้เมื่อเป็นวัสดุเดิม */
export function withMaterial(l: Look3d | null | undefined, mat: Mat3dKey, tex?: string): Look3d {
  const m = MATERIALS_3D.find((x) => x.key === mat)!;
  return { mat, tex: (m.tex.find((x) => x.key === tex) ?? m.tex[0]).key, ...(l?.bright ? { bright: l.bright } : {}), ...(l?.mat === mat && l.scale ? { scale: l.scale } : {}) };
}
/** ชื่อวัสดุ [ไทย, อังกฤษ] เช่น หนัง ลายเม็ด · ยังไม่เลือก = null */
export function materialLabel(l: Look3d | null | undefined): [string, string] | null {
  const m = MATERIALS_3D.find((x) => x.key === l?.mat);
  if (m) { const x = m.tex.find((q) => q.key === l?.tex); return [`${m.th}${x ? ` ${x.th}` : ""}`, `${m.en}${x ? ` · ${x.en}` : ""}`]; }
  const f = FINISHES_3D.find((x) => x.key === l?.finish);
  return f ? [f.th, f.en] : null;
}

/** กลุ่มที่โมเดล 3D ใช้ (ผ้าที่ไม่มีชิ้นแบบตัด) — รวมโมเดลตอนเปิดกระเป๋า */
export function meshGroupKeys(m3: { meshes?: { fill?: LayFill }[]; open?: { meshes?: { fill?: LayFill }[] } | null } | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const m of [...(m3?.meshes ?? []), ...(m3?.open?.meshes ?? [])]) if (m.fill?.kind === "group") out.add(m.fill.group);
  return out;
}

const groupKeyOf = (bag: BagPart, p: LayPiece, groups: LayGroup[]) => { const f = fillOf(bag, p, groups); return f.kind === "plain" ? f.group ?? null : null; };
/** กลุ่มนี้คือซับใน: ชื่อบอกว่าซับ หรือชิ้นที่ใช้เป็นชิ้นซับทั้งหมด (และโมเดลไม่ได้ใช้กับตัวนอก) */
function isLiningGroup(g: LayGroup, bag: BagPart, pieces: LayPiece[], groups: LayGroup[], mesh: Set<string>): boolean {
  const used = pieces.filter((p) => groupKeyOf(bag, p, groups) === g.key);
  if (used.some((p) => !isLining(p))) return false;
  return /ซับ|lining/i.test(g.name) || (used.length > 0 && !mesh.has(g.key));
}
const groupFill = (bag: BagPart, g: LayGroup): PlainFill => fillOf(bag, { id: "", fill: { kind: "group", group: g.key } }, [g]) as PlainFill;

export type StyleRow = { key: string; kind: "group" | "piece"; id: string; name: string; fill: PlainFill; count: number };
/** ส่วนที่เป็นสีพื้นของใบนี้ ไม่รวมซับใน: กลุ่มที่ใช้อยู่ (ชิ้นหรือโมเดล 3D) แล้วตามด้วยชิ้นที่ตั้งสีเอง */
export function plainRows(bag: BagPart, pieces: LayPiece[], groups: LayGroup[], mesh: Set<string> = new Set()): StyleRow[] {
  const rows: StyleRow[] = [], main = mainPieces(pieces);
  for (const g of groups) {
    const n = main.filter((p) => groupKeyOf(bag, p, groups) === g.key).reduce((s, p) => s + p.count, 0);
    if ((!n && !mesh.has(g.key)) || isLiningGroup(g, bag, main, groups, mesh)) continue;
    rows.push({ key: `g:${g.key}`, kind: "group", id: g.key, name: g.name, fill: groupFill(bag, g), count: n });
  }
  for (const p of main) {
    const f = fillOf(bag, p, groups);
    if (f.kind === "plain" && !f.group && !isLining(p)) rows.push({ key: `p:${p.id}`, kind: "piece", id: p.id, name: p.name, fill: f, count: p.count });
  }
  return rows;
}
/** ชิ้นหลัก (ส่วนที่ตัดต่อ = นับที่ชิ้นเดิมครั้งเดียว) */
function mainPieces(pieces: LayPiece[]): LayPiece[] {
  const seen = new Set<string>(), out: LayPiece[] = [];
  for (const p of pieces) { const k = p.joinOf ?? p.id; if (!seen.has(k)) { seen.add(k); out.push(k === p.id ? p : { ...p, id: k }); } }
  return out;
}

export type LiningInfo = { groups: string[]; pieces: string[]; /** ค่าที่โชว์ · null = ซับตัดจากผ้าลาย */ fill: PlainFill | null };
/** ซับในของใบนี้: กลุ่มซับ + ชิ้นซับที่ไม่ได้อยู่ในกลุ่มนั้น · ไม่มีซับ = null */
export function liningOf(bag: BagPart, pieces: LayPiece[], groups: LayGroup[], mesh: Set<string> = new Set()): LiningInfo | null {
  const main = mainPieces(pieces);
  const gs = groups.filter((g) => isLiningGroup(g, bag, main, groups, mesh) && (mesh.has(g.key) || main.some((p) => groupKeyOf(bag, p, groups) === g.key)));
  const ps = main.filter((p) => isLining(p) && !gs.some((g) => g.key === groupKeyOf(bag, p, groups)));
  if (!gs.length && !ps.length) return null;
  const own = ps.map((p) => fillOf(bag, p, groups)).find((f): f is PlainFill => f.kind === "plain") ?? null;
  return { groups: gs.map((g) => g.key), pieces: ps.map((p) => p.id), fill: gs[0] ? groupFill(bag, gs[0]) : own };
}

/** ใส่ค่าใหม่ให้หลายส่วนพร้อมกัน (กลุ่ม = เฉพาะใบนี้ · ชิ้น = ตั้งเอง) — ช่องที่ไม่ส่งคงเดิม */
export function setStyle(bag: BagPart, pieces: LayPiece[], groups: LayGroup[], to: { groups?: string[]; pieces?: string[] }, v: StyleSet): StylePatch {
  const fills = { ...(bag.fills ?? {}) }, gs = { ...(bag.groups ?? {}) };
  const merge = (f: PlainFill): PlainFill => {
    const n: PlainFill = { ...f, ...("look" in v ? { look: v.look } : {}), ...(v.color ? { color: v.color, th: v.th, en: v.en } : {}) };
    for (const k of ["look", "th", "en"] as const) if (!n[k]) delete n[k];
    return n;
  };
  for (const key of to.groups ?? []) {
    const g = groups.find((x) => x.key === key); if (!g) continue;
    const { kind: _k, group: _g, ...rest } = merge(groupFill(bag, g));
    gs[key] = rest;
  }
  for (const id of to.pieces ?? []) {
    const p = pieces.find((x) => x.id === id || x.joinOf === id); if (!p) continue;
    const f = fillOf(bag, { id, fill: p.fill }, groups);
    const { group: _g, ...rest } = merge(f.kind === "plain" ? f : { kind: "plain", color: "#1f1f1f", th: "ดำ", en: "black" });
    fills[id] = rest;
  }
  return { fills: Object.keys(fills).length ? fills : undefined, groups: Object.keys(gs).length ? gs : undefined };
}
/** ข้อ 1: วัสดุนี้ให้ทุกส่วนสีพื้นของใบ (ไม่รวมซับใน) — คงสีของแต่ละส่วน */
export function materialAll(bag: BagPart, pieces: LayPiece[], groups: LayGroup[], mesh: Set<string>, look: Look3d): StylePatch {
  const rows = plainRows(bag, pieces, groups, mesh);
  let cur: BagPart = bag;
  for (const r of rows) cur = { ...cur, ...setStyle(cur, pieces, groups, r.kind === "group" ? { groups: [r.id] } : { pieces: [r.id] }, { look: { ...look, ...(r.fill.look?.bright ? { bright: r.fill.look.bright } : { bright: undefined }) } }) };
  return { fills: cur.fills, groups: cur.groups };
}
/** สีนี้ให้ทุกส่วนสีพื้นของใบ (ไม่รวมซับใน) — คงวัสดุของแต่ละส่วน */
export function colorAll(bag: BagPart, pieces: LayPiece[], groups: LayGroup[], mesh: Set<string>, v: { color: string; th?: string; en?: string }): StylePatch {
  const rows = plainRows(bag, pieces, groups, mesh);
  return setStyle(bag, pieces, groups, { groups: rows.filter((r) => r.kind === "group").map((r) => r.id), pieces: rows.filter((r) => r.kind === "piece").map((r) => r.id) }, v);
}

// ─── ชื่อแผน "แผน 1, 2, 3 …" ───────────
/** เลขแผนถัดไปจากชื่อที่มีแล้ว (รวมในถังขยะ) — นับเฉพาะชื่อแบบ "แผน 3" / "Plan 3" */
export function nextPlanNo(names: (string | null | undefined)[]): number {
  let max = 0;
  for (const n of names) { const m = /^\s*(?:แผน|plan)\s*(\d{1,6})\s*$/i.exec(n ?? ""); if (m) max = Math.max(max, Number(m[1])); }
  return max + 1;
}
export const autoPlanName = (names: (string | null | undefined)[], lang: unknown): string => `${lang === "en" ? "Plan" : "แผน"} ${nextPlanNo(names)}`;
