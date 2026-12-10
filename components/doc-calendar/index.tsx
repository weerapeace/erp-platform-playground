"use client";

/**
 * 📅 DocCalendar — ปฏิทินเอกสารกลาง (ของกลาง)
 *
 * เอาเอกสารอะไรก็ได้ที่มี "วันที่" มาวางบนปฏิทินรายเดือน — ใบสั่งขาย / ใบขาย / ใบสั่งผลิต /
 * ใบวางบิล ฯลฯ ใช้ตัวเดียวกันหมด แก้หน้าตาที่นี่ที่เดียว ทุกหน้าเปลี่ยนตาม
 *
 * ใช้:
 *   <DocCalendar docs={docs} cursor={cursor} onCursor={setCursor} onPick={(id) => ...} />
 *   • doc.href  → กดแล้วลิงก์ไปหน้าอื่น (ใช้ openLink ของกลางได้)
 *   • onPick    → กดแล้วเปิดป๊อปในหน้าเดียวกัน
 *   • doc.approx = true → ติด "~" บอกว่าเป็นวันโดยประมาณ (เช่น ยังไม่ใส่กำหนดส่ง เลยวางตามวันที่สั่ง)
 *   • onPickDay → ใช้เป็น "ตัวเลือกวัน" (กดช่องวัน = เลือกวันนั้น · เห็นงานเดิมของแต่ละวันประกอบ) — selectedDay ไฮไลต์ · disablePast กดวันที่ผ่านไปแล้วไม่ได้
 *     เช่น ส่งอัลบั้มเข้าปฏิทิน: เลือกวันก่อน แล้วค่อยเปิดฟอร์ม (components/asset-library/contents/album-detail)
 *
 *   • compact → ปฏิทินย่อ (ช่องเตี้ย ~30px · ชิปเลขเอกสารสูงสุด 2 ใบ/วัน + "+n") — ส่ง docs เรียงด่วนก่อน ชิปใช้สีของเอกสารเอง
 *     เช่น Design Dashboard (ปฏิทินกำหนดส่งแทนแถวแบรนด์ · 2026-11-22)
 *   • onDropDay → ลากของมาวางบนช่องวันได้ (หน้าแม่อ่าน e.dataTransfer เอง เช่น ลากใบงานมาเลื่อนกำหนดส่ง)
 *   • actions   → ปุ่มเสริมท้ายแถบเดือน (compact) เช่น ปักหมุด / สรุป
 *   • listRows  → (compact) ช่องวันเรียงงานเป็นรายการ รูปเล็ก + ชื่อ + แถบสี (สูงสุด N แถว · "+n" กางดู) · กดแถว = onPick · wrapItem = ห่อแถว (ชี้แล้วรูปใหญ่)
 *   • focusWeeks → (compact) โชว์แค่ N สัปดาห์ เริ่มสัปดาห์ของวันที่เลือก/วันนี้ (เช่น ปฏิทินที่ปักหมุดค้างจอ ย่อเหลือ 2 สัปดาห์)
 *
 * ห้ามเขียนตารางปฏิทินเองในหน้าโมดูล — ใช้ตัวนี้
 */
import { useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type TouchEvent } from "react";
import { useAuthOptional, type Permission } from "@/components/auth";
import dynamic from "next/dynamic";
import { CAL_DEFAULTS, lookOf, saveTeamLook, useCalHolidays, useCalSettings, type CalColorBy, type CalExtra, type CalView } from "./settings";
// แผงตั้งค่าโหลดเมื่อกดปุ่มเฟืองเท่านั้น (ปฏิทินที่ไม่เปิดตั้งค่า เช่น พอร์ทัลลูกค้า ไม่ต้องโหลด)
const CalSettingsPanel = dynamic(() => import("./settings-panel").then((m) => m.CalSettingsPanel), { ssr: false });
export { useCalSettings, calExtra, type CalSettings, type CalExtra } from "./settings";

