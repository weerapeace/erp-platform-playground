// ============================================================
// 🧩 ชิ้นตกแต่งที่มากับเทมเพลต Photoshop (เขา แท่น ดอกไม้ …) — เจ้าของเลือกแบบ A + ข้อ 1–3 · 2027-01-02 · กติกาบริสุทธิ์ มีเทสต์
//   ชิ้น = 1 ชื่อ หลายเลเยอร์ได้ (เงา + สี + แสง) · slots = สินค้าที่วางอยู่บนชิ้นนี้ ย้ายชิ้นแล้วสินค้าไปด้วย
//   ตำแหน่ง/ขนาดจำแยกแต่ละขนาดภาพ · ซ่อน ลำดับ และการทำสำเนา ใช้ทุกขนาด
//   ย่อขยายรอบจุดยึด (anchor): แท่น = จุดที่สินค้าแตะ สินค้าจึงยืนอยู่ที่เดิม · กติกาเดียวกับ isgPieces ใน host.jsx
// ============================================================
export type TplPiece = { id: string; th: string; en: string; slots: string[]; /** ชื่อเลเยอร์ใน PSD */ layers: string[]; /** กรอบที่เห็น x y w h (สัดส่วนของแผ่น) */ box: [number, number, number, number]; /** จุดยึดตอนย่อขยาย */ anchor: [number, number] };
/** x/y = เลื่อนจากที่เดิม (สัดส่วนของแผ่น) · size % · z: 1 = หน้าสุด (ใต้คำ) -1 = หลังชิ้นอื่นทั้งหมด · copy = สำเนา (รหัส "podC~2") */
export type PieceLook = { x?: number; y?: number; size?: number; hide?: boolean; z?: 1 | -1; copy?: boolean };
export type PieceLooks = Record<string, PieceLook>;
export type DraftPieces = { all: PieceLooks; by: Record<string, PieceLooks> };
export const NO_PIECES: DraftPieces = { all: {}, by: {} };
export const PIECE_SIZE = [20, 300] as const, PIECE_MAX = 60, COPY_MAX = 10;
const ID = /^[A-Za-z0-9]{1,24}(~\d{1,2})?$/;
export const isPieceId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
/** สำเนาใช้ภาพของชิ้นต้นทาง */
export const sourceOf = (id: string) => id.split("~")[0];

const n01 = (v: unknown, lo = -1, hi = 2) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * 1e5) / 1e5 : null);
const txt = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, n) : "");
/** รายการชิ้นที่ส่งมากับเทมเพลต · ชิ้นที่อ่านไม่ได้ถูกข้าม (แบบเก่าไม่มีรายการ = ว่าง) */
export function cleanPieces(raw: unknown, slots: readonly string[]): TplPiece[] {
  const out: TplPiece[] = [];
  for (const it of (Array.isArray(raw) ? raw : []).slice(0, PIECE_MAX)) {
    const r = (it ?? {}) as Record<string, unknown>, id = txt(r.id, 30), box = Array.isArray(r.box) ? r.box.map((v) => n01(v)) : [], anchor = Array.isArray(r.anchor) ? r.anchor.map((v) => n01(v)) : [];
    const layers = (Array.isArray(r.layers) ? r.layers : []).map((x) => txt(x, 120)).filter(Boolean).slice(0, 20);
    if (!isPieceId(id) || id.includes("~") || out.some((x) => x.id === id) || !layers.length || box.length !== 4 || box.includes(null) || !(box[2]! > 0 && box[3]! > 0)) continue;
    const b = box as TplPiece["box"];
    out.push({ id, th: txt(r.th, 60) || id, en: txt(r.en, 60) || txt(r.th, 60) || id, slots: (Array.isArray(r.slots) ? r.slots : []).map(String).filter((x) => slots.includes(x)), layers, box: b, anchor: anchor.length === 2 && !anchor.includes(null) ? (anchor as [number, number]) : [b[0] + b[2] / 2, b[1] + b[3] / 2] });
  }
  return out;
}

