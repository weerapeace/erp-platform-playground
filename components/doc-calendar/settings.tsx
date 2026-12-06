"use client";

/**
 * ⚙️ ตั้งค่าปฏิทินกลาง (ของกลาง · คู่กับ DocCalendar) — จำ "ต่อคน ต่อปฏิทิน" (user_ui_prefs key `cal:<settingsKey>`)
 *
 * ใช้: <DocCalendar settingsKey="tasks-wip" ... /> → มีปุ่มเฟือง "ตั้งค่า" ในแถบเดือนเอง
 *   • ขนาด: ความสูงช่องวัน (หรือสูงตามจำนวนงาน) · ตัวหนังสือ · รูปในป้าย · ระยะห่าง · มุมโค้ง
 *   • สี: วันนี้ · วันหยุด · เสาร์-อาทิตย์ · พื้นช่อง · ช่องเดือนอื่น จาง/ซ่อน · เส้นตาราง · เงา
 *   • ป้ายงาน: แถบซ้าย/พื้นอ่อน/พื้นเต็ม/จุด · ป้ายแสดงอะไร · บรรทัดเสริม (คนทำ/แบรนด์/สถานะ — จาก doc.meta) · สีตาม (doc.colors)
 *   • มุมมอง: เดือน / สัปดาห์ / รายการ · เริ่มสัปดาห์ · เสาร์-อาทิตย์ · งานต่อช่อง · วันหยุด · ซ่อนบางสถานะ/แบรนด์ (doc.meta)
 *   • ชุดสำเร็จรูป 1 คลิก + ชุดของฉัน (ตั้งชื่อ/ลบได้) · แอดมินตั้ง "ค่าเริ่มต้นของทีม" (ui_config admin_cal_team_<key>) — คนที่ยังไม่แต่งเองเห็นแบบนั้น
 *   • settingsExtras = สวิตช์เฉพาะหน้า (เช่น กระดาน WIP: ช่องเลยกำหนดก่อนหน้า) — หน้าแม่อ่านค่าด้วย useCalSettings(key) ตัวเดียวกัน
 * มีปุ่ม "คืนค่าเริ่มต้น" (กลับไปใช้ค่าของทีม)
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { thaiHolidays } from "@/lib/thai-holidays";

export type CalLabelMode = "code_image" | "title" | "code";
export type CalColorBy = "default" | "status" | "brand" | "person" | "urgency";
export type CalChip = "bar" | "soft" | "solid" | "dot";
export type CalChipSub = "" | "person" | "brand" | "status";
export type CalGrid = "none" | "thin" | "strong";
export type CalView = "month" | "week" | "agenda";
export type CalLook = {
  label: CalLabelMode; colorBy: CalColorBy; weekStart: 0 | 1; showWeekend: boolean;
  /** งานต่อช่องวัน (0 = ใช้ค่าของหน้านั้น) */
  rows: number; showHolidays: boolean;
  cellH: number; autoH: boolean; fontSize: number; imgSize: number; gap: number; radius: number;
  chip: CalChip; chipSub: CalChipSub; grid: CalGrid; shadow: boolean;
  cToday: string; cHoliday: string; cWeekend: string; cCell: string; otherMonth: "fade" | "hide";
  view: CalView;
};
export type CalPreset = { name: string; v: Partial<CalLook> };
export type CalSettings = CalLook & {
  extras: Record<string, boolean>;
  /** ซ่อนบนปฏิทิน (ค่าใน doc.meta.status / doc.meta.brand) */
  hide: { status: string[]; brand: string[] };
  presets: CalPreset[];
  /** ผู้ใช้แต่งเองแล้ว (false = ใช้ค่าเริ่มต้นของทีม) */
  custom: boolean;
};
export type CalExtra = { key: string; label: string; def: boolean };

