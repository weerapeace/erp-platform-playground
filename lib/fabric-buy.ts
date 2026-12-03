/**
 * "คิดผ้าก่อนซื้อ" (ของกลาง · สูตรล้วน ไม่มีหน้าจอ) — หน้า /fabric-calc แท็บ "คิดผ้าก่อนซื้อ"
 *
 * เจ้าของสั่ง 2026-11-13: คำนวณผ้าก่อนซื้อว่าใช้เท่าไหร่ (ยังไม่มีใบสั่งผลิต) แบบละเอียด
 * ตัววางผ้าจริง = packFabric (lib/fabric-calc — ตัวเดียวกับใบสั่งผลิต/วางแผนตัดผ้า/ใบงานออกแบบ) ไฟล์นี้แค่เพิ่มเรื่อง "ซื้อ":
 *   - หักริมผ้า (หน้ากว้างใช้ได้จริง = หน้ากว้างเต็ม − ริม)
 *   - เผื่อหดตัว % (ขยายชิ้นตัดทั้งกว้างและยาวก่อนวาง)
 *   - เผื่อเสีย % (หัว-ท้ายม้วน/ตำหนิ) → ส่งให้ packFabric บวกเอง
 *   - หน่วยซื้อ หลา/เมตร (ผ้าผืน = ผืน) + ปัดขึ้น (ไม่ปัด / หน่วยเต็ม / ม้วนเต็ม)
 *   - ราคา → งบ · หักสต็อก → ต้องซื้อเพิ่ม
 *   - เทียบหลายหน้ากว้าง (ผ้าหน้าไหนถูกสุด)
 * เทสต์: lib/__tests__/fabric-buy.test.ts
 */
import { packFabric, YARD_CM, type FabricPiece, type FabricResult } from "./fabric-calc";

export type BuyPiece = {
  key: string;
  label: string;
  width_cm: number;
  length_cm: number;
  per_unit: number;      // ชิ้นต่อ 1 ใบ (ตัว)
  no_rotate?: boolean;   // ชิ้นนี้ห้ามหมุน (ตามลาย/เกรน)
  match?: boolean;       // ต้องตรงลาย (ใช้กับ repeat_cm) → ความยาวปัดขึ้นเป็นรอบลาย + ห้ามหมุน
  outline?: [number, number][] | null;   // ชิ้นทรงพิเศษ: จุดรอบเส้นตัด (ซม. เริ่ม 0,0) — กว้าง/ยาว = กรอบของรูป · วางตามรูปจริงด้วย lib/pattern-nest
  shape?: unknown;       // ข้อมูลชิ้นของตัววาด (ShapeEditor EditorPiece) ไว้เปิดแก้ต่อ
  total?: number;        // จำนวนชิ้นทั้งงาน (ถ้าใส่ = ใช้แทน per_unit × qty — โหมดทั้งตระกูลที่แต่ละสีจำนวนไม่เท่ากัน)
};

export type BuyUnit = "yd" | "m";
export type BuyRound = "none" | "unit" | "roll";

export type BuyInput = {
  pieces: BuyPiece[];
  qty: number;                     // จำนวนผลิต (ใบ)
  face_width_cm: number;           // หน้ากว้างเต็ม
  trim_cm?: number;                // หักริม รวม 2 ข้าง
  form?: "roll" | "sheet";         // ม้วน / ผืน
  sheet_length_cm?: number | null; // ผ้าผืน: ความยาวต่อผืน
  allow_rotate?: boolean;          // ทางผ้า: หมุนชิ้นได้ไหม (ผ้าเรียบ = ได้)
  gap_cm?: number;                 // เว้นระหว่างชิ้น
  waste_pct?: number;              // เผื่อเสีย %
  shrink_pct?: number;             // ผ้าหดตัว %
  repeat_cm?: number;              // ลายซ้ำ (ซม. ตามความยาวผ้า) — ชิ้นที่ match ต้องยาวเป็นจำนวนเท่าของรอบลาย
  unit?: BuyUnit;                 // ซื้อเป็น หลา/เมตร (ผ้าม้วน)
  round?: BuyRound;                // ปัดขึ้น
  roll_length?: number | null;     // 1 ม้วนยาวกี่ "หน่วยซื้อ"
  price?: number | null;           // ราคาต่อหน่วยซื้อ (บาท)
  stock?: number | null;           // สต็อกคงเหลือ (หน่วยซื้อเดียวกัน)
  /**
   * ตัดเป็นแผ่นก่อน (ผ้าม้วน · ใช้บล็อกตัด — เจ้าของขอ 2026-12-01): ตัดม้วนเป็นแผ่นยาวไม่เกิน max_cm แล้วค่อยตัดชิ้นจากแผ่น
   *   แต่ละแผ่นเสียขอบบน + ล่าง ข้างละ edge_cm · ระบบลองความยาวแผ่นทีละ 1 ซม. เลือกแบบที่ใช้ผ้ารวมน้อยสุด · length_cm = ผู้ใช้เลือกเอง
   */
  panel?: PanelInput | null;
};
export type PanelInput = { max_cm: number; edge_cm?: number; length_cm?: number | null;
  /** ใช้ length_cm ตายตัว ไม่ลองความยาวอื่น/ไม่เทียบตัดต่อเนื่อง (ตัวค้นย้อนกลับใช้ — เร็ว) */
  fixed?: boolean };
/** ผลตัดเป็นแผ่น */
export type PanelOption = { length_cm: number; sheets: number; total_cm: number };
export type PanelResult = {
  length_cm: number; sheets: number; edge_cm: number;
  usable_len_cm: number;          // ยาวที่วางชิ้นได้จริงต่อแผ่น (หักขอบบนล่าง)
  picked: boolean;                // ผู้ใช้เลือกความยาวเอง
  options: PanelOption[];         // ทุกความยาวที่ลอง เรียงใช้ผ้าน้อย → มาก
  continuous_cm: number;          // ถ้าตัดต่อเนื่องทั้งม้วน ยาวเท่าไหร่ (เทียบ)
};

/**
 * วิธีแก้เมื่อคิดไม่ได้ (เจ้าของขอ 2026-12-03 "ถ้าเกินผ้าต้องบอกด้วยว่าแก้ตรงไหน")
 *   set = ปุ่มแก้ทันที (ตั้งค่าที่ทำให้คิดได้) · goto = ปุ่มพาไปช่องนั้น (หน้าจอหา data-fix="target" / "piece:<key>")
 */
