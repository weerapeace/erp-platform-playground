/**
 * ค่ากลางของระบบพิมพ์บาร์โค้ด/QR (ใช้ร่วมทั้ง modal ตั้งค่า + หน้าพิมพ์)
 * เฟส 1: เลย์เอาต์ A4 สำเร็จรูป (กระดาษ 210 × 297 mm) — ช่องขนาดคำนวณจาก cols/rows อัตโนมัติ
 */
export type LabelPreset = {
  key: string;
  label: string;      // ชื่อโชว์ใน dropdown
  cols: number;
  rows: number;
  gap: number;        // ระยะห่างระหว่างดวง (mm)
  margin: number;     // ขอบกระดาษ (mm)
  codeH: number;      // ความสูงของ QR/บาร์โค้ด (mm)
  font: number;       // ขนาดตัวอักษรใต้โค้ด (pt)
};

// A4 = 210 × 297 mm — ต่อแผ่นได้ cols × rows ดวง (ช่อง = พื้นที่กระดาษหารเท่า ๆ กัน)
export const LABEL_PRESETS: LabelPreset[] = [
  { key: "a4-2x7",  label: "A4 · 2×7 = 14 ดวง/แผ่น (ป้ายใหญ่ ~99×38mm)", cols: 2, rows: 7,  gap: 2,   margin: 8, codeH: 20, font: 8 },
  { key: "a4-3x8",  label: "A4 · 3×8 = 24 ดวง/แผ่น (~63×34mm)",           cols: 3, rows: 8,  gap: 2,   margin: 8, codeH: 16, font: 7 },
  { key: "a4-4x10", label: "A4 · 4×10 = 40 ดวง/แผ่น (~48×26mm)",          cols: 4, rows: 10, gap: 1.5, margin: 8, codeH: 12, font: 6 },
  { key: "a4-5x13", label: "A4 · 5×13 = 65 ดวง/แผ่น (ป้ายเล็ก ~38×20mm)", cols: 5, rows: 13, gap: 1,   margin: 6, codeH: 10, font: 5.5 },
];

export const getPreset = (key: string): LabelPreset =>
  LABEL_PRESETS.find((p) => p.key === key) ?? LABEL_PRESETS[1];

/** ขนาดดวงจริง (มม.) ตามเลย์เอาต์ที่ใช้อยู่ — กำหนดเอง = labelW×labelH · A4 สำเร็จรูป = แบ่งพื้นที่เท่า ๆ กัน */
export function labelCellSize(o: { custom: CustomLayout | null; preset: string }): { w: number; h: number } {
  if (o.custom) return { w: o.custom.labelW, h: o.custom.labelH };
  const p = getPreset(o.preset);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return { w: r1((210 - 2 * p.margin - (p.cols - 1) * p.gap) / p.cols), h: r1((297 - 2 * p.margin - (p.rows - 1) * p.gap) / p.rows) };
}

// เฟส 2: เลย์เอาต์กำหนดเอง — ขนาดสติ๊กเกอร์/ต่อแถว/ระยะขอบ + โหมด A4 หรือ Roll
export type CustomLayout = {
  mode: "a4" | "roll";
  labelW: number; labelH: number;                          // ขนาดสติ๊กเกอร์ (mm)
  cols: number;                                            // จำนวนต่อแถว
  gapX: number; gapY: number;                              // ช่องไฟระหว่างดวง (mm)
  mTop: number; mBottom: number; mLeft: number; mRight: number;  // ระยะขอบ (mm)
  rollWidth: number;                                       // ความกว้าง roll (mm) — ใช้เมื่อ mode = roll
  rollSplit?: "continuous" | "row";                        // roll: หน้าเดียวยาว / แยกทีละแถว (เครื่องพิมพ์ฉลากป้อนทีละดวง)
  offsetX?: number; offsetY?: number;                      // จูนตำแหน่ง (mm) — ขยับทุกดวงให้ตรงรอยตัด (+ขวา/ลง, -ซ้าย/ขึ้น)
};

