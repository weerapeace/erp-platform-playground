/**
 * ✂️ วางแบบบนผ้าลาย — สูตรล้วน (ไม่มีหน้าจอ · ใช้ได้ทั้ง API และหน้าเว็บ) · เทสต์ lib/__tests__/fabric-lay.test.ts
 *
 *   ผ้า (fabric)   = รูปผ้าที่ดัดตรงแล้ว + ขนาดจริง กว้าง×ยาว ซม. → พิกัดบนผ้า = ซม. (0,0 = มุมซ้ายบน)
 *   แบบตัด (pattern) = ชิ้นของกระเป๋า 1 แบบ · รูปชิ้น = lib/pattern-shape (เส้นเย็บ ซม.) + เผื่อเย็บ (allow) → เส้นตัด
 *   แผน (plan)     = กระเป๋าหลายใบ (bags) บนผ้า 1 ผืน + ชิ้นที่วาง (items: ตรงกลางชิ้นอยู่ที่ x,y ซม. · หมุน rot องศา · พลิก flip)
 *
 *   สูตรเรขาคณิต (เส้นตัด/เผื่อเย็บ/พลิก) ใช้ของกลาง lib/pattern-shape ทั้งหมด — ไม่เขียนซ้ำ
 *   หน้าจอ: components/fabric-lay · ภาพสรุป JPEG: components/fabric-lay/summary-image.ts
 */
import { SKINS, skinOptions, type SkinKey } from "@/lib/surface-skins";
import { cleanAllow, cleanShape, fitShape, flattenShape, mirrorShape, moveShape, pieceGeometry, rotateShape, shapeBox, type Pt, type Shape } from "@/lib/pattern-shape";

