/**
 * 🎯 ทีวีโรงงาน — "ความคืบหน้าสู่เป้าวันนี้" แบบมีรายการ (ของกลาง · pure · เทสต์ใน lib/__tests__/tv-dashboard.test.ts)
 *   เจ้าของเลือก 2026-12-15: 9 หน้าตา (TV_GOAL_LOOKS) ใช้ได้กับ 3 กล่อง
 *     - กล่องเป้าเดิม (ยอดผลิต/ตัด/QC — นับจาก loadTodayCounts) → เลือกหน้าตาใหม่ได้ ค่าเดิม bar/ring/big ยังเหมือนเดิม
 *     - กล่อง "โพสต์วันนี้" (gx.kind = "posts") — แผนโพสต์วันนี้ vs โพสต์ออกแล้ว (FB/IG/TikTok)
 *     - กล่อง "งานวันนี้"   (gx.kind = "tasks") — งานครบกำหนดวันนี้ vs ปิดแล้ววันนี้
 *   ข้อมูลรายการ = TvFeed.goal (lib/tv-goal-server loadGoalFeed) · หน้าตา = components/tv-dashboard/goal-styles.tsx
 *   ตัวเลือก: เป้าแยกวัน / ตามแผนคอนเทนต์ · คำให้กำลังใจ 4 ขั้น (แก้ได้ 2 ภาษา) · ฉลองเมื่อครบ (goalCelebrate เดิม)
 *            แยกแบรนด์/แพลตฟอร์ม + ตัวกรอง · "ครบเป้า N วันติด" · สีตามธีมหรือเลือกเอง
 *   ⚠️ วันตัดรอบ = เที่ยงคืนเวลาไทย (UTC+7) ทุกจุด — ใช้ bkkYmd/ymdNoonUtc ห้าม new Date(y,m,d)
 */
import type { TvWidget } from "@/lib/tv-dashboard";
import { bkkYmd } from "@/lib/tv-rows";

// ── หน้าตา 9 แบบ ──
export type TvGoalLook = "ring_list" | "list_bar" | "tiles" | "gauge" | "battery" | "runner" | "stars" | "glass" | "big_platform";
export const TV_GOAL_LOOKS: [TvGoalLook, string, string][] = [
  ["ring_list", "วงแหวน + รายการ", "Ring + list"],
  ["list_bar", "รายการ + แถบ", "List + bar"],
  ["tiles", "ช่องเช็กทีละรายการ", "Check tiles"],
  ["gauge", "มาตรวัดครึ่งวงกลม", "Half gauge"],
  ["battery", "แบตเตอรี่ชาร์จ", "Battery"],
  ["runner", "วิ่งเข้าเส้นชัย", "Race to the flag"],
  ["stars", "ดาวสะสม", "Star collection"],
  ["glass", "แก้วน้ำเติมเต็ม", "Glass filling up"],
  ["big_platform", "ตัวเลขใหญ่ + แพลตฟอร์ม", "Big number + platforms"],
];
export const isGoalLook = (v: unknown): v is TvGoalLook => typeof v === "string" && TV_GOAL_LOOKS.some(([k]) => k === v);
/** ช่อง/ดาวทีละรายการ: เป้าเกินนี้ = รวมเป็นแถบแทน (ทีวีเก่าวาดช่องเยอะไม่ไหว + อ่านไม่ออกจากไกล) */
export const TV_GOAL_TILE_CAP = 12;

// ── นับอะไร (ว่าง = ยอดผลิตแบบเดิม) ──
export type TvGoalKind = "posts" | "tasks";
export const TV_GOAL_KINDS: Record<TvGoalKind, { th: string; en: string; unitTh: string; unitEn: string; icon: string }> = {
  posts: { th: "โพสต์วันนี้", en: "Posts today", unitTh: "โพสต์", unitEn: "posts", icon: "i:speakerphone" },
  tasks: { th: "งานวันนี้", en: "Tasks today", unitTh: "งาน", unitEn: "tasks", icon: "i:checklist" },
};