export const DEFAULT_CUSTOM: CustomLayout = {
  mode: "a4", labelW: 50, labelH: 30, cols: 3, gapX: 2, gapY: 2,
  mTop: 8, mBottom: 8, mLeft: 8, mRight: 8, rollWidth: 100, rollSplit: "row",
  offsetX: 0, offsetY: 0,
};

// แบบม้วนสำเร็จรูป (Roll) — กดเลือกแล้วได้ค่าเลย์เอาต์กำหนดเองครบชุด (ยังจูนต่อได้)
// เครื่องพิมพ์ความร้อน (WELLTECH X3/4B-2054L · Direct Thermal · margins none) พิมพ์ทีละแถว = 1 หน้า
export type RollPreset = { key: string; label: string; layout: CustomLayout };
export const ROLL_PRESETS: RollPreset[] = [
  {
    key: "roll3-40x25",
    label: "ม้วน 3 ดวง 40×25 มม. ช่องห่าง 2 มม. (ทดลอง)",
    // ค่าทดลอง — ยังไม่ได้เทียบกับม้วนจริง · กว้างม้วน = 3×40 + 2×2 = 124 มม. · ขอบ 0 (ถ้าเลื่อน ให้จูน offsetX/Y)
    layout: {
      mode: "roll", labelW: 40, labelH: 25, cols: 3, gapX: 2, gapY: 2,
      mTop: 0, mBottom: 0, mLeft: 0, mRight: 0, rollWidth: 124, rollSplit: "row",
      offsetX: 0, offsetY: 0,
    },
  },
];
export const getRollPreset = (key: string | null | undefined): RollPreset | undefined =>
  ROLL_PRESETS.find((p) => p.key === key);

// ขนาด QR/บาร์โค้ด + ฟอนต์ อัตโนมัติจากความสูงสติ๊กเกอร์ (เลย์เอาต์กำหนดเอง)
export function autoCodeMetrics(labelH: number): { codeH: number; font: number } {
  return {
    codeH: Math.max(6, Math.min(labelH * 0.55, 32)),
    font: Math.max(4, Math.min(labelH * 0.20, 10)),
  };
}

// ขนาดแต่ละองค์ประกอบ (ปรับเองได้ — ถ้าไม่ตั้ง ใช้อัตโนมัติจากความสูงป้าย)
export type ElemSizes = { qr?: number; barcodeH?: number; fontCode?: number; fontName?: number; fontPrice?: number };
const r1 = (n: number) => Math.round(n * 10) / 10;
export function resolveSizes(sz: ElemSizes | undefined, codeH: number, font: number) {
  return {
    qr:        sz?.qr        ?? r1(codeH),
    barcodeH:  sz?.barcodeH  ?? r1(codeH * 0.8),
    fontCode:  sz?.fontCode  ?? r1(font),
    fontName:  sz?.fontName  ?? r1(font * 0.85),
    fontPrice: sz?.fontPrice ?? r1(font),
  };
}

// แม่แบบ — เก็บ "ทุกค่า" (opts เต็ม: โค้ดที่พิมพ์/โชว์ใต้โค้ด/เลย์เอาต์/สี/โลโก้)
// layout = ของเก่า (เก็บแค่ CustomLayout) — อ่านได้เพื่อ backward-compat
export type SavedTemplate = { name: string; opts?: PrintOpts; layout?: CustomLayout };
export const LAYOUT_TEMPLATES_KEY = "barcode_layout_templates";   // localStorage — แม่แบบที่บันทึกไว้
export const DEFAULT_TEMPLATE_KEY = "barcode_default_template";    // localStorage — ชื่อแม่แบบเริ่มต้น (⭐ เปิดมาใช้เลย)

// ขนาดกระดาษ USER ที่ควรตั้งในไดรเวอร์เครื่องพิมพ์ฉลาก (โหมด Roll แยกทีละแถว = กว้าง roll × 1 แถว)
export function rollDriverSize(c: CustomLayout): { w: number; h: number } {
  return { w: c.rollWidth, h: Math.round((c.labelH + c.gapY) * 10) / 10 };
}

