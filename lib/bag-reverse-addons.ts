/**
 * 🔩 อะไหล่ที่วางเองบนกระเป๋า (สูตรบริสุทธิ์) — ห่อสูตรของทรงใดก็ได้เหมือน withPockets
 *   withAddons(model) = เพิ่มจุดลาก รอยบนแพทเทิร์น ขั้นติด (เจาะ/เย็บ) และรายการเบิกของอะไหล่ให้
 *   ตำแหน่งเก็บเป็นส่วนของชิ้น → ขยายกระเป๋าแล้วอะไหล่อยู่ที่เดิมตามสัดส่วน · รหัสที่เลือก = A<เลข>
 */
import { isBought } from "@/lib/bag-reverse-library";
import type { ProjectPiece } from "@/lib/pattern-project";
import type { Pt } from "@/lib/pattern-shape";
import { FINISH_HEX } from "@/lib/bag-look";
import { ADDONS, ADD_LIM, ADD_METAL, MAX_ADDONS, addDef, countKinds, type Addon, type AddKind, type AddMetal } from "@/lib/bag-reverse-addon-kinds";
import { isPocket, type PocketModel } from "@/lib/bag-reverse-pockets";
import { RV, box, clamp, halfAt, n3, type AddId, type BagModel, type BagSeam, type EdgeKey, type Handle, type L2, type Mark, type PartId, type PieceId, type ReverseState } from "@/lib/bag-reverse";

export const addId = (k: number): AddId => `A${k}`;
export const isAddon = (id: PartId | null | undefined): id is AddId => !!id && /^A\d+$/.test(id);
export const addonOf = (S: ReverseState, id: PartId | null | undefined): Addon | undefined => (isAddon(id) ? S.ad.find((a) => a.k === Number(id.slice(1))) : undefined);
const r1 = (v: number) => Math.round(v * 10) / 10, r3 = (v: number) => Math.round(v * 1000) / 1000, RAD = Math.PI / 180;
/** มุม −180…180 */
export const turnTo = (v: number) => { const q = ((((v + 180) % 360) + 360) % 360) - 180; return Math.round(q * 10) / 10; };

