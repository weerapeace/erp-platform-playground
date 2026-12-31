/**
 * 👜 สูตรชิ้นและตะเข็บของ 5 ทรง: สะพายข้าง · กระเป๋าสตางค์ · Tote · ซองซิป · เป้ (สูตรบริสุทธิ์ ไม่มีหน้าจอ)
 *   modelFor(get) = ตัวเลือกสูตรตาม state.shape (ซองฝาปิด → flapModel) แล้วห่อช่องที่เพิ่มเองให้
 *   reverseToProject = แปลงเป็นชิ้น + ตะเข็บของกระดานแพทเทิร์น ทุกทรง
 *   แบ่งขอบเหมือนแม่แบบกลาง lib/bag-kits: ชิ้นหน้า/หลังรอบใบ = ช่วงล่างเย็บกับข้าง+ก้น · ช่วงบนเย็บกับแถบซิป (แบ่งที่ "ซิปลงข้าง")
 *   ไม่ใช้ bagKit ตรง ๆ เพราะหน้านี้ต้องดัดได้ทีละชิ้นสด ๆ และแม่แบบกลางรับแค่ตัวเลขทั้งใบ
 */
import type { PNode, Pt } from "@/lib/pattern-shape";
import type { ProjectPiece } from "@/lib/pattern-project";
import { rangedSide, type EdgeMeta, type Seam, type SeamKind, type SeamSide } from "@/lib/pattern-seams";
import {
  EDIT_BASE, EDIT_LIM, HW_KINDS_OF, LAB_KIND, LINING_IDS, MAIN, MATE, RV, SHOTS, SIZE_NAME, STRAP_KIND, ZIP_KIND,
  areaText, bindAmount, bindStrips, box, clamp, cornerR, edgeRow, f1, finishOf, fixedHint, fixedName, flapModel, flapToProject, halfAt, lineLen, n3, plateShape, pullSupply, r1, rawEdgeSeam, segLine, sideLine, strapName,
  type BagModel, type BagSeam, type CutKey, type EdgeKey, type EditId, type EditValues, type FixedPiece, type GroupId, type Handle, type HwRow, type L2, type Maker, type Mark, type Mismatch, type PartId, type PieceDraw, type PieceId, type Plate, type PlateId, type ReverseState, type SizeKey, type SizeRow,
} from "@/lib/bag-reverse";
import { zipName } from "@/lib/bag-reverse-look";
import { ENDS, MAKES, STITCHES, STRAPS, endExtra, endOf, foldsOf, isBought, makeWide, stitchesFor, strapLook, type Make } from "@/lib/bag-reverse-library";
import type { Op } from "@/lib/bag-reverse-steps";
import { FINISH_ALLOW, SHAPES, X_LIM, X_NAME, type XKey } from "@/lib/bag-reverse-kinds";
import { pocketPieces, withPockets } from "@/lib/bag-reverse-pockets";
import { addonLines, withAddons, type AddonModel } from "@/lib/bag-reverse-addons";

const M1: L2 = ["จักรเข็มเดี่ยว", "Single-needle lockstitch"], both = (n: number): L2 => [`เผื่อเย็บ ${n} ซม. ทุกชิ้นที่มาต่อกัน`, `${n} cm allowance on every piece in this seam`];
const WALLET_NAME: L2 = ["ตัวนอก", "Outer"], WALLET_HINT: L2 = ["พับกลางเป็นปกหน้าและปกหลัง", "Folds in the middle into both covers"];
const TUB_NAME: Partial<Record<PartId, L2>> = { F: ["ตัวหน้า", "Front wall"], B: ["ตัวหลัง", "Back wall"], G: ["ก้นกลม", "Round base"], LG: ["ซับก้นกลม", "Base lining"] }, TUB_HINT: L2 = ["วงกลมพอดีรอบตัวหน้ารวมตัวหลัง", "A circle that matches both walls together"];
const BARREL_NAME: Partial<Record<PartId, L2>> = { F: ["ตัวหน้า", "Front body"], B: ["ตัวหลัง", "Back body"], G: ["หัวท้ายกลม", "Round end"], LG: ["ซับหัวท้ายกลม", "End lining"] }, BARREL_HINT: L2 = ["วงกลมพอดีรอบตัวหน้า ตัวหลัง และช่องซิป", "A circle that matches front, back and the zip gap"];
/** ซิปที่โผล่ให้เห็นระหว่างตัวหน้ากับตัวหลังของทรงกระบอกนอน (ซม.) */
export const BARREL_ZIP = 1.2;
const ORDER: FixedPiece[] = ["F", "B", "G", "ZF", "ZB", "IN", "HD", "SP", "LP", "BN", "LF", "LB", "LG", "LZ"];
/** แผ่นในกระเป๋าสตางค์เตี้ยกว่าตัวนอกเท่านี้ (ซม.) = ปากช่องธนบัตร */
export const NOTE_GAP = 1;

/** เส้นขอบช่วงบนของแผ่นปิด: ซ้ายที่ความสูง y0 → มุมบน → ขวาที่ y0 */
export function topLine(s: Plate, y0: number): Pt[] {
  const a: Pt[] = [], b = s.rt ?? 0, low = s.h - b;
  for (let i = 0; i <= 8; i++) { const y = y0 + ((low - y0) * i) / 8; a.push([-halfAt(s, y), y]); }
  for (let i = 1; i <= 10; i++) { const y = low + b * Math.sin((i / 10) * Math.PI / 2); a.push([-halfAt(s, y), y]); }
  return a.concat(a.slice().reverse().map((p): Pt => [-p[0], p[1]]));
}
/** ขยายเส้นออกด้านนอก a ซม. (เส้นวนทวนเข็มจากซ้ายบน → ล่าง → ขวา) */
function grow(l: Pt[], a: number, loop: boolean): Pt[] {
  const n = l.length;
  return l.map((p, i): Pt => {
    let q = l[i ? i - 1 : loop ? n - 2 : 0], r = l[i < n - 1 ? i + 1 : loop ? 1 : n - 1]; if (q === p) q = l[Math.max(0, i - 2)]; if (r === p) r = l[Math.min(n - 1, i + 2)];
    const x = r[0] - q[0], y = r[1] - q[1], d = Math.hypot(x, y) || 1; return [p[0] + (y / d) * a, p[1] - (x / d) * a];
  });
}
const dedupe = (l: Pt[]) => l.filter((p, i) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 1e-6);