export type PrintOpts = {
  showQR: boolean;
  /**
   * QR เก็บ "ลิงก์" แทน "รหัสเปล่า" — ส่องด้วยแอปกล้องมือถือธรรมดาแล้วเปิดหน้าสินค้าได้เลย
   * (บาร์โค้ดเส้นยังเป็นรหัสเปล่าเสมอ เพราะลิงก์ยาวทำให้เส้นกว้างจนอ่านไม่ออก)
   * ป้ายที่พิมพ์ไปแล้วเก็บรหัสเปล่า — ยังใช้กับเครื่องยิง/หน้าสถานีสแกนได้ตามปกติ
   */
  qrLink?: boolean;
  showBarcode: boolean;    // แสดงบาร์โค้ดเส้น (ชนิดตาม barcodeFormat)
  /** ชนิดบาร์โค้ด — CODE128 รับตัวอักษร+ตัวเลขทุกแบบ · CODE39 เครื่องสแกนรุ่นเก่ารองรับกว้างกว่า (A-Z 0-9 - . $ / + % และเว้นวรรค) */
  barcodeFormat?: BarcodeFormat;
  /** รหัสที่ใช้กับประเภทที่เลือกไม่ได้ → พิมพ์เป็น Code 128 แทน (ค่าเริ่มต้น เปิด) · false = ไม่พิมพ์บาร์โค้ดดวงนั้น */
  barcodeFallback?: boolean;
  /**
   * รูปแบบการวางบนดวง
   *  center  = โค้ดอยู่บน ข้อความอยู่ล่าง จัดกลาง (แบบเดิม)
   *  sticker = ชื่อสินค้าบนสุด → บาร์โค้ด → เลขใต้บาร์โค้ด → ราคา · ชิดซ้าย (แบบป้ายสติกเกอร์ร้าน)
   */
  labelStyle?: "center" | "sticker";
  showCode: boolean;
  showName: boolean;
  showPrice: boolean;
  /** บรรทัดเสริมบนดวง (2026-12-19) — ช่องเก็บ · วันที่นับ · ข้อความพิมพ์เอง (เหมือนกันทุกดวง) */
  showLoc?: boolean;
  showDate?: boolean;
  extraText?: string;
  /** จัดตำแหน่งเองแบบอิสระ (ลากวาง) — มีค่า = วางตามนี้แทน labelStyle · null/ไม่มี = จัดอัตโนมัติแบบเดิม */
  free?: FreeLayout | null;
  preset: string;
  custom: CustomLayout | null;   // ถ้าไม่ null = ใช้เลย์เอาต์กำหนดเอง (แทน preset)
  // เฟส 3
  logoMode: "none" | "single" | "brand";   // ไม่มี / อัปโหลดเดียว / ตามแบรนด์อัตโนมัติ
  logo: string | null;     // data URL โลโก้กลาง QR (ใช้เมื่อ logoMode = single)
  codeColor: string;       // สีของ QR + บาร์โค้ด (default ดำ)
  showBorder: boolean;     // แสดงเส้นตัด (ขอบดวง)
  sizes?: ElemSizes;       // ปรับขนาด QR/บาร์โค้ด/ตัวอักษรเอง (ไม่ตั้ง = อัตโนมัติ)
};

/** image = รูปบนดวง (บัตรพนักงาน) · icon = ไอคอนกลาง (บาร์โค้ดงานเหมา แปะผนัง) · sub = บรรทัดรอง (ชื่อเต็ม/ขั้นในชุด) — ไม่ใส่ = ป้ายสินค้าแบบเดิม */
export type PrintItem = { code: string; barcode: string; name: string; price: number | null; qty: number; brandLogo?: string | null; image?: string | null; icon?: string | null; sub?: string | null;
  /** ช่องเก็บ (เช่น NCM-2F-S-01) · วันที่นับ (ISO) — โชว์เมื่อเปิด showLoc / showDate */
  loc?: string | null; date?: string | null;
  /** skus_v2.id (SKU จริง) — ไว้บันทึกประวัติพิมพ์ + พิมพ์ซ้ำ · ไม่มี = รหัสชั่วคราว/ป้ายอื่น */
  skuId?: string | null };