// ─── ส่วนของกระเป๋า ──────────────────────────────────────────────────────────
export const LAY_PARTS = [
  { key: "front", th: "ด้านหน้า", en: "front panel" },
  { key: "back", th: "ด้านหลัง", en: "back panel" },
  { key: "side", th: "ด้านข้าง", en: "side gusset" },
  { key: "bottom", th: "ก้นกระเป๋า", en: "bottom / base" },
  { key: "top", th: "ด้านบน / ขอบซิป", en: "top / zip strip" },
  { key: "flap", th: "ฝาปิด", en: "flap" },
  { key: "pocket", th: "ช่องกระเป๋า", en: "pocket" },
  { key: "handle", th: "หูหิ้ว", en: "handle" },
  { key: "strap", th: "สายสะพาย", en: "shoulder strap" },
  { key: "lining", th: "ซับใน", en: "lining" },
  { key: "other", th: "อื่น ๆ", en: "other part" },
] as const;
export type LayPart = (typeof LAY_PARTS)[number]["key"];
export const partLabel = (k: string): string => LAY_PARTS.find((p) => p.key === k)?.th ?? "อื่น ๆ";
export const partLabelEn = (k: string): string => LAY_PARTS.find((p) => p.key === k)?.en ?? "other part";
/** ชื่อชิ้นภาษาไทย → อังกฤษ (หน้าลูกค้าภาษาอังกฤษ) · แปลได้ไม่ครบทุกคำ = คืนชื่อเดิม */
const PIECE_WORDS: [string, string][] = [
  ["แผ่นคล้องห่วงตัวดี", "D-ring tab"], ["ตัวกระเป๋า + ฝา (ชิ้นเดียว)", "body + flap (one piece)"], ["แผ่นรองก้น", "base board"], ["ก้นกระเป๋า", "bottom"], ["ช่องกระเป๋า", "pocket"], ["ช่องด้านใน", "inside pocket"],
  ["ตัวกระเป๋า", "body"], ["ชิ้นเดียว", "one piece"], ["ชิ้นข้าง", "side piece"], ["ชิ้นสั้น", "short piece"], ["ชิ้นบน", "top piece"], ["ชิ้นล่าง", "lower piece"], ["ด้านหน้า", "front"], ["ด้านหลัง", "back"],
  ["ด้านข้าง", "side"], ["ด้านบน", "top"], ["ด้านล่าง", "lower"], ["ด้านใน", "inside"], ["สายสะพาย", "shoulder strap"], ["สายคาด", "belt"], ["สายรัด", "strap"], ["หูหิ้ว", "handle"], ["หูจับ", "handle"],
  ["ฝาปิด", "flap"], ["ซับใน", "lining"], ["ผ้าซับ", "lining"], ["หนังหลัก", "main material"], ["ผ้าซิป", "zip tape"], ["ฟันซิป", "zip teeth"], ["ซิป", "zip"], ["กระเป๋า", "bag"], ["ก้น", "bottom"], ["ฝา", "flap"], ["ส่วนที่", "part"], ["ซ้าย", "left"], ["ขวา", "right"], ["ชิ้น", "piece"],
];
export function pieceNameEn(name: string): string {
  if (!/[ก-๙]/.test(name)) return name;
  let s = name;
  for (const [th, en] of PIECE_WORDS) s = s.split(th).join(` ${en} `);
  if (/[ก-๙]/.test(s)) return name;
  s = s.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** ชุดชิ้นที่ชื่อเป็นอังกฤษ — เก็บชื่อเดิมไว้ที่ rawName (จับคู่กับโมเดล 3D/พื้นที่ผ้าที่จำชื่อเดิม) */
export const piecesEn = (pieces: LayPiece[]): LayPiece[] => pieces.map((p) => { const en = pieceNameEn(p.name); return en === p.name ? p : { ...p, name: en, rawName: p.name }; });
const isPart = (v: unknown): v is LayPart => LAY_PARTS.some((p) => p.key === v);

// ─── ชั้นของชิ้น (ตัวนอก / ซับใน) + ติดกับชิ้นไหน (เจ้าของเลือกแบบ A 2026-12-15) ───
export const LAY_LAYERS = [
  { key: "shell", th: "ตัวนอก", en: "Outer" },
  { key: "lining", th: "ซับใน", en: "Lining" },
] as const;
export type LayLayer = (typeof LAY_LAYERS)[number]["key"];
/** ประกบ = ซับของชิ้นนั้น · เย็บบน = เย็บติดบนชิ้นนั้น (เช่น ช่องในเย็บบนซับหลัง) */
export type LayAttach = { to: string; how: "backs" | "sewn" };
export const ATTACH_HOWS = [
  { key: "backs", th: "ประกบ", en: "Lines" },
  { key: "sewn", th: "เย็บบน", en: "Sewn on" },
] as const;
/** ชิ้นนี้เป็นชั้นซับไหม (ชิ้นเก่าที่ตั้งส่วน "ซับใน" = นับเป็นซับด้วย) */
export const isLining = (p: Pick<LayPiece, "layer" | "part">) => p.layer === "lining" || p.part === "lining";
/** ชิ้นเก่า (ส่วน = ซับใน) → เดาส่วนจริงจากชื่อ (ซับในหน้า → ด้านหน้า) · ไม่รู้ = other */
export function guessLiningPart(name: string): LayPart {
  const n = name.replace(/ซับใน|ซับ|lining/gi, " ");
  const g = guessPartFromName(n);
  return g && g !== "lining" ? g : "other";
}
/** ชิ้นเก่าที่ควรแปลง: ส่วน = ซับใน แต่ยังไม่มีชั้น → แนะนำ ส่วนใหม่ + ประกบชิ้นตัวนอกส่วนเดียวกัน (ไซส์เดียวกัน) · ให้เจ้าของกดยืนยันก่อน */
export function legacyLiningFix(pieces: LayPiece[]): { id: string; part: LayPart; attach?: LayAttach }[] {
  return pieces.filter((p) => p.part === "lining" && !p.layer).map((p) => {
    const part = guessLiningPart(p.name);
    const host = part === "other" ? null : pieces.find((q) => q.id !== p.id && !isLining(q) && q.part === part && (q.size ?? "") === (p.size ?? ""));
    return { id: p.id, part, ...(host ? { attach: { to: host.id, how: "backs" as const } } : {}) };
  });
}
/** สร้างชิ้นซับจากชิ้นตัวนอก: รูป/จำนวน/คู่ซ้ายขวา/เผื่อเย็บเหมือนกัน · ชั้นซับ · ประกบชิ้นนั้น · ทำจากกลุ่มผ้าซับ (ถ้ามี) */
export function liningFrom(p: LayPiece, id: string, group?: string | null): LayPiece {
  return {
    id, part: p.part, name: p.name ? `ซับ${p.name}`.slice(0, 80) : "", shape: p.shape, ...(p.holes?.length ? { holes: p.holes } : {}), ...(p.inner?.length ? { inner: p.inner } : {}),
    count: p.count, mirror: p.mirror, allow: p.allow, src: p.src, ...(p.size ? { size: p.size } : {}),
    layer: "lining", attach: { to: p.id, how: "backs" }, ...(group ? { fill: { kind: "group" as const, group } } : {}),
  };
}

/** สีแยกกระเป๋าแต่ละใบบนกระดาน (วนซ้ำเมื่อเกิน) */
export const BAG_COLORS = ["#2563eb", "#ea580c", "#7c3aed", "#059669", "#db2777", "#ca8a04", "#0891b2", "#dc2626"];

/** เดาส่วนของกระเป๋าจากชื่อชิ้นในไฟล์ (ไทย/อังกฤษ · ชื่อจาก CLO3D/Illustrator) — ไม่รู้ = null ให้หน้าจอเดาจากรูปทรงต่อ */
const PART_WORDS: [LayPart, RegExp][] = [
  ["lining", /lining|ซับ/i],
  ["front", /front|หน้า/i],
  ["back", /back|rear|หลัง/i],
  ["bottom", /bottom|base|ก้น|ฐาน/i],
  ["flap", /flap|lid|ฝา/i],
  ["pocket", /pocket|ช่อง|กระเป๋าใน/i],
  ["handle", /handle|หูหิ้ว|หู/i],
  ["strap", /strap|belt|สาย/i],
  ["top", /zip|top|ซิป|ขอบบน|ด้านบน/i],
  ["side", /side|gusset|ข้าง/i],
];
export function guessPartFromName(name: string): LayPart | null {
  const n = name.replace(/[_.-]+/g, " ");
  return PART_WORDS.find(([, re]) => re.test(n))?.[0] ?? null;
}
/** ชนิดชิ้นที่เดาจากรูปทรง (lib/pattern-import-assist · guessPieceTypes) → ส่วนของกระเป๋า · ตัวกระเป๋าชิ้นแรก = หน้า ชิ้นถัดไป = หลัง */
export function partFromShapeType(t: string, bodyIndex: number): LayPart {
  if (t === "body") return bodyIndex === 0 ? "front" : bodyIndex === 1 ? "back" : "other";
  return ({ side: "side", base: "bottom", handle: "handle", zip: "top", pocket: "pocket" } as Record<string, LayPart>)[t] ?? "other";
}
/** ชื่อชิ้นที่ใช้บ่อย — ช่องชื่อชิ้นมีให้เลือก (พิมพ์เองได้) */
export const PIECE_NAMES = ["ชิ้นหน้า", "ชิ้นหลัง", "ชิ้นข้าง", "ก้น", "ขอบซิป", "ฝาปิด", "ช่องใส่ของ", "หูหิ้ว", "สายสะพาย", "ซับในหน้า", "ซับในหลัง", "แถบเล็ก / ห่วง"];

// ─── ไซส์ของแบบตัด (1 แบบตัดมีได้หลายไซส์ · key "" = ไซส์แรก/ไซส์เดียวของแบบตัดเดิม) ───
export type LaySize = { key: string; label: string };
export const MAX_SIZES = 8;
export const DEFAULT_SIZE: LaySize = { key: "", label: "ไซส์เดียว" };
/** แท็บไซส์ที่จะโชว์ — ยังไม่ตั้งไซส์ = 1 แท็บ "ไซส์เดียว" */
export const sizeTabs = (sizes: LaySize[] | null | undefined): LaySize[] => (sizes?.length ? sizes : [DEFAULT_SIZE]);
export const sizeName = (sizes: LaySize[] | null | undefined, key: string | null | undefined): string => sizeTabs(sizes).find((s) => s.key === (key ?? ""))?.label ?? "ไซส์ที่ถูกลบ";
/** ชิ้นของไซส์นั้น */
export const piecesOfSize = (pieces: LayPiece[], size: string | null | undefined): LayPiece[] => pieces.filter((p) => (p.size ?? "") === (size ?? ""));
export type PatternLike = { pieces: LayPiece[]; sizes?: LaySize[] | null; defaults?: { hardware?: LayHardware | null; groups?: LayGroup[] | null } | null };
/** ชิ้นที่กระเป๋าใบนี้ต้องใช้ (ตามไซส์ที่เลือก) */
export const bagPieces = (bag: Pick<LayBag, "pattern_id" | "size">, patterns: Record<string, PatternLike | undefined>): LayPiece[] =>
  piecesOfSize(patterns[bag.pattern_id]?.pieces ?? [], bag.size);
/** ชิ้นที่ต้องวางบนผ้าของใบนี้ — ชิ้นที่ตัดต่อ (bag.splits) แทนด้วยส่วนย่อย */
export const layPieces = (bag: Pick<LayBag, "pattern_id" | "size" | "splits">, patterns: Record<string, PatternLike | undefined>): LayPiece[] =>
  splitAll(bagPieces(bag, patterns), bag.splits);
export function splitAll(pieces: LayPiece[], splits: Record<string, LaySplit> | undefined): LayPiece[] {
  if (!splits || !Object.keys(splits).length) return pieces;
  return pieces.flatMap((p) => (splits[p.id] ? splitPiece(p, splits[p.id]) : [p]));
}
export const splitPartId = (pid: string, k: number) => `${pid}-j${k}`;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
/** ตัดรูป (Sutherland–Hodgman) เก็บฝั่ง ≤ c (less) หรือ ≥ c */
function clipHalf(P: Pt[], ax: 0 | 1, c: number, less: boolean): Pt[] {
  if (!Number.isFinite(c) || !P.length) return P;
  const ins = (q: Pt) => (less ? q[ax] <= c + 1e-9 : q[ax] >= c - 1e-9);
  const cross = (a: Pt, b: Pt): Pt => { const t = (c - a[ax]) / (b[ax] - a[ax] || 1e-12); const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; q[ax] = c; return q; };
  const out: Pt[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    if (ins(a)) { out.push(a); if (!ins(b)) out.push(cross(a, b)); } else if (ins(b)) out.push(cross(a, b));
  }
  return out;
}
/** ตัดเส้น (เส้นพับ/เส้นใน) ให้อยู่ในช่วง lo..hi ของแกน */
function clipLine(L: Pt[], ax: 0 | 1, lo: number, hi: number): Pt[][] {
  const out: Pt[][] = []; let cur: Pt[] = [];
  const inR = (q: Pt) => q[ax] >= lo - 1e-9 && q[ax] <= hi + 1e-9;
  const at = (a: Pt, b: Pt, c: number): Pt => { const t = (c - a[ax]) / (b[ax] - a[ax] || 1e-12); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (let i = 0; i < L.length; i++) {
    const q = L[i];
    if (inR(q)) { if (!cur.length && i > 0) { const p = L[i - 1]; cur.push(at(p, q, p[ax] < lo ? lo : hi)); } cur.push(q); }
    else if (cur.length) { cur.push(at(L[i - 1], q, q[ax] < lo ? lo : hi)); out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out.filter((l) => l.length > 1);
}
/**
 * ตัดชิ้นเป็นส่วน ๆ ตามแนวตัด (เฉพาะแผน — แบบตัดจริงไม่เปลี่ยน · เจ้าของขอ 2026-12-15)
 *   ขอบรอยต่อได้เผื่อเย็บต่อ (seam) · ขอบอื่นเผื่อเท่าเดิม · เส้นรอยต่อโชว์เป็นเส้นใน · รูเจาะอยู่กับส่วนที่มันอยู่ทั้งรู
 */
export function splitPiece(p: LayPiece, s: LaySplit): LayPiece[] {
  const sew = flattenShape(p.shape);
  if (sew.length < 3) return [p];
  const ax: 0 | 1 = s.dir === "v" ? 0 : 1, b = polyBoxOf(sew);
  const o = ax ? b.y : b.x, len = ax ? b.h : b.w;
  const cuts = [...new Set(s.at.map((v) => r2(v)).filter((v) => v > 0.5 && v < len - 0.5))].sort((x, y) => x - y).slice(0, MAX_SPLIT_CUTS);
  if (!cuts.length) return [p];
  const seam = cleanAllow(s.seam);
  const bounds = [-Infinity, ...cuts.map((c) => o + c), Infinity];
  const n = bounds.length - 1, out: LayPiece[] = [];
  for (let k = 0; k < n; k++) {
    const lo = bounds[k], hi = bounds[k + 1];
    let P = clipHalf(clipHalf(sew, ax, lo, false), ax, hi, true);
    P = P.filter((q, i) => { const r = P[(i + 1) % P.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-6; });
    if (P.length < 3 || polyArea(P) < 0.01) continue;
    const onCut = (q: Pt) => (Number.isFinite(lo) && Math.abs(q[ax] - lo) < 1e-6) || (Number.isFinite(hi) && Math.abs(q[ax] - hi) < 1e-6);
    const allowEdges = P.map((q, i) => { const r = P[(i + 1) % P.length]; return onCut(q) && onCut(r) && Math.abs(q[ax] - r[ax]) < 1e-6 ? seam : p.allow; });
    const seams: Pt[][] = [];
    P.forEach((q, i) => { const r = P[(i + 1) % P.length]; if (allowEdges[i] === seam && onCut(q) && onCut(r) && Math.abs(q[ax] - r[ax]) < 1e-6) seams.push([q, r]); });
    const holes = (p.holes ?? []).filter((h) => { const hb = polyBoxOf(flattenShape(h)); const a = ax ? hb.y : hb.x, z = a + (ax ? hb.h : hb.w); return a >= lo - 1e-6 && z <= hi + 1e-6; });
    const inner = [...(p.inner ?? []).flatMap((l) => clipLine(l, ax, lo, hi)), ...seams];
    out.push({
      ...p, id: splitPartId(p.id, k), name: `${p.name} · ${k + 1}/${n}`,
      shape: { k: "path", nodes: P.map(([x, y]) => ({ x: r3(x), y: r3(y) })) }, holes, inner, allowEdges,
      joinOf: p.id, joinIdx: k, joinN: n, at: undefined,
    });
  }
  return out.length > 1 ? out : [p];
}
/** จุดตัดที่แนะนำ: ชิ้นที่ยาวเกินผ้า (หมุนแล้วก็ไม่พอ) → แบ่งเท่า ๆ กันให้แต่ละส่วนพอดีผ้า · พอดีอยู่แล้ว = null */
export function suggestSplit(p: Pick<LayPiece, "shape" | "holes" | "allow">, W: number, H: number, seam = 1): LaySplit | null {
  const L = pieceLocal(p, true);
  const fits = (w: number, h: number) => (w <= W + 1e-6 && h <= H + 1e-6) || (w <= H + 1e-6 && h <= W + 1e-6);
  if (fits(L.w, L.h)) return null;
  const sb = polyBoxOf(flattenShape(p.shape));
  for (const dir of (sb.w >= sb.h ? ["v", "h"] : ["h", "v"]) as ("v" | "h")[]) {
    const len = dir === "v" ? sb.w : sb.h, other = dir === "v" ? L.h : L.w;
    for (let n = 2; n <= MAX_SPLIT_CUTS + 1; n++) {
      const part = len / n + p.allow + seam;
      if (fits(dir === "v" ? part : other, dir === "v" ? other : part)) return { dir, at: Array.from({ length: n - 1 }, (_, i) => r2((len * (i + 1)) / n)), seam };
    }
  }
  return null;
}
/** กรอบเส้นเย็บของชิ้นในพิกัดรูป (แบบตัด) ลบกรอบเส้นตัด = มุมซ้ายบนของกรอบเส้นตัดในพิกัดรูป (ใช้ย้ายส่วนที่ตัดต่อให้ตรงที่เดิม) */
export function flattenSewBox(p: Pick<LayPiece, "shape" | "holes" | "allow" | "allowEdges">): { x: number; y: number; w: number; h: number } {
  const L = pieceLocal(p, true), sb = polyBoxOf(flattenShape(p.shape)), lb = polyBoxOf(L.sew);
  return { x: sb.x - lb.x, y: sb.y - lb.y, w: L.w, h: L.h };
}
/** บรรทัดในใบตัด: แยกชั้นนอก / ชั้นซับใน + ติดกับชิ้นไหน (เจ้าของเลือก 2026-12-15) · ไม่มีชิ้นซับ = ไม่มีบรรทัด */
export function layerNotes(bag: Pick<LayBag, "fills" | "groups">, pieces: LayPiece[], groups?: LayGroup[] | null): string[] {
  const lin = pieces.filter(isLining); if (!lin.length) return [];
  const named = withAutoNames(pieces), nm = new Map(named.map((p) => [p.id, p.name]));
  const mat = (p: LayPiece) => { const f = fillOf(bag, p, groups); return f.kind === "plain" ? `${f.th ?? f.color}${f.material ? ` ${f.material.code}` : ""}` : "ผ้าลาย"; };
  const row = (p: LayPiece) => { const h = p.attach ? nm.get(p.attach.to) : null; return `${nm.get(p.id)}${p.count > 1 ? ` ×${p.count}` : ""} (${mat(p)}${h ? ` · ${p.attach!.how === "sewn" ? "เย็บบน" : "ประกบ"} ${h}` : ""})`; };
  const shell = pieces.filter((p) => !isLining(p));
  return [`ชั้นนอก: ${shell.map((p) => `${nm.get(p.id)}${p.attach ? ` (เย็บบน ${nm.get(p.attach.to) ?? "?"})` : ""}`).join(" · ") || "-"}`, `ชั้นซับใน: ${lin.map(row).join(" · ")}`];
}
/** บรรทัดในใบตัด: ชิ้นไหนตัดต่อ กี่ส่วน เส้นไหน เผื่อเย็บต่อเท่าไหร่ */
export function joinNotes(bag: Pick<LayBag, "splits">, pieces: LayPiece[]): string[] {
  return pieces.flatMap((p) => {
    const s = bag.splits?.[p.id]; if (!s) return [];
    const n = splitPiece(p, s).length; if (n < 2) return [];
    return [`ต่อผ้า: ${p.name} = ${n} ส่วน (เส้น${s.dir === "v" ? "ตั้ง" : "นอน"}ที่ ${s.at.join(", ")} ซม. · เผื่อเย็บต่อ ${s.seam} ซม./ฝั่ง) — เย็บต่อก่อนประกอบ`];
  });
}
function cleanSplits(raw: unknown): Record<string, LaySplit> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Record<string, LaySplit> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_PIECES)) {
    const o = (v ?? {}) as Record<string, unknown>;
    if (!ID.test(k) || (o.dir !== "v" && o.dir !== "h") || !Array.isArray(o.at)) continue;
    const at = [...new Set(o.at.map(fin).filter((x): x is number => x != null && x > 0 && x < 500).map(r2))].sort((a, b) => a - b).slice(0, MAX_SPLIT_CUTS);
    if (at.length) out[k] = { dir: o.dir, at, seam: cleanAllow(o.seam ?? 1) };
  }
  return Object.keys(out).length ? out : null;
}

export function cleanSizes(raw: unknown): Clean<LaySize[]> {
  if (raw == null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "ข้อมูลไซส์ไม่ถูกรูปแบบ" };
  if (raw.length > MAX_SIZES) return { ok: false, error: `แบบตัด 1 แบบมีได้ไม่เกิน ${MAX_SIZES} ไซส์` };
  const out: LaySize[] = [], keys = new Set<string>(), labels = new Set<string>();
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const key = String(o.key ?? ""), label = str(o.label, 30);
    if ((key && !ID.test(key)) || keys.has(key)) return { ok: false, error: "รหัสไซส์ซ้ำหรือไม่ถูกต้อง" };
    if (!label) return { ok: false, error: "ต้องตั้งชื่อไซส์" };
    if (labels.has(label.toLowerCase())) return { ok: false, error: `ชื่อไซส์ "${label}" ซ้ำ` };
    keys.add(key); labels.add(label.toLowerCase());
    out.push({ key, label });
  }
  return { ok: true, value: out };
}

export const MAX_PIECES = 160;
export const MAX_BAGS = 12;
export const MAX_ITEMS = 300;
export const MAX_COUNT = 20;

export type LaySrc = "rect" | "svg" | "dxf" | "pattern" | "image";
export type LayPiece = {
  id: string;
  part: LayPart;
  name: string;
  /** เส้นเย็บ (ขนาดสำเร็จ) หน่วย ซม. */
  shape: Shape;
  holes?: Shape[];
  /** ต้องตัดกี่ชิ้น */
  count: number;
  /** ชิ้นคู่ซ้าย-ขวา: ชิ้นที่ 2, 4, … พลิกกระจกให้เอง */
  mirror: boolean;
  /** เผื่อเย็บ ซม. (0 = ไม่มี) */
  allow: number;
  note?: string;
  src: LaySrc;
  /** รูปอ้างอิงของชิ้น (ไฟล์ PNG/JPG ที่โยนมา) — โชว์เป็นภาพย่อ */
  ref?: string | null;
  /** ไซส์ (key ใน pattern.sizes) · ไม่มี = ไซส์แรก/ไซส์เดียว */
  size?: string;
  /** เส้นพับ / เส้นใน (พิกัดเดียวกับ shape · ซม.) — โชว์บนชิ้น ไม่ใช่เส้นตัด */
  inner?: Pt[][];
  /** ค่าเริ่มต้นของชิ้น: ผ้าลาย (วางบนผ้า) หรือ สีพื้น + วัตถุดิบ — กระเป๋าแต่ละใบเปลี่ยนได้ (bag.fills) */
  fill?: LayFill;
  /** ไม่ต้องวางบนผ้า (เช่น หูหิ้วหนังสำเร็จ · ชิ้นที่ตัดจากผ้าอื่น) — ไม่นับว่าขาดในแผนวาง (เจ้าของขอ 2026-11-30) */
  skip?: boolean;
  /** มุมซ้ายบนของเส้นเย็บในไฟล์ต้นฉบับ (ซม.) — มุมมอง "ขนาดจริง" วางชิ้นตามไฟล์ (เจ้าของขอ 2026-12-10) · ไม่มี = เรียงอัตโนมัติ */
  at?: Pt;
  /** ชั้น: ไม่มี = ตัวนอก · lining = ซับใน */
  layer?: LayLayer;
  /** ติดกับชิ้นไหน (ชิ้นในไซส์เดียวกัน) */
  attach?: LayAttach;
  /** ส่วนของชิ้นที่ตัดต่อในแผน (ไม่เก็บในแบบตัด · สร้างจาก bag.splits): ชิ้นเดิม · ส่วนที่ · ทั้งหมดกี่ส่วน */
  joinOf?: string; joinIdx?: number; joinN?: number;
  /** ชื่อเดิมก่อนแปล (piecesEn) — ใช้จับคู่เท่านั้น ไม่เก็บลงฐานข้อมูล */ rawName?: string;
  /** เผื่อเย็บรายขอบ (ส่วนที่ตัดต่อ: ขอบรอยต่อ = เผื่อเย็บต่อ) */
  allowEdges?: number[];
};
/** ชิ้นนี้ทำจากอะไร: ผ้าลาย (ตัดจากผ้าบนกระดาน) · สีพื้น (สี + วัตถุดิบ ไม่ต้องวางบนผ้า) */
export type LayMaterial = { id: string; code: string; name: string; image?: string | null };
export type LayFill = { kind: "fabric" } | { kind: "plain"; color: string; th?: string; en?: string; material?: LayMaterial; group?: string; look?: Look3d } | { kind: "group"; group: string };
/** หน้าตาวัสดุในภาพ 3D (เจ้าของเลือก 2026-12-18): ผิว · ความสว่าง (-50..50) · ความเงา (0..100 · ไม่ตั้ง = ตามผิว) — ตั้งที่กลุ่มวัสดุ */
export type Finish3d = "matte" | "glossy" | "canvas" | "velvet";
/** วัสดุของชิ้นสีพื้น + ลายผิว (เจ้าของเลือก 2026-12-22 · แทนการเลือก "กลุ่มวัสดุ") — mat มา = ใช้ mat/tex · finish = ค่าที่แผนเก่าเก็บไว้ (หน้าตาเดิม ไม่มีลายผิว) */
export type Mat3dKey = "leather" | "canvas" | "nylon" | "pu";
export type SurfaceKey = "leather-grain" | "leather-smooth" | "canvas-coarse" | "canvas-fine" | "nylon-twill" | "nylon-ripstop" | "pu-smooth" | "pu-cross" | SkinKey;
export type Look3d = { finish?: Finish3d; mat?: Mat3dKey; tex?: SurfaceKey; bright?: number; gloss?: number; /** ขนาดลายผิว % (ไม่ตั้ง = TEX_SCALE.def) */ scale?: number };
/** ขนาดลายผิว % ต่อวัสดุ (เจ้าของเลือก 2026-12-23) — 100 = ขนาดเดิมก่อนมีแถบนี้ · ไม่ตั้ง = 50 (แผนเก่าลายเล็กลงด้วย) */
export const TEX_SCALE = { min: 25, max: 400, step: 5, def: 50 } as const;
/** ขนาดลายที่ใช้จริง (%) */
export const texScale = (l: Look3d | null | undefined): number => l?.scale ?? TEX_SCALE.def;
export const MATERIALS_3D: { key: Mat3dKey; th: string; en: string; tex: { key: SurfaceKey; th: string; en: string; gloss: number }[] }[] = [
  { key: "leather", th: "หนัง", en: "Leather", tex: [{ key: "leather-grain", th: "ลายเม็ด", en: "Grained", gloss: 40 }, { key: "leather-smooth", th: "เรียบ", en: "Smooth", gloss: 55 }, ...skinOptions(SKINS.filter((s) => s.group === "leather").map((s) => s.key))] },
  { key: "canvas", th: "แคนวาส", en: "Canvas", tex: [{ key: "canvas-coarse", th: "ทอหยาบ", en: "Coarse weave", gloss: 4 }, { key: "canvas-fine", th: "ทอละเอียด", en: "Fine weave", gloss: 8 }, ...skinOptions(["ph-duck", "ph-denim", "ph-herring", "ph-cord", "ph-boucle"])] },
  { key: "nylon", th: "ไนลอน", en: "Nylon", tex: [{ key: "nylon-twill", th: "ทอทแยง", en: "Twill", gloss: 45 }, { key: "nylon-ripstop", th: "ตารางกันขาด", en: "Ripstop", gloss: 50 }, ...skinOptions(["ph-cordura", "ph-ripstop", "ph-mesh", "ph-puffer"])] },
  { key: "pu", th: "PU", en: "PU", tex: [{ key: "pu-smooth", th: "เรียบเงา", en: "Smooth gloss", gloss: 85 }, { key: "pu-cross", th: "ลายไขว้", en: "Crosshatch", gloss: 60 }] },
];
export const FINISHES_3D: { key: Finish3d; th: string; en: string; gloss: number }[] = [
  { key: "glossy", th: "หนังเงา", en: "Glossy leather", gloss: 70 },
  { key: "matte", th: "หนังด้าน", en: "Matte leather", gloss: 25 },
  { key: "canvas", th: "ผ้าแคนวาส", en: "Canvas", gloss: 5 },
  { key: "velvet", th: "กำมะหยี่", en: "Velvet", gloss: 0 },
];
export function cleanLook3d(raw: unknown): Look3d | undefined {
  const o = (raw ?? null) as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return undefined;
  const out: Look3d = {};
  const mat = MATERIALS_3D.find((m) => m.key === o.mat);
  if (mat) { out.mat = mat.key; out.tex = (mat.tex.find((x) => x.key === o.tex) ?? mat.tex[0]).key; }
  else if (FINISHES_3D.some((f) => f.key === o.finish)) out.finish = o.finish as Finish3d;
  const b = Number(o.bright), g = Number(o.gloss);
  if (o.bright != null && Number.isFinite(b)) out.bright = Math.round(Math.max(-50, Math.min(50, b)));
  if (o.gloss != null && Number.isFinite(g)) out.gloss = Math.round(Math.max(0, Math.min(100, g)));
  const z = Number(o.scale);
  if (o.scale != null && Number.isFinite(z)) { const v = Math.round(Math.max(TEX_SCALE.min, Math.min(TEX_SCALE.max, z))); if (v !== TEX_SCALE.def) out.scale = v; }
  return Object.keys(out).length ? out : undefined;
}
/** กลุ่มวัสดุของแบบตัด (เจ้าของเลือก A+B 2026-11-30): ตั้งสี+วัตถุดิบครั้งเดียว ชิ้นเลือกกลุ่ม · แก้กลุ่ม = ทุกชิ้นตาม · ใบในแผนเปลี่ยนทั้งกลุ่มได้ */
export type LayGroup = { key: string; name: string; color: string; th?: string; en?: string; material?: LayMaterial; look?: Look3d };
export type PlainFill = Extract<LayFill, { kind: "plain" }>;
export const MAX_GROUPS = 12;
/** สีอะไหล่ (หัวซิป · ห่วง · ตัวล็อก) */
export type LayHardware = { color: string; th: string; en: string; finish?: HwFinish };
/** ผิวอะไหล่ในภาพ 3D */
export type HwFinish = "shiny" | "matte" | "antique";
export const HW_FINISHES: { key: HwFinish; th: string; en: string }[] = [{ key: "shiny", th: "เงา", en: "Shiny" }, { key: "matte", th: "ด้าน", en: "Matte" }, { key: "antique", th: "รมดำ", en: "Antique" }];
export const HARDWARE_PRESETS: LayHardware[] = [
  { color: "#d4a72c", th: "ทอง", en: "gold" },
  { color: "#c0c4c8", th: "เงิน", en: "silver" },
  { color: "#222222", th: "ดำ", en: "black" },
  { color: "#8a6d3b", th: "ทองเหลืองรมดำ", en: "antique brass" },
  { color: "#d8a39d", th: "โรสโกลด์", en: "rose gold" },
];
/** เฉดทอง · เงิน (เจ้าของเลือก 2026-12-22 แบบ B): กดโลหะ = เฉดแรก แล้วเลือกเฉดได้ · ใช้ทั้งหน้าลูกค้าและพนักงาน · แผนเก่าคงสีเดิม (legacy = สีที่เคยใช้ก่อนมีเฉด) */
export const HW_SHADES: { metal: "gold" | "silver" | "gunmetal"; th: string; en: string; legacy?: string[]; shades: LayHardware[] }[] = [
  { metal: "gold", th: "ทอง", en: "Gold", shades: [
    { color: "#ead9a4", th: "ทองอ่อน", en: "light gold" }, { color: "#dfc07a", th: "แชมเปญ", en: "champagne gold" },
    { color: "#d4a72c", th: "ทอง", en: "gold" }, { color: "#a97f22", th: "ทองเข้ม", en: "dark gold" } ] },
  { metal: "silver", th: "เงิน", en: "Silver", legacy: ["#dfe3e7", "#c0c4c8"], shades: [
    { color: "#eef0f2", th: "เงินสว่าง", en: "bright silver" }, { color: "#c3c8cd", th: "เงินเข้ม", en: "dark silver" } ] },
  { metal: "gunmetal", th: "รมดำ", en: "Gunmetal", shades: [{ color: "#3d3b38", th: "รมดำ", en: "gunmetal" }] },
];
/** โลหะของสีนี้ (รวมสีที่แผนเก่าใช้) · ไม่ตรงเฉดไหน = null */
export const hwMetalOf = (color: string | null | undefined) => { const c = (color ?? "").toLowerCase(); return HW_SHADES.find((m) => m.shades.some((s) => s.color === c) || m.legacy?.includes(c)) ?? null; };
/** หน้าลูกค้า: อะไหล่เลือกได้เฉพาะ HW_SHADES + ผิว เงา/ด้าน (เจ้าของสั่ง 2026-12-22 · รอบ 6) · พนักงานเลือกสีเต็มได้ด้วย */
export const CUSTOMER_HW_FINISHES: HwFinish[] = ["shiny", "matte"];
/** สีเพ้นท์ขอบ (ทาขอบหนัง/ขอบชิ้น) — ตั้งต่อกระเป๋า 1 ใบ (เจ้าของขอ 2026-12-10) */
export const EDGE_PRESETS: LayHardware[] = [
  { color: "#3b2314", th: "น้ำตาลเข้ม", en: "dark brown" },
  { color: "#1f1f1f", th: "ดำ", en: "black" },
  { color: "#8b5a2b", th: "คาราเมล", en: "caramel" },
  { color: "#6d1a1f", th: "แดงเลือดหมู", en: "burgundy" },
  { color: "#1f2a44", th: "กรมท่า", en: "navy" },
  { color: "#f1efe8", th: "ขาวครีม", en: "cream" },
];
/** รูปที่ AI สร้างแล้วเอามาเก็บ (ต่อกระเป๋า 1 ใบ) · star = รูปหลัก */
export type LayResult = { key: string; image: string; star?: boolean; at?: string };
export const MAX_RESULTS = 12;
/** size = ไซส์ของแบบตัดที่กระเป๋าใบนี้ใช้ · ไม่มี = ไซส์แรก/ไซส์เดียว */
export type LayBag = {
  key: string; pattern_id: string; label: string; color: string; size?: string;
  /** เปลี่ยนผ้า/สีของชิ้นเฉพาะใบนี้ (รหัสชิ้น → ผ้าลาย/สีพื้น) · ไม่มี = ตามแบบตัด */
  fills?: Record<string, LayFill>;
  /** สีอะไหล่ของใบนี้ · ไม่มี = ตามแบบตัด */
  hardware?: LayHardware;
  /** สีเพ้นท์ขอบของใบนี้ · ไม่มี = ไม่ระบุ */
  edge?: LayHardware;
  /** รูปที่ GPT สร้าง */
  results?: LayResult[];
  /** รูป AI ที่โชว์ในใบตัดผ้า: key ของ results · "none" = ไม่ใส่ · ไม่มี = รูปดาว (เจ้าของขอ 2026-12-10) */
  print_ai?: string;
  /** มุม 3D ในใบตัด (เจ้าของเลือก 2026-12-18): รูปที่ถ่ายจากโมเดลผ้าจริง · size s = 2 รูปต่อแถว / l = แถวละรูป · noShape = ไม่โชว์รูปทรงจากแบบตัด */
  print3d?: Print3d;
  /** เปลี่ยนสี/วัตถุดิบทั้งกลุ่มเฉพาะใบนี้ (รหัสกลุ่ม → ค่าใหม่) */
  groups?: Record<string, Omit<LayGroup, "key" | "name">>;
  /** รูปกระเป๋า 3D ที่เก็บไว้ (R2 key) — ภาพย่อในรายการแผน + รูปตั้งต้นให้ AI (รอบ 3D 2026-12-12) */
  snap3d?: string;
  /** ตัดชิ้นเป็นหลายส่วนเพื่อต่อผ้า เฉพาะแผนนี้ (รหัสชิ้น → แนวตัด) · แบบตัดจริงไม่เปลี่ยน (เจ้าของขอ 2026-12-15) */
  splits?: Record<string, LaySplit>;
};
/** ตัดต่อชิ้น: dir v = เส้นตั้ง (แบ่งซ้าย-ขวา) · h = เส้นนอน · at = ระยะจากขอบซ้าย/บนของเส้นเย็บ (ซม.) · seam = เผื่อเย็บต่อแต่ละฝั่ง */
export type LaySplit = { dir: "v" | "h"; at: number[]; seam: number };
export const MAX_SPLIT_CUTS = 4;
export type LayItem = {
  id: string; bag: string; piece: string; copy: number;
  /** ตรงกลางชิ้น (กรอบเส้นตัด) บนผ้า ซม. */
  x: number; y: number;
  /** หมุนกี่องศา (ตามเข็ม) */
  rot: number;
  flip: boolean;
  note?: string;
  /** ล็อกชิ้น = ลาก/หมุน/พลิก/เอาออกไม่ได้จนกว่าจะปลดล็อก */
  locked?: boolean;
};
export type LaySettings = { showAllow?: boolean; snap?: number };
export type LayCheck = { a: Pt; b: Pt; real: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const fin = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
export const newId = (p = "p") => `${p}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

// ─── ตรวจค่าที่ส่งมา (ใช้ทั้ง API และหน้าเว็บ) ────────────────────────────────
type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

/** sizes = ไซส์ของแบบตัด (ถ้าส่งมา ชิ้นที่อ้างไซส์ที่ไม่มี = ไม่ผ่าน) */
export function cleanLayPieces(raw: unknown, sizes?: LaySize[]): Clean<LayPiece[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "ข้อมูลชิ้นแบบไม่ถูกรูปแบบ" };
  if (raw.length > MAX_PIECES) return { ok: false, error: `ชิ้นแบบได้ไม่เกิน ${MAX_PIECES} ชิ้น` };
  const out: LayPiece[] = [], seen = new Set<string>();
  for (const [i, r] of raw.entries()) {
    if (!r || typeof r !== "object") return { ok: false, error: `ชิ้นที่ ${i + 1} ไม่ถูกรูปแบบ` };
    const o = r as Record<string, unknown>;
    const id = String(o.id ?? "");
    if (!ID.test(id) || seen.has(id)) return { ok: false, error: `ชิ้นที่ ${i + 1} รหัสซ้ำหรือไม่ถูกต้อง` };
    seen.add(id);
    const shape = cleanShape(o.shape);
    if (!shape) return { ok: false, error: `ชิ้นที่ ${i + 1} รูปทรงไม่ถูกต้อง` };
    const b = shapeBox(shape);
    if (b.w > 500 || b.h > 500) return { ok: false, error: `ชิ้นที่ ${i + 1} ใหญ่เกิน 5 เมตร — เช็กหน่วยไฟล์` };
    const holes = Array.isArray(o.holes) ? o.holes.map(cleanShape).filter((h): h is Shape => !!h).slice(0, 40) : [];
    const count = Math.max(1, Math.min(MAX_COUNT, Math.round(fin(o.count) ?? 1)));
    const name = str(o.name, 80);   // ไม่ใส่ชื่อได้ — หน้าจอใช้รหัสอัตโนมัติ (F-1, B-1 …) แทน
    const src: LaySrc = (["rect", "svg", "dxf", "pattern", "image"] as const).includes(o.src as LaySrc) ? (o.src as LaySrc) : "rect";
    const p: LayPiece = { id, part: isPart(o.part) ? o.part : "other", name, shape, count, mirror: o.mirror === true, allow: Math.min(5, cleanAllow(o.allow)), src };
    if (holes.length) p.holes = holes;
    const note = str(o.note, 300); if (note) p.note = note;
    const ref = str(o.ref, 500); if (ref) p.ref = ref;
    const inner = cleanInnerPolylines(o.inner); if (inner.length) p.inner = inner;
    const fill = cleanFill(o.fill); if (fill && fill.kind !== "fabric") p.fill = fill;
    if (o.skip === true) p.skip = true;
    if (o.layer === "lining") p.layer = "lining";
    const at0 = (o.attach ?? null) as Record<string, unknown> | null;
    if (at0 && ID.test(String(at0.to ?? "")) && (at0.how === "backs" || at0.how === "sewn")) p.attach = { to: String(at0.to), how: at0.how };
    if (Array.isArray(o.at) && o.at.length === 2) {
      const ax = fin(o.at[0]), ay = fin(o.at[1]);
      if (ax != null && ay != null && Math.abs(ax) <= 5000 && Math.abs(ay) <= 5000) p.at = [Math.round(ax * 100) / 100, Math.round(ay * 100) / 100];
    }
    const size = String(o.size ?? "");
    if (size) {
      if (!ID.test(size) || (sizes && !sizeTabs(sizes).some((s) => s.key === size))) return { ok: false, error: `ชิ้นที่ ${i + 1} อ้างไซส์ที่ไม่มีในแบบตัด` };
      p.size = size;
    }
    out.push(p);
  }
  // ติดกับ: ต้องเป็นชิ้นอื่นในไซส์เดียวกัน · ไม่งั้นตัดทิ้ง (ชิ้นที่ติดถูกลบ = หน้าจอเตือน แต่ไม่บันทึกค่าเสีย)
  for (const p of out) if (p.attach) { const h = out.find((q) => q.id === p.attach!.to); if (!h || h.id === p.id || (h.size ?? "") !== (p.size ?? "")) delete p.attach; }
  return { ok: true, value: out };
}

/** เส้นใน: สูงสุด 40 เส้น · เส้นละ 2–200 จุด · ตัวเลขจริงในช่วง ±1000 ซม. · ผิดรูปแบบ = ทิ้งเส้นนั้น */
export function cleanInnerPolylines(raw: unknown): Pt[][] {
  if (!Array.isArray(raw)) return [];
  const out: Pt[][] = [];
  for (const L of raw.slice(0, 40)) {
    if (!Array.isArray(L) || L.length < 2) continue;
    const pts = L.slice(0, 200).map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]));
    if (pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 1000 && Math.abs(y) <= 1000)) out.push(pts.map(([x, y]) => [r2(x), r2(y)] as Pt));
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
export function cleanFill(raw: unknown): LayFill | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (o.kind === "fabric") return { kind: "fabric" };
  if (o.kind === "group") return ID.test(String(o.group ?? "")) ? { kind: "group", group: String(o.group) } : null;
  if (o.kind !== "plain" || !HEX.test(String(o.color))) return null;
  const f: LayFill = { kind: "plain", color: String(o.color).toLowerCase() };
  const th = str(o.th, 40), en = str(o.en, 40);
  if (th) f.th = th; if (en) f.en = en;
  const m = (o.material ?? null) as Record<string, unknown> | null;
  if (m && /^[0-9a-f-]{36}$/i.test(String(m.id))) {
    const img = str(m.image, 600);
    f.material = { id: String(m.id), code: str(m.code, 60), name: str(m.name, 120), ...(img && IMG_KEY.test(img) ? { image: img } : {}) };
  }
  const look = cleanLook3d(o.look); if (look) f.look = look;   // วัสดุ/ผิวของชิ้น — เดิมหายตอนบันทึก (แก้ 2026-12-22)
  return f;
}
export type Print3d = { shots: string[]; size?: "s" | "l"; noShape?: boolean };
export const MAX_PRINT3D = 6;
export function cleanPrint3d(raw: unknown): Print3d | undefined {
  const o = (raw ?? null) as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || !Array.isArray(o.shots)) return undefined;
  const shots = o.shots.map((x) => String(x ?? "")).filter((x) => x && /^[A-Za-z0-9._/:%?=&-]{1,600}$/.test(x)).slice(0, MAX_PRINT3D);
  if (!shots.length) return undefined;
  return { shots, ...(o.size === "l" ? { size: "l" as const } : {}), ...(o.noShape === true ? { noShape: true } : {}) };
}
export function cleanHardware(raw: unknown): LayHardware | null {
  const o = (raw ?? null) as Record<string, unknown> | null;
  if (!o || !HEX.test(String(o.color))) return null;
  const finish = HW_FINISHES.find((f) => f.key === o.finish)?.key;
  return { color: String(o.color).toLowerCase(), th: str(o.th, 40) || "อะไหล่", en: str(o.en, 40) || "metal", ...(finish ? { finish } : {}) };
}
export function cleanGroups(raw: unknown): LayGroup[] {
  if (!Array.isArray(raw)) return [];
  const out: LayGroup[] = [];
  for (const r of raw.slice(0, MAX_GROUPS)) {
    const o = (r ?? {}) as Record<string, unknown>;
    const key = String(o.key ?? ""), f = cleanFill({ ...o, kind: "plain" });
    if (!ID.test(key) || out.some((g) => g.key === key) || !f || f.kind !== "plain") continue;
    const look = cleanLook3d(o.look);
    out.push({ key, name: str(o.name, 40) || "กลุ่ม", color: f.color, ...(f.th ? { th: f.th } : {}), ...(f.en ? { en: f.en } : {}), ...(f.material ? { material: f.material } : {}), ...(look ? { look } : {}) });
  }
  return out;
}
/** ค่าที่ใบเปลี่ยนทั้งกลุ่ม */
export function cleanGroupOverrides(raw: unknown): Record<string, Omit<LayGroup, "key" | "name">> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, Omit<LayGroup, "key" | "name">> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_GROUPS)) {
    const f = cleanFill({ ...(v as object), kind: "plain" });
    const look = cleanLook3d((v as Record<string, unknown> | null)?.look);
    if (ID.test(k) && f?.kind === "plain") out[k] = { color: f.color, ...(f.th ? { th: f.th } : {}), ...(f.en ? { en: f.en } : {}), ...(f.material ? { material: f.material } : {}), ...(look ? { look } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}
/** ชิ้นนี้ของกระเป๋าใบนี้ทำจากอะไร (ใบ → แบบตัด → ผ้าลาย) · ชิ้นที่ชี้กลุ่ม = ค่ากลุ่ม (ใบเปลี่ยนทั้งกลุ่มได้) · กลุ่มถูกลบ = ผ้าลาย */
export function fillOf(bag: Pick<LayBag, "fills" | "groups"> | null | undefined, piece: Pick<LayPiece, "id" | "fill" | "joinOf">, groups?: LayGroup[] | null): LayFill {
  const raw = bag?.fills?.[piece.joinOf ?? piece.id] ?? piece.fill ?? { kind: "fabric" as const };
  if (raw.kind !== "group") return raw;
  const g = groups?.find((x) => x.key === raw.group);
  if (!g) return { kind: "fabric" };
  const ov = bag?.groups?.[g.key];
  const v = ov ?? g;
  return { kind: "plain", color: v.color, ...(v.th ? { th: v.th } : {}), ...(v.en ? { en: v.en } : {}), ...(v.material ? { material: v.material } : {}), ...(v.look ? { look: v.look } : {}), group: g.key };
}
export const isPlain = (bag: Pick<LayBag, "fills" | "groups"> | null | undefined, piece: Pick<LayPiece, "id" | "fill" | "joinOf">, groups?: LayGroup[] | null) => {
  const f = bag?.fills?.[piece.joinOf ?? piece.id] ?? piece.fill;
  return f?.kind === "plain" || f?.kind === "group" ? fillOf(bag, piece, groups).kind === "plain" : false;
};
/** สีอะไหล่ของใบนี้ (ใบ → แบบตัด → ไม่ระบุ) */
export const hardwareOf = (bag: Pick<LayBag, "hardware"> | null | undefined, defaults: { hardware?: LayHardware | null } | null | undefined): LayHardware | null => bag?.hardware ?? defaults?.hardware ?? null;

export function cleanBags(raw: unknown): Clean<LayBag[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "ข้อมูลกระเป๋าไม่ถูกรูปแบบ" };
  if (raw.length > MAX_BAGS) return { ok: false, error: `ผ้า 1 ผืนวางได้ไม่เกิน ${MAX_BAGS} ใบ` };
  const out: LayBag[] = [], seen = new Set<string>();
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const key = String(o.key ?? ""), pid = String(o.pattern_id ?? "");
    if (!ID.test(key) || seen.has(key) || !/^[0-9a-f-]{36}$/i.test(pid)) return { ok: false, error: "ข้อมูลกระเป๋าในแผนไม่ถูกต้อง" };
    seen.add(key);
    const color = /^#[0-9a-f]{6}$/i.test(String(o.color)) ? String(o.color) : BAG_COLORS[out.length % BAG_COLORS.length];
    const bag: LayBag = { key, pattern_id: pid, label: str(o.label, 60) || `ใบที่ ${out.length + 1}`, color };
    const size = String(o.size ?? "");
    if (size) { if (!ID.test(size)) return { ok: false, error: "ไซส์ของกระเป๋าไม่ถูกต้อง" }; bag.size = size; }
    if (o.fills && typeof o.fills === "object") {
      const fills: Record<string, LayFill> = {};
      for (const [k, v] of Object.entries(o.fills as Record<string, unknown>).slice(0, MAX_PIECES)) { const f = cleanFill(v); if (ID.test(k) && f) fills[k] = f; }
      if (Object.keys(fills).length) bag.fills = fills;
    }
    const hw = cleanHardware(o.hardware); if (hw) bag.hardware = hw;
    const ed = cleanHardware(o.edge); if (ed) bag.edge = { ...ed, th: ed.th === "อะไหล่" ? "สีเพ้นท์" : ed.th, en: ed.en === "metal" ? "edge paint" : ed.en };
    const gov = cleanGroupOverrides(o.groups); if (gov) bag.groups = gov;
    if (Array.isArray(o.results)) {
      const res: LayResult[] = [];
      for (const r of o.results.slice(0, MAX_RESULTS)) {
        const q = (r ?? {}) as Record<string, unknown>;
        const key = String(q.key ?? ""), image = String(q.image ?? "").trim();
        if (!ID.test(key) || !IMG_KEY.test(image) || res.some((x) => x.key === key)) continue;
        const it: LayResult = { key, image };
        if (q.star === true) it.star = true;
        const at = str(q.at, 40); if (at) it.at = at;
        res.push(it);
      }
      if (res.length) bag.results = res;
    }
    const pa = String(o.print_ai ?? "");
    if (pa === "none" || (ID.test(pa) && bag.results?.some((r) => r.key === pa))) bag.print_ai = pa;
    const s3 = String(o.snap3d ?? ""); if (s3 && IMG_KEY.test(s3)) bag.snap3d = s3;
    const p3 = cleanPrint3d(o.print3d); if (p3) bag.print3d = p3;
    const sp = cleanSplits(o.splits); if (sp) bag.splits = sp;
    out.push(bag);
  }
  return { ok: true, value: out };
}

export function cleanItems(raw: unknown, bags: LayBag[]): Clean<LayItem[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "ข้อมูลชิ้นที่วางไม่ถูกรูปแบบ" };
  if (raw.length > MAX_ITEMS) return { ok: false, error: `วางได้ไม่เกิน ${MAX_ITEMS} ชิ้นต่อแผน` };
  const bagKeys = new Set(bags.map((b) => b.key));
  const out: LayItem[] = [], seen = new Set<string>();
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const id = String(o.id ?? ""), bag = String(o.bag ?? ""), piece = String(o.piece ?? "");
    if (!ID.test(id) || seen.has(id) || !bagKeys.has(bag) || !ID.test(piece)) return { ok: false, error: "ชิ้นที่วางอ้างถึงกระเป๋า/ชิ้นที่ไม่มีในแผน" };
    seen.add(id);
    const x = fin(o.x), y = fin(o.y);
    if (x == null || y == null || Math.abs(x) > 2000 || Math.abs(y) > 2000) return { ok: false, error: "ตำแหน่งชิ้นไม่ถูกต้อง" };
    const it: LayItem = { id, bag, piece, copy: Math.max(0, Math.min(MAX_COUNT - 1, Math.round(fin(o.copy) ?? 0))), x: r2(x), y: r2(y), rot: normRot(fin(o.rot) ?? 0), flip: o.flip === true };
    const note = str(o.note, 300); if (note) it.note = note;
    if (o.locked === true) it.locked = true;
    out.push(it);
  }
  return { ok: true, value: out };
}

export function cleanSettings(raw: unknown): LaySettings {
  const o = (raw ?? {}) as Record<string, unknown>;
  const snap = fin(o.snap);
  return { showAllow: o.showAllow !== false, snap: snap && snap > 0 ? Math.min(10, snap) : 0 };
}

export function cleanChecks(raw: unknown): LayCheck[] {
  if (!Array.isArray(raw)) return [];
  const pt = (v: unknown): Pt | null => (Array.isArray(v) && v.length === 2 && fin(v[0]) != null && fin(v[1]) != null ? [Number(v[0]), Number(v[1])] : null);
  return raw.slice(0, 10).flatMap((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const a = pt(o.a), b = pt(o.b), real = fin(o.real);
    return a && b && real && real > 0 ? [{ a, b, real: r2(real) }] : [];
  });
}

export const normRot = (d: number): number => { const v = ((d % 360) + 360) % 360; return Math.round(v * 10) / 10; };

// ─── รูปชิ้น ──────────────────────────────────────────────────────────────────
export type PieceLocal = { cut: Pt[]; sew: Pt[]; holes: Pt[][]; inner: Pt[][]; w: number; h: number; area: number };

/** รูปชิ้นในกรอบของตัวเอง (มุมซ้ายบนของกรอบเส้นตัด = 0,0) · withAllow=false = ใช้เส้นเย็บเป็นเส้นตัด */
export function pieceLocal(p: Pick<LayPiece, "shape" | "holes" | "allow"> & { inner?: Pt[][]; allowEdges?: number[] }, withAllow = true): PieceLocal {
  const g = pieceGeometry({ shape: p.shape, holes: p.holes ?? [], allow: withAllow ? p.allow : 0, allowEdges: withAllow ? p.allowEdges : null });
  const box = g.cutBox;
  const sh = (P: Pt[]): Pt[] => P.map(([x, y]) => [x - box.x, y - box.y] as Pt);
  return { cut: sh(g.cut), sew: sh(g.sew), holes: g.holesCut.map(sh), inner: (p.inner ?? []).map(sh), w: box.w, h: box.h, area: g.cutArea };
}

/** เมทริกซ์ [a,b,c,d,e,f]: x' = a·u + c·v + e · y' = b·u + d·v + f */
export type M6 = [number, number, number, number, number, number];
export const applyM = (m: M6, [u, v]: Pt): Pt => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
export function invertM(m: M6): M6 {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c || 1e-12;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** จากกรอบชิ้น (0..w, 0..h) → พิกัดบนผ้า: ย้ายให้กลางชิ้นอยู่ 0,0 → พลิกซ้าย-ขวา → หมุน → ย้ายไป x,y */
export function itemMatrix(it: Pick<LayItem, "x" | "y" | "rot" | "flip">, w: number, h: number): M6 {
  const t = (it.rot * Math.PI) / 180, cs = Math.cos(t), sn = Math.sin(t), fx = it.flip ? -1 : 1;
  // u' = fx·(u − w/2) , v' = v − h/2 → หมุน → + (x,y)
  const a = cs * fx, b = sn * fx, c = -sn, d = cs;
  const e = it.x - a * (w / 2) - c * (h / 2), f = it.y - b * (w / 2) - d * (h / 2);
  return [a, b, c, d, e, f];
}

export type Placed = { item: LayItem; piece: LayPiece; bag: LayBag; m: M6; cut: Pt[]; sew: Pt[]; holes: Pt[][]; inner: Pt[][]; local: PieceLocal; box: { x: number; y: number; w: number; h: number }; area: number };

export function polyBoxOf(P: Pt[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return P.length ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}
export function polyArea(P: Pt[]): number {
  let a = 0;
  for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}

/** ชิ้นที่วางทั้งหมด → รูปบนผ้า (ข้ามชิ้นที่แบบตัดถูกลบไปแล้ว) */
export function placeAll(items: LayItem[], bags: LayBag[], patterns: Record<string, { pieces: LayPiece[] } | undefined>, withAllow = true): Placed[] {
  const bagBy = new Map(bags.map((b) => [b.key, b]));
  const cache = new Map<string, PieceLocal>();
  const list = new Map<string, LayPiece[]>();   // ชิ้นของแต่ละใบ (รวมส่วนที่ตัดต่อ)
  const out: Placed[] = [];
  for (const it of items) {
    const bag = bagBy.get(it.bag); if (!bag) continue;
    let ps = list.get(bag.key);
    if (!ps) { ps = splitAll(patterns[bag.pattern_id]?.pieces ?? [], bag.splits); list.set(bag.key, ps); }
    const piece = ps.find((p) => p.id === it.piece); if (!piece) continue;
    const ck = piece.joinOf ? `${bag.key}:${piece.id}` : `${bag.pattern_id}:${piece.id}`;
    let local = cache.get(ck);
    if (!local) { local = pieceLocal(piece, withAllow); cache.set(ck, local); }
    const m = itemMatrix(it, local.w, local.h);
    const cut = local.cut.map((p) => applyM(m, p));
    out.push({ item: it, piece, bag, m, cut, sew: local.sew.map((p) => applyM(m, p)), holes: local.holes.map((h) => h.map((p) => applyM(m, p))), inner: local.inner.map((h) => h.map((p) => applyM(m, p))), local, box: polyBoxOf(cut), area: local.area });
  }
  return out;
}

// ─── ตรวจ: ล้นผ้า · ทับกัน · ทับส่วนที่ตัดไปแล้ว ──────────────────────────────
export function pointInPoly([x, y]: Pt, P: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}
function segX(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}
/** สองรูปทับกันจริงไหม (ขอบแตะกันพอดี = ไม่นับ) */
export function polysOverlap(A: Pt[], B: Pt[]): boolean {
  const ba = polyBoxOf(A), bb = polyBoxOf(B);
  if (ba.x + ba.w <= bb.x + 1e-6 || bb.x + bb.w <= ba.x + 1e-6 || ba.y + ba.h <= bb.y + 1e-6 || bb.y + bb.h <= ba.y + 1e-6) return false;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (segX(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
  const inner = (P: Pt[]) => { const b = polyBoxOf(P); return [b.x + b.w / 2, b.y + b.h / 2] as Pt; };
  return pointInPoly(A[0], B) || pointInPoly(B[0], A) || pointInPoly(inner(A), B) || pointInPoly(inner(B), A);
}

/** ยืดชิ้นเป็นขนาดสำเร็จใหม่ (กว้าง×ยาว ซม.) — รูเจาะ + เส้นใน ยืดตามสัดส่วน · ขนาดไม่ถูกต้อง/เท่าเดิม = null */
export function resizePieceTo(p: Pick<LayPiece, "shape" | "holes" | "inner">, nw: number, nh: number): Pick<LayPiece, "shape" | "holes" | "inner"> | null {
  const b = shapeBox(p.shape);
  if (!(nw > 0 && nh > 0 && nw <= 500 && nh <= 500) || !(b.w > 0 && b.h > 0)) return null;
  if (Math.abs(nw - b.w) < 0.01 && Math.abs(nh - b.h) < 0.01) return null;
  const sx = nw / b.w, sy = nh / b.h;
  const out: Pick<LayPiece, "shape" | "holes" | "inner"> = {
    shape: fitShape(p.shape, 0, 0, nw, nh),
    holes: p.holes?.map((hs) => { const hb = shapeBox(hs); return fitShape(hs, (hb.x - b.x) * sx, (hb.y - b.y) * sy, hb.w * sx, hb.h * sy); }),
  };
  if (p.inner?.length) out.inner = p.inner.map((L) => L.map(([x, y]) => [(x - b.x) * sx, (y - b.y) * sy] as Pt));
  return out;
}

/** หมุนชิ้น 90° (cw = ตามเข็ม · ccw = ทวนเข็ม) หรือพลิกซ้าย-ขวา (flip) — รูเจาะ + เส้นในตามไปด้วย · มุมซ้ายบนของเส้นเย็บกลับไปที่ 0,0 (เจ้าของขอ 2026-12-10) */
export function turnPiece(p: Pick<LayPiece, "shape" | "holes" | "inner">, op: "cw" | "ccw" | "flip"): Pick<LayPiece, "shape" | "holes" | "inner"> {
  const b = shapeBox(p.shape), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const deg = op === "cw" ? 90 : -90;
  const sh = (s: Shape): Shape => (op === "flip" ? mirrorShape(s, "x", cx) : rotateShape(s, deg, cx, cy));
  const pt = ([x, y]: Pt): Pt => (op === "flip" ? [2 * cx - x, y] : op === "cw" ? [cx - (y - cy), cy + (x - cx)] : [cx + (y - cy), cy - (x - cx)]);
  const r4 = (n: number) => Math.round(n * 1e4) / 1e4;   // ตัดเศษจาก cos/sin
  const rs = (s: Shape): Shape => (s.k === "path"
    ? { k: "path", nodes: s.nodes.map((n) => { const o = { ...n, x: r4(n.x), y: r4(n.y) }; for (const k of ["ix", "iy", "ox", "oy"] as const) if (o[k] != null) o[k] = r4(o[k] as number); return o; }) }
    : { ...s, x: r4(s.x), y: r4(s.y), w: r4(s.w), h: r4(s.h) });
  const shape = sh(p.shape), nb = shapeBox(shape), dx = -nb.x, dy = -nb.y;
  const out: Pick<LayPiece, "shape" | "holes" | "inner"> = {
    shape: rs(moveShape(shape, dx, dy)),
    holes: p.holes?.map((h) => rs(moveShape(sh(h), dx, dy))),
  };
  if (p.inner?.length) out.inner = p.inner.map((L) => L.map((q) => { const [x, y] = pt(q); return [r4(x + dx), r4(y + dy)] as Pt; }));
  return out;
}

/** ชิ้นนี้ต้องวางบนผ้าลายไหม (สีพื้น/กลุ่มวัสดุ = ไม่ · ติ๊ก ไม่วาง = ไม่) */
export const pieceLaid = (p: Pick<LayPiece, "fill" | "skip">) => !(p.fill?.kind === "plain" || p.fill?.kind === "group") && !p.skip;

/** รูป AI ที่จะโชว์ในใบตัดผ้าของใบนี้ — เลือกไว้ (print_ai) · "none" = ไม่ใส่ · ไม่ได้เลือก = รูปดาว */
export function printAiResult(bag: Pick<LayBag, "results" | "print_ai">): LayResult | null {
  if (bag.print_ai === "none") return null;
  const list = bag.results ?? [];
  return (bag.print_ai ? list.find((r) => r.key === bag.print_ai) : null) ?? list.find((r) => r.star) ?? null;
}

// ─── ชิ้นซ้อนกันตอนนำเข้าไฟล์ (เจ้าของขอ 2026-12-10) ──────────────────────────
/** สองรูปเกือบเหมือนกันเป๊ะ (ชิ้นซ้ำวางทับกัน) — พื้นที่ต่างไม่เกิน 3% และกรอบเหลื่อมไม่เกิน ~2% ของด้านยาว (อย่างน้อย 0.3 ซม.) */
export function sameOutline(a: { box: { x: number; y: number; w: number; h: number }; area: number }, b: { box: { x: number; y: number; w: number; h: number }; area: number }): boolean {
  const big = Math.max(a.area, b.area);
  if (big <= 0 || Math.abs(a.area - b.area) / big > 0.03) return false;
  const tol = Math.max(0.3, Math.max(a.box.w, a.box.h, b.box.w, b.box.h) * 0.02);
  return Math.abs(a.box.x - b.box.x) <= tol && Math.abs(a.box.y - b.box.y) <= tol && Math.abs(a.box.w - b.box.w) <= tol && Math.abs(a.box.h - b.box.h) <= tol;
}
const sArea = (P: Pt[]) => { let a = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
function segHit(p: Pt, p2: Pt, q: Pt, q2: Pt): { t: number; u: number; at: Pt } | null {
  const rx = p2[0] - p[0], ry = p2[1] - p[1], sx = q2[0] - q[0], sy = q2[1] - q[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;              // ขนาน/ทับแนวเดียวกัน — ไม่ตัด
  const qx = q[0] - p[0], qy = q[1] - p[1];
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  const e = 1e-9;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return { t: Math.min(1, Math.max(0, t)), u: Math.min(1, Math.max(0, u)), at: [p[0] + t * rx, p[1] + t * ry] };
}
function distToEdges(m: Pt, P: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((m[0] - a[0]) * dx + (m[1] - a[1]) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(m[0] - a[0] - t * dx, m[1] - a[1] - t * dy));
  }
  return best;
}
/**
 * รวมสองรูปที่ทับกันเป็นรูปเดียว (เส้นนอกรวม) — ตัดขอบตรงจุดตัด แล้วเก็บเฉพาะขอบที่อยู่นอกอีกรูป ต่อเป็นวง
 * วงใหญ่สุด = เส้นนอก · วงทวนทิศที่อยู่ข้างใน = รูที่เกิดจากการรวม · ไม่ทับกันเลย = null · รูปหนึ่งอยู่ในอีกรูป = รูปใหญ่
 */
export function unionPolys(A0: Pt[], B0: Pt[]): { outer: Pt[]; holes: Pt[][] } | null {
  if (A0.length < 3 || B0.length < 3 || !polysOverlap(A0, B0)) return null;
  const ccw = (P: Pt[]) => (sArea(P) < 0 ? [...P].reverse() : P);
  const A = ccw(A0), B = ccw(B0);
  const cutsA: { t: number; at: Pt }[][] = A.map(() => []), cutsB: { t: number; at: Pt }[][] = B.map(() => []);
  let crossings = 0;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
    const h = segHit(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length]);
    if (!h) continue;
    crossings++;
    cutsA[i].push({ t: h.t, at: h.at }); cutsB[j].push({ t: h.u, at: h.at });   // จุดเดียวกันทั้งสองฝั่ง → ต่อวงได้ตรง
  }
  if (!crossings) return polyArea(A) >= polyArea(B) ? { outer: A, holes: [] } : { outer: B, holes: [] };
  type Seg = { a: Pt; b: Pt };
  const split = (P: Pt[], cuts: { t: number; at: Pt }[][], other: Pt[], keepOnEdge: boolean): Seg[] => {
    const out: Seg[] = [];
    for (let i = 0; i < P.length; i++) {
      const pts: Pt[] = [P[i], ...cuts[i].sort((x, y) => x.t - y.t).map((c) => c.at), P[(i + 1) % P.length]];
      for (let k = 0; k + 1 < pts.length; k++) {
        const a = pts[k], b = pts[k + 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-7) continue;
        const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const onEdge = distToEdges(m, other) < 1e-6;
        if (onEdge ? keepOnEdge : !pointInPoly(m, other)) out.push({ a, b });
      }
    }
    return out;
  };
  const segs = [...split(A, cutsA, B, true), ...split(B, cutsB, A, false)];
  const key = (p: Pt) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`;
  const starts = new Map<string, number[]>();
  segs.forEach((s, i) => { const k = key(s.a); (starts.get(k) ?? starts.set(k, []).get(k)!).push(i); });
  const used = new Set<number>(), loops: Pt[][] = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used.has(s0)) continue;
    const loop: Pt[] = [segs[s0].a]; used.add(s0);
    let cur = segs[s0], ok = false;
    for (let guard = 0; guard <= segs.length; guard++) {
      const k = key(cur.b);
      if (k === key(segs[s0].a)) { ok = true; break; }
      const nx = (starts.get(k) ?? []).find((i) => !used.has(i));
      if (nx === undefined) break;
      loop.push(cur.b); used.add(nx); cur = segs[nx];
    }
    if (ok && loop.length >= 3) loops.push(loop);
  }
  if (!loops.length) return null;
  const outer = loops.reduce((m, l) => (sArea(l) > sArea(m) ? l : m), loops[0]);
  if (sArea(outer) <= 0) return null;
  const holes = loops.filter((l) => l !== outer && sArea(l) < 0 && pointInPoly(l[0], outer));
  return { outer, holes };
}

