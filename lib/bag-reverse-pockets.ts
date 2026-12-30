/**
 * 👝 ช่องที่ผู้ใช้เพิ่มเองในงานแกะแพทเทิร์น (ช่องซิป · ช่องแปะ · ช่องบัตร) — ใช้ได้กับทุกทรง (สูตรบริสุทธิ์)
 *   withPockets(model) = ห่อสูตรของทรงใดก็ได้ แล้วเพิ่มชิ้น ขอบ ตะเข็บ จุดลาก และของที่ต้องเบิกของช่องให้
 *   pocketPieces = แปลงเป็นชิ้น + ตะเข็บของกระดาน โดยใช้กติกาช่องกลาง pocketPlan (lib/pattern-lining)
 *   ตำแหน่งเก็บเป็นส่วนของชิ้นที่ติด → ขยายกระเป๋าแล้วช่องอยู่ที่เดิมตามสัดส่วน · กว้างเกินชิ้น = หดให้พอดีเอง
 */
import { ZIP_BAG_MARGIN, POCKET_HEM, pocketPlan } from "@/lib/pattern-lining";
import type { ProjectPiece } from "@/lib/pattern-project";
import type { Seam } from "@/lib/pattern-seams";
import type { Pt } from "@/lib/pattern-shape";
import { zipName } from "@/lib/bag-reverse-look";
import { PULL_KIND, RV, ZIP_KIND, areaText, box, clamp, f1, halfAt, n3, type BagModel, type BagSeam, type EdgeKey, type Handle, type L2, type Mark, type PartId, type PieceDraw, type PieceId, type PlateId, type ReverseState } from "@/lib/bag-reverse";
import { MAX_POCKETS, POCKET_NAME, SHAPES, pocketEdge, pocketId, type Pocket, type PocketKind } from "@/lib/bag-reverse-kinds";

/** สูงของช่องซิปสำเร็จ (ซม.) และระยะที่ช่องบัตรแต่ละชั้นเหลื่อมกัน */
export const SLOT_H = 1.3, CARD_STEP = 1.1;
/** ช่องที่คิดตำแหน่งแล้ว: cx,cy = จุดกลางบนชิ้นที่ติด (ซม. · พิกัดของชิ้นนั้น) · bagH = ลึกของถุงช่องซิป */
export type PocketBox = Pocket & { id: PieceId; cx: number; cy: number; bagH: number; pw: number; ph: number };
export const isPocket = (id: PartId | null): boolean => !!id && /^Q\d$/.test(id);
export const pocketOf = (S: ReverseState, id: PartId | null): Pocket | undefined => (isPocket(id) ? S.pk.find((p) => p.k === Number(id!.slice(1))) : undefined);

