/**
 * avatar-parts — ทะเบียนชิ้นส่วนตัวละครจิบิ (ของกลาง components/avatar-maker)
 * ทุกชิ้นเป็นรูปโปร่งใส 362×620 ซ้อนบนตัวเปล่าตำแหน่งเดียวกัน · ไฟล์อยู่ public/avatar/
 * เพิ่มแบบใหม่ = เพิ่มไฟล์ + เพิ่มบรรทัดในลิสต์ข้างล่าง (รอบถัดไป: อ่านเพิ่มจากตารางชิ้นส่วนที่แอดมินอนุมัติ)
 */
export type AvatarGender = "f" | "m";
export type AvatarConfig = {
  g: AvatarGender;
  hair: string; hc: string;
  eyes: string; ec: string;
  brows: string; bc: string;      // bc ว่าง = ตามสีผม
  mouth: string;
  hat: string; tc: string;        // hat ว่าง = ไม่ใส่ · tc ว่าง = สีเดิมของหมวก
  facc: string;                   // ว่าง = ไม่ใส่
  outfit: string; oc: string;
  skin: string; bg: string;
};
export type AvatarCategory = "hair" | "eyes" | "brows" | "mouth" | "hat" | "facc" | "outfit";
export type AvatarOption = { id: string; th: string; en: string };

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
/** สีเดิมของหมวกแต่ละแบบ (ตอน tc ว่าง) */
export const AVATAR_HAT_COLOR: Record<string, string> = {
  beanie: "#9aa1ab", cap: "#3f5a86", hairnet: "#f4f4f4", bow: "#f08aa0", headband: "#e57b9a", helmet: "#f5c518",
};
/** หมวกทรงครอบ → ซ่อนผมที่โผล่เหนือหมวก */
export const AVATAR_HAT_CLIP: Record<string, boolean> = { beanie: true, cap: true, hairnet: true, helmet: true };

export const AVATAR_SWATCHES = {
  hc: ["#d6a868", "#b07a45", "#2b2326", "#5a3a2c", "#efd58e", "#d9665b", "#f2a7c3", "#8fb3e8", "#c9c6d6"],
  ec: ["#4a3a32", "#2b2326", "#3f7fc4", "#5aa06a", "#a066c8", "#c0563f", "#d6a868", "#7a7f8c"],
  bc: ["#2b2326", "#5a3a2c", "#b07a45", "#d6a868", "#7a7f8c"],
  tc: ["#2b2326", "#f4f4f4", "#9aa1ab", "#3f5a86", "#c0392b", "#f08aa0", "#f5c518", "#3b8a5a"],
  oc: ["#6f93c4", "#3f4f73", "#e7a3b8", "#a9c7a2", "#3b6ea8", "#2f7d6d", "#c94f5a", "#2b2b30", "#d9c3a0"],
  skin: ["#fbe0cf", "#fff0e6", "#f3d0b4", "#e0ad88", "#c08560", "#8d5a3c"],
  bg: ["#f9dde3", "#c6ecfb", "#d6f2e4", "#fbf0d9", "#e6defa", "#ffffff"],
} as const;

export const AVATAR_DEFAULT: AvatarConfig = {
  g: "f", hair: "braid", hc: "#d6a868", eyes: "orig", ec: "#4a3a32", brows: "orig", bc: "", mouth: "orig",
  hat: "", tc: "", facc: "", outfit: "denim", oc: "#6f93c4", skin: "#fbe0cf", bg: "#f9dde3",
};
export const AVATAR_DEFAULT_M: Partial<AvatarConfig> = { g: "m", hair: "center", hc: "#2b2326", outfit: "denim" };

const HEX = /^#[0-9a-f]{6}$/i;
const pickId = (list: AvatarOption[], v: unknown, fb: string) => (typeof v === "string" && list.some((o) => o.id === v) ? v : fb);
const pickHex = (v: unknown, fb: string, allowEmpty = false) =>
  typeof v === "string" && (HEX.test(v) || (allowEmpty && v === "")) ? v : fb;

