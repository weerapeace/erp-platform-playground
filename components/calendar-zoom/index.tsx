"use client";

/**
 * 🔍 ซูมปฏิทิน (ของกลาง) — Ctrl + ลูกกลิ้ง / สองนิ้วถ่าง-หุบ = เปลี่ยนระดับ สัปดาห์ ↔ เดือน ↔ 3 เดือน ↔ ปี
 * --------------------------------------------------------------------------
 * สร้าง 2026-12-12 (เจ้าของสั่ง) · ค้นทะเบียนแล้ว: ตัวจับ Ctrl+ลูกกลิ้งมีแล้ว (useCtrlWheel ของมุมมองการ์ดกลาง) → ใช้ตัวนั้น
 *   แต่ยังไม่มีตัวจัด "ระดับซูมปฏิทิน + ภาพรวมรายเดือน" → ทำที่นี่ ให้ DocCalendar + ScheduleBoard ใช้ร่วมกัน (ห้ามทำปฏิทินตัวใหม่)
 *
 * ใช้ (ปฏิทินกลางใส่ให้เองแล้ว — หน้าโมดูลไม่ต้องเรียกตรง):
 *   const [level, setLevel] = useZoomMemory("my-cal", "month");      // จำระดับต่อหน้า (เครื่องนี้)
 *   const zoom = useCalendarZoom({ level, onZoom: (next, target) => { … เลื่อนไปเดือน/วันที่ชี้ … ; setLevel(next); } });
 *   <div ref={zoom.ref} className="relative"> … {zoom.badge} </div>
 *   <ZoomLevelSwitch level={level} onChange={(l) => setLevel(l)} />
 *   <CalendarOverview mode="year" cursor={cursor} count={(day) => n} onDay={…} onOpenMonth={…} />
 *
 * - ซูมรอบจุดที่เมาส์ชี้: อ่าน data-cal-day="YYYY-MM-DD" / data-cal-month="YYYY-MM" ใต้เมาส์ → ส่งเป็น target
 * - กัน Ctrl+ลูกกลิ้งเฉพาะบนปฏิทิน (นอกปฏิทินซูมหน้าเว็บได้ปกติ) · ทัชแพดบีบนิ้ว/หมุนรัว = ขยับทีละ 1 ระดับ
 * - มือถือ: สองนิ้วถ่าง = ซูมเข้า · หุบ = ซูมออก (1 ครั้งต่อการบีบ) · กล่องตั้ง touch-action: pan-x pan-y (หน้าไม่ซูมตาม)
 * - คงความสูงกล่องปฏิทินไว้ตอนซูม (เจ้าของขอ 2026-12-20): ซูมเข้าแล้วกล่องไม่หดลง → เมาส์ยังอยู่บนปฏิทิน ซูมต่อได้ไม่หลุด
 *   (สูงได้มากขึ้นถ้าระดับใหม่ยาวกว่า · ไม่หดกลับจนกว่าจะปิด/เปิดหน้าใหม่)
 * - ป้ายบอกระดับลอยกลางชั่วครู่ + คำใบ้ครั้งแรกครั้งเดียวต่อเครื่อง
 * ห้ามใช้: กระดาน/รูปที่ซูมเป็นเปอร์เซ็นต์ (ใช้ board-kit / ZoomBox) · ไทม์ไลน์ช่วงเวลา (PeriodTimeline ยืด/หดช่องวันเอง)
 */
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { usePathname } from "next/navigation";
import { useCtrlWheel } from "@/components/gallery-columns/ctrl-wheel";
import { useLang, useT } from "@/components/i18n";

/** "day" = วันเดียว (ปฏิทินที่วาดเองได้ เช่น BoardCalendar · ส่งใน levels เอง — ไม่อยู่ในค่าเริ่ม) */
export type CalZoomLevel = "day" | "week" | "month" | "quarter" | "year";
export const CAL_ZOOM_LEVELS: readonly CalZoomLevel[] = ["week", "month", "quarter", "year"];
/** สิ่งที่เมาส์/นิ้วชี้อยู่ตอนซูม — day = YYYY-MM-DD · month = YYYY-MM */
export type CalZoomTarget = { day?: string; month?: string };

export const isCalZoomLevel = (v: unknown): v is CalZoomLevel => typeof v === "string" && (["day", ...CAL_ZOOM_LEVELS] as string[]).includes(v);
export function calZoomLabel(l: CalZoomLevel, t: (th: string, en: string) => string) {
  return l === "day" ? t("วัน", "Day") : l === "week" ? t("สัปดาห์", "Week") : l === "month" ? t("เดือน", "Month") : l === "quarter" ? t("3 เดือน", "3 months") : t("ปี", "Year");
}

