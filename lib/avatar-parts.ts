/**
 * avatar-parts — ทะเบียนชิ้นส่วนตัวละครจิบิ (ของกลาง components/avatar-maker)
 * ทุกชิ้นเป็นรูปโปร่งใส 362×620 ซ้อนบนตัวเปล่าตำแหน่งเดียวกัน · ไฟล์อยู่ public/avatar/
 * เพิ่มแบบใหม่ = เพิ่มไฟล์ + เพิ่มบรรทัดในลิสต์ข้างล่าง · หรือส่งผ่านคลังชิ้นส่วน (ตาราง avatar_parts · /profile/avatar-parts) ให้แอดมินอนุมัติ
 */
import { avatarSrc } from "@/lib/r2-image";
import type { Pic3d } from "@/lib/avatar3d-pic";
import { cleanPose, type AvatarPose } from "@/lib/avatar-motion";
import { KEY_COLORS, isColourMode, normalizeZoneInfo, type ColourMode, type ZoneInfo } from "@/lib/avatar-zones";
export type AvatarGender = "f" | "m";
export type AvatarConfig = {
  g: AvatarGender;
  hair: string; hc: string;
  /** สีที่ 2 / สีที่ 3 (โซนสีที่ 2/3 ของชิ้นจากคลัง) — ผม / ของบนหัว / ชุด */
  hc2: string; tc2: string; oc2: string;
  hc3: string; tc3: string; oc3: string;
  eyes: string; ec: string;
  brows: string; bc: string;      // bc ว่าง = ตามสีผม
  mouth: string;
  hat: string; tc: string;        // hat ว่าง = ไม่ใส่ · tc ว่าง = สีเดิมของหมวก
  facc: string;                   // ว่าง = ไม่ใส่
  outfit: string; oc: string;
  /** ของในมือ (อาวุธ/เครื่องมือ/ของถือ) · ว่าง = ไม่ใส่ · hic ว่าง = สีเดิมของรูป */
  held: string; hic: string; hic2: string; hic3: string;
  skin: string; bg: string;
  /** ท่าประจำตัว (lib/avatar-motion) · still = ภาพนิ่ง */
  pose: AvatarPose;
};
export type AvatarCategory = "hair" | "eyes" | "brows" | "mouth" | "hat" | "facc" | "outfit" | "held";
export type AvatarOption = { id: string; th: string; en: string; /** ชิ้นจากคลัง (อนุมัติแล้ว) */ src?: string; clipHair?: boolean; /** ชิ้นเฉพาะช่วงเทศกาล (ตัวแต่งไม่โชว์ให้เลือกเอง) */ so?: boolean; /** ชิ้นตั้งต้นที่แอดมินซ่อน (ตัวแต่งไม่โชว์ · คนที่ใส่อยู่ยังวาดได้) */ hid?: boolean };
/** ชิ้นส่วนจากคลัง (ตาราง avatar_parts ที่อนุมัติแล้ว) — id ขึ้นต้น "u-" · g null = ใช้ได้ทั้งสองเพศ */
export type AvatarExtraPart = { id: string; cat: AvatarCategory; g: AvatarGender | null; th: string; en: string; src: string; clipHair?: boolean;
  /** แผนที่โซนสี (PNG · lib/avatar-zones) — ไม่มี = ระบายสีอัตโนมัติแบบเดิม */ zones?: string;
  /** ความเข้มของโซน "สีหลักเข้ม" (0.3–0.95) */ dark?: number;
  /** มีโซนสีที่ 2 → ตัวแต่งโชว์แถวสีที่ 2 */ z2?: boolean;
  /** มีโซนสีที่ 3 → ตัวแต่งโชว์แถวสีที่ 3 */ z3?: boolean;
  /** ชุดแทนทั้งตัว — ไม่วาดตัวเปล่าใต้คอ (แขน/ขา/ท่า มาจากรูปชุด) */ fb?: boolean;
  /** โหมดสี (key = สีคีย์ · finished = ชุดสำเร็จ ตัวแต่งไม่โชว์แถวสี) — ไม่มี = แบบเดิม */ cm?: ColourMode;
  /** สีตั้งต้น + ชื่อโซนที่คนอัปโหลดตั้ง (ปุ่ม "สีเดิม" กลับมาที่สีนี้ · ชื่อโชว์แทน สีที่ 1/2/3) */ zi?: ZoneInfo;
  /** ลำดับชั้นของชิ้น (meta.layer) · ไม่มี = ตามหมวด */ ly?: AvatarPartLayer;
  /** แท็กเทศกาล (avatar_tags.id · lib/avatar-seasons) */ tags?: string[];
  /** ใส่ได้เฉพาะช่วงเทศกาล — ตัวแต่งไม่โชว์ให้เลือกเอง (ติดแท็กแต่ไม่ติ๊ก "ใช้ได้ตลอดปีด้วย") */ so?: boolean };

export const AVATAR_W = 362, AVATAR_H = 620;
export const AVATAR_DIR = "/avatar";