export function shapeModel(get: () => ReverseState) {
  const shape = get().shape, def = SHAPES[shape], ring = shape === "box" || shape === "backpack", tub = shape === "bucket", barrel = shape === "barrel", round = tub || barrel, tote = shape === "tote" || tub, pair = tote || barrel, sling = shape === "box" || barrel,  wallet = shape === "wallet", pouch = shape === "pouch", closed = ring || wallet, zipTop = pouch || barrel;
  /** ถุงแบน: เอาข้าง+ก้นออก เย็บหน้าติดหลังตรง ๆ (เฉพาะโท้ท) */ const flat = () => shape === "tote" && !!get().off.gus, gus = () => (ring || pair) && !flat();
  const X = (k: XKey) => get().X[k] ?? def.X[k] ?? 0, fin = () => finishOf(get());
  const on = (g: GroupId): boolean => (g === "bind" ? !get().off.bind : g === "gus" ? gus() : g === "loop" ? sling && get().hw.strap !== "none" : def.groups.includes(g) && !get().off[g]);
  const eff = (id: EditId): EditValues => { const S = get(), k = MAIN[id]; return k && S.link[k] ? S.E[k] : S.E[id]; };
  const isEdit = (id: PartId | null): id is EditId => !!id && id in EDIT_BASE && !wallet && !(round && (id === "G" || id === "LG"));
  /** ทรงถัง: รัศมีก้นกลม = รอบวงของตัวหน้า + ตัวหลังพอดี · เส้นวงกลมเริ่มซ้าย อ้อมด้านหน้า ไปขวา แล้วกลับด้านหลัง */
  const sideLen = (s: Plate) => Math.hypot((s.wt - s.wb) / 2, s.h);
  /** ทรงกระบอกนอน: รัศมีหัวท้าย = ด้านข้างตัวหน้า + ตัวหลัง + ช่องซิป พอดีรอบวง · lin = วงของซับ คิดจากซับเอง */
  const disc = (lin = false) => { const f = plate(lin ? "LF" : "F"), b = plate(lin ? "LB" : "B"); return (barrel ? sideLen(f) + sideLen(b) + BARREL_ZIP : f.wb + b.wb) / (2 * Math.PI); }, arc = (from: number, to: number, r = disc(), R = disc()): Pt[] => Array.from({ length: 41 }, (_, i): Pt => { const a = (from + ((to - from) * i) / 40) * Math.PI; return [-Math.cos(a) * r, R + Math.sin(a) * r]; });
  /** ซับเย็บรวมไปกับตัวนอกทีเดียว (กุ๊น · พับริม · ทาสีขอบ) หรือแยกเป็นถุงซับ (พลิก) */
  const merged = () => on("lin") && fin() !== "turn";
  function shown(id: PartId): boolean {
    if (id === "TR" || id === "F") return true;
    if (id === "BN") return on("bind");
    if (wallet) return id === "IN";
    if (id === "B") return true;
    if (id === "G") return gus(); if (id === "LF" || id === "LB") return on("lin"); if (id === "LG") return gus() && on("lin");
    if (id === "ZF" || id === "ZB") return ring; if (id === "LZ") return ring && on("lin");
    if (id === "HD") return (pair || shape === "backpack") && on("hand");
    if (id === "SP") return shape === "backpack" ? on("hand") : sling && get().hw.strap === "fab";
    return id === "LP" ? on("loop") : false;
  }
  const mk = (): Make | undefined => MAKES[get().hw.mk], strips = (id: PieceId) => (id === "LZ" || id === "LP" || (id === "HD" && pair) || (barrel && (id === "G" || id === "LG")) || (id === "SP" && shape === "backpack") ? 2 : 1), count = (id: PieceId) => strips(id) * (id === "HD" || id === "SP" ? mk()?.pcs ?? 1 : 1);

  function plate(id: PlateId | "FO" | "FI" | "IN"): Plate {
    const { P } = get();
    if (wallet) { const r = Math.min(X("r"), P.H / 2 - 1), h = id === "IN" ? P.H - NOTE_GAP : P.H; return { wt: 2 * P.W, wb: 2 * P.W, h, bl: 0, r, rt: id === "IN" ? 0 : Math.min(r, NOTE_GAP - 0.05) }; }
    const e = eff(id as PlateId), wb = Math.max(4, P.W + e.wb), wt = Math.max(4, P.W + (tote ? X("fl") : 0) + e.wt), h = Math.max(6, P.H + e.h), r = clamp(X("r") + e.r, 0.1, Math.min(wb / 2 - 0.5, h / 2 - 1));
    if (tub) return { wt: Math.max(6, ((P.W + X("fl")) * Math.PI) / 2 + e.wt), wb: Math.max(6, (P.W * Math.PI) / 2 + e.wb), h, bl: e.bl, r: 0.01 };
    if (barrel) return { wt, wb, h: Math.max(6, (Math.PI * P.H - BARREL_ZIP) / 2 + e.h), bl: 0, r: 0.01 };
    return { wt, wb, h, bl: e.bl, r, ...(ring ? { rt: clamp(X("rt") + (e.rt ?? 0), 0.1, Math.min(wt / 2 - 1, h - r - 2)) } : {}) };
  }
  const base = (): Plate => { if (round) return { ...plate("F") }; const { P } = get(), h = P.H, wb = P.W, wt = P.W + (tote ? X("fl") : 0), r = clamp(X("r"), 0.1, Math.min(wb / 2 - 0.5, h / 2 - 1)); return { wt, wb, h, bl: 0, r, ...(ring ? { rt: clamp(X("rt"), 0.1, Math.min(wt / 2 - 1, h - r - 2)) } : {}) }; };
  /** ความสูงที่แบ่งขอบบน/ล่าง */
  const splitY = (s: Plate) => (wallet ? get().P.H - NOTE_GAP : ring ? s.h - clamp(X("zd"), (s.rt ?? 0) + 0.2, s.h - s.r - 0.6) : s.h);
  const lower = (s: Plate) => sideLine(s, splitY(s)), upper = (s: Plate) => topLine(s, splitY(s));
  const gLen = (id: "G" | "LG") => round ? 2 * disc(id === "LG") : Math.max(8, lineLen(lower(base())) + eff(id).len);
  const gDep = (id: "G" | "LG", t: number) => { if (round) return 2 * disc(id === "LG"); const e = eff(id), k = Math.min(1, Math.abs(t - 0.5) * 2.6); return Math.max(0.4, get().P.D + e.db + (e.dt - e.db) * k); };
  const around = (id: PlateId) => lineLen(lower(plate(id))), zipLen = () => lineLen(ring ? upper(plate("F")) : segLine([0, 0], [plate("F").wt, 0])), stripW = barrel ? () => BARREL_ZIP / 2 : () => gDep("G", 0) / 2;
  const bindLen = () => 3 + (barrel ? plate("F").wb + 4 * Math.PI * disc() : tub ? plate("F").h + plate("B").h + 2 * Math.PI * disc() : wallet ? lineLen(lower(plate("F"))) + lineLen(upper(plate("F"))) : ring ? 2 * (around("F") + zipLen()) : (pouch || flat() ? 1 : 2) * around("F"));
  const labSize = (): Pt => [Math.min(get().hz.labW / 10, get().P.W - 1), Math.min(get().hz.labH / 10, get().P.H * 0.5)];
  const labC = (): Pt => { const { P, hw } = get(), [w, h] = labSize(), at: Pt = wallet ? [P.W / 2, P.H * 0.28] : pouch ? [P.W / 2 - w / 2 - 1.6, 1.8 + h / 2] : [0, P.H * (shape === "backpack" ? 0.66 : 0.6)]; return [at[0] + hw.lx, at[1] + hw.ly]; };
  /** ความสูงกลางโคนหูบนชิ้นหน้า/หลัง */
  const handY = () => { const h = plate("F").h; return barrel ? h * 0.7 : h - 1.9; };
  const gap = () => clamp(X("hg"), X("hw") + 1, Math.max(X("hw") + 1, plate("F").wt - X("hw") - 2)), strapX = () => Math.min(X("sw") / 2 + 1.6, get().P.W / 2 - X("sw") / 2 - 0.5);
  /** กว้างสำเร็จและความยาวของแถบที่พับครึ่ง */
  const band = (id: PieceId): [number, number] => (id === "HD" ? [X("hl"), X("hw")] : shape === "backpack" ? [X("sl"), X("sw")] : [get().hz.strapL / 10, get().hz.strapW / 10]);

  function edge(id: PieceId, k: EdgeKey): Pt[][] {
    if (k === "lab") return [box(...labC(), ...labSize())];
    if (round && (id === "G" || id === "LG")) { const R = disc(id === "LG"); return [k === "front" ? arc(0, 1, R, R) : k === "back" ? arc(1, 2, R, R) : arc(0, 2, R, R)]; }
    if (id === "G" || id === "LG") {
      const L = gLen(id), run = (v: boolean) => Array.from({ length: 61 }, (_, i): Pt => { const t = i / 60; return [(t - 0.5) * L, v ? gDep(id, t) : 0]; });
      return k === "front" ? [run(true)] : k === "back" ? [run(false)] : [segLine([-L / 2, 0], [-L / 2, gDep(id, 0)]), segLine([L / 2, 0], [L / 2, gDep(id, 1)])];
    }
    if (id === "ZF" || id === "ZB" || id === "LZ") {
      const L = zipLen() / 2, w = stripW(), y = (k === "zip") === (id === "ZB") ? 0 : w;
      return k === "ends" ? [segLine([-L, 0], [-L, w]), segLine([L, 0], [L, w])] : [segLine([-L, y], [L, y])];
    }
    if (id === "BN") { const L = bindLen(); return [segLine([-L / 2, 1.1], [L / 2, 1.1])]; }
    if (id === "LP") return [segLine([-1.5, 5], [1.5, 5])];
    if (id === "HD" || id === "SP") { const [L, w] = band(id), h = makeWide(get().hw.mk, w); return k === "ends" ? [segLine([-L / 2, 0], [-L / 2, h]), segLine([L / 2, 0], [L / 2, h])] : [segLine([-L / 2, h / 2], [L / 2, h / 2])]; }
    const s = plate(id as PlateId), y = splitY(s), h = s.h;
    if (k === "hand") return pair ? [-1, 1].map((q) => box((q * gap()) / 2, handY(), X("hw"), 3.4)) : [...[-1, 1].map((q) => box(q * strapX(), h - 4, X("sw"), 2)), box(0, h - 1.6, 5, 1.6), ...[-1, 1].map((q) => box(q * (s.wb / 2 - s.r * 0.4 - 2.2), 3, 2.5, 2))];
    if (round && k === "side") return [-1, 1].map((q) => segLine([q * halfAt(s, h), h], [q * (s.wb / 2), 0]));
    if (round && k === "all") return [segLine([-s.wb / 2, 0], [s.wb / 2, 0])];
    if (k === "top") return closed ? [upper(s)] : [segLine([-halfAt(s, h), h], [halfAt(s, h), h])];
    return k === "all" ? [dedupe([...lower(s), ...upper(s).reverse()])] : [closed ? lower(s) : sideLine(s, h)];
  }

  const cutOf = (k: CutKey, d: number) => get().cut[k] ?? d, aFront = () => cutOf("front", FINISH_ALLOW[fin()]), aBack = () => cutOf("around", FINISH_ALLOW[fin()]), aLin = () => cutOf("lining", 1), aZip = () => cutOf("zip", 1), aEnd = () => cutOf("ends", 1), aMouth = () => cutOf("mouth", 3), aHand = () => (mk()?.allow === 0 ? 0 : cutOf("handle", 1));
  const cm = (th: string, en: string): L2 => [`${th} ซม.${on("bind") ? " (ริมหุ้มกุ๊น)" : ""}`, `${en} cm${on("bind") ? " (edges bound)" : ""}`];
  function piece(id: PieceId): PieceDraw {
    const lin = !!LINING_IDS[id] && id !== "IN", own = lin && !merged();
    if (round && (id === "G" || id === "LG")) { const R = disc(id === "LG"), a = own ? aLin() : aBack(); return { id, sew: arc(0, 2, R, R), cut: arc(0, 2, R + a, R), w: 2 * R, h: 2 * R, as: a, at: a, allow: cm(`เผื่อรอบวง ${a}`, `${a} all round,`.replace(",", "")) }; }
    if (id === "G" || id === "LG") {
      const f = edge(id, "front")[0], k = edge(id, "back")[0], fr = own ? aLin() : aFront(), bk = own ? aLin() : aBack(), top = tote ? (lin ? 1 : aMouth()) : aEnd(), L = f[60][0];
      const cut = [...f.map((p, i): Pt => [i === 0 ? -L - top : i === 60 ? L + top : p[0], p[1] + fr]), ...k.slice().reverse().map((p, i): Pt => [i === 0 ? L + top : i === 60 ? -L - top : p[0], p[1] - bk])]; cut.push(cut[0]);
      return { id, sew: [...f, ...k.slice().reverse(), f[0]], cut, w: 2 * L, h: Math.max(gDep(id, 0), gDep(id, 0.5)), as: fr, at: top, allow: cm(`ขอบหน้า ${fr} · ขอบหลัง ${bk} · ปลาย ${top}`, `Front edge ${fr} · back edge ${bk} · ends ${top}`) };
    }
    if (id === "ZF" || id === "ZB" || id === "LZ") {
      const w = zipLen(), h = stripW(), a = own ? aLin() : id === "ZB" ? aBack() : aFront(), z = aZip(), e = aEnd(), lo = id === "ZB" ? z : a, hi = id === "ZB" ? a : z;
      return { id, sew: box(0, h / 2, w, h), cut: [[-w / 2 - e, -lo], [w / 2 + e, -lo], [w / 2 + e, h + hi], [-w / 2 - e, h + hi], [-w / 2 - e, -lo]], w, h, as: a, at: z, allow: cm(`ริมซิป ${z} · ริมตัวกระเป๋า ${a} · ปลาย ${e}`, `Zip edge ${z} · bag edge ${a} · ends ${e}`) };
    }
    if (id === "HD" || id === "SP" || id === "LP" || id === "BN") {
      const [L, bw] = id === "LP" ? [3, 0] : id === "BN" ? [bindLen(), 0] : band(id), h = id === "LP" ? 5 : id === "BN" ? 2.2 : makeWide(get().hw.mk, bw), a = id === "HD" || id === "SP" ? aHand() : 0;
      return { id, sew: box(0, h / 2, L, h), cut: box(0, h / 2, L + 2 * a, h + 2 * a), w: L, h, as: a, at: a, allow: a ? (mk() ? [`เผื่อเย็บ ${a} ซม. ทุกด้าน`, `${a} cm seam all round`] : [`เผื่อพับริม ${a} ซม. ทุกด้าน`, `${a} cm turn-in all round`]) : ["ไม่ต้องเผื่อ", "No allowance"] };
    }
    const s = plate(id as PlateId), a = own ? aLin() : tub ? aFront() : barrel ? aBack() : id === "B" || id === "LB" || wallet || pouch || flat() ? aBack() : aFront();
    if (closed && id !== "IN") { const all = edge(id, "all")[0]; return { id, plate: s, sew: all, cut: grow(all, a, true), w: 2 * Math.max(...all.map((p) => p[0])), h: s.h, as: a, at: a, allow: cm(`เผื่อรอบชิ้น ${a}`, `${a} all round,`.replace(",", "")) }; }
    const at = id === "IN" ? cutOf("mouth", 1) : tote ? (lin ? 1 : aMouth()) : aZip(), ab = own || !round ? a : tub ? aBack() : aFront(), sd = sideLine(s, s.h), out = grow(sd, a, false).map((p, i): Pt => (ab !== a && sd[i][1] < 0.02 ? [p[0], -ab] : p)), n = out.length;
    return { id, plate: s, sew: [...sd, sd[0]], cut: [[out[0][0], s.h + at], ...out, [out[n - 1][0], s.h + at], [out[0][0], s.h + at]], w: 2 * Math.max(...sd.map((p) => p[0])), h: s.h, as: a, at, ...(ab !== a ? { ab } : {}), allow: ab !== a ? cm(`บน ${at} · ข้าง ${a} · ล่าง ${ab}`, `Top ${at} · sides ${a} · bottom ${ab}`) : cm(`บน ${at} · ข้างและล่าง ${a}`, `Top ${at} · sides and bottom ${a}`) };
  }

  function handles(id: PartId): Handle[] {
    const H: Handle[] = [], add = (k: string, name: L2, p: Pt, ax: Pt | null, f: number, g: () => number, at?: PieceId) => H.push({ k, name, p, ax, f, get: g, ...(at ? { on: at } : {}) }), S = get();
    if (id === "TR") { if (S.hw.lab !== "none") add("lxy", ["ป้าย", "Label"], labC(), null, 1, () => 0, "F"); return H; }
    if (id === "HD" && pair) { add("hg", ["หูห่าง", "Handle gap"], [gap() / 2, handY()], [1, 0], 2, gap, "F"); return H; }
    if (!isEdit(id)) return H;
    const e = eff(id);
    if (id === "G" || id === "LG") {
      const L = gLen(id);
      add("db", ["หนาช่วงก้น", "Depth at bottom"], [0, gDep(id, 0.5)], [0, 1], 1, () => gDep(id, 0.5)); add("dt", ring ? ["หนาที่ปลาย", "Depth at ends"] : ["หนาที่ปาก", "Depth at mouth"], [-L / 2 + 2, gDep(id, 0.02)], [0, 1], 1, () => gDep(id, 0)); add("len", ["ความยาว", "Length"], [L / 2, S.P.D / 2], [1, 0], 2, () => L);
      return H;
    }
    const s = plate(id as PlateId), h = s.h, r = cornerR(s), b = s.rt ?? 0, up = h - b - 1; void e;
    add("h", ["ความสูง", "Height"], [0, h], [0, 1], 1, () => h); add("wt", ["กว้างบน", "Top width"], [halfAt(s, up), up], [1, 0], 2, () => s.wt); if (!barrel) add("bl", ["ป่องข้าง", "Side bulge"], [halfAt(s, h * 0.5), h * 0.5], [1, 0], 1, () => s.bl); add("wb", ["กว้างล่าง", "Bottom width"], [halfAt(s, r + 1), r + 1], [1, 0], 2, () => s.wb);
    if (!round) add("r", ["มุมล่าง", "Bottom corner"], [-(s.wb / 2 - r * 0.293), r * 0.293], [0.707, 0.707], 2.4, () => s.r); if (ring) add("rt", ["มุมบน", "Top corner"], [-(s.wt / 2 - b * 0.293), h - b * 0.293], [0.707, -0.707], 2.4, () => b);
    return H;
  }
  function setEdit(id: EditId, k: string, v: number) {
    const S = get(), k0 = (MAIN[id] ?? id) as "F" | "B" | "G" | "FO", n = r1(clamp(v, ...EDIT_LIM[k])); eff(id)[k] = n; if (S.link[k0]) S.E[MATE[k0]][k] = n;
  }
  function move(_id: PartId, k: string, dx: number, dy: number, from: ReverseState) {
    const S = get(), [w, h] = labSize();
    if (k === "hg") S.X.hg = r1(clamp((from.X.hg ?? gap()) + dx * 2, X("hw") + 1, plate("F").wt - X("hw") - 2));
    if (k !== "lxy") return;
    S.hw.lx = S.hw.ly = 0; const [x, y] = labC(), s = plate("F"), half = Math.min(halfAt(s, s.h * 0.5), s.wb / 2) - w / 2 - 0.3;
    S.hw.lx = r1(clamp(x + from.hw.lx + dx, wallet ? w / 2 + 0.3 : -half, half) - x); S.hw.ly = r1(clamp(y + from.hw.ly + dy, h / 2 + 0.4, s.h - h / 2 - 0.4) - y);
  }
  function mismatches(): Mismatch[] {
    const S = get(), o: Mismatch[] = [], add = (a: EditId, b: EditId, x: number, y: number, label: L2, fix: () => void) => { if (Math.abs(x - y) > 0.3) o.push({ a, b, diff: x - y, label, fix }); };
    if (wallet) return o;
    const fitG = () => setEdit("G", "len", eff("G").len + around("F") - gLen("G")), sameB = () => { S.E.B = { ...S.E.F }; if (S.link.B) S.E.LB = { ...S.E.F }; };
    if (gus() && !round) { add("F", "G", around("F"), gLen("G"), ["ให้ข้าง+ก้นยาวตามชิ้นหน้า", "Match the gusset to the front"], fitG); add("B", "G", around("B"), gLen("G"), ["ให้ชิ้นหลังกับข้างตามชิ้นหน้า", "Match the back and gusset to the front"], () => { sameB(); fitG(); }); }
    else add("F", "B", around("F"), around("B"), ["ให้ชิ้นหลังเหมือนชิ้นหน้า", "Make the back match the front"], sameB);
    if (!o.length && !tote) { const top = (id: PlateId) => lineLen(edge(id, "top")[0]); add("B", "F", top("B"), top("F"), ["ให้ชิ้นหลังเหมือนชิ้นหน้า", "Make the back match the front"], () => { sameB(); if (gus()) fitG(); }); }
    if (on("lin")) for (const k of ["F", "B", "G"] as const) if (!S.link[k] && (k !== "G" || (gus() && !round))) { const id = MATE[k], len = (x: EditId) => (x === "G" || x === "LG" ? gLen(x) : around(x as PlateId)); add(id, k, len(id), len(k), ["ให้ซับในตามผ้านอก", "Make the lining follow the outside"], () => { S.link[k] = true; S.E[id] = { ...S.E[k] }; }); }
    return o;
  }

  function seams(): BagSeam[] {
    const { hw } = get(), l = on("lin"), f = fin(), sew = merged(), o: BagSeam[] = [], add = (s: Omit<BagSeam, "ids"> & { ids?: PartId[] }) => o.push({ ...s, ids: s.ids ?? (Object.keys(s.edges) as PartId[]) });
    if (hw.lab !== "none") add({ key: "label", title: [`ติด${LAB_KIND[hw.lab][0]}`, `Attach ${LAB_KIND[hw.lab][1].toLowerCase()}`], type: hw.lab === "metal" ? "set" : "lap", colors: ["hard", "out"], name: hw.lab === "metal" ? ["เจาะผ้า ใส่ขา พับขา", "Pierce, insert prongs, bend"] : ["เย็บทาบ", "Lapped"], edges: { F: "lab" }, ids: ["F", "TR"],
      how: hw.lab === "metal" ? ["เจาะผ้าตามตำแหน่งขา ใส่ป้าย รองผ้าแข็งด้านหลัง แล้วพับขา", "Pierce for the prongs, insert the label, back it with stiffener and bend the prongs"] : ["วางป้ายทับบนผ้า แล้วเย็บรอบทั้ง 4 ด้าน", "Lay the label on the cloth and stitch all 4 sides"], cut: ["ป้ายสำเร็จ ไม่ต้องเผื่อ", "Ready-made, no allowance"], machine: hw.lab === "metal" ? ["คีมหรือเครื่องตอก", "Pliers or setting press"] : M1, why: ["ทำตอนผ้ายังแบน ประกอบแล้วจะเข้าจักรยาก", "Done while the cloth is flat; it is hard to reach later"], seen: true });
    const aH = aHand();
    if (shown("SP") || shown("HD")) {
      const e: BagSeam["edges"] = { ...(shown("HD") ? { HD: "all" as const } : {}), ...(shown("SP") ? { SP: "all" as const } : {}) };
      add({ key: "handle", title: barrel && shown("SP") ? ["ทำหูและสาย", "Make the handles and strap"] : pair && shown("HD") ? ["ทำหูหิ้ว", "Make the handles"] : barrel ? ["ทำสาย", "Make the strap"] : shape === "box" ? ["ทำสาย", "Make the strap"] : ["ทำสายบ่าและหู", "Make straps and handle"], type: "fold", colors: ["out", "out"], name: ["พับริม พับครึ่ง แล้วเดินเส้น", "Fold edges, fold in half, topstitch"], edges: e, allow: aH,
        how: shape === "backpack" ? ["พับริมเข้า สอดฟองน้ำในสายบ่า พับครึ่งตามยาว แล้วเดินเส้นทั้งสองริม", "Fold the edges in, put foam inside the shoulder straps, fold lengthwise and stitch both edges"] : ["พับริมเข้าใน พับครึ่งตามยาว แล้วเดินเส้นทั้งสองริม", "Fold the edges in, fold in half lengthwise and stitch both edges"], cut: [`เผื่อพับริม ${aH} ซม. ทุกด้าน`, `${aH} cm turn-in all round`], machine: M1, why: ["ผ้าสี่ชั้นรับน้ำหนักได้ดีกว่าชั้นเดียว", "Four layers carry weight better than one"], seen: true });
    }
    const host: PieceId = pair ? "F" : "B";
    if (shown("HD")) add({ key: "attach", title: pair ? ["ติดหูกับตัว", "Attach the handles"] : ["ติดสายบ่าและหูกับชิ้นหลัง", "Attach straps and handle to the back"], type: "lap", colors: ["out", "out"], name: ["เย็บทาบ เย็บกากบาท", "Lapped, box-and-cross stitch"], edges: { [host]: "hand", ...(pair ? { B: "hand" as const } : {}), HD: "ends", ...(shown("SP") && !barrel ? { SP: "ends" as const } : {}) }, allow: undefined,
      how: barrel ? ["วางโคนหูทับด้านนอกตัวหน้าและตัวหลังตามจุด เย็บรอบกรอบแล้วเย็บกากบาท รองผ้าเสริมด้านหลัง", "Lay the handle ends on the front and back body at the marks, stitch the box and a cross, back with a patch"] : tote ? ["วางโคนหูทับด้านนอกใต้ปากกระเป๋า เย็บรอบกรอบแล้วเย็บกากบาท", "Lay the handle ends on the outside below the mouth, stitch the box and a cross"] : ["เย็บสายบ่าและหูที่แนวบน เย็บหูผ้าคล้องสายปรับที่มุมล่าง รองผ้าเสริมด้านหลังทุกจุด", "Stitch straps and handle along the top, adjuster tabs at the lower corners; back every point with a patch"], cut: ["ซ้อนทับตัวกระเป๋า 3–4 ซม.", "Overlaps the bag 3–4 cm"], machine: [`${M1[0]} ผ้าหนาใช้จักรตีนตะกุย`, `${M1[1]}; walking foot for thick cloth`], why: ["รับน้ำหนักทั้งใบ จุดนี้ขาดก่อนถ้าเย็บบาง", "Carries the whole bag; the first place to tear if under-stitched"], seen: true });
    const aZ = aZip(), aE = aEnd(), aF = aFront(), aB = aBack(), aL = aLin(), b = f === "bind";
    if (ring || zipTop) add({ key: "zip", title: ring ? ["ซิปกับแถบซิป", "Zip to strips"] : barrel ? ["ซิปกับตัวหน้าและตัวหลัง", "Zip to front and back"] : ["ซิปกับปากซอง", "Zip to mouth"], type: "top", colors: ["out", "zip"], name: ["เย็บ พลิก แล้วเดินเส้นทับ", "Stitch, turn, topstitch"], allow: aZ, len: zipLen(),
      edges: ring ? { ZF: "zip", ZB: "zip", ...(l ? { LZ: "zip" as const } : {}) } : { F: "top", B: "top", ...(l ? { LF: "top" as const, LB: "top" as const } : {}) }, ids: ring ? ["ZF", "ZB", ...(l ? (["LZ"] as PartId[]) : []), "TR"] : ["F", "B", ...(l ? (["LF", "LB"] as PartId[]) : []), "TR"],
      how: l ? ["วางซิปคั่นกลางระหว่างผ้านอกกับซับ เย็บ พลิกออก แล้วเดินเส้นริมซิป ทำทีละข้าง", "Sandwich the zip between outside and lining, stitch, turn and topstitch; one side at a time"] : ["หันหน้าซิปเข้าหาหน้าผ้า เย็บ พลิกออก แล้วเดินเส้นริมซิป ทำทีละข้าง", "Zip face to cloth face, stitch, turn and topstitch; one side at a time"], cut: both(aZ), machine: [`${M1[0]} ตีนผีซิป`, `${M1[1]}, zip foot`], why: ["เดินเส้นทับกันผ้าเข้าไปติดฟันซิป", "Topstitching keeps the cloth out of the zip teeth"], seen: true });
    if (ring) add({ key: "ends", title: ["แถบซิปกับข้าง", "Zip strips to gusset"], type: "top", colors: ["out", "out"], name: ["เย็บ พลิก แล้วเดินเส้นทับ", "Stitch, turn, topstitch"], edges: { G: "ends", ZF: "ends", ZB: "ends", ...(l ? { LG: "ends" as const, LZ: "ends" as const } : {}) }, ids: ["G", "ZF", "ZB", ...(l ? (["LG", "LZ"] as PartId[]) : []), ...(on("loop") ? (["LP"] as PartId[]) : [])], allow: aE,
      how: on("loop") ? ["สอดหูผ้าร้อยห่วงไว้กลาง เย็บปลายข้างกับปลายแถบซิปทั้งสองฝั่ง ได้เป็นวง แล้วเดินเส้นทับ", "Put the ring tab in the middle, join the gusset ends to the zip strip ends to form a loop, then topstitch"] : ["เย็บปลายข้างกับปลายแถบซิปทั้งสองฝั่ง ได้เป็นวง แล้วเดินเส้นทับ", "Join the gusset ends to the zip strip ends to form a loop, then topstitch"], cut: both(aE), machine: M1, why: ["เย็บเป็นวงก่อน จึงเย็บรอบตัวได้รวดเดียว", "A closed loop lets you sew round the bag in one go"], seen: true });
    const raw = (n: number, layers: number): Pick<BagSeam, "type" | "name" | "how" | "cut" | "machine" | "why" | "seen"> => (f === "fold" || f === "paint" ? rawEdgeSeam(f, n, M1)
      : b ? { type: "bind", name: ["เย็บติดกัน แล้วห่อด้วยกุ๊น", "Stitch together, wrap with binding"], how: [`ซ้อน ${layers} ชั้นให้ริมเสมอกัน เย็บเนา แล้วห่อเทปทับขอบ${wallet ? "รอบใบ" : " กุ๊นอยู่ด้านในใบหลังกลับตัว"}`, `Stack ${layers} layers with edges level, baste, then wrap the tape over${wallet ? " all round" : "; the binding sits inside once the bag is turned out"}`], cut: [`เผื่อ ${n} ซม. เทปหุ้มขอบดิบ เทปกว้าง 2.2 ซม.`, `${n} cm, the tape covers the raw edge; tape 2.2 cm wide`], machine: [`${M1[0]} แล้วเข้าจักรกุ๊น`, `${M1[1]}, then binding machine`], why: ["ปิดริมดิบทุกชั้นพร้อมกัน ข้างในเรียบร้อยโดยไม่ต้องทำถุงซับแยก", "Covers every raw layer at once, so no separate lining bag is needed"], seen: true }
        : { type: "turn", name: ["เย็บแล้วพลิก", "Turned seam"], how: ["หันหน้าผ้าเข้าหากัน เย็บรอบ บากมุมโค้ง แล้วพลิกกลับ", "Right sides together, stitch round, clip the corners and turn"], cut: both(n), machine: M1, why: ["พลิกแล้วริมผ้าซ่อนอยู่ข้างใน", "Turning hides the raw edge"], seen: false });
    const layers: BagSeam["colors"] = sew ? ["out", "lin", "lin", "out"] : ["out", "out"], tape: BagSeam["edges"] = b ? { BN: "mid" } : {}, loopLen = (id: PlateId) => around(id) + (ring ? zipLen() : 0), k: EdgeKey = ring ? "all" : "side";
    if (wallet) add({ key: "around", title: ["ตัวนอกกับแผ่นใน", "Outer to inner"], colors: ["out", "lin"], edges: { F: "side", IN: "side", ...tape }, allow: aB, len: around("F"), ...raw(aB, 2) });
    else if (pouch || flat()) add({ key: "around", title: ["หน้ากับหลัง", "Front to back"], colors: layers, edges: { F: "side", B: "side", ...(sew ? { LF: "side" as const, LB: "side" as const } : {}), ...tape }, allow: aB, len: around("F"), ...raw(aB, layers.length) });
    else if (barrel) {
      const lay = sew ? ({ LF: "side", LB: "side", LG: "all" } as const) : {}, low = sew ? ({ LF: "all", LB: "all" } as const) : {}, tab = on("loop"), end = raw(aB, layers.length);
      add({ key: "front", title: ["ตะเข็บก้น", "Bottom seam"], colors: layers, edges: { F: "all", B: "all", ...low, ...tape }, allow: aF, len: plate("F").wb, ...raw(aF, layers.length) });
      add({ key: "around", title: ["ตัวกับหัวท้ายกลม", "Body to round ends"], colors: layers, edges: { F: "side", B: "side", G: "all", ...lay, ...tape }, ids: ["F", "B", "G", ...(sew ? (["LF", "LB", "LG"] as PartId[]) : []), ...(b ? (["BN"] as PartId[]) : []), ...(tab ? (["LP"] as PartId[]) : [])], allow: aB, len: 4 * Math.PI * disc(), ...end,
        how: [`รูดซิปเปิดไว้ก่อน ${tab ? "สอดหูผ้าร้อยห่วงตรงปลายซิป " : ""}แบ่งวงกลมเป็น 4 ส่วนแล้วกลัดให้ตรงจุด ${end.how[0]}`, `Leave the zip open first. ${tab ? "Tuck the ring tab in at the zip end. " : ""}Mark the circle in quarters and match the points. ${end.how[1]}`] });
    }
    else if (tub) {
      const lay = sew ? ({ LF: "side", LB: "side" } as const) : {}, low = sew ? ({ LF: "all", LB: "all", LG: "all" } as const) : {};
      add({ key: "front", title: ["ตัวหน้ากับตัวหลัง", "Front wall to back wall"], colors: layers, edges: { F: "side", B: "side", ...lay, ...tape }, allow: aF, len: plate("F").h, ...raw(aF, layers.length) });
      add({ key: "around", title: ["ตัวกับก้นกลม", "Wall to round base"], colors: layers, edges: { F: "all", B: "all", G: "all", ...low, ...tape }, allow: aB, len: 2 * Math.PI * disc(), ...raw(aB, layers.length) });
    } else {
      add({ key: "front", title: ring ? ["หน้ากับวงข้าง", "Front to side loop"] : ["หน้ากับข้าง", "Front to gusset"], colors: layers, edges: { F: k, G: "front", ...(ring ? { ZF: "front" as const } : {}), ...(sew ? { LF: k, LG: "front" as const, ...(ring ? { LZ: "front" as const } : {}) } : {}), ...tape }, allow: aF, len: loopLen("F"), ...raw(aF, layers.length) });
      add({ key: "around", title: ring ? ["หลังกับวงข้าง", "Back to side loop"] : ["หลังกับข้าง", "Back to gusset"], colors: layers, edges: { B: k, G: "back", ...(ring ? { ZB: "back" as const } : {}), ...(sew ? { LB: k, LG: "back" as const, ...(ring ? { LZ: "front" as const } : {}) } : {}), ...tape }, allow: aB, len: loopLen("B"), ...raw(aB, layers.length) });
    }
    if (l && !sew) add({ key: "lining", title: ["ประกอบซับใน", "Assemble the lining"], type: "turn", colors: ["lin", "lin"], name: ["เย็บประกบ ไม่ต้องพลิก", "Plain seam, not turned"], edges: round ? { LF: "side", LB: "side", LG: "all" } : pouch || flat() ? { LF: "side", LB: "side" } : { LF: k, LB: k, LG: "front", ...(ring ? { LZ: "front" as const } : {}) }, allow: aL, len: barrel ? plate("LF").wb + 4 * Math.PI * disc(true) : tub ? 2 * plate("LF").h + 2 * Math.PI * disc(true) : loopLen("LF"),
      how: ["เย็บเหมือนตัวนอก เว้นช่องที่ก้นไว้กลับตัว 12 ซม. กลับตัวแล้วค่อยเย็บปิดช่อง", "Sewn like the outside, leaving a 12 cm gap in the bottom; turn the bag through it, then close it"], cut: both(aL), machine: M1, why: ["ริมผ้าหันชนกันระหว่างสองชั้น ข้างในจึงเรียบร้อย", "Raw edges face each other between the layers"], seen: false });
    if (tote || wallet) {
      const a = wallet ? cutOf("mouth", 1) : aMouth(), e: BagSeam["edges"] = wallet ? { IN: "top" } : { F: "top", B: "top", ...(tub || flat() ? {} : { G: "ends" as const }), ...(l ? { LF: "top" as const, LB: "top" as const, ...(tub || flat() ? {} : { LG: "ends" as const }) } : {}) }, s: Parameters<typeof add>[0] = { key: "mouth", title: wallet ? ["ปากช่องธนบัตร", "Note pocket edge"] : ["ปากกระเป๋า", "Mouth"], type: "hem", colors: ["out", l ? "lin" : "out"], edges: e, allow: a, machine: M1, seen: true,
        name: l ? ["พับปาก สอดซับ แล้วเดินเส้น", "Fold mouth, tuck lining, topstitch"] : ["พับริม แล้วเดินเส้น", "Fold and stitch"],
        how: l ? [`พับปากตัวนอกเข้าใน ${a} ซม. พับริมซับ 1 ซม. วางซับให้ต่ำกว่าปากเล็กน้อย แล้วเดินเส้นรอบปาก`, `Fold the outside mouth in ${a} cm, fold the lining edge 1 cm, set it just below the mouth and topstitch round`] : ["พับริมปากเข้าใน แล้วเดินเส้น", "Fold the edge in and stitch"],
        cut: l ? [`ตัวนอก ${a} ซม. · ซับ 1 ซม.`, `Outside ${a} cm · lining 1 cm`] : [`เผื่อด้านบน ${a} ซม.`, `${a} cm allowance at the top`], why: wallet ? ["ทำก่อนประกบกับตัวนอก เพราะอยู่ลึกข้างใน", "Done before joining the outer; it ends up deep inside"] : ["ปากพับหนารับแรงดึงของหู", "The thick fold takes the pull of the handles"] };
      if (wallet) { s.colors = ["lin", "lin"]; o.splice(o.findIndex((q) => q.key === "around"), 0, { ...s, ids: ["IN"] }); } else add(s);
    }
    return o;
  }

  function supplies() {
    const S = get(), h = S.hw, o: ReturnType<BagModel["supplies"]> = [], cmT = (n: number): L2 => [`${f1(n)} ซม.`, `${f1(n)} cm`], pcs = (n: number): L2 => [`${n} ชิ้น`, `${n} pcs`], m = { piece, count }, ids = ORDER.filter((i) => shown(i) && i !== "BN");
    o.push({ slot: "outer", name: ["ผ้าตัวนอก", "Outer cloth"], amount: areaText(m, ids.filter((i) => !LINING_IDS[i] && !isBought(h, i))) });
    if (ids.some((i) => LINING_IDS[i])) o.push({ slot: "lining", name: ["ผ้าซับใน", "Lining cloth"], amount: areaText(m, ids.filter((i) => LINING_IDS[i])) });
    if (ring || zipTop) { const e = endOf(shape, h), L = zipLen() + 2 + endExtra(e), add = ENDS[e].add, k = e === "hang" ? 1 : 2; o.push({ slot: "zip", name: zipName(S), amount: cmT(L), len: L }, pullSupply(S)); if (add) o.push({ slot: "zip", extra: "zipend", name: add, amount: pcs(k), qty: k }); }
    if (h.lab !== "none") o.push({ slot: "lab", name: LAB_KIND[h.lab], amount: ["1 ชิ้น", "1 pc"] });
    if (on("loop")) { if (h.strap !== "fab") o.push({ slot: "strap", name: strapName(S), amount: cmT(S.hz.strapL / 10), len: S.hz.strapL / 10 }); o.push({ slot: "ring", name: ["ห่วงคล้องสาย", "Strap ring"], amount: pcs(2), qty: 2 }); }
    if (shape === "backpack" && on("hand")) o.push({ slot: "strap", name: ["สายปรับและตัวเลื่อน", "Adjuster webbing and slider"], amount: ["2 ชุด", "2 sets"], qty: 2 });
    // วิธีทำสาย: สายสำเร็จที่ซื้อ · ไส้ สีขอบ เทปรอง ตามความยาวสายจริง
    const bands = (["HD", "SP"] as PieceId[]).filter(shown), run = bands.reduce((a, i) => a + band(i)[0] * strips(i), 0);
    if (bands.length && h.mk === "bought") o.push({ slot: "strap", ...(o.some((s) => s.slot === "strap") ? { extra: "band" } : {}), name: (strapLook(h, "hand") ?? STRAPS.ny).name, amount: cmT(run + 4), len: run + 4 }); else if (bands.length) mk()?.add?.forEach((a, i) => o.push({ slot: "strap", extra: `make${i}`, name: a.name, amount: cmT(run * a.k), len: run * a.k }));
    if (on("bind")) o.push({ slot: "bind", name: ["เทปกุ๊น 2.2 ซม.", "Binding tape 2.2 cm"], amount: bindAmount(S, bindLen()), len: bindLen() }); else if (fin() === "paint") o.push({ slot: "bind", name: ["สีทาขอบ", "Edge paint"], amount: cmT(bindLen() - 3), len: bindLen() - 3 });
    return o;
  }
  const sizes = (): SizeRow[] => [
    ...def.sizes.map((k): SizeRow => ({ k, name: def.size?.[k] ?? SIZE_NAME[k], lim: def.lim[k], get: () => get().P[k], set: (v) => { get().P[k] = r1(clamp(v, def.lim[k][0], def.lim[k][1])); } })),
    ...(Object.keys(def.X) as XKey[]).filter((k) => on("hand") || !/^(h|s)/.test(k)).map((k): SizeRow => ({ k, name: X_NAME[k], lim: X_LIM[k], get: () => X(k), set: (v) => { get().X[k] = r1(clamp(v, X_LIM[k][0], X_LIM[k][1])); } })),
  ];
  function rows(): HwRow[] {
    const z = ring || zipTop;
    return [
      ...(z ? [{ slot: "zip", title: ["ซิป", "Zip"], kinds: HW_KINDS_OF.zip }, { slot: "pull", title: ["ตัวดึงซิป", "Zip pull"], kinds: HW_KINDS_OF.pull }] as HwRow[] : []), { slot: "lab", title: ["ป้าย", "Label"], kinds: LAB_KIND },
      ...(sling ? [{ slot: "strap", title: ["สาย", "Strap"], kinds: STRAP_KIND }] as HwRow[] : []), ...(on("loop") ? [{ slot: "ring", title: ["ห่วงคล้องสาย 2 ข้าง", "Strap rings, both sides"] }] as HwRow[] : []),
      ...(!sling && shape !== "backpack" && shown("HD") ? [{ slot: "strap", title: ["หูหิ้ว", "Handles"] }] as HwRow[] : []), ...(shape === "backpack" && on("hand") ? [{ slot: "strap", title: ["สายปรับและตัวเลื่อน", "Adjuster webbing and slider"] }] as HwRow[] : []), ...edgeRow(fin()), { slot: "outer", title: ["ผ้าตัวนอก", "Outer cloth"] }, ...(on("lin") || wallet ? [{ slot: "lining", title: wallet ? ["วัสดุแผ่นใน", "Inner panel material"] : ["ผ้าซับใน", "Lining cloth"] }] as HwRow[] : []),
    ];
  }
  function marks(id: PieceId): Mark[] {
    const o: Mark[] = []; if (id === "F" && get().hw.lab !== "none") o.push({ pts: edge("F", "lab")[0], as: "label" });
    if (shown("HD") && (id === "B" || (id === "F" && pair))) for (const pts of edge(id, "hand")) o.push({ pts, as: "part" });
    return o;
  }
  const anchor = (id: PieceId): Pt => { const p = piece(id); return round && (id === "G" || id === "LG") ? [0, disc() * 1.3] : id === "BN" ? [p.w * -0.3, 1] : id === "G" || id === "LG" ? [p.w * 0.38, get().P.D / 2] : id === "IN" ? [get().P.W * 0.5, p.h * 0.85] : id === "HD" || id === "SP" ? [0, p.h / 2] : id === "ZF" || id === "ZB" || id === "LZ" ? [p.w * 0.12, p.h * 0.5] : id === "F" && wallet ? [get().P.W * 0.5, p.h * 0.5] : [0, p.h * 0.45]; };
  return {
    shape, groups: def.groups, hosts: def.hosts, opens: def.opens ?? null, shots: SHOTS.map((s) => { const c = def.shots?.[s.key]; return { ...s, ...(s.key === "inside" ? { name: (wallet ? ["กางออก", "Opened"] : ["ข้างใน", "Inside"]) as L2 } : {}), ...(c ? { how: c.how, ...(c.view ? { view: c.view } : {}) } : {}) }; }),
    ids: () => ORDER.filter(shown), get, on, shown, name: (id: PartId) => (wallet && id === "F" ? WALLET_NAME : (tub && TUB_NAME[id]) || (barrel && BARREL_NAME[id]) || fixedName(id)), hint: (id: PartId) => (wallet && id === "F" ? WALLET_HINT : round && (id === "G" || id === "LG") ? (tub ? TUB_HINT : BARREL_HINT) : fixedHint(id)), isLin: (id: PartId) => !!LINING_IDS[id], count, isEdit, eff, plate: (id: PlateId | "FO" | "FI") => plate(id), gLen, gDep, bindLen, labC, labSize, edge, piece, handles, marks, setEdit, move, mismatches, seams, supplies, sizes, rows, anchor,
    /* ใช้กับผ้าจำลองและกระดาน */ ring, tote, tub, barrel, round, pair, sling, zipTop, handY, sideLen, disc, wallet, pouch, closed, get gus() { return gus(); }, get flat() { return flat(); }, lower, upper, splitY, zipLen, stripW, gap, strapX, band, X, merged,
  };
}
export type ShapeModel = ReturnType<typeof shapeModel>;