/** SKU จริงที่หน้าพิมพ์ต้องดึงข้อมูลเอง (/api/skus/for-print) แล้วต่อท้าย items — ใช้กับ openLabelPrint (ผสม SKU จริง + รหัสชั่วคราวในงานเดียว) */
export type SkuRef = { id: string; qty: number; loc?: string | null; date?: string | null };
/** src = ลิงก์ที่สร้าง payload นี้ (?skus=…) — refresh หน้าแล้วยังจำจำนวนที่แก้ไว้ ไม่ดึงใหม่ทับ */
export type PrintPayload = { items: PrintItem[]; opts: PrintOpts; src?: string; skuRefs?: SkuRef[] };

// ── จัดตำแหน่งเองแบบอิสระ (ลากวางในตัวแก้ป้าย) ──
export type FreeElemKey = "barcode" | "qr" | "code" | "name" | "price" | "loc" | "date" | "text";
/** x/y/w/h หน่วย มม. นับจากมุมซ้ายบนของดวง · font = pt (ข้อความ) */
export type FreeElem = { key: FreeElemKey; x: number; y: number; w: number; h: number; font?: number; align?: "left" | "center" | "right"; bold?: boolean; hidden?: boolean };
/** w/h = ขนาดดวงตอนจัด (มม.) — ดวงจริงต่างขนาด จะย่อ/ขยายตามสัดส่วน */
export type FreeLayout = { w: number; h: number; elems: FreeElem[] };

// ── จำนวนดวงตอนสั่งพิมพ์จากรายการ (หน้านับสต๊อก / สินค้าใหม่ / หน้าพิมพ์บาร์โค้ด) ──
/** count = ตามจำนวนที่นับ · one = 1 ดวงต่อรายการ · custom = ใส่จำนวนเอง (ทุกรายการเท่ากัน แก้รายตัวต่อได้บนหน้าพิมพ์) */
export type LabelQtyMode = "count" | "one" | "custom";
export const clampQty = (n: number) => Math.max(1, Math.min(999, Math.floor(Number(n) || 1)));
export function labelQty(mode: LabelQtyMode, counted: number | null | undefined, custom = 1): number {
  if (mode === "one") return 1;
  if (mode === "custom") return clampQty(custom);
  return clampQty(Math.round(Number(counted) || 0) || 1);
}

/**
 * ค่าเริ่มต้นตอนเปิดหน้าพิมพ์จากหน้านับสต๊อก (openBarcodePrint) — ถ้าผู้ใช้ตั้งแม่แบบ ⭐ ไว้ จะใช้แม่แบบนั้นแทน
 * ดวงเล็ก 40×25 → ไม่ใส่ QR (บาร์โค้ด Code128 + รหัส + ชื่อ สแกนง่ายกว่า) · ไม่มีเส้นตัด (พิมพ์ลงม้วนที่ไดคัทแล้ว)
 */
export function countLabelOpts(rollKey = "roll3-40x25"): PrintOpts {
  const layout = getRollPreset(rollKey)?.layout ?? ROLL_PRESETS[0].layout;
  return {
    // ค่าเริ่มต้น = QR (เจ้าของเลือก 2026-12-19) · คนที่ตั้ง ⭐ แม่แบบไว้ยังได้แบบของตัวเอง
    showQR: true, qrLink: false, showBarcode: false, barcodeFormat: "CODE128", labelStyle: "center",
    showCode: true, showName: true, showPrice: false, preset: "a4-3x8", custom: { ...layout },
    logoMode: "none", logo: null, codeColor: "#000000", showBorder: false,
    sizes: { qr: 14, barcodeH: 10, fontCode: 7, fontName: 6 },
  };
}

