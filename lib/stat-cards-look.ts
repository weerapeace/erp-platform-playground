/**
 * หน้าตาการ์ดตัวเลขกดกรองที่ "ผู้ใช้แต่งเอง" (StatFilterCardsCustom) — pure · เทสต์ lib/__tests__/stat-cards-look.test.ts
 *
 * เจ้าของขอ 2026-12-10 (ออกแบบหน้า Partners): การ์ดต้องตั้งค่าแต่งได้ · ใส่พื้นหลังได้ · เลือกการ์ดที่โชว์ได้
 *   • ลำดับที่ใช้: ค่าของฉัน (user_ui_prefs key = statCardsPrefKey(scope) ผ่าน useUserPref → ตามไปทุกเครื่อง)
 *       → ค่าทีมที่แอดมินตั้ง (ui_config STAT_CARDS_TEAM_KEY = { [scope]: look } แก้ได้เฉพาะ admin.users)
 *       → ค่าตั้งต้นของหน้า (ทุกใบ ยกเว้น defaultHidden · พื้นหลัง "ลายคลื่น")
 *   • "คืนค่าเริ่มต้น" = ล้างค่าของฉัน (เก็บ null) → กลับไปค่าทีม/ค่าหน้า
 *   • ค่าที่เก็บเป็นแค่หน้าตา (ไม่มีข้อมูลธุรกิจ) — การ์ดที่ต้องมีสิทธิ์ หน้าเป็นคนตัดออกก่อนส่งเข้ามา
 */

export type StatCardsBg = "none" | "tint" | "wave" | "dots" | "photo";
export const STAT_CARDS_BGS: StatCardsBg[] = ["none", "tint", "wave", "dots", "photo"];

export type StatCardsLook = {
  /** การ์ดที่โชว์ เรียงตามลำดับ (ไม่มี = ค่าตั้งต้นของหน้า) */
  visible?: string[];
  /** key ที่รู้จักตอนบันทึก — การ์ดใหม่ที่หน้าเพิ่มทีหลัง (ไม่อยู่ในนี้) ใช้ค่าตั้งต้นของหน้า */
  known?: string[];
  /** สีเดียวทุกใบ ("#rrggbb") · null/ไม่มี = สีของการ์ดแต่ละใบ */
  color?: string | null;
  bg?: StatCardsBg;
  /** r2 key ของรูปพื้นหลัง (ใช้เมื่อ bg = photo) */
  photo?: string | null;
};

export const statCardsPrefKey = (scope: string) => `stat_cards:${scope}`;
/** ui_config — ขึ้นต้น admin_ = แอดมินเท่านั้นที่แก้ได้ (อ่านได้ทุกคนที่ล็อกอิน: LOGIN_READ_KEYS ใน /api/ui-config) */
export const STAT_CARDS_TEAM_KEY = "admin_stat_cards";
export const DEFAULT_STAT_CARDS_BG: StatCardsBg = "wave";
/** สีให้เลือกเร็ว (เลือกสีอื่นเองได้จากตัวเลือกสี) */
export const STAT_CARD_SWATCHES = ["#4f46e5", "#2563eb", "#059669", "#d97706", "#db2777", "#475569"];

const HEX = /^#[0-9a-f]{6}$/i;
const KEY = /^[a-z0-9_.:-]{1,60}$/i;
const keyList = (raw: unknown): string[] | undefined =>
  Array.isArray(raw) ? Array.from(new Set(raw.filter((x): x is string => typeof x === "string" && KEY.test(x)))).slice(0, 60) : undefined;

/** อ่านค่าที่เก็บไว้ — ผิดรูป/ไม่เคยตั้ง = null */
export function parseStatCardsLook(raw: unknown): StatCardsLook | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: StatCardsLook = {};
  const visible = keyList(r.visible); if (visible) out.visible = visible;
  const known = keyList(r.known); if (known) out.known = known;
  if (typeof r.color === "string" && HEX.test(r.color)) out.color = r.color.toLowerCase();
  if (typeof r.bg === "string" && (STAT_CARDS_BGS as string[]).includes(r.bg)) out.bg = r.bg as StatCardsBg;
  if (typeof r.photo === "string" && r.photo.length > 0 && r.photo.length < 400) out.photo = r.photo;
  return out;
}

/** ค่าทีมของหน้านี้ จากก้อน ui_config */
export function teamStatCardsLook(teamValue: unknown, scope: string): StatCardsLook | null {
  if (!teamValue || typeof teamValue !== "object" || Array.isArray(teamValue)) return null;
  return parseStatCardsLook((teamValue as Record<string, unknown>)[scope]);
}