export type FixTarget = "qty" | "have" | "face" | "trim" | "sheet_len" | "pieces" | "piece" | "panel_max" | "panel_edge" | "panel_mode" | "rotate";
export type FixPatch = { panel_max?: number; panel_off?: true; allow_rotate?: true; trim_cm?: number; piece_rotate?: string };
export type FixAction =
  | { kind: "set"; label: string; patch: FixPatch }
  | { kind: "goto"; label: string; target: FixTarget; piece_key?: string };
export type BuyFix = { title: string; detail?: string; piece?: { key: string; label: string }; actions: FixAction[] };

export type BuyResult = {
  ok: boolean;
  error?: string;
  /** คิดไม่ได้ → บอกว่าเพราะอะไร + ปุ่มแก้ */
  fix?: BuyFix;
  usable_width_cm: number;         // หน้ากว้างใช้ได้จริง
  unit_label: string;              // หลา / เมตร / ผืน
  total_pieces: number;
  used_length_cm: number;          // ความยาวที่วางจริง (ก่อนเผื่อเสีย)
  need: number;                    // ต้องใช้ (รวมเผื่อเสีย · ยังไม่ปัด) ในหน่วยซื้อ
  need_rounded: number;            // ต้องใช้ (ปัดแล้ว)
  rolls: number | null;            // ต้องใช้กี่ม้วน (ถ้ารู้ความยาวม้วน)
  per_unit: number;                // ใช้ต่อ 1 ใบ (หน่วยซื้อ)
  per_unit_cm: number;             // ใช้ต่อ 1 ใบ (ซม. ความยาวผ้า)
  efficiency_pct: number;          // ใช้ผ้าคุ้มกี่ % (ไม่รวมเผื่อเสีย)
  naive: number;                   // วิธีเดิม (พื้นที่ ÷ หน้ากว้าง) ไว้เทียบ
  stock: number;
  to_buy: number;                  // ต้องซื้อเพิ่ม (หักสต็อก · ปัดแล้ว)
  cost_total: number | null;       // ค่าผ้าทั้งหมดที่ใช้ (ไม่ปัด) = ต้นทุนผ้าของงานนี้
  cost_buy: number | null;         // งบซื้อเพิ่ม = to_buy × ราคา
  cost_per_unit: number | null;    // ค่าผ้าต่อ 1 ใบ
  layout: FabricResult | null;
  /** ตัดเป็นแผ่นก่อน (มีเฉพาะตอนเปิดโหมดนี้) — layout เป็นแบบผืน ยาวผืนละ usable_len_cm */
  panel?: PanelResult | null;
};

