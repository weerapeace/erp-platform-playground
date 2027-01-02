/**
 * 🔤 รายชื่อสไตล์ตัวหนังสือแต่ง + รูปประกอบ (ข้อมูลล้วน ใช้ได้ทั้งเว็บและเซิร์ฟเวอร์) — ตัววาด app/tasks/studio/lettering/lettering-art.ts
 *   เพิ่มสไตล์ = เพิ่มแถวที่นี่ + ตัววาดชื่อเดียวกันใน ART · เจ้าของขอ "รูปประกอบ และเยอะ ๆ" (2027-01-01)
 */
import type { FontRoleKey } from "@/lib/studio-lettering";

export type ArtGroup = "sale" | "bold" | "cute" | "lux" | "metal";
/** บทบาทฟอนต์ที่แต่ละสไตล์ใช้ (ไม่ระบุ = ตัวหนา) */
export const ART_ROLES: Record<string, FontRoleKey[]> = { seal: ["serif"], neon: ["neon"], dots: ["comic"], retro: ["retro"], echo: ["heavy", "sign2"], swipe: ["brush"], puffy: ["round"], bubble: ["comic"], candy: ["round"], cut: ["heavy", "serif", "comic"], marker: ["hand"], frame: ["serif"], plaque: ["serif"], plate: ["fine"], diecut: ["fine"], liquid: ["fine"], leaf: ["play"], slant: ["slant"] };
/** สีโลหะ 3 สีหลัก (เลือกสีอื่นก็ได้ จะเป็นฟอยล์สีนั้น) */
export const SILVER = "#b4b8bd", GOLD_METAL = "#cf974a", ROSE_METAL = "#d4958a";
export const METAL_COLORS: { value: string; hex: string; th: string; en: string }[] = [
  { value: SILVER, hex: SILVER, th: "เงิน", en: "Silver" }, { value: GOLD_METAL, hex: GOLD_METAL, th: "ทอง", en: "Gold" }, { value: ROSE_METAL, hex: ROSE_METAL, th: "โรสโกลด์", en: "Rose gold" },
];
/** ไฟล์ PSD ต้นฉบับใน Google Drive (ดับเบิลคลิกแก้คำได้) ต่อสไตล์ */
const PSD = { A: "14dPWZ9XkCZkybNl4kftviub-oxwiUVbR", B2: "1PHXeL4s-aZqTP02witVb4FTwuQEd_aGH", C: "1muiN1R1lLaGhCDwTseo75iBcra8G7l0u", D: "1fkhteLmy6aZAXfHPhk86nm2DzXMyUnIv", E: "1zIAE7uuECZF6vcug2w9AE-Xp-HmGhQBS", F: "1bCIow8vh2Ym25LIL2uI3EHBF5dr81aE0", B: "14QJdQtrdrNgRpo-Qjtwdi619dtVGCm_L" };
const METAL_PSD: Record<string, string> = { foil: PSD.A, plate: PSD.B, diecut: PSD.B2, liquid: PSD.C, leaf: PSD.D, emboss: PSD.E, deboss: PSD.E, cutout: PSD.E, slant: PSD.F };
export const metalPsdUrl = (style: string): string | null => (METAL_PSD[style] ? `https://drive.google.com/uc?export=download&id=${METAL_PSD[style]}` : null);
/** color = สีเริ่มของสไตล์ · back = พื้นที่โชว์แล้วสวย · hint = คำตัวอย่าง (ช่องราคา 2 ช่องใช้กับ price) */
export type ArtStyle = { key: string; th: string; en: string; group: ArtGroup; color: string; back: string; price?: boolean };
const s = (group: ArtGroup, key: string, th: string, en: string, color: string, back: string, price = false): ArtStyle => ({ key, th, en, group, color, back, ...(price ? { price } : {}) });
export const ART_STYLES: ArtStyle[] = [
  s("sale", "tag", "ป้ายราคา", "Price tag", "#ffd21f", "#a5141b"),
  s("sale", "strike", "ราคาเดิมขีดฆ่า", "Old price crossed out", "#e11d2a", "#ffe9b8", true),
  s("sale", "burst", "ตราระเบิด", "Starburst", "#e11d2a", "#ffd95a"),
  s("sale", "ticket", "คูปอง", "Coupon", "#ff5a36", "#fff1d6"),
  s("sale", "ribbon", "ริบบิ้น + ตัวใหญ่", "Ribbon + big type", "#d91c27", "#3c2a63"),
  s("sale", "seal", "ตราวงกลม", "Round seal", "#0f7a4d", "#f3eadb"),
  s("sale", "stamp", "ตรายาง", "Rubber stamp", "#c4161c", "#f3eadb"),
  s("sale", "speed", "พุ่งเร็ว", "Speed", "#ff3d2e", "#fff3c4"),
  s("bold", "sticker", "ตัวหนามีขอบ", "Outlined sticker", "#e11d2a", "#f6c9d2"),
  s("bold", "pop", "ตัวนูน 3D", "3D block", "#ffb703", "#274690"),
  s("bold", "neon", "นีออน", "Neon", "#ff3d9a", "#171029"),
  s("bold", "dots", "การ์ตูนลายจุด", "Comic dots", "#ffcb05", "#d7263d"),
  s("bold", "retro", "เส้นซ้อนย้อนยุค", "Retro stripes", "#e4572e", "#f7e7ce"),
  s("bold", "chrome", "โครเมียม", "Chrome", "#9fc3e8", "#1b1f3b"),
  s("bold", "echo", "ตัวเส้นซ้อน", "Echo outline", "#1a1412", "#f4d35e"),
  s("bold", "swipe", "ปาดพู่กันหลังคำ", "Paint swipe", "#d91c27", "#f3eadb"),
  s("cute", "puffy", "ตัวพอง", "Puffy", "#ff6fa5", "#fff0c9"),
  s("cute", "bubble", "คำพูดการ์ตูน", "Speech bubble", "#7c3aed", "#ffd6e7"),
  s("cute", "candy", "สีลูกกวาด", "Candy", "#ff8fb8", "#8fd3e8"),
  s("cute", "cut", "ตัดแปะ", "Cut-out letters", "#e4572e", "#cfe3d4"),
  s("cute", "tape", "เทปกาว", "Tape", "#ffcf56", "#b8d8d8"),
  s("cute", "marker", "ปากกาวง", "Marker circle", "#e11d2a", "#ffffff"),
  s("lux", "frame", "กรอบเส้นคู่", "Double frame", "#8a6a2f", "#f5efe2"),
  s("lux", "plaque", "ป้ายมงคล", "Lucky plaque", "#a5141b", "#f3d9a4"),
  // โลหะ (2027-01-02): ผิวฟอยล์/รอยขัดจริงจาก public/studio/metal · ตัววาด lettering-metal.ts · ต้นฉบับ PSD ใน METAL_PSD
  s("metal", "foil", "ฟอยล์พองนูน", "Puffy foil", SILVER, "#1d2440"),
  s("metal", "plate", "แผ่นป้ายปั๊มลาย", "Stamped plate", SILVER, "#15110f"),
  s("metal", "diecut", "ป้ายไดคัต", "Die-cut badge", SILVER, "#15110f"),
  s("metal", "liquid", "ทองเหลว", "Liquid gold", GOLD_METAL, "#15110f"),
  s("metal", "leaf", "ฟอยล์ทองประกาย", "Gold leaf glow", GOLD_METAL, "#4d0518"),
  s("metal", "emboss", "โลหะขัด นูน", "Brushed, raised", SILVER, "#3a2230"),
  s("metal", "deboss", "โลหะขัด ลึก", "Brushed, pressed in", SILVER, "#e9e2d6"),
  s("metal", "cutout", "โลหะ เจาะทะลุ", "Brushed, cut through", SILVER, "#7c1420"),
  s("metal", "slant", "ฟอยล์ตัวเอน", "Foil italic", SILVER, "#1d2440"),
];
export const artStyle = (k: unknown): ArtStyle | null => ART_STYLES.find((x) => x.key === k) ?? null;
export const ART_GROUPS: { key: ArtGroup; th: string; en: string }[] = [
  { key: "sale", th: "ลดราคา", en: "Sale" }, { key: "bold", th: "เด่นจัด", en: "Bold" }, { key: "cute", th: "น่ารัก", en: "Cute" }, { key: "lux", th: "หรู", en: "Luxury" }, { key: "metal", th: "โลหะ", en: "Metal" },
];

