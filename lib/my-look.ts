// ============================================================
// 🎨 หน้าตาของฉัน (ธีมกลาง เฟส 5 · pure · ทดสอบได้) — docs/my-look.md
//   เจ้าของเลือก 2026-12-16: แบบ A (แผงข้าง จากเมนูบัญชี / ปุ่มในแอป) + ข้อ 1 ธีมแยกต่อแอป · 2 ค่าทีม+ล็อก ·
//   3 แอนิเมชันตามคน · 4 สีตอนสแกนตาบอดสี · 6 รวมตัวแต่งที่กระจายอยู่ · แอปแพ็คเป็นแอปแรก
//
//   ค่าของคน  = useUserPref(MY_LOOK_KEY)        → ตามไปทุกเครื่อง
//   ค่าของทีม = ui_config MY_LOOK_TEAM_KEY       → แอดมินตั้งค่าเริ่ม + ล็อกสิ่งที่ห้ามแต่ง (อ่านได้ทุกคนที่ล็อกอิน)
//   ลำดับ:  ล็อก (ใช้ค่าทีม) → ค่าของคน → ค่าทีม → ค่าเริ่มของระบบ
//   ธีม:    ของฉัน (เฉพาะแอปนี้ → ทุกแอป) → ธีมของแอป → ธีมบริษัท (lib/erp-theme-assign)
//
//   "ส่วนของแอป" (แท็บ แอปนี้) = ลงทะเบียนใน MY_LOOK_SECTIONS (รายการช่อง + ค่าเริ่ม) — ตัวหน้าจอของส่วนอยู่ components/my-look/sections
// ============================================================
import { THEME_PRESETS, mergeThemeConfig, normalizeThemeConfig, type ErpThemeConfig } from "./erp-theme-config";
import { DIM_DEFAULT, DIM_MAX, DIM_MIN, DIM_STEP, GRAPHITE_SECTION_ID, PANDORA_SCENES, PANDORA_SECTION_ID, darkPaths } from "./dark-pages";

export const MY_LOOK_KEY = "my_look";
/** ขึ้นต้น admin_ = แอดมินเท่านั้นที่แก้ได้ · อ่านได้ทุกคนที่ล็อกอิน (LOGIN_READ_KEYS ใน /api/ui-config) */
export const MY_LOOK_TEAM_KEY = "admin_my_look";

export const SIZE_MIN = 90;
export const SIZE_MAX = 150;
export const SIZE_STEP = 10;

/** ค่าทุกแอป — theme: "" = ตามที่ตั้งไว้ · "t:<id>" = ธีมในคลัง · "p:<key>" = ธีมสำเร็จรูป */
export type MyLookGlobal = { theme: string; size: number; motion: "on" | "off" };
export const GLOBAL_DEFAULTS: MyLookGlobal = { theme: "", size: 100, motion: "on" };
export const GLOBAL_KEYS = ["theme", "size", "motion"] as const;
export type GlobalKey = (typeof GLOBAL_KEYS)[number];

/** ค่าต่อแอป/ส่วน: theme (ข้อ 1 · เฉพาะแอปนี้) + ช่องของส่วนนั้น */
export type MyLookApp = Record<string, unknown> & { theme?: string };
export type MyLook = { v: 1; global: Partial<MyLookGlobal>; apps: Record<string, MyLookApp>; sections: Record<string, Record<string, unknown>> };
export type MyLookTeam = {
  global: Partial<MyLookGlobal>;
  sections: Record<string, Record<string, unknown>>;
  /** ล็อก: "global.theme" · "global.size" · "section.packing.flash" … */
  locks: string[];
};
export const EMPTY_LOOK: MyLook = { v: 1, global: {}, apps: {}, sections: {} };
export const EMPTY_TEAM: MyLookTeam = { global: {}, sections: {}, locks: [] };

// ── ส่วนของแอป (ลงทะเบียน) ─────────────────────────────
export type FieldDef =
  | { key: string; kind: "choice"; options: readonly string[]; default: string }
  | { key: string; kind: "bool"; default: boolean }
  | { key: string; kind: "range"; min: number; max: number; step: number; default: number }
  | { key: string; kind: "color"; default: string };