export const outsideFabric = (P: Pt[], W: number, H: number, tol = 0.05) => P.some(([x, y]) => x < -tol || y < -tol || x > W + tol || y > H + tol);

export type LayIssues = { outside: string[]; overlaps: [string, string][]; onCut: string[] };
/** cutZones = เส้นตัดของแผนอื่นบนผ้าผืนเดียวกันที่กด "ตัดแล้ว" (ส่วนผ้าที่ไม่มีแล้ว) */
export function layIssues(placed: Placed[], W: number, H: number, cutZones: Pt[][] = []): LayIssues {
  const outside = placed.filter((p) => outsideFabric(p.cut, W, H)).map((p) => p.item.id);
  const overlaps: [string, string][] = [];
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (polysOverlap(placed[i].cut, placed[j].cut)) overlaps.push([placed[i].item.id, placed[j].item.id]);
  const onCut = placed.filter((p) => cutZones.some((z) => polysOverlap(p.cut, z))).map((p) => p.item.id);
  return { outside, overlaps, onCut };
}

// ─── ครบไหม: กระเป๋าแต่ละใบต้องมีชิ้นครบตามจำนวน ──────────────────────────────
export type BagStatus = { bag: LayBag; need: number; placed: number; missing: { piece: LayPiece; copy: number }[] };
export function bagStatus(bags: LayBag[], items: LayItem[], patterns: Record<string, PatternLike | undefined>): BagStatus[] {
  return bags.map((bag) => {
    const pieces = layPieces(bag, patterns).filter((p) => !isPlain(bag, p, patterns[bag.pattern_id]?.defaults?.groups) && !p.skip);   // ชิ้นสีพื้น / ติ๊ก "ไม่ต้องวาง" ไม่ต้องวางบนผ้า
    const have = new Set(items.filter((i) => i.bag === bag.key).map((i) => `${i.piece}#${i.copy}`));
    const missing: { piece: LayPiece; copy: number }[] = [];
    let need = 0;
    for (const p of pieces) for (let c = 0; c < p.count; c++) { need++; if (!have.has(`${p.id}#${c}`)) missing.push({ piece: p, copy: c }); }
    return { bag, need, placed: need - missing.length, missing };
  });
}

