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
import { useT } from "@/components/i18n";
import { tr, getLang } from "@/lib/lang";
import { ITEM_DEF, type WhItemKind } from "@/lib/warehouse-layout";
import type { StageQuality } from "@/components/warehouse-3d";

export type LightPrefs = { hour: number; month: number; /** วันที่ในเดือน (รอบ ④) · ไม่ใส่ = 15 */ day?: number; quality: StageQuality; heat: boolean; luxMin: number };
export type ZoneRow = { name: string; count: number; watts: number };
export type DarkRow = { key: string; label: string; lux: number; onGo: () => void };

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** ชื่อเดือนตามภาษา (เรียกตอน render) */
const monthsNow = () => (getLang() === "en" ? MONTHS_EN : MONTHS);
/** 8 ทิศของผัง (ป้ายตามภาษา · เรียกตอน render) */
const NORTH = () => [
  { v: 0, l: tr("บนของผัง", "top of plan") }, { v: 45, l: tr("ขวาบนของผัง", "top-right of plan") }, { v: 90, l: tr("ขวาของผัง", "right of plan") }, { v: 135, l: tr("ขวาล่างของผัง", "bottom-right of plan") },
  { v: 180, l: tr("ล่างของผัง", "bottom of plan") }, { v: 225, l: tr("ซ้ายล่างของผัง", "bottom-left of plan") }, { v: 270, l: tr("ซ้ายของผัง", "left of plan") }, { v: 315, l: tr("ซ้ายบนของผัง", "top-left of plan") },
];
const LAMPS: WhItemKind[] = ["lamp_tube", "lamp_panel", "lamp_highbay", "lamp_strip", "lamp_rail", "lamp_pendant", "lamp_downlight", "lamp_spot", "lamp_wall", "lamp_under", "lamp_task", "lamp_emergency", "lamp_exit", "lamp_pole", "lamp_flood", "lamp_bollard"];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** วันที่ + เดือน (มุมแดดรายวัน) */
function DateSelect({ month, day, onChange }: { month: number; day?: number; onChange: (p: { month?: number; day?: number }) => void }) {
  const t = useT();
  const cls = "h-7 rounded-md border border-slate-200 bg-white px-1 text-xs";
  return (
    <span className="inline-flex gap-1">
      <select value={day ?? 15} onChange={(e) => onChange({ day: Number(e.target.value) })} className={cls} aria-label={t("วันที่ (มุมแดด)", "Day (sun angle)")}>{DAYS.map((d) => <option key={d} value={d}>{d}</option>)}</select>
      <select value={month} onChange={(e) => onChange({ month: Number(e.target.value) })} className={cls} aria-label={t("เดือน (มุมแดด)", "Month (sun angle)")}>{monthsNow().map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
    </span>
  );
}
/** ทิศเหนือ: เลือก 8 ทิศ หรือพิมพ์องศา */
function NorthSelect({ value, onChange, editable }: { value: number; onChange: (deg: number) => void; editable: boolean }) {
  const t = useT();
  const dirs = NORTH();
  if (!editable) return <span className="font-medium text-slate-700">{dirs.find((n) => n.v === value)?.l ?? `${value}°`}</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <select value={dirs.some((n) => n.v === value) ? value : "x"} onChange={(e) => { if (e.target.value !== "x") onChange(Number(e.target.value)); }} className="h-7 rounded-md border border-slate-200 bg-white px-1 text-xs" aria-label={t("ทิศเหนือ", "North")}>
        {dirs.map((n) => <option key={n.v} value={n.v}>{n.l}</option>)}
        {!dirs.some((n) => n.v === value) && <option value="x">{value}°</option>}
      </select>
      <input type="number" min={0} max={359} step={5} defaultValue={value} key={value} aria-label={t("ทิศเหนือ (องศา)", "North (degrees)")}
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
  const t = useT();
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name="sun" />{t("แดดและทิศ", "Sun & direction")}</span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => onToggle(e.target.checked)} />{t("แดด/เงาจริง", "Real sun/shadow")}
        </label>
      </div>
      {on ? (
        <div className="mt-2 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="inline-flex items-center gap-1"><Icon name={daylight ? "sun" : "moon"} size={14} />{t("เวลา", "Time")} {hhmm(hour)} {daylight ? t("(กลางวัน)", "(day)") : t("(กลางคืน)", "(night)")}</span>
            <DateSelect month={month} day={day} onChange={onPrefs} />
          </div>
          <input type="range" min={0} max={23.5} step={0.5} value={hour} onChange={(e) => onPrefs({ hour: Number(e.target.value) })} className="w-full" aria-label={t("เวลา", "Time")} />
        </div>
      ) : <p className="mt-1 text-xs text-slate-500">{t('เปิดเพื่อดูแดดส่อง/เงาตึกตามเวลาและวันที่จริง (ประเทศไทย) · ป้าย "ทิศเหนือ" บอกทิศในภาพ', 'Turn on to see sunlight and building shadows by real time and date (Thailand) · the "North" sign shows direction in the view')}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Icon name="compass" size={14} />{t("ทิศเหนือของสาขาอยู่", "Site north is at")} <NorthSelect value={northDeg} onChange={onNorth} editable={editable} />
      </div>
      {!editable && <p className="mt-1 text-[11px] text-slate-400">{t("ตั้งทิศเหนือได้ในโหมดจัดผัง", "Set north in layout edit mode")}</p>}
    </div>
  );
}
const btn = "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
export const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;
export const monthName = (m: number) => monthsNow()[(m - 1 + 12) % 12];

