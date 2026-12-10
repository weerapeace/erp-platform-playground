/**
 * แถบเลือกแอปด้านบนของเชลล์หลัก (components/app-bar) — กฎล้วน ไม่มี React · เทสต์ lib/__tests__/app-bar.test.ts
 *
 * เจ้าของเลือก 2026-12-10 (แบบ B+D + ข้อเสนอ 1-4):
 *   - แถบโชว์ "แอปที่ปักหมุด" (ต่อคน) · ยังไม่เคยตั้ง = ทุกแอปที่เข้าได้ ตามลำดับที่แอดมินตั้ง (เหมือนเดิม)
 *   - แอปที่เปิดอยู่แต่ไม่ได้ปัก → โผล่ท้ายแถบชั่วคราว
 *   - ไอคอนเส้นมีสีจากระบบไอคอนกลางเสมอ (ไม่ใช้อีโมจิ/รูป 3D ในแถบนี้)
 * ค่าที่จำ = user_ui_prefs key "app_bar" = { pins: string[] | null } (null = ค่าเริ่มต้น)
 */

export const APP_BAR_PREF_KEY = "app_bar";

export type AppBarPrefs = { pins: string[] | null };
export const DEFAULT_APP_BAR_PREFS: AppBarPrefs = { pins: null };

/** ไอคอนเส้น + สี ค่าเริ่มต้นของแอปหลัก (แอดมินตั้งไอคอนแบบ "i:" ที่ตั้งค่าแอปเองได้ = ใช้ของแอดมินแทน) */
export const APP_DEFAULT_LINE_ICON: Record<string, string> = {
  home: "i:home#5f5e5a",
  tasks: "i:checklist#534ab7",
  master: "i:database#185fa5",
  purchasing: "i:shopping-cart#0f6e56",
  inventory: "i:building-warehouse#854f0b",
  production: "i:building-factory#993c1d",
  dispatch: "i:tool#993c1d",
  qc: "i:shield-check#3b6d11",
  sales: "i:receipt#d85a30",
  design: "i:palette#993556",
  marketplace: "i:building-store#185fa5",
  marketing: "i:speakerphone#d4537e",
  "china-pay": "i:currency-yuan#a32d2d",
  cashflow: "i:chart-line#3b6d11",
  payroll: "i:users#0f6e56",
  misc: "i:apps#5f5e5a",
  subscriptions: "i:credit-card#534ab7",
  "loan-od": "i:building-bank#854f0b",
  settings: "i:settings#5f5e5a",
};
export const APP_FALLBACK_LINE_ICON = "i:apps#64748b";

/** ไอคอนที่แถบใช้: ค่าไอคอนกลางที่แอดมินตั้ง (i:/c:/a:) → ค่าเริ่มต้นตามแอป → ไอคอนกลาง */
export function appBarIcon(app: { key: string; icon?: string | null }): string {
  const v = (app.icon ?? "").trim();
  if (/^(i|c|a):/.test(v)) return v;
  return APP_DEFAULT_LINE_ICON[app.key] ?? APP_FALLBACK_LINE_ICON;
}

/** ชื่อแอปตามภาษา (ว่าง = ใช้ไทย) */
export function appBarLabel(app: { label: string; label_en?: string | null }, lang: "th" | "en"): string {
  return lang === "en" && app.label_en?.trim() ? app.label_en.trim() : app.label;
}

/** ตรวจ/ล้างค่าที่อ่านมา — ผิดรูป = null (ใช้ค่าเริ่มต้น) */
export function cleanAppBarPrefs(raw: unknown): AppBarPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const p = (raw as { pins?: unknown }).pins;
  if (p === null || p === undefined) return { pins: null };
  if (!Array.isArray(p)) return null;
  const seen = new Set<string>();
  const pins = p.filter((x): x is string => typeof x === "string" && !!x && !seen.has(x) && !!seen.add(x));
  return { pins };
}

/** แอปบนแถบ: ที่ปักไว้ (เฉพาะที่ยังเข้าได้ ตามลำดับที่ผู้ใช้เรียง) + แอปที่เปิดอยู่แต่ไม่ได้ปัก (ชั่วคราว) */
export function barApps<T extends { key: string }>(apps: T[], prefs: AppBarPrefs, activeKey: string | null): { pinned: T[]; temp: T | null } {
  const byKey = new Map(apps.map((a) => [a.key, a]));
  const pinned = prefs.pins === null ? apps.slice() : prefs.pins.map((k) => byKey.get(k)).filter((a): a is T => !!a);
  const temp = activeKey && !pinned.some((a) => a.key === activeKey) ? byKey.get(activeKey) ?? null : null;
  return { pinned, temp };
}

/** รายการปักที่ใช้จริง (null → ทุกแอปตามลำดับแอดมิน) */
export function effectivePins(apps: { key: string }[], prefs: AppBarPrefs): string[] {
  const keys = new Set(apps.map((a) => a.key));
  return prefs.pins === null ? apps.map((a) => a.key) : prefs.pins.filter((k) => keys.has(k));
}

export function isPinned(apps: { key: string }[], prefs: AppBarPrefs, key: string): boolean {
  return effectivePins(apps, prefs).includes(key);
}

/** ปัก/เอาออก — ปักใหม่ต่อท้าย · คงแอปที่ไม่มีสิทธิ์ตอนนี้ไว้ในค่า (ได้สิทธิ์คืนจะกลับมาที่เดิม) */
export function togglePin(apps: { key: string }[], prefs: AppBarPrefs, key: string): AppBarPrefs {
  const base = prefs.pins === null ? apps.map((a) => a.key) : prefs.pins.slice();
  return { pins: base.includes(key) ? base.filter((k) => k !== key) : [...base, key] };
}

/** เรียงลำดับแอปที่ปัก (from/to = ตำแหน่งในรายการที่ใช้จริง) */
export function movePin(apps: { key: string }[], prefs: AppBarPrefs, from: number, to: number): AppBarPrefs {
  const eff = effectivePins(apps, prefs);
  if (from < 0 || from >= eff.length || to < 0 || to >= eff.length || from === to) return prefs;
  const next = eff.slice();
  const [m] = next.splice(from, 1);
  next.splice(to, 0, m);
  // แอปที่ปักไว้แต่ตอนนี้ไม่มีสิทธิ์ → เก็บต่อท้าย ไม่หาย
  const hidden = prefs.pins === null ? [] : prefs.pins.filter((k) => !eff.includes(k));
  return { pins: [...next, ...hidden] };
}

/** ค้นแอปจากชื่อไทย/อังกฤษ/รหัส (ไม่สนตัวพิมพ์ · ช่องว่างหลายคำ = ต้องเจอทุกคำ) */
export function filterApps<T extends { key: string; label: string; label_en?: string | null }>(apps: T[], q: string): T[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return apps;
  return apps.filter((a) => {
    const hay = `${a.label} ${a.label_en ?? ""} ${a.key}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