export type CalDoc = {
  id: string;
  /** เลขที่เอกสาร (บรรทัดบน) */
  no: string | null;
  /** บรรทัดล่าง เช่น ชื่อลูกค้า */
  sub?: string | null;
  /** วันที่ที่ใช้วาง (YYYY-MM-DD) */
  date: string;
  amount?: number;
  /** สีจุดสถานะ */
  color?: string;
  /** วันโดยประมาณ (ติดเครื่องหมาย ~) */
  approx?: boolean;
  /** ถ้าใส่ = กดแล้วไปลิงก์นี้ (ไม่ใส่ = เรียก onPick) */
  href?: string;
  /** ข้อความตอนชี้ค้าง */
  title?: string;
  /** (compact listRows) รูปเล็กหน้ารายการ — url เต็ม */
  image?: string | null;
  /** (compact listRows) ข้อความในรายการ — ไม่ใส่ = ใช้ no */
  label?: string | null;
  /** (ตั้งค่าปฏิทิน "ป้ายแสดง: ชื่อ") ข้อความยาว — ไม่ใส่ = ใช้ sub/label */
  longLabel?: string | null;
  /** (ตั้งค่าปฏิทิน "สีป้ายตาม") สีของเอกสารตามแต่ละแบบ — ส่งเฉพาะแบบที่หน้านั้นมี */
  colors?: Partial<Record<Exclude<CalColorBy, "default">, string>>;
  /** (ตั้งค่าปฏิทิน) ป้ายเสริมท้ายป้าย + ตัวกรองซ่อนสถานะ/แบรนด์ — ใส่เป็นชื่อที่คนอ่านได้ */
  meta?: { person?: string | null; personColor?: string | null; brand?: string | null; status?: string | null };
};

