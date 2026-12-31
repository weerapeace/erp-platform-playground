/**
 * 📤 ส่งงานแกะแบบเข้ากระดาน พร้อมวัสดุสำหรับตีราคา (สูตรบริสุทธิ์)
 *   costSlots = รายการวัสดุของใบนี้ที่ต้องมีในต้นทุน + ตัวที่เลือกไว้บนกระดานแล้ว · sendPlan = ชิ้น ตะเข็บ และรายการอะไหล่ชุดใหม่ของกระดาน
 *   กติกา: วัสดุที่เลือกไว้บนกระดานแล้วไม่ถูกทับ · แถวที่ส่งจากหน้านี้มีรหัสขึ้นต้น rv_ ส่งซ้ำ = อัปเดตจำนวน · แถวที่ผู้ใช้เพิ่มเองไม่แตะ
 *   วัสดุ = รายการ "วัสดุตีราคา" (design_price_items) ไม่ใช่รหัสวัตถุดิบ — จับคู่ให้เองเฉพาะวัตถุดิบที่ผูกไว้แล้ว
 */
import { addonRows, type AddonModel } from "@/lib/bag-reverse-addons";
import { ADDONS, ADD_METAL } from "@/lib/bag-reverse-addon-kinds";
import { RV, finishOf, mergeReverse, type L2, type MatRef, type PieceId, type ReverseState } from "@/lib/bag-reverse";
import { modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";
import { planCostingSend } from "@/lib/pattern-costing";
import type { ProjectPiece } from "@/lib/pattern-project";
import type { Seam } from "@/lib/pattern-seams";
import { MAX_TRIMS, bindRuns, cleanTrims, planTrimsSend, slitList, trimModeOf, trimRows, zipEdgeList, type ProjectTrim } from "@/lib/pattern-trims";
import type { CostItemLike } from "@/lib/design-sheet-cost-row";

export type Board = { pieces: ProjectPiece[]; seams: Seam[]; trims: ProjectTrim[] };
export type CostMat = { id: string; name: string; group: string | null; calc: string | null };
export type Picks = Record<string, CostMat>;
export type CostSlot = {
  key: string; name: L2; amount: L2; use: "cloth" | "trim"; /** วัตถุดิบที่เลือกไว้ในหน้าแกะแบบ */ sku?: MatRef;
  qty: number; len?: number; /** เลือกไว้บนกระดานแล้ว (ชื่อวัสดุ) — ไม่ทับ */ has?: string;
  /** ผูกกับของบนชิ้น ความยาวจึงเปลี่ยนตามกระดาน */ link?: Pick<ProjectTrim, "src" | "edge" | "also" | "bind" | "extra">;
};
const r1 = (v: number) => Math.round(v * 10) / 10, cm = (v: number): L2 => [`${r1(v)} ซม.`, `${r1(v)} cm`], idOf = (key: string) => `rv_${key}`.replace(/[^\w-]/g, "_").slice(0, 40);
const same = (a: ProjectTrim, l: NonNullable<CostSlot["link"]>) => (l.src ? a.src?.pid === l.src.pid && a.src.line === l.src.line : l.edge ? [l.edge, l.also].some((e) => e && a.edge?.pid === e.pid && a.edge.i === e.i) : l.bind ? !!a.bind : false);
/** วัสดุนี้ใช้กับช่องนี้ได้ไหม: ผ้า = คิดตามพื้นที่ · อะไหล่ = ตามยาวหรือนับชิ้น (ซิปบนชิ้นและกุ๊นต้องคิดตามยาว) */
export const fitsSlot = (s: CostSlot, m: CostMat): boolean => { const mode = trimModeOf(m.calc); return s.use === "cloth" ? !mode && !!m.calc : s.link ? mode === "length" : s.len ? !!mode : mode === "count"; };

function build(S: ReverseState, board: Board, lang: 0 | 1) { const made = reverseToProject(S, board.pieces, lang), m = modelFor(() => S); return { m, made, lin: (p: ProjectPiece) => { const id = p.pid.slice(RV.length) as PieceId; return id !== "BN" && m.isLin(id); } }; }
function slotsOf(S: ReverseState, board: Board, x: ReturnType<typeof build>): CostSlot[] {
  const { m, made, lin } = x, out: CostSlot[] = [], list = m.supplies(), n = new Map<string, number>();
  const put = (s: Omit<CostSlot, "has">) => { const t = board.trims.find((q) => q.id === idOf(s.key)) ?? (s.link ? board.trims.find((q) => same(q, s.link!)) : undefined); out.push({ ...s, ...(t ? { has: t.mat.name } : {}) }); };
  for (const s of list) {
    if (s.extra) { put({ key: s.extra, name: s.name, amount: s.amount, use: "trim", qty: s.qty ?? 1, ...(s.len ? { len: r1(s.len) } : {}) }); continue; }
    if (s.slot === "outer" || s.slot === "lining") {
      const ps = made.pieces.filter((p) => p.pid.startsWith(RV) && lin(p) === (s.slot === "lining")), done = ps.filter((p) => p.mats?.length), names = [...new Set(done.flatMap((p) => p.mats!.map((q) => q.name)))];
      if (ps.length) out.push({ key: s.slot, name: s.name, amount: [`${ps.reduce((q, p) => q + p.count, 0)} ชิ้น · ${s.amount[0]}`, `${ps.reduce((q, p) => q + p.count, 0)} pcs · ${s.amount[1]}`], use: "cloth", sku: S.mat[s.slot], qty: 1, ...(done.length === ps.length ? { has: names.join(", ") } : {}) }); continue;
    }
    const sku = S.mat[s.slot], qty = s.qty ?? 1;
    if (s.slot === "zip") {
      if (s.len) { const slit = slitList(made.pieces).find((q) => q.line === "rv_zip"), es = zipEdgeList(made.pieces).filter((e) => e.pid.startsWith(RV)), link = slit ? { src: { pid: slit.pid, line: slit.line }, extra: r1(Math.max(0, s.len - slit.len)) } : es[0] ? { edge: { pid: es[0].pid, i: es[0].i }, ...(es[1] ? { also: { pid: es[1].pid, i: es[1].i } } : {}), extra: r1(Math.max(0, s.len - es[0].len)) } : undefined; put({ key: "zip", name: s.name, amount: cm(s.len), use: "trim", sku, qty: 1, len: r1(s.len), ...(link ? { link } : {}) }); }
      if (s.more) put({ key: "zip_pk", name: [`${s.name[0]} (ช่องที่เพิ่ม)`, `${s.name[1]} (added pockets)`], amount: cm(s.more), use: "trim", sku, qty: 1, len: r1(s.more) });
      continue;
    }
    if (s.slot === "bind" && finishOf(S) === "bind") {   // ไม่ได้เลือกเทปสำเร็จ = ตัดจากผ้าเอง อยู่ในชิ้นตัดแล้ว
      if (!S.mat.bind) continue; const runs = bindRuns(made.pieces, made.seams); put({ key: "bind", name: s.name, amount: cm(s.len ?? 0), use: "trim", sku, qty: 1, len: r1(s.len ?? 0), ...(runs.edges + runs.seams > 0 ? { link: { bind: true, extra: r1(Math.max(0, (s.len ?? 0) - runs.total)) } } : {}) }); continue;
    }
    const k = (n.get(s.slot) ?? 0) + 1; n.set(s.slot, k); put({ key: k > 1 ? `${s.slot}${k}` : s.slot, name: s.name, amount: s.amount, use: "trim", sku, qty, ...(s.len ? { len: r1(s.len) } : {}) });
  }
  const seen = new Set<string>();
  for (const r of addonRows(m as AddonModel)) {   // ของที่วางเอง: แถวเดียวต่อ ชนิด + ขนาด + สี
    let key = `ad_${r.kind}_${r.size.replace(/[^\d.]+/g, "x").replace(/\./g, "p")}${r.fin ? `_${r.fin}` : ""}`; for (let i = 2; seen.has(key); i++) key = `${key.replace(/__\d+$/, "")}__${i}`; seen.add(key);
    const w = S.ad.find((a) => a.k === r.ks[0])?.w ?? 0, long = ADDONS[r.kind].group === "strap" && !!ADDONS[r.kind].free;
    put({ key, name: [`${r.name[0]} ${r.size} มม.${r.fin ? ` ${ADD_METAL[r.fin].name[0]}` : ""}`, `${r.name[1]} ${r.size} mm${r.fin ? `, ${ADD_METAL[r.fin].name[1]}` : ""}`], amount: [`${r.n} ตัว`, `${r.n} pcs`], use: "trim", sku: r.mat, qty: r.n, ...(long && w ? { len: r1(w / 10) } : {}) });
  }
  return out;
}
export const costSlots = (S: ReverseState, board: Board): CostSlot[] => slotsOf(S, board, build(S, board, 0));

/** ของชุดใหม่ที่จะเขียนลงกระดาน · made = ชิ้น/ตะเข็บที่ส่ง · full = อะไหล่เกินจำนวนที่กระดานรับได้กี่แถว */
export function sendPlan(S: ReverseState, board: Board, picks: Picks, lang: 0 | 1 = 0): Board & { made: { pieces: ProjectPiece[]; seams: Seam[] }; full: number } {
  const x = build(S, board, lang), slots = slotsOf(S, board, x), { made } = x;
  for (const s of slots) { const q = picks[s.key]; if (s.use !== "cloth" || !q || !fitsSlot(s, q)) continue; for (const p of made.pieces) if (p.pid.startsWith(RV) && x.lin(p) === (s.key === "lining") && !p.mats?.length) p.mats = [{ id: q.id, name: q.name, ...(q.group ? { group: q.group } : {}) }]; }
  const mine: ProjectTrim[] = [], others = board.trims.filter((t) => !t.id.startsWith("rv_"));
  for (const s of slots) {
    if (s.use !== "trim" || (s.link && others.some((t) => same(t, s.link!)))) continue; const was = board.trims.find((t) => t.id === idOf(s.key)), q = picks[s.key];
    const mat = was?.mat ?? (q && fitsSlot(s, q) ? { id: q.id, name: q.name, mode: trimModeOf(q.calc)! } : null); if (!mat) continue;
    mine.push({ id: idOf(s.key), name: was?.name ?? s.name[lang].slice(0, 60), mat, qty: s.qty, ...(s.link ?? (mat.mode === "length" && s.len ? { len: s.len } : {})) });
  }
  const all = [...others, ...mine], trims = cleanTrims(all);
  return { ...mergeReverse(board, made), trims, made, full: Math.max(0, all.length - MAX_TRIMS) };
}
/** ต้นทุนโดยประมาณต่อใบของแต่ละช่อง (สูตรเดียวกับหน้าตีราคา) — null = ยังไม่มีราคา */
export function slotCosts(S: ReverseState, board: Board, picks: Picks, items: Map<string, CostItemLike>, basis: "box" | "area" = "box"): Record<string, number | null> {
  const x = build(S, board, 0), slots = slotsOf(S, board, x), plan = sendPlan(S, board, picks), out: Record<string, number | null> = {};
  for (const s of slots) {
    if (s.use === "cloth") { const ps = plan.pieces.filter((p) => p.pid.startsWith(RV) && x.lin(p) === (s.key === "lining") && p.mats?.length), l = planCostingSend(ps, basis, [], null, items).inserts; out[s.key] = l.length && l.every((q) => q.amount != null) ? l.reduce((a, q) => a + q.amount!, 0) : null; continue; }
    const t = plan.trims.find((q) => q.id === idOf(s.key)) ?? (s.link ? plan.trims.find((q) => same(q, s.link!)) : undefined), l = t ? planTrimsSend(trimRows([t], plan.pieces, plan.seams), [], null, items, "-", 0).lines : []; out[s.key] = l.length && l[0].amount != null ? l[0].amount : null;
  }
  return out;
}