/** ตัวเลือกสูตรตามทรง (เปลี่ยนทรงแล้วต้องเรียกใหม่) */
export function modelFor(get: () => ReverseState): AddonModel { return withLibrary(withAddons(withPockets(get().shape === "flap" ? flapModel(get) : shapeModel(get)))); }
/** วิธีเย็บและวิธีทำสายที่เลือกจากคลัง → ข้อความ ท่า ค่าเผื่อ และของที่ต้องใช้เพิ่ม */
function withLibrary(b: AddonModel): AddonModel {
  const S = b.get, hint = b.hint;
  return { ...b,
    hint: (id) => (id !== "HD" && id !== "SP" ? hint(id) : MAKES[S().hw.mk]?.name ?? hint(id)),
    seams: () => b.seams().map((s): BagSeam => {
      if (s.key === "handle") {
        const k = MAKES[S().hw.mk]; if (!k) return s; const a = k.allow ? s.allow ?? k.allow : 0, { allow: _a, ...r } = s; void _a;
        return { ...r, alt: S().hw.mk, was: { name: s.name, type: s.type }, type: k.seam, name: k.name, how: joinHow(k.how), list: k.how, ops: k.ops as Op[], why: k.why, ...(k.allow ? { allow: a } : {}),
          cut: S().hw.mk === "bought" ? ["ไม่มีชิ้นต้องตัดจากผ้า", "Nothing to cut from cloth"] : [`ตัด ${k.pcs} แผ่นต่อเส้น ${a ? `เผื่อเย็บ ${a} ซม.` : "ไม่เผื่อเย็บ"}`, `Cut ${k.pcs} per strap, ${a ? `${a} cm seam` : "no allowance"}`] };
      }
      const k = S().alt[s.key], q = STITCHES[k]; if (!q || !stitchesFor(s.key, s.type, s.colors.length).includes(k)) return s;
      const a = s.allow; return { ...s, alt: k, was: { name: s.name, type: s.type }, type: q.type, name: q.name, how: joinHow(q.how), list: q.how, ops: q.ops as Op[], machine: q.tool, why: q.why, seen: s.seen || ["topst", "spread", "fell", "lap", "butt", "hand", "pipe"].includes(k), ...(a != null ? { cut: a ? [`เผื่อเย็บ ${a} ซม. ทุกชิ้น`, `${a} cm allowance on every piece`] : ["ไม่ต้องเผื่อ ตัดเท่าขนาดจริง", "No allowance, cut to size"] } : {}) };
    }),
    supplies() {
      const o = b.supplies(); for (const s of this.seams()) { const q = s.key !== "handle" && s.alt ? STITCHES[s.alt] : null; if (q?.add && s.len && s.type !== s.was?.type) o.push({ slot: "bind", extra: `sew_${s.key}`, name: [`${q.add[0]} (${s.title[0]})`, `${q.add[1]} (${s.title[1]})`], amount: [`${f1(s.len + 3)} ซม.`, `${f1(s.len + 3)} cm`], len: s.len + 3 }); else if (s.alt === "pipe" && s.len) o.push({ slot: "bind", extra: `sew_${s.key}`, name: [`เส้นไส้ไก่ (${s.title[0]})`, `Piping cord (${s.title[1]})`], amount: [`${f1(s.len + 3)} ซม.`, `${f1(s.len + 3)} cm`], len: s.len + 3 }); }
      return o;
    },
  };
}
const joinHow = (l: L2[]): L2 => [l.map((x) => x[0]).join(" · "), l.map((x) => x[1]).join(" · ")];
/** เลือก/เลิกใช้วิธีเย็บของตะเข็บ (null = แบบเดิม) — ค่าเผื่อตามวิธี */
export function applyStitch(S: ReverseState, s: BagSeam, k: string | null) { if (!k) { delete S.alt[s.key]; delete S.cut[s.key]; return; } S.alt[s.key] = k; if (s.allow != null) S.cut[s.key] = STITCHES[k].allow; }