export const AVATAR_HAIR: Record<AvatarGender, AvatarOption[]> = {
  f: [
    { id: "braid", th: "ลอนยาว+เปีย", en: "Wavy braid" }, { id: "straight", th: "ยาวตรง", en: "Long straight" },
    { id: "bob", th: "บ็อบหน้าม้า", en: "Bob with bangs" }, { id: "bun", th: "มวยสูง", en: "High bun" },
    { id: "twin", th: "ทวินเทล", en: "Twin tails" },
  ],
  m: [
    { id: "center", th: "แสกกลาง", en: "Center part" }, { id: "fringe", th: "หน้าม้า", en: "Fringe" },
    { id: "swept", th: "ปัดข้าง", en: "Side swept" }, { id: "messy", th: "ฟูยุ่ง", en: "Messy" },
    { id: "buzz", th: "สั้นเกรียน", en: "Buzz cut" },
  ],
};
export const AVATAR_OUTFIT: Record<AvatarGender, AvatarOption[]> = {
  f: [
    { id: "denim", th: "ยีนส์+บูท", en: "Denim and boots" }, { id: "school", th: "เชิ้ตโบว์", en: "Bow blouse" },
    { id: "dress", th: "เดรส", en: "Dress" }, { id: "hoodie", th: "ฮู้ดดี้", en: "Hoodie" },
    { id: "factory", th: "ชุดช่าง", en: "Work uniform" }, { id: "polo", th: "โปโลบริษัท", en: "Company polo" },
  ],
  m: [
    { id: "denim", th: "แจ็กเก็ตยีนส์", en: "Denim jacket" }, { id: "shirt", th: "เชิ้ต+เนกไท", en: "Shirt and tie" },
    { id: "tee", th: "เสื้อยืด+ยีนส์", en: "Tee and jeans" }, { id: "hoodie", th: "ฮู้ดดี้", en: "Hoodie" },
    { id: "factory", th: "ชุดช่าง", en: "Work uniform" }, { id: "polo", th: "โปโลบริษัท", en: "Company polo" },
  ],
};
export const AVATAR_EYES: AvatarOption[] = [
  { id: "orig", th: "แบบเดิม", en: "Original" }, { id: "round", th: "กลมโต", en: "Big round" },
  { id: "wing", th: "กรีดหางตา", en: "Winged" }, { id: "gentle", th: "อ่อนโยน", en: "Gentle" },
  { id: "happy", th: "ยิ้มตาปิด", en: "Happy closed" }, { id: "sleepy", th: "ง่วง ๆ", en: "Sleepy" },
  { id: "sharp", th: "คม", en: "Sharp" },
];
export const AVATAR_BROWS: AvatarOption[] = [
  { id: "orig", th: "แบบเดิม", en: "Original" }, { id: "soft", th: "โค้งบาง", en: "Soft arch" },
  { id: "thick", th: "ตรงหนา", en: "Thick straight" }, { id: "worried", th: "กังวล", en: "Worried" },
  { id: "angry", th: "โกรธ", en: "Angry" }, { id: "dot", th: "จุด", en: "Dots" },
];
export const AVATAR_MOUTH: AvatarOption[] = [
  { id: "orig", th: "แบบเดิม", en: "Original" }, { id: "smile", th: "ยิ้ม", en: "Smile" },
  { id: "open", th: "อ้าปากยิ้ม", en: "Open smile" }, { id: "cat", th: "ปากแมว", en: "Cat mouth" },
  { id: "o", th: "ปากโอ", en: "Surprised" }, { id: "pout", th: "งอน", en: "Pout" },
  { id: "frown", th: "หน้าบึ้ง", en: "Frown" },
];
export const AVATAR_HATS: AvatarOption[] = [
  { id: "", th: "ไม่ใส่", en: "None" }, { id: "beanie", th: "หมวกไหมพรม", en: "Beanie" },
  { id: "cap", th: "หมวกแก๊ป", en: "Cap" }, { id: "hairnet", th: "หมวกคลุมผม", en: "Hairnet" },
  { id: "bow", th: "โบว์", en: "Bow" }, { id: "headband", th: "ที่คาดผม", en: "Headband" },
  { id: "helmet", th: "หมวกเซฟตี้", en: "Safety helmet" },
];
export const AVATAR_FACC: AvatarOption[] = [
  { id: "", th: "ไม่ใส่", en: "None" }, { id: "round", th: "แว่นกลม", en: "Round glasses" },
  { id: "square", th: "แว่นเหลี่ยม", en: "Square glasses" }, { id: "sun", th: "แว่นกันแดด", en: "Sunglasses" },
  { id: "mask", th: "หน้ากากอนามัย", en: "Face mask" }, { id: "band", th: "พลาสเตอร์", en: "Bandage" },
];
/** ของในมือ: ในโค้ดมีแค่ "ไม่ใส่" · แบบจริงมาจากคลังชิ้นส่วน */
export const AVATAR_HELD: AvatarOption[] = [{ id: "", th: "ไม่ใส่", en: "None" }];
/** แนวคอของตัวเปล่า (y ในภาพ 362×620) — ชุดแทนทั้งตัว = ไม่วาดตัวเปล่าตั้งแต่แนวนี้ลงไป */
export const AVATAR_NECK_Y = 312;
/** สีเดิมของหมวกแต่ละแบบ (ตอน tc ว่าง) */
export const AVATAR_HAT_COLOR: Record<string, string> = {
  beanie: "#9aa1ab", cap: "#3f5a86", hairnet: "#f4f4f4", bow: "#f08aa0", headband: "#e57b9a", helmet: "#f5c518",
};
/** หมวกทรงครอบ → ซ่อนผมที่โผล่เหนือหมวก */
export const AVATAR_HAT_CLIP: Record<string, boolean> = { beanie: true, cap: true, hairnet: true, helmet: true };
/** หมวดที่ปกติแยกเพศ = ค่าเริ่มต้นตอนอัปโหลด (ทุกหมวดเลือก ผู้หญิง / ผู้ชาย / ทั้งสองเพศ ได้ · null = ทั้งสองเพศ) */
export const AVATAR_GENDERED: Record<AvatarCategory, boolean> = { hair: true, outfit: true, eyes: true, brows: false, mouth: false, hat: false, facc: false, held: false };

/** ชิ้นจากคลังใส่กับตัวละครเพศนี้ได้ไหม — เพศตรงกัน หรือ ชิ้นทั้งสองเพศ (gender = null) · ใช้ทุกที่: ตัวแต่ง · ตัวละครฝั่งเซิร์ฟเวอร์ · ชุดแผนก */
export function partFitsGender(e: { g?: AvatarGender | null }, g: AvatarGender): boolean { return !e.g || e.g === g; }
/** ค่าเพศจากฟอร์ม/คำขอ: "f" / "m" · อื่น ๆ ("both", ว่าง) = ทั้งสองเพศ (null) */
export function partGenderOf(v: unknown): AvatarGender | null { return v === "f" || v === "m" ? v : null; }

/** ตัวเลือกทั้งหมดของหมวด = ของเดิมในโค้ด + ชิ้นจากคลังที่ตรงเพศ */
// ── ชิ้นตั้งต้นที่ซ่อน (china_app_settings avatar.hidden_builtin · โหลดมากับ /api/avatar-parts) ──
/** คีย์ของชิ้นตั้งต้น = หมวด:id (id ซ้ำข้ามหมวดได้) */
export const builtinKey = (cat: AvatarCategory, id: string) => `${cat}:${id}`;
let HIDDEN_BUILTIN = new Set<string>();
/** ตั้งรายการชิ้นตั้งต้นที่ซ่อน (ทั้งหน้า) */
export function setAvatarHiddenBuiltins(keys: readonly string[]) { HIDDEN_BUILTIN = new Set(keys); }
export const isBuiltinHidden = (cat: AvatarCategory, id: string) => HIDDEN_BUILTIN.has(builtinKey(cat, id));
/** ค่าที่อ่านจากตั้งค่า → รายการคีย์ที่ถูกต้อง */
export function cleanHiddenBuiltins(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && /^(hair|eyes|brows|mouth|hat|facc|outfit|held):[\w-]{1,40}$/.test(x)))].slice(0, 500);
}
/** โชว์ในตัวเลือกได้ไหม · ชิ้นที่ใส่อยู่โชว์เสมอ (ไม่ทำให้ตัวละครที่บันทึกไว้พัง) */
export const avatarPickable = (o: AvatarOption, current?: string) => (!o.so && !o.hid) || o.id === current;
/** ชิ้นตั้งต้นในโค้ดของหมวด (ไม่รวมช่องว่าง "ไม่ใส่") */
export function avatarBuiltins(cat: AvatarCategory, g: AvatarGender): AvatarOption[] { return avatarOptions(cat, g).filter((o) => o.id && !o.src); }
export function avatarOptions(cat: AvatarCategory, g: AvatarGender, extra: AvatarExtraPart[] = []): AvatarOption[] {
  const builtIn0 = cat === "hair" ? AVATAR_HAIR[g] : cat === "outfit" ? AVATAR_OUTFIT[g] : cat === "eyes" ? AVATAR_EYES
    : cat === "brows" ? AVATAR_BROWS : cat === "mouth" ? AVATAR_MOUTH : cat === "hat" ? AVATAR_HATS : cat === "held" ? AVATAR_HELD : AVATAR_FACC;
  const builtIn: AvatarOption[] = HIDDEN_BUILTIN.size ? builtIn0.map((o) => (o.id && HIDDEN_BUILTIN.has(builtinKey(cat, o.id)) ? { ...o, hid: true } : o)) : [...builtIn0];
  const mine = extra.filter((e) => e.cat === cat && partFitsGender(e, g)).map((e) => ({ id: e.id, th: e.th, en: e.en, src: e.src, clipHair: e.clipHair, ...(e.so ? { so: true } : {}) }));
  return mine.length ? [...builtIn, ...mine] : builtIn;
}
const findExtra = (extra: AvatarExtraPart[] | undefined, cat: AvatarCategory, id: string) => extra?.find((e) => e.cat === cat && e.id === id);