/** ชิ้นที่ติดอะไหล่ได้ (ผ้าทุกชิ้น ยกเว้นเทปกุ๊น ถุงในช่องซิป และห่วงผ้าเล็ก) */
export const addHosts = (m: BagModel): PieceId[] => { const pk = m.get().pk; return m.ids().filter((i) => !/^W/.test(i) && !isBought(m.get().hw, i) && i !== "BN" && i !== "PB" && i !== "LP" && !(isPocket(i) && pk.find((p) => `Q${p.k}` === i)?.kind === "zip")); };
/** ครึ่งความกว้างของชิ้นที่ความสูง y */
const halfOf = (m: BagModel, on: PieceId, y: number) => { const d = m.piece(on); return d.plate ? Math.max(0.5, halfAt(d.plate, clamp(y, 0, d.plate.h))) : d.w / 2; };
export type AddBox = Addon & { id: AddId; cx: number; cy: number; /** ซม. */ W: number; H: number };
/** จุดจริงบนชิ้น (ซม.) ไม่ให้หลุดขอบ · ของที่แนบผิวหดให้พอดีชิ้น */
export function placeAddon(m: BagModel, a: Addon): AddBox {
  const d = m.piece(a.on), f = addDef(a.kind); let W = a.w / 10; const H = a.h / 10, c = Math.abs(Math.cos(a.rot * RAD)), s = Math.abs(Math.sin(a.rot * RAD)), wide = (y: number) => halfOf(m, a.on, y) - 0.15;
  let cy = clamp(a.y * d.h, 0.1, Math.max(0.1, d.h - 0.1));
  if (f.soft) {
    const room = 2 * wide(cy), tall = Math.max(0.6, d.h - 0.2); W = Math.max(0.3, Math.min(W, c > 0.05 ? Math.max(0.3, (room - Math.min(room * 0.8, s * H)) / c) : W, s > 0.05 ? Math.max(0.3, (tall - Math.min(tall * 0.8, c * H)) / s) : W));
    const hy = Math.min(tall / 2, (s * W + c * H) / 2); cy = clamp(cy, hy + 0.05, Math.max(hy + 0.05, d.h - hy - 0.05));
  }
  const hx = f.soft ? (c * W + s * H) / 2 : 0.25, lim = Math.max(0, Math.min(wide(cy), f.soft ? wide(Math.max(0, cy - (s * W + c * H) / 2)) : Infinity) - hx);
  return { ...a, id: addId(a.k), cx: clamp(a.x * d.w, -lim, lim), cy, W, H };
}
/** จุดบนอะไหล่ (ซม. ก่อนหมุน) → จุดบนชิ้น */
export const spin = (p: AddBox, x: number, y: number): Pt => { const c = Math.cos(p.rot * RAD), s = Math.sin(p.rot * RAD); return [p.cx + x * c - y * s, p.cy + x * s + y * c]; };
/** รอยที่ช่างต้องทำบนผ้า: รูเจาะ และกรอบเย็บ (ก่อนหมุน ซม.) — จุด 0,0 = จุดติด */
export function footOf(p: AddBox): { holes: Pt[]; boxes: Pt[][] } {
  const { W, H } = p, none = { holes: [] as Pt[], boxes: [] as Pt[][] }, tab = Math.min(1.6, W * 0.2);
  switch (addDef(p.kind).fix) {
    case "hole": return { ...none, holes: [[0, 0]] };
    case "two": if (p.kind === "corner") return { ...none, holes: [[-W * 0.3, H * 0.12], [W * 0.12, -H * 0.3]] }; return { ...none, holes: [[-W * 0.36, 0], [W * 0.36, 0]] };
    case "four": return { ...none, holes: [[-W * 0.34, -H * 0.34], [W * 0.34, -H * 0.34], [W * 0.34, H * 0.34], [-W * 0.34, H * 0.34]] };
    case "box": return { ...none, boxes: [box(0, 0, W, H)] };
    case "tab": return { ...none, boxes: [p.kind === "fringe" ? box(0, H * 0.42, W, H * 0.16) : p.kind === "sidetag" ? box(0, H * 0.4, W, H * 0.2) : p.kind === "dtab" ? box(0, H * 0.1, W * 0.72, H * 0.56) : box(0, 0, Math.max(0.6, W * 0.6), Math.max(0.6, Math.min(1.4, H * 0.4)))] };
    case "tabs": return { ...none, boxes: [box(-W / 2 + tab / 2, 0, tab, Math.max(0.6, Math.min(H, 1.8))), box(W / 2 - tab / 2, 0, tab, Math.max(0.6, Math.min(H, 1.8)))] };
    case "eyes": { const n = lacesOf(H); return { ...none, holes: Array.from({ length: n * 2 }, (_, i): Pt => [(i % 2 ? 1 : -1) * W * 0.42, -H / 2 + 0.5 + ((H - 1) * (i >> 1)) / Math.max(1, n - 1)]) }; }
    default: return none;
  }
}
/** จำนวนแถวตาไก่ของเชือกร้อย */
export const lacesOf = (H: number) => clamp(Math.round(H / 1.9), 2, 8);

/** สีโลหะที่ใช้จริง (ไม่ตั้ง = ตามสีหัวซิปของใบนี้) */
export function addMetal(S: ReverseState, a: Pick<Addon, "fin">): { hex: string; rough: number; metal: number } {
  if (a.fin) return ADD_METAL[a.fin]; const z = S.hw.zf; return { hex: z === "match" ? S.col.zip : FINISH_HEX[z as keyof typeof FINISH_HEX] ?? FINISH_HEX.silver, rough: 0.2, metal: z === "match" ? 0.2 : 1 };
}
export const addColour = (S: ReverseState, a: Pick<Addon, "col" | "kind">) => a.col ?? (addDef(a.kind).body === "plastic" ? "#22242a" : S.col.strap);