// ── แพลตฟอร์ม (ชื่อสั้นบนจอ + สีแท่งย่อย) ──
export const TV_GOAL_PLATFORMS: Record<string, { label: string; color: string }> = {
  facebook: { label: "FB", color: "#1877f2" },
  instagram: { label: "IG", color: "#e1306c" },
  tiktok: { label: "TikTok", color: "#14b8a6" },
  youtube: { label: "YouTube", color: "#ef4444" },
  line: { label: "LINE", color: "#06c755" },
  shopee: { label: "Shopee", color: "#ee4d2d" },
  lazada: { label: "Lazada", color: "#1e3a8a" },
  x: { label: "X", color: "#64748b" },
};
export const platformLabel = (p: string | null | undefined) => (p ? TV_GOAL_PLATFORMS[p]?.label ?? p : "");
export const platformColor = (p: string | null | undefined) => (p ? TV_GOAL_PLATFORMS[p]?.color ?? "#94a3b8" : "#94a3b8");

// ── คำให้กำลังใจ (0% / เริ่มแล้ว / เกินครึ่ง / ครบ) ──
export type TvGoalCheer = { z?: string; zEn?: string; s?: string; sEn?: string; h?: string; hEn?: string; f?: string; fEn?: string };
export const DEFAULT_GOAL_CHEER: Required<TvGoalCheer> = {
  z: "เริ่มกันเลย วันนี้ยังไม่มี", zEn: "Let's get started",
  s: "เริ่มแล้ว สู้ต่อ!", sEn: "Good start, keep going!",
  h: "เกินครึ่งแล้ว อีกนิดเดียว!", hEn: "Past halfway, almost there!",
  f: "ครบเป้าแล้ว เยี่ยมมาก!", fEn: "Goal reached, great job!",
};
export const TV_GOAL_CHEER_STEPS: ["z" | "s" | "h" | "f", string, string][] = [
  ["z", "ยังไม่เริ่ม (0%)", "Not started (0%)"], ["s", "เริ่มแล้ว (ต่ำกว่าครึ่ง)", "Started (under half)"],
  ["h", "เกินครึ่ง (50% ขึ้นไป)", "Past half (50%+)"], ["f", "ครบเป้า (100%)", "Reached (100%)"],
];
export function cheerStep(pct: number): "z" | "s" | "h" | "f" {
  if (pct >= 100) return "f";
  if (pct >= 50) return "h";
  return pct > 0 ? "s" : "z";
}
/** ข้อความกำลังใจตาม % (ว่าง = ค่าเริ่ม · ภาษาอังกฤษว่าง = ใช้ไทย) */
export function cheerText(c: TvGoalCheer | undefined, pct: number, en: boolean): string {
  const k = cheerStep(pct);
  const th = c?.[k]?.trim() || DEFAULT_GOAL_CHEER[k];
  if (!en) return th;
  const ek = `${k}En` as keyof TvGoalCheer;
  return c?.[ek]?.trim() || (c?.[k]?.trim() ? th : DEFAULT_GOAL_CHEER[ek]);
}