export function cleanPieceLook(raw: unknown): PieceLook {
  const r = (raw ?? {}) as Record<string, unknown>, x = n01(r.x, -1, 1), y = n01(r.y, -1, 1), size = n01(r.size, ...PIECE_SIZE);
  return { ...(x ? { x } : {}), ...(y ? { y } : {}), ...(size != null && Math.round(size) !== 100 ? { size: Math.round(size) } : {}), ...(r.hide === true ? { hide: true } : {}), ...(r.z === 1 || r.z === -1 ? { z: r.z } : {}), ...(r.copy === true ? { copy: true } : {}) };
}
/** ids = ชิ้นที่แบบมี (ไม่ส่ง = รับทุกรหัสที่ถูกรูปแบบ) · สำเนาต้องมีต้นทาง */
export function cleanPieceLooks(raw: unknown, ids?: readonly string[]): PieceLooks {
  const out: PieceLooks = {};
  for (const [id, v] of Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}).slice(0, PIECE_MAX * 3)) {
    if (!isPieceId(id) || (ids && !ids.includes(sourceOf(id)))) continue;
    const l = cleanPieceLook(v);
    if (Object.keys(l).length) out[id] = l;
  }
  return out;
}
export function cleanDraftPieces(raw: unknown): DraftPieces | null {
  const r = (raw ?? {}) as Record<string, unknown>, by: DraftPieces["by"] = {}, all = cleanPieceLooks(r.all);
  for (const [k, v] of Object.entries(r.by && typeof r.by === "object" ? r.by : {}).slice(0, 20)) { const m = cleanPieceLooks(v); if (/^\w{1,20}$/.test(k) && Object.keys(m).length) by[k] = m; }
  return Object.keys(all).length || Object.keys(by).length ? { all, by } : null;
}

