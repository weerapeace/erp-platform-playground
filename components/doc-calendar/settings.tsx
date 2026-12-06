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
import { useEffect, useState, type ReactNode } from "react";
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

/* ───────────── แผงตั้งค่า (DocCalendar เปิดเองจากปุ่มเฟือง) ───────────── */
type Tab = "look" | "chip" | "view" | "preset";
export function CalSettingsPanel({ value, onChange, colorOptions, extras, hasRows, filterValues, isAdmin, onSaveTeam, teamSet }: {
  value: CalSettings;
  onChange: (v: CalSettings) => void;
  /** สีที่หน้านั้นมีให้เลือก (จาก doc.colors) */
  colorOptions: CalColorBy[];
  extras?: CalExtra[];
  /** ปฏิทินนี้มีโหมดรายการต่อช่องวัน (ปรับจำนวนงานต่อช่องได้) */
  hasRows: boolean;
  /** ค่าที่ซ่อนได้ (จาก doc.meta) */
  filterValues: { status: string[]; brand: string[] };
  isAdmin: boolean;
  onSaveTeam?: () => Promise<boolean>;
  teamSet: boolean;
}) {
  const [tab, setTab] = useState<Tab>("look");
  const [presetName, setPresetName] = useState("");
  const [teamMsg, setTeamMsg] = useState<string | null>(null);
  const set = (p: Partial<CalSettings>) => onChange({ ...value, ...p, custom: true });
  const sel = "mt-0.5 h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700";
  const seg = (on: boolean) => `h-7 rounded-md border px-2 text-[11px] ${on ? "border-violet-300 bg-violet-50 font-medium text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const slider = (label: string, k: "cellH" | "fontSize" | "imgSize" | "gap" | "radius", min: number, max: number, unit = "px", extra?: ReactNode) => (
    <label className="block">{label} <b className="text-slate-700">{value[k]}{unit}</b>{extra}
      <input type="range" min={min} max={max} step={1} value={value[k]} onChange={(e) => set({ [k]: Number(e.target.value) } as Partial<CalSettings>)} className="mt-1 w-full" /></label>
  );
  const color = (label: string, k: "cToday" | "cHoliday" | "cWeekend" | "cCell") => (
    <label className="flex items-center gap-1.5"><input type="color" value={value[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<CalSettings>)} className="h-7 w-8 cursor-pointer rounded border border-slate-200 p-0" />{label}</label>
  );
  const toggleHide = (kind: "status" | "brand", v: string) => {
    const cur = value.hide[kind];
    set({ hide: { ...value.hide, [kind]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } });
  };
  const tabs: [Tab, string][] = [["look", "ขนาด & สี"], ["chip", "ป้ายงาน"], ["view", "มุมมอง & กรอง"], ["preset", "ชุดสำเร็จรูป"]];
  return (
    <div className="mb-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 font-semibold text-slate-700">ตั้งค่าปฏิทิน</span>
        {tabs.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={seg(tab === k)}>{l}</button>)}
        <span className="text-[11px] text-slate-400">จำต่อคน{!value.custom && teamSet ? " · ตอนนี้ใช้ค่าของทีม" : ""}</span>
        <button type="button" onClick={() => onChange({ ...CAL_DEFAULTS, presets: value.presets, extras: value.extras, custom: false })} className="ml-auto rounded px-2 py-0.5 text-[11px] text-violet-600 hover:bg-violet-50">คืนค่าเริ่มต้น</button>
      </div>

      {tab === "look" && (<>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-5">
          {slider("ความสูงช่องวัน", "cellH", 30, 140, "px",
            <label className="ml-2 inline-flex items-center gap-1 font-normal"><input type="checkbox" checked={value.autoH} onChange={(e) => set({ autoH: e.target.checked })} />สูงตามงาน</label>)}
          {slider("ตัวหนังสือ", "fontSize", 9, 15)}
          {slider("รูปในป้าย", "imgSize", 0, 28, value.imgSize ? "px" : " (ไม่โชว์)")}
          {slider("ระยะห่างช่อง", "gap", 0, 10)}
          {slider("มุมโค้ง", "radius", 0, 16)}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          {color("กรอบวันนี้", "cToday")}{color("วันหยุด", "cHoliday")}{color("เสาร์-อาทิตย์", "cWeekend")}{color("พื้นช่อง", "cCell")}
          <span className="inline-flex items-center gap-1">เส้นตาราง {(["none", "thin", "strong"] as const).map((g) => <button key={g} type="button" onClick={() => set({ grid: g })} className={seg(value.grid === g)}>{{ none: "ไม่มี", thin: "บาง", strong: "ชัด" }[g]}</button>)}</span>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.shadow} onChange={(e) => set({ shadow: e.target.checked })} />เงาช่อง</label>
          <span className="inline-flex items-center gap-1">วันของเดือนอื่น {(["fade", "hide"] as const).map((g) => <button key={g} type="button" onClick={() => set({ otherMonth: g })} className={seg(value.otherMonth === g)}>{g === "fade" ? "จาง" : "ซ่อน"}</button>)}</span>
        </div>
      </>)}

      {tab === "chip" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div>แบบป้าย<div className="mt-0.5 flex flex-wrap gap-1">{(["bar", "soft", "solid", "dot"] as const).map((c) => <button key={c} type="button" onClick={() => set({ chip: c })} className={seg(value.chip === c)}>{{ bar: "แถบซ้าย", soft: "พื้นอ่อน", solid: "พื้นเต็ม", dot: "จุด" }[c]}</button>)}</div></div>
          <label>ป้ายแสดง
            <select value={value.label} onChange={(e) => set({ label: e.target.value as CalLabelMode })} className={sel}>
              <option value="code_image">รหัส</option><option value="title">ชื่อ</option><option value="code">รหัส (ไม่มีรูป)</option>
            </select></label>
          <label>บรรทัดเสริมท้ายป้าย
            <select value={value.chipSub} onChange={(e) => set({ chipSub: e.target.value as CalChipSub })} className={sel}>
              <option value="">ไม่มี</option><option value="person">คนทำ</option><option value="brand">แบรนด์</option><option value="status">สถานะ</option>
            </select></label>
          <label>สีป้ายตาม
            <select value={value.colorBy} onChange={(e) => set({ colorBy: e.target.value as CalColorBy })} className={sel}>
              {(["default", ...colorOptions] as CalColorBy[]).map((c) => <option key={c} value={c}>{CAL_COLOR_LABELS[c]}</option>)}
            </select></label>
        </div>
      )}

      {tab === "view" && (<>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div>มุมมอง<div className="mt-0.5 flex flex-wrap gap-1">{(["month", "week", "agenda"] as const).map((v) => <button key={v} type="button" onClick={() => set({ view: v })} className={seg(value.view === v)}>{{ month: "เดือน", week: "สัปดาห์", agenda: "รายการ" }[v]}</button>)}</div></div>
          <label>เริ่มสัปดาห์
            <select value={value.weekStart} onChange={(e) => set({ weekStart: e.target.value === "1" ? 1 : 0 })} className={sel}>
              <option value={0}>อาทิตย์</option><option value={1}>จันทร์</option>
            </select></label>
          {hasRows && <label>งานต่อช่องวัน <b className="text-slate-700">{value.rows || "ค่าเดิม"}</b>
            <input type="range" min={0} max={8} step={1} value={value.rows} onChange={(e) => set({ rows: Number(e.target.value) })} className="mt-1.5 w-full" /></label>}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.showWeekend} onChange={(e) => set({ showWeekend: e.target.checked })} />โชว์เสาร์-อาทิตย์</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.showHolidays} onChange={(e) => set({ showHolidays: e.target.checked })} />โชว์วันหยุด (ราชการ + บริษัท)</label>
          {(extras ?? []).map((ex) => (
            <label key={ex.key} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={calExtra(value, ex)} onChange={(e) => set({ extras: { ...value.extras, [ex.key]: e.target.checked } })} />{ex.label}</label>
          ))}
        </div>
        {(["status", "brand"] as const).map((kind) => filterValues[kind].length > 0 && (
          <div key={kind} className="mt-2">
            <span className="mr-1">{kind === "status" ? "โชว์สถานะ" : "โชว์แบรนด์"} <span className="text-[11px] text-slate-400">(กดเพื่อซ่อน/โชว์)</span></span>
            <div className="mt-1 flex flex-wrap gap-1">
              {filterValues[kind].map((v) => { const off = value.hide[kind].includes(v); return (
                <button key={v} type="button" onClick={() => toggleHide(kind, v)} aria-pressed={!off}
                  className={`h-6 rounded-full border px-2 text-[11px] ${off ? "border-slate-200 bg-white text-slate-400 line-through" : "border-indigo-200 bg-indigo-50 text-indigo-700"}`}>{v}</button>
              ); })}
            </div>
          </div>
        ))}
      </>)}

      {tab === "preset" && (<>
        <div className="flex flex-wrap items-center gap-1.5">
          <span>ชุดสำเร็จรูป</span>
          {CAL_PRESETS.map((p) => <button key={p.name} type="button" onClick={() => set(p.v)} className={seg(false)}>{p.name}</button>)}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span>ชุดของฉัน</span>
          {value.presets.length === 0 && <span className="text-[11px] text-slate-400">ยังไม่มี — แต่งให้ถูกใจแล้วตั้งชื่อเก็บไว้</span>}
          {value.presets.map((p, i) => (
            <span key={`${p.name}-${i}`} className="inline-flex items-center rounded-md border border-slate-200 bg-white">
              <button type="button" onClick={() => set(p.v)} className="h-7 px-2 text-[11px] text-slate-700 hover:bg-slate-50">{p.name}</button>
              <button type="button" onClick={() => set({ presets: value.presets.filter((_, j) => j !== i) })} aria-label={`ลบชุด ${p.name}`} className="h-7 px-1.5 text-[11px] text-slate-400 hover:text-rose-600">✕</button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} maxLength={40} placeholder="ตั้งชื่อชุด เช่น ดูงานแน่น" className="h-7 w-48 rounded-md border border-slate-200 bg-white px-2 text-xs" />
          <button type="button" disabled={!presetName.trim()} onClick={() => { set({ presets: [...value.presets.filter((p) => p.name !== presetName.trim()), { name: presetName.trim(), v: lookOf(value) }].slice(-12) }); setPresetName(""); }}
            className="h-7 rounded-md bg-violet-600 px-2.5 text-[11px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">เก็บหน้าตาตอนนี้เป็นชุด</button>
        </div>
        {isAdmin && onSaveTeam && (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
            <button type="button" onClick={async () => { const ok = await onSaveTeam(); setTeamMsg(ok ? "บันทึกแล้ว — คนที่ยังไม่แต่งเองจะเห็นแบบนี้" : "บันทึกไม่ได้ ลองใหม่"); }}
              className="h-7 rounded-md border border-violet-300 bg-white px-2.5 text-[11px] font-medium text-violet-700 hover:bg-violet-50">ตั้งหน้าตานี้เป็นค่าเริ่มต้นของทีม</button>
            <span className="text-[11px] text-slate-400">{teamMsg ?? "เฉพาะแอดมิน · ไม่ทับค่าของคนที่แต่งเองแล้ว"}</span>
          </div>
        )}
      </>)}
    </div>
  );
}