export const AVATAR_SWATCHES = {
  hc: ["#d6a868", "#b07a45", "#2b2326", "#5a3a2c", "#efd58e", "#d9665b", "#f2a7c3", "#8fb3e8", "#c9c6d6"],
  ec: ["#4a3a32", "#2b2326", "#3f7fc4", "#5aa06a", "#a066c8", "#c0563f", "#d6a868", "#7a7f8c"],
  bc: ["#2b2326", "#5a3a2c", "#b07a45", "#d6a868", "#7a7f8c"],
  tc: ["#2b2326", "#f4f4f4", "#9aa1ab", "#3f5a86", "#c0392b", "#f08aa0", "#f5c518", "#3b8a5a"],
  hic: ["#9aa1ab", "#2b2326", "#c0392b", "#3f5a86", "#f5c518", "#8a5a3c", "#3b8a5a", "#f4f4f4"],
  oc: ["#6f93c4", "#3f4f73", "#e7a3b8", "#a9c7a2", "#3b6ea8", "#2f7d6d", "#c94f5a", "#2b2b30", "#d9c3a0"],
  skin: ["#fbe0cf", "#fff0e6", "#f3d0b4", "#e0ad88", "#c08560", "#8d5a3c"],
  bg: ["#f9dde3", "#c6ecfb", "#d6f2e4", "#fbf0d9", "#e6defa", "#ffffff"],
} as const;

export const AVATAR_DEFAULT: AvatarConfig = {
  g: "f", hair: "braid", hc: "#d6a868", eyes: "orig", ec: "#4a3a32", brows: "orig", bc: "", mouth: "orig",
  hat: "", tc: "", facc: "", outfit: "denim", oc: "#6f93c4", skin: "#fbe0cf", bg: "#f9dde3",
  held: "", hic: "", hic2: "#c0392b", hic3: "#f5c518",
  hc2: "#5a3a2c", tc2: "#c0392b", oc2: "#2b2b30",
  hc3: "#efd58e", tc3: "#f5c518", oc3: "#f4f4f4",
  pose: "idle",
};
export const AVATAR_DEFAULT_M: Partial<AvatarConfig> = { g: "m", hair: "center", hc: "#2b2326", outfit: "denim" };

const HEX = /^#[0-9a-f]{6}$/i;
const pickId = (list: AvatarOption[], v: unknown, fb: string): string => (typeof v === "string" && list.some((o) => o.id === v) ? v : fb);
const pickHex = (v: unknown, fb: string, allowEmpty = false) =>
  typeof v === "string" && (HEX.test(v) || (allowEmpty && v === "")) ? v : fb;

/** ทำให้ค่าที่อ่านจากฐานข้อมูล/ส่งมาจากหน้าเว็บ ปลอดภัยเสมอ (ชิ้นที่ไม่มีจริง → ค่าเริ่มต้น) */
export function normalizeAvatar(raw: unknown, extra: AvatarExtraPart[] = []): AvatarConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const g: AvatarGender = r.g === "m" ? "m" : "f";
  const d = g === "m" ? { ...AVATAR_DEFAULT, ...AVATAR_DEFAULT_M } : AVATAR_DEFAULT;
  return {
    g,
    hair: pickId(avatarOptions("hair", g, extra), r.hair, d.hair), hc: pickHex(r.hc, d.hc),
    eyes: pickId(avatarOptions("eyes", g, extra), r.eyes, d.eyes), ec: pickHex(r.ec, d.ec),
    brows: pickId(avatarOptions("brows", g, extra), r.brows, d.brows), bc: pickHex(r.bc, "", true),
    mouth: pickId(avatarOptions("mouth", g, extra), r.mouth, d.mouth),
    hat: pickId(avatarOptions("hat", g, extra), r.hat, ""), tc: pickHex(r.tc, "", true),
    facc: pickId(avatarOptions("facc", g, extra), r.facc, ""),
    outfit: pickId(avatarOptions("outfit", g, extra), r.outfit, d.outfit), oc: pickHex(r.oc, d.oc),
    held: pickId(avatarOptions("held", g, extra), r.held, ""), hic: pickHex(r.hic, "", true), hic2: pickHex(r.hic2, d.hic2), hic3: pickHex(r.hic3, d.hic3),
    skin: pickHex(r.skin, d.skin), bg: pickHex(r.bg, d.bg),
    hc2: pickHex(r.hc2, d.hc2), tc2: pickHex(r.tc2, d.tc2), oc2: pickHex(r.oc2, d.oc2),
    hc3: pickHex(r.hc3, d.hc3), tc3: pickHex(r.tc3, d.tc3), oc3: pickHex(r.oc3, d.oc3),
    pose: cleanPose(r.pose),
  };
}

/** เปลี่ยนค่า 1 ช่อง พร้อมกติกาตาม (เปลี่ยนเพศ → ผม/ชุด/สีผม ตั้งใหม่ · เปลี่ยนหมวก → สีหมวกกลับเป็นสีเดิม) */
export function setAvatarField(c: AvatarConfig, key: keyof AvatarConfig, value: string, extra: AvatarExtraPart[] = []): AvatarConfig {
  const n = { ...c, [key]: value } as AvatarConfig;
  if (key === "hat") n.tc = "";
  if (key === "held") n.hic = "";
  if (key === "g" && value !== c.g) {
    const g = value as AvatarGender;
    // ผม/ชุดจากคลังแบบทั้งสองเพศ → ใส่ต่อได้ · นอกนั้นตั้งใหม่ตามเพศ
    const keep = (cat: AvatarCategory, id: string) => { const e = findExtra(extra, cat, id); return !!e && partFitsGender(e, g); };
    if (!keep("hair", c.hair)) { n.hair = AVATAR_HAIR[g][0].id; n.hc = g === "m" ? "#2b2326" : "#d6a868"; }
    if (!keep("outfit", c.outfit)) n.outfit = AVATAR_OUTFIT[g][0].id;
  }
  return normalizeAvatar(n, extra);
}