// ── ค่าตั้งเพิ่มของกล่องเป้า (TvWidget.gx) ──
export type TvGoalX = {
  /** นับอะไร · ว่าง = ยอดผลิตแบบเดิม (goalSources) */
  kind?: TvGoalKind;
  /** เป้ามาจากไหน: plan = แผนคอนเทนต์ (ช่องโพสต์/เป้ารายเดือน → ไม่มีใช้จำนวนที่นัดไว้วันนี้) · items = จำนวนรายการวันนี้ · ว่าง = ตั้งเอง */
  tgt?: "plan" | "items";
  /** ปิดคำให้กำลังใจ (ค่าเริ่ม = โชว์ในหน้าตาใหม่) */
  noCheer?: boolean;
  cheer?: TvGoalCheer;
  /** โชว์ "ครบเป้า N วันติด" */
  streak?: boolean;
  /** ตัวกรองแบรนด์ (id) / แพลตฟอร์ม · ว่าง = ทั้งหมด */
  brands?: string[];
  plats?: string[];
  /** แท่งย่อยแยกตาม */
  split?: "brand" | "platform";
  /** สีแท่ง/วง และสีราง (#rrggbb) · ว่าง = ตามธีมจอ */
  fill?: string;
  track?: string;
};
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined);
const strList = (v: unknown, max: number, len = 60): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((x): x is string => typeof x === "string" && x !== "" && x.length <= len))].slice(0, max);
  return out.length ? out : undefined;
};
function cleanCheer(v: unknown): TvGoalCheer | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: TvGoalCheer = {};
  for (const k of ["z", "zEn", "s", "sEn", "h", "hEn", "f", "fEn"] as (keyof TvGoalCheer)[]) {
    const s = typeof o[k] === "string" ? (o[k] as string).trim().slice(0, 80) : "";
    if (s) out[k] = s;
  }
  return Object.keys(out).length ? out : undefined;
}
/** อ่าน gx แบบปลอดภัย (ช่องแปลกตัดทิ้ง · ว่างทั้งหมด = undefined → layout เก่าเหมือนเดิมทุกไบต์) */
export function cleanGoalX(v: unknown): TvGoalX | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const g: TvGoalX = {};
  if (o.kind === "posts" || o.kind === "tasks") g.kind = o.kind;
  if (o.tgt === "plan" || o.tgt === "items") g.tgt = o.tgt;
  if (o.noCheer === true) g.noCheer = true;
  const ch = cleanCheer(o.cheer); if (ch) g.cheer = ch;
  if (o.streak === true) g.streak = true;
  const b = strList(o.brands, 20); if (b) g.brands = b;
  const p = strList(o.plats, 10, 30); if (p) g.plats = p;
  if (o.split === "brand" || o.split === "platform") g.split = o.split;
  const f = hex(o.fill); if (f) g.fill = f;
  const t = hex(o.track); if (t) g.track = t;
  return Object.keys(g).length ? g : undefined;
}

// ── ข้อมูลจากเซิร์ฟเวอร์ (TvFeed.goal) ──
/** 1 รายการวันนี้: โพสต์ 1 แพลตฟอร์ม หรือ งาน 1 ใบ · b = brand id · at = เวลา HH:mm (เวลาไทย) */
export type TvGoalItem = { id: string; t: string; p?: string | null; b?: string | null; done: boolean; at?: string | null };
/** ประวัติรายวัน (ทำ "ครบเป้า N วันติด") — n = ทำได้ (ใบ/โพสต์) · q = ชิ้น · t = ที่วางแผน/ครบกำหนดวันนั้น */
export type TvGoalHist = { d: string; n: number; q?: number; t?: number; b?: string | null; p?: string | null };
/** แผนคอนเทนต์: ช่องโพสต์ประจำ (wd = 0 จันทร์ … 6 อาทิตย์ แบบ content_plan_slots) + เป้ารายเดือน */
export type TvGoalPlan = { slots: { wd: number; p: string | null; b: string | null }[]; targets: { b: string | null; p: string | null; m: number }[] };
export type TvGoalFeed = {
  /** วันที่ (เวลาไทย) ของข้อมูลชุดนี้ */
  day: string;
  posts?: TvGoalItem[];
  tasks?: TvGoalItem[];
  plan?: TvGoalPlan;
  /** แบรนด์ให้เลือกกรอง (id → ชื่อ) */
  brands?: { id: string; name: string }[];
  /** key = "posts" | "tasks" | TvGoalKey ของยอดผลิต */
  hist?: Record<string, TvGoalHist[]>;
};
export const TV_GOAL_HIST_DAYS = 31;