/** ความยาวผืนสำหรับวาดผัง: ตัดเป็นแผ่น = ยาวที่วางได้ต่อแผ่น · ผ้าผืน = ยาวผืน · ม้วน = null */
export function layoutSheetLen(i: BuyInput, r: BuyResult): number | null {
  if (r.panel) return r.panel.usable_len_cm;
  return i.form === "sheet" ? Number(i.sheet_length_cm) || null : null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const EPS = 1e-6;

/** ปัดขึ้นตามโหมด — none = 2 ตำแหน่ง · unit = หน่วยเต็ม · roll = ม้วนเต็ม (ไม่รู้ความยาวม้วน = หน่วยเต็ม) */
export function roundBuy(v: number, round: BuyRound, rollLength?: number | null): number {
  if (v <= 0) return 0;
  if (round === "none") return r2(v);
  if (round === "roll" && rollLength && rollLength > 0) return Math.ceil(v / rollLength - EPS) * rollLength;
  return Math.ceil(v - EPS);
}

/** หน่วยของวัตถุดิบ (ชื่อหน่วยใน SKU) → หน่วยซื้อที่เทียบได้ · ไม่รู้จัก = null */
export function unitFromUomName(name: string | null | undefined): BuyUnit | null {
  const s = (name ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s.includes("หลา") || s === "yd" || s === "yard" || s === "yards") return "yd";
  if (s.includes("เมตร") || s === "ม." || s === "m" || s === "meter" || s === "metre") return "m";
  return null;
}

/** แปลงปริมาณความยาวผ้าระหว่างหลา ↔ เมตร */
export function convertLength(v: number, from: BuyUnit, to: BuyUnit): number {
  if (from === to) return v;
  return from === "yd" ? (v * YARD_CM) / 100 : (v * 100) / YARD_CM;
}

// จำผลล่าสุดไม่กี่ชุด (ตัวค้นย้อนกลับกับหน้าจอคิดจำนวนเดียวกันซ้ำ · ตัดเป็นแผ่นล็อตใหญ่คิดนาน)
const calcCache = new Map<string, BuyResult>();
export function calcFabricBuy(i: BuyInput): BuyResult {
  let key = "";
  try { key = JSON.stringify(i); } catch { return calcFabricBuyRaw(i); }
  const hit = calcCache.get(key);
  if (hit) return hit;
  const r = calcFabricBuyRaw(i);
  calcCache.set(key, r);
  if (calcCache.size > 12) calcCache.delete(calcCache.keys().next().value as string);
  return r;
}

function calcFabricBuyRaw(i: BuyInput): BuyResult {
  const qty = Math.max(0, Math.floor(Number(i.qty) || 0));
  const face = Number(i.face_width_cm) || 0;
  const trim = Math.max(0, Number(i.trim_cm) || 0);
  const usable = face - trim;
  const sheet = i.form === "sheet";
  const sheetLen = sheet ? Number(i.sheet_length_cm) || 0 : 0;
  const unit: BuyUnit = i.unit === "m" ? "m" : "yd";
  const unitCm = unit === "m" ? 100 : YARD_CM;
  const unitLabel = sheet ? "ผืน" : unit === "m" ? "เมตร" : "หลา";
  const shrinkK = 1 + Math.max(0, Number(i.shrink_pct) || 0) / 100;
  const waste = Math.max(0, Number(i.waste_pct) || 0);
  const round: BuyRound = i.round ?? "unit";
  const rollLen = !sheet && Number(i.roll_length) > 0 ? Number(i.roll_length) : null;
  const price = Number(i.price) > 0 ? Number(i.price) : null;
  const stock = Math.max(0, Number(i.stock) || 0);

  const empty = (error: string, fix?: BuyFix): BuyResult => ({
    ok: false, error, fix: fix ?? { title: error, actions: [] }, usable_width_cm: usable, unit_label: unitLabel, total_pieces: 0, used_length_cm: 0,
    need: 0, need_rounded: 0, rolls: null, per_unit: 0, per_unit_cm: 0, efficiency_pct: 0, naive: 0,
    stock, to_buy: 0, cost_total: null, cost_buy: null, cost_per_unit: null, layout: null,
  });
  const go = (label: string, target: FixTarget, piece_key?: string): FixAction => ({ kind: "goto", label, target, ...(piece_key ? { piece_key } : {}) });
  if (qty <= 0) return empty("ใส่จำนวนที่จะผลิตก่อน", { title: "ยังไม่ได้ใส่จำนวนผลิต", actions: [go("ไปที่ช่อง “จำนวนผลิต”", "qty")] });
  if (face <= 0) return empty("ใส่หน้ากว้างผ้าก่อน", { title: "ยังไม่ได้ใส่หน้ากว้างผ้า", actions: [go("ไปที่ช่อง “หน้ากว้าง”", "face")] });
  if (usable <= 0) return empty("หักริมมากกว่าหน้ากว้างผ้า", { title: "หักริมมากกว่าหน้ากว้างผ้า",
    detail: `หน้ากว้าง ${r2(face)} ซม. แต่หักริมรวม ${r2(trim)} ซม. — เหลือหน้าใช้ได้ ${r2(usable)} ซม.`,
    actions: [{ kind: "set", label: "ตั้งหักริม = 0", patch: { trim_cm: 0 } }, go("ไปที่ช่อง “หักริม”", "trim"), go("ไปที่ช่อง “หน้ากว้าง”", "face")] });
  if (sheet && sheetLen <= 0) return empty("ผ้าผืน: ใส่ความยาวต่อผืนก่อน", { title: "ผ้าผืน: ยังไม่ได้ใส่ความยาวต่อผืน", actions: [go("ไปที่ช่อง “ผืนยาว”", "sheet_len")] });

  // ชิ้นที่ต้องตัดทั้งหมด (ขยายตามหดตัว · ชิ้นตรงลาย = ยาวปัดขึ้นเป็นรอบลาย + ห้ามหมุน)
  const repeat = Math.max(0, Number(i.repeat_cm) || 0);
  const pieces: FabricPiece[] = i.pieces
    .filter((p) => Number(p.width_cm) > 0 && Number(p.length_cm) > 0 && (Number(p.total) > 0 || Number(p.per_unit) > 0))
    .map((p) => {
      const matched = repeat > 0 && !!p.match;
      const len = Number(p.length_cm) * shrinkK;
      return {
        key: p.key, label: p.label || `${p.width_cm}×${p.length_cm}`,
        width_cm: r2(Number(p.width_cm) * shrinkK),
        length_cm: matched ? Math.ceil(len / repeat - EPS) * repeat : r2(len),
        qty: Math.round(Number(p.total) > 0 ? Number(p.total) : Number(p.per_unit) * qty),
        noRotate: !!p.no_rotate || matched,
      };
    });
  if (pieces.length === 0) return empty("ใส่ชิ้นตัด (กว้าง × ยาว × ชิ้นต่อใบ) อย่างน้อย 1 ชิ้น", { title: "ยังไม่มีชิ้นตัด", detail: "ใส่กว้าง × ยาว × ชิ้นต่อใบ อย่างน้อย 1 ชิ้น", actions: [go("ไปที่ตารางชิ้นตัด", "pieces")] });

  // ชิ้นกว้างเกินหน้าผ้า (หมุนแล้วก็ไม่ลง) → บอกชิ้น + ทางแก้ (ริม / หมุน / ขนาดชิ้น / หน้ากว้าง)
  const rotAll = i.allow_rotate !== false;
  const narrow = (p: FabricPiece) => Math.min(p.width_cm, rotAll && !p.noRotate ? p.length_cm : p.width_cm);
  const wide = pieces.find((p) => narrow(p) > usable + EPS);
  if (wide) {
    const w = narrow(wide), shr = shrinkK > 1 ? " (รวมเผื่อหด)" : "";
    const acts: FixAction[] = [];
    const fitRot = Math.min(wide.width_cm, wide.length_cm) <= usable + EPS;
    if (fitRot && !rotAll && !wide.noRotate) acts.push({ kind: "set", label: "เปลี่ยนทางผ้าเป็น “หมุนได้”", patch: { allow_rotate: true } });
    if (fitRot && rotAll && wide.noRotate && !(repeat > 0 && i.pieces.find((x) => x.key === wide.key)?.match)) acts.push({ kind: "set", label: `ให้ชิ้น “${wide.label}” หมุนได้`, patch: { piece_rotate: wide.key } });
    if (trim > 0 && w <= face + EPS) acts.push({ kind: "set", label: `ลดหักริมเหลือ ${r2(Math.max(0, Math.floor((face - w) * 10) / 10))} ซม.`, patch: { trim_cm: Math.max(0, Math.floor((face - w) * 10) / 10) } });
    acts.push(go(`แก้ขนาดชิ้น “${wide.label}”`, "piece", wide.key), go("ไปที่ช่อง “หน้ากว้าง”", "face"));
    if (trim > 0) acts.push(go("ไปที่ช่อง “หักริม”", "trim"));
    return empty(`ชิ้น "${wide.label}" กว้าง ${r2(w)} ซม. เกินหน้าผ้าใช้ได้ ${r2(usable)} ซม.`, {
      title: "ชิ้นกว้างเกินหน้าผ้า", piece: { key: wide.key, label: wide.label },
      detail: `ชิ้น “${wide.label}” กว้าง ${r2(w)} ซม.${shr} แต่หน้าผ้าใช้ได้จริง ${r2(usable)} ซม. (หน้ากว้าง ${r2(face)} − หักริม ${r2(trim)})`,
      actions: acts,
    });
  }

  // ── ตัดเป็นแผ่นก่อน (ผ้าม้วน) ──
  const pMax = !sheet && i.panel ? Number(i.panel.max_cm) || 0 : 0;
  if (pMax > 0) {
    const edge = Math.max(0, Number(i.panel!.edge_cm) || 0);
    const rotateOk = i.allow_rotate !== false;
    const gap = Math.max(0, Number(i.gap_cm) || 0);
    // แผ่นต้องยาวพอให้ชิ้นที่ยาวสุด (ตามที่วางได้) ลงได้
    let longest: FabricPiece | null = null;
    const minLen = pieces.reduce((m, p) => {
      const opts = [p.width_cm <= usable + EPS ? p.length_cm : Infinity, rotateOk && !p.noRotate && p.length_cm <= usable + EPS ? p.width_cm : Infinity];
      const v0 = Math.min(...opts), v = isFinite(v0) ? v0 : p.length_cm;
      if (v > m) longest = p;
      return Math.max(m, v);
    }, 0);
    const from = Math.ceil(minLen + 2 * edge - EPS), to = Math.floor(pMax + EPS);
    const panelFixActs = (extra: FixAction[]): FixAction[] => [...extra, go("ไปที่ช่อง “แผ่นยาวไม่เกิน”", "panel_max"), ...(edge > 0 ? [go("ไปที่ช่อง “เสียขอบ”", "panel_edge")] : []), { kind: "set", label: "เปลี่ยนเป็นตัดต่อเนื่องทั้งม้วน", patch: { panel_off: true } }];
    if (from > to) {
      const lp = longest as FabricPiece | null;
      return empty(`ชิ้นยาวสุด ${r2(minLen)} ซม. + ขอบ ${r2(edge * 2)} ซม. เกินแผ่นยาวไม่เกิน ${r2(pMax)} ซม.`, {
        title: "ชิ้นยาวเกินแผ่น", ...(lp ? { piece: { key: lp.key, label: lp.label } } : {}),
        detail: `${lp ? `ชิ้น “${lp.label}” ` : "ชิ้นที่ยาวสุด "}ยาว ${r2(minLen)} ซม.${shrinkK > 1 ? " (รวมเผื่อหด)" : ""} + เสียขอบบน-ล่าง ${r2(edge * 2)} ซม. = ต้องใช้แผ่นยาวอย่างน้อย ${from} ซม. แต่ตั้ง “แผ่นยาวไม่เกิน” ไว้ ${r2(pMax)} ซม.`,
        actions: panelFixActs([{ kind: "set", label: `ตั้งแผ่นยาวไม่เกิน = ${from} ซม.`, patch: { panel_max: from } }, ...(lp ? [go(`แก้ขนาดชิ้น “${lp.label}”`, "piece", lp.key)] : [])]),
      });
    }
    const step = Math.max(1, Math.ceil((to - from + 1) / 160));   // ลองไม่เกิน ~160 ความยาว
    const packAt = (L: number, ps: FabricPiece[]) => packFabric({ pieces: ps, faceWidthCm: usable, sheetLengthCm: L - 2 * edge, allowRotate: rotateOk, wastePercent: 0, gapCm: gap });
    const tryLen = (L: number) => packAt(L, pieces);
    const want = Number(i.panel!.length_cm) || 0;
    const fixedOnly = !!i.panel!.fixed && want >= from && want <= to;
    const totalN = pieces.reduce((t, p) => t + p.qty, 0);
    const scaleTo = (n: number) => pieces.map((p) => ({ ...p, qty: Math.max(1, Math.round((p.qty * n) / totalN)) }));
    const s1 = totalN > 240 ? scaleTo(120) : pieces;   // ลองทุกความยาว
    const s2 = totalN > 600 ? scaleTo(600) : pieces;   // คิดละเอียดตัวท็อป
    const n2 = s2.reduce((t, p) => t + p.qty, 0);
    const k2 = s2 === pieces ? 1 : totalN / n2;
    const cache = new Map<number, FabricResult>();
    const fullAt = (L: number) => cache.get(L) ?? cache.set(L, tryLen(L)).get(L)!;
    const sheetsAt = (L: number, ps: FabricPiece[], k: number) => { const r = ps === pieces ? fullAt(L) : packAt(L, ps); return r.ok && r.sheetsUsed ? Math.ceil(r.sheetsUsed * k - EPS) : 0; };
    const opt = (L: number, n: number): PanelOption => ({ length_cm: L, sheets: n, total_cm: n * L });
    const byTotal = (a: PanelOption, b: PanelOption) => a.total_cm - b.total_cm || a.sheets - b.sheets || b.length_cm - a.length_cm;
    let options: PanelOption[] = [];
    if (!fixedOnly) {
      for (let L = from; L <= to; L += step) { const n = sheetsAt(L, s1, s1 === pieces ? 1 : totalN / s1.reduce((t, p) => t + p.qty, 0)); if (n) options.push(opt(L, n)); }
      if (!options.length) return empty("วางชิ้นลงแผ่นไม่ได้ — ลองเพิ่มความยาวแผ่นสูงสุด หรือลดขอบที่เสีย", { title: "วางชิ้นลงแผ่นไม่ได้", detail: `ลองเพิ่ม “แผ่นยาวไม่เกิน” (ตอนนี้ ${r2(pMax)} ซม.) หรือลดขอบที่เสีย`, actions: panelFixActs([{ kind: "set", label: `ตั้งแผ่นยาวไม่เกิน = ${Math.ceil(pMax + 20)} ซม.`, patch: { panel_max: Math.ceil(pMax + 20) } }]) });
      options.sort(byTotal);
      // งานล็อตใหญ่ (2026-12-02): ลองทุกความยาวกับชุดตัวอย่าง ~120 ชิ้น → คิดละเอียด (~600 ชิ้น) แค่ 4 ตัวท็อป → คิดเต็มเฉพาะตัวที่เลือก (เดิมคิดเต็มทุกความยาว 250 ใบ ≈ 30 วิ)
      if (s1 !== pieces) { options = options.slice(0, 4).map((o) => opt(o.length_cm, sheetsAt(o.length_cm, s2, k2))).filter((o) => o.sheets > 0).sort(byTotal); if (!options.length) return empty("วางชิ้นลงแผ่นไม่ได้ — ลองเพิ่มความยาวแผ่นสูงสุด หรือลดขอบที่เสีย", { title: "วางชิ้นลงแผ่นไม่ได้", detail: `ลองเพิ่ม “แผ่นยาวไม่เกิน” (ตอนนี้ ${r2(pMax)} ซม.) หรือลดขอบที่เสีย`, actions: panelFixActs([{ kind: "set", label: `ตั้งแผ่นยาวไม่เกิน = ${Math.ceil(pMax + 20)} ซม.`, patch: { panel_max: Math.ceil(pMax + 20) } }]) }); }
    }
    let chosen = options[0], picked = false;
    let lay: FabricResult;
    if (fixedOnly) {
      // ตัวค้นย้อนกลับ: ความยาวตายตัว · ล็อตใหญ่คิดจากตัวอย่าง ~600 ชิ้นแล้วขยายผล (เร็ว)
      lay = s2 === pieces ? fullAt(want) : packAt(want, s2);
      if (!lay.ok || !lay.sheetsUsed) return empty("วางชิ้นลงแผ่นไม่ได้", { title: "วางชิ้นลงแผ่นไม่ได้", detail: `ลองเพิ่ม “แผ่นยาวไม่เกิน” (ตอนนี้ ${r2(pMax)} ซม.) หรือลดขอบที่เสีย`, actions: panelFixActs([{ kind: "set", label: `ตั้งแผ่นยาวไม่เกิน = ${Math.ceil(pMax + 20)} ซม.`, patch: { panel_max: Math.ceil(pMax + 20) } }]) });
      chosen = opt(want, Math.ceil(lay.sheetsUsed * k2 - EPS)); picked = true; options = [chosen];
    } else {
      if (want >= from && want <= to) { chosen = opt(want, 0); picked = true; }
      lay = fullAt(chosen.length_cm);
      if (!lay.ok || !lay.sheetsUsed) return empty("วางชิ้นลงแผ่นไม่ได้ — ลองเพิ่มความยาวแผ่นสูงสุด หรือลดขอบที่เสีย", { title: "วางชิ้นลงแผ่นไม่ได้", detail: `ลองเพิ่ม “แผ่นยาวไม่เกิน” (ตอนนี้ ${r2(pMax)} ซม.) หรือลดขอบที่เสีย`, actions: panelFixActs([{ kind: "set", label: `ตั้งแผ่นยาวไม่เกิน = ${Math.ceil(pMax + 20)} ซม.`, patch: { panel_max: Math.ceil(pMax + 20) } }]) });
      chosen = opt(chosen.length_cm, lay.sheetsUsed);   // ตัวที่ใช้ = คิดเต็มเสมอ
      options = [...options.filter((o) => o.length_cm !== chosen.length_cm), ...(options.some((o) => o.length_cm === chosen.length_cm) ? [chosen] : [])].sort(byTotal);
    }
    const cont = fixedOnly ? { ok: false, usedLengthCm: 0 } : packFabric({ pieces, faceWidthCm: usable, sheetLengthCm: null, allowRotate: rotateOk, wastePercent: 0, gapCm: gap });
    const usedCm = chosen.total_cm;
    const need = (usedCm * (1 + waste / 100)) / unitCm;
    const toBuy = roundBuy(Math.max(0, need - stock), round, rollLen);
    return {
      ok: true, usable_width_cm: usable, unit_label: unitLabel, total_pieces: lay.totalPieces, used_length_cm: usedCm,
      need: r2(need), need_rounded: roundBuy(need, round, rollLen), rolls: rollLen ? Math.ceil(need / rollLen - EPS) : null,
      per_unit: need / qty, per_unit_cm: (usedCm * (1 + waste / 100)) / qty,
      efficiency_pct: r2(Math.min(100, (lay.pieceAreaCm2 / (usable * usedCm)) * 100)),
      naive: r2((lay.naiveYards * YARD_CM) / unitCm), stock, to_buy: toBuy,
      cost_total: price != null ? r2(need * price) : null, cost_buy: price != null ? r2(toBuy * price) : null, cost_per_unit: price != null ? r2((need / qty) * price) : null,
      layout: lay,
      panel: { length_cm: chosen.length_cm, sheets: chosen.sheets, edge_cm: edge, usable_len_cm: chosen.length_cm - 2 * edge, picked, options, continuous_cm: cont.ok ? cont.usedLengthCm : 0 },
    };
  }

  const res = packFabric({
    pieces, faceWidthCm: usable, sheetLengthCm: sheet ? sheetLen : null,
    allowRotate: i.allow_rotate !== false, wastePercent: waste, gapCm: Math.max(0, Number(i.gap_cm) || 0),
  });
  if (!res.ok) return { ...empty(res.error ?? "วางชิ้นบนผ้าไม่ได้", { title: res.error ?? "วางชิ้นบนผ้าไม่ได้", actions: [go("ไปที่ตารางชิ้นตัด", "pieces"), go("ไปที่ช่อง “หน้ากว้าง”", "face"), ...(sheet ? [go("ไปที่ช่อง “ผืนยาว”", "sheet_len")] : [])] }), layout: res };

  const need = sheet ? (res.sheets ?? 0) : res.lengthWithWasteCm / unitCm;
  const needRounded = sheet ? Math.ceil(need - EPS) : roundBuy(need, round, rollLen);
  const toBuy = sheet ? Math.max(0, Math.ceil(need - stock - EPS)) : roundBuy(Math.max(0, need - stock), round, rollLen);
  const perUnitCm = res.lengthWithWasteCm / qty;
  const perUnit = need / qty;
  const naive = sheet ? 0 : (res.naiveYards * YARD_CM) / unitCm;

  return {
    ok: true,
    usable_width_cm: usable,
    unit_label: unitLabel,
    total_pieces: res.totalPieces,
    used_length_cm: res.usedLengthCm,
    need: r2(need),
    need_rounded: needRounded,
    rolls: rollLen ? Math.ceil(need / rollLen - EPS) : null,
    per_unit: perUnit,
    per_unit_cm: perUnitCm,
    efficiency_pct: r2(res.packEfficiencyPercent),
    naive: r2(naive),
    stock,
    to_buy: toBuy,
    cost_total: price != null ? r2(need * price) : null,
    cost_buy: price != null ? r2(toBuy * price) : null,
    cost_per_unit: price != null ? r2(perUnit * price) : null,
    layout: res,
  };
}

export type WidthOption = { face_width_cm: number; price?: number | null };
export type WidthCompareRow = { face_width_cm: number; price: number | null; result: BuyResult; best: boolean };

/**
 * เทียบหลายหน้ากว้าง (ผ้ารุ่นเดียวกัน หน้าต่างกัน ราคาต่างกัน) — ใช้ค่าตั้งอื่นเหมือนเดิมทุกอย่าง
 * best = ถูกสุด (ถ้ามีราคาครบทุกตัว) · ไม่มีราคา = ใช้ผ้าน้อยสุด (ความยาว)
 * ไม่หักสต็อก (สต็อกเป็นของผ้าตัวที่เลือกตัวเดียว)
 */
export function compareWidths(base: BuyInput, options: WidthOption[]): WidthCompareRow[] {
  const rows = options
    .filter((o) => Number(o.face_width_cm) > 0)
    .map((o) => {
      const price = Number(o.price) > 0 ? Number(o.price) : null;
      return { face_width_cm: Number(o.face_width_cm), price, result: calcFabricBuy({ ...base, face_width_cm: o.face_width_cm, price, stock: 0 }), best: false };
    });
  const ok = rows.filter((r) => r.result.ok);
  if (ok.length === 0) return rows;
  const allPriced = ok.every((r) => r.price != null);
  const score = (r: WidthCompareRow) => (allPriced ? (r.result.need_rounded * (r.price ?? 0)) : r.result.need);
  const min = Math.min(...ok.map(score));
  for (const r of ok) if (Math.abs(score(r) - min) < EPS) { r.best = true; break; }
  return rows;
}

// ── ทั้งตระกูล แบ่งตามสี (เฟส 2) ──────────────────────────────────────────────
/** บรรทัดชิ้นตัด 1 บรรทัดของสูตร (BOM) ของสีหนึ่ง */
export type FamilyLine = { component_sku: string; component_name: string | null; label: string; width_cm: number; length_cm: number; per_unit: number; no_rotate?: boolean };
/** สี (SKU ลูก) 1 ตัว: จำนวนที่จะผลิต + ชิ้นตัดจากสูตรของสีนั้น */
export type FamilyColor = { sku: string; color: string | null; qty: number; lines: FamilyLine[] };
/** ผ้า 1 ตัวหลังรวมทุกสี — qty = จำนวนใบที่ใช้ผ้านี้ · pieces มี total (ชิ้นทั้งงาน) */
export type FamilyFabric = { sku: string; name: string | null; qty: number; colors: string[]; pieces: BuyPiece[] };

/**
 * รวมชิ้นตัดของทุกสีตามผ้า — ผ้าตัวเดียวกันที่หลายสีใช้ (ซับใน/เทป) รวมยอดเป็นแถวเดียว · ผ้าคนละสีแยกแถว
 * ชิ้นขนาด+ชื่อ+ห้ามหมุนเหมือนกัน รวมจำนวน · สีที่จำนวน 0 หรือไม่มีบรรทัด = ข้าม
 */
export function mergeFamilyFabrics(colors: FamilyColor[]): FamilyFabric[] {
  const out = new Map<string, FamilyFabric & { _p: Map<string, BuyPiece> }>();
  for (const c of colors) {
    const q = Math.max(0, Math.floor(Number(c.qty) || 0));
    if (q <= 0) continue;
    const used = new Set<string>();
    for (const l of c.lines) {
      if (!(l.width_cm > 0 && l.length_cm > 0 && l.per_unit > 0)) continue;
      const sku = l.component_sku || "(ไม่ระบุรหัส)";
      const f = out.get(sku) ?? out.set(sku, { sku, name: l.component_name, qty: 0, colors: [], pieces: [], _p: new Map() }).get(sku)!;
      if (!used.has(sku)) { used.add(sku); f.qty += q; f.colors.push(c.color || c.sku); }
      const k = `${l.label}|${l.width_cm}|${l.length_cm}|${l.no_rotate ? 1 : 0}`;
      const p = f._p.get(k) ?? f._p.set(k, { key: `${sku}:${f._p.size}`, label: l.label, width_cm: l.width_cm, length_cm: l.length_cm, per_unit: 0, no_rotate: !!l.no_rotate, total: 0 }).get(k)!;
      p.total = (p.total ?? 0) + l.per_unit * q;
    }
  }
  return [...out.values()].map(({ _p, ...f }) => ({
    ...f,
    pieces: [..._p.values()].map((p) => ({ ...p, per_unit: f.qty > 0 ? Math.round(((p.total ?? 0) / f.qty) * 10000) / 10000 : 0 })),
  })).sort((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku));
}

/** ชิ้นตัดจากผังของใบสั่งผลิตเก่า (บล็อก = ชิ้นทั้งใบ) → ชิ้นต่อ 1 ใบ (หารจำนวนในใบ · ชิ้นขนาดเดียวกันรวมกัน) */
export function piecesFromMoBlocks(blocks: { label: string; width_cm: number; length_cm: number; total_pieces: number; no_rotate?: boolean }[], moQty: number): Omit<BuyPiece, "key">[] {
  const q = Number(moQty) || 0;
  if (q <= 0) return [];
  const m = new Map<string, Omit<BuyPiece, "key">>();
  for (const b of blocks) {
    if (!(b.width_cm > 0 && b.length_cm > 0 && b.total_pieces > 0)) continue;
    const k = `${b.width_cm}|${b.length_cm}|${b.no_rotate ? 1 : 0}`;
    const p = m.get(k) ?? m.set(k, { label: b.label || `${b.width_cm}×${b.length_cm}`, width_cm: b.width_cm, length_cm: b.length_cm, per_unit: 0, no_rotate: !!b.no_rotate }).get(k)!;
    p.per_unit += b.total_pieces;
  }
  return [...m.values()].map((p) => ({ ...p, per_unit: Math.round((p.per_unit / q) * 10000) / 10000 }));
}

// ── สถานะ "คาดการณ์ / วัดจริงแล้ว" (ตาราง fabric_cut_checks · เจ้าของขอ 2026-11-13) ─────────────
/** ลายนิ้วมือขนาดชิ้น (กว้าง×ยาว×ชิ้นต่อใบ×ห้ามหมุน · เรียงแล้ว) — ชิ้นเปลี่ยน = ไม่ตรง = ผลวัดเก่าใช้ไม่ได้ */
export function piecesFingerprint(pieces: { width_cm: number; length_cm: number; per_unit: number; no_rotate?: boolean }[]): string {
  const r1 = (n: number) => Math.round((Number(n) || 0) * 10) / 10;
  const r4 = (n: number) => Math.round((Number(n) || 0) * 10000) / 10000;
  return pieces.filter((p) => p.width_cm > 0 && p.length_cm > 0 && p.per_unit > 0)
    .map((p) => `${r1(p.width_cm)}x${r1(p.length_cm)}x${r4(p.per_unit)}${p.no_rotate ? "n" : ""}`).sort().join("|");
}

export type CutCheck = {
  id: string; product_sku: string; component_sku: string; pieces_fp: string; unit: string | null;
  est_per_unit: number | null; actual_per_unit: number; actual_total: number | null; actual_qty: number | null;
  variance_pct: number | null; mo_no: string | null; note: string | null; measured_by_name: string | null; measured_at: string;
};
export type CutCheckState = { state: "measured" | "stale" | "none"; label: string; detail: string; check: CutCheck | null };

/** สถานะของแบบตัดตอนนี้ — measured = วัดแล้วและชิ้นยังตรง · stale = เคยวัดแต่ชิ้นเปลี่ยน · none = ยังไม่เคยวัด */
export function cutCheckState(check: CutCheck | null | undefined, currentFp: string): CutCheckState {
  if (!check) return { state: "none", label: "คาดการณ์", detail: "ยังไม่ได้วางจริง", check: null };
  const when = new Date(check.measured_at).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
  const v = check.variance_pct != null ? ` · ต่างจากคาด ${check.variance_pct > 0 ? "+" : ""}${Math.round(check.variance_pct * 10) / 10}%` : "";
  const base = `วัดจริง ${when}${check.measured_by_name ? ` โดย ${check.measured_by_name}` : ""} · ใช้จริง ${Math.round(check.actual_per_unit * 1000) / 1000} ${check.unit ?? ""}/ใบ${v}`;
  if (check.pieces_fp !== currentFp) return { state: "stale", label: "คาดการณ์", detail: `ขนาดชิ้นเปลี่ยนหลังวัด — ต้องวัดใหม่ (เคย${base})`, check };
  return { state: "measured", label: "วัดจริงแล้ว", detail: base, check };
}

// ── วางตามรูปจริง (ชิ้นทรงพิเศษ) → ตัวเลขซื้อ ──────────────────────────────────
export type LengthBuy = Pick<BuyResult, "need" | "need_rounded" | "rolls" | "to_buy" | "cost_total" | "cost_buy" | "cost_per_unit" | "per_unit" | "per_unit_cm" | "unit_label">;
/** ผ้าม้วนที่รู้ความยาววางแล้ว (เช่นจาก nestShapes) → ต้องใช้/ควรซื้อ/ต้องซื้อเพิ่ม/งบ ด้วยกติกาเดียวกับ calcFabricBuy (เผื่อเสีย · หน่วย · ปัดขึ้น · สต็อก · ราคา) */
export function buyFromLength(i: BuyInput, usedLengthCm: number): LengthBuy {
  const unit: BuyUnit = i.unit === "m" ? "m" : "yd";
  const unitCm = unit === "m" ? 100 : YARD_CM;
  const qty = Math.max(1, Math.floor(Number(i.qty) || 0));
  const round: BuyRound = i.round ?? "unit";
  const rollLen = Number(i.roll_length) > 0 ? Number(i.roll_length) : null;
  const price = Number(i.price) > 0 ? Number(i.price) : null;
  const stock = Math.max(0, Number(i.stock) || 0);
  const cm = Math.max(0, usedLengthCm) * (1 + Math.max(0, Number(i.waste_pct) || 0) / 100);
  const need = cm / unitCm;
  const toBuy = roundBuy(Math.max(0, need - stock), round, rollLen);
  return {
    unit_label: unit === "m" ? "เมตร" : "หลา",
    need: r2(need), need_rounded: roundBuy(need, round, rollLen), rolls: rollLen ? Math.ceil(need / rollLen - EPS) : null,
    to_buy: toBuy, per_unit: need / qty, per_unit_cm: cm / qty,
    cost_total: price != null ? r2(need * price) : null, cost_buy: price != null ? r2(toBuy * price) : null, cost_per_unit: price != null ? r2((need / qty) * price) : null,
  };
}

/** ขนาดชิ้นที่ "ตัดจริง" ชุดเดียวกับ calcFabricBuy (เผื่อหด · ตรงลาย → ปัดรอบลาย+ห้ามหมุน · total → ชิ้นต่อใบเฉลี่ย) — ใบวิธีตัด (lib/fabric-cut-sheet) ใช้ */
export function adjustedPieces(i: BuyInput): { key: string; label: string; width_cm: number; length_cm: number; per_unit: number; no_rotate: boolean }[] {
  const qty = Math.max(1, Math.floor(Number(i.qty) || 0));
  const shrinkK = 1 + Math.max(0, Number(i.shrink_pct) || 0) / 100;
  const repeat = Math.max(0, Number(i.repeat_cm) || 0);
  return i.pieces
    .filter((p) => Number(p.width_cm) > 0 && Number(p.length_cm) > 0 && (Number(p.total) > 0 || Number(p.per_unit) > 0))
    .map((p) => {
      const matched = repeat > 0 && !!p.match;
      const len = Number(p.length_cm) * shrinkK;
      return {
        key: p.key, label: p.label || `${p.width_cm}×${p.length_cm}`,
        width_cm: r2(Number(p.width_cm) * shrinkK), length_cm: matched ? Math.ceil(len / repeat - EPS) * repeat : r2(len),
        per_unit: Number(p.total) > 0 ? Math.round((Number(p.total) / qty) * 10000) / 10000 : Number(p.per_unit),
        no_rotate: !!p.no_rotate || matched || i.allow_rotate === false,
      };
    });
}

// ── คำนวณย้อนกลับ: ผ้ามีเท่านี้ → ทำได้กี่ใบ (เจ้าของขอ 2026-12-02) ──────────────────────
/**
 * หาจำนวนมากสุดที่ fits(q) ยังจริง (สมมติว่าใช้ผ้าเพิ่มตามจำนวน) — ไล่ขึ้นทีละเท่าแล้วแบ่งครึ่ง
 * start = จุดเริ่มเดา · คืน 0 ถ้าแม้ 1 ก็ไม่พอ
 */
export function maxFit(fits: (q: number) => boolean, start = 1, cap = 1_000_000): number {
  if (!fits(1)) return 0;
  let lo = 1, hi = Math.max(2, Math.min(cap, Math.floor(start) || 2));
  while (fits(hi)) { lo = hi; if (hi >= cap) return cap; hi = Math.min(cap, hi * 2); }
  while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (fits(m)) lo = m; else hi = m; }
  return lo;
}