export function randomAvatar(rand: () => number = Math.random, extra: AvatarExtraPart[] = []): AvatarConfig {
  const pk0 = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  // สุ่มไม่หยิบชิ้นที่ซ่อน / ชิ้นเฉพาะเทศกาล (ถ้าซ่อนหมดทั้งหมวด ใช้ทั้งหมวด)
  const pk = <T,>(a: readonly T[]) => { const ok = a.filter((o) => !(o && typeof o === "object" && ((o as unknown as AvatarOption).hid || (o as unknown as AvatarOption).so))); return pk0(ok.length ? ok : a); };
  const g: AvatarGender = rand() < 0.5 ? "f" : "m";
  return normalizeAvatar({
    g, hair: pk(avatarOptions("hair", g, extra)).id, hc: pk(AVATAR_SWATCHES.hc), eyes: pk(avatarOptions("eyes", g, extra)).id, ec: pk(AVATAR_SWATCHES.ec),
    brows: pk(avatarOptions("brows", g, extra)).id, bc: "", mouth: pk(avatarOptions("mouth", g, extra)).id,
    hat: rand() < 0.5 ? "" : pk(avatarOptions("hat", g, extra)).id, tc: "",
    facc: rand() < 0.6 ? "" : pk(avatarOptions("facc", g, extra)).id, outfit: pk(avatarOptions("outfit", g, extra)).id, oc: pk(AVATAR_SWATCHES.oc),
    skin: pk(AVATAR_SWATCHES.skin), bg: pk(AVATAR_SWATCHES.bg),
  }, extra);
}

export const avatarBrowColor = (c: AvatarConfig) => c.bc || c.hc;
/** หมวดที่มีสีให้เลือก 3 โซน (สีหลัก / สีที่ 2 / สีที่ 3) → ช่องในค่าตัวละคร */
export type AvatarZoneCat = "hair" | "outfit" | "hat" | "held";
export const AVATAR_ZONE_KEYS: Record<AvatarZoneCat, { main: keyof AvatarConfig; c2: keyof AvatarConfig; c3: keyof AvatarConfig }> = {
  hair: { main: "hc", c2: "hc2", c3: "hc3" }, outfit: { main: "oc", c2: "oc2", c3: "oc3" }, hat: { main: "tc", c2: "tc2", c3: "tc3" },
  held: { main: "hic", c2: "hic2", c3: "hic3" },
};
export const isZoneCat = (k: string): k is AvatarZoneCat => k in AVATAR_ZONE_KEYS;
/** ใส่สีตั้งต้นของชิ้นจากคลัง (zi.colors ที่คนอัปโหลดตั้ง) ลงค่าตัวละคร — ตอนเลือกชิ้น / กด "สีเดิม" */
export function applyZoneDefaults(c: AvatarConfig, cat: AvatarCategory, id: string, extra: AvatarExtraPart[] = [], only?: "main" | "c2" | "c3"): AvatarConfig {
  if (!isZoneCat(cat)) return c;
  const col = findExtra(extra, cat, id)?.zi?.colors; if (!col) return c;
  const keys = AVATAR_ZONE_KEYS[cat], n = { ...c } as Record<string, unknown>;
  for (const z of ["main", "c2", "c3"] as const) if ((!only || only === z) && col[z]) n[keys[z]] = col[z];
  return n as AvatarConfig;
}
/** สีหมวด · "" = ไม่ระบายสี (ชิ้นจากคลังที่ยังไม่เลือกสี = สีเดิมของรูป) */
export const avatarHatColor = (c: AvatarConfig) => c.tc || AVATAR_HAT_COLOR[c.hat] || (c.hat.startsWith("u-") ? "" : "#9aa1ab");
/** หมวกนี้ต้องซ่อนผมที่โผล่เหนือหมวกไหม */
export const avatarHatClips = (c: AvatarConfig, extra: AvatarExtraPart[] = []) => {
  const e = findExtra(extra, "hat", c.hat);
  if (e?.ly === "top") return false;   // หมวกบนสุด = ไม่ซ่อนผมเอง
  return !!(AVATAR_HAT_CLIP[c.hat] || e?.clipHair);
};

/** ชุดที่ใส่อยู่เป็นแบบ "แทนทั้งตัว" ไหม (ไม่วาดตัวเปล่าใต้คอ) */
export const avatarFullBody = (c: AvatarConfig, extra: AvatarExtraPart[] = []) => !!findExtra(extra, "outfit", c.outfit)?.fb;
// ── ลำดับชั้นต่อชิ้น (meta.layer) ─────────────────────────────────────────────────────────
/** ชั้นคงที่ของตัวละคร (ล่าง → บน) · face = ตา+คิ้ว+ปาก */
export type AvatarSlot = "body" | "face" | "facc" | "outfit" | "hair" | "held" | "hat";
export const AVATAR_SLOTS: AvatarSlot[] = ["body", "face", "facc", "outfit", "hair", "held", "hat"];
/** หมวดที่ตั้งลำดับชั้นเองได้ */
export type AvatarLayerCat = "facc" | "outfit" | "hair" | "held" | "hat";
export const isLayerCat = (c: string): c is AvatarLayerCat => c === "facc" || c === "outfit" || c === "hair" || c === "held" || c === "hat";
/**
 * ลำดับชั้นของชิ้น · ไม่มี = ตามหมวด
 *   "top" = บนสุด (ทับทุกอย่าง) · "under-outfit" = ใต้ชุด · { above: ชั้น } = วาดถัดจากชั้นนั้น (ทับชั้นนั้น)
 */