/** ชิ้นใหม่ที่จะวาง: ชิ้นคู่ (mirror) ตัวที่ 2, 4, … พลิกให้เอง */
export function newItem(bag: string, piece: LayPiece, copy: number, at: Pt): LayItem {
  return { id: newId("i"), bag, piece: piece.id, copy, x: r2(at[0]), y: r2(at[1]), rot: 0, flip: piece.mirror && copy % 2 === 1 };
}

/** หาตำแหน่งว่างแรกบนผ้า (ไล่จากซ้ายบน ทีละ 1 ซม.) ให้ชิ้นที่เพิ่งเพิ่ม — ไม่เจอ = กลางผ้า */
export function findFreeSpot(local: PieceLocal, W: number, H: number, taken: Pt[][], step = 1): Pt {
  for (let y = local.h / 2; y <= H - local.h / 2 + 1e-6; y += step) {
    for (let x = local.w / 2; x <= W - local.w / 2 + 1e-6; x += step) {
      const m = itemMatrix({ x, y, rot: 0, flip: false }, local.w, local.h);
      const P = local.cut.map((p) => applyM(m, p));
      if (!taken.some((t) => polysOverlap(P, t))) return [r2(x), r2(y)];
    }
  }
  return [r2(W / 2), r2(H / 2)];
}

