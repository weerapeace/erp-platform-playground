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
  barcodeFormat?: "CODE128" | "CODE39";
  /**
   * รูปแบบการวางบนดวง
   *  center  = โค้ดอยู่บน ข้อความอยู่ล่าง จัดกลาง (แบบเดิม)
   *  sticker = ชื่อสินค้าบนสุด → บาร์โค้ด → เลขใต้บาร์โค้ด → ราคา · ชิดซ้าย (แบบป้ายสติกเกอร์ร้าน)
   */
  labelStyle?: "center" | "sticker";
  showCode: boolean;
  showName: boolean;
  showPrice: boolean;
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
export type PrintItem = { code: string; barcode: string; name: string; price: number | null; qty: number; brandLogo?: string | null; image?: string | null; icon?: string | null; sub?: string | null };
/** src = ลิงก์ที่สร้าง payload นี้ (?skus=…) — refresh หน้าแล้วยังจำจำนวนที่แก้ไว้ ไม่ดึงใหม่ทับ */
export type PrintPayload = { items: PrintItem[]; opts: PrintOpts; src?: string };

/**
 * ค่าเริ่มต้นตอนเปิดหน้าพิมพ์จากหน้านับสต๊อก (openBarcodePrint) — ถ้าผู้ใช้ตั้งแม่แบบ ⭐ ไว้ จะใช้แม่แบบนั้นแทน
 * ดวงเล็ก 40×25 → ไม่ใส่ QR (บาร์โค้ด Code128 + รหัส + ชื่อ สแกนง่ายกว่า) · ไม่มีเส้นตัด (พิมพ์ลงม้วนที่ไดคัทแล้ว)
 */
export function countLabelOpts(rollKey = "roll3-40x25"): PrintOpts {
  const layout = getRollPreset(rollKey)?.layout ?? ROLL_PRESETS[0].layout;
  return {
    showQR: false, qrLink: false, showBarcode: true, barcodeFormat: "CODE128", labelStyle: "center",
    showCode: true, showName: true, showPrice: false, preset: "a4-3x8", custom: { ...layout },
    logoMode: "none", logo: null, codeColor: "#000000", showBorder: false,
    sizes: { barcodeH: 10, fontCode: 7, fontName: 6 },
  };
}

export const PRINT_PAYLOAD_KEY = "barcode_print_payload";   // sessionStorage — ส่ง payload ไปหน้าพิมพ์
export const QR_LOGO_KEY = "barcode_qr_logo";                // localStorage — จำโลโก้ล่าสุด
export const MAX_LABELS = 2000;                              // เพดานกันพิมพ์เยอะเกินจนค้าง