/* ── คำสั่ง (แผง เมนูคลิกขวา และการลากใช้ชุดเดียวกัน) ── */
const freeK = (S: ReverseState) => { let k = 1; while (S.ad.some((a) => a.k === k)) k++; return k; };
export function addAddon(S: ReverseState, kind: AddKind, on: PieceId, x: number, y: number, o: Partial<Addon> = {}): AddId | null {
  if (S.ad.length >= MAX_ADDONS) return null; const [w, h, t] = ADDONS[kind].size, k = freeK(S);
  S.ad.push({ k, kind, on, x: r3(clamp(x, -0.5, 0.5)), y: r3(clamp(y, 0, 1)), w, h, t, rot: 0, bend: 0, side: kind === "chain" || kind === "bead" ? 35 : 0, tilt: addDef(kind).tilt ?? 0, ...o }); return addId(k);
}
/** ที่วางตั้งต้นของแต่ละชนิด: ห่วงและของห้อยอยู่ข้างบน ขารองก้นอยู่ที่ก้น นอกนั้นกลางหน้า */
export function homeOf(m: BagModel, kind: AddKind): { on: PieceId; x: number; y: number; rot?: number } {
  const g = addDef(kind).group, has = (i: PieceId) => m.shown(i) && m.ids().includes(i);
  if (kind === "foot" && has("G")) return { on: "G", x: -0.1, y: 0.25 };
  if (kind === "flatloop" && has("ZB")) return { on: "ZB", x: 0, y: 0.35 };
  if (kind === "corner") return { on: "F", x: -0.42, y: 0.08 };
  if (kind === "handle") return { on: "F", x: 0, y: 0.86 };
  if (g === "lock" && m.shape === "flap" && m.on("flap")) return { on: "FO", x: 0, y: 0.18 };
  return { on: "F", x: 0, y: g === "charm" || g === "hook" ? 0.7 : g === "strap" ? 0.6 : 0.55 };
}
/** เพิ่มจากคลัง: วางที่ตั้งต้น ถ้ามีของอยู่แล้วเลื่อนออกข้าง ๆ */
export function addNew(S: ReverseState, m: BagModel, kind: AddKind, on?: PieceId, at?: Pt): AddId | null {
  const h = homeOf(m, kind); if (on && at) { const d = m.piece(on); return addAddon(S, kind, on, at[0] / d.w, at[1] / d.h); }
  const d = m.piece(h.on), wide = addDef(kind).size[0] / 10 / d.w; let x = h.x, y = h.y, n = 0;   // ของยาวเลื่อนลงแทน จะได้ไม่ล้นข้าง
  while (n++ < 8 && S.ad.some((a) => a.on === h.on && Math.abs(a.x - x) < 0.04 && Math.abs(a.y - y) < 0.04)) if (wide > 0.35) y = y < 0.2 ? 0.9 : y - 0.12; else x = x + 0.14 > 0.46 ? -0.42 : x + 0.14;
  return addAddon(S, kind, h.on, x, y);
}
export function removeAddon(S: ReverseState, k: number) { S.ad = S.ad.filter((a) => a.k !== k); }
export function restoreAddon(S: ReverseState, old: Addon) { if (S.ad.length < MAX_ADDONS && !S.ad.some((a) => a.k === old.k)) { S.ad.push({ ...old }); S.ad.sort((a, b) => a.k - b.k); } }
export function cloneAddon(S: ReverseState, k: number, o: Partial<Addon>): AddId | null { const q = S.ad.find((a) => a.k === k); if (!q || S.ad.length >= MAX_ADDONS) return null; const n = freeK(S); S.ad.push({ ...q, ...o, k: n }); return addId(n); }
/** ทำอีกตัวฝั่งตรงข้าม */
export const mirrorAddon = (S: ReverseState, k: number) => { const q = S.ad.find((a) => a.k === k); return q ? cloneAddon(S, k, { x: Math.abs(q.x) < 0.02 ? 0.25 : r3(-q.x), rot: turnTo(-q.rot), side: q.side, ...(q.ry ? { ry: -q.ry } : {}) }) : null; };
/** ทำให้ครบ 4 มุมของชิ้น */
export function cornersAddon(S: ReverseState, k: number): number {
  const q = S.ad.find((a) => a.k === k); if (!q) return 0; const x = Math.max(0.12, Math.abs(q.x)), y = Math.abs(q.y - 0.5) < 0.1 ? 0.1 : Math.min(q.y, 1 - q.y); q.x = r3(q.x < 0 ? -x : x); q.y = r3(q.y < 0.5 ? y : 1 - y); let n = 0;
  for (const sx of [-1, 1]) for (const top of [false, true]) { const nx = r3(sx * x), ny = r3(top ? 1 - y : y); if (Math.abs(nx - q.x) < 0.01 && Math.abs(ny - q.y) < 0.01) continue; const flipX = Math.sign(nx) !== Math.sign(q.x), flipY = top !== q.y > 0.5; if (cloneAddon(S, k, { x: nx, y: ny, rot: turnTo((flipX ? -1 : 1) * (flipY ? 180 - q.rot : q.rot)), ...(q.ry && flipX ? { ry: -q.ry } : {}), ...(q.rx && flipY ? { rx: -q.rx } : {}) })) n++; }
  return n;
}
/** เรียงเป็นแถว n ตัวเท่า ๆ กันตามแนวนอน (หรือแนวตั้ง) ของชิ้น — ตัวเดิมเป็นตัวแรก */
export function rowAddon(S: ReverseState, m: BagModel, k: number, n: number, way: "x" | "y" = "x"): number {
  const q = S.ad.find((a) => a.k === k); if (!q || n < 2) return 0; const p = placeAddon(m, q), d = m.piece(q.on), size = (way === "x" ? p.W : p.H) / (way === "x" ? d.w : d.h), edge = Math.max(0.04, size / 2 + 0.03), lo = way === "x" ? -0.5 + edge : edge, hi = way === "x" ? 0.5 - edge : 1 - edge; let made = 0;
  for (let i = 0; i < n; i++) { const v = r3(lo + ((hi - lo) * i) / (n - 1)); if (!i) q[way] = v; else if (cloneAddon(S, k, { [way]: v })) made++; } return made;
}
/** หลังเปลี่ยนทรง: อะไหล่ที่ชิ้นเดิมไม่มีแล้วย้ายมาชิ้นหน้า (สมุดพับ = ด้านนอก) */
export function rehostAddons(S: ReverseState, m: BagModel) { const l = addHosts(m); for (const a of S.ad) if (!l.includes(a.on)) a.on = l.includes("F") ? "F" : l[0]; }
/** วางทับชิ้นอื่น */
export function hostAddon(S: ReverseState, k: number, on: PieceId) { const q = S.ad.find((a) => a.k === k); if (q) q.on = on; }