const LOOK_DEFAULTS: CalLook = {
  label: "code_image", colorBy: "default", weekStart: 0, showWeekend: true, rows: 0, showHolidays: true,
  cellH: 54, autoH: false, fontSize: 11, imgSize: 14, gap: 2, radius: 6,
  chip: "bar", chipSub: "", grid: "none", shadow: false,
  cToday: "#6366f1", cHoliday: "#fff1f2", cWeekend: "#f8fafc", cCell: "#f8fafc", otherMonth: "fade",
  view: "month",
};
export const CAL_DEFAULTS: CalSettings = { ...LOOK_DEFAULTS, extras: {}, hide: { status: [], brand: [] }, presets: [], custom: false };
export const CAL_COLOR_LABELS: Record<CalColorBy, string> = { default: "ค่าของหน้า", status: "สถานะ", brand: "แบรนด์", person: "คนทำ", urgency: "ความด่วน" };
/** ชุดสำเร็จรูป 1 คลิก */
export const CAL_PRESETS: CalPreset[] = [
  { name: "ขาวเรียบ", v: { cellH: 54, fontSize: 11, imgSize: 14, gap: 2, radius: 6, chip: "bar", grid: "none", shadow: false, cToday: "#6366f1", cHoliday: "#fff1f2", cWeekend: "#f8fafc", cCell: "#f8fafc" } },
  { name: "พาสเทล", v: { cellH: 64, fontSize: 12, imgSize: 14, gap: 5, radius: 12, chip: "soft", grid: "none", shadow: false, cToday: "#d4537e", cHoliday: "#fbeaf0", cWeekend: "#eef6f3", cCell: "#fbfaf7" } },
  { name: "ตัดชัด", v: { cellH: 60, fontSize: 12, imgSize: 0, gap: 0, radius: 0, chip: "solid", grid: "strong", shadow: false, cToday: "#111827", cHoliday: "#fcebeb", cWeekend: "#f1efe8", cCell: "#ffffff" } },
  { name: "แน่นจุเยอะ", v: { cellH: 40, fontSize: 10, imgSize: 0, gap: 1, radius: 3, chip: "dot", grid: "thin", shadow: false, cToday: "#0f6e56", cHoliday: "#fde8ec", cWeekend: "#f6f7fb", cCell: "#ffffff" } },
];

const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, min: number, max: number, def: number) => (typeof v === "number" && v >= min && v <= max ? Math.round(v) : def);
const pick = <T extends string>(v: unknown, opts: readonly T[], def: T): T => (opts.includes(v as T) ? (v as T) : def);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 100) : []);

function cleanLook(o: Record<string, unknown>, base: CalLook): CalLook {
  const col = (k: keyof CalLook) => (typeof o[k] === "string" && HEX.test(o[k] as string) ? (o[k] as string) : (base[k] as string));
  return {
    label: pick(o.label, ["code_image", "title", "code"] as const, base.label),
    colorBy: pick(o.colorBy, ["default", "status", "brand", "person", "urgency"] as const, base.colorBy),
    weekStart: o.weekStart === 1 ? 1 : o.weekStart === 0 ? 0 : base.weekStart,
    showWeekend: typeof o.showWeekend === "boolean" ? o.showWeekend : base.showWeekend,
    rows: num(o.rows, 0, 8, base.rows),
    showHolidays: typeof o.showHolidays === "boolean" ? o.showHolidays : base.showHolidays,
    cellH: num(o.cellH, 30, 140, base.cellH),
    autoH: typeof o.autoH === "boolean" ? o.autoH : base.autoH,
    fontSize: num(o.fontSize, 9, 15, base.fontSize),
    imgSize: num(o.imgSize, 0, 28, base.imgSize),
    gap: num(o.gap, 0, 10, base.gap),
    radius: num(o.radius, 0, 16, base.radius),
    chip: pick(o.chip, ["bar", "soft", "solid", "dot"] as const, base.chip),
    chipSub: pick(o.chipSub, ["", "person", "brand", "status"] as const, base.chipSub),
    grid: pick(o.grid, ["none", "thin", "strong"] as const, base.grid),
    shadow: typeof o.shadow === "boolean" ? o.shadow : base.shadow,
    cToday: col("cToday"), cHoliday: col("cHoliday"), cWeekend: col("cWeekend"), cCell: col("cCell"),
    otherMonth: pick(o.otherMonth, ["fade", "hide"] as const, base.otherMonth),
    view: pick(o.view, ["month", "week", "agenda"] as const, base.view),
  };
}
export function cleanCalSettings(raw: unknown): CalSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const ex: Record<string, boolean> = {};
  if (o.extras && typeof o.extras === "object") for (const [k, v] of Object.entries(o.extras as Record<string, unknown>)) if (typeof v === "boolean") ex[k] = v;
  const h = (o.hide && typeof o.hide === "object" ? o.hide : {}) as Record<string, unknown>;
  const presets: CalPreset[] = Array.isArray(o.presets)
    ? (o.presets as unknown[]).flatMap((p) => (p && typeof p === "object" && typeof (p as CalPreset).name === "string" && (p as CalPreset).v && typeof (p as CalPreset).v === "object"
      ? [{ name: (p as CalPreset).name.slice(0, 40), v: cleanLook((p as CalPreset).v as Record<string, unknown>, LOOK_DEFAULTS) }] : [])).slice(0, 12)
    : [];
  // ค่าที่บันทึกก่อนมีช่อง custom (รุ่นแรก) = ผู้ใช้แต่งเองแล้ว
  const custom = typeof o.custom === "boolean" ? o.custom : true;
  return { ...cleanLook(o, LOOK_DEFAULTS), extras: ex, hide: { status: strs(h.status), brand: strs(h.brand) }, presets, custom };
}