const money = (n: number) => "฿" + (Math.round(n) || 0).toLocaleString("th-TH");
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function DocCalendar({
  docs, cursor, onCursor, onPick, hint, unit = "ใบ", onPickDay, selectedDay, disablePast = false, compact = false, onDropDay, onDayMenu, title, actions, focusWeeks, listRows, wrapItem, settingsKey, settingsExtras,
}: {
  /** เปิดปุ่ม ⚙️ ตั้งค่าปฏิทิน (จำต่อคน · key ไม่ซ้ำกันต่อปฏิทิน เช่น "tasks-wip") — ไม่ใส่ = ปฏิทินแบบเดิม */
  settingsKey?: string;
  /** สวิตช์เฉพาะหน้าในแผงตั้งค่า (หน้าแม่อ่านค่าด้วย useCalSettings(settingsKey)) */
  settingsExtras?: CalExtra[];
  docs: CalDoc[];
  cursor: Date;
  onCursor: (d: Date) => void;
  onPick?: (id: string) => void;
  hint?: ReactNode;
  unit?: string;
  /** กดช่องวัน = เลือกวันนั้น (YYYY-MM-DD) — กดเอกสารในช่องก็นับเป็นเลือกวัน ถ้าไม่ได้ส่ง onPick */
  onPickDay?: (day: string) => void;
  /** วันที่เลือกไว้ (ไฮไลต์) */
  selectedDay?: string | null;
  /** กดวันที่ผ่านไปแล้วไม่ได้ (ใช้คู่ onPickDay) */
  disablePast?: boolean;
  /** ปฏิทินย่อ — ช่องเตี้ย โชว์ชิปเลขเอกสารสูงสุด 2 ใบต่อวัน (ที่แคบ เช่น dashboard) */
  compact?: boolean;
  /** ลากของมาวางบนช่องวัน (หน้าแม่อ่าน dataTransfer เอง) */
  onDropDay?: (day: string, e: DragEvent<HTMLDivElement>) => void;
  /** คลิกขวาที่ช่องวัน = เมนูคำสั่งของวันนั้น (หน้าแม่เปิดเมนูคลิกขวากลาง components/context-menu) · Shift+คลิกขวา = เมนูเบราว์เซอร์ */
  onDayMenu?: (day: string, e: ReactMouseEvent<HTMLDivElement>) => void;
  /** หัวข้อซ้ายของแถบเดือน (compact) */
  title?: string;
  /** ปุ่มเสริมท้ายแถบเดือน (compact) */
  actions?: ReactNode;
  /** (compact) โชว์แค่ N สัปดาห์ — เริ่มสัปดาห์ของวันที่เลือก หรือวันนี้ (ถ้าอยู่เดือนที่ดู) ไม่งั้นสัปดาห์แรกของเดือน */
  focusWeeks?: number;
  /** (compact) โหมดรายการ: ช่องวันเรียงงานลงมาเป็นแถว (รูปเล็ก + ข้อความ + แถบสี) สูงสุด N แถว · เกิน = "+n" กดกางดูครบ · กดแถว = onPick */
  listRows?: number;
  /** (compact listRows) ห่อแถวรายการ เช่น ชี้แล้วโชว์รูปใหญ่ (HoverCardWrap ของหน้าแม่) */
  wrapItem?: (doc: CalDoc, node: ReactNode) => ReactNode;
}) {
  const [dragDay, setDragDay] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);   // (listRows) วันที่กดกางดูครบ

  // ⚙️ ตั้งค่าปฏิทิน (ต่อคน) — ไม่มี settingsKey = ค่าเริ่มต้น (หน้าตาเดิมทุกอย่าง)
  const [savedCs, setCs, { team }] = useCalSettings(settingsKey);
  const cs = settingsKey ? savedCs : CAL_DEFAULTS;
  const st = settingsKey ? savedCs : null;   // โหมดแต่งได้ (ขนาด/สี/ป้าย/มุมมอง)
  const isAdmin = useAuthOptional()?.can("admin.users" as Permission) ?? false;
  const [csOpen, setCsOpen] = useState(false);
  const ws = cs.weekStart;
  const view: CalView = compact && st ? st.view : "month";
  const colorOptions = useMemo(() => {
    const set = new Set<CalColorBy>();
    for (const o of docs) for (const k of Object.keys(o.colors ?? {})) set.add(k as CalColorBy);
    return (["status", "brand", "person", "urgency"] as CalColorBy[]).filter((k) => set.has(k));
  }, [docs]);
  const filterValues = useMemo(() => {
    const s = new Set<string>(); const b = new Set<string>();
    for (const o of docs) { if (o.meta?.status) s.add(o.meta.status); if (o.meta?.brand) b.add(o.meta.brand); }
    return { status: [...s].sort(), brand: [...b].sort() };
  }, [docs]);
  // ซ่อนบางสถานะ/แบรนด์ (ตั้งค่าต่อคน)
  const shown = useMemo(() => (st && (st.hide.status.length || st.hide.brand.length)
    ? docs.filter((o) => !(o.meta?.status && st.hide.status.includes(o.meta.status)) && !(o.meta?.brand && st.hide.brand.includes(o.meta.brand)))
    : docs), [docs, st]);
  const byDay = useMemo(() => {
    const m = new Map<string, CalDoc[]>();
    for (const o of shown) {
      const k = (o.date ?? "").slice(0, 10);
      if (!k) continue;
      (m.get(k) ?? m.set(k, []).get(k)!).push(o);
    }
    return m;
  }, [shown]);
  const colorOf = (o: CalDoc) => (cs.colorBy !== "default" ? o.colors?.[cs.colorBy] : undefined) ?? o.color;
  const textOf = (o: CalDoc) => (cs.label === "title" ? (o.longLabel || o.sub || o.label || o.no) : cs.label === "code" ? (o.no || o.label) : (o.label || o.no)) || "—";
  const showImg = cs.label === "code_image" && (!st || st.imgSize > 0);
  const rowsN = listRows ? (view === "week" ? Math.max(cs.rows, 8) : (cs.rows || listRows)) : 0;
  const chipN = cs.rows || 2;

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() - ws + 7) % 7));
  const today = ymd(new Date());
  const monthCells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const ym = ymd(first).slice(0, 7);
  const weekFrom = (anchor: Date, n: number) => { const s0 = new Date(anchor); s0.setDate(anchor.getDate() - ((anchor.getDay() - ws + 7) % 7)); return Array.from({ length: n * 7 }, (_, i) => { const d = new Date(s0); d.setDate(s0.getDate() + i); return d; }); };
  // มุมมองสัปดาห์: จุดยึด = วันที่เลือก / วันนี้ (ถ้าอยู่เดือนที่ดู) / วันที่ cursor
  const [weekAnchor, setWeekAnchor] = useState<string | null>(null);
  const anchorKey = weekAnchor && weekAnchor.slice(0, 7) === ym ? weekAnchor : selectedDay && selectedDay.slice(0, 7) === ym ? selectedDay : today.slice(0, 7) === ym ? today : ymd(cursor);
  let cells = monthCells;
  if (view === "week") cells = weekFrom(new Date(`${anchorKey}T00:00:00`), 1);
  else if (compact && focusWeeks && focusWeeks > 0) {
    const fk = selectedDay && selectedDay.slice(0, 7) === ym ? selectedDay : today.slice(0, 7) === ym ? today : null;
    cells = weekFrom(fk ? new Date(`${fk}T00:00:00`) : new Date(first), focusWeeks);
  }
  const holidays = useCalHolidays(ymd(cells[0]), ymd(cells[cells.length - 1]), !!settingsKey && cs.showHolidays);
  if (!cs.showWeekend) cells = cells.filter((d) => d.getDay() !== 0 && d.getDay() !== 6);
  const DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
  const dowLabels = Array.from({ length: 7 }, (_, i) => (i + ws) % 7).filter((d) => cs.showWeekend || (d !== 0 && d !== 6)).map((d) => DOW[d]);
  const cols = cs.showWeekend ? "grid-cols-7" : "grid-cols-5";
  const gearBtn = settingsKey ? (
    <button type="button" onClick={() => setCsOpen((v) => !v)} aria-expanded={csOpen} title="ตั้งค่าปฏิทิน (จำต่อคน)" aria-label="ตั้งค่าปฏิทิน"
      className={`inline-flex ${compact ? "h-6 px-1.5 text-[11px]" : "h-8 px-2 text-xs"} items-center gap-1 rounded-lg border ${csOpen ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M10.3 4.3a1.7 1.7 0 0 1 3.4 0 1.7 1.7 0 0 0 2.6 1.1 1.7 1.7 0 0 1 2.3 2.3 1.7 1.7 0 0 0 1.1 2.6 1.7 1.7 0 0 1 0 3.4 1.7 1.7 0 0 0-1.1 2.6 1.7 1.7 0 0 1-2.3 2.3 1.7 1.7 0 0 0-2.6 1.1 1.7 1.7 0 0 1-3.4 0 1.7 1.7 0 0 0-2.6-1.1 1.7 1.7 0 0 1-2.3-2.3 1.7 1.7 0 0 0-1.1-2.6 1.7 1.7 0 0 1 0-3.4 1.7 1.7 0 0 0 1.1-2.6 1.7 1.7 0 0 1 2.3-2.3 1.7 1.7 0 0 0 2.6-1.1z" /><circle cx="12" cy="12" r="3" /></svg>
      {!compact && "ตั้งค่า"}
    </button>
  ) : null;
  const panel = settingsKey && csOpen
    ? <CalSettingsPanel value={cs} onChange={setCs} colorOptions={colorOptions} extras={settingsExtras} hasRows={!!listRows || compact} filterValues={filterValues}
        isAdmin={isAdmin} teamSet={!!team} onSaveTeam={() => saveTeamLook(settingsKey, lookOf(cs))} />
    : null;
  const monthDocs = monthCells.filter((d) => d.getMonth() === cursor.getMonth()).flatMap((d) => byDay.get(ymd(d)) ?? []);
  const monthTotal = monthDocs.reduce((n, o) => n + (Number(o.amount) || 0), 0);

  const dropProps = (k: string) => ({
    ...(onDropDay ? {
      onDragOver: (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (dragDay !== k) setDragDay(k); },
      onDragLeave: (e: DragEvent<HTMLDivElement>) => { const n = e.relatedTarget; if (n instanceof Node && e.currentTarget.contains(n)) return; setDragDay((d) => (d === k ? null : d)); },
      onDrop: (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragDay(null); onDropDay(k, e); },
    } : {}),
    ...(onDayMenu ? { onContextMenu: (e: ReactMouseEvent<HTMLDivElement>) => { if (e.shiftKey) return; e.preventDefault(); onDayMenu(k, e); } } : {}),
  });
  // เลื่อนไปก่อน/ถัดไป: มุมมองสัปดาห์ = ทีละสัปดาห์ · อื่น ๆ = ทีละเดือน (ปุ่ม ‹ › และปัดซ้าย-ขวาบนมือถือ)
  const step = (dir: -1 | 1) => {
    if (view === "week") {
      const d = new Date(`${anchorKey}T00:00:00`); d.setDate(d.getDate() + 7 * dir);
      setWeekAnchor(ymd(d));
      if (d.getMonth() !== cursor.getMonth() || d.getFullYear() !== cursor.getFullYear()) onCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    } else onCursor(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1));
  };
  const touchX = useRef<number | null>(null);
  const swipe = st ? {
    onTouchStart: (e: TouchEvent<HTMLDivElement>) => { touchX.current = e.touches[0]?.clientX ?? null; },
    onTouchEnd: (e: TouchEvent<HTMLDivElement>) => { const x0 = touchX.current; touchX.current = null; const x1 = e.changedTouches[0]?.clientX; if (x0 == null || x1 == null) return; const dx = x1 - x0; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); },
  } : {};
  const nav = (sm: boolean) => (
    <>
      <button type="button" onClick={() => step(-1)} aria-label={view === "week" ? "สัปดาห์ก่อน" : "เดือนก่อน"} className={`${sm ? "h-6 w-6 text-xs" : "h-8 w-8"} border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50`}>‹</button>
      <span className={`${sm ? "min-w-[90px] text-xs" : "min-w-[150px] text-sm"} text-center font-semibold text-slate-700`}>{view === "week"
        ? `${new Date(`${ymd(cells[0])}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })} – ${new Date(`${ymd(cells[cells.length - 1])}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`
        : cursor.toLocaleDateString("th-TH", { month: sm ? "short" : "long", year: "numeric" })}</span>
      <button type="button" onClick={() => step(1)} aria-label={view === "week" ? "สัปดาห์ถัดไป" : "เดือนถัดไป"} className={`${sm ? "h-6 w-6 text-xs" : "h-8 w-8"} border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50`}>›</button>
      <button type="button" onClick={() => { const d = new Date(); setWeekAnchor(null); onCursor(new Date(d.getFullYear(), d.getMonth(), 1)); }} className={`${sm ? "h-6 px-2 text-xs" : "h-8 px-3 text-sm"} border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50`}>วันนี้</button>
    </>
  );

  // ป้ายงาน 1 แถว (โหมดรายการ) — แบบป้าย/ขนาด/บรรทัดเสริม ตามตั้งค่า
  const rowOf = (o: CalDoc) => {
    const c = colorOf(o) ?? "#6366f1";
    const chip = st?.chip ?? "bar";
    const fs = st?.fontSize ?? 10; const im = st ? st.imgSize : 16;
    const sub = st?.chipSub ? (st.chipSub === "person" ? o.meta?.person : st.chipSub === "brand" ? o.meta?.brand : o.meta?.status) : null;
    const style: CSSProperties = chip === "solid" ? { backgroundColor: c, color: "#fff" }
      : chip === "soft" ? { backgroundColor: `color-mix(in srgb, ${c} 16%, white)` }
      : chip === "dot" ? { backgroundColor: "transparent", boxShadow: "none" }
      : { borderLeft: `3px solid ${c}` };
    if (st) { style.fontSize = fs; style.lineHeight = 1.35; }
    const row = (
      <div role={onPick ? "button" : undefined} tabIndex={onPick ? 0 : undefined}
        onClick={(e) => { if (onPick) { e.stopPropagation(); onPick(o.id); } }}
        onKeyDown={(e) => { if (onPick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); onPick(o.id); } }}
        className={`flex min-w-0 items-center gap-1 rounded ${chip === "bar" ? "bg-white" : ""} ${chip === "dot" ? "" : "shadow-sm"} py-px pl-0.5 pr-1 ${st ? "" : "text-[10px] leading-4"} ${chip === "solid" ? "" : "text-slate-700"} ${onPick ? "cursor-pointer hover:brightness-95" : ""}`}
        style={style}>
        {chip === "dot" && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c }} />}
        {showImg && (o.image ? <img src={o.image} alt="" loading="lazy" className="shrink-0 rounded-sm object-cover" style={{ width: im, height: im }} /> : <span className="shrink-0 rounded-sm bg-slate-100" style={{ width: im, height: im }} />)}
        <span className="min-w-0 truncate">{textOf(o)}</span>
        {sub && (st?.chipSub === "person"
          ? <span className="ml-auto flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-semibold text-white" style={{ backgroundColor: o.meta?.personColor || "#64748b" }} title={sub}>{sub.slice(0, 1)}</span>
          : <span className={`ml-auto shrink-0 truncate pl-1 text-[0.85em] ${chip === "solid" ? "text-white/80" : "text-slate-400"}`} style={{ maxWidth: "45%" }}>{sub}</span>)}
      </div>
    );
    return <div key={o.id} className="min-w-0">{wrapItem ? wrapItem(o, row) : row}</div>;
  };
  // หน้าตาช่องวัน (โหมดแต่งได้) — ไม่มี settingsKey = class เดิม
  const cellStyle = (d: Date, k: string, hol?: string): CSSProperties | undefined => {
    if (!st) return undefined;
    const we = d.getDay() === 0 || d.getDay() === 6;
    const sh = [k === today ? `inset 0 0 0 2px ${st.cToday}` : "", st.shadow ? "0 1px 3px rgba(15,23,42,.10)" : ""].filter(Boolean).join(", ");
    return {
      minHeight: st.autoH ? undefined : view === "week" ? Math.round(st.cellH * 2.4) : st.cellH,
      borderRadius: st.radius,
      backgroundColor: hol ? st.cHoliday : we ? st.cWeekend : st.cCell,
      border: st.grid === "none" ? undefined : `1px solid ${st.grid === "thin" ? "#e2e8f0" : "#94a3b8"}`,
      boxShadow: sh || undefined,
    };
  };

  // 🗒️ มุมมองรายการ — เรียงวันที่มีงานในเดือนนี้ (ตั้งค่า → มุมมอง → รายการ)
  const agenda = view === "agenda" ? monthCells.filter((d) => d.getMonth() === cursor.getMonth() && ((byDay.get(ymd(d))?.length ?? 0) > 0 || ymd(d) === today)) : [];

  if (compact) return (
    <div className="border border-slate-200 rounded-xl bg-white p-2" {...swipe}>
      <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
        {title && <span className="mr-1 text-xs font-semibold text-slate-700">{title}</span>}
        {nav(true)}
        <span className="ml-auto text-[11px] text-slate-500">{hint ?? <>เดือนนี้ <b className="text-slate-700">{monthDocs.length}</b> {unit}</>}</span>
        {actions && <span className="flex shrink-0 items-center gap-1">{actions}</span>}
        {gearBtn}
      </div>
      {panel}
      {view === "agenda" ? (
        <div className="space-y-1">
          {agenda.length === 0 && <p className="py-3 text-center text-xs text-slate-400">เดือนนี้ไม่มี{unit}</p>}
          {agenda.map((d) => {
            const k = ymd(d); const list = byDay.get(k) ?? []; const hol = holidays[k];
            return (
              <div key={k} data-cal-day={k} {...dropProps(k)} className={`flex gap-2 p-1 ${dragDay === k ? "!bg-emerald-50 ring-2 ring-inset ring-emerald-500" : ""}`} style={cellStyle(d, k, hol)}>
                <button type="button" onClick={() => onPickDay?.(k)} className={`w-14 shrink-0 text-left text-[11px] font-semibold ${k === today ? "text-indigo-700" : hol ? "text-rose-600" : "text-slate-600"}`}>
                  {d.toLocaleDateString("th-TH", { weekday: "short", day: "numeric" })}{hol && <span className="block truncate text-[9px] font-normal text-rose-500">{hol}</span>}
                </button>
                <div className="grid min-w-0 flex-1 gap-0.5 sm:grid-cols-2 lg:grid-cols-3">{list.map(rowOf)}{list.length === 0 && <span className="text-[11px] text-slate-400">วันนี้ว่าง</span>}</div>
              </div>
            );
          })}
        </div>
      ) : (<>
      <div className={`grid ${cols} text-center text-[10px] text-slate-400`}>
        {dowLabels.map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className={`grid ${cols} ${st ? "" : "gap-0.5"}`} style={st ? { gap: st.gap } : undefined}>
        {cells.map((d) => {
          const k = ymd(d);
          const list = byDay.get(k) ?? [];
          const inMonth = view === "week" || d.getMonth() === cursor.getMonth();
          if (!inMonth && st?.otherMonth === "hide") return <div key={k} aria-hidden />;
          const picked = !!selectedDay && k === selectedDay;
          const hol = holidays[k];
          const tip = [hol ? `🎌 ${hol}` : "", ...list.map((o) => o.title ?? `${o.no ?? "—"}${o.sub ? ` · ${o.sub}` : ""}`)].filter(Boolean).join("\n") || undefined;
          const dayCls = `w-4 shrink-0 font-semibold ${st ? "" : "text-[11px]"} ${k === today ? "text-indigo-700" : hol ? "text-rose-600" : "text-slate-500"}`;
          const dayStyle = st ? { fontSize: st.fontSize, color: k === today ? st.cToday : undefined } : undefined;
          return (
            <div key={k} data-cal-day={k} title={listRows ? (hol || undefined) : tip} {...dropProps(k)}
              {...(onPickDay ? { role: "button", tabIndex: 0, onClick: () => onPickDay(k), onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPickDay(k); } } } : {})}
              style={cellStyle(d, k, hol)}
              className={`${listRows ? `flex ${st ? "" : "min-h-[44px]"} flex-col items-stretch gap-0.5 p-0.5` : `flex ${st ? "" : "h-[30px]"} items-center gap-1 px-1`} min-w-0 ${st ? "" : `rounded-md ${hol ? "bg-rose-50" : inMonth ? "bg-slate-50" : ""} ${k === today ? "ring-1 ring-inset ring-indigo-400" : ""}`} ${inMonth ? "" : "opacity-40"} ${picked ? "!bg-indigo-50 ring-2 ring-inset ring-indigo-600" : ""} ${dragDay === k ? "!bg-emerald-50 ring-2 ring-inset ring-emerald-500" : ""} ${onPickDay ? "cursor-pointer hover:brightness-[0.97]" : ""}`}>
              {listRows ? (
                <span className="flex min-w-0 items-baseline gap-1">
                  <span className={dayCls} style={dayStyle}>{d.getDate()}</span>
                  {hol && <span className="min-w-0 truncate text-[9px] text-rose-500">{hol}</span>}
                </span>
              ) : <span className={dayCls} style={dayStyle}>{d.getDate()}</span>}
              {listRows ? (<>
                {(openDay === k ? list : list.slice(0, rowsN)).map(rowOf)}
                {list.length > rowsN && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); setOpenDay((cur) => (cur === k ? null : k)); }}
                    className="self-start rounded px-1 text-[9px] font-semibold text-slate-500 hover:bg-slate-100">{openDay === k ? "ย่อ" : `+${list.length - rowsN} งาน`}</button>
                )}
              </>) : (
              <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
                {list.slice(0, chipN).map((o) => (
                  <span key={o.id} className="min-w-0 truncate rounded px-1 text-[9px] font-semibold leading-4 text-white" style={{ backgroundColor: colorOf(o) ?? "#6366f1" }}>{cs.label === "code_image" ? (o.no ?? "—") : textOf(o)}</span>
                ))}
                {list.length > chipN && <span className="shrink-0 text-[9px] font-semibold text-slate-500">+{list.length - chipN}</span>}
              </div>
              )}
            </div>
          );
        })}
      </div>
      </>)}
    </div>
  );
  return (
    <div className="border border-slate-200 rounded-xl bg-white p-3">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        {nav(false)}
        <span className="ml-auto text-[12px] text-slate-500">เดือนนี้ <b className="text-slate-700">{monthDocs.length}</b> {unit}{monthTotal ? ` · ${money(monthTotal)}` : ""}</span>
        {gearBtn}
      </div>
      {panel}

      <div className={`grid ${cols} text-center text-[11px] text-slate-400 border-b border-slate-100 pb-1`}>
        {dowLabels.map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className={`grid ${cols} border-l border-t border-slate-100`}>
        {cells.map((d) => {
          const k = ymd(d);
          const list = byDay.get(k) ?? [];
          const inMonth = d.getMonth() === cursor.getMonth();
          const sum = list.reduce((n, o) => n + (Number(o.amount) || 0), 0);
          const past = disablePast && k < today;
          const pickable = !!onPickDay && !past;
          const picked = !!selectedDay && k === selectedDay;
          const hol = holidays[k];
          return (
            <div key={k} data-cal-day={k} {...dropProps(k)}
              {...(pickable ? { role: "button", tabIndex: 0, title: "เลือกวันนี้", onClick: () => onPickDay?.(k), onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPickDay?.(k); } } } : {})}
              className={`min-h-[104px] border-b border-r border-slate-100 p-1 ${hol ? "bg-rose-50/70" : inMonth ? "bg-white" : "bg-slate-50/60"} ${k === today ? "ring-2 ring-inset ring-indigo-400" : ""} ${picked ? "!bg-indigo-50 ring-2 ring-inset ring-indigo-600" : ""} ${pickable ? "cursor-pointer hover:bg-indigo-50/60" : ""} ${past && onPickDay ? "opacity-45 cursor-not-allowed" : ""} ${dragDay === k ? "!bg-emerald-50 ring-2 ring-inset ring-emerald-500" : ""}`}>
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-semibold ${k === today ? "text-indigo-700" : hol ? "text-rose-600" : inMonth ? "text-slate-600" : "text-slate-300"}`}>{d.getDate()}{hol && <span className="ml-1 text-[9px] font-normal text-rose-500">{hol}</span>}</span>
                {list.length > 0 && <span className="text-[9px] px-1 rounded bg-indigo-50 text-indigo-700">{list.length}{sum ? ` · ${money(sum)}` : ""}</span>}
              </div>
              <div className="space-y-0.5 mt-0.5 max-h-[86px] overflow-y-auto scrollbar-hide">
                {list.map((o) => {
                  const inner = (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: colorOf(o) ?? "#94a3b8" }} />
                        <span className="min-w-0 flex-1 text-[10px] font-semibold text-slate-700 truncate">{cs.label === "code_image" ? (o.no ?? "—") : textOf(o)}</span>
                        {o.approx && <span className="text-[9px] text-amber-500 shrink-0" title="วันโดยประมาณ">~</span>}
                      </div>
                      {o.sub && <div className="text-[9px] text-slate-400 truncate">{o.sub}</div>}
                    </>
                  );
                  const cls = "block w-full text-left rounded border border-slate-200 bg-white px-1 py-0.5 hover:border-indigo-300";
                  const tip = o.title ?? `${o.no ?? ""}${o.sub ? ` · ${o.sub}` : ""}${o.amount ? `\n${money(o.amount)}` : ""}`;
                  return o.href
                    ? <a key={o.id} href={o.href} title={tip} className={cls}>{inner}</a>
                    : <button key={o.id} type="button" onClick={(e) => { if (onPick) { e.stopPropagation(); onPick(o.id); } }} title={tip} className={cls}>{inner}</button>;
                })}
              </div>
            </div>
          );
        })}
      </div>
      {hint && <p className="text-[11px] text-slate-400 mt-2">{hint}</p>}
    </div>
  );
}