/* ── ชุดสำเร็จ: กดครั้งเดียวได้ครบชุด ── */
export type AddSet = { key: string; name: L2; how: L2; /** ภาพบนปุ่ม 44×44 */ art: string; need?: PieceId; make: (S: ReverseState, m: BagModel) => void };
export const ADD_SETS: AddSet[] = [
  { key: "feet", name: ["ขารองก้น 4 ตัว", "Four feet"], how: ["กันก้นเปื้อนตอนวาง", "Keeps the bottom off the ground"], art: "M9 10h26v20H9zM12 30v5M20 30v5M26 30v5M32 30v5", need: "G", make: (S, m) => { const L = m.gLen("G"), w = (S.P.W * 0.36) / L; for (const x of [-w, w]) for (const y of [0.2, 0.8]) addAddon(S, "foot", "G", x, y); } },
  { key: "corners", name: ["หุ้มมุมล่าง", "Bottom corner caps"], how: ["มุมล่างซ้ายขวา กันถลอก", "Both lower corners, against scuffs"], art: "M9 9h26v26H9zM9 27v8h8M35 27v8h-8", make: (S) => { addAddon(S, "corner", "F", -0.44, 0.07); addAddon(S, "corner", "F", 0.44, 0.07, { rot: 90 }); } },
  { key: "sides", name: ["ห่วงข้างซ้ายขวา", "Side D-rings"], how: ["ไว้คล้องสายสะพาย", "To clip a shoulder strap"], art: "M13 14h18v22H13zM10 14a4 4 0 1 1 6 0M28 14a4 4 0 1 1 6 0", need: "G", make: (S) => { addAddon(S, "dtab", "G", -0.46, 0.5, { rot: 90 }); addAddon(S, "dtab", "G", 0.46, 0.5, { rot: -90 }); } },
  { key: "belts", name: ["สายเข็มขัดคู่หน้า", "Two front straps"], how: ["แถบหนังตั้ง 2 เส้น มีหัวเข็มขัด", "Two upright leather straps with buckles"], art: "M9 12h26v24H9zM15 12v20M29 12v20M12 24h6M26 24h6", make: (S) => { const w = Math.round(S.P.H * 7); addAddon(S, "belt", "F", -0.27, 0.6, { rot: -90, w }); addAddon(S, "belt", "F", 0.27, 0.6, { rot: -90, w }); } },
  { key: "studs", name: ["แถวหมุดพีระมิด", "Row of studs"], how: ["หมุดเรียงแถวบนหน้ากระเป๋า", "Studs in a line across the front"], art: "M8 14h28v20H8zM12 19l2 2-2 2-2-2zM20 19l2 2-2 2-2-2zM28 19l2 2-2 2-2-2z", make: (S, m) => { const id = addAddon(S, "pyramid", "F", 0, 0.82), n = clamp(Math.round(S.P.W / 2.4), 5, 14); if (id) rowAddon(S, m, Number(id.slice(1)), n); } },
  { key: "grab", name: ["หูจับบน", "Top grab handle"], how: ["หูสั้นบนแถบซิป", "Short handle on the zip strip"], art: "M9 20h26v16H9zM15 20c0-10 14-10 14 0", need: "ZB", make: (S) => { addAddon(S, "flatloop", "ZB", 0, 0.35); } },
  { key: "key", name: ["พวงกุญแจ + พู่", "Key and tassel"], how: ["ของห้อยแต่งหน้ากระเป๋า", "Charms hanging on the front"], art: "M8 10h28v26H8zM18 14v4M18 18l-3 12h6zM27 14v3M27 17v12", make: (S) => { addAddon(S, "tassel", "F", 0.3, 0.86); addAddon(S, "keyhook", "F", 0.42, 0.86); } },
  { key: "molle", name: ["แถบทหาร MOLLE", "MOLLE front"], how: ["แถบเย็บเป็นช่อง ไว้เกี่ยวของ", "Stitched loops for gear"], art: "M8 10h28v26H8zM10 17h24M10 23h24M10 29h24M17 17v12M27 17v12", make: (S) => { addAddon(S, "molle", "F", 0, 0.36, { w: Math.round(S.P.W * 7.6), h: Math.round(Math.min(90, S.P.H * 4)) }); } },
];