export type SectionDef = {
  id: string;
  label: string; label_en: string;
  /** หน้าที่ส่วนนี้โผล่ในแท็บ "แอปนี้" (ขึ้นต้นด้วย) */
  paths: readonly string[];
  fields: readonly FieldDef[];
};

/** สีตอนยิงถูก/ผิด (ข้อ 4) — custom = เลือกเอง (flashOk / flashBad) */
export const FLASH_SETS: Record<string, { ok: string; bad: string; warn: string; label: string; label_en: string }> = {
  standard: { ok: "#059669", bad: "#dc2626", warn: "#d97706", label: "เขียว / แดง", label_en: "Green / red" },
  colorblind: { ok: "#2563eb", bad: "#ea580c", warn: "#a16207", label: "ฟ้า / ส้ม (ตาบอดสี)", label_en: "Blue / orange (colour-blind)" },
  custom: { ok: "#059669", bad: "#dc2626", warn: "#d97706", label: "เลือกเอง", label_en: "Custom" },
};

export const MY_LOOK_SECTIONS: readonly SectionDef[] = [
  {
    id: "packing", label: "แพ็คสินค้า", label_en: "Packing",
    paths: ["/packing"],
    fields: [
      { key: "flash", kind: "choice", options: Object.keys(FLASH_SETS), default: "standard" },
      { key: "flashOk", kind: "color", default: FLASH_SETS.standard.ok },
      { key: "flashBad", kind: "color", default: FLASH_SETS.standard.bad },
      { key: "volume", kind: "range", min: 0, max: 100, step: 10, default: 100 },
      { key: "imgSize", kind: "choice", options: ["s", "m", "l"], default: "m" },
      { key: "dark", kind: "bool", default: false },
      { key: "showCam", kind: "bool", default: true },
      { key: "showPack", kind: "bool", default: true },
    ],
  },
  {
    // โหมดมืดแพนดอร่า (lib/dark-pages) — โผล่ในแท็บ "แอปนี้" ทุกหน้าที่เปิดโหมดมืดได้
    id: PANDORA_SECTION_ID, label: "โหมดแพนดอร่า", label_en: "Pandora mode",
    paths: darkPaths("pandora"),
    fields: [
      { key: "on", kind: "bool", default: false },
      { key: "dim", kind: "range", min: DIM_MIN, max: DIM_MAX, step: DIM_STEP, default: DIM_DEFAULT },
      { key: "glow", kind: "bool", default: true },
      { key: "scene", kind: "choice", options: PANDORA_SCENES, default: "auto" },
      { key: "fireflies", kind: "bool", default: true },
      { key: "hover", kind: "bool", default: true },
    ],
  },
  {
    // โหมดมืดเทาเข้ม (lib/dark-pages look "graphite") — Creative Studio (เจ้าของเลือกแบบ A + ข้อ 1–3 · 2027-01-02)
    id: GRAPHITE_SECTION_ID, label: "โหมดมืด", label_en: "Dark mode",
    paths: darkPaths("graphite"),
    fields: [
      { key: "on", kind: "bool", default: false },
      { key: "gray", kind: "bool", default: true },
    ],
  },
];

export const sectionForPath = (path: string | null | undefined): SectionDef | null =>
  (path && MY_LOOK_SECTIONS.find((s) => s.paths.some((p) => path === p || path.startsWith(p + "/")))) || null;
export const sectionById = (id: string): SectionDef | null => MY_LOOK_SECTIONS.find((s) => s.id === id) ?? null;

// ── ทำความสะอาด ─────────────────────────────────────────
const HEX = /^#[0-9a-f]{6}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const isThemePick = (v: unknown): v is string => typeof v === "string" && (v === "" || /^t:[0-9a-f-]{36}$/i.test(v) || /^p:[a-z0-9-]{1,40}$/.test(v));

