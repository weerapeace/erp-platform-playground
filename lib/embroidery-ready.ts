/**
 * 🧵 ชุด R (2026-12-05 · ปรับ UX หน้าแก้ลายปัก) — ตัวช่วยคิดล้วน ไม่มีหน้าจอ
 *   readiness()      = ป้าย "พร้อมปัก %" + รายการปัญหา (ส่วนบาง/เล็ก · ฝียาว · ถมแคบ · ตัดด้ายเยอะ) พร้อมทางแก้ที่หน้าเรียกใช้
 *   guessPieceNames()= เดาชื่อชิ้นจากรูปทรง+ตำแหน่ง (วงรอบ · ตัวหนังสือ · เส้น · จุด …) แทน "ชิ้น 38" — ชื่อที่ผู้ใช้ตั้งเองใช้ก่อนเสมอ
 *   sequenceGroups() = รวมชิ้นเล็กสีเดียวกันที่ติดกันในลำดับปักเป็นกลุ่ม (เช่น ตัวหนังสือทั้งคำ) ให้รายการสั้นลง
 *   ใช้คู่ lib/embroidery (buildPlan · warningGroups) — ไม่แก้งาน ไม่แตะฝีเข็ม
 */
import { AUTO_SATIN_CAP, AUTO_SATIN_MAX, warningGroups, type BoxMm, type EmbPlan, type PieceInfo, type WarnGroup } from "./embroidery";

/** ทางแก้ (หน้าเป็นคนทำ · ย้อนกลับได้): grow = ขยายงาน · run/fill/skip = เปลี่ยนชนิดฝีทั้งกลุ่ม (skip = ไม่ปัก) · satin = ถมแคบ→ซิกแซก · split = แตกฝียาว · optimize = หาลำดับตัดด้ายน้อย */
export type ReadyFix = "grow" | "run" | "fill" | "skip" | "satin" | "split" | "optimize";
export type ReadyIssue = {
  key: string; level: "danger" | "warn";
  title: string;
  /** ชิ้นที่เกี่ยว (กดแล้วเลือกให้) · กรอบ = ซูมไป */ ids: string[]; box: BoxMm | null;
  fix: ReadyFix | null; fixLabel?: string;
  /** มาจากคำเตือนส่วนบาง/เล็ก (warningGroups) — ป๊อปทางแก้ทั้งหมดของหน้าใช้ต่อ */ group?: WarnGroup;
};

/** ตัดด้ายเกินนี้ = เตือน (เครื่องหยุดตัดบ่อย งานช้า ปลายด้ายเยอะ) */
export const READY_TRIMS_WARN = 15;