// ─── ร่างบนหน้าเว็บ ───
export const pieceIn = (d: DraftPieces | undefined, size: string, id: string): PieceLook => ({ ...d?.all[id], ...d?.by[size]?.[id] });
const put = (m: PieceLooks, id: string, l: PieceLook): PieceLooks => { const c = cleanPieceLook(l), o = { ...m }; if (Object.keys(c).length) o[id] = c; else delete o[id]; return o; };
const tidy = (d: DraftPieces): DraftPieces | undefined => cleanDraftPieces(d) ?? undefined;
/** x/y/size ลงเฉพาะขนาดที่ดูอยู่ · hide/z/copy ลงทุกขนาด */
export function patchPiece(d: DraftPieces | undefined, size: string, id: string, p: PieceLook): DraftPieces | undefined {
  const { all, by } = d ?? NO_PIECES, here: PieceLook = {}, every: PieceLook = {};
  for (const k of Object.keys(p) as (keyof PieceLook)[]) Object.assign(k === "x" || k === "y" || k === "size" ? here : every, { [k]: p[k] });
  return tidy({ all: Object.keys(every).length ? put(all, id, { ...all[id], ...every }) : all, by: Object.keys(here).length ? { ...by, [size]: put(by[size] ?? {}, id, { ...by[size]?.[id], ...here }) } : by });
}
/** คืนที่เดิม: ตำแหน่ง ขนาด ของภาพขนาดนี้ + ลำดับ · ชิ้นที่ซ่อนอยู่ยังซ่อน */
export const resetPiece = (d: DraftPieces | undefined, size: string, id: string): DraftPieces | undefined => patchPiece(d, size, id, { x: undefined, y: undefined, size: undefined, z: undefined });
export const movedPiece = (d: DraftPieces | undefined, size: string, id: string): boolean => { const l = pieceIn(d, size, id); return !!(l.x || l.y || l.size || l.z); };
/** สำเนาของชิ้น วางเยื้องจากตัวที่ก๊อป · เต็มจำนวน = null */
export function copyPiece(d: DraftPieces | undefined, sizes: readonly string[], id: string): { pieces: DraftPieces; id: string } | null {
  const src = sourceOf(id), { all, by } = d ?? NO_PIECES, used = Object.keys(all).filter((k) => all[k].copy && sourceOf(k) === src).map((k) => Number(k.split("~")[1]));
  if (used.length >= COPY_MAX) return null;
  let n = 2; while (used.includes(n)) n++;
  const nid = `${src}~${n}`, out: DraftPieces = { all: put(all, nid, { ...(all[id]?.z ? { z: all[id].z } : {}), copy: true }), by: { ...by } };
  for (const z of sizes) { const l = pieceIn(d, z, id), off = (v = 0) => (v + 0.06 > 0.9 ? v - 0.06 : v + 0.06); out.by[z] = put(out.by[z] ?? {}, nid, { x: off(l.x), y: off((l.y ?? 0) - 0.03), size: l.size }); }
  return { pieces: out, id: nid };
}
export function dropPiece(d: DraftPieces | undefined, id: string): DraftPieces | undefined {
  if (!d) return d;
  const cut = (m: PieceLooks) => { const o = { ...m }; delete o[id]; return o; };
  return tidy({ all: cut(d.all), by: Object.fromEntries(Object.entries(d.by).map(([k, m]) => [k, cut(m)])) });
}
/** ค่าที่ใช้กับภาพขนาดนี้ (ตัววาดและงานที่ส่ง) */
export function piecesOf(d: DraftPieces | undefined, size: string): PieceLooks {
  if (!d) return {};
  return cleanPieceLooks(Object.fromEntries([...new Set([...Object.keys(d.all), ...Object.keys(d.by[size] ?? {})])].filter((id) => !id.includes("~") || d.all[id]?.copy).map((id) => [id, pieceIn(d, size, id)])));
}
export type PieceRow = TplPiece & { src: string; look: PieceLook; /** กรอบหลังย้าย/ย่อขยาย */ at: TplPiece["box"] };
/** รายการที่โชว์ในแผง: ชิ้นของแบบ + สำเนา (ต่อจากต้นทาง) */
export function pieceRows(list: readonly TplPiece[] | undefined, looks: PieceLooks): PieceRow[] {
  const row = (p: TplPiece, id: string): PieceRow => { const look = looks[id] ?? {}, n = id.split("~")[1]; return { ...p, id, src: p.id, th: n ? `${p.th} (สำเนา ${Number(n) - 1})` : p.th, en: n ? `${p.en} (copy ${Number(n) - 1})` : p.en, look, at: pieceBox(p, look) }; };
  return (list ?? []).flatMap((p) => [row(p, p.id), ...Object.keys(looks).filter((k) => looks[k].copy && k.includes("~") && sourceOf(k) === p.id).sort().map((k) => row(p, k))]);
}
export function pieceBox(p: Pick<TplPiece, "box" | "anchor">, l: PieceLook): TplPiece["box"] {
  const k = (l.size ?? 100) / 100, [x, y, w, h] = p.box, [ax, ay] = p.anchor;
  return [ax + (x - ax) * k + (l.x ?? 0), ay + (y - ay) * k + (l.y ?? 0), w * k, h * k];
}

/** จุดยึดหลังย้าย (ย่อขยายรอบจุดนี้) */
export const pieceAnchor = (p: Pick<TplPiece, "anchor">, l: PieceLook) => ({ x: p.anchor[0] + (l.x ?? 0), y: p.anchor[1] + (l.y ?? 0) });

