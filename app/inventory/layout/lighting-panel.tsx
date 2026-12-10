"use client";

/**
 * คลัง 3D — แผงระบบแสง (2026-12-05 · เจ้าของเลือก แบบ C + ข้อเสนอ 1 คุณภาพภาพ · 2 แดดเข้าหน้าต่างตามทิศ/เวลา · 3 สวิตช์เป็นโซน · 4 เตือนช่องมืด)
 *   เปิดโหมดแสง → ภาพใช้แสงจริงจากโคมไฟ + แดดลอดหน้าต่าง · เลื่อนเวลา/เดือน · เปิด-ปิดสวิตช์ (ค่าดูของแต่ละคน ไม่แตะข้อมูลจริง)
 *   แผนที่ความสว่างบนพื้น + รายการช่องที่มืดเกินหยิบของสบาย (แตะ = ไปที่ช่อง)
 *   ตั้งชื่อ/ลบสวิตช์ · ตั้งทิศเหนือของตึก = แก้ข้อมูลจริง (ผ่าน commit ของหน้า → ย้อนกลับได้ · ลงประวัติ)
 * แผงนี้ไม่ยิง API เอง — ทุกปุ่มเรียกฟังก์ชันจาก warehouse-view.tsx · คำนวณแสงอยู่ lib/warehouse-layout (lightScene / floorLux / darkBins)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { ITEM_DEF, type WhItemKind } from "@/lib/warehouse-layout";
import type { StageQuality } from "@/components/warehouse-3d";

export type LightPrefs = { hour: number; month: number; /** วันที่ในเดือน (รอบ ④) · ไม่ใส่ = 15 */ day?: number; quality: StageQuality; heat: boolean; luxMin: number };
export type ZoneRow = { name: string; count: number; watts: number };
export type DarkRow = { key: string; label: string; lux: number; onGo: () => void };

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const NORTH = [{ v: 0, l: "บน" }, { v: 45, l: "ขวาบน" }, { v: 90, l: "ขวา" }, { v: 135, l: "ขวาล่าง" }, { v: 180, l: "ล่าง" }, { v: 225, l: "ซ้ายล่าง" }, { v: 270, l: "ซ้าย" }, { v: 315, l: "ซ้ายบน" }];
const LAMPS: WhItemKind[] = ["lamp_tube", "lamp_panel", "lamp_highbay", "lamp_strip", "lamp_pendant", "lamp_downlight", "lamp_spot", "lamp_wall", "lamp_under", "lamp_task", "lamp_emergency", "lamp_exit", "lamp_pole", "lamp_flood", "lamp_bollard"];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** วันที่ + เดือน (มุมแดดรายวัน) */
function DateSelect({ month, day, onChange }: { month: number; day?: number; onChange: (p: { month?: number; day?: number }) => void }) {
  const cls = "h-7 rounded-md border border-slate-200 bg-white px-1 text-xs";
  return (
    <span className="inline-flex gap-1">
      <select value={day ?? 15} onChange={(e) => onChange({ day: Number(e.target.value) })} className={cls} aria-label="วันที่ (มุมแดด)">{DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
      <select value={month} onChange={(e) => onChange({ month: Number(e.target.value) })} className={cls} aria-label="เดือน (มุมแดด)">{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
    </span>
  );
}
/** ทิศเหนือ: เลือก 8 ทิศ หรือพิมพ์องศา */
function NorthSelect({ value, onChange, editable }: { value: number; onChange: (deg: number) => void; editable: boolean }) {
  if (!editable) return <span className="font-medium text-slate-700">{NORTH.find((n) => n.v === value)?.l ?? `${value}°`}ของผัง</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <select value={NORTH.some((n) => n.v === value) ? value : "x"} onChange={(e) => { if (e.target.value !== "x") onChange(Number(e.target.value)); }} className="h-7 rounded-md border border-slate-200 bg-white px-1 text-xs" aria-label="ทิศเหนือ">
        {NORTH.map((n) => <option key={n.v} value={n.v}>{n.l}ของผัง</option>)}
        {!NORTH.some((n) => n.v === value) && <option value="x">{value}°</option>}
      </select>
      <input type="number" min={0} max={359} step={5} defaultValue={value} key={value} aria-label="ทิศเหนือ (องศา)"
        onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (Number.isFinite(v) && v !== value) onChange(((v % 360) + 360) % 360); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="h-7 w-14 rounded-md border border-slate-200 bg-white px-1 text-xs" />°
    </span>
  );
}

/** แดด/เงาภาพรวมสาขา-ตึก (รอบ ④ · 2026-12-10): เวลา · วันที่ · ทิศเหนือของสาขา */
export function SunCard({ on, onToggle, hour, month, day, onPrefs, northDeg, onNorth, editable, daylight }: {
  on: boolean; onToggle: (v: boolean) => void;
  hour: number; month: number; day?: number; onPrefs: (p: { hour?: number; month?: number; day?: number }) => void;
  northDeg: number; onNorth: (deg: number) => void; editable: boolean; daylight: boolean;
}) {
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name="sun" />แดดและทิศ</span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => onToggle(e.target.checked)} />แดด/เงาจริง
        </label>
      </div>
      {on ? (
        <div className="mt-2 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="inline-flex items-center gap-1"><Icon name={daylight ? "sun" : "moon"} size={14} />เวลา {hhmm(hour)} {daylight ? "(กลางวัน)" : "(กลางคืน)"}</span>
            <DateSelect month={month} day={day} onChange={onPrefs} />
          </div>
          <input type="range" min={0} max={23.5} step={0.5} value={hour} onChange={(e) => onPrefs({ hour: Number(e.target.value) })} className="w-full" aria-label="เวลา" />
        </div>
      ) : <p className="mt-1 text-xs text-slate-500">เปิดเพื่อดูแดดส่อง/เงาตึกตามเวลาและวันที่จริง (ประเทศไทย) · ป้าย "ทิศเหนือ" บอกทิศในภาพ</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Icon name="compass" size={14} />ทิศเหนือของสาขาอยู่ <NorthSelect value={northDeg} onChange={onNorth} editable={editable} />
      </div>
      {!editable && <p className="mt-1 text-[11px] text-slate-400">ตั้งทิศเหนือได้ในโหมดจัดผัง</p>}
    </div>
  );
}
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
export const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;
export const monthName = (m: number) => MONTHS[(m - 1 + 12) % 12];