export type AvatarPartLayer = "top" | "under-outfit" | { above: AvatarSlot };
export function normalizePartLayer(raw: unknown): AvatarPartLayer | undefined {
  if (raw === "top" || raw === "under-outfit") return raw;
  if (raw && typeof raw === "object" && AVATAR_SLOTS.includes((raw as { above?: AvatarSlot }).above as AvatarSlot)) return { above: (raw as { above: AvatarSlot }).above };
  return undefined;
}
export const samePartLayer = (a: AvatarPartLayer | undefined, b: AvatarPartLayer | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** ปุ่มสำเร็จรูป: ตามหมวด / ทับผม / บนสุด / ใต้ชุด */
export const AVATAR_LAYER_PRESETS: { key: "auto" | "over-hair" | "top" | "under-outfit"; layer: AvatarPartLayer | undefined; th: string; en: string }[] = [
  { key: "auto", layer: undefined, th: "ตามหมวด", en: "By category" },
  { key: "over-hair", layer: { above: "hair" }, th: "ทับผม", en: "Over hair" },
  { key: "top", layer: "top", th: "บนสุด (ทับทุกอย่าง)", en: "Top (over everything)" },
  { key: "under-outfit", layer: "under-outfit", th: "ใต้ชุด", en: "Under outfit" },
];

/** รายการชั้นล่าง → บน ที่มี "ชิ้นนี้" (this) แทรกอยู่ — ใช้กับลิสต์ลากจัดลำดับ */
export function layerStack(cat: AvatarLayerCat, layer: AvatarPartLayer | undefined): (AvatarSlot | "this")[] {
  const rest: (AvatarSlot | "this")[] = AVATAR_SLOTS.filter((s) => s !== cat);
  const at = (i: number) => { rest.splice(Math.max(0, Math.min(rest.length, i)), 0, "this"); return rest; };
  if (layer === "top") return at(rest.length);
  if (layer === "under-outfit") { const i = rest.indexOf("outfit"); return at(i < 0 ? AVATAR_SLOTS.indexOf(cat) : i); }
  if (layer && layer.above !== cat) { const i = rest.indexOf(layer.above); if (i >= 0) return at(i + 1); }
  return at(AVATAR_SLOTS.indexOf(cat));
}
/** รายการชั้น (ล่าง → บน) หลังลาก → ค่าลำดับชั้นที่เก็บ (ตรงกับตามหมวด = ไม่เก็บ) */
export function layerFromStack(cat: AvatarLayerCat, stack: (AvatarSlot | "this")[]): AvatarPartLayer | undefined {
  const i = stack.indexOf("this"); if (i < 0) return undefined;
  const auto = layerStack(cat, undefined);
  if (JSON.stringify(auto) === JSON.stringify(stack)) return undefined;
  if (i === stack.length - 1) return "top";
  if (i === 0) return { above: "body" };   // ใต้ตัวเปล่าไม่ได้ → เหนือตัวเปล่า
  return { above: stack[i - 1] as AvatarSlot };
}

/** ขั้นวาด: ชั้นของตัวละคร · back = เฉพาะจุดชั้นหลังของชิ้น · front = ที่เหลือ */
export type AvatarDrawKey = "base" | "eyes" | "brows" | "mouth" | AvatarLayerCat;
export type AvatarDrawStep = { k: AvatarDrawKey; part?: "back" | "front" };
const SLOT_OF: Record<AvatarDrawKey, AvatarSlot> = { base: "body", eyes: "face", brows: "face", mouth: "face", facc: "facc", outfit: "outfit", hair: "hair", held: "held", hat: "hat" };
const LAYER_CATS: AvatarLayerCat[] = ["facc", "outfit", "hair", "held", "hat"];
/**
 * ลำดับวาดตัวละคร (ล่าง → บน) — ใช้ที่ drawAvatar (ทุกที่ที่วาดตัวละคร รวมตัวละครที่เซิร์ฟเวอร์ส่งมา)
 *   ตามหมวด: ตัวเปล่า → ตา → คิ้ว → ปาก → ของบนหน้า → ชุด → ผม → ของในมือ → ของบนหัว · ชุดแทนทั้งตัว = ชุดอยู่ใต้ตัวเปล่า
 *   ชิ้นจากคลังที่ตั้งลำดับชั้น (ly) ย้ายไปตามนั้น · back = ชิ้นที่มีจุดชั้นหลัง → ส่วนนั้นวาดล่างสุด
 */
export function avatarDrawOrder(c: AvatarConfig, extra: AvatarExtraPart[] = [], back: Partial<Record<AvatarLayerCat, boolean>> = {}): AvatarDrawStep[] {
  const fb = avatarFullBody(c, extra);
  let seq: AvatarDrawKey[] = [...(fb ? ["outfit", "base"] as const : ["base"] as const), "eyes", "brows", "mouth", "facc", ...(fb ? [] : ["outfit"] as const), "hair", "held", "hat"];
  const tops: AvatarDrawKey[] = [];
  for (const k of LAYER_CATS) {
    const id = c[k]; if (!id) continue;   // ชุดทับตัวทั้งหมดที่ตั้งชั้นไว้ (เช่น ทับผม) ย้ายตามชั้นได้ · ไม่ตั้ง = อยู่ใต้ตัวเหมือนเดิม
    const ly = findExtra(extra, k, id)?.ly; if (!ly) continue;
    const rest = seq.filter((x) => x !== k);
    if (ly === "top") { seq = rest; tops.push(k); continue; }
    let at = -1;
    if (ly === "under-outfit") at = k === "outfit" ? -1 : rest.indexOf("outfit");
    else if (ly.above !== k) { for (let i = rest.length - 1; i >= 0; i--) if (SLOT_OF[rest[i]] === ly.above) { at = i + 1; break; } }
    if (at < 0) continue;
    rest.splice(at, 0, k); seq = rest;
  }
  const steps: AvatarDrawStep[] = [...seq, ...tops].map((k) => (isLayerCat(k) && back[k] ? { k, part: "front" as const } : { k }));
  const backs: AvatarDrawStep[] = LAYER_CATS.filter((k) => back[k] && c[k]).map((k) => ({ k, part: "back" as const }));
  return [...backs, ...steps];
}


/** path รูปของแต่ละชั้น (null = ไม่มีชั้นนี้) */
export function avatarLayerSrc(c: AvatarConfig, extra: AvatarExtraPart[] = []) {
  const o = (cat: AvatarCategory, id: string) => avatarOptionSrc(cat, c.g, id, extra);
  return {
    base: `${AVATAR_DIR}/base_${c.g}.png`,
    eyes: o("eyes", c.eyes),
    brows: o("brows", c.brows),
    mouth: o("mouth", c.mouth),
    facc: o("facc", c.facc),
    outfit: o("outfit", c.outfit),
    hair: o("hair", c.hair),
    hat: o("hat", c.hat),
    held: o("held", c.held),
  };
}

/** path รูปชิ้นเดียวสำหรับปุ่มตัวเลือก */
export function avatarOptionSrc(cat: AvatarCategory, g: AvatarGender, id: string, extra: AvatarExtraPart[] = []): string | null {
  if (!id) return null;
  if (id.startsWith("u-")) return findExtra(extra, cat, id)?.src ?? null;
  if (cat === "held") return null;   // ของในมือมีแต่ในคลัง
  const f = cat === "hat" ? `hat_${id}` : cat === "facc" ? `face_${id}` : `${cat}_${g}_${id}`;
  return `${AVATAR_DIR}/${f}.png`;
}

/** prompt ให้ ChatGPT วาดชิ้นใหม่ทับตัวเปล่า (แนบรูปตัวเปล่าไปด้วย) · ข้อความ [ ] ให้คนแก้เป็นสิ่งที่อยากได้ */
const BASE_PROMPT = "Use the attached chibi as the exact base. Keep the body, pose, head shape and size, face position, ears, outline thickness, colors and canvas size exactly the same, in the exact same position and size in the frame (do not move, zoom or resize the character). Plain pure white background, same soft clean anime chibi line art style, same dark brown outline.";
export const AVATAR_PROMPTS: Record<AvatarCategory, string> = {
  hair: BASE_PROMPT + " Only ADD a [describe the hairstyle, e.g. short wolf cut / long wavy hair with side part] hairstyle. Draw the hair in plain light grey tones only (no color) so it can be recolored later. Do not change the face or eyes.",
  eyes: BASE_PROMPT + " Remove the existing eyes completely first (blank skin where the eyes were), then draw new [describe the eyes, e.g. big sparkly round eyes / sleepy half-closed eyes] eyes in the same place and size. Draw the iris in neutral grey (no color) so the eye color can be changed later. Keep eyebrows, mouth and blush unchanged. Do not add hair.",
  brows: BASE_PROMPT + " Remove the existing eyebrows (blank skin), then draw new [describe the eyebrows, e.g. thick straight / thin raised surprised] eyebrows in the same place, solid dark brown. Keep the eyes, mouth and blush unchanged. Do not add hair.",
  mouth: BASE_PROMPT + " Replace only the mouth with a [describe the mouth, e.g. big laughing open mouth / small shy smile] in the same place and size. Keep eyes, eyebrows and blush unchanged. Do not add hair.",
  hat: BASE_PROMPT + " Only ADD a [describe the headwear, e.g. chef hat / straw hat / hair clip with a star] on the head. Draw it in plain light grey tones (no color) so it can be recolored later; dark outlines stay dark brown. Keep the head bald, do not add hair, do not change the face.",
  facc: BASE_PROMPT + " Only ADD [describe the face accessory, e.g. heart-shaped glasses / a cute face mask / a small bandage on the cheek] on the face. Keep the eyes, eyebrows and mouth unchanged and in place. Do not add hair.",
  held: BASE_PROMPT + " Only ADD a [describe the held item, e.g. wooden sword / wrench / bunch of flowers] held in the character's right hand (the hand on the viewer's left). Draw the item in plain light grey tones (no strong color) so it can be recolored later; dark outlines stay dark brown. Do not change the body, pose, face or head. Do not add hair or clothes.",
  outfit: BASE_PROMPT + " Dress the character in [describe the outfit, e.g. a chef uniform with apron / a winter coat and jeans]. The clothes must fully cover the tank top and shorts. Draw the main fabric in plain light grey/white tones (no strong color) so it can be recolored later; small details like buttons or logos may keep their color. Keep the head bald, do not add hair, do not change the face.",
};

/** prompt แบบ "เฉพาะชิ้น" (อัปโหลดแบบ B) — ให้ AI วาดแค่ชิ้นนั้นบนพื้นขาวเรียบ ไม่มีหัว/หน้า/ตัว · ใช้ตัวเปล่าที่แนบเป็นแค่ขนาด/ลายเส้นอ้างอิง */
const PART_ONLY = "Use the attached chibi character ONLY as a reference for art style, line thickness and head/body size. Do NOT draw the character. Output ONLY the item described below, front view, exactly as it would sit on this character, same scale. No head, no face, no skin, no body, no shadow on the ground. Dark brown outlines with the same thickness as the reference. Pure flat white background (#FFFFFF) with nothing else in the image, the item centered and large.";
export const AVATAR_PROMPTS_PART: Record<AvatarCategory, string> = {
  hair: PART_ONLY + " Item: a [describe the hairstyle, e.g. short wolf cut / long wavy hair with side part] hairstyle, including the back hair that falls behind the head and shoulders. Leave the face area empty (hollow) where the face would be. Plain light grey tones only (no color) so it can be recolored later.",
  hat: PART_ONLY + " Item: [describe the headwear, e.g. chef hat / straw hat / hair clip with a star], sized to fit this head. Plain light grey tones (no color) so it can be recolored later.",
  outfit: PART_ONLY + " Item: [describe the outfit, e.g. a chef uniform with apron / a winter coat and jeans] for this body (top and bottom together, as worn), with empty openings where the neck, arms and legs come out. Main fabric in plain light grey/white tones (no strong color); small details like buttons or logos may keep their color.",
  eyes: PART_ONLY + " Item: a pair of [describe the eyes, e.g. big sparkly round eyes / sleepy half-closed eyes] chibi eyes only (both eyes, correct spacing for this face). Iris in neutral grey (no color).",
  brows: PART_ONLY + " Item: a pair of [describe the eyebrows, e.g. thick straight / thin raised surprised] eyebrows only (both, correct spacing for this face), solid dark brown.",
  mouth: PART_ONLY + " Item: a [describe the mouth, e.g. big laughing open mouth / small shy smile] chibi mouth only, sized for this face.",
  facc: PART_ONLY + " Item: [describe the face accessory, e.g. heart-shaped glasses / a cute face mask / a small bandage], sized to fit this face.",
  held: PART_ONLY + " Item: a [describe the held item, e.g. wooden sword / wrench / bunch of flowers] sized to be held in this character's hand, upright, with no hand or arm drawn. Main parts in plain light grey tones (no strong color) so it can be recolored later; small details may keep their color.",
};

/**
 * prompt ตามโหมดสี (ต่อท้าย prompt A/B ของหมวด · ทับคำสั่งเรื่องสีข้างบน)
 *   key = ให้คนเปลี่ยนสีได้: วาดด้วยสีคีย์เรียบ ๆ (เทา = สีหลัก · ฟ้า = สีที่ 2 · ม่วงชมพู = สีที่ 3 · พีช = ผิว) → ระบบแยกโซนสีให้เอง (lib/avatar-zones.keyZones)
 *   finished = ชุดสำเร็จ: สีจริงครบ ผิวที่โผล่เป็นสีพีช → เปลี่ยนตามสีผิวตัวละครได้อย่างเดียว
 */
export const AVATAR_COLOUR_RULE: Record<ColourMode, string> = {
  key: ` COLOR RULE (this overrides any color instruction above): use FLAT KEY COLORS only. Main fabric or main material = light grey ${KEY_COLORS.main}. Color 2 (trim, zip, cuffs, collar, straps) = pure cyan ${KEY_COLORS.c2}. Color 3 (bow, small accents, buttons) = pure magenta ${KEY_COLORS.c3}. Any visible skin = peach ${KEY_COLORS.skin}. Soft shading is allowed only as lighter/darker versions of the same hue. Outlines stay dark brown. No other colors, no gradients between different colors, no text, no logos.`,
  finished: ` COLOR RULE (this overrides any color instruction above): draw it in full final colors exactly as it should look. Any visible skin must be plain peach ${KEY_COLORS.skin}. Outlines stay dark brown. No text, no logos.`,
};
/** prompt A (มีตัว) / B (เฉพาะชิ้น) ตามโหมดสี · ไม่มีโหมด = prompt เดิม */
export function avatarModePrompt(cat: AvatarCategory, partOnly: boolean, mode?: ColourMode | null): string {
  const p = (partOnly ? AVATAR_PROMPTS_PART : AVATAR_PROMPTS)[cat];
  return mode ? p + AVATAR_COLOUR_RULE[mode] : p;
}
export const avatarColourMode = (v: unknown): ColourMode | null => (isColourMode(v) ? v : null);

/**
 * prompt "หลายทรง + ตั้งชื่อ" — ให้ ChatGPT วาด N แบบที่ต่างกัน แยกเป็นรูปละแบบ แล้วตอบรายชื่อเรียงตามรูป `1. ชื่อไทย | English name`
 *   partOnly = ใช้กติกาแบบ B (เฉพาะชิ้น ไม่มีตัว) · ไม่ใส่ = แบบ A (วาดบนตัวเปล่า) · ข้อความ [ ] ให้คนแก้เป็นไอเดียที่อยากได้
 *   รายชื่อที่ได้ → ปุ่ม "วางรายชื่อจาก ChatGPT" (lib/avatar-name-list.parseNameList) เติมชื่อให้รูปในคิวตามลำดับ
 */
export function avatarMultiPrompt(cat: AvatarCategory, n: number, partOnly = false, mode?: ColourMode | null): string {
  const count = Math.max(2, Math.min(10, Math.round(n) || 4));
  const one = avatarModePrompt(cat, partOnly, mode).replace(/\[describe[^\]]*\]/, "[this design]");
  return `Create ${count} DIFFERENT designs, one per separate image (${count} images in total, never several designs in one image). Ideas: [list ${count} ideas, e.g. 1. short bob 2. long ponytail 3. curly afro …]. Every image must follow these rules: ${one} `
    + `After the images, reply with a numbered list with one line per image in the same order, exactly in this format: "1. ชื่อภาษาไทย | English name" (short names, 1-4 words, no other text in the list).`;
}