// ─── ป้าย A, B, C… + คำอธิบาย ────────────────────────────────────────────────
export const letterOf = (i: number): string => { let s = "", n = i; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };

/** เรียงชิ้นของกระเป๋า 1 ใบ (ตามลำดับชิ้นในแบบตัด → ตัวที่) แล้วให้ป้าย A, B, C… */
export function bagLetters(placed: Placed[], bagKey: string, pieces: LayPiece[]): Map<string, string> {
  const mine = placed.filter((p) => p.bag.key === bagKey);
  const idx = new Map(pieces.map((p, i) => [p.id, i]));
  const order = (p: Placed) => (idx.get(p.piece.id) ?? 99) * 100 + p.item.copy;
  return new Map([...mine].sort((a, b) => order(a) - order(b)).map((p, i) => [p.item.id, letterOf(i)]));
}

/** ตำแหน่งบนผ้าเป็นคำ เช่น "ซ้ายบน" */
export function regionLabel(cx: number, cy: number, W: number, H: number): string {
  const h = cx < W / 3 ? "ซ้าย" : cx > (W * 2) / 3 ? "ขวา" : "กลาง";
  const v = cy < H / 3 ? "บน" : cy > (H * 2) / 3 ? "ล่าง" : "กลาง";
  return h === "กลาง" && v === "กลาง" ? "กลางผืน" : v === "กลาง" ? `${h}กลาง` : h === "กลาง" ? `กลาง${v}` : `${h}${v}`;
}
const fmt = (n: number) => String(Math.round(n * 10) / 10);
export const sizeLabel = (w: number, h: number) => `${fmt(w)}×${fmt(h)} ซม.`;