// ── วันเวลาไทย ──
const BKK = 7 * 3600_000;
/** วันที่เวลาไทย YYYY-MM-DD — ใช้ตัวกลางของ lib/tv-rows (ไม่ทำตัวที่ 2) */
export { bkkYmd };
/** เที่ยงวันเวลาไทยของวันนั้น (เป็น Date) — ใช้หาวันในสัปดาห์โดยไม่ตกกับดัก timezone */
export const ymdNoonUtc = (ymd: string): Date => { const [y, m, d] = ymd.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 5)); };
export const ymdShift = (ymd: string, days: number): string => { const t = ymdNoonUtc(ymd); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); };
/** 0 = อาทิตย์ (แบบ goalByDow) */
export const ymdDow = (ymd: string): number => ymdNoonUtc(ymd).getUTCDay();
/** เริ่ม–จบวัน (เวลาไทย) เป็น ISO UTC */
export function bkkDayRange(ymd: string): { from: string; to: string } {
  const [y, m, d] = ymd.split("-").map(Number);
  const s = Date.UTC(y, m - 1, d) - BKK;
  return { from: new Date(s).toISOString(), to: new Date(s + 86_400_000).toISOString() };
}
const daysInMonth = (ymd: string) => { const [y, m] = ymd.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

// ── ตัวกรอง + รวม ──
type Filt = Pick<TvGoalX, "brands" | "plats">;
const passB = (f: Filt | undefined, b: string | null | undefined) => !f?.brands?.length || (!!b && f.brands.includes(b));
const passP = (f: Filt | undefined, p: string | null | undefined) => !f?.plats?.length || (!!p && f.plats.includes(p));
export const filterGoalItems = (items: TvGoalItem[], f: Filt | undefined): TvGoalItem[] => items.filter((i) => passB(f, i.b) && passP(f, i.p));

/** เป้าจากแผนคอนเทนต์ของวันนั้น: ช่องโพสต์ประจำของวันในสัปดาห์ (ต่อแพลตฟอร์ม) → ไม่มี = เป้ารายเดือน ÷ จำนวนวันในเดือน · ไม่มีแผนเลย = 0 */
export function planTargetFor(plan: TvGoalPlan | undefined, f: Filt | undefined, ymd: string): number {
  if (!plan) return 0;
  const mon0 = (ymdDow(ymd) + 6) % 7;
  const slots = plan.slots.filter((s) => s.wd === mon0 && passB(f, s.b) && passP(f, s.p)).length;
  if (slots > 0) return slots;
  const monthly = plan.targets.filter((t) => passB(f, t.b) && passP(f, t.p)).reduce((a, t) => a + Math.max(0, t.m), 0);
  return monthly > 0 ? Math.max(1, Math.round(monthly / daysInMonth(ymd))) : 0;
}

/** เป้าที่ตั้งเอง (null = ไม่ได้ตั้ง) · แยกวัน 0 = วันหยุด */
function manualTarget(w: Pick<TvWidget, "goalTarget" | "goalByDow">, ymd: string, legacyDefault: boolean): number | null {
  if (w.goalByDow?.length === 7) return Math.max(0, w.goalByDow[ymdDow(ymd)] ?? 0);
  if (w.goalTarget != null) return w.goalTarget;
  return legacyDefault ? 100 : null;
}

/** เป้าของวันนั้น · plannedCount = จำนวนที่นัด/ครบกำหนดวันนั้น
 *  คืน null = ยังไม่มีเป้า (โชว์คำแนะนำให้ตั้ง) · 0 = วันหยุด */
export function goalTargetX(w: Pick<TvWidget, "goalTarget" | "goalByDow" | "gx">, feed: TvGoalFeed | null | undefined, ymd: string, plannedCount: number): number | null {
  const gx = w.gx;
  const manual = manualTarget(w, ymd, !gx?.kind);
  if (manual === 0) return 0;   // ตั้งวันหยุดเอง = หยุดจริง ไม่เอาแผนมาทับ
  if (gx?.kind && gx.tgt === "plan") {
    const p = gx.kind === "posts" ? planTargetFor(feed?.plan, gx, ymd) : 0;
    if (p > 0) return p;
    if (plannedCount > 0) return plannedCount;
  } else if (gx?.kind && gx.tgt === "items") {
    if (plannedCount > 0) return plannedCount;
  }
  return manual;
}

export type TvGoalGroup = { key: string; label: string; color: string | null; done: number; total: number };
/** แท่งย่อยแยกแบรนด์/แพลตฟอร์ม (เรียงทำได้มากก่อน) */
export function goalGroups(items: TvGoalItem[], by: "brand" | "platform", brands?: { id: string; name: string }[]): TvGoalGroup[] {
  const m = new Map<string, TvGoalGroup>();
  for (const i of items) {
    const key = (by === "brand" ? i.b : i.p) ?? "-";
    const g = m.get(key) ?? {
      key,
      label: by === "brand" ? brands?.find((b) => b.id === key)?.name ?? (key === "-" ? "ไม่ระบุแบรนด์" : "แบรนด์") : key === "-" ? "อื่น ๆ" : platformLabel(key),
      color: by === "platform" && key !== "-" ? platformColor(key) : null, done: 0, total: 0,
    };
    g.total++; if (i.done) g.done++;
    m.set(key, g);
  }
  return [...m.values()].sort((a, b) => b.done - a.done || b.total - a.total || a.label.localeCompare(b.label));
}

/** ยอดของวันที่ผ่านมาจากประวัติ (ตามตัวกรอง) */
function histOf(hist: TvGoalHist[], ymd: string, f: Filt | undefined, field: "n" | "q"): { v: number; t: number } {
  let v = 0, t = 0;
  for (const h of hist) if (h.d === ymd && passB(f, h.b) && passP(f, h.p)) { v += field === "q" ? h.q ?? 0 : h.n; t += h.t ?? 0; }
  return { v, t };
}

/** "ครบเป้า N วันติด" — นับย้อนจากเมื่อวาน (วันหยุด/ไม่มีเป้า = ข้าม ไม่ตัดสาย) + วันนี้ถ้าครบแล้ว
 *  histKey = "posts" | "tasks" | คีย์ยอดผลิต (หลายยอดรวมกัน) · คืน null = ไม่มีประวัติให้นับ */
export function goalStreak(w: Pick<TvWidget, "goalTarget" | "goalByDow" | "gx">, feed: TvGoalFeed | null | undefined, histKeys: string[], field: "n" | "q", today: string, doneToday: boolean): number | null {
  const lists = histKeys.map((k) => feed?.hist?.[k]).filter((x): x is TvGoalHist[] => !!x);
  if (!lists.length) return null;
  let streak = 0;
  for (let i = 1; i <= TV_GOAL_HIST_DAYS; i++) {
    const d = ymdShift(today, -i);
    let v = 0, t = 0;
    for (const l of lists) { const r = histOf(l, d, w.gx, field); v += r.v; t += r.t; }
    const target = goalTargetX(w, feed, d, t);
    if (target == null || target <= 0) continue;
    if (v >= target) streak++; else break;
  }
  return streak + (doneToday ? 1 : 0);
}

// ── สถานะกล่องแบบมีรายการ ──
export type TvGoalStateX = {
  value: number | null; target: number; unit: string; pct: number;
  pace: number | null; shouldBe: number | null; behind: boolean; done: boolean; holiday: boolean;
  /** ยังไม่มีเป้า (ไม่ได้ตั้ง + ไม่มีแผน) → กล่องขึ้นคำแนะนำ */
  noTarget: boolean;
  /** รายการวันนี้ (ตามตัวกรอง) · null = กล่องยอดผลิต (ไม่มีรายการ) */
  items: TvGoalItem[] | null;
  groups: TvGoalGroup[];
  streak: number | null;
};

/** วาดด้วยหน้าตาใหม่ 9 แบบไหม (ค่าเดิม bar/ring/big = GoalBody เดิม ไม่แตะ) */
export function goalLookOf(w: Pick<TvWidget, "goalStyle" | "gx">): TvGoalLook | null {
  if (isGoalLook(w.goalStyle)) return w.goalStyle;
  // กล่องโพสต์/งาน ไม่มีแบบเดิม (bar/ring/big นับยอดผลิต) → วงแหวน + รายการ
  if (w.gx?.kind) return "ring_list";
  return null;
}
