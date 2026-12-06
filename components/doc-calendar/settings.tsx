"use client";

/**
 * ⚙️ ตั้งค่าปฏิทินกลาง (ของกลาง · คู่กับ DocCalendar) — จำ "ต่อคน ต่อปฏิทิน" (user_ui_prefs key `cal:<settingsKey>`)
 *
 * ใช้: <DocCalendar settingsKey="tasks-wip" ... /> → มีปุ่มเฟือง "ตั้งค่าปฏิทิน" ในแถบเดือนเอง
 *   • ป้ายแสดง: รหัส+รูป / ชื่อ / รหัสอย่างเดียว · สีป้ายตาม: สถานะ/แบรนด์/คน/ความด่วน (เฉพาะที่หน้านั้นส่ง doc.colors มา)
 *   • เริ่มสัปดาห์ อา/จ · โชว์เสาร์-อาทิตย์ · งานต่อช่องวัน · โชว์วันหยุด (ราชการ + วันหยุดบริษัทจากหน้าเงินเดือน · อ่านอย่างเดียว)
 *   • settingsExtras = สวิตช์เฉพาะหน้า (เช่น กระดาน WIP: ช่องเลยกำหนดก่อนหน้า) — หน้าแม่อ่านค่าด้วย useCalSettings(key) ตัวเดียวกัน
 * มีปุ่ม "คืนค่าเริ่มต้น"
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { thaiHolidays } from "@/lib/thai-holidays";

export type CalLabelMode = "code_image" | "title" | "code";
export type CalColorBy = "default" | "status" | "brand" | "person" | "urgency";
export type CalSettings = {
  label: CalLabelMode;
  colorBy: CalColorBy;
  weekStart: 0 | 1;
  showWeekend: boolean;
  /** งานต่อช่องวัน (0 = ใช้ค่าของหน้านั้น) */
  rows: number;
  showHolidays: boolean;
  extras: Record<string, boolean>;
};
export type CalExtra = { key: string; label: string; def: boolean };

export const CAL_DEFAULTS: CalSettings = { label: "code_image", colorBy: "default", weekStart: 0, showWeekend: true, rows: 0, showHolidays: true, extras: {} };
export const CAL_COLOR_LABELS: Record<CalColorBy, string> = { default: "ค่าของหน้า", status: "สถานะ", brand: "แบรนด์", person: "คนทำ", urgency: "ความด่วน" };

export function cleanCalSettings(raw: unknown): CalSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const ex: Record<string, boolean> = {};
  if (o.extras && typeof o.extras === "object") for (const [k, v] of Object.entries(o.extras as Record<string, unknown>)) if (typeof v === "boolean") ex[k] = v;
  return {
    label: o.label === "title" || o.label === "code" ? o.label : "code_image",
    colorBy: (["status", "brand", "person", "urgency"] as const).includes(o.colorBy as never) ? (o.colorBy as CalColorBy) : "default",
    weekStart: o.weekStart === 1 ? 1 : 0,
    showWeekend: o.showWeekend !== false,
    rows: typeof o.rows === "number" && o.rows >= 0 && o.rows <= 8 ? Math.round(o.rows) : 0,
    showHolidays: o.showHolidays !== false,
    extras: ex,
  };
}

/** อ่าน/ตั้งค่าปฏิทิน (หลายตัวในหน้าเดียวกันที่ใช้ key เดียวกันเปลี่ยนตามกันทันที) */
export function useCalSettings(settingsKey: string | undefined): [CalSettings, (v: CalSettings) => void] {
  return useUserPref<CalSettings>(`cal:${settingsKey ?? "_none"}`, CAL_DEFAULTS, cleanCalSettings);
}
export const calExtra = (s: CalSettings, ex: CalExtra) => s.extras[ex.key] ?? ex.def;

const holCache = new Map<string, Record<string, string>>();
/** วันหยุดของช่วงวัน: วันหยุดราชการ (lib/thai-holidays) + วันหยุดบริษัท (ตารางเงินเดือน · อ่านอย่างเดียว) */
export function useCalHolidays(from: string, to: string, enabled: boolean): Record<string, string> {
  const key = `${from}|${to}`;
  const pub = (() => {
    const out: Record<string, string> = {};
    if (!enabled) return out;
    for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) for (const [d, n] of Object.entries(thaiHolidays(y))) if (d >= from && d <= to) out[d] = n;
    return out;
  })();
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

/** แผงตั้งค่า (DocCalendar เปิดเองจากปุ่มเฟือง) */
export function CalSettingsPanel({ value, onChange, colorOptions, extras, hasRows }: {
  value: CalSettings;
  onChange: (v: CalSettings) => void;
  /** สีที่หน้านั้นมีให้เลือก (จาก doc.colors) */
  colorOptions: CalColorBy[];
  extras?: CalExtra[];
  /** ปฏิทินนี้มีโหมดรายการต่อช่องวัน (ปรับจำนวนงานต่อช่องได้) */
  hasRows: boolean;
}) {
  const set = (p: Partial<CalSettings>) => onChange({ ...value, ...p });
  const sel = "mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700";
  return (
    <div className="mb-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
      <div className="mb-2 flex items-center gap-2">
        <span className="font-semibold text-slate-700">ตั้งค่าปฏิทิน</span>
        <span className="text-[11px] text-slate-400">จำต่อคน</span>
        <button type="button" onClick={() => onChange({ ...CAL_DEFAULTS })} className="ml-auto rounded px-2 py-0.5 text-[11px] text-violet-600 hover:bg-violet-50">คืนค่าเริ่มต้น</button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label>ป้ายในช่องวันแสดง
          <select value={value.label} onChange={(e) => set({ label: e.target.value as CalLabelMode })} className={sel}>
            <option value="code_image">รหัส + รูป</option><option value="title">ชื่อ</option><option value="code">รหัสอย่างเดียว</option>
          </select></label>
        <label>สีป้ายตาม
          <select value={value.colorBy} onChange={(e) => set({ colorBy: e.target.value as CalColorBy })} className={sel}>
            {(["default", ...colorOptions] as CalColorBy[]).map((c) => <option key={c} value={c}>{CAL_COLOR_LABELS[c]}</option>)}
          </select></label>
        <label>เริ่มสัปดาห์
          <select value={value.weekStart} onChange={(e) => set({ weekStart: e.target.value === "1" ? 1 : 0 })} className={sel}>
            <option value={0}>อาทิตย์</option><option value={1}>จันทร์</option>
          </select></label>
        {hasRows && <label>งานต่อช่องวัน <b className="text-slate-700">{value.rows || "ค่าเดิม"}</b>
          <input type="range" min={0} max={6} step={1} value={value.rows} onChange={(e) => set({ rows: Number(e.target.value) })} className="mt-1.5 w-full" /></label>}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.showWeekend} onChange={(e) => set({ showWeekend: e.target.checked })} />โชว์เสาร์-อาทิตย์</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.showHolidays} onChange={(e) => set({ showHolidays: e.target.checked })} />โชว์วันหยุด (ราชการ + บริษัท)</label>
        {(extras ?? []).map((ex) => (
          <label key={ex.key} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={calExtra(value, ex)} onChange={(e) => set({ extras: { ...value.extras, [ex.key]: e.target.checked } })} />{ex.label}</label>
        ))}
      </div>
    </div>
  );
}
