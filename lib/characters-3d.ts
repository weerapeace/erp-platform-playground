/**
 * 🧍 ตัวละคร 3D (/misc/characters · แอปงานอื่นๆ) — ทะเบียนตัวละครตั้งต้น + กติกาข้อมูล "ลุค"
 *   ทุกตัวใช้คลังเดียวกัน (ผม ชุด ของแต่ง สลับกันได้หมด): โค้ดหน้าปั้น = public/char3d/all/ (สร้างจาก scripts/char3d-pack.mjs) · โมเดล+ลาย = R2 char3d/all/<version>.bin (scripts/char3d-upload.mjs)
 *   ลุค = ค่าที่ปรับ (ทรง สี ชิ้น แถบเลื่อน) เก็บในตาราง character3d_looks · เพิ่มตัวละครใหม่ = แถวใหม่ใน CHARACTERS · คู่มือ docs/characters-3d.md
 */
export const CHARACTERS_3D_VIEW = "characters3d.view" as const;
export const CHARACTERS_3D_EDIT = "characters3d.edit" as const;

/** ขอไฟล์ทีละก้อน (ใต้เพดานขนาดตอบกลับของ Vercel ~4.5 MB) */
export const CHAR3D_PART = 4 * 1024 * 1024;

/** คลังรวม = ไฟล์เดียว ทุกตัวใช้ร่วมกัน (ลุคตั้งต้นของแต่ละตัวอยู่ในไฟล์นี้ด้วย) */
export const CHAR3D_KIT = { key: "all", version: "6e5d1f006725", bytes: 57407253 };

/** 🐱 สัตว์เลี้ยง (แมวชมพู): โมเดลแยกไฟล์ โหลดเฉพาะตอนเลือกแมว (ก้อนเดียว ≤ CHAR3D_PART) · โค้ด = public/char3d/pet-cat.js · ค่าในลุค t_* / tc_* */
export const CHAR3D_PET = { key: "pet-cat", version: "ecf984dfd4a5", bytes: 3036459 };
export const char3dPetKey = (): string => `char3d/${CHAR3D_PET.key}/${CHAR3D_PET.version}.bin`;

export type Character3d = { key: string; th: string; en: string };
export const CHARACTERS: Character3d[] = [
  { key: "pink-girl", th: "สาวผมชมพู", en: "Pink girl" },
  { key: "blonde-pink", th: "สาวผมทองปลายชมพู", en: "Blonde with pink tips" },
  { key: "punk-pink", th: "พังก์ชมพู", en: "Pink punk" },
  { key: "bunpink", th: "สาวมวยผมชมพู", en: "Pink buns" },
  { key: "lace-gold", th: "สาวลูกไม้ผมทอง", en: "Golden lace girl" },
  { key: "qipao", th: "สาวกี่เพ้าแดง", en: "Red qipao lady" },
];
export const characterOf = (key: unknown): Character3d | null => CHARACTERS.find((c) => c.key === key) ?? null;
export const char3dFileKey = (): string => `char3d/${CHAR3D_KIT.key}/${CHAR3D_KIT.version}.bin`;
export const char3dParts = (): number => Math.ceil(CHAR3D_KIT.bytes / CHAR3D_PART);
export const characterCover = (key: string): string => `/char3d/${key}/cover.webp`;
/** รูปท่าวิ่ง 8 ช่อง (หน้าโหลด) */
export const characterRun = (key: string): string => `/char3d/${key}/run.webp`;

/** 🏃 ตัววิ่งตอนโหลด (ต่อคน): n = วิ่งกี่ตัว (0 = ไม่มี) · off = ตัวที่ไม่ให้วิ่งตาม (ตัวใหม่ในคลังจึงวิ่งได้เอง) */
export type RunnerPref = { n: number; off: string[] };
export const RUNNER_PREF_KEY = "char3d_runners";
export const RUNNER_DEFAULT: RunnerPref = { n: 3, off: [] };
/** วิ่งได้มากสุดกี่ตัวตามที่ติ๊กไว้ (ตัวที่กำลังเปิดวิ่งนำเสมอ จึงอย่างน้อย 1) */
export const runnerMax = (off: string[]): number => Math.max(1, CHARACTERS.filter((c) => !off.includes(c.key)).length);
export function cleanRunners(raw: unknown): RunnerPref | null {
  const r = raw as Partial<RunnerPref> | null;
  if (!r || typeof r !== "object" || typeof r.n !== "number" || !Number.isFinite(r.n)) return null;
  const off = CHARACTERS.map((c) => c.key).filter((k) => Array.isArray(r.off) && r.off.includes(k));
  return { n: Math.max(0, Math.min(runnerMax(off), Math.round(r.n))), off };
}
/** ใครวิ่งบ้าง เรียงแล้ว: ตัวที่กำลังเปิดนำ ตามด้วยตัวที่ติ๊กไว้ */
export function runnersFor(lead: string, p: RunnerPref): Character3d[] {
  const at = Math.max(0, CHARACTERS.findIndex((c) => c.key === lead));
  return [...CHARACTERS.slice(at), ...CHARACTERS.slice(0, at)].filter((c, i) => !i || !p.off.includes(c.key)).slice(0, p.n);
}

