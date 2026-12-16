/**
 * prompt คัดลอกไป Gemini / ChatGPT ของแท็บ "สร้าง" ในสตูดิโอวิดีโอโปรโมท (copy-only · ลงทะเบียนใน lib/ai-prompt-mode)
 * แยกไฟล์เล็กไว้ เพราะ lib/ai-prompt-mode ถูกโหลดหลายหน้า — ห้าม import ของหนักที่นี่
 */
/* ───────── prompt คัดลอกไป Gemini / ChatGPT (copy-only · แอดมินแก้ prompt กลางได้ที่ศูนย์ AI) ───────── */
export const PROMPT_SHEET_KEY = "copy.promo_sticker_sheet";
export const PROMPT_REAL_KEY = "copy.promo_real_image";
export const PROMPT_BG_KEY = "copy.promo_background";
export const COPY_PROMPT_VARS = [
  { key: "request", th: "สิ่งที่อยากได้", en: "What you want" },
  { key: "colors", th: "สีแบรนด์", en: "Brand colours" },
  { key: "brand", th: "ชื่อแบรนด์", en: "Brand name" },
  { key: "count", th: "จำนวนชิ้น (แผ่นสติกเกอร์)", en: "Number of pieces (sheet)" },
];
export const PROMPT_SHEET_DEFAULT = [
  "สร้างภาพ \"แผ่นสติกเกอร์\" สำหรับวิดีโอโปรโมทสินค้า: {{request}}",
  "- มี {{count}} ชิ้น แต่ละชิ้นเป็นสติกเกอร์แยกกัน วางห่างกันชัดเจน ไม่ซ้อนหรือแตะกัน",
  "- พื้นหลังสีขาวล้วนเรียบ ไม่มีเงา ไม่มีลาย ไม่มีกรอบรอบแผ่น",
  "- สไตล์กราฟิกแบน สีสด ขอบขาวหนารอบแต่ละชิ้น อ่านง่ายบนมือถือ",
  "- ใช้สีหลัก: {{colors}} · แบรนด์ {{brand}}",
  "- ถ้ามีตัวหนังสือ ให้สั้นและสะกดถูกต้อง",
  "(ถ้าทำได้ ให้แยกแต่ละชิ้นเป็นเลเยอร์/ไฟล์ PNG พื้นใสแยกกันด้วย)",
].join("\n");
export const PROMPT_REAL_DEFAULT = [
  "สร้างภาพสมจริง 1 ชิ้น สำหรับใช้ในวิดีโอโปรโมทสินค้า: {{request}}",
  "- วัตถุอยู่กลางภาพ เห็นครบทั้งชิ้น ไม่ถูกตัดขอบ",
  "- พื้นหลังสีขาวล้วนหรือพื้นใส เพื่อตัดพื้นได้ง่าย",
  "- แสงสตูดิโอนุ่ม คมชัด สีเข้ากับ {{colors}}",
].join("\n");
export const PROMPT_BG_DEFAULT = [
  "สร้างภาพพื้นหลังแนวตั้ง 9:16 สำหรับวิดีโอโปรโมทสินค้า: {{request}}",
  "- เว้นพื้นที่ว่างตรงกลางสำหรับวางสินค้าและข้อความ",
  "- โทนสีหลัก {{colors}} · แบรนด์ {{brand}}",
  "- ไม่มีตัวหนังสือในภาพ",
].join("\n");
/** เติมตัวแปร {{key}} ใน prompt (ตัวที่ไม่มีค่า = ขีด -) */
export const fillCopyPrompt = (tpl: string, v: Record<string, string>) => tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => (v[k] ?? "").trim() || "-");