/** คำอธิบายชิ้นที่วาง 1 ชิ้น (ใช้ทั้ง JPEG และคำสั่ง ChatGPT) */
export function describePlaced(p: Placed, letter: string, W: number, H: number): string {
  const sew = polyBoxOf(p.local.sew);
  const b = p.box;
  const parts = [
    `${letter} · ${p.piece.name === partLabel(p.piece.part) ? p.piece.name : `${p.piece.name} (${partLabel(p.piece.part)})`}${p.piece.count > 1 ? ` ชิ้นที่ ${p.item.copy + 1}/${p.piece.count}` : ""}`,
    `ขนาดสำเร็จ ${sizeLabel(sew.w, sew.h)}${p.piece.allow ? ` + เผื่อเย็บ ${fmt(p.piece.allow)} ซม.` : ""}`,
    `ตัดจากผ้าบริเวณ${regionLabel(b.x + b.w / 2, b.y + b.h / 2, W, H)} (แนวนอน ${fmt(b.x)}–${fmt(b.x + b.w)} · แนวตั้ง ${fmt(b.y)}–${fmt(b.y + b.h)} ซม.)`,
  ];
  const how = [p.item.rot ? `หมุน ${fmt(p.item.rot)}°` : "", p.item.flip ? "พลิกกระจก" : ""].filter(Boolean).join(" · ");
  if (how) parts.push(how);
  if (p.piece.note) parts.push(p.piece.note);
  if (p.item.note) parts.push(p.item.note);
  return parts.join(" — ");
}

/** คำสั่งภาษาอังกฤษ + ไทยสำหรับวางใน ChatGPT คู่กับภาพสรุป JPEG */
export function chatGptPrompt(bagName: string, lines: { letter: string; part: string; name: string; size: string; note?: string }[], fabricName: string): string {
  const en = lines.map((l) => `- Piece ${l.letter} = ${l.part} (${l.name}), finished size ${l.size}. Use EXACTLY the fabric area shown in cut-out ${l.letter}${l.note ? ` — ${l.note}` : ""}.`).join("\n");
  return [
    `Create a realistic product photo of the bag "${bagName}" sewn from the patterned fabric "${fabricName}" in the attached summary image.`,
    `The summary shows the bag shape (photo), where each pattern piece is cut on the fabric, and each cut-out piece. Keep the fabric motifs in the same position, scale and orientation as the cut-outs — do not invent new patterns.`,
    en,
    `Studio lighting, plain light background, 3/4 front view, show the front (piece of the front panel) clearly. Keep the hardware/trim like the bag photo.`,
    ``,
    `(ไทย) สร้างรูปกระเป๋า "${bagName}" จากผ้าลายในภาพสรุป · แต่ละชิ้นให้ใช้ลายตามภาพชิ้นที่ตัดออกมา ห้ามแต่งลายใหม่ · ทรงและอะไหล่ตามรูปกระเป๋า`,
  ].join("\n");
}

// ─── ผ้า: สเกล + ตรวจระยะ ─────────────────────────────────────────────────────
/** จุดตรวจระยะบนรูปดัดตรง (พิกัด ซม.) → วัดได้กี่ ซม. คลาดกี่ % */
export function checkResults(checks: LayCheck[]): { got: number; err: number; pct: number; ok: boolean }[] {
  return checks.map((c) => {
    const got = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
    const err = got - c.real;
    const pct = (err / c.real) * 100;
    return { got: r2(got), err: r2(err), pct: Math.round(pct * 10) / 10, ok: Math.abs(err) <= Math.max(0.5, c.real * 0.01) };
  });
}

/** ขนาดผ้า: เล็ก < 50 ซม. · กลาง 50–100 · ใหญ่ > 100 (ด้านที่ยาวกว่า) */
export type FabricSize = "s" | "m" | "l";
export const FABRIC_SIZES: { key: FabricSize; th: string }[] = [{ key: "s", th: "เล็ก < 50 ซม." }, { key: "m", th: "กลาง 50–100 ซม." }, { key: "l", th: "ใหญ่ > 100 ซม." }];
export function fabricSize(w: number | null | undefined, h: number | null | undefined): FabricSize | null {
  const m = Math.max(Number(w) || 0, Number(h) || 0);
  if (!m) return null;
  return m < 50 ? "s" : m <= 100 ? "m" : "l";
}

/** เหลือผ้ากี่ % หลังหักส่วนที่ตัดไปแล้ว */
export function fabricLeftPct(w: number | null | undefined, h: number | null | undefined, used: number | null | undefined): number | null {
  const a = (Number(w) || 0) * (Number(h) || 0);
  if (!a) return null;
  return Math.max(0, Math.round((1 - (Number(used) || 0) / a) * 100));
}

/** สี่เหลี่ยมผืนผ้า (ชิ้นแบบเร็ว) ขนาด w×h ซม. */
export const rectShape = (w: number, h: number): Shape => ({ k: "rect", x: 0, y: 0, w: r2(w), h: r2(h) });