/** ค่าตั้งต้นตอนเปิดหน้าพิมพ์จากรายการ = แม่แบบ ⭐ ของผู้ใช้ (ถ้ามี) ไม่งั้น countLabelOpts — ใช้ร่วม open.ts + หน้าพิมพ์ */
export function defaultPrintOpts(rollKey?: string): PrintOpts {
  let opts = countLabelOpts(rollKey);
  try {
    const def = localStorage.getItem(DEFAULT_TEMPLATE_KEY);
    const tpls = JSON.parse(localStorage.getItem(LAYOUT_TEMPLATES_KEY) ?? "[]") as SavedTemplate[];
    const t = def ? tpls.find((x) => x.name === def) : undefined;
    if (t?.opts) opts = { ...t.opts };
    else if (t?.layout) opts = { ...opts, custom: { ...t.layout } };
  } catch { /* ไม่มี localStorage (ฝั่งเซิร์ฟเวอร์) */ }
  return opts;
}

export const PRINT_PAYLOAD_KEY = "barcode_print_payload";   // sessionStorage — ส่ง payload ไปหน้าพิมพ์
export const QR_LOGO_KEY = "barcode_qr_logo";                // localStorage — จำโลโก้ล่าสุด
export const MAX_LABELS = 2000;                              // เพดานกันพิมพ์เยอะเกินจนค้าง

/**
 * แบบจัดเอง (ลากวาง) เริ่มต้น — วางตามช่องที่ติ๊กไว้ตอนนี้ (บาร์โค้ด/QR บน · ข้อความเรียงล่าง) แล้วให้ผู้ใช้ลากต่อ · pure
 * w/h = ขนาดดวง (มม.) จาก labelCellSize
 */
export function defaultFreeLayout(o: PrintOpts, w: number, h: number): FreeLayout {
  const pad = Math.max(0.8, Math.min(w, h) * 0.04);
  const texts: FreeElemKey[] = ["code", "name", "price", "loc", "date", "text"];
  const on: Record<FreeElemKey, boolean> = {
    barcode: o.showBarcode !== false, qr: !!o.showQR, code: !!o.showCode, name: !!o.showName, price: !!o.showPrice,
    loc: !!o.showLoc, date: !!o.showDate, text: !!(o.extraText ?? "").trim(),
  };
  const lineH = Math.max(2.2, h * 0.11);
  const shownTexts = texts.filter((k) => on[k]);
  const textBlock = Math.min(h * 0.55, shownTexts.length * lineH);
  const topH = Math.max(4, h - textBlock - pad * 2);
  const elems: FreeElem[] = [];
  const qrW = on.qr ? Math.min(topH, w * 0.4) : 0;
  elems.push({ key: "barcode", x: pad, y: pad, w: Math.max(4, w - pad * 2 - (qrW ? qrW + pad : 0)), h: topH, hidden: !on.barcode });
  elems.push({ key: "qr", x: w - pad - (qrW || Math.min(topH, w * 0.4)), y: pad, w: qrW || Math.min(topH, w * 0.4), h: qrW || Math.min(topH, w * 0.4), hidden: !on.qr });
  let y = pad + topH;
  for (const k of texts) {
    const shown = on[k];
    elems.push({ key: k, x: pad, y: shown ? y : h - pad - lineH, w: w - pad * 2, h: lineH, font: k === "code" ? 7 : 6, bold: k === "code" || k === "price", align: "center", hidden: !shown });
    if (shown) y += lineH;
  }
  const r = (n: number) => Math.round(n * 10) / 10;
  return { w: r(w), h: r(h), elems: elems.map((e) => ({ ...e, x: r(e.x), y: r(e.y), w: r(e.w), h: r(e.h) })) };
}

/** ขยับ/ย่อชิ้นไม่ให้หลุดขอบดวง (มม. · ปัด 0.1) · pure */
export function clampFreeElem(e: FreeElem, w: number, h: number): FreeElem {
  const r = (n: number) => Math.round(n * 10) / 10;
  const ew = Math.max(1, Math.min(w, e.w)), eh = Math.max(1, Math.min(h, e.h));
  return { ...e, w: r(ew), h: r(eh), x: r(Math.max(0, Math.min(w - ew, e.x))), y: r(Math.max(0, Math.min(h - eh, e.y))) };
}