export type Look = Record<string, string | number>;
const LOOK_KEY = /^[A-Za-z][A-Za-z0-9_]{0,23}$/, LOOK_TEXT = /^(#[0-9a-fA-F]{6}|[A-Za-z0-9_-]{1,24})$/;
const MAX_KEYS = 400;
/** รอยตัด/ดัดผม (e_<ชิ้นผม>) เก็บเป็นรหัสย่อยาวกว่าค่าอื่น · รวมทุกชิ้นไม่เกิน HAIR_TOTAL */
const HAIR_KEY = /^e_[A-Za-z]\d*$/, HAIR_TEXT = /^[A-Za-z0-9_-]{1,24000}$/, HAIR_TOTAL = 60000;

/** ทำความสะอาดลุค: รับแค่ตัวเลข / สี / รหัสชิ้น (หน้าปั้นตรวจกับรายการจริงอีกชั้น) · ผิดรูป = null */
export function cleanLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Look = {};
  let hair = 0;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_KEYS) return null;
  for (const [k, v] of entries) {
    if (!LOOK_KEY.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) { if (v !== 0) out[k] = Math.round(Math.max(-1000, Math.min(1000, v)) * 100) / 100; }
    else if (v === true) out[k] = 1;
    else if (typeof v === "string" && HAIR_KEY.test(k)) { if (HAIR_TEXT.test(v) && (hair += v.length) <= HAIR_TOTAL) out[k] = v; }
    else if (typeof v === "string" && LOOK_TEXT.test(v)) out[k] = v;
  }
  return out;
}
/**
 * งานที่ปรับค้างไว้ในเครื่องก่อนรวมคลัง (รุ่น 1) → เติมค่าให้หน้าตาเหมือนเดิม
 *   ในคลังรวม "ไม่ระบุ" = โชว์ของแต่งทุกชิ้น · ของที่ตัวนั้นไม่เคยมีจึงต้องปิดไว้ก่อน
 */
export function upgradeLook(character: string, l: Look): Look {
  if (character === "pink-girl") return { a_ehoo: 1, a_esta: 1, a_pcap: 1, a_pear: 1, a_ptat: 1, ...l };
  if (character === "blonde-pink") return { a_pcap: 1, a_pear: 1, a_ptat: 1, p_fin: "clear", ...l };
  if (character === "punk-pink") return { a_ehoo: 1, a_esta: 1, p_lash: "cat", p_brw: "cat", p_fin: "glow", ...l, ...(l.p_sock === "off" ? { p_sock: "knee" } : {}) };
  return l;
}
/** รุ่นของงานที่ค้างในเครื่อง · 3 = มีผม กระโปรง ของห้อยแบบขยับจริง (ตัวตั้งต้นเปิดทุกตัว) */
export const DRAFT_KIT = 3;
export function upgradeDraft(character: string, l: Look, kit: number, fresh: boolean): Look {
  const a = kit >= 2 ? l : upgradeLook(character, l);
  return kit < 3 && fresh ? { p_hmv: "silk", p_psk: "soft", p_pdg: "on", ...a } : a;
}
/** ลายเซ็นของลุค (เรียงชื่อช่อง) — ใช้เทียบว่าแก้แล้วยังไม่บันทึก */
export const lookKey = (l: Look | null | undefined): string => JSON.stringify(Object.entries(l ?? {}).filter((e) => e[1]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
/** กี่ช่องที่ต่างกัน (ลง audit) */
export function lookDiffCount(a: Look, b: Look): number {
  let n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if ((a[k] || "") !== (b[k] || "")) n++;
  return n;
}

const THUMB = /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/;
const MAX_THUMB = 120_000;
/** รูปย่อ (webp ใน data URL เล็ก ๆ จากหน้าปั้น) — ผิดรูปหรือใหญ่ไป = null */
export const cleanThumb = (v: unknown): string | null => (typeof v === "string" && v.length <= MAX_THUMB && THUMB.test(v) ? v : null);
export const cleanLookName = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