/** คิดตำแหน่งจริงของช่อง ไม่ให้เลยขอบชิ้น (แผ่นในกระเป๋าสตางค์: ไม่ข้ามแนวพับกลาง) */
export function placePocket(m: BagModel, p: Pocket): PocketBox {
  const s = m.plate(p.on as PlateId), H = m.piece(p.on).h, split = p.on === "IN", span = split ? s.wb / 2 : Math.min(s.wt, s.wb), w = Math.min(p.w, Math.max(2, span - 0.8)), slot = p.kind === "zip" ? SLOT_H : Math.min(p.h, Math.max(1.5, H - 1));
  const cy = clamp(p.y * s.h, slot / 2 + 0.4, Math.max(slot / 2 + 0.4, H - slot / 2 - 0.4)), room = Math.max(0, Math.min(halfAt(s, cy - slot / 2), halfAt(s, cy + slot / 2)) - w / 2 - 0.3);
  const cx = split ? (p.x < 0 ? -1 : 1) * clamp(Math.abs(p.x) * s.wb, w / 2 + 0.3, Math.max(w / 2 + 0.3, s.wb / 2 - w / 2 - 0.3)) : clamp(p.x * s.wb, -room, room);
  return { ...p, id: pocketId(p.k), w, h: slot, cx, cy, bagH: p.h, pw: p.kind === "zip" ? w + 2 * ZIP_BAG_MARGIN : w, ph: p.kind === "zip" ? 2 * p.h : slot };
}
/** เพิ่มช่องใหม่ (คืนรหัสชิ้น · null = เต็ม) */
export function addPocket(S: ReverseState, kind: PocketKind): PieceId | null {
  if (S.pk.length >= MAX_POCKETS) return null;
  let k = 1; while (S.pk.some((p) => p.k === k)) k++;
  const wallet = S.shape === "wallet", W = S.P.W, on: PieceId = wallet ? "IN" : kind === "card" && !S.off.lin ? "LB" : kind === "zip" ? "B" : "F";
  S.pk.push({ k, kind, on, x: wallet ? 0.25 : 0, y: kind === "zip" ? 0.72 : 0.42, w: r1(kind === "card" ? Math.min(9.6, W - 1.4) : W * 0.6), h: r1(kind === "card" ? 5.6 : S.P.H * (kind === "zip" ? 0.45 : 0.35)), n: kind === "card" ? 2 : 1 });
  return pocketId(k);
}
const r1 = (v: number) => Math.round(v * 10) / 10;
export function removePocket(S: ReverseState, k: number) { S.pk = S.pk.filter((p) => p.k !== k); for (const key of [`pk${k}`, `pk${k}b`]) { delete S.cut[key]; delete S.ok[key]; } }