/** แถวในตาราง avatar_parts (คลังชิ้นส่วน) */
export type AvatarPartRow = {
  id: string; part_key: string; category: AvatarCategory; gender: AvatarGender | null;
  name_th: string; name_en: string | null; image_key: string; source_key: string | null;
  meta: { clip_hair?: boolean; /** แผนที่โซนสี (R2) */ zone_key?: string | null; /** ความเข้มโซนสีหลักเข้ม */ dark?: number; /** มีโซนสีที่ 2 */ zone2?: boolean; /** มีโซนสีที่ 3 */ zone3?: boolean; /** ชุดแทนทั้งตัว (ไม่วาดตัวเปล่าใต้คอ) */ full_body?: boolean; /** โหมดสี: key = สีคีย์ ให้คนเปลี่ยนสีได้ · finished = ชุดสำเร็จ (เปลี่ยนได้แค่ผิว) */ colour_mode?: ColourMode; /** สีตั้งต้น + ชื่อโซน (lib/avatar-zones.ZoneInfo) */ zone_info?: ZoneInfo; /** ลำดับชั้นของชิ้น (AvatarPartLayer) */ layer?: unknown; /** แท็กเทศกาล (avatar_tags.id) */ tags?: string[]; /** ใส่ได้เฉพาะช่วงเทศกาล (ติดแท็กแต่ไม่ใช้ตลอดปี) */ season_only?: boolean } | null; status: "pending" | "approved" | "rejected" | "trash";
  status_before_trash: string | null; reject_reason: string | null; sort_order: number;
  submitted_by: string | null; submitted_by_name: string | null;
  reviewed_by: string | null; reviewed_by_name: string | null; reviewed_at: string | null;
  created_at: string; updated_at: string;
};

