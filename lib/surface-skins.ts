/**
 * 🧵 ผิววัสดุจากภาพผิวจริง (ข้อมูลล้วน) — เจ้าของเลือก 2026-12-30: หนัง 9 แบบ + ผ้า 9 แบบ
 *   ไฟล์ = public/surfaces/<ชื่อ>.jpg (เทา 512×512 ต่อกันได้ไม่มีรอย) · รูปเล็กบนปุ่ม = public/surfaces/s/<ชื่อ>.jpg
 *   วาด/โหลดที่ components/fabric-lay/surface-tex เท่านั้น · เพิ่มผิวใหม่ = วางไฟล์ + เพิ่มแถวที่นี่ ทุกหน้าที่เลือกผิวจะเห็นเอง · คู่มือ docs/surface-skins.md
 */
export type SkinKey = "ph-litchi" | "ph-saffiano" | "ph-croc" | "ph-python" | "ph-ostrich" | "ph-nappa" | "ph-suede" | "ph-crackle" | "ph-woven" | "ph-duck" | "ph-cordura" | "ph-ripstop" | "ph-herring" | "ph-denim" | "ph-cord" | "ph-boucle" | "ph-mesh" | "ph-puffer";
export type Skin = {
  key: SkinKey; th: string; en: string; group: "leather" | "fabric"; /** ความเงาที่เหมาะ 0–100 */ gloss: number;
  /** ความสูงของลาย (ซม.) */ bump: number; /** ร่องเข้มลง 0–1 */ shade: number; /** 1 แผ่นภาพกว้าง/สูงจริง (ซม.) */ cm: number; cmH: number;
  /** ลาย 1 หน่วยที่ 100 % = กี่ มม. */ unit: [th: string, en: string, mm: number];
};
const row = (key: SkinKey, th: string, en: string, group: Skin["group"], gloss: number, bump: number, shade: number, cm: number, cmH: number, unit: Skin["unit"]): Skin => ({ key, th, en, group, gloss, bump, shade, cm, cmH, unit });
export const SKINS: Skin[] = [
  row("ph-litchi", "หนังลิ้นจี่", "Pebbled leather", "leather", 42, 0.075, 0.5, 3.98, 4.83, ["เม็ดหนัง", "Pebble", 3]),
  row("ph-saffiano", "ซาฟเฟียโน่", "Saffiano leather", "leather", 52, 0.04, 0.42, 3.94, 5.34, ["ช่องลาย", "Hatch", 1.3]),
  row("ph-croc", "จระเข้", "Crocodile", "leather", 70, 0.11, 0.55, 4.63, 3.44, ["เกล็ด", "Scale", 15]),
  row("ph-python", "งูหลาม", "Python", "leather", 58, 0.09, 0.55, 5.2, 3.37, ["เกล็ดใหญ่", "Large scale", 14]),
  row("ph-ostrich", "กระจอกเทศ", "Ostrich", "leather", 48, 0.04, 0.42, 4.17, 3.16, ["ระยะตุ่ม", "Quill spacing", 12]),
  row("ph-nappa", "นัปปา", "Nappa", "leather", 56, 0.022, 0.25, 5.09, 5.44, ["เม็ดหนัง", "Grain", 1]),
  row("ph-suede", "หนังกลับขนนุ่ม", "Soft suede", "leather", 4, 0.03, 0.4, 2.92, 3, ["ขนหนัง", "Nap", 1]),
  row("ph-crackle", "หนังแวกซ์", "Waxed leather", "leather", 45, 0.02, 0.55, 5.52, 3.63, ["รอยแตก", "Crackle", 5]),
  row("ph-woven", "หนังสาน", "Woven leather", "leather", 48, 0.13, 0.6, 3, 3.24, ["เส้นสาน", "Strip", 11]),
  row("ph-duck", "แคนวาสหนา", "Duck canvas", "fabric", 10, 0.05, 0.6, 3.64, 3.13, ["เส้นทอ", "Yarn", 2]),
  row("ph-cordura", "คอร์ดูร่า", "Cordura", "fabric", 30, 0.05, 0.6, 3, 2.92, ["เส้นทอ", "Yarn", 2]),
  row("ph-ripstop", "ไนลอนริปสตอป", "Ripstop nylon", "fabric", 42, 0.03, 0.45, 2.92, 2.9, ["ตาราง", "Grid", 7]),
  row("ph-herring", "ก้างปลา", "Herringbone", "fabric", 6, 0.05, 0.65, 3.87, 3, ["ก้างปลา", "Herringbone", 19]),
  row("ph-denim", "ยีนส์", "Denim", "fabric", 8, 0.045, 0.65, 3.31, 3.38, ["เส้นทแยง", "Twill line", 2]),
  row("ph-cord", "ลูกฟูก", "Corduroy", "fabric", 8, 0.11, 0.6, 3.41, 3.03, ["ร่อง", "Wale", 3.8]),
  row("ph-boucle", "ทวีดบูเคล่", "Boucle tweed", "fabric", 4, 0.1, 0.65, 3.29, 3.45, ["ปุ่มด้าย", "Loop", 3.5]),
  row("ph-mesh", "ตาข่ายแอร์เมช", "Air mesh", "fabric", 22, 0.12, 0.8, 3.32, 3.48, ["รูตาข่าย", "Hole", 6.5]),
  row("ph-puffer", "ไนลอนบุนวม", "Padded nylon", "fabric", 48, 0.22, 0.5, 2.91, 2.92, ["ช่องนวม", "Pad", 29]),
];
const BY = new Map<string, Skin>(SKINS.map((s) => [s.key, s]));
export const skinOf = (key: string | null | undefined): Skin | null => BY.get(key ?? "") ?? null;
export const skinFile = (key: SkinKey, small = false) => `/surfaces/${small ? "s/" : ""}${key.slice(3)}.jpg`;
/** ตัวเลือกพร้อมชื่อ สำหรับรายการผิวของหน้าอื่น */
export const skinOptions = (keys: SkinKey[]) => keys.map((k) => { const s = BY.get(k)!; return { key: s.key, th: s.th, en: s.en, gloss: s.gloss }; });

/** ขนาดลาย (%): เลื่อนได้ 25–400 · 4 ขนาดที่กดได้เลย */
export const GRAIN = { min: 25, max: 400 } as const;
export const GRAIN_STEPS: { v: number; th: string; en: string }[] = [{ v: 50, th: "เล็ก", en: "Small" }, { v: 100, th: "กลาง", en: "Medium" }, { v: 200, th: "ใหญ่", en: "Large" }, { v: 350, th: "ใหญ่มาก", en: "Extra large" }];
/** แถบเลื่อนแบบคูณ: เลื่อนเท่ากัน = ใหญ่ขึ้นเท่าตัวเท่ากัน */
export const grainToSlide = (g: number) => Math.round(100 * Math.log2(g / 100));
export const slideToGrain = (s: number) => Math.round(Math.min(GRAIN.max, Math.max(GRAIN.min, 100 * 2 ** (s / 100))));
/** ลาย 1 หน่วยใหญ่จริงเท่าไร เช่น "เกล็ด ≈ 1.5 ซม." */
export function grainText(key: string, grain: number): { th: string; en: string } | null {
  const s = skinOf(key); if (!s) return null;
  const mm = (s.unit[2] * grain) / 100, big = mm >= 10, n = (big ? mm / 10 : mm).toFixed(1);
  return { th: `${s.unit[0]} ≈ ${n} ${big ? "ซม." : "มม."}`, en: `${s.unit[1]} ≈ ${n} ${big ? "cm" : "mm"}` };
}