/* ── ห่อสูตรของทรง ── */
export type AddonModel = PocketModel & { addons: () => AddBox[] };
const VERB: Record<"adset" | "adsew", { title: L2; name: L2; how: L2; cut: L2; machine: L2; why: L2 }> = {
  adset: { title: ["ติดอะไหล่", "Set hardware"], name: ["เจาะแล้วย้ำ", "Punch and set"], how: ["ทำจุดตามแพทเทิร์น รองผ้าหนุนด้านหลัง เจาะรู ใส่อะไหล่ แล้วย้ำหรือพับขาให้แน่น", "Mark from the pattern, back it with a patch, punch, fit the hardware, then set or bend the prongs flat"], cut: ["ไม่ต้องเผื่อ · รองหลังด้วยหนังหรือผ้าหนา", "No allowance; back with leather or thick cloth"], machine: ["ตัวเจาะ + แท่นย้ำ", "Punch and setter"], why: ["ทำตอนผ้ายังแบน และก่อนปิดซับ ขาอะไหล่จะได้ซ่อนข้างใน", "Done flat and before the lining closes, so the backs are hidden"] },
  adsew: { title: ["เย็บสายและแถบ", "Sew on straps and trims"], name: ["เย็บทาบ", "Lapped"], how: ["ทำแนวตามแพทเทิร์น ทากาวบาง ๆ ให้อยู่กับที่ เย็บรอบหรือเย็บกากบาทตรงจุดรับแรง", "Mark from the pattern, tack with a little glue, stitch round or box-stitch where it takes load"], cut: ["ตัดสายตามความยาวในรายการ", "Cut straps to the listed length"], machine: ["จักรเข็มเดี่ยว ด้ายหนา", "Single needle, heavy thread"], why: ["ทำตอนชิ้นยังแบน เข้าจักรง่ายและตรงตำแหน่ง", "Done flat, easy to reach and stays in place"] },
};
/** กรอบของอะไหล่ทุกตัวบนแพทเทิร์น (กดเลือกได้) */
export function addonMarks(m: BagModel): { id: AddId; on: PieceId; box: Pt[] }[] { const list = (m as Partial<AddonModel>).addons?.() ?? []; return list.map((p) => { const f = addDef(p.kind); return { id: p.id, on: p.on, box: (f.hang ? box(0, -p.H / 2, p.W, p.H) : p.kind === "handle" || p.kind === "flatloop" ? box(0, 0, p.W, 1.8) : box(0, 0, p.W, p.H)).map((q) => spin(p, q[0], q[1])) }; }); }
export function withAddons(b: PocketModel): AddonModel {
  const S = () => b.get(), live = () => { const ok = new Set(addHosts(b)); return S().ad.filter((a) => ok.has(a.on)); }, addons = () => live().map((a) => placeAddon(b, a)), find = (id: PartId) => { const a = addonOf(S(), id); return a ? placeAddon(b, a) : null; };
  const verb = (a: Addon): "adset" | "adsew" | null => { const f = addDef(a.kind).fix; return f === "clip" ? null : f === "box" || f === "tab" || f === "tabs" ? "adsew" : "adset"; };
  const outline = (p: AddBox): Pt[][] => { const f = footOf(p), k = 0.35, turn = (l: Pt[]) => l.map((q) => spin(p, q[0], q[1])); return [...f.boxes.map(turn), ...f.holes.flatMap(([x, y]) => [turn([[x - k, y], [x + k, y]]), turn([[x, y - k], [x, y + k]])])]; };
  return {
    ...b, addons,
    shown: (id) => (isAddon(id) ? live().some((a) => addId(a.k) === id) : b.shown(id)),
    name: (id) => { const a = addonOf(S(), id); return a ? (a.mold ? [a.mold.name, a.mold.name] : addDef(a.kind).name) : b.name(id); },
    hint: (id) => { const a = addonOf(S(), id); return a ? [`อยู่บน${b.name(a.on)[0]}`, `On the ${b.name(a.on)[1].toLowerCase()}`] : b.hint(id); },
    isLin: (id) => { const a = addonOf(S(), id); return a ? b.isLin(a.on) : b.isLin(id); },
    handles(id): Handle[] {
      const p = find(id); if (!p) return b.handles(id); const f = addDef(p.kind), far = Math.max(p.H / 2, 0.6) + 1.5, w = Math.max(0.7, p.W / 2);
      return [{ k: "mv", name: ["ตำแหน่ง", "Position"], p: [p.cx, p.cy], ax: null, f: 1, get: () => 0, on: p.on }, ...(f.hang ? [] : [{ k: "rot", name: ["มุมหมุน", "Rotation"], p: spin(p, 0, far), ax: null, f: 1, get: () => p.rot, on: p.on } as Handle]), { k: "w", name: ["ขนาด", "Size"], p: spin(p, w, f.hang ? -p.H / 2 : 0), ax: null, f: 1, get: () => p.w, on: p.on }];
    },
    move(id, k, dx, dy, from) {
      const q = addonOf(from, id), a = addonOf(S(), id); if (!q || !a) { b.move(id, k, dx, dy, from); return; } const d = b.piece(a.on), p = placeAddon(b, q);
      if (k === "mv") { a.x = r3(clamp((p.cx + dx) / d.w, -0.5, 0.5)); a.y = r3(clamp((p.cy + dy) / d.h, 0, 1)); return; }
      const f = addDef(a.kind), g = k === "rot" ? spin(p, 0, Math.max(p.H / 2, 0.6) + 1.5) : spin(p, Math.max(0.7, p.W / 2), f.hang ? -p.H / 2 : 0), x = g[0] + dx - p.cx, y = g[1] + dy - p.cy;
      if (k === "rot") { const v = Math.atan2(-x, y) / RAD, near = Math.round(v / 45) * 45; a.rot = turnTo(Math.abs(v - near) < 4 ? near : v); return; }
      const c = Math.cos(q.rot * RAD), s = Math.sin(q.rot * RAD), half = Math.max(0.15, x * c + y * s); sizeAddon(a, "w", Math.max(ADD_LIM.w[0], q.w + (half - Math.max(0.7, p.W / 2)) * 20), q);
    },
    marks(id): Mark[] { return [...b.marks(id), ...addons().filter((p) => p.on === id).flatMap((p) => outline(p).map((pts): Mark => ({ pts, as: pts.length > 2 ? "part" : "line" })))]; },
    edge(id, k: EdgeKey) { if (k !== "adset" && k !== "adsew") return b.edge(id, k); const l = addons().filter((p) => p.on === id && verb(p) === k).flatMap(outline); return l.length ? l.slice(0, 20) : [[[0, 0], [1, 0]]]; },
    seams(): BagSeam[] {
      const list = b.seams(), by = new Map<string, AddBox[]>(), add: BagSeam[] = []; for (const p of addons()) { const v = verb(p); if (v) by.set(`${v}|${p.on}`, [...(by.get(`${v}|${p.on}`) ?? []), p]); }
      for (const [key, ps] of by) { const [v, on] = key.split("|") as ["adset" | "adsew", PieceId], q = VERB[v], nm = b.name(on), lin = b.isLin(on) && on !== "IN", kinds = countKinds(ps);
        add.push({ key: `${v}_${on.toLowerCase()}`, title: [`${q.title[0]}บน${nm[0]}`, `${q.title[1]}, ${nm[1].toLowerCase()}`], type: v === "adset" ? "set" : "lap", colors: v === "adset" ? [lin ? "lin" : "out", "hard"] : ["hard", lin ? "lin" : "out"], name: q.name, edges: { [on]: v } as BagSeam["edges"], ids: [on], how: [`${kinds[0]} · ${q.how[0]}`, `${kinds[1]}. ${q.how[1]}`], cut: q.cut, machine: q.machine, why: q.why, seen: !lin }); }
      if (!add.length) return list; const n = list.findIndex((s) => s.key !== "label"), at = n < 0 ? list.length : n; return [...list.slice(0, at), ...add, ...list.slice(at)];
    },
  };
}
/** เปลี่ยนขนาด: ของแข็งคงสัดส่วน · สายและแถบยืดด้านเดียว */
export function sizeAddon(a: Addon, k: "w" | "h" | "t", v: number, from: Addon = a) {
  const L = ADD_LIM, put = (q: "w" | "h" | "t", n: number) => { a[q] = r1(clamp(n, L[q][0], L[q][1])); }, was = { ...from }; if (addDef(a.kind).free || k === "t") { put(k, v); return; }
  const f = clamp(v, L[k][0], L[k][1]) / was[k]; put("w", was.w * f); put("h", was.h * f); put("t", was.t * f);
}
/** รายการอะไหล่ที่ต้องเบิก (ชนิด + ขนาด + สีเดียวกัน = แถวเดียว) */
export type AddRow = { key: string; kind: AddKind; name: L2; size: string; n: number; fin?: AddMetal; mat?: Addon["mat"]; ks: number[] };
export function addonRows(m: AddonModel): AddRow[] {
  const out = new Map<string, AddRow>(); for (const a of m.addons()) { const size = addDef(a.kind).fix === "hole" ? `${a.w}` : `${a.w} × ${a.h}`, key = [a.kind, size, a.fin ?? "", a.col ?? "", a.mat?.id ?? "", a.mold?.ref ?? ""].join("|"), q = out.get(key); if (q) { q.n++; q.ks.push(a.k); } else out.set(key, { key, kind: a.kind, name: m.name(a.id), size, n: 1, fin: a.fin, mat: a.mat, ks: [a.k] }); } return [...out.values()];
}
/** รอยอะไหล่บนชิ้นของกระดานแพทเทิร์น (กระดานรับเส้นในได้จำกัดต่อชิ้น — เกินแล้วหยุดใส่) */
export function addonLines(m: AddonModel, pieces: ProjectPiece[], lang: 0 | 1, max = 40) {
  for (const host of pieces) {
    const on = host.pid.startsWith(RV) ? (host.pid.slice(RV.length) as PieceId) : null, ps = on ? m.addons().filter((p) => p.on === on) : []; if (!ps.length || !on) continue;
    const d = m.piece(on), g = host.shape, xs = g.k === "path" ? g.nodes.map((q) => q.x) : [], X = g.k === "path" ? (Math.min(...xs) + Math.max(...xs)) / 2 : g.k === "rect" ? g.x + g.w / 2 : 0, inner = [...(host.inner ?? [])];
    for (const p of ps) { const f = footOf(p), nm = m.name(p.id)[lang], P = (q: Pt): Pt => { const [x, y] = spin(p, q[0], q[1]); return [n3(X + x), n3(d.h - y)]; };
      f.boxes.forEach((l, i) => { if (inner.length < max) inner.push({ id: `rv_a${p.k}b${i}`, kind: "sew", name: nm, pts: l.map(P) }); });
      f.holes.forEach((q, i) => { if (inner.length < max) inner.push({ id: `rv_a${p.k}h${i}`, kind: "hw", hw: p.kind === "eyelet" || p.kind === "laces" ? "eyelet" : p.kind === "magnet" || p.kind === "snap" ? "magnet" : addDef(p.kind).group === "lock" ? "lock" : "rivet", name: nm, pts: [P([q[0] - 0.4, q[1]]), P([q[0] + 0.4, q[1]])] }); }); }
    host.inner = inner;
  }
}
