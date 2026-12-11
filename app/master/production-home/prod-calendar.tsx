"use client";

/**
 * ปฏิทินงานผลิตบนแดชบอร์ดผลิต (รอบ 3 · ปรับรอบ 4 เจ้าของเลือก 2026-12-11)
 *   4 ชนิดสี: ส่งลูกค้า · ใบผลิตต้องเสร็จ · ช่างต้องส่งงานคืน · เลยกำหนด — ติ๊กเลือกชนิดที่โชว์ (lib/prod-calendar)
 *   จอคอม = ปฏิทินกลาง DocCalendar (เดือน/สัปดาห์) · มือถือ = แถบสัปดาห์ + รายการรายวัน ปัดซ้าย/ขวาเปลี่ยนสัปดาห์
 *   พับได้ (จำรายคน user_ui_prefs) — พับ = เหลือแถบสัปดาห์นี้แถวเดียว
 *   "ยังไม่มีวัน" = หน้าต่างลอยของกลาง FloatingPanel (ลากหัวย้าย · ลากมุมปรับขนาด · จำตำแหน่ง/ขนาดรายคน · ย่อเป็นปุ่มกลมบอกจำนวน)
 *     แท็บ ใบผลิต / งานที่ช่าง / ส่งลูกค้า · ค้นหา · ติ๊กหลายใบแล้วลากลงวันพร้อมกัน (ย้อนกลับทั้งชุด) · มือถือ = แตะใบ → "เลือกวัน" → แตะวัน
 *   ตั้งวันผ่าน API เดิม (สิทธิ์ + audit อยู่ที่นั่น): ใบผลิต /api/mo/set-due-date (internal_due_date) · ใบจ่ายงาน /api/mo/work-orders/<id> · ใบสั่งขาย /api/so-orders/due (วันรายบรรทัด)
 *   ส่งออก: JPEG เรียบ (SaveImageButton) · PDF ละเอียด = /print/prod-calendar
 *   ข้อมูลโหลดที่หน้าแม่ (useProdCal) — แถบ "วันนี้" ใช้ชุดเดียวกัน
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type DragEvent } from "react";
import { DocCalendar, useCalSettings, type CalDoc } from "@/components/doc-calendar";
import { SaveImageButton } from "@/components/report/save-image-button";
import { FloatingPanel } from "@/components/floating-panel";
import { HoverImage } from "@/components/hover-image";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useViewportLayout } from "@/components/device-view";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { CAL_KINDS, CAL_KIND_COLOR, PROD_CAL_DRAG, calKindLabel, eventKind, type CalKind, type ProdEvent } from "@/lib/prod-calendar";
import { buildProdCalendarImage } from "@/lib/prod-calendar-print";

export type ProdCalResp = { events: ProdEvent[]; today: string; can?: { mo: boolean; wo: boolean; so: boolean }; error: string | null };
const CAL_KEY = "production-home-cal";
const KINDS_KEY = "production-home-cal-kinds";
const ymdLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return ymdLocal(d); };
const weekOf = (s: string) => { const d = new Date(`${s}T00:00:00`); const mon = addDays(s, -((d.getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => addDays(mon, i)); };
const PAGE = 40;
const OVERDUE = "overdue";
const parseBool = (v: unknown) => (typeof v === "boolean" ? v : null);
type T = (th: string, en: string) => string;
type Base = ProdEvent["base"];

/** โหลดข้อมูลปฏิทิน (หน้าแม่เรียกครั้งเดียว ส่งให้ปฏิทิน + แถบวันนี้) */
export function useProdCal() {
  const t = useT();
  const [data, setData] = useState<ProdCalResp | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await apiFetch("/api/mo/prod-calendar");
      setData(await r.json());
    } catch { setData({ events: [], today: ymdLocal(new Date()), error: t("โหลดปฏิทินไม่สำเร็จ", "Couldn't load calendar") }); }
  }, [t]);
  useEffect(() => { const id = setTimeout(() => void load(), 700); return () => clearTimeout(id); }, [load]);
  return { data, load };
}