const readLS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeLS = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ไม่มีที่เก็บ = ไม่จำ */ } };
const HINT_KEY = "erp_cal_zoom_hint";

/** จำระดับซูมต่อหน้า (ต่อเครื่อง) — key = หน้า + id ของปฏิทิน · initial = ค่าก่อนเคยเลือก */
export function useZoomMemory(id: string, initial: CalZoomLevel = "month", enabled = true): [CalZoomLevel, (l: CalZoomLevel) => void] {
  const path = usePathname() || "";
  const key = `erp_cal_zoom:${path}:${id}`;
  const [level, setState] = useState<CalZoomLevel>(initial);
  useEffect(() => {
    if (!enabled) return;
    const v = readLS(key);
    if (isCalZoomLevel(v)) setState(v);
  }, [key, enabled]);
  const set = useCallback((l: CalZoomLevel) => { setState(l); if (enabled) writeLS(key, l); }, [key, enabled]);
  return [level, set];
}

const targetOf = (el: Element | null): CalZoomTarget => {
  const d = el?.closest("[data-cal-day]")?.getAttribute("data-cal-day") ?? undefined;
  const m = el?.closest("[data-cal-month]")?.getAttribute("data-cal-month") ?? undefined;
  return { day: d || undefined, month: m || (d ? d.slice(0, 7) : undefined) };
};