/** จำนวนกลม ๆ ถัดไป (เป้าที่เสนอ) — 45 → 50 · 432 → 500 · 1,250 → 2,000 */
export function nextRoundQty(q: number): number {
  const n = Math.max(0, Math.floor(q));
  if (n < 10) return 10;
  const step = Math.pow(10, Math.floor(Math.log10(n)));
  const t = Math.ceil((n + 1) / step) * step;
  return t;
}

export type ReverseResult = {
  ok: boolean; error?: string; fix?: BuyFix;
  have: number;                 // ผ้าที่มี (หน่วยซื้อ)
  qty: number;                  // ทำได้กี่ใบ
  need: number;                 // ใช้ผ้าจริงที่จำนวนนั้น (รวมเผื่อเสีย)
  left: number;                 // เหลือ
  next_more: number | null;     // เพิ่มผ้าอีกเท่าไหร่ ได้อีก 1 ใบ
  target: number | null;        // จำนวนกลม ๆ ถัดไป
  target_more: number | null;   // ต้องเพิ่มผ้าอีกเท่าไหร่ถึงเป้า
  unit_label: string;
};

/**
 * ผ้ามี have (หน่วยซื้อเดียวกับ base.unit · ผ้าผืน = ผืน) → ทำได้กี่ใบ — ใช้ calcFabricBuy ตัวเดียวกัน (เผื่อเสีย · หด · ลายซ้ำ · ตัดเป็นแผ่น)
 *   เทียบ "ต้องใช้ (ยังไม่ปัด)" กับผ้าที่มี · ตัดเป็นแผ่น: ระหว่างค้นล็อกความยาวแผ่นไว้ (เร็ว) แล้วคิดจริงอีกรอบที่จำนวนที่ได้
 */