const unionBox = (bs: BoxMm[]): BoxMm | null => {
  if (!bs.length) return null;
  const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
  const x1 = Math.max(...bs.map((b) => b.x + b.w)), y1 = Math.max(...bs.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** ชิ้นที่มีฝียาวเกิน cap มม. (นับต่อชิ้นจากช่วงคำสั่งของชิ้น) */
export function longStitchPieces(plan: EmbPlan, cap = AUTO_SATIN_CAP): { id: string; n: number }[] {
  const out: { id: string; n: number }[] = [];
  for (const p of plan.pieces) {
    if (p.type === "skip") continue;
    let n = 0;
    for (let i = Math.max(1, p.cmdFrom); i < p.cmdTo && i < plan.cmds.length; i++) {
      const a = plan.cmds[i - 1], b = plan.cmds[i];
      if (b.t === "stitch" && (a.t === "stitch" || a.t === "jump") && Math.hypot(b.x - a.x, b.y - a.y) > cap) n++;
    }
    if (n) out.push({ id: p.id, n });
  }
  return out;
}

/**
 * พร้อมปัก % — เริ่ม 100 หักตามปัญหา (หนักก่อน) · 100 = ไม่เจออะไรที่ระบบรู้ว่าปักไม่สวย (ยังควรปักทดสอบ)
 *   satinSplit = ค่าแตกซิกแซกตอนนี้ (มากกว่า 6 = เสนอปุ่มแตกฝียาว)
 */
export function readiness(plan: EmbPlan, widthMm: number, opts: { satinSplit: number } = { satinSplit: 7 }): { score: number; issues: ReadyIssue[] } {
  const issues: ReadyIssue[] = [];
  let score = 100;
  const byId = new Map(plan.pieces.map((p) => [p.id, p]));
  // ส่วนบาง/เล็ก: จุดแรกหนักสุด จุดต่อไปหักน้อยลง (งานเล็ก ๆ หลายจุดไม่ทำให้คะแนนดิ่งจนดูไม่มีทางแก้)
  let nDanger = 0, nWarn = 0;
  for (const g of warningGroups(plan, widthMm)) {
    // ขยายงานเสนอเฉพาะเมื่อไม่เกิน 1.5 เท่าของขนาดตอนนี้ (โลโก้ 10 ซม. ขยายเป็น 35 ซม. ไม่ใช่ทางแก้จริง) · จุดจิ๋ว = ไม่ปัก · เส้นบาง = เดินเส้น
    const grow = g.fixWidthMm && g.fixWidthMm > widthMm && g.fixWidthMm <= widthMm * 1.5 ? g.fixWidthMm : null;
    const fix: ReadyFix = grow ? "grow" : g.kind === "wide" ? "fill" : g.kind === "tiny" ? "skip" : "run";
    const fixLabel = grow ? `ขยายงานเป็น ${(grow / 10).toFixed(1)} ซม.` : fix === "fill" ? "ถมเต็มทั้งกลุ่ม" : fix === "skip" ? "ไม่ปักส่วนนี้" : "เดินเส้นทั้งกลุ่ม";
    issues.push({ key: `g:${g.key}`, level: g.level, title: g.text, ids: g.ids, box: g.box, fix, fixLabel, group: g });
    if (g.level === "danger") nDanger++; else nWarn++;
  }
  if (nDanger) score -= Math.min(35, 10 + (nDanger - 1) * 3);
  if (nWarn) score -= Math.min(15, nWarn * 3);
  const long = longStitchPieces(plan);
  if (long.length) {
    const n = long.reduce((s, x) => s + x.n, 0);
    issues.push({
      key: "long", level: "warn", title: `ฝียาวเกิน ${AUTO_SATIN_CAP} มม. ${n.toLocaleString()} ฝี (${long.length} ชิ้น) — ด้ายหลวม เกี่ยวง่าย`,
      ids: long.map((x) => x.id), box: unionBox(long.map((x) => byId.get(x.id)!.box)),
      fix: opts.satinSplit > 6 ? "split" : null, fixLabel: "แตกฝีที่ยาวเกิน 6 มม.",
    });
    score -= Math.min(15, 3 + Math.ceil(n / 10));
  }
  const thin = plan.pieces.filter((p) => p.type === "fill" && p.width < AUTO_SATIN_MAX);
  if (thin.length) {
    issues.push({
      key: "thin", level: "warn", title: `${thin.length} ชิ้นแคบ (ต่ำกว่า ${AUTO_SATIN_MAX} มม.) แต่เป็นถมเต็ม — ขอบมักหยัก`,
      ids: thin.map((p) => p.id), box: unionBox(thin.map((p) => p.box)), fix: "satin", fixLabel: "เปลี่ยนเป็นซิกแซก",
    });
    score -= Math.min(12, thin.length * 2);
  }
  if (plan.trims >= READY_TRIMS_WARN) {
    issues.push({ key: "trims", level: "warn", title: `ตัดด้าย ${plan.trims} ครั้ง — เครื่องหยุดบ่อย งานช้า ปลายด้ายเยอะ`, ids: [], box: null, fix: "optimize", fixLabel: "หาลำดับที่ตัดด้ายน้อยลง" });
    score -= Math.min(10, 3 + Math.floor((plan.trims - READY_TRIMS_WARN) / 3));
  }
  issues.sort((a, b) => (a.level === b.level ? 0 : a.level === "danger" ? -1 : 1));
  return { score: Math.max(0, Math.min(100, Math.round(score))), issues };
}

// ───────── ชื่อชิ้น ─────────

/** ชื่อตั้งต้นที่ระบบใส่ตอนเปิดไฟล์ — ถือว่ายังไม่ได้ตั้งชื่อ */
export const isDefaultPieceName = (name: string) => !name.trim() || /^ชิ้น \d+$/.test(name.trim());

const ringArea = (r: [number, number][]) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); };

/** ตำแหน่งในงาน: บน/กลาง/ล่าง × ซ้าย/กลาง/ขวา (แบ่ง 3 ส่วนของกรอบงาน) */
function where(b: BoxMm, all: BoxMm): string {
  const cx = (b.x + b.w / 2 - all.x) / Math.max(all.w, 0.01), cy = (b.y + b.h / 2 - all.y) / Math.max(all.h, 0.01);
  const v = cy < 1 / 3 ? "บน" : cy > 2 / 3 ? "ล่าง" : "";
  const h = cx < 1 / 3 ? "ซ้าย" : cx > 2 / 3 ? "ขวา" : "";
  return v + h || "กลาง";
}