export type PocketModel = BagModel & { pockets: () => PocketBox[] };
export function withPockets(b: BagModel): PocketModel {
  const S = () => b.get(), find = (id: PartId) => { const p = pocketOf(S(), id); return p ? placePocket(m, p) : null; };
  const live = (p: Pocket) => SHAPES[b.shape].hosts.includes(p.on) && b.shown(p.on);
  const pockets = () => S().pk.filter(live).map((p) => placePocket(m, p)), allowOf = (p: Pocket) => S().cut[`pk${p.k}`] ?? (p.kind === "card" ? 0.5 : 1);
  const numbered = (p: Pocket): L2 => { const twin = S().pk.filter((q) => q.kind === p.kind); return twin.length < 2 ? POCKET_NAME[p.kind] : [`${POCKET_NAME[p.kind][0]} ${twin.indexOf(twin.find((q) => q.k === p.k)!) + 1}`, `${POCKET_NAME[p.kind][1]} ${twin.indexOf(twin.find((q) => q.k === p.k)!) + 1}`]; };
  const lin = (p: Pocket) => p.kind === "zip" || (b.isLin(p.on) && p.on !== "IN");
  const m: PocketModel = {
    ...b, pockets,
    ids: () => [...b.ids(), ...pockets().map((p) => p.id)],
    shown: (id) => { const p = pocketOf(S(), id); return isPocket(id) ? !!p && live(p) : b.shown(id); },
    name: (id) => { const p = pocketOf(S(), id); return p ? numbered(p) : b.name(id); },
    hint: (id) => { const p = pocketOf(S(), id); return p ? [`ติดบน${b.name(p.on)[0]}`, `Sits on the ${b.name(p.on)[1].toLowerCase()}`] : b.hint(id); },
    isLin: (id) => { const p = pocketOf(S(), id); return p ? lin(p) : b.isLin(id); },
    count: (id) => { const p = pocketOf(S(), id); return p ? (p.kind === "card" ? p.n : 1) : b.count(id); },
    edge(id, k): Pt[][] {
      const p = find(id);
      if (p) { const { pw: w, ph: h } = p; return k === "top" ? [[[-w / 2, h], [w / 2, h]]] : [[[-w / 2, h], [-w / 2, 0], [w / 2, 0], [w / 2, h]]]; }
      if (/^q\d$/.test(k)) {
        const q = find(pocketId(Number(k.slice(1)))); if (!q) return [[[0, 0], [1, 0]]];
        const { cx, cy, w, h } = q; return q.kind === "zip" ? [box(cx, cy, w, h)] : [[[cx - w / 2, cy + h / 2], [cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2]]];
      }
      return b.edge(id, k);
    },
    piece(id): PieceDraw {
      const p = find(id); if (!p) return b.piece(id);
      const a = allowOf(p), { pw: w, ph: h } = p, top = p.kind === "zip" ? a : POCKET_HEM;
      return { id, w, h, as: a, at: top, sew: box(0, h / 2, w, h), cut: [[-w / 2 - a, -a], [w / 2 + a, -a], [w / 2 + a, h + top], [-w / 2 - a, h + top], [-w / 2 - a, -a]],
        allow: p.kind === "zip" ? [`เผื่อ ${a} ซม. ทุกด้าน พับครึ่งเป็นถุง`, `${a} cm all round, folds in half into a bag`] : [`พับปาก ${top} · ข้างและล่าง ${a} ซม.`, `Mouth hem ${top} · sides and bottom ${a} cm`] };
    },
    marks(id): Mark[] { return [...b.marks(id), ...pockets().filter((p) => p.on === id).map((p): Mark => ({ pts: m.edge(id, pocketEdge(p.k))[0], as: p.kind === "zip" ? "zip" : "line" }))]; },
    handles(id): Handle[] { const p = find(id); return p ? [{ k: "mv", name: ["ตำแหน่งช่อง", "Pocket position"], p: [p.cx, p.cy], ax: null, f: 1, get: () => 0, on: p.on }] : b.handles(id); },
    move(id, k, dx, dy, from) {
      const q = pocketOf(from, id), cur = pocketOf(S(), id); if (!q || !cur) { b.move(id, k, dx, dy, from); return; }
      const s = b.plate(cur.on as PlateId); cur.x = clamp(Math.round((q.x + dx / s.wb) * 1000) / 1000, -0.5, 0.5); cur.y = clamp(Math.round((q.y + dy / s.h) * 1000) / 1000, 0, 1);
    },
    anchor: (id) => { const p = find(id); return p ? [0, p.ph * (p.kind === "zip" ? 0.85 : 0.5)] : b.anchor(id); },
    seams(): BagSeam[] {
      const list = b.seams(), M: L2 = ["จักรเข็มเดี่ยว", "Single-needle lockstitch"], add: BagSeam[] = [];
      for (const p of pockets()) {
        const a = allowOf(p), t = numbered(p), e = pocketEdge(p.k), key = `pk${p.k}`, on = b.name(p.on), out = b.isLin(p.on) && p.on !== "IN" ? "lin" : "out";
        if (p.kind === "zip") add.push(
          { key, title: t, type: "win", colors: [out, "zip"], name: ["เจาะช่อง พับขอบ เดินเส้นกรอบ", "Cut slot, fold edges, frame stitch"], edges: { [p.on]: e } as BagSeam["edges"], ids: [p.on, p.id], how: [`กรีดช่องบน${on[0]} พับขอบเข้าหลัง วางซิปข้างหลัง แล้วเดินเส้นรอบช่อง`, `Slit the ${on[1].toLowerCase()}, fold the edges back, lay the zip behind and stitch round the slot`], cut: [`ช่องสำเร็จ ${f1(p.w)} × ${SLOT_H} ซม. เหลือขอบไว้พับ 0.6 ซม.`, `Finished slot ${f1(p.w)} × ${SLOT_H} cm, leave 0.6 cm to fold`], machine: [`${M[0]} ตีนผีซิป`, `${M[1]}, zip foot`], why: ["ทำตอนผ้ายังแบน พับขอบก่อนเย็บ ริมจะไม่ลุ่ย", "Done while flat; folding first stops fraying"], seen: true },
          { key: `${key}b`, title: [`ถุงของ${t[0]}`, `${t[1]} bag`], type: "turn", colors: ["lin", "zip"], name: ["เย็บประกบ", "Plain seam"], edges: { [p.id]: "top", [p.on]: e } as BagSeam["edges"], ids: [p.id], how: ["เย็บปากถุงติดเทปซิปด้านหลัง พับครึ่ง แล้วเย็บปิดข้าง", "Stitch the bag mouth to the zip tape, fold in half, close the sides"], cut: [`เผื่อเย็บ ${a} ซม. ทุกด้าน`, `${a} cm allowance all round`], machine: M, why: ["กั้นของในช่องไม่ให้ตกไปช่องใหญ่", "Keeps things out of the main space"], seen: false });
        else add.push({ key, title: t, type: "lap", colors: [p.on === "IN" || !b.isLin(p.on) ? "out" : "lin", p.on === "IN" ? "lin" : out], name: ["เย็บทาบ", "Lapped"], edges: { [p.id]: "side", [p.on]: e } as BagSeam["edges"], ids: [p.id, p.on], allow: a,
          how: p.kind === "card" ? [`พับปากทุกชั้น เย็บก้นช่องทีละชั้นจากบนลงล่าง เหลื่อมกัน ${CARD_STEP} ซม. แล้วเย็บข้างรวบทุกชั้นติด${on[0]}`, `Hem each mouth, stitch each slot's bottom from the top down, ${CARD_STEP} cm apart, then the sides through all layers to the ${on[1].toLowerCase()}`] : [`พับปากแล้วเดินเส้น พับริมสามด้านเข้าใน วางทาบบน${on[0]} เย็บซ้าย ล่าง ขวา ย้ำหัวท้าย`, `Hem the mouth, fold in the other three sides, lay on the ${on[1].toLowerCase()} and stitch left, bottom, right; backstitch both ends`],
          cut: [`พับปาก ${POCKET_HEM} ซม. · อีก 3 ด้าน ${a} ซม.${p.kind === "card" ? ` · ตัด ${p.n} ชิ้น` : ""}`, `Mouth hem ${POCKET_HEM} cm · other 3 sides ${a} cm${p.kind === "card" ? ` · cut ${p.n}` : ""}`], machine: M, why: ["ทำตอนผ้ายังแบน ประกอบแล้วจะเข้าจักรยาก", "Done while the cloth is flat; it is hard to reach later"], seen: !b.isLin(p.on) || p.on === "IN" });
      }
      const n = list.findIndex((s) => s.key !== "label"), at = n < 0 ? list.length : n; return [...list.slice(0, at), ...add, ...list.slice(at)];
    },
    supplies() {
      const list = b.supplies(), ps = pockets(); if (!ps.length) return list;
      const ids = m.ids().filter((i) => i !== "BN"), o = list.map((s) => (s.slot === "outer" ? { ...s, amount: areaText(m, ids.filter((i) => !m.isLin(i))) } : s.slot === "lining" ? { ...s, amount: areaText(m, ids.filter((i) => m.isLin(i))) } : s));
      if (!o.some((s) => s.slot === "lining") && ids.some((i) => m.isLin(i))) o.splice(1, 0, { slot: "lining", name: ["ผ้าซับใน", "Lining cloth"], amount: areaText(m, ids.filter((i) => m.isLin(i))) });
      const zips = ps.filter((p) => p.kind === "zip"), cm = zips.reduce((q, p) => q + p.w + 1, 0);
      if (zips.length) { const z = o.find((s) => s.slot === "zip"); if (z) z.amount = [`${z.amount[0]} + ช่องเพิ่ม ${f1(cm)} ซม.`, `${z.amount[1]} + pockets ${f1(cm)} cm`]; else o.push({ slot: "zip", name: zipName(S()), amount: [`${f1(cm)} ซม.`, `${f1(cm)} cm`] }); const p = o.find((s) => s.slot === "pull"), n = zips.length + (p ? 1 : 0); if (p) p.amount = [`${n} ชุด`, `${n} sets`]; else o.splice(o.findIndex((s) => s.slot === "zip") + 1, 0, { slot: "pull", name: PULL_KIND[S().hw.pull], amount: [`${n} ชุด`, `${n} set${n > 1 ? "s" : ""}`] }); }
      return o;
    },
    rows() {
      const o = b.rows(), z = S().pk.some((p) => p.kind === "zip"), row = o.find((r) => r.slot === "zip");
      if (z && row?.gone) delete row.gone; else if (z && !row) o.unshift({ slot: "zip", title: ["ซิป", "Zip"], kinds: ZIP_KIND });
      const pull = o.find((r) => r.slot === "pull"); if (z && pull?.gone) delete pull.gone; else if (z && !pull) o.splice(o.findIndex((r) => r.slot === "zip") + 1, 0, { slot: "pull", title: ["ตัวดึงซิป", "Zip pull"], kinds: PULL_KIND });
      if (!o.some((r) => r.slot === "lining") && m.ids().some((i) => m.isLin(i))) o.push({ slot: "lining", title: ["ผ้าซับใน", "Lining cloth"] });
      return o;
    },
  };
  return m;
}
/** จุดบนชิ้นช่อง → จุดบนกระเป๋า (map3 = ตัวแปลงของชิ้นที่ติด) */
export function pocketSpot(m: BagModel, map3: (id: PieceId, x: number, y: number, off?: number) => number[], id: PieceId, x: number, y: number, off = 0): number[] {
  const p = pocketOf(m.get(), id); if (!p) return map3("F", 0, 1, off);
  const b = placePocket(m, p), dir = m.isLin(p.on) && p.on !== "IN" ? -1 : 1;
  return b.kind === "zip" ? map3(p.on, b.cx + x, Math.max(0.2, b.cy - (b.ph - y) / 2), -dir * 0.3) : map3(p.on, b.cx + x, b.cy - b.h / 2 + y, dir * (0.25 + off));
}
/** ชิ้น + ตะเข็บของช่อง สำหรับกระดาน — แก้ pieces ที่ส่งมา (เพิ่มเส้นในบนชิ้นที่ติด) */
export function pocketPieces(m: PocketModel, pieces: ProjectPiece[], seams: Seam[], keep: ProjectPiece[], lang: 0 | 1) {
  const old = new Map(keep.map((p) => [p.pid, p])); let x = 0;
  const y = pieces.length ? Math.max(...pieces.map((p) => p.at[1])) + 60 : 0;
  for (const p of m.pockets()) {
    const host = pieces.find((q) => q.pid === RV + p.on); if (!host) continue;
    const X = hostX(host), top = m.piece(p.on).h - (p.cy + (p.kind === "zip" ? 0 : p.h / 2)), d = m.piece(p.id), pid = RV + p.id, prev = old.get(pid);
    const plan = pocketPlan({ x: r1(X + p.cx - p.w / 2), y: r1(top), w: r1(p.w), h: p.h }, { kind: p.kind === "zip" ? "zip" : "patch", w: p.w, depth: p.kind === "zip" ? p.bagH : p.h, top: 0 }, `q${p.k}`), line = `rv_q${p.k}`, name = m.name(p.id)[lang];
    host.inner = [...(host.inner ?? []), { ...plan.line, id: line, name }];
    pieces.push({ pid, name, count: m.count(p.id), allow: d.as, allowEdges: [d.at, d.as, d.as, d.as], ...(p.kind === "zip" ? {} : { foldEdges: [1, 0, 0, 0] }), shape: plan.piece.shape, holes: [], notches: [], grain: d.h > 3 ? [[n3(d.w / 2), n3(d.h * 0.25)], [n3(d.w / 2), n3(d.h * 0.75)]] : null, at: prev?.at ?? [n3(x), n3(y)],
      ...(prev?.mats?.length ? { mats: prev.mats } : {}), ...(plan.piece.inner ? { inner: plan.piece.inner } : {}), info: { ...(prev?.info ?? {}), role: m.isLin(p.id) ? "lining" : "part" } });
    seams.push({ id: `${RV}pk${p.k}`, a: { pid: host.pid, from: 0, count: 1, n: 1, inner: line }, b: { pid, ...plan.side }, kind: "lapped", name });
    x += d.w + 5;
  }
}
/** แกนกลางของชิ้นบนกระดาน (พิกัดชิ้นของกระดานเริ่มที่ซ้ายสุด) */
function hostX(host: ProjectPiece): number {
  const g = host.shape; if (g.k === "path") { const v = g.nodes.map((q) => q.x); return (Math.min(...v) + Math.max(...v)) / 2; }
  return g.k === "rect" ? g.x + g.w / 2 : 0;
}