/** ทำให้ค่าที่อ่านจากฐานข้อมูล/ส่งมาจากหน้าเว็บ ปลอดภัยเสมอ (ชิ้นที่ไม่มีจริง → ค่าเริ่มต้น) */
export function normalizeAvatar(raw: unknown): AvatarConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const g: AvatarGender = r.g === "m" ? "m" : "f";
  const d = g === "m" ? { ...AVATAR_DEFAULT, ...AVATAR_DEFAULT_M } : AVATAR_DEFAULT;
  return {
    g,
    hair: pickId(AVATAR_HAIR[g], r.hair, d.hair), hc: pickHex(r.hc, d.hc),
    eyes: pickId(AVATAR_EYES, r.eyes, d.eyes), ec: pickHex(r.ec, d.ec),
    brows: pickId(AVATAR_BROWS, r.brows, d.brows), bc: pickHex(r.bc, "", true),
    mouth: pickId(AVATAR_MOUTH, r.mouth, d.mouth),
    hat: pickId(AVATAR_HATS, r.hat, ""), tc: pickHex(r.tc, "", true),
    facc: pickId(AVATAR_FACC, r.facc, ""),
    outfit: pickId(AVATAR_OUTFIT[g], r.outfit, d.outfit), oc: pickHex(r.oc, d.oc),
    skin: pickHex(r.skin, d.skin), bg: pickHex(r.bg, d.bg),
  };
}

/** เปลี่ยนค่า 1 ช่อง พร้อมกติกาตาม (เปลี่ยนเพศ → ผม/ชุด/สีผม ตั้งใหม่ · เปลี่ยนหมวก → สีหมวกกลับเป็นสีเดิม) */
export function setAvatarField(c: AvatarConfig, key: keyof AvatarConfig, value: string): AvatarConfig {
  const n = { ...c, [key]: value } as AvatarConfig;
  if (key === "hat") n.tc = "";
  if (key === "g" && value !== c.g) {
    const g = value as AvatarGender;
    n.hair = AVATAR_HAIR[g][0].id; n.outfit = AVATAR_OUTFIT[g][0].id; n.hc = g === "m" ? "#2b2326" : "#d6a868";
  }
  return normalizeAvatar(n);
}

export function randomAvatar(rand: () => number = Math.random): AvatarConfig {
  const pk = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  const g: AvatarGender = rand() < 0.5 ? "f" : "m";
  return normalizeAvatar({
    g, hair: pk(AVATAR_HAIR[g]).id, hc: pk(AVATAR_SWATCHES.hc), eyes: pk(AVATAR_EYES).id, ec: pk(AVATAR_SWATCHES.ec),
    brows: pk(AVATAR_BROWS).id, bc: "", mouth: pk(AVATAR_MOUTH).id, hat: rand() < 0.5 ? "" : pk(AVATAR_HATS).id, tc: "",
    facc: rand() < 0.6 ? "" : pk(AVATAR_FACC).id, outfit: pk(AVATAR_OUTFIT[g]).id, oc: pk(AVATAR_SWATCHES.oc),
    skin: pk(AVATAR_SWATCHES.skin), bg: pk(AVATAR_SWATCHES.bg),
  });
}

export const avatarBrowColor = (c: AvatarConfig) => c.bc || c.hc;
export const avatarHatColor = (c: AvatarConfig) => c.tc || AVATAR_HAT_COLOR[c.hat] || "#9aa1ab";

/** path รูปของแต่ละชั้น (null = ไม่มีชั้นนี้) */
export function avatarLayerSrc(c: AvatarConfig) {
  const p = (f: string) => `${AVATAR_DIR}/${f}.png`;
  return {
    base: p(`base_${c.g}`),
    eyes: p(`eyes_${c.g}_${c.eyes}`),
    brows: p(`brows_${c.g}_${c.brows}`),
    mouth: p(`mouth_${c.g}_${c.mouth}`),
    facc: c.facc ? p(`face_${c.facc}`) : null,
    outfit: c.outfit ? p(`outfit_${c.g}_${c.outfit}`) : null,
    hair: p(`hair_${c.g}_${c.hair}`),
    hat: c.hat ? p(`hat_${c.hat}`) : null,
  };
}

/** path รูปชิ้นเดียวสำหรับปุ่มตัวเลือก */
export function avatarOptionSrc(cat: AvatarCategory, g: AvatarGender, id: string): string | null {
  if (!id) return null;
  const f = cat === "hat" ? `hat_${id}` : cat === "facc" ? `face_${id}` : `${cat}_${g}_${id}`;
  return `${AVATAR_DIR}/${f}.png`;
}