export function LightingCard({ on, onToggle, prefs, onPrefs, zones, off, onZoneToggle, onAllZones, editable, onRenameZone, onDeleteZone, northDeg, onNorth,
  onAddLamp, heldKey, stats, dark }: {
  on: boolean; onToggle: (v: boolean) => void;
  prefs: LightPrefs; onPrefs: (p: Partial<LightPrefs>) => void;
  zones: ZoneRow[]; off: string[]; onZoneToggle: (name: string) => void; onAllZones: (on: boolean) => void;
  editable: boolean; onRenameZone: (from: string, to: string) => void; onDeleteZone: (name: string) => void;
  northDeg: number; onNorth: (deg: number) => void;
  onAddLamp: (kind: WhItemKind) => void; heldKey: string | null;
  stats: { lamps: number; watts: number; darkPct: number | null; windows: number; daylight: boolean };
  dark: DarkRow[];
}) {
  const [editZone, setEditZone] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [showAll, setShowAll] = useState(false);
  const save = () => { if (editZone != null && name.trim() && name.trim() !== editZone) onRenameZone(editZone, name.trim()); setEditZone(null); };
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name="bulb" />แสง</span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => onToggle(e.target.checked)} />โหมดแสงจริง
        </label>
      </div>
      {!on ? (
        <p className="mt-1 text-xs text-slate-500">
          {stats.lamps ? `ชั้นนี้มีโคมไฟ ${stats.lamps} ดวง (${stats.watts.toLocaleString("th-TH")} วัตต์)` : "ยังไม่มีโคมไฟ — วางโคมจากหมวด «ไฟ» ในโหมดจัดผัง"} · เปิดโหมดแสงจริงเพื่อดูแสง/แดด/จุดมืด
        </p>
      ) : (
        <div className="mt-2 space-y-3">
          {/* เวลา + เดือน */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="inline-flex items-center gap-1"><Icon name={stats.daylight ? "sun" : "moon"} size={14} />เวลา {hhmm(prefs.hour)} {stats.daylight ? "(กลางวัน)" : "(กลางคืน)"}</span>
              <DateSelect month={prefs.month} day={prefs.day} onChange={onPrefs} />
            </div>
            <input type="range" min={0} max={23.5} step={0.5} value={prefs.hour} onChange={(e) => onPrefs({ hour: Number(e.target.value) })} className="mt-1 w-full" aria-label="เวลา" />
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Icon name="compass" size={14} />ทิศเหนืออยู่
              <NorthSelect value={northDeg} onChange={onNorth} editable={editable} />
              <span>· หน้าต่าง {stats.windows} บาน</span>
            </div>
          </div>

          {/* คุณภาพภาพ (ข้อเสนอ 1) */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>คุณภาพภาพ</span>
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-200">
              {(["low", "mid", "high"] as StageQuality[]).map((q) => (
                <button key={q} type="button" onClick={() => onPrefs({ quality: q })} aria-pressed={prefs.quality === q}
                  className={`h-7 px-2.5 ${prefs.quality === q ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{q === "low" ? "ต่ำ" : q === "mid" ? "กลาง" : "สูง"}</button>
              ))}
            </span>
          </div>

          {/* สวิตช์ (ข้อเสนอ 3) */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
              <span>สวิตช์ไฟ</span>
              {zones.length > 1 && <span className="flex gap-1">
                <button type="button" className="rounded px-1.5 text-blue-700 hover:bg-blue-50" onClick={() => onAllZones(true)}>เปิดหมด</button>
                <button type="button" className="rounded px-1.5 text-blue-700 hover:bg-blue-50" onClick={() => onAllZones(false)}>ปิดหมด</button>
              </span>}
            </div>
            {!zones.length && <p className="text-xs text-slate-500">ยังไม่มีโคมไฟในชั้นนี้</p>}
            <ul className="space-y-1">
              {zones.map((z) => {
                const isOn = !off.includes(z.name);
                return (
                  <li key={z.name || "_none"} className="flex items-center gap-2 rounded-lg border border-slate-100 px-2 py-1">
                    <button type="button" role="switch" aria-checked={isOn} onClick={() => onZoneToggle(z.name)} title={isOn ? "ปิดสวิตช์นี้ (ในภาพจำลอง)" : "เปิดสวิตช์นี้ (ในภาพจำลอง)"}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition ${isOn ? "bg-amber-500" : "bg-slate-300"}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${isOn ? "left-4" : "left-0.5"}`} />
                    </button>
                    {editZone === z.name ? (
                      <input autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} onBlur={save}
                        onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditZone(null); }}
                        className="h-7 min-w-0 flex-1 rounded-md border border-slate-300 px-1.5 text-sm" aria-label="ชื่อสวิตช์" />
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-slate-800">{z.name || <span className="text-slate-500">ไม่มีสวิตช์</span>}</span>
                    )}
                    <span className="shrink-0 text-[11px] text-slate-500">{z.count} ดวง · {z.watts.toLocaleString("th-TH")}W</span>
                    {editable && z.name && editZone !== z.name && <>
                      <button type="button" onClick={() => { setEditZone(z.name); setName(z.name); }} className="text-slate-400 hover:text-slate-700" title="ตั้งชื่อสวิตช์" aria-label={`ตั้งชื่อ ${z.name}`}><Icon name="pencil" size={14} /></button>
                      <button type="button" onClick={() => onDeleteZone(z.name)} className="text-slate-400 hover:text-red-600" title="ลบสวิตช์ (โคมยังอยู่ · ย้อนกลับได้)" aria-label={`ลบ ${z.name}`}><Icon name="trash" size={14} /></button>
                    </>}
                  </li>
                );
              })}
            </ul>
            {editable && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LAMPS.map((k) => (
                  <button key={k} type="button" onClick={() => onAddLamp(k)} aria-pressed={heldKey === `item:${k}`}
                    className={`${btn} h-7 px-2 text-xs ${heldKey === `item:${k}` ? "border-blue-400 bg-blue-50" : ""}`} title={`หยิบ${ITEM_DEF[k].label} ${ITEM_DEF[k].light?.watts}W ไปวาง (คลิกพื้น)`}>
                    <Icon name="plus" size={13} />{ITEM_DEF[k].label.replace("โคม", "")}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] text-slate-500">เปิด/ปิดสวิตช์ = ดูในภาพจำลองเท่านั้น (ไม่ได้สั่งไฟจริง) · ตั้งสวิตช์ของโคมที่แผงแก้โคม</p>
          </div>

          {/* แผนที่ความสว่าง + ช่องมืด (ข้อเสนอ 4) */}
          <div>
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <input type="checkbox" className="h-4 w-4" checked={prefs.heat} onChange={(e) => onPrefs({ heat: e.target.checked })} />แผนที่ความสว่างบนพื้น
            </label>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
              <span className="shrink-0">หยิบของสบายเมื่อ ≥</span>
              <input type="range" min={100} max={500} step={10} value={prefs.luxMin} onChange={(e) => onPrefs({ luxMin: Number(e.target.value) })} className="min-w-0 flex-1" aria-label="เกณฑ์ความสว่าง" />
              <span className="w-14 shrink-0 text-right font-medium">{prefs.luxMin} lux</span>
            </div>
            {prefs.heat && (
              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                <span className="h-2 w-24 rounded-sm" style={{ background: "linear-gradient(90deg,#185FA5,#1D9E75,#EF9F27,#FAEEDA)" }} />มืด → สว่าง
                {stats.darkPct != null && <span className={`ml-auto rounded px-1.5 py-0.5 ${stats.darkPct > 25 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>พื้นที่มืด ~{stats.darkPct}%</span>}
              </div>
            )}
            <div className="mt-2">
              <div className="text-xs font-medium text-slate-700">{dark.length ? <span className="inline-flex items-center gap-1 text-amber-800"><Icon name="alert-triangle" size={14} />ช่องที่มืดเกินหยิบของสบาย {dark.length} ช่อง</span> : <span className="text-emerald-700">ทุกช่องสว่างพอ (≥ {prefs.luxMin} lux)</span>}</div>
              {dark.length > 0 && (
                <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
                  {(showAll ? dark : dark.slice(0, 8)).map((d) => (
                    <li key={d.key}>
                      <button type="button" onClick={d.onGo} className="flex w-full items-center justify-between rounded px-1.5 py-0.5 text-left text-xs hover:bg-blue-50" title="ไปที่ช่องนี้">
                        <span className="font-mono text-slate-700">{d.label}</span><span className="text-amber-700">~{d.lux} lux</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {dark.length > 8 && <button type="button" className="mt-0.5 text-xs text-blue-700 hover:underline" onClick={() => setShowAll(!showAll)}>{showAll ? "ย่อ" : `ดูทั้งหมด ${dark.length} ช่อง`}</button>}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">ค่าความสว่างเป็นค่าประมาณไว้วางแผน (นับโคม หน้าต่าง แดด และของที่บัง) ไม่ใช่ค่าจากเครื่องวัดจริง</p>
          </div>
        </div>
      )}
    </div>
  );
}
