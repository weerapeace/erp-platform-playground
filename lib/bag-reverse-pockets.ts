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
import { isBought, twoHeads } from "@/lib/bag-reverse-library";
import { PULL_KIND, RV, ZIP_KIND, areaText, box, clamp, f1, halfAt, n3, pullSupply, type BagModel, type BagSeam, type EdgeKey, type Handle, type L2, type Mark, type PartId, type PieceDraw, type PieceId, type PlateId, type ReverseState } from "@/lib/bag-reverse";
import { COUNTED, MAX_POCKETS, POCKET_LIM, POCKET_NAME, SHAPES, flapId, pocketEdge, pocketId, type Pocket, type PocketKind } from "@/lib/bag-reverse-kinds";

/** สูงของช่องซิปสำเร็จ (ซม.) และระยะที่ช่องบัตรแต่ละชั้นเหลื่อมกัน */
export const SLOT_H = 1.3, CARD_STEP = 1.1;
/** ช่องยางยืด: ตัดกว้างกว่าช่องสำเร็จกี่เท่า · ฝาเกินช่องกี่ ซม. และเย็บเหนือปากช่องเท่าไร */
export const GATHER = 1.35, FLAP_OVER = 0.4, FLAP_UP = 0.6;
export const flapDrop = (h: number) => r1(clamp(h * 0.42, 2.5, 9));
export const isFlapPiece = (id: PartId | null): boolean => !!id && /^W\d$/.test(id);
/** ช่องที่คิดตำแหน่งแล้ว: cx,cy = จุดกลางบนชิ้นที่ติด (ซม. · พิกัดของชิ้นนั้น) · bagH = ลึกของถุงช่องซิป */
export type PocketBox = Pocket & { id: PieceId; cx: number; cy: number; bagH: number; pw: number; ph: number };
export const isPocket = (id: PartId | null): boolean => !!id && /^[QW]\d$/.test(id);
export const pocketOf = (S: ReverseState, id: PartId | null): Pocket | undefined => (isPocket(id) ? S.pk.find((p) => p.k === Number(id!.slice(1))) : undefined);

/** คิดตำแหน่งจริงของช่อง ไม่ให้เลยขอบชิ้น (แผ่นในกระเป๋าสตางค์: ไม่ข้ามแนวพับกลาง) */
export function placePocket(m: BagModel, p: Pocket): PocketBox {
  const s = m.plate(p.on as PlateId), H = m.piece(p.on).h, split = p.on === "IN", span = split ? s.wb / 2 : Math.min(s.wt, s.wb), w = Math.min(p.w, Math.max(2, span - 0.8)), slot = p.kind === "zip" ? SLOT_H : Math.min(p.h, Math.max(1.5, H - 1));
  const top = p.kind === "flap" ? FLAP_UP + 0.4 : 0.4, cy = clamp(p.y * s.h, slot / 2 + 0.4, Math.max(slot / 2 + 0.4, H - slot / 2 - top)), room = Math.max(0, Math.min(halfAt(s, cy - slot / 2), halfAt(s, cy + slot / 2)) - w / 2 - 0.3);
  const cx = split ? (p.x < 0 ? -1 : 1) * clamp(Math.abs(p.x) * s.wb, w / 2 + 0.3, Math.max(w / 2 + 0.3, s.wb / 2 - w / 2 - 0.3)) : clamp(p.x * s.wb, -room, room);
  return { ...p, id: pocketId(p.k), w, h: slot, cx, cy, bagH: p.h, pw: p.kind === "zip" ? w + 2 * ZIP_BAG_MARGIN : p.kind === "elastic" ? r1(w * GATHER) : w, ph: p.kind === "zip" ? 2 * p.h : slot };
}
/** เพิ่มช่องใหม่ (คืนรหัสชิ้น · null = เต็ม) */
export function addPocket(S: ReverseState, kind: PocketKind): PieceId | null {
  if (S.pk.length >= MAX_POCKETS) return null;
  let k = 1; while (S.pk.some((p) => p.k === k)) k++;
  const wallet = S.shape === "wallet", W = S.P.W, on: PieceId = wallet ? "IN" : (kind === "card" || kind === "pen" || kind === "pad") && !S.off.lin ? "LB" : kind === "zip" ? "B" : "F";
  S.pk.push({ k, kind, on, x: wallet ? 0.25 : 0, y: kind === "zip" ? 0.72 : 0.42, w: r1(kind === "card" ? Math.min(9.6, W - 1.4) : W * 0.6), h: r1(kind === "card" ? 5.6 : S.P.H * (kind === "zip" ? 0.45 : 0.35)), n: kind === "card" ? 2 : kind === "pen" ? 3 : 1 });
  return pocketId(k);
}
const r1 = (v: number) => Math.round(v * 10) / 10;
export function removePocket(S: ReverseState, k: number) { S.pk = S.pk.filter((p) => p.k !== k); for (const key of [`pk${k}`, `pk${k}b`, `pk${k}f`]) { delete S.cut[key]; delete S.ok[key]; } }