/** แถบ "วันนี้" 1 บรรทัด — กดแล้วเลื่อนไปปฏิทินวันนั้น */
export function TodayBar({ data, onGo }: { data: ProdCalResp | null; onGo: (target: { day: string; kinds?: CalKind[] }) => void }) {
  const t = useT();
  const today = data?.today ?? ymdLocal(new Date());
  const ev = data?.events ?? [];
  const so = ev.filter((e) => e.base === "so" && e.date === today).length;
  const wo = ev.filter((e) => e.base === "wo" && e.date === today).length;
  const mo = ev.filter((e) => e.base === "mo" && e.date === today).length;
  const late = ev.filter((e) => e.overdue).length;
  const Chip = ({ n, label, color, onClick }: { n: number; label: string; color: string; onClick: () => void }) => (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-xs hover:bg-slate-50 whitespace-nowrap">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />{label}<b className="tabular-nums">{data ? n : "…"}</b>
    </button>
  );
  return (
    <div className="flex items-center gap-2 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 [scrollbar-width:none]">
      <span className="shrink-0 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"><Icon value="i:calendar" />{t("วันนี้", "Today")}</span>
      <Chip n={so} label={t("ต้องส่งลูกค้า", "Deliver to customers")} color={CAL_KIND_COLOR.so} onClick={() => onGo({ day: today, kinds: ["so", "overdue"] })} />
      <Chip n={wo} label={t("ช่างต้องส่งคืน", "Workers return")} color={CAL_KIND_COLOR.wo} onClick={() => onGo({ day: today, kinds: ["wo", "overdue"] })} />
      <Chip n={mo} label={t("ใบผลิตต้องเสร็จ", "Production due")} color={CAL_KIND_COLOR.mo} onClick={() => onGo({ day: today, kinds: ["mo", "overdue"] })} />
      <Chip n={late} label={t("เลยกำหนด", "Overdue")} color={CAL_KIND_COLOR.overdue} onClick={() => onGo({ day: OVERDUE })} />
    </div>
  );
}

export type ProdCalendarHandle = { focus: (target: { day: string; kinds?: CalKind[] }) => void };