/* ───────── ส่งเข้ากระดานแพทเทิร์น ───────── */
/** แผ่นปิดรอบเป็น 10 จุด: ขอบ 0–4 = ช่วงล่าง (ซ้าย มุม ก้น มุม ขวา) · 5–9 = ช่วงบน (ขวา มุม บน มุม ซ้าย) */
function closedShape(s: Plate, y0: number, a: number): Maker {
  const open = plateShape(s, y0, a, a), low = (open.shape as { nodes: PNode[] }).nodes, K = 0.5523, b = s.rt ?? 0, half = halfAt(s, s.h - b), flat = halfAt(s, s.h), W = Math.max(open.w / 2, half) , shift = W - open.w / 2, H = s.h;
  const slope = (y: number) => ((s.wt - s.wb) / 2 + s.bl * 4 * (1 - (2 * y) / s.h)) / s.h, dy = (H - b - y0) / 3, s0 = slope(y0), s1 = slope(H - b), Q = (v: number) => n3(W + v), Y = (y: number) => n3(H - y);
  const nodes = low.map((p) => ({ ...p, x: n3(p.x + shift), y: n3(p.y + H - y0) }));
  nodes[5] = { ...nodes[5], ox: n3(s0 * dy), oy: n3(-dy) }; nodes[0] = { ...nodes[0], ix: n3(-s0 * dy), iy: n3(-dy) };
  nodes.push({ x: Q(half), y: Y(H - b), ix: n3(-s1 * dy), iy: n3(dy), ox: n3(s1 * b * K), oy: n3(-b * K) }, { x: Q(flat), y: 0, ix: n3(b * K), iy: 0 }, { x: Q(-flat), y: 0, ox: n3(-b * K), oy: 0 }, { x: Q(-half), y: Y(H - b), ix: n3(-s1 * b * K), iy: n3(-b * K), ox: n3(s1 * dy), oy: n3(dy) });
  return { shape: { k: "path", nodes }, allow: Array.from({ length: 10 }, () => a), w: 2 * W, h: H };
}
/** หัวท้ายกลม: เริ่มที่ปลายช่องซิปฝั่งหน้า · ขอบ 0–1 = โค้งหน้าลงถึงก้น · 2–3 = โค้งหลังขึ้น · 4 = ช่องซิป */
function endShape(R: number, a: number): Maker {
  const g = BARREL_ZIP / (2 * R), T = [g, (g + Math.PI) / 2, Math.PI, (3 * Math.PI - g) / 2, 2 * Math.PI - g];   // มุมวัดจากยอดวง ตามเข็ม
  const nodes = T.map((t, i): PNode => { const h = (s: number) => ((4 / 3) * Math.tan(s / 4)) * R, nx = h(i < 4 ? T[i + 1] - t : 2 * g), pv = h(i ? t - T[i - 1] : 2 * g), dx = Math.cos(t), dy = Math.sin(t); return { x: n3(R + Math.sin(t) * R), y: n3(R - Math.cos(t) * R), ix: n3(-dx * pv), iy: n3(-dy * pv), ox: n3(dx * nx), oy: n3(dy * nx) }; });
  return { shape: { k: "path", nodes }, allow: [a, a, a, a, a], w: 2 * R, h: 2 * R };
}
function shapeToProject(state: ReverseState, keep: ProjectPiece[], lang: 0 | 1): { pieces: ProjectPiece[]; seams: Seam[] } {
  const m = shapeModel(() => state), old = new Map(keep.map((p) => [p.pid, p])), pieces: ProjectPiece[] = [], others = keep.filter((p) => !p.pid.startsWith(RV)), l = m.on("lin"), fin = finishOf(state), last: SeamKind = fin === "bind" ? "bound" : fin === "turn" ? "turned" : "lapped";
  let x = 0, y = others.length ? 60 + Math.max(...others.map((p) => p.at[1])) : 0, row = 0;
  for (const id of m.ids()) { if (isBought(state.hw, id)) continue;
    if (id === "BN") continue;
    const q = m.piece(id); let k: Maker, foldEdges: number[] | undefined, edgeMeta: EdgeMeta[] | undefined;
    if (m.barrel && (id === "G" || id === "LG")) k = endShape(m.disc(id === "LG"), q.as);
    else if (m.tub && (id === "G" || id === "LG")) { const R = m.disc(id === "LG"), c = R * 0.5523, N = (x: number, y: number, ix: number, iy: number, ox: number, oy: number): PNode => ({ x: n3(x), y: n3(y), ix: n3(ix), iy: n3(iy), ox: n3(ox), oy: n3(oy) }); k = { shape: { k: "path", nodes: [N(0, R, 0, -c, 0, c), N(R, 2 * R, -c, 0, c, 0), N(2 * R, R, 0, c, 0, -c), N(R, 0, c, 0, -c, 0)] }, allow: [q.as, q.as, q.as, q.as], w: 2 * R, h: 2 * R }; }
    else if (id === "G" || id === "LG") {
      const L = m.gLen(id), t0 = 0.5 - 1 / 2.6, ts = [0, t0, 0.5, 1 - t0, 1], ds = ts.map((t) => m.gDep(id, t)), bk = Math.max(0, n3(-Math.min(...q.cut.map((p) => p[1]))));
      k = { shape: { k: "path", nodes: [...ts.map((t, i) => ({ x: n3(t * L), y: n3(ds[i]) })), { x: n3(L), y: 0 }, { x: 0, y: 0 }] }, allow: [q.as, q.as, q.as, q.as, q.at, bk, q.at], w: L, h: Math.max(...ds) };
      if (m.tote) foldEdges = [0, 0, 0, 0, 1, 0, 1];
    } else if (id === "ZF" || id === "ZB" || id === "LZ") {
      const e = n3((Math.max(...q.cut.map((p) => p[0])) - q.w / 2)); k = { shape: { k: "rect", x: 0, y: 0, w: n3(q.w), h: n3(q.h) }, allow: [q.at, e, q.as, e], w: q.w, h: q.h };   // บนกระดาน ขอบ 0 = ริมซิปเสมอ · ขอบ 2 = ริมตัวกระเป๋า
      if (id !== "LZ") edgeMeta = [{ zip: true }, {}, {}, {}];
    } else if (id === "HD" || id === "SP" || id === "LP") { k = { shape: { k: "rect", x: 0, y: 0, w: n3(q.w), h: n3(q.h) }, allow: [q.as, q.as, q.as, q.as], w: q.w, h: q.h }; if (id !== "LP" && !state.hw.mk) foldEdges = [1, 1, 1, 1]; }
    else if (m.closed && id !== "IN") k = closedShape(q.plate!, m.splitY(q.plate!), q.as);
    else { k = plateShape(q.plate!, q.h, q.as, q.at); if (q.ab != null) k.allow = [q.as, q.ab, q.ab, q.ab, q.as, q.at]; if (m.zipTop) edgeMeta = [{}, {}, {}, {}, {}, l && id !== "F" && id !== "B" ? {} : { zip: true }]; if (m.tote || id === "IN") foldEdges = [0, 0, 0, 0, 0, 1]; }
    const pid = RV + id, prev = old.get(pid), W = k.w / 2, base = Math.max(...k.allow);
    if (!prev && x > 0 && x + k.w > 95) { x = 0; y += row + 6; row = 0; }
    const at: [number, number] = prev ? prev.at : [n3(x), n3(y)]; if (!prev) { x += k.w + 5; row = Math.max(row, k.h); }
    const inner = m.marks(id).map((mk, i): NonNullable<ProjectPiece["inner"]>[number] => ({ id: mk.as === "label" ? "rv_lab" : `rv_hd${i}`, kind: "mark", name: mk.as === "label" ? ["ป้าย", "Label"][lang] : ["จุดติดหู/สาย", "Handle/strap point"][lang], pts: mk.pts.map((c): Pt => [n3(W + c[0]), n3(k.h - c[1])]) }));
    if (id === "HD" || id === "SP") foldsOf(state.hw.mk).forEach((v, i, l) => inner.push({ id: i ? `rv_fold${i}` : "rv_fold", kind: "fold", name: (l.length === 1 ? ["พับครึ่ง", "Fold in half"] : ["แนวพับ", "Fold line"])[lang], pts: [[0, n3(k.h * v)], [n3(k.w), n3(k.h * v)]] }));
    if (id === "F" && m.wallet) inner.push({ id: "rv_fold", kind: "fold", name: ["แนวพับกลาง", "Centre fold"][lang], pts: [[n3(W), 0], [n3(W), n3(k.h)]] });
    pieces.push({ pid, name: m.name(id)[lang], count: m.count(id), allow: base, ...(k.allow.some((v) => v !== base) ? { allowEdges: k.allow } : {}), ...(foldEdges ? { foldEdges } : {}), ...(edgeMeta ? { edgeMeta } : {}), shape: k.shape, holes: [], notches: [], at,
      grain: k.h > 4 ? [[n3(W), n3(k.h * 0.35)], [n3(W), n3(k.h * 0.65)]] : [[n3(k.w * 0.4), n3(k.h / 2)], [n3(k.w * 0.6), n3(k.h / 2)]], ...(prev?.mats?.length ? { mats: prev.mats } : {}), ...(inner.length ? { inner } : {}),
      info: { ...(prev?.info ?? {}), role: LINING_IDS[id] ? "lining" : id === "LP" || id === "HD" || id === "SP" ? "part" : "body" } });
  }
  const seams: Seam[] = [], N = m.closed ? 10 : 6, add = (id: string, a: SeamSide, c: SeamSide, kind: SeamKind, name: L2, rev = false, top = false) => seams.push({ id: RV + id, a, b: c, kind, name: name[lang], ...(rev ? { rev } : {}), ...(top ? { top: { off: 2, rows: 1 as const, spi: 8 } } : {}) });
  const low = (id: PieceId): SeamSide => ({ pid: RV + id, from: 0, count: 5, n: id === "IN" ? 6 : N }), up = (id: PieceId): SeamSide => ({ pid: RV + id, from: 5, count: N - 5, n: N });
  const G = (id: "G" | "LG", w: "front" | "back" | "l" | "r"): SeamSide => ({ pid: RV + id, from: { front: 0, back: 5, l: 6, r: 4 }[w], count: w === "front" ? 4 : 1, n: 7 }), R = (id: PieceId, i: number): SeamSide => ({ pid: RV + id, from: i, count: 1, n: 4 });
  if (m.wallet) { add("around", low("F"), low("IN"), last, ["ตัวนอกกับแผ่นใน", "Outer to inner"]); return { pieces, seams }; }
  if (m.pouch) { add("around", low("F"), low("B"), last, ["หน้ากับหลัง", "Front to back"]); if (l) { add("lining", low("LF"), low("LB"), m.merged() ? last : "turned", ["ซับหน้ากับซับหลัง", "Lining front to back"]); add("zip_f", up("F"), up("LF"), "turned", ["ปากหน้ากับซับ", "Front mouth to lining"], false, true); add("zip_b", up("B"), up("LB"), "turned", ["ปากหลังกับซับ", "Back mouth to lining"], false, true); } return { pieces, seams }; }
  const ring = (f: "F" | "LF", b: "B" | "LB", g: "G" | "LG", zf: PieceId, zb: PieceId, kind: SeamKind, tag: string, nm: L2) => {
    add(`front${tag}`, low(f), G(g, "front"), kind, [`หน้ากับข้าง${nm[0]}`, `Front to gusset${nm[1]}`]); add(`around${tag}`, low(b), G(g, "back"), kind, [`หลังกับข้าง${nm[0]}`, `Back to gusset${nm[1]}`], true);
    if (!m.ring) return;
    add(`ztop_f${tag}`, up(f), R(zf, 2), kind, [`หน้ากับแถบซิป${nm[0]}`, `Front to zip strip${nm[1]}`]); add(`ztop_b${tag}`, up(b), R(zb, 2), kind, [`หลังกับแถบซิป${nm[0]}`, `Back to zip strip${nm[1]}`]);
    const D = m.gDep(g, 0), h = m.stripW();   // ปลายข้าง 1 ด้าน = แถบหน้า + แถบหลัง คนละครึ่ง (ขอบขวาไล่จากด้านหน้า · ขอบซ้ายไล่จากด้านหลัง)
    const half = (w: "l" | "r", front: boolean) => { const s = G(g, w), near = (w === "r") === front; return rangedSide(s.pid, s.from, 7, near ? 0 : h, near ? h : D, D); };
    add(`end_rf${tag}`, half("r", true), R(zf, 1), "turned", [`ปลายข้างขวา หน้า${nm[0]}`, `Right end, front${nm[1]}`], false, true); add(`end_rb${tag}`, half("r", false), R(zb, 3), "turned", [`ปลายข้างขวา หลัง${nm[0]}`, `Right end, back${nm[1]}`], false, true);
    add(`end_lf${tag}`, half("l", true), R(zf, 3), "turned", [`ปลายข้างซ้าย หน้า${nm[0]}`, `Left end, front${nm[1]}`], false, true); add(`end_lb${tag}`, half("l", false), R(zb, 1), "turned", [`ปลายข้างซ้าย หลัง${nm[0]}`, `Left end, back${nm[1]}`], false, true);
  };
  if (m.barrel) {
    const e = (id: PieceId, from: number, count: number, n = 6): SeamSide => ({ pid: RV + id, from, count, n });
    for (const [f, b, g, tag, nm, kind] of [["F", "B", "G", "", ["", ""], last], ...(l ? [["LF", "LB", "LG", "_in", [" (ซับ)", " (lining)"], m.merged() ? last : "turned"]] : [])] as [PieceId, PieceId, PieceId, string, L2, SeamKind][]) {
      add(`front${tag}`, e(f, 1, 3), e(b, 1, 3), kind, [`ตะเข็บก้น${nm[0]}`, `Bottom seam${nm[1]}`]);
      for (const [k, i, th, en] of [["l", 0, "ซ้าย", "left"], ["r", 4, "ขวา", "right"]] as const) { add(`end_${k}f${tag}`, e(f, i, 1), e(g, 0, 2, 5), kind, [`ตัวหน้ากับหัวท้าย${th}${nm[0]}`, `Front to ${en} end${nm[1]}`], k === "r"); add(`end_${k}b${tag}`, e(b, i, 1), e(g, 2, 2, 5), kind, [`ตัวหลังกับหัวท้าย${th}${nm[0]}`, `Back to ${en} end${nm[1]}`], k === "l"); }
    }
    if (l) for (const [id, a, c] of [["zip_f", "F", "LF"], ["zip_b", "B", "LB"]] as const) add(id, up(a), up(c), "turned", ["ปากกับซับ", "Mouth to lining"], false, true);
  } else if (m.tub) {
    const e = (id: PieceId, from: number, count: number, n = 6): SeamSide => ({ pid: RV + id, from, count, n });
    for (const [f, b, g, tag, nm, kind] of [["F", "B", "G", "", ["", ""], last], ...(l ? [["LF", "LB", "LG", "_in", [" (ซับ)", " (lining)"], m.merged() ? last : "turned"]] : [])] as [PieceId, PieceId, PieceId, string, L2, SeamKind][]) {
      add(`side_l${tag}`, e(f, 0, 1), e(b, 0, 1), kind, [`ข้างซ้าย${nm[0]}`, `Left side${nm[1]}`]); add(`side_r${tag}`, e(f, 4, 1), e(b, 4, 1), kind, [`ข้างขวา${nm[0]}`, `Right side${nm[1]}`]);
      add(`front${tag}`, e(f, 1, 3), e(g, 0, 2, 4), kind, [`ตัวหน้ากับก้น${nm[0]}`, `Front wall to base${nm[1]}`]); add(`around${tag}`, e(b, 1, 3), e(g, 2, 2, 4), kind, [`ตัวหลังกับก้น${nm[0]}`, `Back wall to base${nm[1]}`], true);
    }
  } else if (m.flat) { add("around", low("F"), low("B"), last, ["หน้ากับหลัง", "Front to back"]); if (l) add("lining", low("LF"), low("LB"), m.merged() ? last : "turned", ["ซับหน้ากับซับหลัง", "Lining front to back"]); }
  else ring("F", "B", "G", "ZF", "ZB", last, "", ["", ""]);
  if (l && !m.round && !m.flat) ring("LF", "LB", "LG", "LZ", "LZ", m.merged() ? last : "turned", "_in", [" (ซับ)", " (lining)"]);
  if (m.tote && l) { const t = (id: string, a: SeamSide, c: SeamSide) => add(id, a, c, "turned", ["ปากกระเป๋า", "Mouth"], false, true); t("mouth_f", up("F"), up("LF")); t("mouth_b", up("B"), up("LB")); if (!m.tub && !m.flat) { t("mouth_l", G("G", "l"), G("LG", "l")); t("mouth_r", G("G", "r"), G("LG", "r")); } }
  return { pieces, seams };
}
/** แถบกุ๊นที่ตัดเอง วางแถวใหม่ใต้ชุดนี้ · เลือกเทปสำเร็จไว้แล้ว = ไม่มีชิ้น (ความยาวอยู่ในรายการอะไหล่ของกระดานแทน) */
function tapePiece(state: ReverseState, pieces: ProjectPiece[], keep: ProjectPiece[], lang: 0 | 1) {
  const plan = bindStrips(state, modelFor(() => state).bindLen()); if (!plan) return;
  const q = plan.piece, prev = keep.find((p) => p.pid === `${RV}BN`), end = (p: ProjectPiece) => { const s = p.shape, ys = s.k === "path" ? s.nodes.map((n) => n.y) : s.k === "rect" ? [s.y + s.h] : [0]; return p.at[1] + Math.max(...ys); };
  pieces.push({ pid: `${RV}BN`, name: [q.name, q.nameEn][lang], count: q.count, allow: 0, shape: q.shape, holes: [], notches: [], at: prev ? prev.at : [0, n3(Math.max(0, ...pieces.map(end)) + 8)], grain: q.grain ?? null, inner: (q.inner ?? []).map((l) => ({ ...l, id: `rv_${l.id}`, name: ["แนวพับกุ๊น", "Binding fold"][lang] })), ...(prev?.mats?.length ? { mats: prev.mats } : {}), info: { ...(prev?.info ?? {}), role: "part" } });
}
/** ชิ้น + ตะเข็บสำหรับกระดาน ทุกทรง (keep = ชิ้นบนกระดานตอนนี้ เก็บวัสดุและตำแหน่งของชุดเดิม) */
export function reverseToProject(state: ReverseState, keep: ProjectPiece[] = [], lang: 0 | 1 = 0): { pieces: ProjectPiece[]; seams: Seam[] } {
  const out = state.shape === "flap" ? flapToProject(state, keep, lang) : shapeToProject(state, keep, lang);
  if (state.pk.length) pocketPieces(modelFor(() => state), out.pieces, out.seams, keep, lang);
  tapePiece(state, out.pieces, keep, lang);
  if (state.ad.length) addonLines(modelFor(() => state), out.pieces, lang);
  return out;
}
export type { SizeKey };