export function LightingCard({ on, onToggle, prefs, onPrefs, zones, off, onZoneToggle, onAllZones, editable, onRenameZone, onDeleteZone, northDeg, onNorth,
  onAddLamp, heldKey, stats, dark }: {
  on: boolean; onToggle: (v: boolean) => void;
  prefs: LightPrefs; onPrefs: (p: Partial<LightPrefs>) => void;
  zones: ZoneRow[]; off: string[]; onZoneToggle: (name: string) => void; onAllZones: (on: boolean) => void;
  editable: boolean; onRenameZone: (from: string, to: string) => void; onDeleteZone: (name: string) => void;
  northDeg: number; onNorth: (deg: number) => void;
  onAddLamp: (kind: WhItemKind) => void; heldKey: string | null;
  /** holders = จำนวนชั้นวาง/ตู้ในชั้น (0 = ไม่มีช่องให้ตรวจ) */
  stats: { lamps: number; watts: number; darkPct: number | null; windows: number; daylight: boolean; holders?: number };
  dark: DarkRow[];
}) {
  const t = useT();
  const [editZone, setEditZone] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [showAll, setShowAll] = useState(false);
  const save = () => { if (editZone != null && name.trim() && name.trim() !== editZone) onRenameZone(editZone, name.trim()); setEditZone(null); };
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold text-slate-800"><Icon name="bulb" />{t("แสง", "Lighting")}</span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => onToggle(e.target.checked)} />{t("โหมดแสงจริง", "Real lighting mode")}
        </label>
      </div>
      {!on ? (
        <p className="mt-1 text-xs text-slate-500">
          {stats.lamps ? t(`ชั้นนี้มีโคมไฟ ${stats.lamps} ดวง (${stats.watts.toLocaleString("th-TH")} วัตต์)`, `This floor has ${stats.lamps} lights (${stats.watts.toLocaleString("en-US")} W)`) : t("ยังไม่มีโคมไฟ — วางโคมจากหมวด «ไฟ» ในโหมดจัดผัง", "No lights yet — place lights from the «Lights» group in layout edit mode")} · {t("เปิดโหมดแสงจริงเพื่อดูแสง/แดด/จุดมืด", "turn on real lighting to see light, sun and dark spots")}
        </p>
      ) : (
        <div className="mt-2 space-y-3">
          {/* เวลา + เดือน */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="inline-flex items-center gap-1"><Icon name={stats.daylight ? "sun" : "moon"} size={14} />{t("เวลา", "Time")} {hhmm(prefs.hour)} {stats.daylight ? t("(กลางวัน)", "(day)") : t("(กลางคืน)", "(night)")}</span>
              <DateSelect month={prefs.month} day={prefs.day} onChange={onPrefs} />
            </div>
            <input type="range" min={0} max={23.5} step={0.5} value={prefs.hour} onChange={(e) => onPrefs({ hour: Number(e.target.value) })} className="mt-1 w-full" aria-label={t("เวลา", "Time")} />
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Icon name="compass" size={14} />{t("ทิศเหนืออยู่", "North is at")}
              <NorthSelect value={northDeg} onChange={onNorth} editable={editable} />
              <span>· {t(`หน้าต่าง/กระจก ${stats.windows} จุด`, `${stats.windows} windows/glass`)}</span>
            </div>
          </div>

          {/* คุณภาพภาพ (ข้อเสนอ 1) */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>{t("คุณภาพภาพ", "View quality")}</span>
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-200">
              {(["low", "mid", "high"] as StageQuality[]).map((q) => (
                <button key={q} type="button" onClick={() => onPrefs({ quality: q })} aria-pressed={prefs.quality === q}
                  className={`h-7 px-2.5 ${prefs.quality === q ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{q === "low" ? t("ต่ำ", "Low") : q === "mid" ? t("กลาง", "Mid") : t("สูง", "High")}</button>
              ))}
            </span>
          </div>

          {/* สวิตช์ (ข้อเสนอ 3) */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
              <span>{t("สวิตช์ไฟ", "Light switches")}</span>
              {zones.length > 1 && <span className="flex gap-1">
                <button type="button" className="rounded px-1.5 text-blue-700 hover:bg-blue-50" onClick={() => onAllZones(true)}>{t("เปิดหมด", "All on")}</button>
                <button type="button" className="rounded px-1.5 text-blue-700 hover:bg-blue-50" onClick={() => onAllZones(false)}>{t("ปิดหมด", "All off")}</button>
              </span>}
            </div>
            {!zones.length && <p className="text-xs text-slate-500">{t("ยังไม่มีโคมไฟในชั้นนี้", "No lights on this floor yet")}</p>}
            <ul className="space-y-1">
              {zones.map((z) => {
                const isOn = !off.includes(z.name);
                return (
                  <li key={z.name || "_none"} className="flex items-center gap-2 rounded-lg border border-slate-100 px-2 py-1">
                    <button type="button" role="switch" aria-checked={isOn} onClick={() => onZoneToggle(z.name)} title={isOn ? t("ปิดสวิตช์นี้ (ในภาพจำลอง)", "Turn this switch off (simulation)") : t("เปิดสวิตช์นี้ (ในภาพจำลอง)", "Turn this switch on (simulation)")}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition ${isOn ? "bg-amber-500" : "bg-slate-300"}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${isOn ? "left-4" : "left-0.5"}`} />
                    </button>
                    {editZone === z.name ? (
                      <input autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} onBlur={save}
                        onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditZone(null); }}
                        className="h-7 min-w-0 flex-1 rounded-md border border-slate-300 px-1.5 text-sm" aria-label={t("ชื่อสวิตช์", "Switch name")} />
                    ) : (
                      <span className="min-w-0 flex-1 truncate text-slate-800">{z.name || <span className="text-slate-500">{t("ไม่มีสวิตช์", "No switch")}</span>}</span>
                    )}
                    <span className="shrink-0 text-[11px] text-slate-500">{t(`${z.count} ดวง`, `${z.count} lights`)} · {z.watts.toLocaleString("th-TH")}W</span>
                    {editable && z.name && editZone !== z.name && <>
                      <button type="button" onClick={() => { setEditZone(z.name); setName(z.name); }} className="text-slate-400 hover:text-slate-700" title={t("ตั้งชื่อสวิตช์", "Rename switch")} aria-label={t(`ตั้งชื่อ ${z.name}`, `Rename ${z.name}`)}><Icon name="pencil" size={14} /></button>
                      <button type="button" onClick={() => onDeleteZone(z.name)} className="text-slate-400 hover:text-red-600" title={t("ลบสวิตช์ (โคมยังอยู่ · ย้อนกลับได้)", "Delete switch (lights stay · can undo)")} aria-label={t(`ลบ ${z.name}`, `Delete ${z.name}`)}><Icon name="trash" size={14} /></button>
                    </>}
                  </li>
                );
              })}
            </ul>
            {editable && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LAMPS.map((k) => (
                  <button key={k} type="button" onClick={() => onAddLamp(k)} aria-pressed={heldKey === `item:${k}`}
                    className={`${btn} h-7 px-2 text-xs ${heldKey === `item:${k}` ? "border-blue-400 bg-blue-50" : ""}`} title={t(`หยิบ${ITEM_DEF[k].label} ${ITEM_DEF[k].light?.watts}W ไปวาง (คลิกพื้น)`, `Pick up ${ITEM_DEF[k].label_en ?? ITEM_DEF[k].label} ${ITEM_DEF[k].light?.watts}W to place (click the floor)`)}>
                    <Icon name="plus" size={13} />{t(ITEM_DEF[k].label.replace("โคม", ""), ITEM_DEF[k].label_en ?? ITEM_DEF[k].label)}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] text-slate-500">{t("เปิด/ปิดสวิตช์ = ดูในภาพจำลองเท่านั้น (ไม่ได้สั่งไฟจริง) · ตั้งสวิตช์ของโคมที่แผงแก้โคม", "Switches only change the simulation (not real lights) · set a light's switch in its edit panel")}</p>
          </div>

          {/* แผนที่ความสว่าง + ช่องมืด (ข้อเสนอ 4) */}
          <div>
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <input type="checkbox" className="h-4 w-4" checked={prefs.heat} onChange={(e) => onPrefs({ heat: e.target.checked })} />{t("แผนที่ความสว่างบนพื้น", "Brightness map on floor")}
            </label>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-600">
              <span className="shrink-0">{t("หยิบของสบายเมื่อ ≥", "Comfortable picking at ≥")}</span>
              <input type="range" min={100} max={500} step={10} value={prefs.luxMin} onChange={(e) => onPrefs({ luxMin: Number(e.target.value) })} className="min-w-0 flex-1" aria-label={t("เกณฑ์ความสว่าง", "Brightness threshold")} />
              <span className="w-14 shrink-0 text-right font-medium">{prefs.luxMin} lux</span>
            </div>
            {prefs.heat && (
              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                <span className="h-2 w-24 rounded-sm" style={{ background: "linear-gradient(90deg,#185FA5,#1D9E75,#EF9F27,#FAEEDA)" }} />{t("มืด → สว่าง", "dark → bright")}
                {stats.darkPct != null && <span className={`ml-auto rounded px-1.5 py-0.5 ${stats.darkPct > 25 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{t("พื้นที่มืด", "Dark area")} ~{stats.darkPct}%</span>}
              </div>
            )}
            <div className="mt-2">
              <div className="text-xs font-medium text-slate-700">{dark.length
                ? <span className="inline-flex items-center gap-1 text-amber-800"><Icon name="alert-triangle" size={14} />{t(`ช่องที่มืดเกินหยิบของสบาย ${dark.length} ช่อง`, `${dark.length} bins too dark for comfortable picking`)}</span>
                : stats.holders === 0
                  ? <span className="text-slate-500">{t("ชั้นนี้ยังไม่มีชั้นวาง/ตู้ให้ตรวจช่องมืด", "No racks or cabinets on this floor to check for dark bins")}</span>
                  : <span className="text-emerald-700">{t(`ทุกช่องสว่างพอ (≥ ${prefs.luxMin} lux)`, `All bins bright enough (≥ ${prefs.luxMin} lux)`)}</span>}</div>
              {dark.length > 0 && (
                <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
                  {(showAll ? dark : dark.slice(0, 8)).map((d) => (
                    <li key={d.key}>
                      <button type="button" onClick={d.onGo} className="flex w-full items-center justify-between rounded px-1.5 py-0.5 text-left text-xs hover:bg-blue-50" title={t("ไปที่ช่องนี้", "Go to this bin")}>
                        <span className="font-mono text-slate-700">{d.label}</span><span className="text-amber-700">~{d.lux} lux</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {dark.length > 8 && <button type="button" className="mt-0.5 text-xs text-blue-700 hover:underline" onClick={() => setShowAll(!showAll)}>{showAll ? t("ย่อ", "Show less") : t(`ดูทั้งหมด ${dark.length} ช่อง`, `Show all ${dark.length} bins`)}</button>}
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{t("ค่าความสว่างเป็นค่าประมาณไว้วางแผน (นับโคม หน้าต่าง แดด และของที่บัง) ไม่ใช่ค่าจากเครื่องวัดจริง", "Brightness values are planning estimates (lights, windows, sun and shading) — not real meter readings")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
