"use client";

/** แผงตั้งค่าปฏิทินกลาง (โหลดแยก · DocCalendar เปิดจากปุ่มเฟือง) — ค่า/ชนิดอยู่ที่ ./settings */
import { useState, type ReactNode } from "react";
import { CAL_COLOR_LABELS, CAL_DEFAULTS, CAL_PRESETS, calExtra, lookOf, type CalChipSub, type CalColorBy, type CalExtra, type CalLabelMode, type CalSettings } from "./settings";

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