export function cleanField(def: FieldDef, v: unknown): unknown {
  if (def.kind === "choice") return typeof v === "string" && def.options.includes(v) ? v : undefined;
  if (def.kind === "bool") return typeof v === "boolean" ? v : undefined;
  if (def.kind === "color") return typeof v === "string" && HEX.test(v) ? v.toLowerCase() : undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(def.max, Math.max(def.min, Math.round(n / def.step) * def.step));
}

function cleanGlobal(raw: unknown): Partial<MyLookGlobal> {
  if (!isObj(raw)) return {};
  const out: Partial<MyLookGlobal> = {};
  if (isThemePick(raw.theme)) out.theme = raw.theme;
  const n = Number(raw.size);
  if (Number.isFinite(n)) out.size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(n / SIZE_STEP) * SIZE_STEP));
  if (raw.motion === "on" || raw.motion === "off") out.motion = raw.motion;
  return out;
}
function cleanSections(raw: unknown): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  if (!isObj(raw)) return out;
  for (const def of MY_LOOK_SECTIONS) {
    const s = raw[def.id];
    if (!isObj(s)) continue;
    const vals: Record<string, unknown> = {};
    for (const f of def.fields) { const v = cleanField(f, s[f.key]); if (v !== undefined) vals[f.key] = v; }
    if (Object.keys(vals).length) out[def.id] = vals;
  }
  return out;
}

export function parseMyLook(raw: unknown): MyLook {
  if (!isObj(raw)) return EMPTY_LOOK;
  const apps: Record<string, MyLookApp> = {};
  if (isObj(raw.apps)) for (const [k, v] of Object.entries(raw.apps)) {
    if (!/^[a-z0-9_-]{1,60}$/i.test(k) || !isObj(v) || !isThemePick(v.theme)) continue;
    apps[k] = { theme: v.theme };
  }
  return { v: 1, global: cleanGlobal(raw.global), apps, sections: cleanSections(raw.sections) };
}

export function parseTeam(raw: unknown): MyLookTeam {
  if (!isObj(raw)) return EMPTY_TEAM;
  const known = new Set(allLockKeys());
  const locks = Array.isArray(raw.locks) ? [...new Set(raw.locks.filter((x): x is string => typeof x === "string" && known.has(x)))] : [];
  return { global: cleanGlobal(raw.global), sections: cleanSections(raw.sections), locks };
}

/** ทุกค่าที่ล็อกได้ (หน้าแอดมิน) */
export function allLockKeys(): string[] {
  return [...GLOBAL_KEYS.map((k) => `global.${k}`), ...MY_LOOK_SECTIONS.flatMap((s) => s.fields.map((f) => `section.${s.id}.${f.key}`))];
}

