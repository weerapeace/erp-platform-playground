/**
 * 🧵 ชุด R (2026-12-05 · ปรับ UX หน้าแก้ลายปัก) — ตัวช่วยคิดล้วน ไม่มีหน้าจอ
 *   readiness()      = ป้าย "พร้อมปัก %" + รายการปัญหา (ส่วนบาง/เล็ก · ฝียาว · ถมแคบ · ตัดด้ายเยอะ) พร้อมทางแก้ที่หน้าเรียกใช้
 *   guessPieceNames()= เดาชื่อชิ้นจากรูปทรง+ตำแหน่ง (วงรอบ · ตัวหนังสือ · เส้น · จุด …) แทน "ชิ้น 38" — ชื่อที่ผู้ใช้ตั้งเองใช้ก่อนเสมอ
 *   sequenceGroups() = รวมชิ้นเล็กสีเดียวกันที่ติดกันในลำดับปักเป็นกลุ่ม (เช่น ตัวหนังสือทั้งคำ) ให้รายการสั้นลง
 *   ใช้คู่ lib/embroidery (buildPlan · warningGroups) — ไม่แก้งาน ไม่แตะฝีเข็ม
 */
import { AUTO_SATIN_CAP, AUTO_SATIN_MAX, warningGroups, type BoxMm, type EmbPlan, type PieceInfo, type WarnGroup } from "./embroidery";