/** รูปประกอบรอบตัวหนังสือ (วาดเอง ไม่ติดลิขสิทธิ์) */
export const DECORS = [
  ["gift", "ของขวัญ", "Gifts"], ["coin", "เหรียญทอง", "Coins"], ["party", "พลุกระดาษ", "Confetti"], ["star", "ประกายดาว", "Sparkles"], ["heart", "หัวใจ", "Hearts"], ["flower", "ดอกไม้", "Flowers"],
  ["balloon", "ลูกโป่ง", "Balloons"], ["bag", "ถุงช้อปปิ้ง", "Shopping bags"], ["horn", "โทรโข่ง", "Megaphone"], ["bolt", "สายฟ้า", "Lightning"], ["fire", "ไฟลุก", "Flames"], ["crown", "มงกุฎ", "Crown"],
  ["lantern", "โคมแดง", "Lanterns"], ["ingot", "ก้อนทอง", "Gold ingots"], ["snow", "หิมะ", "Snow"], ["leaf", "ใบไม้", "Leaves"], ["cloud", "เมฆ", "Clouds"], ["bow", "โบว์", "Bows"],
].map(([key, th, en]) => ({ key, th, en }));
export const isDecor = (v: unknown): v is string => typeof v === "string" && DECORS.some((d) => d.key === v);
/** ลายโลหะ: สีและผิวตามตัวหนังสือ ใช้ได้กับทุกสไตล์ */
export const METAL_DECORS = [["m-flower", "ดอกไม้โลหะ", "Metal flowers"], ["m-star", "ดาวโลหะ", "Metal stars"], ["m-ring", "วงดาวโลหะ", "Ring of metal stars"], ["m-vine", "เถาวัลย์โลหะ", "Metal vines"]].map(([key, th, en]) => ({ key, th, en }));
export const isMetalDecor = (v: unknown): v is string => typeof v === "string" && METAL_DECORS.some((d) => d.key === v);
/** แสงประกาย: เก็บรวมในช่องรูปประกอบเป็น "glow:<รูปประกอบ>" (ไม่ต้องเพิ่มช่องในฐานข้อมูล) */
export const GLOW = "glow:";
export const splitDecor = (v: string | null): { glow: boolean; base: string | null } => (v?.startsWith(GLOW) ? { glow: true, base: v.slice(GLOW.length) || null } : { glow: false, base: v });
export const joinDecor = (glow: boolean, base: string | null): string | null => (glow ? GLOW + (base ?? "") : base);
/** รูปของทีมเองเป็นรูปประกอบ เก็บเป็น "pic:<ที่อยู่รูป>" */
export const PIC = "pic:";
export const decorPic = (v: string | null): string | null => (v?.startsWith(PIC) ? v.slice(PIC.length) : null);
const cleanBase = (v: unknown): string | null => (isDecor(v) || isMetalDecor(v) ? v : typeof v === "string" && v.startsWith(PIC) && /^(?!drive:|https?:|\/)[^\u0000-\u001f\\]{3,400}$/.test(v.slice(PIC.length)) && !v.includes("..") ? v : null);
export const cleanDecor = (v: unknown): string | null => { if (typeof v !== "string") return null; const { glow, base } = splitDecor(v); return joinDecor(glow, cleanBase(base)); };