// ─── ตัววาด ───
/** ย้าย (สัดส่วนของแผ่น) และย่อขยายรอบจุดยึด */
export type Move = { dx: number; dy: number; k: number; ax: number; ay: number };
/** จุดบนแผ่น (px) หลังย้าย */
export const shiftPoint = (m: Move | undefined, x: number, y: number, w: number, h: number): [number, number] => (m ? [(x / w - m.ax) * m.k * w + (m.ax + m.dx) * w, (y / h - m.ay) * m.k * h + (m.ay + m.dy) * h] : [x, y]);
export const shiftQuad = (m: Move | undefined, q: readonly number[], w: number, h: number): number[] => (m ? [0, 2, 4, 6].flatMap((i) => shiftPoint(m, q[i], q[i + 1], w, h)) : [...q]);
type Lay = { t: string; slot?: string; over?: string; pc?: string };
/** เรียงชั้นใหม่ตามที่ตั้งไว้ + บอกว่าแต่ละชั้นย้ายไปไหน · ไม่ได้ตั้งอะไร = ชั้นเดิมทุกอย่าง
    หน้าสุด = ต่อจากรูปช่องบนสุด (รวมชั้นที่หนีบอยู่บนรูป) ใต้ตัวหนังสือ · หลังสุด = ใต้ชิ้นล่างสุดของแบบ */
export function arrange<L extends Lay>(layers: readonly L[], defs: readonly TplPiece[] | undefined, looks: PieceLooks | undefined): { l: L; m?: Move; /** รหัสชิ้น (สำเนา = "podC~2") */ id?: string }[] {
  if (!defs?.length || !looks || !Object.keys(looks).length) return layers.map((l) => (l.pc ? { l, id: l.pc } : { l }));
  const def = new Map(defs.map((p) => [p.id, p])), move = (p: TplPiece, k: PieceLook, size = true): Move | undefined => (k.x || k.y || (size && k.size) ? { dx: k.x ?? 0, dy: k.y ?? 0, k: size ? (k.size ?? 100) / 100 : 1, ax: p.anchor[0], ay: p.anchor[1] } : undefined);
  const ride = (slot?: string) => { const p = slot ? defs.find((x) => x.slots.includes(slot)) : undefined; return p ? move(p, looks[p.id] ?? {}, false) : undefined; };
  type Row = { l: L; m?: Move; id?: string };
  const mid: Row[] = [], front: Row[] = [], back: Row[] = [], last = new Map<string, number>(), copies = Object.keys(looks).filter((k) => looks[k].copy && k.includes("~") && def.has(sourceOf(k))).sort();
  layers.forEach((l, i) => { if (l.pc && def.has(l.pc)) last.set(l.pc, i); });
  const into = (k: PieceLook) => (k.z === 1 ? front : k.z === -1 ? back : mid);
  layers.forEach((l, i) => {
    const p = l.pc ? def.get(l.pc) : undefined;
    if (!p) { const m = ride(l.slot ?? l.over); mid.push(m ? { l, m } : { l }); return; }
    const k = looks[p.id] ?? {};
    if (!k.hide) { const m = move(p, k); into(k).push({ l, id: p.id, ...(m ? { m } : {}) }); }
    if (last.get(p.id) === i) for (const c of copies.filter((x) => sourceOf(x) === p.id)) { const ck = looks[c]; if (!ck.hide) for (const y of layers) if (y.pc === p.id) into(ck).push({ l: y, id: c, m: move(p, ck) }); }
  });
  let top = -1; mid.forEach((r, i) => { if (r.l.t === "photo") top = i; });
  while (top >= 0 && top + 1 < mid.length && (mid[top + 1].l.t === "tint" || mid[top + 1].l.over)) top++;
  const firstPiece = layers.find((l) => l.pc && def.has(l.pc)), low = firstPiece ? mid.findIndex((r) => layers.indexOf(r.l) >= layers.indexOf(firstPiece)) : 0, at = top < 0 ? mid.length : top + 1;
  return [...mid.slice(0, Math.max(0, low)), ...back, ...mid.slice(Math.max(0, low), at), ...front, ...mid.slice(at)];
}