export const ProdCalendar = forwardRef<ProdCalendarHandle, {
  data: ProdCalResp | null; load: () => Promise<void>; onOpenMo: (moId: string) => void; onOpenSo: (orderId: string) => void;
}>(function ProdCalendar({ data, load, onOpenMo, onOpenSo }, ref) {
  const t = useT();
  const toast = useToast();
  const isPhone = useViewportLayout() === "phone";
  const rootRef = useRef<HTMLElement>(null);

  const today = data?.today ?? ymdLocal(new Date());
  const [cursor, setCursor] = useState(() => new Date());
  const [day, setDay] = useState<string | null>(null);
  const [kinds, setKindsState] = useState<Set<CalKind>>(() => {
    try { const v = JSON.parse(localStorage.getItem(KINDS_KEY) ?? "null"); if (Array.isArray(v)) return new Set(v.filter((x) => (CAL_KINDS as string[]).includes(x))); } catch { /* ignore */ }
    return new Set(CAL_KINDS);
  });
  const setKinds = (n: Set<CalKind>) => { setKindsState(n); try { localStorage.setItem(KINDS_KEY, JSON.stringify([...n])); } catch { /* ignore */ } };
  const toggleKind = (k: CalKind) => { const n = new Set(kinds); if (n.has(k)) n.delete(k); else n.add(k); setKinds(n); };
  const [cs, setCs] = useCalSettings(CAL_KEY);
  const setView = (view: "month" | "week") => setCs({ ...cs, view, custom: true });
  const [collapsed, setCollapsed] = useUserPref<boolean>("production_home_cal_collapsed", false, parseBool);
  const [floatOpen, setFloatOpen] = useState(false);
  /** มือถือ: ใบที่แตะเลือกไว้ รอแตะวัน */
  const [picking, setPicking] = useState<ProdEvent[] | null>(null);

  useImperativeHandle(ref, () => ({
    focus: ({ day: d, kinds: ks }) => {
      if (ks) { const n = new Set(kinds); ks.forEach((k) => n.add(k)); setKinds(n); }
      setDay(d);
      if (d !== OVERDUE) setCursor(new Date(`${d}T00:00:00`));
      if (collapsed) setCollapsed(false);
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  }), [kinds, collapsed, setCollapsed]); // eslint-disable-line react-hooks/exhaustive-deps

  const events = useMemo(() => (data?.events ?? []).filter((e) => kinds.has(eventKind(e))), [data, kinds]);
  const dated = useMemo(() => events.filter((e) => e.date), [events]);
  const undated = useMemo(() => (data?.events ?? []).filter((e) => !e.date), [data]);
  const docs: CalDoc[] = useMemo(() => dated
    .slice().sort((a, b) => Number(b.overdue) - Number(a.overdue))
    .map((e) => ({ id: e.key, no: e.no, sub: e.sku, date: e.date!, color: CAL_KIND_COLOR[eventKind(e)], image: e.image_url ?? null, label: `${e.no} · ${e.sku}`, title: `${calKindLabel(eventKind(e), t)} · ${e.no} · ${e.sku} ${e.name} × ${e.qty}` })), [dated, t]);
  const byKey = useMemo(() => new Map((data?.events ?? []).map((e) => [e.key, e])), [data]);
  const can = data?.can ?? { mo: false, wo: false, so: false };
  const canSet = useCallback((e: ProdEvent) => (e.base === "mo" ? can.mo : e.base === "wo" ? can.wo : can.so), [can.mo, can.wo, can.so]);

  /** ตั้ง/เลื่อน/ล้างวัน 1 ใบ */
  const callSet = useCallback(async (e: ProdEvent, date: string | null) => {
    const req = e.base === "mo"
      ? apiFetch("/api/mo/set-due-date", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: e.ref_id, internal_due_date: date, cascade: false }) })
      : e.base === "wo"
        ? apiFetch(`/api/mo/work-orders/${encodeURIComponent(e.ref_id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ due_date: date }) })
        : apiFetch("/api/so-orders/due", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ order_id: e.ref_id, lines: { [e.line_id ?? ""]: date } }] }) });
    const r = await req; const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) throw new Error(j?.error || t("ตั้งวันไม่สำเร็จ", "Couldn't set date"));
  }, [t]);
  /** ตั้งวันหลายใบพร้อมกัน → ย้อนกลับทั้งชุด */
  const setDates = useCallback(async (list: ProdEvent[], date: string | null) => {
    const ok = list.filter(canSet);
    if (!ok.length) { toast.error(t("คุณไม่มีสิทธิ์ตั้งวันของงานนี้", "You can't set this date")); return; }
    const done: ProdEvent[] = []; const fails: string[] = [];
    for (const e of ok) { try { await callSet(e, date); done.push(e); } catch (x) { fails.push(`${e.no}: ${(x as Error).message}`); } }
    if (fails.length) toast.error(t(`ตั้งวันไม่สำเร็จ ${fails.length} ใบ`, `${fails.length} failed`), { details: fails.join("\n") });
    if (done.length) {
      const label = done.length === 1 ? done[0].no : t(`${done.length} ใบ`, `${done.length} items`);
      toast.undo(date ? t(`ตั้งวัน ${label} เป็น ${date}`, `${label} set to ${date}`) : t(`ล้างวัน ${label}`, `Cleared ${label}`), async () => {
        const bad: string[] = [];
        for (const e of done) { try { await callSet(e, e.own_date); } catch (x) { bad.push(`${e.no}: ${(x as Error).message}`); } }
        if (bad.length) toast.error(t("ย้อนกลับไม่ครบ", "Undo incomplete"), { details: bad.join("\n") });
        await load();
      }, { ms: 10000 });
    }
    await load();
  }, [canSet, callSet, toast, t, load]);
  const setDate = useCallback((e: ProdEvent, date: string | null) => setDates([e], date), [setDates]);

  const onDropDay = (d: string, ev: DragEvent<HTMLDivElement>) => {
    const raw = ev.dataTransfer.getData(PROD_CAL_DRAG) || ev.dataTransfer.getData("text/plain");
    let keys: string[] = [];
    try { keys = raw.startsWith("[") ? (JSON.parse(raw) as string[]) : [raw]; } catch { keys = [raw]; }
    const list = keys.map((k) => byKey.get(k)).filter((e): e is ProdEvent => !!e);
    if (list.length) void setDates(list, d);
  };
  const pickDay = (d: string) => {
    if (picking?.length) { const list = picking; setPicking(null); void setDates(list, d); return; }
    setDay(d);
  };

  const ym = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  const imgHtml = useMemo(() => (data ? buildProdCalendarImage({ ym, events: data.events, kinds, today }) : null), [data, ym, kinds, today]);
  const dayList = useMemo(() => (day === OVERDUE ? dated.filter((e) => e.overdue).sort((a, b) => a.date!.localeCompare(b.date!)) : day ? dated.filter((e) => e.date === day) : []), [dated, day]);

  // มือถือ / พับ: แถบสัปดาห์ + ปัดเปลี่ยนสัปดาห์
  const [weekAnchor, setWeekAnchor] = useState<string>(() => ymdLocal(new Date()));
  const week = weekOf(day && day !== OVERDUE ? day : weekAnchor);
  const touchX = useRef<number | null>(null);
  const shiftWeek = (n: number) => { const a = addDays(week[0], n * 7); setWeekAnchor(a); if (!collapsed) setDay(a); };
  const countOn = (d: string) => dated.filter((e) => e.date === d);
  useEffect(() => { if (isPhone && !day && !collapsed) setDay(today); }, [isPhone, day, today, collapsed]);

  const weekStrip = (
    <div onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { const s0 = touchX.current; touchX.current = null; if (s0 == null) return; const dx = e.changedTouches[0].clientX - s0; if (Math.abs(dx) > 50) shiftWeek(dx < 0 ? 1 : -1); }}>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={t("สัปดาห์ก่อน", "Previous week")} onClick={() => shiftWeek(-1)} className="h-7 w-7 shrink-0 border rounded-md">‹</button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {week.map((d) => {
            const list = countOn(d); const late = list.some((e) => e.overdue);
            return (
              <button key={d} type="button" onClick={() => { if (collapsed && !picking) setCollapsed(false); pickDay(d); }}
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDropDay(d, e as unknown as DragEvent<HTMLDivElement>)}
                className={`rounded-lg border py-1 text-center ${picking ? "border-dashed border-indigo-400 bg-indigo-50" : day === d ? "border-slate-900 bg-slate-900 text-white" : d === today ? "border-indigo-400" : ""}`}>
                <div className="text-[10px] opacity-70">{new Date(`${d}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short" })}</div>
                <div className="text-sm font-semibold">{+d.slice(8, 10)}</div>
                <div className={`text-[10px] ${late ? "text-rose-500 font-semibold" : "opacity-70"}`}>{list.length || ""}</div>
              </button>
            );
          })}
        </div>
        <button type="button" aria-label={t("สัปดาห์ถัดไป", "Next week")} onClick={() => shiftWeek(1)} className="h-7 w-7 shrink-0 border rounded-md">›</button>
      </div>
      {isPhone && !collapsed && <div className="mt-1 text-center text-[11px] text-slate-400">{t("ปัดซ้าย/ขวาเพื่อเปลี่ยนสัปดาห์", "Swipe to change week")}</div>}
    </div>
  );

  return (
    <section ref={rootRef} className="border rounded-xl bg-white scroll-mt-16">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b">
        <button type="button" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed} title={collapsed ? t("กางปฏิทิน", "Expand calendar") : t("พับปฏิทิน", "Collapse calendar")}
          className="text-sm font-semibold text-slate-800 inline-flex items-center gap-1">
          <Icon name={collapsed ? "chevron-right" : "chevron-down"} /><Icon value="i:calendar" />{t("ปฏิทินงานผลิต", "Production calendar")}
        </button>
        <button type="button" onClick={() => setFloatOpen(true)}
          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100">
          <Icon value="i:calendar" />{t("ยังไม่มีวัน", "No date yet")} <b className="tabular-nums">{data ? undated.length.toLocaleString("th-TH") : "…"}</b>
        </button>
        {!collapsed && (
          <div className="flex flex-wrap gap-1">
            {CAL_KINDS.map((k) => (
              <button key={k} type="button" onClick={() => toggleKind(k)} aria-pressed={kinds.has(k)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs ${kinds.has(k) ? "bg-white text-slate-700" : "bg-slate-50 text-slate-400 line-through"}`}>
                <span className="w-2.5 h-2.5 rounded-sm" style={{ background: CAL_KIND_COLOR[k] }} />{calKindLabel(k, t)}
              </button>
            ))}
          </div>
        )}
        {!collapsed && (
          <div className="ml-auto flex items-center gap-1.5">
            {!isPhone && (
              <div className="inline-flex border rounded-md overflow-hidden text-xs">
                {(["month", "week"] as const).map((v) => (
                  <button key={v} type="button" onClick={() => setView(v)} className={`px-2 py-1 ${cs.view === v ? "bg-slate-900 text-white" : "hover:bg-slate-50"}`}>{v === "month" ? t("เดือน", "Month") : t("สัปดาห์", "Week")}</button>
                ))}
              </div>
            )}
            <SaveImageButton html={imgHtml} fileName={`ปฏิทินงานผลิต ${ym}`} pageWidthPx={1123} label={t("JPEG", "JPEG")} className="h-7 px-2 text-xs border rounded-md bg-white hover:bg-slate-50" />
            <a href={`/print/prod-calendar?ym=${ym}&k=${[...kinds].join(",")}`} target="_blank" rel="noopener" className="h-7 inline-flex items-center px-2 text-xs border rounded-md bg-white hover:bg-slate-50">
              {t("PDF ละเอียด ↗", "Detailed PDF ↗")}
            </a>
          </div>
        )}
      </div>

      {picking && (
        <div className="flex items-center gap-2 border-b bg-indigo-50 px-3 py-2 text-sm text-indigo-800">
          <Icon value="i:hand-click" />{t(`แตะวันที่ต้องการ เพื่อตั้งวัน ${picking.length} ใบ`, `Tap a day to set ${picking.length} item(s)`)}
          <button type="button" className="ml-auto text-xs underline" onClick={() => setPicking(null)}>{t("ยกเลิก", "Cancel")}</button>
        </div>
      )}
      {data?.error && <div className="px-3 py-2 text-sm text-rose-600">{data.error} <button type="button" className="underline" onClick={() => void load()}>{t("ลองใหม่", "Retry")}</button></div>}
      {!data && <div className="m-3 h-24 rounded-lg bg-slate-50 animate-pulse" />}

      {data && (
        <div className="p-3 space-y-3">
          {collapsed || isPhone || picking ? weekStrip : (
            <DocCalendar docs={docs} cursor={cursor} onCursor={setCursor} compact listRows={3} settingsKey={CAL_KEY}
              onPick={(id) => { const e = byKey.get(id); if (e?.date) setDay(e.date); }}
              onPickDay={pickDay} selectedDay={day === OVERDUE ? null : day} onDropDay={onDropDay} unit={t("งาน", "jobs")}
              wrapItem={(doc, node) => <div draggable onDragStart={(ev) => { ev.dataTransfer.setData(PROD_CAL_DRAG, doc.id); ev.dataTransfer.setData("text/plain", doc.id); }}>{node}</div>} />
          )}

          {day && !collapsed && (
            <div className="border rounded-lg">
              <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-t-lg text-sm font-medium">
                {day === OVERDUE ? t("งานเลยกำหนดทั้งหมด", "All overdue jobs") : new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long" })} · {dayList.length} {t("งาน", "jobs")}
                <button type="button" className="ml-auto text-xs text-slate-500 underline" onClick={() => setDay(null)}>{t("ปิด", "Close")}</button>
              </div>
              {!dayList.length && <div className="px-3 py-3 text-sm text-slate-400">{t("ไม่มีงานวันนี้", "No jobs on this day")}</div>}
              <div className="divide-y max-h-[480px] overflow-auto">{dayList.map((e) => <EventRow key={e.key} e={e} t={t} canSet={canSet(e)} onSet={setDate} onOpenMo={onOpenMo} onOpenSo={onOpenSo} showDate={day === OVERDUE} />)}</div>
            </div>
          )}
        </div>
      )}

      <UndatedFloat open={floatOpen} onClose={() => setFloatOpen(false)} undated={undated} t={t} canSet={canSet} isPhone={isPhone}
        onPickForDay={(list) => { setPicking(list); setFloatOpen(false); if (collapsed) setCollapsed(false); rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
        onSet={setDate} onOpenMo={onOpenMo} onOpenSo={onOpenSo} />
    </section>
  );
});

function EventRow({ e, t, canSet, onSet, onOpenMo, onOpenSo, showDate = false }: {
  e: ProdEvent; t: T; canSet: boolean; onSet: (e: ProdEvent, d: string | null) => Promise<void>; onOpenMo: (id: string) => void; onOpenSo: (id: string) => void; showDate?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const k = eventKind(e);
  return (
    <div className="flex items-start gap-2 px-3 py-2 text-sm">
      <HoverImage url={e.image_url ?? null} size={36} previewSize={240} caption={`${e.sku} · ${e.name}`} fallback={<Icon value="i:photo" className="text-slate-300" />} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="inline-flex items-center gap-1 text-xs px-1.5 rounded border" style={{ color: CAL_KIND_COLOR[k], borderColor: CAL_KIND_COLOR[k] }}>{calKindLabel(k, t)}</span>
          <span className="font-mono text-slate-800">{e.no}</span>
          {e.mo_no && e.mo_no !== e.no && <span className="font-mono text-xs text-slate-500">{e.mo_no}</span>}
          {showDate && e.date && <span className="text-xs text-rose-600">{e.date}</span>}
        </div>
        <div className="text-xs text-slate-600 truncate">{e.sku} · {e.name} × {e.qty.toLocaleString("th-TH")}</div>
        {e.who && <div className="text-xs text-slate-400 truncate">{e.who}</div>}
        <div className="flex flex-wrap gap-1.5 mt-1">
          {e.base === "so" && <button type="button" className="px-2 py-0.5 rounded border text-xs hover:bg-slate-50" onClick={() => onOpenSo(e.ref_id)}>{t("เปิดใบสั่งขาย", "Open sales order")}</button>}
          {e.base === "mo" && <button type="button" className="px-2 py-0.5 rounded border text-xs hover:bg-slate-50" onClick={() => onOpenMo(e.ref_id)}>{t("ดูใบสั่งผลิต", "View production order")}</button>}
          {e.base === "wo" && <a href={`/master/work-board?q=${encodeURIComponent(e.mo_no ?? e.no)}`} target="_blank" rel="noopener" className="px-2 py-0.5 rounded border text-xs hover:bg-slate-50">{t("ดูบอร์ด ↗", "Work board ↗")}</a>}
          {canSet && (picking
            ? <input type="date" autoFocus defaultValue={e.own_date ?? ""} className="border rounded px-1 text-xs"
                onChange={(ev) => { const v = ev.target.value; setPicking(false); if (v) void onSet(e, v); }} onBlur={() => setPicking(false)} />
            : <button type="button" className="px-2 py-0.5 rounded border text-xs hover:bg-slate-50" onClick={() => setPicking(true)}>{e.date ? t("เลื่อนวัน", "Move date") : t("ตั้งวัน", "Set date")}</button>)}
          {canSet && e.own_date && <button type="button" className="px-2 py-0.5 rounded border text-xs text-slate-500 hover:bg-slate-50" onClick={() => void onSet(e, null)}>{t("ล้างวัน", "Clear date")}</button>}
        </div>
      </div>
    </div>
  );
}

const TAB_LABEL = (b: Base, t: T) => (b === "mo" ? t("ใบผลิต", "Production") : b === "wo" ? t("งานที่ช่าง", "With workers") : t("ส่งลูกค้า", "Customer delivery"));

/** หน้าต่างลอย "ยังไม่มีวัน" — ของกลาง FloatingPanel */
function UndatedFloat({ open, onClose, undated, t, canSet, isPhone, onPickForDay, onSet, onOpenMo, onOpenSo }: {
  open: boolean; onClose: () => void; undated: ProdEvent[]; t: T; canSet: (e: ProdEvent) => boolean; isPhone: boolean;
  onPickForDay: (list: ProdEvent[]) => void; onSet: (e: ProdEvent, d: string | null) => Promise<void>; onOpenMo: (id: string) => void; onOpenSo: (id: string) => void;
}) {
  const [tab, setTab] = useState<Base>("mo");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const cnt = (b: Base) => undated.filter((e) => e.base === b).length;
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return undated.filter((e) => e.base === tab && (!s || `${e.no} ${e.mo_no ?? ""} ${e.sku} ${e.name} ${e.who}`.toLowerCase().includes(s)));
  }, [undated, tab, q]);
  useEffect(() => { setSel((cur) => new Set([...cur].filter((k) => undated.some((e) => e.key === k)))); }, [undated]);
  const toggle = (k: string) => setSel((cur) => { const n = new Set(cur); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const picked = undated.filter((e) => sel.has(e.key));
  const shown = list.slice(0, limit);
  const allShown = shown.length > 0 && shown.every((e) => sel.has(e.key));

  return (
    <FloatingPanel open={open} onClose={onClose} title={t("ยังไม่มีวัน", "No date yet")} width={400} height={520} userPrefKey="prod-cal-undated"
      minimizedBadge={undated.length.toLocaleString("th-TH")}
      footer={sel.size > 0 ? (
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium">{t(`เลือก ${sel.size} ใบ`, `${sel.size} selected`)}</span>
          {isPhone
            ? <button type="button" className="ml-auto rounded-md bg-slate-900 px-3 py-1.5 text-white" onClick={() => { onPickForDay(picked); setSel(new Set()); }}>{t("เลือกวัน →", "Pick a day →")}</button>
            : <span className="ml-auto text-slate-500">{t("ลากใบที่ติ๊กลงวันในปฏิทิน", "Drag the ticked items onto a day")}</span>}
          <button type="button" className="text-slate-500 underline" onClick={() => setSel(new Set())}>{t("ล้าง", "Clear")}</button>
        </div>
      ) : undefined}>
      <div className="sticky top-0 z-10 space-y-2 border-b bg-white px-3 py-2">
        <div className="flex gap-1">
          {(["mo", "wo", "so"] as Base[]).map((b) => (
            <button key={b} type="button" onClick={() => { setTab(b); setLimit(PAGE); }}
              className={`flex-1 rounded-md border px-2 py-1 text-xs ${tab === b ? "border-slate-900 bg-slate-900 text-white" : "hover:bg-slate-50"}`}>
              {TAB_LABEL(b, t)} <b className="tabular-nums">{cnt(b)}</b>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder={t("ค้นเลขใบ / สินค้า / ช่าง", "Search no. / product / worker")} className="min-w-0 flex-1 rounded-md border px-2 py-1 text-xs" />
          <label className="inline-flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap">
            <input type="checkbox" checked={allShown} onChange={() => setSel((cur) => { const n = new Set(cur); shown.forEach((e) => (allShown ? n.delete(e.key) : canSet(e) && n.add(e.key))); return n; })} />
            {t("ติ๊กทั้งหน้า", "Tick shown")}
          </label>
        </div>
        {!isPhone && <div className="text-[11px] text-slate-400">{t("ลากใบลงวันในปฏิทิน = ตั้งวัน · ติ๊กหลายใบแล้วลากใบไหนก็ได้ = ตั้งพร้อมกัน", "Drag onto a calendar day to set the date · tick several and drag any one to set them all")}</div>}
      </div>
      <div className="divide-y">
        {shown.map((e) => {
          const ok = canSet(e);
          return (
            <div key={e.key} draggable={ok && !isPhone}
              onDragStart={(ev) => { const keys = sel.has(e.key) && sel.size > 1 ? [...sel] : [e.key]; const v = keys.length > 1 ? JSON.stringify(keys) : keys[0]; ev.dataTransfer.setData(PROD_CAL_DRAG, v); ev.dataTransfer.setData("text/plain", v); }}
              onClick={() => { if (isPhone && ok) toggle(e.key); }}
              className={`flex items-start gap-2 px-3 py-2 text-sm ${ok && !isPhone ? "cursor-grab" : ""} ${sel.has(e.key) ? "bg-indigo-50" : ""}`}>
              <input type="checkbox" className="mt-1" disabled={!ok} checked={sel.has(e.key)} onChange={() => toggle(e.key)} onClick={(ev) => ev.stopPropagation()} aria-label={e.no} />
              <HoverImage url={e.image_url ?? null} size={32} previewSize={220} caption={`${e.sku} · ${e.name}`} fallback={<Icon value="i:photo" className="text-slate-300" />} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="font-mono text-xs text-slate-800">{e.no}</span>{e.mo_no && e.mo_no !== e.no && <span className="font-mono text-[11px] text-slate-400">{e.mo_no}</span>}</div>
                <div className="truncate text-xs text-slate-600">{e.sku} · {e.name} × {e.qty.toLocaleString("th-TH")}</div>
                {e.who && <div className="truncate text-[11px] text-slate-400">{e.who}</div>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1" onClick={(ev) => ev.stopPropagation()}>
                {ok && <input type="date" className="w-[120px] rounded border px-1 text-[11px]" aria-label={t("ตั้งวัน", "Set date")} onChange={(ev) => { if (ev.target.value) void onSet(e, ev.target.value); }} />}
                {e.base === "mo" && <button type="button" className="text-[11px] text-blue-700 underline" onClick={() => onOpenMo(e.ref_id)}>{t("ดูใบ", "View")}</button>}
                {e.base === "so" && <button type="button" className="text-[11px] text-blue-700 underline" onClick={() => onOpenSo(e.ref_id)}>{t("ดูใบ", "View")}</button>}
              </div>
            </div>
          );
        })}
        {!list.length && <div className="px-3 py-6 text-center text-sm text-slate-400">{q ? t("ไม่พบ ลองคำค้นอื่น", "No match — try another search") : t("ไม่มีรายการ — ทุกใบมีวันแล้ว", "Nothing here — every item has a date")}</div>}
        {list.length > limit && <button type="button" className="w-full py-2 text-xs text-indigo-700 hover:bg-slate-50" onClick={() => setLimit((l) => l + PAGE)}>{t(`ดูเพิ่ม (เหลือ ${list.length - limit})`, `Show more (${list.length - limit} left)`)}</button>}
      </div>
    </FloatingPanel>
  );
}