// ─── ย่อ/ขยายชิ้น (เช็กขนาดตอนนำเข้า · คัดลอกจากไซส์อื่น) ─────────────────────
/** ย่อ/ขยายรูปจากจุด 0,0 (รูปเจาะย่อตามไปด้วย ตำแหน่งในชิ้นไม่เพี้ยน) · sx, sy = เท่า (1 = เท่าเดิม) */
export function scaleShapeBy(s: Shape, sx: number, sy: number): Shape {
  const b = shapeBox(s);
  return fitShape(s, b.x * sx, b.y * sy, b.w * sx, b.h * sy);
}
export function scalePiece<T extends Pick<LayPiece, "shape" | "holes" | "inner">>(p: T, sx: number, sy = sx): T {
  const out = { ...p, shape: scaleShapeBy(p.shape, sx, sy) };
  if (p.holes?.length) out.holes = p.holes.map((h) => scaleShapeBy(h, sx, sy));
  if (p.inner?.length) out.inner = p.inner.map((L) => L.map(([x, y]) => [r2(x * sx), r2(y * sy)] as Pt));
  return out;
}
/** "วัดเส้นจริง 1 ชิ้น": ความกว้างที่อ่านจากไฟล์ vs ที่วัดจริง → % ที่ต้องปรับทั้งไฟล์ (ทศนิยม 1 ตำแหน่ง) */
export const scalePctFromMeasure = (fileCm: number, realCm: number): number | null =>
  fileCm > 0 && realCm > 0 ? Math.round((realCm / fileCm) * 1000) / 10 : null;

// ─── รูปกระเป๋าแต่ละด้าน + หมุดชี้ชิ้น (ภาพสรุปให้ AI · เพิ่ม 2026-11-30) ─────────────
/** หมุด: ชิ้นนี้อยู่ตรงไหนบนรูปด้านนี้ (x,y = 0–1) · เก็บชื่อ+ส่วนไว้ด้วย ไซส์อื่นที่ชื่อเดียวกันใช้หมุดร่วมได้ */
export type BagPin = {
  piece: string; name: string; part: LayPart; x: number; y: number;
  /** รหัสจุด (ชิ้นเดียวมีได้หลายจุด) · ชื่อจุด เช่น "ฝา" · px,py = จุดต้นลูกศรบนชิ้น (0–1 ในกรอบเส้นเย็บ · ไม่มี = กลางชิ้น) */
  id?: string; label?: string; px?: number; py?: number;
};
/**
 * พื้นที่ผ้าบนรูปกระเป๋า (ภาพจำลองสด · โหมดลูกค้ารอบ 4) — สี่เหลี่ยม 4 มุม (บนซ้าย→บนขวา→ล่างขวา→ล่างซ้าย · 0–1 ของรูป)
 * ผ้าของชิ้นนี้ (ตามที่วางจริง) ถูกดัดให้ลงพอดี 4 มุม แล้วคูณเงาจากรูปจริง (shade 0–1) · rot = หมุนผ้า 0/90/180/270°
 * เก็บชื่อ+ส่วนไว้ด้วย ไซส์อื่นที่ชื่อเดียวกันใช้พื้นที่ร่วมได้ (เหมือนหมุด)
 */
/** mask = รูปทรงที่ตัดจาก Photoshop (PNG พื้นใส ขนาดเท่ารูปด้านนั้น) → ผ้าลงเฉพาะในรูปทรง · ไม่มี = ตัดตามกรอบ 4 มุม */
export type MockRegion = { id: string; piece: string; name: string; part: LayPart; quad: [number, number, number, number, number, number, number, number]; shade: number; rot?: 0 | 1 | 2 | 3; mask?: string };
/** เลเยอร์ของรูปด้านนี้ (PNG ขนาดเท่ารูป) — shadow คูณทำมืด · light เพิ่มสว่าง · top วางทับบนสุด (หูหิ้ว/ป้าย) · k = ความเข้มเงา 0–1 */
export type MockLayers = { shadow?: string; light?: string; top?: string; k?: number };
export const MAX_REGIONS = 30;
export const DEFAULT_SHADE = 0.75;
export type BagView = { key: string; label: string; image: string; pins: BagPin[]; regions?: MockRegion[]; layers?: MockLayers };
const LAYER_KEY = /^[A-Za-z0-9._/:%?=&-]{1,600}$/;
function cleanLayers(raw: unknown): MockLayers | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const out: MockLayers = {};
  for (const k of ["shadow", "light", "top"] as const) { const v = String(o[k] ?? "").trim(); if (v && LAYER_KEY.test(v)) out[k] = v; }
  const kk = fin(o.k);
  if (kk != null && kk >= 0 && kk <= 1 && kk !== 1) out.k = Math.round(kk * 100) / 100;
  return out.shadow || out.light || out.top ? out : null;
}
function cleanRegions(raw: unknown): MockRegion[] {
  const out: MockRegion[] = [];
  for (const r of Array.isArray(raw) ? raw.slice(0, MAX_REGIONS) : []) {
    const q = (r ?? {}) as Record<string, unknown>;
    const id = String(q.id ?? ""), piece = String(q.piece ?? "");
    const quad = Array.isArray(q.quad) ? q.quad.map((v) => fin(v)) : [];
    if (!ID.test(id) || !ID.test(piece) || quad.length !== 8 || quad.some((v) => v == null || v < -0.5 || v > 1.5)) continue;
    const sh = fin(q.shade);
    const rot = Number(q.rot);
    out.push({
      id, piece, name: str(q.name, 80), part: isPart(q.part) ? q.part : "other",
      quad: quad.map((v) => Math.round((v as number) * 10000) / 10000) as MockRegion["quad"],
      shade: sh == null ? DEFAULT_SHADE : Math.max(0, Math.min(1, Math.round(sh * 100) / 100)),
      ...(rot === 1 || rot === 2 || rot === 3 ? { rot } : {}),
      ...(typeof q.mask === "string" && LAYER_KEY.test(q.mask) ? { mask: q.mask } : {}),
    });
  }
  return out;
}
/** พื้นที่ผ้าของรูปด้านนี้ → ชิ้นของใบนี้ (ตรงรหัสก่อน ไม่ตรง = ส่วน+ชื่อเดียวกัน) */
export function resolveRegions(regions: MockRegion[] | undefined, pieces: LayPiece[]): (MockRegion & { hit: LayPiece })[] {
  const out: (MockRegion & { hit: LayPiece })[] = [];
  for (const r of regions ?? []) {
    const hit = pieces.find((p) => p.id === r.piece) ?? pieces.find((p) => p.part === r.part && (p.rawName ?? p.name) === r.name);
    if (hit) out.push({ ...r, hit });
  }
  return out;
}
export const VIEW_LABELS = ["ด้านหน้า", "ด้านหลัง", "ด้านข้าง", "ด้านล่าง", "ด้านบน", "ด้านใน"];
export const MAX_VIEWS = 6;
const IMG_KEY = /^[A-Za-z0-9._/:%?=&-]{1,600}$/;
export function cleanBagViews(raw: unknown): Clean<BagView[]> {
  if (raw == null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "ข้อมูลรูปกระเป๋าไม่ถูกรูปแบบ" };
  if (raw.length > MAX_VIEWS) return { ok: false, error: `รูปกระเป๋าได้ไม่เกิน ${MAX_VIEWS} ด้าน` };
  const out: BagView[] = [], keys = new Set<string>();
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const key = String(o.key ?? ""), image = String(o.image ?? "").trim();
    if (!ID.test(key) || keys.has(key) || !IMG_KEY.test(image)) return { ok: false, error: "รูปกระเป๋าด้านหนึ่งไม่ถูกต้อง" };
    keys.add(key);
    const pins: BagPin[] = [];
    for (const p of Array.isArray(o.pins) ? o.pins.slice(0, 80) : []) {
      const q = (p ?? {}) as Record<string, unknown>;
      const x = fin(q.x), y = fin(q.y), piece = String(q.piece ?? "");
      if (!ID.test(piece) || x == null || y == null || x < 0 || x > 1 || y < 0 || y > 1) continue;
      const pin: BagPin = { piece, name: str(q.name, 80), part: isPart(q.part) ? q.part : "other", x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
      const pid = String(q.id ?? ""); if (ID.test(pid)) pin.id = pid;
      const label = str(q.label, 30); if (label) pin.label = label;
      const px = fin(q.px), py = fin(q.py);
      if (px != null && py != null && px >= 0 && px <= 1 && py >= 0 && py <= 1) { pin.px = Math.round(px * 10000) / 10000; pin.py = Math.round(py * 10000) / 10000; }
      pins.push(pin);
    }
    const regions = cleanRegions(o.regions);
    const layers = cleanLayers(o.layers);
    out.push({ key, label: str(o.label, 30) || "ด้านหน้า", image, pins, ...(regions.length ? { regions } : {}), ...(layers ? { layers } : {}) });
  }
  return { ok: true, value: out };
}
/** รูปด้านต่าง ๆ ของแบบตัด — ยังไม่ตั้ง = รูปกระเป๋าเดิม 1 รูป (ด้านหน้า ไม่มีหมุด) */
export function viewsOf(p: { bag_views?: BagView[] | null; bag_image?: string | null } | null | undefined): BagView[] {
  if (p?.bag_views?.length) return p.bag_views;
  return p?.bag_image ? [{ key: "v_front", label: "ด้านหน้า", image: p.bag_image, pins: [] }] : [];
}
/** หมุดของรูปด้านนี้ → ชิ้นของกระเป๋าใบนี้ (ตามไซส์): ตรงรหัสก่อน ไม่ตรง = ชิ้นที่ส่วน+ชื่อเดียวกัน (ไซส์อื่นที่คัดลอกมา) */
export type ResolvedPin = { id: string; piece: LayPiece; x: number; y: number; px: number; py: number; label: string };
export function resolvePins(pins: BagPin[], pieces: LayPiece[]): ResolvedPin[] {
  const out: ResolvedPin[] = [];
  const map = new Map<string, LayPiece | null>();   // รหัสชิ้นในหมุด → ชิ้นของใบนี้ (ชิ้นเดียวมีหลายจุดได้)
  const taken = new Set<string>();
  pins.forEach((pin, i) => {
    let hit = map.get(pin.piece);
    if (hit === undefined) {
      hit = pieces.find((p) => p.id === pin.piece) ?? pieces.find((p) => !taken.has(p.id) && p.part === pin.part && (p.rawName ?? p.name) === pin.name) ?? null;
      map.set(pin.piece, hit); if (hit) taken.add(hit.id);
    }
    if (!hit) return;
    out.push({ id: pin.id ?? `p${i}`, piece: hit, x: pin.x, y: pin.y, px: pin.px ?? 0.5, py: pin.py ?? 0.5, label: pin.label ?? "" });
  });
  return out;
}
/** คำสั่งสร้างรูปให้ AI (ฝังในหัว JPEG + ปุ่มคัดลอก) · style = ส่วนที่ผู้ใช้แก้เองได้ (พื้นหลัง/แสง/มุมกล้อง) */
export const DEFAULT_AI_STYLE = "Studio lighting, plain white background, same camera distance and lighting in every photo, sharp detail.";
/** มุมกล้องที่ขอ: หน้าตรง · เฉียง 3/4 · ข้าง · หลัง เสมอ + ด้านที่มีรูปตัวอย่างเพิ่ม (ล่าง/บน/ใน) — เจ้าของขอ "หลายมุม" 2026-11-30 */
const VIEW_ANGLE: Record<string, { en: string; th: string }> = {
  "ด้านหน้า": { en: "straight front view", th: "หน้าตรง" },
  "ด้านหลัง": { en: "straight back view", th: "ด้านหลัง" },
  "ด้านข้าง": { en: "side view", th: "ด้านข้าง" },
  "ด้านล่าง": { en: "bottom view (bag tilted to show the base)", th: "ก้นกระเป๋า" },
  "ด้านบน": { en: "top view (looking down at the top / flap)", th: "มุมบน" },
  "ด้านใน": { en: "open bag showing the inside", th: "เปิดให้เห็นด้านใน" },
};
export function aiAngles(views: string[]): { en: string; th: string }[] {
  const base = [VIEW_ANGLE["ด้านหน้า"], { en: "3/4 front view (45°)", th: "เฉียง 3/4 ด้านหน้า" }, VIEW_ANGLE["ด้านข้าง"], VIEW_ANGLE["ด้านหลัง"]];
  for (const v of views) { const a = VIEW_ANGLE[v]; if (a && !base.includes(a)) base.push(a); }
  return base;
}
export type AiLine = { letters: string; part: string; name: string; size: string; plain?: { th?: string; en?: string; hex: string; material?: string; group?: string } };
/** ชิ้นสีพื้นกลุ่มเดียวกัน (สี+วัตถุดิบเดียวกัน) รวมเป็นบรรทัดเดียว: "B,C,D,H = plain black … (side gusset, bottom, handle)" */
function groupPlain(lines: AiLine[]): { letters: string; parts: string[]; plain: NonNullable<AiLine["plain"]> }[] {
  const out: { letters: string; parts: string[]; plain: NonNullable<AiLine["plain"]> }[] = [];
  for (const l of lines) {
    if (!l.plain) continue;
    const k = l.plain.group ?? `${l.plain.hex}|${l.plain.material ?? ""}`;
    const hit = out.find((o) => (o.plain.group ?? `${o.plain.hex}|${o.plain.material ?? ""}`) === k);
    if (hit) { hit.letters += `,${l.letters}`; if (!hit.parts.includes(l.part)) hit.parts.push(l.part); }
    else out.push({ letters: l.letters, parts: [l.part], plain: l.plain });
  }
  return out;
}
/** ข้อความสีพื้น (อังกฤษ) เช่น "plain black (#1f2937) cowhide leather" */
const plainEn = (p: NonNullable<AiLine["plain"]>) => `plain ${p.en || "solid-colour"} (${p.hex})${p.material ? ` ${p.material}` : " material"}`;
const plainTh = (p: NonNullable<AiLine["plain"]>) => `สีพื้น${p.th ?? ""} (${p.hex})${p.material ? ` ${p.material}` : ""}`;
export function aiPrompt(o: { bagName: string; fabricName: string; views: string[]; lines: AiLine[]; style?: string; hardware?: LayHardware | null; edge?: LayHardware | null }): { en: string; th: string } {
  const gp = groupPlain(o.lines);
  const pieces = [...o.lines.filter((l) => !l.plain).map((l) => `${l.letters} = ${partLabelEn(l.part)}`), ...gp.map((g) => `${g.letters} = ${plainEn(g.plain)} (${g.parts.map(partLabelEn).join(", ")})`)].join(", ");
  const hasPlain = o.lines.some((l) => l.plain), hasFabric = o.lines.some((l) => !l.plain);
  const angles = aiAngles(o.views);
  const en = [
    `Create a set of ${angles.length} photorealistic product photos of ONE handbag "${o.bagName}", one photo per angle: ${angles.map((a, i) => `(${i + 1}) ${a.en}`).join(", ")}.`,
    `Copy the bag shape, size, hardware and handles from the reference photo${o.views.length > 1 ? "s" : ""} (${o.views.join(" / ")}).`,
    `Make it ONLY from the pieces shown in the attached image${o.views.length > 1 ? "s" : ""}: ${pieces}. The arrows/letters show where each piece goes on the bag.`,
    ...(hasPlain && hasFabric ? [`Pieces marked "plain" are solid-colour material (no print) in exactly that colour; all other pieces use the printed fabric cut-outs.`] : []),
    ...(o.hardware ? [`All metal hardware (zip pulls, rings, buckles, lock) is ${o.hardware.en} (${o.hardware.color}).`] : []),
    ...(o.edge ? [`All raw edges are edge-painted ${o.edge.en} (${o.edge.color}).`] : []),
    `It must be the SAME bag in every photo: each piece stays in the same place with the same motif, position, scale and direction — only the camera angle changes. Do not invent or repeat patterns.`,
    o.style?.trim() || DEFAULT_AI_STYLE,
  ].join(" ");
  const th = `สร้างรูปกระเป๋าใบเดียวกัน ${angles.length} มุม (${angles.map((a) => a.th).join(" · ")}) เหมือนจริง ทรง/อะไหล่ตามรูปตัวอย่าง ใช้ชิ้นในภาพเท่านั้น (${[...o.lines.filter((l) => !l.plain).map((l) => `${l.letters} = ${partLabel(l.part)}`), ...gp.map((g) => `${g.letters} = ${plainTh(g.plain)} (${g.parts.map(partLabel).join(", ")})`)].join(" · ")})${o.hardware ? ` · อะไหล่สี${o.hardware.th}` : ""}${o.edge ? ` · เพ้นท์ขอบสี${o.edge.th}` : ""} · ลูกศร/ตัวอักษรบอกว่าชิ้นไหนอยู่ตรงไหน · ทุกมุมต้องเป็นใบเดียวกัน ลายอยู่ตำแหน่งเดิม ห้ามแต่งลายใหม่`;
  return { en, th };
}