export const AVATAR_PART_COLS = "id,part_key,category,gender,name_th,name_en,image_key,source_key,meta,status,status_before_trash,reject_reason,sort_order,submitted_by,submitted_by_name,reviewed_by,reviewed_by_name,reviewed_at,created_at,updated_at";

export function rowToExtra(r: Pick<AvatarPartRow, "part_key" | "category" | "gender" | "name_th" | "name_en" | "image_key" | "meta">): AvatarExtraPart {
  return {
    id: r.part_key, cat: r.category, g: r.gender, th: r.name_th, en: r.name_en || r.name_th,
    src: avatarSrc(r.image_key) ?? "", clipHair: !!r.meta?.clip_hair,
    ...(r.category === "outfit" && r.meta?.full_body ? { fb: true } : {}),
    ...(avatarColourMode(r.meta?.colour_mode) ? { cm: avatarColourMode(r.meta?.colour_mode)! } : {}),
    ...(r.meta?.zone_key ? { zones: avatarSrc(r.meta.zone_key) ?? undefined, dark: typeof r.meta.dark === "number" ? r.meta.dark : undefined, z2: !!r.meta.zone2, z3: !!r.meta.zone3 } : {}),
    ...(r.meta?.zone_key && normalizeZoneInfo(r.meta.zone_info) ? { zi: normalizeZoneInfo(r.meta.zone_info) } : {}),
    ...(isLayerCat(r.category) && normalizePartLayer(r.meta?.layer) ? { ly: normalizePartLayer(r.meta?.layer) } : {}),
    ...(Array.isArray(r.meta?.tags) && r.meta.tags.length ? { tags: r.meta.tags.filter((x): x is string => typeof x === "string"), ...(r.meta.season_only ? { so: true } : {}) } : {}),
  };
}


// ── ชุดตั้งต้นตามแผนก + หน้าตาสุ่มคงที่ตามคน ─────────────────────────────────
/** ชุดของแผนก (ต่อเพศ) */
export type AvatarLookPart = { outfit: string; oc: string; hat: string; tc: string };
/** same = ชุดเดียวกันทั้งชาย/หญิง (ใช้ฝั่ง f) */
export type AvatarDeptLook = { same: boolean; f: AvatarLookPart; m: AvatarLookPart };
export const AVATAR_LOOK_EMPTY: AvatarLookPart = { outfit: "polo", oc: "#3b6ea8", hat: "", tc: "" };

export function normalizeDeptLook(raw: unknown, extra: AvatarExtraPart[] = []): AvatarDeptLook {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const part = (v: unknown, g: AvatarGender): AvatarLookPart => {
    const p = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return {
      outfit: pickId(avatarOptions("outfit", g, extra), p.outfit, AVATAR_LOOK_EMPTY.outfit),
      oc: pickHex(p.oc, AVATAR_LOOK_EMPTY.oc),
      hat: pickId(avatarOptions("hat", g, extra), p.hat, ""),
      tc: pickHex(p.tc, "", true),
    };
  };
  const same = r.same !== false;
  const f = part(r.f, "f");
  // ชุดเดียวกันทั้งสองเพศ: ชุดผู้หญิงที่ผู้ชายไม่มี → ชุดผู้ชายที่ใกล้เคียง
  const NEAR_M: Record<string, string> = { school: "shirt", dress: "tee" };
  const fm = f.outfit.startsWith("u-") ? f.outfit : (NEAR_M[f.outfit] ?? f.outfit);
  return { same, f, m: same ? part({ ...f, outfit: fm }, "m") : part(r.m, "m") };
}

/** ใส่ชุดแผนกให้ตัวละคร (เปลี่ยนแค่ ชุด/สีชุด/ของบนหัว/สีหมวก) · ชุดที่เพศนี้ไม่มี = ชุดแรกของเพศนี้ */
export function applyDeptLook(c: AvatarConfig, look: AvatarDeptLook | null | undefined, extra: AvatarExtraPart[] = []): AvatarConfig {
  if (!look) return c;
  const p = look.same ? look.f : look[c.g];
  return normalizeAvatar({ ...c, outfit: p.outfit, oc: p.oc, hat: p.hat, tc: p.tc }, extra);
}

/** ตัวเลขสุ่มคงที่จากข้อความ (คนเดิม = หน้าเดิมทุกครั้ง) */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5; let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** เพศจากประวัติพนักงาน (FEMALE/MALE/หญิง/ชาย) */
export function genderFromEmployee(v: unknown): AvatarGender | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (["female", "f", "หญิง", "woman"].includes(s)) return "f";
  if (["male", "m", "ชาย", "man"].includes(s)) return "m";
  return null;
}

/**
 * ตัวละครของคนหนึ่งคน (ใช้ทุกที่ที่โชว์ตัวละครของคนอื่น เช่น ผังที่นั่ง)
 *   แต่งไว้แล้ว → ใช้ของเขา · ยังไม่แต่ง → หน้าตาสุ่มคงที่ตาม seed (ผม/ตา/คิ้ว/ปาก/สีผิว ไม่ซ้ำกันทั้งแผนก) + ชุดแผนก
 */