/** เดาชื่อทุกชิ้น (id → ชื่อ) — ใช้เฉพาะชิ้นที่ยังเป็นชื่อตั้งต้น · ชื่อซ้ำกันได้ (หน้าแสดงลำดับคู่กัน) */
export function guessPieceNames(plan: EmbPlan): Record<string, string> {
  const ps = plan.pieces;
  const all = unionBox(ps.map((p) => p.box)) ?? { x: 0, y: 0, w: 1, h: 1 };
  const out: Record<string, string> = {};
  for (const p of ps) {
    const b = p.box, big = Math.max(b.w, b.h), small = Math.max(0.01, Math.min(b.w, b.h));
    let base: string;
    const rings = p.rings.filter((r) => r.length > 2);
    const areas = rings.map(ringArea).sort((x, y) => y - x);
    const hole = areas.length > 1 ? areas[1] / Math.max(areas[0], 1e-6) : 0;
    // ตัวหนังสือ: มีชิ้นสูงพอ ๆ กันเรียงแถวเดียวกันอย่างน้อย 2 ชิ้น และเล็กเมื่อเทียบกับงาน
    const cy = b.y + b.h / 2;
    const rowMates = b.h < all.h * 0.4 ? ps.filter((q) => q !== p && q.type !== "skip" && Math.abs(q.box.y + q.box.h / 2 - cy) < b.h * 0.35 && Math.abs(q.box.h - b.h) < b.h * 0.35).length : 0;
    if (big < 2) base = "จุด";
    else if (hole > 0.35 && b.w > all.w * 0.45 && b.h > all.h * 0.45) base = b.w / small > 1.6 || b.h / small > 1.6 ? "กรอบ" : "วงรอบ";
    else if (p.type === "run" || p.type === "run3") base = "เส้น";
    else if (rowMates >= 2) base = "ตัวหนังสือ";
    else if (big / small > 3.5) base = p.width < 1.6 ? "เส้น" : "แถบ";
    else base = hole > 0.2 ? "วง" : "รูปทรง";
    const pos = base === "วงรอบ" || base === "กรอบ" ? "" : where(b, all);
    out[p.id] = pos && pos !== "กลาง" ? `${base}${pos}` : base;
  }
  return out;
}

/** ชื่อที่โชว์: ชื่อที่ตั้งเอง > ชื่อเดา */
export const pieceLabel = (p: Pick<PieceInfo, "id" | "name">, guessed: Record<string, string>) => (isDefaultPieceName(p.name) ? guessed[p.id] ?? p.name : p.name);

// ───────── กลุ่มในลำดับปัก ─────────

/** ชิ้นเล็กกว่านี้ (มม. ด้านยาว) ถึงรวมกลุ่ม */
const GROUP_MAX_MM = 12;
/** ห่างกันไม่เกินนี้ (มม.) = ติดกัน */
const GROUP_GAP_MM = 1.5;

/** ช่วง [from, to] ในลำดับปักที่ควรพับเป็นกลุ่ม (≥ 3 ชิ้นต่อกัน สีเดียว ชนิดฝีเดียว ชิ้นเล็ก ติดกัน หรือปักรวมผืนเดียวกัน) */
export function sequenceGroups(pieces: PieceInfo[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const near = (a: PieceInfo, b: PieceInfo) => {
    if (a.mergedInto && (a.mergedInto === b.mergedInto || a.mergedInto === b.id)) return true;
    if (b.mergedInto && b.mergedInto === a.id) return true;
    const gx = Math.max(0, Math.max(a.box.x, b.box.x) - Math.min(a.box.x + a.box.w, b.box.x + b.box.w));
    const gy = Math.max(0, Math.max(a.box.y, b.box.y) - Math.min(a.box.y + a.box.h, b.box.y + b.box.h));
    return gx <= GROUP_GAP_MM && gy <= GROUP_GAP_MM;
  };
  const ok = (p: PieceInfo) => p.type !== "skip" && (Math.max(p.box.w, p.box.h) <= GROUP_MAX_MM || !!p.mergedInto || !!p.mergedCount);
  let i = 0;
  while (i < pieces.length) {
    let j = i;
    if (ok(pieces[i])) {
      while (j + 1 < pieces.length && ok(pieces[j + 1]) && pieces[j + 1].color === pieces[i].color && pieces[j + 1].type === pieces[i].type && near(pieces[j], pieces[j + 1])) j++;
    }
    if (j - i + 1 >= 3) out.push({ from: i, to: j });
    i = j + 1;
  }
  return out;
}
