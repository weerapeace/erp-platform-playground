/**
 * ของกลาง "AI อ่านรูปสินค้าเติมข้อมูล" — ส่วนที่ไม่แตะเซิร์ฟเวอร์ (ใช้ได้ทั้งหน้าจอ API และเทสต์) · 2026-12-16
 *
 *   ฝ่ายถ่ายรูปส่งรูปกลับ 3 แบบ: product = รูปสินค้า · detail = รูปรายละเอียด · size = รูปขนาด (มีไม้บรรทัด/ตัวเลขกำกับ)
 *   guessSlots   = โยนรวมทีเดียว → เดาว่ารูปไหนแบบไหน (จากชื่อไฟล์ก่อน · ไม่มีคำบอก = เรียงตามลำดับ สินค้า→รายละเอียด→ขนาด) แก้ได้
 *   AI อ่าน → สี · วัสดุ · จุดเด่น · กว้าง×ยาว×สูง · วงใน · น้ำหนัก · ชื่อแนะนำ (ค่าที่ไม่แน่ใจ = ไม่ตอบ)
 *   normalizePhotoRead = เก็บเฉพาะค่าที่ใช้ได้ (ตัวเลข > 0 · สีต้องอยู่ในรายการ) → หน้าจอโชว์เป็นสีฟ้า "AI เดา" ให้คนยืนยัน/แก้
 *   ไม่บันทึกอะไรเอง — ผู้เรียก (ฟอร์มสินค้า/หน้าสินค้า) เป็นคนใส่ลงช่องแล้วให้คนกดบันทึก
 *
 * เซิร์ฟเวอร์: lib/product-photo-read-server.ts · API: POST /api/ai/product-photo-read · หน้าจอ: components/product-photo-read
 * ศูนย์ AI key: ai.product_photo_read (ปิดได้ · ปุ่มโชว์ราคา AiPriceTag)
 */

export const PHOTO_READ_KEY = "ai.product_photo_read";

export type PhotoSlot = "product" | "detail" | "size";
export const PHOTO_SLOTS: PhotoSlot[] = ["product", "detail", "size"];
export const PHOTO_SLOT_LABEL: Record<PhotoSlot, { th: string; en: string }> = {
  product: { th: "รูปสินค้า", en: "Product" },
  detail: { th: "รูปรายละเอียด", en: "Detail" },
  size: { th: "รูปขนาด", en: "Size" },
};

const SLOT_HINTS: [PhotoSlot, RegExp][] = [
  ["size", /size|ขนาด|dimension|measure|ruler|วัด|ไซซ์/i],
  ["detail", /detail|รายละเอียด|close|zoom|ซูม|macro|texture/i],
  ["product", /product|main|cover|สินค้า|หลัก|front/i],
];

/**
 * เดาแบบของรูปที่โยนมาพร้อมกัน — ชื่อไฟล์มีคำบอก = ตามคำ · ที่เหลือเรียงตามลำดับไปช่องที่ยังว่าง (สินค้า → รายละเอียด → ขนาด)
 * taken = แบบที่มีรูปอยู่แล้ว (ไม่ทับ แต่ถ้าเต็มหมด รูปเกินถือเป็น "รูปรายละเอียด")
 */
export function guessSlots(names: string[], taken: PhotoSlot[] = []): PhotoSlot[] {
  const used = new Set<PhotoSlot>(taken);
  const out: (PhotoSlot | null)[] = names.map((n) => {
    const hit = SLOT_HINTS.find(([, re]) => re.test(n));
    if (hit) { used.add(hit[0]); return hit[0]; }
    return null;
  });
  return out.map((s) => {
    if (s) return s;
    const free = PHOTO_SLOTS.find((x) => !used.has(x));
    if (free) { used.add(free); return free; }
    return "detail";
  });
}

/** ผลที่ AI อ่านได้ (ค่าว่าง = AI ไม่แน่ใจ ไม่ตอบ) */
export type PhotoReadResult = {
  name?: string;
  color?: string;          // ต้องตรงกับรายการสีที่ให้ (ถ้าไม่ตรง ย้ายไปใส่ใน color_raw)
  color_raw?: string;      // สีที่ AI เห็นแต่ไม่มีในรายการ
  material?: string;
  highlights?: string;     // จุดเด่น/รายละเอียด (ข้อความสั้น)
  size_l?: number; size_h?: number; size_t?: number;   // กว้าง × ยาว × สูง (ซม.)
  inner_w?: number; inner_h?: number;                  // วงในแนวนอน/แนวตั้ง (ซม.)
  weight_g?: number;
  note?: string;           // สิ่งที่ AI อยากบอก (เช่น "รูปขนาดไม่มีไม้บรรทัด")
};