/** ตัวอักษรของชิ้นสีพื้น (ไม่ได้วางบนผ้า) — ต่อจากชิ้นที่วางแล้ว เรียงตามลำดับชิ้นในแบบตัด · ชิ้นละ count ตัว เช่น "F,G" */
export function plainLetterMap(bag: Pick<LayBag, "fills" | "groups">, pieces: LayPiece[], placedCount: number, groups?: LayGroup[] | null): Map<string, string> {
  const out = new Map<string, string>();
  let i = placedCount;
  for (const p of pieces) {
    if (!isPlain(bag, p, groups)) continue;
    out.set(p.id, Array.from({ length: p.count }, () => letterOf(i++)).join(","));
  }
  return out;
}

/** ข้อ 4: สรุปวัสดุต่อกลุ่มสำหรับใบตัด — "หนังหลัก · สีดำ · หนังวัว LT-001: 4 ชิ้น ≈ 1,250 ตร.ซม." (พื้นที่ = เส้นตัดรวมเผื่อเย็บ × จำนวน) */
export function materialSummary(bag: Pick<LayBag, "fills" | "groups">, pieces: LayPiece[], groups?: LayGroup[] | null): string[] {
  const rows: { k: string; title: string; n: number; area: number }[] = [];
  for (const p of pieces) {
    const f = fillOf(bag, p, groups);
    if (f.kind !== "plain") continue;
    const k = f.group ?? `${f.color}|${f.material?.id ?? ""}`;
    const gName = f.group ? groups?.find((g) => g.key === f.group)?.name : null;
    const title = [gName, `สี${f.th ?? ""} (${f.color})`, f.material ? `${f.material.name}${f.material.code ? ` ${f.material.code}` : ""}` : "ยังไม่เลือกวัตถุดิบ"].filter(Boolean).join(" · ");
    const area = pieceLocal(p).area * p.count;
    const hit = rows.find((r) => r.k === k);
    if (hit) { hit.n += p.count; hit.area += area; } else rows.push({ k, title, n: p.count, area });
  }
  return rows.map((r) => `${r.title}: ${r.n} ชิ้น ≈ ${Math.round(r.area).toLocaleString("th-TH")} ตร.ซม.`);
}


// ─── รหัสชิ้นอัตโนมัติ (เจ้าของขอ 2026-12-05 "ชื่อชิ้นไม่ต้องใส่ก็ได้ ตั้งว่า F-1, B-1 ตามชิ้น") ───────────
export const PART_CODE: Record<LayPart, string> = { front: "F", back: "B", side: "S", bottom: "BT", top: "T", flap: "FL", pocket: "P", handle: "H", strap: "ST", lining: "L", other: "X" };
/** รหัสชิ้นในไซส์เดียวกัน: ส่วน + ลำดับในส่วนนั้น ตามลำดับชิ้น เช่น ข้าง 2 ชิ้น = S-1, S-2 */
export function pieceCodes(pieces: LayPiece[]): Map<string, string> {
  const out = new Map<string, string>(), seen = new Map<string, number>();
  for (const p of pieces) {
    const lin = p.layer === "lining" && p.part !== "lining";   // ซับของส่วนไหน = L + รหัสส่วน (LF-1 = ซับหน้า)
    const k = `${p.size ?? ""}|${lin ? "L" : ""}${p.part}`, n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    out.set(p.id, `${lin ? "L" : ""}${PART_CODE[p.part] ?? "X"}-${n}`);
  }
  return out;
}
/** ชิ้นที่ไม่ได้ตั้งชื่อ → ใช้รหัสอัตโนมัติเป็นชื่อ (ใช้ตอนแสดงผล/ทำรูป/คำสั่ง AI — ไม่เขียนกลับฐานข้อมูล) */
export function withAutoNames(pieces: LayPiece[]): LayPiece[] {
  if (pieces.every((p) => p.name.trim())) return pieces;
  const codes = pieceCodes(pieces);
  return pieces.map((p) => (p.name.trim() ? p : { ...p, name: codes.get(p.id) ?? partLabel(p.part) }));
}

// ─── มุมมอง "ขนาดจริง" ของแบบตัด (components/fabric-lay/piece-scale-view)
const SCALE_GAP = 4;   // ซม. ระหว่างชิ้นที่เรียงอัตโนมัติ

export type ScaleLaid = { p: LayPiece; ox: number; oy: number; L: ReturnType<typeof pieceLocal>; sew: { x: number; y: number; w: number; h: number } };

/** ตำแหน่งชิ้นบนแผ่น: มี at (และไม่ซ้ำกับชิ้นก่อนหน้า) = ตามไฟล์ · นอกนั้นเรียงเป็นแถวใต้ชิ้นที่วางตามไฟล์ */
export function layoutPieces(pieces: LayPiece[]): { laid: ScaleLaid[]; W: number; H: number } {
  const laid: ScaleLaid[] = [], rest: { p: LayPiece; L: ScaleLaid["L"]; sew: ScaleLaid["sew"] }[] = [];
  const used = new Set<string>();
  for (const p of pieces) {
    const L = pieceLocal(p, true), sew = polyBoxOf(L.sew);
    const k = p.at ? `${p.at[0]},${p.at[1]}` : "";
    if (p.at && !used.has(k)) { used.add(k); laid.push({ p, L, sew, ox: p.at[0] - sew.x, oy: p.at[1] - sew.y }); }
    else rest.push({ p, L, sew });
  }
  // ชิ้นตามไฟล์: เลื่อนให้มุมบนซ้ายสุดอยู่ที่ 0,0
  if (laid.length) {
    const mx = Math.min(...laid.map((l) => l.ox)), my = Math.min(...laid.map((l) => l.oy));
    for (const l of laid) { l.ox -= mx; l.oy -= my; }
  }
  const fileW = laid.length ? Math.max(...laid.map((l) => l.ox + l.L.w)) : 0;
  const fileH = laid.length ? Math.max(...laid.map((l) => l.oy + l.L.h)) : 0;
  const rowW = Math.max(100, fileW, ...rest.map((r) => r.L.w));
  let x = 0, y = laid.length ? fileH + SCALE_GAP * 2 : 0, rowH = 0;
  for (const r of rest) {
    if (x > 0 && x + r.L.w > rowW) { x = 0; y += rowH + SCALE_GAP * 1.5; rowH = 0; }
    laid.push({ ...r, ox: x, oy: y });
    x += r.L.w + SCALE_GAP; rowH = Math.max(rowH, r.L.h);
  }
  const W = Math.max(fileW, ...laid.map((l) => l.ox + l.L.w), 10);
  const H = Math.max(fileH, ...laid.map((l) => l.oy + l.L.h), 10);
  return { laid, W, H };
}


// ── ภาพจำลองแบบเลเยอร์จาก Photoshop (เจ้าของเลือก 2026-12-11) — ตั้งชื่อเลเยอร์แล้วระบบจับคู่ให้ ──
export type PsdRole = "photo" | "shadow" | "light" | "top" | "piece" | "skip";
/** ชื่อเลเยอร์ → หน้าที่ · piece-หน้า / ชิ้น-A / piece A → piece (+ ชื่อหลังขีด) */
export function psdRoleOf(name: string): { role: PsdRole; rest: string } {
  const n = name.trim().toLowerCase();
  const m = /^(?:piece|ชิ้น)\s*[-_:\s]\s*(.+)$/i.exec(name.trim());
  if (m) return { role: "piece", rest: m[1].trim() };
  if (/^(photo|base|bg|background|พื้น|รูปพื้น)(?=$|[\s\-_.0-9])/.test(n)) return { role: "photo", rest: "" };
  if (/^(shadow|shade|เงา)/.test(n)) return { role: "shadow", rest: "" };
  if (/^(light|highlight|แสง)/.test(n)) return { role: "light", rest: "" };
  if (/^(top|over|ทับ|บนสุด)/.test(n)) return { role: "top", rest: "" };
  return { role: "skip", rest: "" };
}
/** ชื่อหลัง piece- → ชิ้นของแบบตัด: ตัวอักษร (A, B…) · ชื่อตรง · ชื่อมีคำนี้ */
export function matchPsdPiece(rest: string, pieces: Pick<LayPiece, "id" | "name">[]): string | null {
  const r = rest.trim().toLowerCase();
  if (!r) return null;
  const byLetter = pieces.findIndex((_, i) => letterOf(i).toLowerCase() === r);
  if (byLetter >= 0) return pieces[byLetter].id;
  const eq = pieces.find((p) => p.name.trim().toLowerCase() === r);
  if (eq) return eq.id;
  const inc = pieces.find((p) => p.name.toLowerCase().includes(r) || r.includes(p.name.trim().toLowerCase()));
  return inc?.id ?? null;
}

/** โทนสีของผ้า (กรองอัลบั้มหน้าลูกค้า · เจ้าของขอ 2026-12-12) — จากสีเฉลี่ยของรูป */
export const FABRIC_TONES = [
  { key: "red", th: "แดง · ชมพู", en: "Red · pink", hex: "#d4537e" },
  { key: "orange", th: "ส้ม · น้ำตาล", en: "Orange · brown", hex: "#b8642e" },
  { key: "yellow", th: "เหลือง", en: "Yellow", hex: "#e8c21c" },
  { key: "green", th: "เขียว", en: "Green", hex: "#3c8a3a" },
  { key: "blue", th: "ฟ้า · น้ำเงิน", en: "Blue", hex: "#1f4fa0" },
  { key: "purple", th: "ม่วง", en: "Purple", hex: "#6b3f8f" },
  { key: "light", th: "ขาว · ครีม · เทา", en: "White · cream · grey", hex: "#d9d4c7" },
  { key: "dark", th: "เข้ม · ดำ", en: "Dark · black", hex: "#2b2b2b" },
] as const;
export type FabricTone = (typeof FABRIC_TONES)[number]["key"];
export function fabricTone(hex: string | null | undefined): FabricTone | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? ""); if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (l < 0.2) return "dark";
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.18 || d < 0.1 || (l > 0.84 && d < 0.25)) return l < 0.35 ? "dark" : "light";
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 18 || h >= 330) return "red";
  if (h < 45) return "orange";
  if (h < 70) return l < 0.35 ? "orange" : "yellow";
  if (h < 170) return "green";
  if (h < 260) return "blue";
  return "purple";
}