/** ทางแก้ (หน้าเป็นคนทำ · ย้อนกลับได้): dense = ทำให้ชิ้นที่โปร่งแน่นขึ้น (ชุด T) · grow = ขยายงาน · run/fill/skip = เปลี่ยนชนิดฝีทั้งกลุ่ม (skip = ไม่ปัก) · satin = ถมแคบ→ซิกแซก · split = แตกฝียาว · optimize = หาลำดับตัดด้ายน้อย */
export type ReadyFix = "grow" | "run" | "fill" | "skip" | "satin" | "split" | "optimize" | "dense";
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
export function readiness(plan: EmbPlan, widthMm: number, opts: { satinSplit: number; density?: ReturnType<typeof densityReport> | null } = { satinSplit: 7 }): { score: number; issues: ReadyIssue[] } {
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
  // ชุด T: ชิ้นถม/ซิกแซกที่โปร่ง (แดง) + รูโหว่ในชิ้น
  if (opts.density) {
    const low = opts.density.pieces.filter((p) => p.level === "low");
    if (low.length) {
      issues.push({ key: "sparse", level: "warn", title: `${low.length} ชิ้นถมโปร่ง (ด้ายน้อยกว่า ${DENSE_LOW} มม. ต่อ ตร.มม.) — เห็นเนื้อผ้าทะลุ`, ids: low.map((p) => p.id), box: unionBox(low.map((p) => byId.get(p.id)!.box)), fix: "dense", fixLabel: "ทำให้แน่นขึ้น" });
      score -= Math.min(10, low.length * 2);
    }
    const holes = opts.density.holes;
    if (holes.length) {
      issues.push({ key: "holes", level: "warn", title: `รูโหว่ในชิ้น ${holes.length} จุด (ตรงที่ไม่มีด้ายเลย) — มักเกิดจากส่วนที่ถูกตัดทิ้งหรือช่องไฟกว้างไป`, ids: [...new Set(holes.map((h) => h.id))], box: unionBox(holes.map((h) => h.box)), fix: null });
      score -= Math.min(6, holes.length * 2);
    }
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

// ───────── ความแน่นรายชิ้น + รูโหว่ (ชุด T) ─────────

/** ความแน่น (ด้ายยาวกี่ มม. ต่อพื้นที่ 1 ตร.มม.) ต่ำกว่านี้ = โปร่ง (แดง) · ต่ำกว่า DENSE_OK = พอใช้ (เหลือง) · ไฟล์ร้านแน่น ≈ 5 */
export const DENSE_LOW = 2.6;
export const DENSE_OK = 3.6;
/** รูโหว่ = จุดในชิ้นที่ไม่มีด้ายเลย (ห่างขอบ ≥ 1 มม.) รวมกันตั้งแต่กี่ ตร.มม. */
export const HOLE_MIN_MM2 = 2;
export type DensityLevel = "low" | "mid" | "ok";
export type PieceDensity = { id: string; density: number; level: DensityLevel };
export type DensityHole = { key: string; id: string; box: BoxMm; area: number };
export const densityLevel = (d: number): DensityLevel => (d < DENSE_LOW ? "low" : d < DENSE_OK ? "mid" : "ok");

/**
 * วัดความแน่นของทุกชิ้นถมเต็ม/ซิกแซกจากฝีจริงในแผน (ตาราง 0.5 มม. · ความแน่นต่อช่อง = ด้ายในช่องรอบ ๆ 3×3 ÷ 2.25 ตร.มม.)
 *   ชิ้น = ค่ากลางของช่องด้านในชิ้น (ห่างขอบ ≥ 1 มม. · ชิ้นแคบใช้ทุกช่อง) · นับด้ายทุกสีที่ทับอยู่ (ส่วนที่สีอื่นปักทับไม่ถือว่าโปร่ง)
 *   รูโหว่ = ช่องด้านในที่ไม่มีด้ายผ่านเลย ติดกันรวม ≥ HOLE_MIN_MM2
 *   cmds = ฝีที่ใช้วัด (ไม่ส่ง = ฝีของแผนเอง · ส่งฝีไฟล์ร้านมาเทียบได้)
 */
export function densityReport(plan: EmbPlan, cmds: EmbPlan["cmds"] = plan.cmds): { pieces: PieceDensity[]; holes: DensityHole[] } {
  const ps = plan.pieces.filter((p) => (p.type === "fill" || p.type === "satin") && p.rings.length);
  if (!ps.length) return { pieces: [], holes: [] };
  const all = unionBox(ps.map((p) => p.box))!;
  const G = 0.5, x0 = all.x - 1, y0 = all.y - 1;
  const W = Math.ceil((all.w + 2) / G), H = Math.ceil((all.h + 2) / G);
  const thread = new Float32Array(W * H);
  let px = 0, py = 0;
  for (const c of cmds) {
    if (c.t === "stitch") {
      const L = Math.hypot(c.x - px, c.y - py), n = Math.max(1, Math.ceil(L / 0.1));
      for (let k = 0; k < n; k++) {
        const i = Math.floor((px + ((c.x - px) * (k + 0.5)) / n - x0) / G), j = Math.floor((py + ((c.y - py) * (k + 0.5)) / n - y0) / G);
        if (i >= 0 && j >= 0 && i < W && j < H) thread[j * W + i] += L / n;
      }
    }
    px = c.x; py = c.y;
  }

  const pieces: PieceDensity[] = [], holes: DensityHole[] = [];
  for (const p of ps) {
    const i0 = Math.max(0, Math.floor((p.box.x - x0) / G)), i1 = Math.min(W - 1, Math.ceil((p.box.x + p.box.w - x0) / G));
    const j0 = Math.max(0, Math.floor((p.box.y - y0) / G)), j1 = Math.min(H - 1, Math.ceil((p.box.y + p.box.h - y0) / G));
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    if (w <= 0 || h <= 0) continue;
    // ช่องในชิ้น: ไล่ทีละแถว หาจุดตัดขอบครั้งเดียว (คู่คี่) — เร็วกว่าเช็กทีละช่อง
    const m = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) {
      const y = y0 + (j0 + j + 0.5) * G, xs: number[] = [];
      for (const r of p.rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xa, ya] = r[a], [xb, yb] = r[b]; if ((ya > y) !== (yb > y)) xs.push(xb + ((y - yb) * (xa - xb)) / (ya - yb)); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil((xs[k] - x0) / G - 0.5 - i0)); i < w && x0 + (i0 + i + 0.5) * G <= xs[k + 1]; i++) m[j * w + i] = 1;
    }
    /** ความแน่นที่ช่อง: ด้ายในช่องรอบ ๆ 3×3 เฉพาะช่องที่อยู่ในชิ้น ÷ พื้นที่ช่องเหล่านั้น (ชิ้นแคบไม่ถูกผ้าเปล่าข้าง ๆ ดึงค่าลง) */
    const dens = (k: number) => { const ci = k % w, cj = (k - ci) / w; let s = 0, n = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= w || b >= h || !m[b * w + a]) continue; s += thread[(j0 + b) * W + i0 + a]; n++; } return n ? s / (n * G * G) : 0; };
    // หดเข้า 2 ช่อง (1 มม.) = ด้านใน
    let core = m;
    for (let pass = 0; pass < 2; pass++) {
      const nx = new Uint8Array(w * h);
      for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; nx[k] = core[k] & core[k - 1] & core[k + 1] & core[k - w] & core[k + w]; }
      core = nx;
    }
    const pick = core.some((v) => v) ? core : m;
    const ds: number[] = [];
    for (let k = 0; k < pick.length; k++) if (pick[k]) ds.push(dens(k));
    if (!ds.length) continue;
    ds.sort((a, b) => a - b);
    const d = Math.round(ds[Math.floor(ds.length / 2)] * 10) / 10;
    pieces.push({ id: p.id, density: d, level: densityLevel(d) });
    // รูโหว่: ช่องด้านในที่ไม่มีด้าย ติดกัน 4 ทิศ
    const seen = new Uint8Array(w * h);
    for (let k = 0; k < core.length; k++) {
      if (!core[k] || seen[k] || thread[(j0 + Math.floor(k / w)) * W + i0 + (k % w)] > 0) continue;
      const st = [k]; seen[k] = 1; let n = 0, a0 = w, a1 = 0, b0 = h, b1 = 0;
      while (st.length) {
        const q = st.pop()!, qi = q % w, qj = (q - qi) / w; n++;
        a0 = Math.min(a0, qi); a1 = Math.max(a1, qi); b0 = Math.min(b0, qj); b1 = Math.max(b1, qj);
        for (const nb of [q - 1, q + 1, q - w, q + w]) {
          if (nb < 0 || nb >= core.length || seen[nb] || !core[nb] || Math.abs((nb % w) - qi) > 1) continue;
          if (thread[(j0 + Math.floor(nb / w)) * W + i0 + (nb % w)] > 0) continue;
          seen[nb] = 1; st.push(nb);
        }
      }
      const area = n * G * G;
      if (area >= HOLE_MIN_MM2) holes.push({ key: `${p.id}:${k}`, id: p.id, area: Math.round(area * 10) / 10, box: { x: x0 + (i0 + a0) * G, y: y0 + (j0 + b0) * G, w: (a1 - a0 + 1) * G, h: (b1 - b0 + 1) * G } });
    }
  }
  return { pieces, holes };
}