export function maxQtyForFabric(base: BuyInput, have: number): ReverseResult {
  const H = Math.max(0, Number(have) || 0);
  // ชิ้นที่ใส่ "ทั้งงาน" (มาจากทั้งตระกูล) → ใช้ชิ้นต่อใบ ให้จำนวนชิ้นตามจำนวนใบ
  base = { ...base, pieces: base.pieces.map((p) => (Number(p.total) > 0 ? { ...p, total: undefined } : p)) };
  const one = calcFabricBuy({ ...base, qty: 1, stock: 0 });
  const out = (o: Partial<ReverseResult>): ReverseResult => ({ ok: true, have: H, qty: 0, need: 0, left: H, next_more: null, target: null, target_more: null, unit_label: one.unit_label, ...o });
  if (!one.ok) return out({ ok: false, error: one.error, fix: one.fix });
  if (H <= 0) return out({ ok: false, error: `ใส่ผ้าที่มี (${one.unit_label}) ก่อน`, fix: { title: `ยังไม่ได้ใส่ผ้าที่มี (${one.unit_label})`, actions: [{ kind: "goto", label: "ไปที่ช่อง “ผ้าที่มี”", target: "have" }] } });
  const needAt = (b: BuyInput, q: number) => calcFabricBuy({ ...b, qty: q });   // ต้องใช้ไม่ขึ้นกับสต็อก · ไม่แก้สต็อก = ใช้ผลจำร่วมกับหน้าจอได้
  const fitsIn = (b: BuyInput) => (q: number) => { const r = needAt(b, q); return r.ok && r.need <= H + EPS; };
  if (one.need > H + EPS) return out({ next_more: r2(one.need - H), target: 1, target_more: r2(one.need - H) });
  // เดาจากต่อใบของล็อตกลาง (ล็อต 1 ใบเปลืองกว่าจริงมาก) · ตัดเป็นแผ่น: ล็อตเดาไม่เกิน ~150 ชิ้น (คิดทุกความยาวแผ่นเร็ว)
  const perBagPieces = Math.max(1, base.pieces.reduce((t, p) => t + (Number(p.per_unit) || 0), 0));
  const probeQ = Math.max(2, Math.min(Math.floor(H / one.need), base.panel ? Math.floor(150 / perBagPieces) : Infinity));
  const probe = needAt(base, probeQ);
  const per = probe.ok && probe.need > 0 ? probe.need / probeQ : one.need;
  const guess = Math.max(1, Math.floor(H / per));
  // ตัดเป็นแผ่น: ระหว่างค้นใช้ความยาวแผ่นตายตัว (ความยาวที่คุ้มสุดของล็อตเดา หรือที่ผู้ใช้เลือก)
  const L = base.panel ? (Number(base.panel.length_cm) > 0 ? Number(base.panel.length_cm) : probe.panel?.length_cm ?? 0) : 0;
  const fast: BuyInput = base.panel && L > 0 ? { ...base, panel: { ...base.panel, length_cm: L, fixed: true } } : base;
  const fitsF = fitsIn(fast);
  // ค้นรอบ ๆ ค่าเดา (±3%) แล้วขยายถ้าไม่ครอบ — ส่วนใหญ่คิดไม่ถึง 8 รอบ
  let lo = Math.max(1, Math.floor(guess * 0.97)), hi = Math.ceil(guess * 1.03) + 1;
  while (lo > 1 && !fitsF(lo)) { hi = lo; lo = Math.max(1, Math.floor(lo * 0.9)); }
  if (!fitsF(lo)) lo = 0;
  while (fitsF(hi)) { lo = hi; hi = Math.ceil(hi * 1.1) + 1; }
  while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (fitsF(m)) lo = m; else hi = m; }
  let q = Math.max(1, lo);
  let at = needAt(base, q);   // คิดเต็ม (ตัดเป็นแผ่น = เลือกความยาวคุ้มสุดของจำนวนนี้)
  if (!(at.ok && at.need <= H + EPS)) at = needAt(fast, q);
  else if (fast !== base && at.panel && at.panel.length_cm !== L) {
    // ความยาวอื่นคุ้มกว่าที่จำนวนนี้ → ลองเพิ่มทีละใบด้วยความยาวนั้น
    const f2 = fitsIn({ ...base, panel: { ...base.panel!, length_cm: at.panel.length_cm, fixed: true } });
    let k = 0; while (k < 20 && f2(q + 1)) { q++; k++; }
    if (k) at = needAt({ ...base, panel: { ...base.panel!, length_cm: at.panel.length_cm } }, q);
  }
  const nx = needAt(fast, q + 1);
  const target = nextRoundQty(q), tg = needAt(fast, target);
  return out({
    qty: q, need: at.ok ? at.need : 0, left: r2(H - (at.ok ? at.need : 0)),
    next_more: nx.ok ? r2(Math.max(0, nx.need - H)) : null,
    target, target_more: tg.ok ? r2(Math.max(0, tg.need - H)) : null,
  });
}

/** แบ่งจำนวนรวมตามสัดส่วน (เศษมากได้ก่อน) — ใช้โหมดทั้งตระกูล "ผ้ามีเท่านี้ ทำได้กี่ใบต่อสี" */
export function splitByRatio(ratio: Record<string, number>, total: number): Record<string, number> {
  const ks = Object.keys(ratio).filter((k) => (Number(ratio[k]) || 0) > 0);
  const sum = ks.reduce((s, k) => s + Number(ratio[k]), 0);
  const out: Record<string, number> = Object.fromEntries(Object.keys(ratio).map((k) => [k, 0]));
  const T = Math.max(0, Math.floor(total));
  if (!sum || !T) return out;
  const raw = ks.map((k) => ({ k, v: (Number(ratio[k]) / sum) * T }));
  for (const r of raw) out[r.k] = Math.floor(r.v + EPS);
  let rest = T - raw.reduce((s, r) => s + out[r.k], 0);
  for (const r of [...raw].sort((a, b) => (b.v - Math.floor(b.v + EPS)) - (a.v - Math.floor(a.v + EPS)) || Number(ratio[b.k]) - Number(ratio[a.k]))) { if (rest <= 0) break; out[r.k]++; rest--; }
  return out;
}