export type PocketModel = BagModel & { pockets: () => PocketBox[] };
export function withPockets(b: BagModel): PocketModel {
  const S = () => b.get(), find = (id: PartId) => { const p = pocketOf(S(), id); return p ? placePocket(m, p) : null; };
  const live = (p: Pocket) => SHAPES[b.shape].hosts.includes(p.on) && b.shown(p.on);
  const pockets = () => S().pk.filter(live).map((p) => placePocket(m, p)), allowOf = (p: Pocket) => S().cut[`pk${p.k}`] ?? (p.kind === "card" ? 0.5 : 1);
  const numbered = (p: Pocket): L2 => { const twin = S().pk.filter((q) => q.kind === p.kind); return twin.length < 2 ? POCKET_NAME[p.kind] : [`${POCKET_NAME[p.kind][0]} ${twin.indexOf(twin.find((q) => q.k === p.k)!) + 1}`, `${POCKET_NAME[p.kind][1]} ${twin.indexOf(twin.find((q) => q.k === p.k)!) + 1}`]; };
  const lin = (p: Pocket) => p.kind === "zip" || (b.isLin(p.on) && p.on !== "IN");
  const m: PocketModel = {
    ...b, pockets,
    ids: () => [...b.ids(), ...pockets().flatMap((p) => (p.kind === "flap" ? [p.id, flapId(p.k)] : [p.id]))],
    shown: (id) => { const p = pocketOf(S(), id); return isPocket(id) ? !!p && live(p) && (!isFlapPiece(id) || p.kind === "flap") : b.shown(id); },
    name: (id) => { const p = pocketOf(S(), id); return p ? (isFlapPiece(id) ? [`ฝาของ${numbered(p)[0]}`, `${numbered(p)[1]} flap`] : numbered(p)) : b.name(id); },
    hint: (id) => { const p = pocketOf(S(), id); return p ? [`ติดบน${b.name(p.on)[0]}`, `Sits on the ${b.name(p.on)[1].toLowerCase()}`] : b.hint(id); },
    isLin: (id) => { const p = pocketOf(S(), id); return p ? lin(p) : b.isLin(id); },
    count: (id) => { const p = pocketOf(S(), id); return p ? (p.kind === "card" ? p.n : isFlapPiece(id) || p.kind === "pad" ? 2 : 1) : b.count(id); },
    edge(id, k): Pt[][] {
      const p = find(id);
      if (p && isFlapPiece(id)) { const w = p.w + FLAP_OVER, h = flapDrop(p.h); return [[[-w / 2, h], [w / 2, h]]]; }
      if (p) { const { pw: w, ph: h } = p; return k === "top" ? [[[-w / 2, h], [w / 2, h]]] : [[[-w / 2, h], [-w / 2, 0], [w / 2, 0], [w / 2, h]]]; }
      if (/^q\d+$/.test(k)) {
        const num = Number(k.slice(1)), q = find(pocketId(num % 10)); if (q && num > 10) { const y = q.cy + q.h / 2 + FLAP_UP, w = (q.w + FLAP_OVER) / 2; return [[[q.cx - w, y], [q.cx + w, y]]]; }
        if (!q) return [[[0, 0], [1, 0]]];
        const { cx, cy, w, h } = q; return q.kind === "zip" ? [box(cx, cy, w, h)] : [[[cx - w / 2, cy + h / 2], [cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2]]];
      }
      return b.edge(id, k);
    },
    piece(id): PieceDraw {
      const p = find(id); if (!p) return b.piece(id);
      if (isFlapPiece(id)) { const w = r1(p.w + FLAP_OVER), h = flapDrop(p.h), a = S().cut[`pk${p.k}f`] ?? 1; return { id, w, h, as: a, at: a, sew: box(0, h / 2, w, h), cut: box(0, h / 2, w + 2 * a, h + 2 * a), allow: [`เผื่อ ${a} ซม. ทุกด้าน ตัด 2 ชิ้นประกบกลับด้าน`, `${a} cm all round; cut 2, sew and turn`] }; }
      const a = allowOf(p), { pw: w, ph: h } = p, top = p.kind === "zip" ? a : POCKET_HEM;
      return { id, w, h, as: a, at: top, sew: box(0, h / 2, w, h), cut: [[-w / 2 - a, -a], [w / 2 + a, -a], [w / 2 + a, h + top], [-w / 2 - a, h + top], [-w / 2 - a, -a]],
        allow: p.kind === "zip" ? [`เผื่อ ${a} ซม. ทุกด้าน พับครึ่งเป็นถุง`, `${a} cm all round, folds in half into a bag`] : [`พับปาก ${top} · ข้างและล่าง ${a} ซม.`, `Mouth hem ${top} · sides and bottom ${a} cm`] };
    },
    marks(id): Mark[] { const own = isFlapPiece(id) ? null : find(id), split: Mark[] = own?.kind === "pen" ? Array.from({ length: own.n - 1 }, (_, i) => { const x = ((i + 1) / own.n - 0.5) * own.pw; return { pts: [[x, 0], [x, own.ph]] as Pt[], as: "line" as const }; }) : []; return [...b.marks(id), ...split, ...pockets().filter((p) => p.on === id).flatMap((p): Mark[] => [{ pts: m.edge(id, pocketEdge(p.k))[0], as: p.kind === "zip" ? "zip" : "line" }, ...(p.kind === "flap" ? [{ pts: m.edge(id, pocketEdge(p.k + 10))[0], as: "line" as const }] : [])])]; },
    handles(id): Handle[] { const p = find(id); return p ? [{ k: "mv", name: ["ตำแหน่งช่อง", "Pocket position"], p: [p.cx, p.cy], ax: null, f: 1, get: () => 0, on: p.on }] : b.handles(id); },
    move(id, k, dx, dy, from) {
      const q = pocketOf(from, id), cur = pocketOf(S(), id); if (!q || !cur) { b.move(id, k, dx, dy, from); return; }
      const s = b.plate(cur.on as PlateId); cur.x = clamp(Math.round((q.x + dx / s.wb) * 1000) / 1000, -0.5, 0.5); cur.y = clamp(Math.round((q.y + dy / s.h) * 1000) / 1000, 0, 1);
    },
    anchor: (id) => { const p = find(id); return p ? [0, isFlapPiece(id) ? flapDrop(p.h) * 0.4 : p.ph * (p.kind === "zip" ? 0.85 : 0.5)] : b.anchor(id); },
    seams(): BagSeam[] {
      const list = b.seams(), M: L2 = ["จักรเข็มเดี่ยว", "Single-needle lockstitch"], add: BagSeam[] = [];
      for (const p of pockets()) {
        const a = allowOf(p), t = numbered(p), e = pocketEdge(p.k), key = `pk${p.k}`, on = b.name(p.on), out = b.isLin(p.on) && p.on !== "IN" ? "lin" : "out";
        if (p.kind === "zip") add.push(
          { key, title: t, type: "win", colors: [out, "zip"], name: ["เจาะช่อง พับขอบ เดินเส้นกรอบ", "Cut slot, fold edges, frame stitch"], edges: { [p.on]: e } as BagSeam["edges"], ids: [p.on, p.id], how: [`กรีดช่องบน${on[0]} พับขอบเข้าหลัง วางซิปข้างหลัง แล้วเดินเส้นรอบช่อง`, `Slit the ${on[1].toLowerCase()}, fold the edges back, lay the zip behind and stitch round the slot`], cut: [`ช่องสำเร็จ ${f1(p.w)} × ${SLOT_H} ซม. เหลือขอบไว้พับ 0.6 ซม.`, `Finished slot ${f1(p.w)} × ${SLOT_H} cm, leave 0.6 cm to fold`], machine: [`${M[0]} ตีนผีซิป`, `${M[1]}, zip foot`], why: ["ทำตอนผ้ายังแบน พับขอบก่อนเย็บ ริมจะไม่ลุ่ย", "Done while flat; folding first stops fraying"], seen: true },
          { key: `${key}b`, title: [`ถุงของ${t[0]}`, `${t[1]} bag`], type: "turn", colors: ["lin", "zip"], name: ["เย็บประกบ", "Plain seam"], edges: { [p.id]: "top", [p.on]: e } as BagSeam["edges"], ids: [p.id], how: ["เย็บปากถุงติดเทปซิปด้านหลัง พับครึ่ง แล้วเย็บปิดข้าง", "Stitch the bag mouth to the zip tape, fold in half, close the sides"], cut: [`เผื่อเย็บ ${a} ซม. ทุกด้าน`, `${a} cm allowance all round`], machine: M, why: ["กั้นของในช่องไม่ให้ตกไปช่องใหญ่", "Keeps things out of the main space"], seen: false });
        else { const w = sewWords(p, on); add.push({ key, title: t, type: "lap", colors: [p.on === "IN" || !b.isLin(p.on) ? "out" : "lin", p.on === "IN" ? "lin" : out], name: ["เย็บทาบ", "Lapped"], edges: { [p.id]: "side", [p.on]: e } as BagSeam["edges"], ids: [p.id, p.on], allow: a,
          how: p.kind === "card" ? [`พับปากทุกชั้น เย็บก้นช่องทีละชั้นจากบนลงล่าง เหลื่อมกัน ${CARD_STEP} ซม. แล้วเย็บข้างรวบทุกชั้นติด${on[0]}`, `Hem each mouth, stitch each slot's bottom from the top down, ${CARD_STEP} cm apart, then the sides through all layers to the ${on[1].toLowerCase()}`] : w.how,
          cut: [`พับปาก ${POCKET_HEM} ซม. · อีก 3 ด้าน ${a} ซม.${p.kind === "card" ? ` · ตัด ${p.n} ชิ้น` : ""}${w.need[0]}`, `Mouth hem ${POCKET_HEM} cm · other 3 sides ${a} cm${p.kind === "card" ? ` · cut ${p.n}` : ""}${w.need[1]}`], machine: M, why: ["ทำตอนผ้ายังแบน ประกอบแล้วจะเข้าจักรยาก", "Done while the cloth is flat; it is hard to reach later"], seen: !b.isLin(p.on) || p.on === "IN" });
          if (p.kind === "flap") add.push({ key: `${key}f`, title: [`ฝาของ${t[0]}`, `${t[1]} flap`], type: "lap", colors: [p.on === "IN" || !b.isLin(p.on) ? "out" : "lin", out], name: ["เย็บทาบ", "Lapped"], edges: { [flapId(p.k)]: "top", [p.on]: pocketEdge(p.k + 10) } as BagSeam["edges"], ids: [flapId(p.k), p.on],
            how: [`ประกบฝา 2 ชิ้น เย็บข้างและล่าง กลับด้าน เดินเส้นริม แล้ววางหัวกลับเหนือปากช่อง ${FLAP_UP} ซม. เย็บ พับลง เย็บทับอีกเส้น`, `Sew 2 flap pieces round the sides and bottom, turn, topstitch. Lay it upside down ${FLAP_UP} cm above the mouth, stitch, fold down, stitch again`],
            cut: [`เผื่อ ${S().cut[`pk${p.k}f`] ?? 1} ซม. ทุกด้าน · ฝากว้างกว่าช่อง ${FLAP_OVER} ซม.`, `${S().cut[`pk${p.k}f`] ?? 1} cm all round · flap ${FLAP_OVER} cm wider than the pocket`], machine: M, why: ["เย็บสองเส้น ซ่อนริมดิบไว้ใต้ฝา", "Two rows hide the raw edge under the flap"], seen: !b.isLin(p.on) || p.on === "IN" }); }
      }
      const n = list.findIndex((s) => s.key !== "label"), at = n < 0 ? list.length : n; return [...list.slice(0, at), ...add, ...list.slice(at)];
    },
    supplies() {
      const list = b.supplies(), ps = pockets(); if (!ps.length) return list;
      const ids = m.ids().filter((i) => i !== "BN" && !isBought(m.get().hw, i)), o = list.map((s) => (s.slot === "outer" ? { ...s, amount: areaText(m, ids.filter((i) => !m.isLin(i))) } : s.slot === "lining" ? { ...s, amount: areaText(m, ids.filter((i) => m.isLin(i))) } : s));
      if (!o.some((s) => s.slot === "lining") && ids.some((i) => m.isLin(i))) o.splice(1, 0, { slot: "lining", name: ["ผ้าซับใน", "Lining cloth"], amount: areaText(m, ids.filter((i) => m.isLin(i))) });
      const zips = ps.filter((p) => p.kind === "zip"), cm = zips.reduce((q, p) => q + p.w + 1, 0);
      if (zips.length) { const z = o.find((s) => s.slot === "zip"); if (z) { z.more = cm; z.amount = [`${z.amount[0]} + ช่องเพิ่ม ${f1(cm)} ซม.`, `${z.amount[1]} + pockets ${f1(cm)} cm`]; } else o.push({ slot: "zip", name: zipName(S()), amount: [`${f1(cm)} ซม.`, `${f1(cm)} cm`], more: cm }); const p = o.find((s) => s.slot === "pull"), n = zips.length * (twoHeads(S().hw) ? 2 : 1) + (p ? p.qty ?? 1 : 0); if (p) { p.qty = n; p.amount = [`${n} ชุด`, `${n} sets`]; } else o.splice(o.findIndex((s) => s.slot === "zip") + 1, 0, { slot: "pull", name: pullSupply(S()).name, qty: n, amount: [`${n} ชุด`, `${n} set${n > 1 ? "s" : ""}`] }); }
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
/** วิธีเย็บและของที่ต้องใช้เพิ่มของช่องทาบแต่ละชนิด */
function sewWords(p: PocketBox, on: L2): { how: L2; need: L2 } {
  const lay: L2 = [`พับริมสามด้านเข้าใน วางทาบบน${on[0]} เย็บซ้าย ล่าง ขวา ย้ำหัวท้าย`, `fold in the other three sides, lay on the ${on[1].toLowerCase()} and stitch left, bottom, right; backstitch both ends`], el = f1(p.w * 0.9);
  if (p.kind === "elastic") return { how: [`พับปากเป็นปลอก ร้อยยางยืด ${el} ซม. เย็บตรึงหัวท้าย รูดก้นให้เหลือ ${f1(p.w)} ซม. แล้ว${lay[0]}`, `Hem the mouth into a tunnel, thread ${el} cm elastic, tack both ends, pleat the bottom down to ${f1(p.w)} cm, then ${lay[1]}`], need: [` · ยางยืด ${el} ซม. ผ้าตัดกว้าง ${f1(p.pw)} ซม. ก่อนเผื่อ`, ` · ${el} cm elastic, cloth ${f1(p.pw)} cm wide before allowance`] };
  if (p.kind === "mesh") return { how: [`กุ๊นปากตาข่ายด้วยเทป แล้ว${lay[0]}`, `Bind the mesh mouth with tape, then ${lay[1]}`], need: [` · ผ้าตาข่าย และเทปกุ๊น ${f1(p.w + 1)} ซม.`, ` · mesh cloth and ${f1(p.w + 1)} cm binding tape`] };
  if (p.kind === "pen") return { how: [`พับปากแล้วเดินเส้น ${lay[0]} แล้วเดินเส้นตั้งแบ่ง ${p.n} ช่อง`, `Hem the mouth, ${lay[1]}, then stitch upright lines to make ${p.n} slots`], need: [` · ช่องละ ${f1(p.w / p.n)} ซม.`, ` · each slot ${f1(p.w / p.n)} cm`] };
  if (p.kind === "pad") return { how: [`ประกบผ้า 2 ชิ้นโดยมีฟองน้ำอยู่กลาง กลับด้าน เดินเส้นปาก แล้ววางทาบบน${on[0]} เย็บซ้าย ล่าง ขวา ย้ำหัวท้าย`, `Sandwich foam between 2 cloth pieces, turn, topstitch the mouth, lay on the ${on[1].toLowerCase()} and stitch left, bottom, right; backstitch both ends`], need: [` · ตัดผ้า 2 ชิ้น ฟองน้ำ 3 มม. ${f1(p.w)} × ${f1(p.h)} ซม.`, ` · cut 2, 3 mm foam ${f1(p.w)} × ${f1(p.h)} cm`] };
  return { how: [`พับปากแล้วเดินเส้น ${lay[0]}`, `Hem the mouth, ${lay[1]}`], need: ["", ""] };
}
/** จุดบนชิ้นช่อง → จุดบนกระเป๋า (map3 = ตัวแปลงของชิ้นที่ติด) */
export function pocketSpot(m: BagModel, map3: (id: PieceId, x: number, y: number, off?: number) => number[], id: PieceId, x: number, y: number, off = 0): number[] {
  const p = pocketOf(m.get(), id); if (!p) return map3("F", 0, 1, off);
  const b = placePocket(m, p), dir = m.isLin(p.on) && p.on !== "IN" ? -1 : 1;
  if (isFlapPiece(id)) return map3(p.on, b.cx + x, b.cy + b.h / 2 + FLAP_UP - flapDrop(b.h) + y, dir * (0.75 + off));
  if (b.kind === "elastic") x *= b.w / b.pw;
  return b.kind === "zip" ? map3(p.on, b.cx + x, Math.max(0.2, b.cy - (b.ph - y) / 2), -dir * 0.3) : map3(p.on, b.cx + x, b.cy - b.h / 2 + y, dir * (0.25 + off));
}
/** ชิ้น + ตะเข็บของช่อง สำหรับกระดาน — แก้ pieces ที่ส่งมา (เพิ่มเส้นในบนชิ้นที่ติด) */
export function pocketPieces(m: PocketModel, pieces: ProjectPiece[], seams: Seam[], keep: ProjectPiece[], lang: 0 | 1) {
  const old = new Map(keep.map((p) => [p.pid, p])); let x = 0;
  const y = pieces.length ? Math.max(...pieces.map((p) => p.at[1])) + 60 : 0;
  for (const p of m.pockets()) {
    const host = pieces.find((q) => q.pid === RV + p.on); if (!host) continue;
    const X = hostX(host), top = m.piece(p.on).h - (p.cy + (p.kind === "zip" ? 0 : p.h / 2)), d = m.piece(p.id), pid = RV + p.id, prev = old.get(pid);
    const inner = (plan: { piece: { inner?: ProjectPiece["inner"] } }) => (p.kind === "pen" ? Array.from({ length: p.n - 1 }, (_, i) => { const u = r1(((i + 1) / p.n) * p.pw); return { id: `il_q${p.k}d${i}`, kind: "sew" as const, name: lang ? "Divider" : "เส้นแบ่งช่อง", pts: [[u, 0], [u, p.ph]] as Pt[] }; }) : plan.piece.inner);
    const plan = pocketPlan({ x: r1(X + p.cx - p.w / 2), y: r1(top), w: r1(p.w), h: p.h }, { kind: p.kind === "zip" ? "zip" : "patch", w: p.w, depth: p.kind === "zip" ? p.bagH : p.h, top: 0 }, `q${p.k}`), line = `rv_q${p.k}`, name = m.name(p.id)[lang];
    host.inner = [...(host.inner ?? []), { ...plan.line, id: line, name }];
    pieces.push({ pid, name, count: m.count(p.id), allow: d.as, allowEdges: [d.at, d.as, d.as, d.as], ...(p.kind === "zip" ? {} : { foldEdges: [1, 0, 0, 0] }), shape: p.kind === "elastic" ? { k: "rect", x: 0, y: 0, w: p.pw, h: p.ph } : plan.piece.shape, holes: [], notches: [], grain: d.h > 3 ? [[n3(d.w / 2), n3(d.h * 0.25)], [n3(d.w / 2), n3(d.h * 0.75)]] : null, at: prev?.at ?? [n3(x), n3(y)],
      ...(prev?.mats?.length ? { mats: prev.mats } : {}), ...(inner(plan) ? { inner: inner(plan) } : {}), info: { ...(prev?.info ?? {}), role: m.isLin(p.id) ? "lining" : "part" } });
    seams.push({ id: `${RV}pk${p.k}`, a: { pid: host.pid, from: 0, count: 1, n: 1, inner: line }, b: { pid, ...plan.side }, kind: "lapped", name });
    x += d.w + 5;
    if (p.kind === "flap") {
      const f = m.piece(flapId(p.k)), fid = RV + flapId(p.k), was = old.get(fid), fl = `rv_f${p.k}`, fy = r1(m.piece(p.on).h - (p.cy + p.h / 2 + FLAP_UP)), nm = m.name(flapId(p.k))[lang];
      host.inner = [...(host.inner ?? []), { id: fl, kind: "sew", name: nm, pts: [[r1(X + p.cx - f.w / 2), fy], [r1(X + p.cx + f.w / 2), fy]] }];
      pieces.push({ pid: fid, name: nm, count: 2, allow: f.as, shape: { k: "rect", x: 0, y: 0, w: f.w, h: f.h }, holes: [], notches: [], grain: null, at: was?.at ?? [n3(x), n3(y)], ...(was?.mats?.length ? { mats: was.mats } : {}), info: { ...(was?.info ?? {}), role: m.isLin(p.id) ? "lining" : "part" } });
      seams.push({ id: `${RV}pk${p.k}f`, a: { pid: host.pid, from: 0, count: 1, n: 1, inner: fl }, b: { pid: fid, from: 0, count: 1, n: 4 }, kind: "lapped", name: nm }); x += f.w + 5;
    }
  }
}
/** แกนกลางของชิ้นบนกระดาน (พิกัดชิ้นของกระดานเริ่มที่ซ้ายสุด) */
function hostX(host: ProjectPiece): number {
  const g = host.shape; if (g.k === "path") { const v = g.nodes.map((q) => q.x); return (Math.min(...v) + Math.max(...v)) / 2; }
  return g.k === "rect" ? g.x + g.w / 2 : 0;
}

/* ── คำสั่งของช่อง (ปุ่มในแผงและเมนูคลิกขวาใช้ชุดเดียวกัน) ── */
const wipe = (S: ReverseState, k: number) => { for (const c of [`pk${k}`, `pk${k}b`, `pk${k}f`]) { delete S.cut[c]; delete S.ok[c]; } };
export function setPocketKind(S: ReverseState, k: number, kind: PocketKind) { const q = S.pk.find((p) => p.k === k); if (!q || q.kind === kind) return; q.kind = kind; q.n = COUNTED.includes(kind) ? Math.max(2, q.n) : 1; wipe(S, k); }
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
  S.pk.push({ ...old }); S.pk.sort((a, b) => a.k - b.k); for (const c of [`pk${old.k}`, `pk${old.k}b`, `pk${old.k}f`]) { if (was.cut[c] != null) S.cut[c] = was.cut[c]; if (was.ok[c]) S.ok[c] = was.ok[c]; }
}

/* ── เพิ่มของข้างในแบบกดครั้งเดียว ── */
export type Preset = { key: string; kind: PocketKind; w: number; h: number; n?: number; icon: string; name: L2; /** ใส่ของอะไรก็ได้ → ย่อให้พอดีชิ้นได้ (ไม่ใส่ = ของขนาดตายตัว ย่อแล้วใช้ไม่ได้) */ any?: true };
/** ขนาดเผื่อหยิบง่าย: ใหญ่กว่าของจริงราว 1-2 ซม. */
export const PRESETS: Preset[] = [
  { key: "phone", kind: "pad", w: 9.5, h: 14, icon: "device-mobile", name: ["มือถือ", "Phone"] },
  { key: "cards", kind: "card", w: 9.6, h: 7, n: 3, icon: "credit-card", name: ["บัตร 3 ใบ", "3 cards"] },
  { key: "pens", kind: "pen", w: 7.5, h: 12, n: 3, icon: "pencil", name: ["ปากกา", "Pens"] },
  { key: "valuables", kind: "zip", w: 16, h: 12, any: true, icon: "lock", name: ["ของมีค่า", "Valuables"] },
  { key: "passport", kind: "patch", w: 11, h: 11, icon: "id", name: ["พาสปอร์ต", "Passport"] },
  { key: "bottle", kind: "elastic", w: 9, h: 14, icon: "flask", name: ["ขวดน้ำ", "Bottle"] },
  { key: "makeup", kind: "elastic", w: 13, h: 8, any: true, icon: "brush", name: ["เครื่องสำอาง", "Makeup"] },
  { key: "cables", kind: "mesh", w: 15, h: 10, any: true, icon: "plug", name: ["สายชาร์จ", "Cables"] },
  { key: "laptop", kind: "pad", w: 32, h: 21, icon: "device-laptop", name: ["โน้ตบุ๊ก 13\"", "13\" laptop"] },
  { key: "coins", kind: "flap", w: 9, h: 7, icon: "coin", name: ["เหรียญ", "Coins"] },
  { key: "split", kind: "pen", w: 18, h: 11, n: 2, any: true, icon: "layout-grid", name: ["กว้าง แบ่งสอง", "Wide, split in 2"] },
  { key: "open", kind: "patch", w: 16, h: 11, any: true, icon: "square", name: ["ปากเปิดกว้าง", "Wide open"] },
];
export const INSIDE_SETS: { key: string; name: L2; back: string[]; front: string[]; wallet?: true }[] = [
  { key: "basic", name: ["พื้นฐาน", "Basic"], back: ["valuables"], front: ["split"] },
  { key: "travel", name: ["เดินทาง", "Travel"], back: ["valuables"], front: ["passport", "cards"] },
  { key: "work", name: ["ทำงาน", "Work"], back: ["laptop"], front: ["pens", "phone"] },
  { key: "mom", name: ["ของเยอะ", "Lots to carry"], back: ["cables"], front: ["bottle", "makeup"] },
  { key: "slim", name: ["บัตรล้วน", "Cards only"], back: ["cards", "cards"], front: [], wallet: true },
  { key: "coin", name: ["บัตรและเหรียญ", "Cards and coins"], back: ["cards", "coins"], front: [], wallet: true },
];
/** ชุดที่เหมาะกับทรงนี้ */
export const insideSets = (m: BagModel) => INSIDE_SETS.filter((s) => !!s.wallet === (m.shape === "wallet"));
/** ของชิ้นนี้ใส่ลงไหม (ของขนาดตายตัวแคบกว่าที่ต้องใช้เกิน 1.5 ซม. = ไม่ลง) */
export function presetFits(m: BagModel, d: Preset, on: PieceId): boolean { if (d.any) return true; const s = m.plate(on as PlateId), W = on === "IN" ? s.wb / 2 : Math.min(s.wt, s.wb); return W - 1.4 >= d.w - 1.5 && m.piece(on).h - 2 >= d.h * 0.62; }
/** ชิ้นข้างในที่ติดช่องได้ (หลังก่อนหน้า) */
export const insideHosts = (m: BagModel): PieceId[] => m.hosts.filter((h) => m.shown(h) && (m.isLin(h) || h === "IN")).sort((a, b) => (a === "LB" ? -1 : b === "LB" ? 1 : 0));
/** วางช่องสำเร็จตรงที่ว่าง: ใหญ่เกินชิ้น = ย่อให้พอดี · ไม่มีที่ว่างเลย = วางกลางแล้วคืน tight */
export function dropPreset(S: ReverseState, m: PocketModel, d: Preset, on: PieceId, /** ลองตรงนี้ก่อน (ซม. จากกลางชิ้น) */ first?: number): { id: PieceId; tight: boolean; shrunk: boolean } | null {
  const id = addPocket(S, d.kind); if (!id) return null;
  const q = S.pk[S.pk.length - 1], s = m.plate(on as PlateId), H = m.piece(on).h, split = on === "IN", W = split ? s.wb / 2 : Math.min(s.wt, s.wb), w = r1(clamp(Math.min(d.w, W - 1.4), POCKET_LIM.w[0], POCKET_LIM.w[1])), deep = d.kind === "zip" ? Math.min(d.h, H * 0.8) : Math.min(d.h, H - 2), h = r1(clamp(deep, POCKET_LIM.h[0], POCKET_LIM.h[1]));
  Object.assign(q, { on, w, h, n: d.n ?? 1, x: split ? 0.25 : 0, y: 0.45 });
  const others = m.pockets().filter((p) => p.on === on && p.k !== q.k), hit = () => { const a = placePocket(m, q); return others.some((b) => Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 0.3 && Math.abs(a.cy - b.cy) < (a.h + b.h) / 2 + 0.3); };
  const lead = first == null || split ? [] : [first / s.wb], xs = split ? [0.25, -0.25] : [0, -0.12, 0.12, -0.2, 0.2, -0.28, 0.28, -0.36, 0.36, -0.44, 0.44]; xs.unshift(...lead); const ys = d.kind === "zip" ? [0.76, 0.7, 0.84, 0.6, 0.5, 0.4, 0.25] : [0.42, 0.35, 0.28, 0.5, 0.58, 0.66, 0.74];
  let tight = true; for (const y of ys) { for (const x of xs) { q.x = x; q.y = y; if (!hit()) { tight = false; break; } } if (!tight) break; }
  if (tight) { q.x = split ? 0.25 : 0; q.y = d.kind === "zip" ? 0.76 : 0.42; }
  return { id, tight, shrunk: w < d.w - 0.05 || h < d.h - 0.05 };
}
/** ใส่ชุดข้างในทั้งชุด — ช่องที่ไม่มีที่ว่างไม่ใส่ (คืนรายชื่อที่ข้าม) */
export function applyInside(S: ReverseState, m: PocketModel, key: string): { added: number; skipped: L2[] } {
  const set = INSIDE_SETS.find((x) => x.key === key), hosts = insideHosts(m), skipped: L2[] = []; let added = 0; if (!set || !hosts.length) return { added, skipped };
  S.pk = S.pk.filter((p) => !hosts.includes(p.on));
  for (const [list, on] of [[set.back, hosts[0]], [set.front, hosts[1] ?? hosts[0]]] as const) { const ds = list.map((k) => PRESETS.find((x) => x.key === k)!), gap = 1, sum = ds.reduce((q, d) => q + d.w, 0) + gap * (ds.length - 1); let at = -sum / 2; for (const d of ds) { const r = presetFits(m, d, on) ? dropPreset(S, m, d, on, ds.length > 1 ? at + d.w / 2 : undefined) : null; at += d.w + gap; if (r && !r.tight) added++; else { if (r) removePocket(S, S.pk[S.pk.length - 1].k); skipped.push(d.name); } } }
  return { added, skipped };
}