const teamCache = new Map<string, Partial<CalLook> | null>();
const teamKeyOf = (k: string) => `admin_cal_team_${k}`;
/** ค่าเริ่มต้นของทีม (แอดมินตั้ง) — ไม่มี = null */
function useTeamLook(settingsKey: string | undefined): Partial<CalLook> | null {
  const [v, setV] = useState<Partial<CalLook> | null>(() => (settingsKey ? teamCache.get(settingsKey) ?? null : null));
  useEffect(() => {
    if (!settingsKey) return;
    if (teamCache.has(settingsKey)) { setV(teamCache.get(settingsKey) ?? null); return; }
    let cancel = false;
    apiFetch(`/api/ui-config?key=${encodeURIComponent(teamKeyOf(settingsKey))}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { value?: Record<string, unknown> } | null) => {
        const val = j?.value && Object.keys(j.value).length ? cleanLook(j.value, LOOK_DEFAULTS) : null;
        teamCache.set(settingsKey, val);
        if (!cancel) setV(val);
      })
      .catch(() => { /* ไม่มีค่าทีม = ค่าเริ่มต้นระบบ */ });
    return () => { cancel = true; };
  }, [settingsKey]);
  return v;
}
/** แอดมินบันทึกหน้าตาปัจจุบันเป็นค่าเริ่มต้นของทีม */
export async function saveTeamLook(settingsKey: string, look: CalLook): Promise<boolean> {
  const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: teamKeyOf(settingsKey), value: look }) });
  if (r.ok) teamCache.set(settingsKey, look);
  return r.ok;
}
export const lookOf = (s: CalSettings): CalLook => {
  const out = {} as Record<string, unknown>;
  for (const k of Object.keys(LOOK_DEFAULTS)) out[k] = s[k as keyof CalLook];
  return out as CalLook;
};

/** อ่าน/ตั้งค่าปฏิทิน (หลายตัวในหน้าเดียวกันที่ใช้ key เดียวกันเปลี่ยนตามกันทันที) · ยังไม่แต่งเอง = ค่าของทีม */
export function useCalSettings(settingsKey: string | undefined): [CalSettings, (v: CalSettings) => void, { team: Partial<CalLook> | null }] {
  const [saved, setSaved] = useUserPref<CalSettings>(`cal:${settingsKey ?? "_none"}`, CAL_DEFAULTS, cleanCalSettings);
  const team = useTeamLook(settingsKey);
  const eff: CalSettings = !saved.custom && team ? { ...saved, ...team } : saved;
  return [eff, setSaved, { team }];
}
export const calExtra = (s: CalSettings, ex: CalExtra) => s.extras[ex.key] ?? ex.def;

const holCache = new Map<string, Record<string, string>>();
/** วันหยุดของช่วงวัน: วันหยุดราชการ (lib/thai-holidays) + วันหยุดบริษัท (ตารางเงินเดือน · อ่านอย่างเดียว) */
export function useCalHolidays(from: string, to: string, enabled: boolean): Record<string, string> {
  const key = `${from}|${to}`;
  const pub: Record<string, string> = {};
  if (enabled) for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) for (const [d, n] of Object.entries(thaiHolidays(y))) if (d >= from && d <= to) pub[d] = n;
  const [company, setCompany] = useState<Record<string, string>>(() => holCache.get(key) ?? {});
  useEffect(() => {
    if (!enabled) return;
    const hit = holCache.get(key);
    if (hit) { setCompany(hit); return; }
    let cancel = false;
    apiFetch(`/api/calendar-holidays?from=${from}&to=${to}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: { date: string; name: string }[] } | null) => {
        if (cancel || !j?.data) return;
        const m: Record<string, string> = {};
        for (const r of j.data) m[r.date] = r.name;
        holCache.set(key, m);
        setCompany(m);
      })
      .catch(() => { /* ไม่มีวันหยุดบริษัทก็ยังโชว์วันหยุดราชการ */ });
    return () => { cancel = true; };
  }, [key, from, to, enabled]);
  return enabled ? { ...pub, ...company } : {};
}