/** ตัวจับซูมปฏิทิน — ผูก ref ที่กล่องปฏิทิน (กล่องต้อง relative ให้ป้ายลอยอยู่กลาง) · level = null → ไม่รับซูม */
export function useCalendarZoom({ level, onZoom, enabled = true, levels = CAL_ZOOM_LEVELS }: {
  level: CalZoomLevel | null;
  onZoom: (next: CalZoomLevel, target: CalZoomTarget) => void;
  enabled?: boolean;
  levels?: readonly CalZoomLevel[];
}) {
  const t = useT();
  const [flash, setFlash] = useState<{ text: string; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, ms = 800) => {
    setFlash((f) => ({ text, n: (f?.n ?? 0) + 1 }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(null), ms);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const boxRef = useRef<HTMLElement | null>(null);   // กล่องปฏิทิน — ล็อกความสูงตอนซูม
  const stateRef = useRef({ level, onZoom, levels, t });
  stateRef.current = { level, onZoom, levels, t };
  // dir 1 = ซูมออก (เห็นกว้างขึ้น) · -1 = ซูมเข้า
  const step = useCallback((dir: 1 | -1, el: Element | null) => {
    const { level: cur, onZoom: go, levels: lv, t: tt } = stateRef.current;
    if (!cur) return;
    const i = lv.indexOf(cur);
    const next = lv[i + dir];
    if (i < 0 || !next) { show(dir > 0 ? tt("ไกลสุดแล้ว", "Fully zoomed out") : tt("ใกล้สุดแล้ว", "Fully zoomed in")); return; }
    show(calZoomLabel(next, tt));
    // คงความสูงเดิม: จดความสูงก่อนเปลี่ยนระดับ แล้วตั้งเป็นความสูงขั้นต่ำ (ไม่หดตามระดับที่สั้นกว่า)
    const box = boxRef.current;
    if (box) { const h = box.offsetHeight; const prev = parseFloat(box.style.minHeight) || 0; if (h > prev) box.style.minHeight = `${h}px`; }
    go(next, targetOf(el));
  }, [show]);

  const on = enabled && level != null;
  const wheelRef = useCtrlWheel((dir, e) => step(dir, e.target instanceof Element ? e.target : null), on, { gapMs: 150, minDelta: 40, idleMs: 260, maxLockMs: 650 });

  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);
  const ref = useCallback((el: HTMLElement | null) => {
    wheelRef(el);
    boxRef.current = el;
    detach.current?.(); detach.current = null;
    if (!el || !on) return;
    const prevTouch = el.style.touchAction;
    el.style.touchAction = "pan-x pan-y";   // สองนิ้วบนปฏิทิน = ซูมปฏิทิน ไม่ใช่ซูมหน้า
    let d0 = 0, done = false;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const ts = (e: TouchEvent) => { if (e.touches.length === 2) { d0 = dist(e.touches); done = false; } };
    const tm = (e: TouchEvent) => {
      if (e.touches.length !== 2 || done || !d0) return;
      const r = dist(e.touches) / d0;
      if (r < 1.3 && r > 0.75) return;
      done = true;
      const x = (e.touches[0].clientX + e.touches[1].clientX) / 2, y = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      step(r > 1 ? -1 : 1, document.elementFromPoint(x, y));
    };
    const te = (e: TouchEvent) => { if (e.touches.length < 2) d0 = 0; };
    // คำใบ้ครั้งแรก (ครั้งเดียวต่อเครื่อง)
    const hint = (touch: boolean) => {
      if (readLS(HINT_KEY)) return;
      writeLS(HINT_KEY, "1");
      const tt = stateRef.current.t;
      show(touch ? tt("ใช้สองนิ้วถ่าง/หุบ เพื่อซูมปฏิทิน", "Pinch to zoom the calendar") : tt("Ctrl + หมุนลูกกลิ้ง = ซูมปฏิทิน", "Ctrl + scroll to zoom the calendar"), 2600);
    };
    const me = () => { if (window.matchMedia?.("(pointer: fine)").matches) hint(false); };
    const th = () => hint(true);
    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchmove", tm, { passive: true });
    el.addEventListener("touchend", te, { passive: true });
    el.addEventListener("mouseenter", me);
    el.addEventListener("touchstart", th, { passive: true, once: true });
    detach.current = () => {
      el.style.touchAction = prevTouch;
      el.removeEventListener("touchstart", ts); el.removeEventListener("touchmove", tm); el.removeEventListener("touchend", te);
      el.removeEventListener("mouseenter", me); el.removeEventListener("touchstart", th);
    };
  }, [wheelRef, on, step, show]);

  const badge = flash ? (
    <div key={flash.n} aria-live="polite" className="pointer-events-none absolute left-1/2 top-1/3 z-30 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-sm font-semibold text-slate-700 shadow-lg">
      {flash.text}
    </div>
  ) : null;
  return { ref, badge, flash: show };
}

/** ปุ่มสลับระดับ (สำหรับคนไม่ใช้เมาส์) — ชี้แล้วบอกว่า Ctrl + ลูกกลิ้งก็ได้ */
export function ZoomLevelSwitch({ level, onChange, levels = CAL_ZOOM_LEVELS, size = "md", className = "", variant = "buttons" }: {
  level: CalZoomLevel; onChange: (l: CalZoomLevel) => void; levels?: readonly CalZoomLevel[]; size?: "sm" | "md"; className?: string;
  /** "menu" = ปุ่มเล็กอันเดียว (เลือกจากรายการ) — หัวปฏิทินที่ที่แคบ/ไม่อยากรก (หน้าแผนก QC ขอ 2026-12-20) */
  variant?: "buttons" | "menu";
}) {
  const t = useT();
  if (variant === "menu") return (
    <span className={`relative inline-flex shrink-0 items-center ${className}`} data-no-split title={t("ระดับการดูปฏิทิน · Ctrl + หมุนลูกกลิ้งบนปฏิทินก็ได้", "Calendar zoom · Ctrl + wheel on the calendar also works")}>
      <select value={level} onChange={(e) => onChange(e.target.value as CalZoomLevel)} aria-label={t("ระดับการดูปฏิทิน", "Calendar zoom level")}
        className={`${size === "sm" ? "h-7 text-[11px]" : "h-8 text-xs"} cursor-pointer appearance-none rounded-lg border border-slate-200 bg-white pl-2.5 pr-7 font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-300`}>
        {levels.map((l) => <option key={l} value={l}>{calZoomLabel(l, t)}</option>)}
      </select>
      {/* ลูกศรวาดเอง — ไม่ดึง Icon (ไฟล์นี้ต้องเบา · เทสต์ไม่มีฐานข้อมูล) */}
      <svg aria-hidden viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-2 text-slate-400"><path d="M6 9l6 6l6 -6" /></svg>
    </span>
  );
  return (
    <div role="group" aria-label={t("ระดับการดูปฏิทิน", "Calendar zoom level")} title={t("Ctrl + หมุนลูกกลิ้งบนปฏิทิน (มือถือ: สองนิ้วถ่าง/หุบ) เพื่อซูมได้", "Ctrl + scroll on the calendar (phone: pinch) to zoom")}
      className={`inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 ${className}`} data-no-split>
      {levels.map((l) => (
        <button key={l} type="button" onClick={() => onChange(l)} aria-pressed={level === l}
          className={`${size === "sm" ? "h-5 px-1.5 text-[10px]" : "h-7 px-2.5 text-xs"} whitespace-nowrap rounded-md ${level === l ? "bg-white font-medium text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
          {calZoomLabel(l, t)}
        </button>
      ))}
    </div>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const ymdOf = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
// สีเข้ม-อ่อนตามจำนวนงาน (ม่วงเดียวกับปฏิทินกลาง)
const HEAT = ["#ede9fe", "#c4b5fd", "#a78bfa", "#7c3aed", "#5b21b6"];
export const calHeat = (n: number) => (n <= 0 ? null : n === 1 ? 0 : n === 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4);

/** เดือนที่ภาพรวมโชว์ — 3 เดือน = เดือนก่อน/เดือนนี้/เดือนหน้า (เดือนที่ชี้อยู่ตรงกลาง) · ปี = ม.ค.–ธ.ค. */
export function overviewMonths(mode: "quarter" | "year", cursor: Date): { y: number; m: number }[] {
  if (mode === "year") return Array.from({ length: 12 }, (_, m) => ({ y: cursor.getFullYear(), m }));
  return [-1, 0, 1].map((o) => { const d = new Date(cursor.getFullYear(), cursor.getMonth() + o, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
}
/** ช่วงวันที่ภาพรวมครอบคลุม (YYYY-MM-DD) — ให้หน้าโหลดข้อมูลพอ */
export function overviewRange(mode: "quarter" | "year", cursor: Date): { from: string; to: string } {
  const ms = overviewMonths(mode, cursor);
  const a = ms[0], b = ms[ms.length - 1];
  return { from: ymdOf(a.y, a.m, 1), to: ymdOf(b.y, b.m, new Date(b.y, b.m + 1, 0).getDate()) };
}
/** ชื่อช่วงบนแถบเลื่อน เช่น "พ.ย. – ม.ค. 2570" / "ปี 2569" */
export function overviewTitle(mode: "quarter" | "year", cursor: Date, locale: string, t: (th: string, en: string) => string) {
  if (mode === "year") return `${t("ปี", "Year")} ${cursor.toLocaleDateString(locale, { year: "numeric" }).replace(/[^\d]/g, "")}`;
  const ms = overviewMonths(mode, cursor);
  const a = new Date(ms[0].y, ms[0].m, 1), b = new Date(ms[2].y, ms[2].m, 1);
  return `${a.toLocaleDateString(locale, { month: "short" })} – ${b.toLocaleDateString(locale, { month: "short", year: "numeric" })}`;
}

/**
 * ภาพรวมรายเดือนแบบย่อ (ระดับ 3 เดือน / ปี) — ช่องวันเป็นสีเข้ม-อ่อนตามจำนวนงาน
 *   3 เดือน = เลขจำนวนงานในช่อง (วันว่างโชว์เลขวันจาง ๆ) · ปี = สีอย่างเดียว ชี้แล้วขึ้นจำนวน
 *   กดวัน = onDay (เลือกวัน) · ดับเบิลคลิกเดือน / กดชื่อเดือน = onOpenMonth (ซูมเข้าไปดูเดือนนั้น)
 */
export function CalendarOverview({ mode, cursor, count, onDay, onOpenMonth, selectedDay, isDisabled, weekStart = 1, holidays, dropProps, unit, columns, dense = false }: {
  mode: "quarter" | "year";
  cursor: Date;
  /** จำนวนงานของวัน (YYYY-MM-DD) */
  count: (day: string) => number;
  onDay?: (day: string) => void;
  onOpenMonth: (y: number, m: number) => void;
  selectedDay?: string | null;
  /** วันที่กดไม่ได้ (เช่น วันที่ผ่านไปแล้ว) */
  isDisabled?: (day: string) => boolean;
  /** วันแรกของสัปดาห์ 0 = อาทิตย์ · 1 = จันทร์ */
  weekStart?: number;
  holidays?: Record<string, string>;
  /** ลากของมาวางบนช่องวันในภาพรวม */
  dropProps?: (day: string) => { onDragOver?: (e: DragEvent<HTMLElement>) => void; onDragLeave?: (e: DragEvent<HTMLElement>) => void; onDrop?: (e: DragEvent<HTMLElement>) => void };
  unit?: string;
  /** บังคับจำนวนเดือนต่อแถว (ไม่ใส่ = ตามความกว้างจอ) */
  columns?: number;
  /** ช่องแคบ (ปฏิทินย่อ) */
  dense?: boolean;
}) {
  const t = useT();
  const { lang } = useLang();
  const locale = lang === "en" ? "en-US" : "th-TH";
  const u = unit ?? t("งาน", "items");
  const now = new Date();
  const today = ymdOf(now.getFullYear(), now.getMonth(), now.getDate());
  const dowAll = lang === "en" ? ["S", "M", "T", "W", "T", "F", "S"] : ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
  const dow = Array.from({ length: 7 }, (_, i) => dowAll[(i + weekStart) % 7]);
  const months = overviewMonths(mode, cursor);
  const gridCls = columns ? "" : mode === "quarter" ? (dense ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 md:grid-cols-3") : (dense ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-4");
  const cellH = mode === "quarter" ? (dense ? "h-6" : "h-8") : (dense ? "h-3.5" : "h-5");
  const fs = mode === "quarter" ? "text-[11px]" : "text-[9px]";

  return (
    <div>
      <div className={`grid gap-2 ${gridCls}`} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
        {months.map(({ y, m }) => {
          const first = new Date(y, m, 1);
          const lead = (first.getDay() - weekStart + 7) % 7;
          const dim = new Date(y, m + 1, 0).getDate();
          let total = 0;
          for (let d = 1; d <= dim; d++) total += count(ymdOf(y, m, d));
          const isCur = mode === "year" && m === cursor.getMonth();
          return (
            <div key={`${y}-${m}`} data-cal-month={`${y}-${pad2(m + 1)}`} onDoubleClick={() => onOpenMonth(y, m)}
              title={t("ดับเบิลคลิก = ซูมเข้าไปดูเดือนนี้", "Double-click to open this month")}
              className={`min-w-0 rounded-lg border p-1.5 ${isCur ? "border-violet-300 bg-violet-50/40" : "border-slate-200 bg-white"} hover:border-violet-300`}>
              <button type="button" onClick={() => onOpenMonth(y, m)} className="mb-1 flex w-full items-baseline gap-1 rounded text-left hover:text-violet-700">
                <span className="text-xs font-semibold text-slate-700">{first.toLocaleDateString(locale, { month: mode === "year" ? "short" : "long", year: mode === "year" ? undefined : "numeric" })}</span>
                <span className="ml-auto shrink-0 text-[10px] text-slate-400">{total ? `${total} ${u}` : ""}</span>
              </button>
              <div className="grid grid-cols-7 gap-px text-center">
                {mode === "quarter" && dow.map((w, i) => <div key={i} className="text-[9px] text-slate-400">{w}</div>)}
                {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} />)}
                {Array.from({ length: dim }, (_, i) => {
                  const k = ymdOf(y, m, i + 1);
                  const n = count(k);
                  const h = calHeat(n);
                  const dis = isDisabled?.(k) ?? false;
                  const hol = holidays?.[k];
                  const tip = `${new Date(y, m, i + 1).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })} · ${n} ${u}${hol ? ` · ${hol}` : ""}`;
                  return (
                    <button key={k} type="button" data-cal-day={k} title={tip} aria-label={tip} disabled={dis}
                      onClick={() => onDay?.(k)} {...(dropProps ? dropProps(k) : {})}
                      style={h != null ? { backgroundColor: HEAT[h], color: h >= 3 ? "#fff" : "#4c1d95" } : undefined}
                      className={`${cellH} ${fs} flex min-w-0 items-center justify-center rounded-[3px] leading-none tabular-nums ${h == null ? (hol ? "bg-rose-50 text-rose-400" : "bg-slate-50 text-slate-400") : "font-semibold"} ${k === today ? "ring-1 ring-inset ring-indigo-500" : ""} ${selectedDay === k ? "!ring-2 ring-indigo-700" : ""} ${dis ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:brightness-95"}`}>
                      {mode === "quarter" ? (n > 0 ? n : i + 1) : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
        <span>{t("น้อย", "Fewer")}</span>
        {HEAT.map((c) => <span key={c} className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: c }} aria-hidden />)}
        <span>{t("มาก", "More")}</span>
        <span className="ml-2">{mode === "quarter" ? t("ตัวเลข = จำนวนงานต่อวัน · ", "Number = items per day · ") : t("ชี้วัน = ดูจำนวน · ", "Hover a day for its count · ")}{t("ดับเบิลคลิกเดือน = ซูมเข้า", "double-click a month to zoom in")}</span>
      </div>
    </div>
  );
}