// ── ค่าที่ใช้จริง ───────────────────────────────────────
export function effectiveGlobal(me: MyLook, team: MyLookTeam): MyLookGlobal {
  const out = { ...GLOBAL_DEFAULTS };
  for (const k of GLOBAL_KEYS) {
    const locked = team.locks.includes(`global.${k}`);
    const v = locked ? team.global[k] : me.global[k] ?? team.global[k];
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

/** ธีมของฉันสำหรับแอปนี้ ("" = ไม่เลือก → ตามที่ตั้งไว้) · ล็อกธีม = ใช้ค่าทีม */
export function themePickFor(me: MyLook, team: MyLookTeam, appKey: string | null | undefined): string {
  if (team.locks.includes("global.theme")) return team.global.theme ?? "";
  const perApp = appKey ? me.apps[appKey]?.theme : undefined;
  if (perApp !== undefined && perApp !== "") return perApp;
  return me.global.theme ?? team.global.theme ?? "";
}

export function effectiveSection(sectionId: string, me: MyLook, team: MyLookTeam): Record<string, unknown> {
  const def = sectionById(sectionId);
  if (!def) return {};
  const out: Record<string, unknown> = {};
  for (const f of def.fields) {
    const locked = team.locks.includes(`section.${sectionId}.${f.key}`);
    const mine = me.sections[sectionId]?.[f.key];
    const teamV = team.sections[sectionId]?.[f.key];
    out[f.key] = locked ? teamV ?? f.default : mine ?? teamV ?? f.default;
  }
  return out;
}

export const isLocked = (team: MyLookTeam, key: string): boolean => team.locks.includes(key);

/** สีตอนยิงถูก/ผิดที่ใช้จริง */
export function flashColors(section: Record<string, unknown>): { ok: string; bad: string; warn: string } {
  const set = FLASH_SETS[String(section.flash ?? "standard")] ?? FLASH_SETS.standard;
  if (section.flash === "custom") return { ok: String(section.flashOk ?? set.ok), bad: String(section.flashBad ?? set.bad), warn: set.warn };
  return { ok: set.ok, bad: set.bad, warn: set.warn };
}

// ── แก้ค่า (คืนก้อนใหม่ · ไม่แก้ของเดิม) ───────────────
export function setGlobal(me: MyLook, key: GlobalKey, v: unknown): MyLook {
  const g = cleanGlobal({ ...me.global, [key]: v });
  return { ...me, global: g };
}
export function setAppTheme(me: MyLook, appKey: string, pick: string | null): MyLook {
  const apps = { ...me.apps };
  if (pick === null || !isThemePick(pick) || pick === "") delete apps[appKey];
  else apps[appKey] = { theme: pick };
  return { ...me, apps };
}
export function setSectionField(me: MyLook, sectionId: string, key: string, v: unknown): MyLook {
  const def = sectionById(sectionId);
  const f = def?.fields.find((x) => x.key === key);
  if (!def || !f) return me;
  const cur = { ...(me.sections[sectionId] ?? {}) };
  const cv = cleanField(f, v);
  if (cv === undefined) delete cur[key]; else cur[key] = cv;
  return { ...me, sections: { ...me.sections, [sectionId]: cur } };
}
/** คืนค่าเริ่ม: ทุกแอป / เฉพาะส่วนหนึ่ง (ค่าทีมยังมีผล) */
export function resetGlobal(me: MyLook): MyLook { return { ...me, global: {}, apps: {} }; }
export function resetSection(me: MyLook, sectionId: string): MyLook {
  const sections = { ...me.sections };
  delete sections[sectionId];
  return { ...me, sections };
}

// ── ธีมที่เลือกได้ ──────────────────────────────────────
export type ThemeChoice = { pick: string; name: string; name_en: string; swatch: string; source: "library" | "preset" };
const PRESET_EN: Record<string, string> = {
  "classic-orange": "Classic orange", ocean: "Ocean", "creative-violet": "Creative violet", "factory-green": "Factory green",
  "luxury-black": "Luxury black", sakura: "Sakura", "midnight-blue": "Midnight blue", festive: "Festive",
};
let presetCache: Map<string, ErpThemeConfig> | null = null;
export function presetThemeConfig(key: string): ErpThemeConfig | null {
  if (!presetCache) {
    const base = normalizeThemeConfig({});
    presetCache = new Map(THEME_PRESETS.map((p) => [p.key, mergeThemeConfig(base, p.patch)]));
  }
  return presetCache.get(key) ?? null;
}
export function presetChoices(): ThemeChoice[] {
  return THEME_PRESETS.map((p) => ({ pick: `p:${p.key}`, name: p.name, name_en: PRESET_EN[p.key] ?? p.name, swatch: presetThemeConfig(p.key)?.colors.primary ?? "#94a3b8", source: "preset" as const }));
}
/** ค่าธีมของตัวเลือก (คลัง: ส่ง map ของธีมที่เผยแพร่มา) · ไม่พบ = null (กลับไปตามที่ตั้งไว้) */
export function configForPick(pick: string, library: Record<string, ErpThemeConfig> | null | undefined): ErpThemeConfig | null {
  if (pick.startsWith("p:")) return presetThemeConfig(pick.slice(2));
  if (pick.startsWith("t:")) return library?.[pick.slice(2)] ?? null;
  return null;
}