export function avatarForPerson(p: { saved?: unknown; look?: AvatarDeptLook | null; gender?: AvatarGender | null; seed: string; extra?: AvatarExtraPart[]; /** หัวหน้าแผนก ⭐ = ได้ของบนหัวพิเศษ (เฉพาะคนที่ยังไม่แต่งเอง และแผนกไม่ได้ตั้งหมวก) */ head?: boolean }): AvatarConfig {
  const extra = p.extra ?? [];
  if (p.saved && typeof p.saved === "object") return normalizeAvatar(p.saved, extra);
  const rand = seededRandom(p.seed || "x");
  const pk = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  const g: AvatarGender = p.gender ?? (rand() < 0.5 ? "f" : "m");
  const skin = AVATAR_SWATCHES.skin.slice(0, 5);   // ไม่สุ่มโทนเข้มสุดเกินจริง
  const builtIn = (cat: AvatarCategory) => avatarOptions(cat, g).filter((o) => o.id);   // หน้าสุ่มใช้ของเดิมในโค้ด (ไม่ขึ้นกับคลัง)
  const face = normalizeAvatar({
    ...AVATAR_DEFAULT, g, hair: pk(builtIn("hair")).id, hc: pk(AVATAR_SWATCHES.hc.slice(0, 6)), eyes: pk(builtIn("eyes")).id,
    ec: pk(AVATAR_SWATCHES.ec), brows: pk(builtIn("brows")).id, mouth: pk(builtIn("mouth").filter((o) => o.id !== "frown")).id,
    skin: pk(skin), bg: pk(AVATAR_SWATCHES.bg), hat: "", facc: "",
    outfit: g === "m" ? AVATAR_DEFAULT_M.outfit : AVATAR_DEFAULT.outfit,
  }, extra);
  const dressed = applyDeptLook(face, p.look ?? null, extra);
  if (p.head && !dressed.hat) return normalizeAvatar({ ...dressed, hat: g === "f" ? "bow" : "cap", tc: "#f5c518" }, extra);
  return dressed;
}

/** ตัวละครของคนหนึ่งคนแบบพร้อมวาด (ค่า + ชิ้นจากคลังเฉพาะที่ใช้) — API ส่งมากับรายชื่อคน หน้าจอไม่ต้องโหลดคลังเอง */
/** img3d = ใช้ตัวละคร 3D เป็นรูปโปรไฟล์อยู่ → วาดรูปที่เก็บไว้แทนจิบิ (AvatarView/AvatarPartThumb รับต่อ · ไม่โหลดหน้า 3D) */
export type PersonChibi = { cfg: AvatarConfig; extra: AvatarExtraPart[]; img3d?: Pic3d | null; /** อารมณ์วันนี้ที่ตั้งเอง */ mood?: string | null; note?: string };
export function personChibi(cfg: AvatarConfig, extra: AvatarExtraPart[], today?: { mood: string | null; note: string } | null, img3d?: Pic3d | null): PersonChibi {
  const ids = new Set(Object.values(cfg).filter((v) => typeof v === "string" && v.startsWith("u-")));
  return { cfg, extra: ids.size ? extra.filter((e) => ids.has(e.id)) : [], ...(today ? { mood: today.mood, note: today.note } : {}), ...(img3d ? { img3d } : {}) };
}
/** อารมณ์ตามงาน: ว่าง = ยิ้ม · ค้างเยอะ (≥3) = หน้าบึ้ง · นอกนั้นหน้าเดิม */
export function chibiMood(cfg: AvatarConfig, busy: number): AvatarConfig {
  if (busy >= 3) return { ...cfg, mouth: "frown" };
  if (busy === 0 && cfg.mouth !== "open") return { ...cfg, mouth: "smile" };
  return cfg;
}

// ── อารมณ์วันนี้ (รอบ 5) — ใช้ ตา/คิ้ว/ปาก ที่มีอยู่แล้ว + สติ๊กเกอร์ + ท่าขยับ ─────────────
export type AvatarMoodKey = "happy" | "good" | "sleepy" | "tired" | "angry" | "surprised" | "idea";
export type AvatarEmote = "sparkle" | "heart" | "zzz" | "sweat" | "flame" | "bang" | "bulb";
export type AvatarAnim = "jump" | "sway" | "breathe" | "shiver";
export type AvatarMoodDef = { key: AvatarMoodKey; th: string; en: string; eyes?: string; brows?: string; mouth: string; emote: AvatarEmote; anim: AvatarAnim };
export const AVATAR_MOODS: AvatarMoodDef[] = [
  { key: "happy", th: "ดีใจ", en: "Happy", eyes: "happy", mouth: "open", emote: "sparkle", anim: "jump" },
  { key: "good", th: "อารมณ์ดี", en: "Good mood", eyes: "gentle", brows: "soft", mouth: "smile", emote: "heart", anim: "sway" },
  { key: "sleepy", th: "ง่วง", en: "Sleepy", eyes: "sleepy", mouth: "o", emote: "zzz", anim: "breathe" },
  { key: "tired", th: "เหนื่อย", en: "Tired", eyes: "sleepy", brows: "worried", mouth: "pout", emote: "sweat", anim: "breathe" },
  { key: "angry", th: "หัวร้อน", en: "Fired up", brows: "angry", mouth: "frown", emote: "flame", anim: "shiver" },
  { key: "surprised", th: "ตกใจ", en: "Surprised", eyes: "round", brows: "soft", mouth: "o", emote: "bang", anim: "jump" },
  { key: "idea", th: "ไอเดีย", en: "Got an idea", eyes: "round", mouth: "smile", emote: "bulb", anim: "sway" },
];
export const avatarMoodDef = (k: unknown) => AVATAR_MOODS.find((m) => m.key === k) ?? null;
export const AVATAR_NOTE_MAX = 20;
/** สถานะวันนี้ที่เก็บไว้ (user_profiles.avatar_mood) */
export type AvatarMoodState = { mood: AvatarMoodKey | null; note: string };
/** วันที่ตามเวลาไทย YYYY-MM-DD (อารมณ์หมดอายุเที่ยงคืน) */
export const bangkokDay = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
/** อ่านค่าที่เก็บไว้ — ไม่ใช่ของวันนี้ = null */
export function readAvatarMood(raw: unknown, today = bangkokDay()): AvatarMoodState | null {
  const r = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!r || r.day !== today) return null;
  const mood = avatarMoodDef(r.mood)?.key ?? null;
  const note = typeof r.note === "string" ? r.note.trim().slice(0, AVATAR_NOTE_MAX) : "";
  return mood || note ? { mood, note } : null;
}
/** เปลี่ยนหน้าตามอารมณ์ (ไม่แตะผม/ชุด) */
export function applyAvatarMood(c: AvatarConfig, mood: AvatarMoodKey | null | undefined): AvatarConfig {
  const d = avatarMoodDef(mood); if (!d) return c;
  return { ...c, eyes: d.eyes ?? c.eyes, brows: d.brows ?? c.brows, mouth: d.mouth };
}
/** อารมณ์อัตโนมัติจากงานค้าง: ว่าง = อารมณ์ดี · ค้าง ≥3 = เหนื่อย · ตั้งเองไว้ = ใช้ที่ตั้งเอง */
export function autoMood(own: AvatarMoodKey | null | undefined, busy?: number): AvatarMoodKey | null {
  if (own) return own;
  if (busy == null) return null;
  return busy >= 3 ? "tired" : busy === 0 ? "good" : null;
}