/** ชนิดโค้ดบนฉลาก (ปุ่มลัดบนหัวหน้าพิมพ์): QR · บาร์โค้ด · ทั้งคู่ */
export type LabelKind = "qr" | "barcode" | "both";
export const labelKindOf = (o: Pick<PrintOpts, "showQR" | "showBarcode">): LabelKind => (o.showQR && o.showBarcode ? "both" : o.showQR ? "qr" : "barcode");
export const labelKindPatch = (k: LabelKind): Pick<PrintOpts, "showQR" | "showBarcode"> => ({ showQR: k !== "barcode", showBarcode: k !== "qr" });

/** ขนาดแบบแถบเลื่อน S–XL — คูณจากขนาดอัตโนมัติของดวง */
export const SIZE_STEPS = [{ key: "S", f: 0.8 }, { key: "M", f: 1 }, { key: "L", f: 1.2 }, { key: "XL", f: 1.4 }] as const;
/** ขนาดตอนนี้ใกล้ขั้นไหนที่สุด (index ใน SIZE_STEPS) · pure */
export function nearestSizeStep(cur: number, auto: number): number {
  const ratio = auto > 0 ? cur / auto : 1;
  let best = 1, d = Infinity;
  SIZE_STEPS.forEach((s, i) => { const x = Math.abs(s.f - ratio); if (x < d) { d = x; best = i; } });
  return best;
}

/** A4 สำเร็จรูป → เลย์เอาต์ตั้งเอง (ค่าเท่าเดิม) — ใช้ตอนผู้ใช้เริ่มปรับขอบ/ขนาดเองบน A4 · ปัดขนาดดวงลง กันแถวสุดท้ายหลุดหน้า · pure */
export function presetToCustom(key: string): CustomLayout {
  const p = getPreset(key);
  const f1 = (n: number) => Math.floor(n * 10) / 10;
  return {
    mode: "a4", cols: p.cols, gapX: p.gap, gapY: p.gap,
    labelW: f1((210 - 2 * p.margin - (p.cols - 1) * p.gap) / p.cols), labelH: f1((297 - 2 * p.margin - (p.rows - 1) * p.gap) / p.rows),
    mTop: p.margin, mBottom: p.margin, mLeft: p.margin, mRight: p.margin, rollWidth: 100, rollSplit: "row", offsetX: 0, offsetY: 0,
  };
}

/** ค่าจัดหน้า (ขอบ + เลื่อน) — จำแยกตามขนาดกระดาษ ในเครื่องนี้ (เครื่องพิมพ์แต่ละเครื่องเพี้ยนไม่เท่ากัน · เว็บรู้ชื่อเครื่องพิมพ์ไม่ได้) */
export type PageAlign = Pick<CustomLayout, "mTop" | "mBottom" | "mLeft" | "mRight" | "offsetX" | "offsetY">;
export const ALIGN_KEYS = ["mTop", "mBottom", "mLeft", "mRight", "offsetX", "offsetY"] as const;
/** ชื่อขนาดกระดาษไว้จำค่าจัดหน้า เช่น roll:40x25x3 · a4:63x34x3 · pure */
export function paperKeyOf(c: CustomLayout): string {
  return `${c.mode}:${c.labelW}x${c.labelH}x${c.cols}`;
}
const ALIGN_PREFIX = "barcode_align:";
export function readSavedAlign(key: string): Partial<PageAlign> | null {
  try { const v = JSON.parse(localStorage.getItem(ALIGN_PREFIX + key) ?? "null"); return v && typeof v === "object" ? v as Partial<PageAlign> : null; } catch { return null; }
}
export function saveAlign(key: string, a: PageAlign) {
  try { localStorage.setItem(ALIGN_PREFIX + key, JSON.stringify(a)); } catch { /* ignore */ }
}