/* ── คำสั่งของช่อง (ปุ่มในแผงและเมนูคลิกขวาใช้ชุดเดียวกัน) ── */
const wipe = (S: ReverseState, k: number) => { for (const c of [`pk${k}`, `pk${k}b`]) { delete S.cut[c]; delete S.ok[c]; } };
export function setPocketKind(S: ReverseState, k: number, kind: PocketKind) { const q = S.pk.find((p) => p.k === k); if (!q || q.kind === kind) return; q.kind = kind; q.n = kind === "card" ? Math.max(2, q.n) : 1; wipe(S, k); }
export function setPocketHost(S: ReverseState, k: number, on: PieceId) { const q = S.pk.find((p) => p.k === k); if (!q || q.on === on) return; q.on = on; delete S.ok[`pk${k}`]; }
/** วางกลางความกว้าง (แผ่นในกระเป๋าสตางค์ = กลางครึ่งที่อยู่) */
export function centrePocket(S: ReverseState, k: number) { const q = S.pk.find((p) => p.k === k); if (q) q.x = q.on === "IN" ? (q.x < 0 ? -0.25 : 0.25) : 0; }
/** ทำซ้ำช่อง: ขนาดและชิ้นเดิม เลื่อนให้เห็นว่าเป็นอีกช่อง (คืนรหัสชิ้น · null = เต็ม) */
export function duplicatePocket(S: ReverseState, k: number): PieceId | null {
  const q = S.pk.find((p) => p.k === k), id = q ? addPocket(S, q.kind) : null; if (!q || !id) return null;
  const n = S.pk[S.pk.length - 1], cut = S.cut[`pk${k}`]; Object.assign(n, { ...q, k: n.k, ...(q.on === "IN" ? { x: -q.x || 0.25 } : { y: clamp(Math.round((q.y + (q.y > 0.5 ? -0.2 : 0.2)) * 1000) / 1000, 0, 1) }) }); if (cut != null) S.cut[`pk${n.k}`] = cut;
  return id;
}
/** เพิ่มช่องตรงจุดที่ชี้บนชิ้น (พิกัดชิ้น ซม.) */
export function addPocketAt(S: ReverseState, m: BagModel, kind: PocketKind, on: PieceId, p: Pt): PieceId | null {
  const s = m.plate(on as PlateId), id = addPocket(S, kind); if (!id) return null;
  Object.assign(S.pk[S.pk.length - 1], { on, x: clamp(Math.round((p[0] / s.wb) * 1000) / 1000, -0.5, 0.5), y: clamp(Math.round((p[1] / s.h) * 1000) / 1000, 0, 1) }); return id;
}
/** เอาช่องที่ลบกลับมา พร้อมค่าเผื่อและการยืนยันเดิม */
export function restorePocket(S: ReverseState, old: Pocket, was: Pick<ReverseState, "cut" | "ok">) {
  if (S.pk.length >= MAX_POCKETS || S.pk.some((q) => q.k === old.k)) return;
  S.pk.push({ ...old }); S.pk.sort((a, b) => a.k - b.k); for (const c of [`pk${old.k}`, `pk${old.k}b`]) { if (was.cut[c] != null) S.cut[c] = was.cut[c]; if (was.ok[c]) S.ok[c] = was.ok[c]; }
}