/** เขียนค่าทีม 1 หน้าลงก้อนเดิม (null = ลบ) — ไม่แตะหน้าอื่น */
export function withTeamStatCardsLook(teamValue: unknown, scope: string, look: StatCardsLook | null): Record<string, StatCardsLook> {
  const out: Record<string, StatCardsLook> = {};
  if (teamValue && typeof teamValue === "object" && !Array.isArray(teamValue)) {
    for (const [k, v] of Object.entries(teamValue as Record<string, unknown>)) { const p = parseStatCardsLook(v); if (p) out[k] = p; }
  }
  if (look) out[scope] = look; else delete out[scope];
  return out;
}

/** ค่าของฉัน > ค่าทีม > ค่าตั้งต้น */
export function pickStatCardsLook(mine: StatCardsLook | null, team: StatCardsLook | null): StatCardsLook {
  return mine ?? team ?? {};
}

/**
 * การ์ดที่จะโชว์ (เรียงแล้ว) — allKeys = การ์ดที่หน้านี้มี (ตามสิทธิ์แล้ว) ตามลำดับตั้งต้น
 *   ใบแรก (ทั้งหมด) โชว์เสมอและอยู่หน้าสุด · การ์ดใหม่ที่ยังไม่อยู่ใน known = ตามค่าตั้งต้น ต่อท้าย
 */
export function visibleStatCardKeys(allKeys: string[], look: StatCardsLook, defaultHidden: string[] = []): string[] {
  const first = allKeys[0];
  const hiddenByDefault = new Set(defaultHidden);
  if (!look.visible) return allKeys.filter((k) => k === first || !hiddenByDefault.has(k));
  const have = new Set(allKeys);
  const known = new Set(look.known ?? look.visible);
  const picked = look.visible.filter((k) => have.has(k));
  const fresh = allKeys.filter((k) => !known.has(k) && !hiddenByDefault.has(k) && !picked.includes(k));
  const out = [...picked, ...fresh].filter((k) => k !== first);
  return first ? [first, ...out] : out;
}

/** สลับเปิด/ปิด 1 ใบ → look ใหม่ (ใบแรกปิดไม่ได้) */
export function toggleStatCard(allKeys: string[], look: StatCardsLook, key: string, defaultHidden: string[] = []): StatCardsLook {
  if (key === allKeys[0]) return look;
  const cur = visibleStatCardKeys(allKeys, look, defaultHidden);
  const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
  return { ...look, visible: next, known: [...allKeys] };
}

/** เลื่อน 1 ใบขึ้น/ลง (dir -1/+1) ในรายการที่โชว์ · ใบแรกอยู่กับที่ */
export function moveStatCard(allKeys: string[], look: StatCardsLook, key: string, dir: -1 | 1, defaultHidden: string[] = []): StatCardsLook {
  const cur = visibleStatCardKeys(allKeys, look, defaultHidden);
  const i = cur.indexOf(key);
  const j = i + dir;
  if (i <= 0 || j <= 0 || j >= cur.length) return look;
  const next = [...cur];
  [next[i], next[j]] = [next[j], next[i]];
  return { ...look, visible: next, known: [...allKeys] };
}

/** สี + โปร่ง → "#rrggbbaa" (alpha 0-1) */
export function hexAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, "0");
  return (HEX.test(hex) ? hex : "#64748b") + a;
}

const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/**
 * พื้นหลังการ์ด 1 ใบ (ค่า CSS background) — color = สีของการ์ด · photoUrl = ลิงก์รูปที่ย่อแล้ว (bg = photo)
 *   รูปจริงมีชั้นขาวโปร่งทับให้ตัวเลขอ่านออกเสมอ
 */
export function statCardBackground(bg: StatCardsBg, color: string, photoUrl?: string | null): string {
  if (bg === "tint") return hexAlpha(color, 0.07);
  if (bg === "wave")
    return `${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" preserveAspectRatio="none"><path d="M0 44 Q30 26 60 40 T120 34 V60 H0Z" fill="${color}" fill-opacity=".13"/><path d="M0 52 Q30 40 60 50 T120 46 V60 H0Z" fill="${color}" fill-opacity=".10"/></svg>`)} bottom / 100% 55% no-repeat, ${hexAlpha(color, 0.04)}`;
  if (bg === "dots")
    return `${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="2" cy="2" r="1.1" fill="${color}" fill-opacity=".22"/></svg>`)}, ${hexAlpha(color, 0.04)}`;
  if (bg === "photo" && photoUrl)
    return `linear-gradient(rgba(255,255,255,.72), rgba(255,255,255,.72)), url("${photoUrl.replace(/"/g, "%22")}") center / cover no-repeat`;
  return "#ffffff";
}