// ── ประเภทบาร์โค้ด (ตัววาด JsBarcode) ──
export type BarcodeFormat = "CODE128" | "CODE93" | "CODE39" | "codabar" | "EAN13" | "EAN8" | "UPC" | "UPCE" | "ITF14" | "ITF" | "MSI";
export type BarcodeGroup = "any" | "digits";
/** รายชื่อประเภทที่เลือกได้ · label = ฟังก์ชัน (สลับภาษาตอน render) */
export const BARCODE_FORMATS: { key: BarcodeFormat; group: BarcodeGroup; label: (t: (th: string, en: string) => string) => string }[] = [
  { key: "CODE128", group: "any", label: (t) => t("Code 128 — ค่าเริ่มต้น", "Code 128 — default") },
  { key: "CODE93", group: "any", label: () => "Code 93" },
  { key: "CODE39", group: "any", label: (t) => t("Code 39 (ตัวพิมพ์ใหญ่)", "Code 39 (upper case)") },
  { key: "codabar", group: "any", label: (t) => t("Codabar (ตัวเลข + - $ : / . +)", "Codabar (digits + - $ : / . +)") },
  { key: "EAN13", group: "digits", label: (t) => t("EAN-13 (ห้าง/ร้านค้า · 13 หลัก)", "EAN-13 (retail · 13 digits)") },
  { key: "EAN8", group: "digits", label: (t) => t("EAN-8 (8 หลัก)", "EAN-8 (8 digits)") },
  { key: "UPC", group: "digits", label: (t) => t("UPC-A (12 หลัก)", "UPC-A (12 digits)") },
  { key: "UPCE", group: "digits", label: (t) => t("UPC-E (8 หลัก)", "UPC-E (8 digits)") },
  { key: "ITF14", group: "digits", label: (t) => t("ITF-14 (กล่องลัง · 14 หลัก)", "ITF-14 (cartons · 14 digits)") },
  { key: "ITF", group: "digits", label: (t) => t("ITF (ตัวเลขจำนวนหลักคู่)", "ITF (even number of digits)") },
  { key: "MSI", group: "digits", label: (t) => t("MSI (ตัวเลข)", "MSI (digits)") },
];

/** หลักตรวจสอบแบบ GS1 (EAN/UPC/ITF-14) ของเลขที่ยังไม่มีหลักสุดท้าย · pure */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) { const d = Number(body[body.length - 1 - i]); sum += i % 2 === 0 ? d * 3 : d; }
  return (10 - (sum % 10)) % 10;
}
const withCheck = (raw: string, full: number): string | null => {
  if (!/^\d+$/.test(raw)) return null;
  if (raw.length === full - 1) return raw + gs1CheckDigit(raw);          // ไม่มีหลักตรวจสอบ → เติมให้
  if (raw.length === full) return gs1CheckDigit(raw.slice(0, -1)) === Number(raw[full - 1]) ? raw : null;   // มีแล้ว → ต้องถูก
  return null;
};

/** แปลงรหัสให้ตรงประเภท — คืน null = ใช้กับประเภทนี้ไม่ได้ · pure */
export function encodeForFormat(format: BarcodeFormat, raw: string): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  switch (format) {
    case "CODE128": return v;
    case "CODE39": return v.toUpperCase().replace(/[^A-Z0-9\-. $/+%]/g, "-");
    case "CODE93": return /^[A-Za-z0-9\-. $/+%]+$/.test(v) ? v.toUpperCase() : null;
    case "codabar": return /^[0-9\-$:/.+]+$/.test(v) ? v : null;
    case "EAN13": return withCheck(v, 13);
    case "EAN8": return withCheck(v, 8);
    case "UPC": return withCheck(v, 12);
    case "ITF14": return withCheck(v, 14);
    case "UPCE": return /^\d{6}$|^[01]\d{7}$/.test(v) ? v : null;
    case "ITF": return /^\d+$/.test(v) && v.length % 2 === 0 ? v : null;
    case "MSI": return /^\d+$/.test(v) ? v : null;
  }
}

/** รหัสนี้จะพิมพ์เป็นอะไร: ตามประเภท / สำรอง Code 128 / ไม่พิมพ์ (null) · pure */
export function resolveBarcode(format: BarcodeFormat, raw: string, fallback = true): { format: BarcodeFormat; value: string; fellBack: boolean } | null {
  const enc = encodeForFormat(format, raw);
  if (enc != null) return { format, value: enc, fellBack: false };
  if (fallback && raw.trim()) return { format: "CODE128", value: raw.trim(), fellBack: true };
  return null;
}