export type PhotoReadField = Exclude<keyof PhotoReadResult, "color_raw" | "note">;
export const PHOTO_READ_FIELDS: { key: PhotoReadField; th: string; en: string; unit?: string }[] = [
  { key: "name", th: "ชื่อแนะนำ", en: "Suggested name" },
  { key: "color", th: "สี", en: "Color" },
  { key: "material", th: "วัสดุ", en: "Material" },
  { key: "highlights", th: "จุดเด่น/รายละเอียด", en: "Highlights" },
  { key: "size_l", th: "กว้าง", en: "Width", unit: "cm" },
  { key: "size_h", th: "ยาว", en: "Length", unit: "cm" },
  { key: "size_t", th: "สูง", en: "Height", unit: "cm" },
  { key: "inner_w", th: "วงในแนวนอน", en: "Inner width", unit: "cm" },
  { key: "inner_h", th: "วงในแนวตั้ง", en: "Inner height", unit: "cm" },
  { key: "weight_g", th: "น้ำหนัก", en: "Weight", unit: "g" },
];

const NUM_KEYS = ["size_l", "size_h", "size_t", "inner_w", "inner_h", "weight_g"] as const;
const TEXT_MAX: Record<string, number> = { name: 120, material: 80, highlights: 400, note: 200, color_raw: 60 };

/** คำตอบดิบจาก AI → เก็บเฉพาะค่าที่ใช้ได้ · colors = รายการสีที่มี (ตรงตัว ไม่สนตัวพิมพ์) */
export function normalizePhotoRead(raw: unknown, colors: string[] = []): PhotoReadResult {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: PhotoReadResult = {};
  const txt = (k: string) => { const v = src[k]; if (typeof v !== "string") return undefined; const s = v.trim().slice(0, TEXT_MAX[k] ?? 120); return s || undefined; };
  for (const k of ["name", "material", "highlights", "note"] as const) { const s = txt(k); if (s) out[k] = s; }
  for (const k of NUM_KEYS) {
    const v = src[k];
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/,/g, "").replace(/[^\d.]/g, "")) : NaN;
    if (Number.isFinite(n) && n > 0 && n < 100000) out[k] = Math.round(n * 10) / 10;
  }
  const c = txt("color");
  if (c) {
    const hit = colors.find((x) => x.trim().toLowerCase() === c.toLowerCase());
    if (hit) out.color = hit; else out.color_raw = c;
  }
  if (!out.color_raw) { const r = txt("color_raw"); if (r) out.color_raw = r; }
  return out;
}

/** คำสั่งระบบให้ AI (ไทย · ตอบ JSON) */
export function photoReadSystem(colors: string[], context?: { type?: string; name?: string }): string {
  return [
    "คุณช่วยกรอกข้อมูลสินค้าในคลังจากรูปถ่าย (อะไหล่/เข็มขัด/กระเป๋า/เครื่องหนังและของใกล้เคียง).",
    "รูปที่ได้มีป้ายบอกแบบ: [สินค้า] = รูปตัวสินค้า · [รายละเอียด] = รูปใกล้/มุมอื่น · [ขนาด] = รูปวัดขนาดมีไม้บรรทัดหรือตัวเลขกำกับ.",
    "ตอบ JSON object เท่านั้น คีย์: name, color, material, highlights, size_l, size_h, size_t, inner_w, inner_h, weight_g, note.",
    "กติกา: ใส่เฉพาะค่าที่เห็นชัดจากรูป ไม่แน่ใจ = ไม่ต้องใส่คีย์นั้น · ห้ามเดาขนาดจากรูปที่ไม่มีไม้บรรทัด/ตัวเลข.",
    "size_l = กว้าง · size_h = ยาว · size_t = สูง/หนา · inner_w/inner_h = ขนาดวงใน (ห่วง/หัวเข็มขัด) · หน่วยเป็นเซนติเมตร (ตัวเลขล้วน) · weight_g = กรัม (เฉพาะเห็นตัวเลขบนตาชั่ง).",
    "name = ชื่อสินค้าภาษาไทยสั้น ๆ ตามที่ร้านเรียก (เช่น 'หัวเข็มขัดทองเหลือง 4 ซม.') · highlights = จุดเด่น 1-3 ข้อ คั่นด้วย ' · '.",
    `color ต้องเลือกจากรายการนี้เท่านั้น (ถ้าไม่ตรงเลย ให้ใส่สีที่เห็นใน note แทน): ${colors.slice(0, 200).join(", ") || "(ไม่มีรายการ — ไม่ต้องใส่ color)"}`,
    context?.type ? `ประเภทสินค้าที่ผู้ใช้เลือกไว้: ${context.type}` : "",
    context?.name ? `ชื่อเรียกชั่วคราวที่คนนับตั้งไว้: ${context.name}` : "",
  ].filter(Boolean).join("\n");
}
