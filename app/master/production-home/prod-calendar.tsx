"use client";

/**
 * ปฏิทินงานผลิตบนแดชบอร์ดผลิต (เจ้าของเลือก 2026-12-10 รอบ 3)
 *   4 ชนิดสี: ส่งลูกค้า · ใบผลิตต้องเสร็จ · ช่างต้องส่งงานคืน · เลยกำหนด — ติ๊กเลือกชนิดที่โชว์ (lib/prod-calendar)
 *   จอคอม = ปฏิทินกลาง DocCalendar (เดือน/สัปดาห์) · มือถือ = แถบสัปดาห์ + รายการรายวัน ปัดซ้าย/ขวาเปลี่ยนสัปดาห์
 *   ถาด "ยังไม่มีวัน" → ลากลงวัน (จอคอม) หรือกด "ตั้งวัน" = ตั้งวัน · กดวัน = รายการวันนั้น + ปุ่มจัดการ/เลื่อนวัน · ทุกการตั้งวันย้อนกลับได้
 *   ตั้งวันผ่าน API เดิม (สิทธิ์ + audit อยู่ที่นั่น): ใบผลิต /api/mo/set-due-date (internal_due_date) · ใบจ่ายงาน /api/mo/work-orders/<id> · ใบสั่งขาย /api/so-orders/due (วันรายบรรทัด)
 *   ส่งออก: JPEG เรียบ (SaveImageButton) · PDF ละเอียด = /print/prod-calendar
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { DocCalendar, useCalSettings, type CalDoc } from "@/components/doc-calendar";
import { SaveImageButton } from "@/components/report/save-image-button";
import { HoverImage } from "@/components/hover-image";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useViewportLayout } from "@/components/device-view";
import { apiFetch } from "@/lib/api";
import { CAL_KINDS, CAL_KIND_COLOR, PROD_CAL_DRAG, calKindLabel, eventKind, type CalKind, type ProdEvent } from "@/lib/prod-calendar";
import { buildProdCalendarImage } from "@/lib/prod-calendar-print";

type Resp = { events: ProdEvent[]; today: string; can?: { mo: boolean; wo: boolean; so: boolean }; error: string | null };
const CAL_KEY = "production-home-cal";
const KINDS_KEY = "production-home-cal-kinds";
const ymdLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return ymdLocal(d); };
const weekOf = (s: string) => { const d = new Date(`${s}T00:00:00`); const mon = addDays(s, -((d.getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => addDays(mon, i)); };
const TRAY_PAGE = 40;

export function ProdCalendar({ onOpenMo, onOpenSo }: { onOpenMo: (moId: string) => void; onOpenSo: (orderId: string) => void }) {
  const t = useT();
  const toast = useToast();
  const isPhone = useViewportLayout() === "phone";
  const [data, setData] = useState<Resp | null>(null);
  const load = useCallback(async () => {
    try { const r = await apiFetch("/api/mo/prod-calendar"); setData(await r.json()); } catch { setData({ events: [], today: ymdLocal(new Date()), error: t("โหลดปฏิทินไม่สำเร็จ", "Couldn't load calendar") }); }
  }, [t]);
  useEffect(() => { const id = setTimeout(() => void load(), 900); return () => clearTimeout(id); }, [load]);

  const today = data?.today ?? ymdLocal(new Date());
  const [cursor, setCursor] = useState(() => new Date());
  const [day, setDay] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Set<CalKind>>(() => {
    try { const v = JSON.parse(localStorage.getItem(KINDS_KEY) ?? "null"); if (Array.isArray(v)) return new Set(v.filter((x) => (CAL_KINDS as string[]).includes(x))); } catch { /* ignore */ }
    return new Set(CAL_KINDS);
  });
  const toggleKind = (k: CalKind) => setKinds((cur) => { const n = new Set(cur); if (n.has(k)) n.delete(k); else n.add(k); try { localStorage.setItem(KINDS_KEY, JSON.stringify([...n])); } catch { /* ignore */ } return n; });
  const [cs, setCs] = useCalSettings(CAL_KEY);
  const setView = (view: "month" | "week") => setCs({ ...cs, view, custom: true });

  const events = useMemo(() => (data?.events ?? []).filter((e) => kinds.has(eventKind(e))), [data, kinds]);
  const dated = useMemo(() => events.filter((e) => e.date), [events]);
  const undated = useMemo(() => (data?.events ?? []).filter((e) => !e.date && kinds.has(e.base)), [data, kinds]);
  const docs: CalDoc[] = useMemo(() => dated
    .slice().sort((a, b) => Number(b.overdue) - Number(a.overdue))
    .map((e) => ({ id: e.key, no: e.no, sub: e.sku, date: e.date!, color: CAL_KIND_COLOR[eventKind(e)], image: e.image_url ?? null, label: `${e.no} · ${e.sku}`, title: `${calKindLabel(eventKind(e), t)} · ${e.no} · ${e.sku} ${e.name} × ${e.qty}` })), [dated, t]);
  const byKey = useMemo(() => new Map((data?.events ?? []).map((e) => [e.key, e])), [data]);
  const can = data?.can ?? { mo: false, wo: false, so: false };
  const canSet = (e: ProdEvent) => (e.base === "mo" ? can.mo : e.base === "wo" ? can.wo : can.so);

  /** ตั้ง/เลื่อน/ล้างวัน → ย้อนกลับได้ */
  const callSet = async (e: ProdEvent, date: string | null) => {
    const req = e.base === "mo"
      ? apiFetch("/api/mo/set-due-date", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: e.ref_id, internal_due_date: date, cascade: false }) })
      : e.base === "wo"
        ? apiFetch(`/api/mo/work-orders/${encodeURIComponent(e.ref_id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ due_date: date }) })
        : apiFetch("/api/so-orders/due", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ order_id: e.ref_id, lines: { [e.line_id ?? ""]: date } }] }) });
    const r = await req; const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) throw new Error(j?.error || t("ตั้งวันไม่สำเร็จ", "Couldn't set date"));
  };
  const setDate = async (e: ProdEvent, date: string | null) => {
    if (!canSet(e)) { toast.error(t("คุณไม่มีสิทธิ์ตั้งวันของงานนี้", "You can't set this date")); return; }
    const before = e.own_date;
    try {
      await callSet(e, date);
      toast.undo(date ? t(`ตั้งวัน ${e.no} เป็น ${date}`, `${e.no} set to ${date}`) : t(`ล้างวัน ${e.no}`, `Cleared ${e.no}`), async () => { try { await callSet(e, before); await load(); } catch (x) { toast.error((x as Error).message); } });
      await load();
    } catch (x) { toast.error((x as Error).message); }
  };
  const onDropDay = (d: string, ev: DragEvent<HTMLDivElement>) => {
    const key = ev.dataTransfer.getData(PROD_CAL_DRAG) || ev.dataTransfer.getData("text/plain");
    const e = byKey.get(key);
    if (e) void setDate(e, d);
  };

  const ym = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  const imgHtml = useMemo(() => (data ? buildProdCalendarImage({ ym, events: data.events, kinds, today }) : null), [data, ym, kinds, today]);
  const dayList = useMemo(() => (day ? dated.filter((e) => e.date === day) : []), [dated, day]);

  // มือถือ: แถบสัปดาห์ + ปัดเปลี่ยนสัปดาห์
  const [weekAnchor, setWeekAnchor] = useState<string>(() => ymdLocal(new Date()));
  const week = weekOf(day ?? weekAnchor);
  const touchX = useRef<number | null>(null);
  const shiftWeek = (n: number) => { const a = addDays(week[0], n * 7); setWeekAnchor(a); setDay(a); };
  const countOn = (d: string) => dated.filter((e) => e.date === d);
  // มือถือเปิดมาเห็นรายการของวันนี้เลย
  useEffect(() => { if (isPhone && !day) setDay(today); }, [isPhone, day, today]);

  return (
    <section className="border rounded-xl bg-white">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b">
        <h2 className="text-sm font-semibold text-slate-800 inline-flex items-center gap-1"><Icon value="i:calendar" />{t("ปฏิทินงานผลิต", "Production calendar")}</h2>
        <div className="flex flex-wrap gap-1">
          {CAL_KINDS.map((k) => (
            <button key={k} type="button" onClick={() => toggleKind(k)} aria-pressed={kinds.has(k)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs ${kinds.has(k) ? "bg-white text-slate-700" : "bg-slate-50 text-slate-400 line-through"}`}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: CAL_KIND_COLOR[k] }} />{calKindLabel(k, t)}
            </button>
          ))}
        </div>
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
      </div>

      {data?.error && <div className="px-3 py-2 text-sm text-rose-600">{data.error} <button type="button" className="underline" onClick={() => void load()}>{t("ลองใหม่", "Retry")}</button></div>}
      {!data && <div className="m-3 h-40 rounded-lg bg-slate-50 animate-pulse" />}

      {data && (
        <div className="p-3 space-y-3">
          {isPhone ? (
            <div onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
              onTouchEnd={(e) => { const s0 = touchX.current; touchX.current = null; if (s0 == null) return; const dx = e.changedTouches[0].clientX - s0; if (Math.abs(dx) > 50) shiftWeek(dx < 0 ? 1 : -1); }}>
              <div className="flex items-center gap-1 mb-2">
                <button type="button" aria-label={t("สัปดาห์ก่อน", "Previous week")} onClick={() => shiftWeek(-1)} className="h-7 w-7 border rounded-md">‹</button>
                <span className="flex-1 text-center text-xs text-slate-500">{t("ปัดซ้าย/ขวาเพื่อเปลี่ยนสัปดาห์", "Swipe to change week")}</span>
                <button type="button" aria-label={t("สัปดาห์ถัดไป", "Next week")} onClick={() => shiftWeek(1)} className="h-7 w-7 border rounded-md">›</button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {week.map((d) => {
                  const list = countOn(d); const late = list.some((e) => e.overdue);
                  return (
                    <button key={d} type="button" onClick={() => setDay(d)}
                      className={`rounded-lg border py-1 text-center ${day === d ? "border-slate-900 bg-slate-900 text-white" : d === today ? "border-indigo-400" : ""}`}>
                      <div className="text-[10px] opacity-70">{new Date(`${d}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short" })}</div>
                      <div className="text-sm font-semibold">{+d.slice(8, 10)}</div>
                      <div className={`text-[10px] ${late ? "text-rose-500 font-semibold" : "opacity-70"}`}>{list.length || ""}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <DocCalendar docs={docs} cursor={cursor} onCursor={setCursor} compact listRows={3} settingsKey={CAL_KEY}
              onPick={(id) => { const e = byKey.get(id); if (e?.date) setDay(e.date); }}
              onPickDay={setDay} selectedDay={day} onDropDay={onDropDay} unit={t("งาน", "jobs")}
              wrapItem={(doc, node) => <div draggable onDragStart={(ev) => { ev.dataTransfer.setData(PROD_CAL_DRAG, doc.id); ev.dataTransfer.setData("text/plain", doc.id); }}>{node}</div>} />
          )}

          {day && (
            <div className="border rounded-lg">
              <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-t-lg text-sm font-medium">
                {new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long" })} · {dayList.length} {t("งาน", "jobs")}
                <button type="button" className="ml-auto text-xs text-slate-500 underline" onClick={() => setDay(null)}>{t("ปิด", "Close")}</button>
              </div>
              {!dayList.length && <div className="px-3 py-3 text-sm text-slate-400">{t("ไม่มีงานวันนี้", "No jobs on this day")}</div>}
              <div className="divide-y">{dayList.map((e) => <EventRow key={e.key} e={e} t={t} canSet={canSet(e)} onSet={setDate} onOpenMo={onOpenMo} onOpenSo={onOpenSo} />)}</div>
            </div>
          )}

          <Tray undated={undated} t={t} canSet={canSet} onSet={setDate} onOpenMo={onOpenMo} onOpenSo={onOpenSo} draggable={!isPhone} />
        </div>
      )}
    </section>
  );
}

type T = (th: string, en: string) => string;

function EventRow({ e, t, canSet, onSet, onOpenMo, onOpenSo, draggable = false }: {
  e: ProdEvent; t: T; canSet: boolean; onSet: (e: ProdEvent, d: string | null) => Promise<void>; onOpenMo: (id: string) => void; onOpenSo: (id: string) => void; draggable?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const k = eventKind(e);
  return (
    <div className={`flex items-start gap-2 px-3 py-2 text-sm ${draggable && canSet ? "cursor-grab" : ""}`} draggable={draggable && canSet}
      onDragStart={(ev) => { ev.dataTransfer.setData(PROD_CAL_DRAG, e.key); ev.dataTransfer.setData("text/plain", e.key); }}>
      <HoverImage url={e.image_url ?? null} size={36} previewSize={240} caption={`${e.sku} · ${e.name}`} fallback={<Icon value="i:photo" className="text-slate-300" />} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="inline-flex items-center gap-1 text-xs px-1.5 rounded border" style={{ color: CAL_KIND_COLOR[k], borderColor: CAL_KIND_COLOR[k] }}>{calKindLabel(k, t)}</span>
          <span className="font-mono text-slate-800">{e.no}</span>
          {e.mo_no && e.mo_no !== e.no && <span className="font-mono text-xs text-slate-500">{e.mo_no}</span>}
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

function Tray({ undated, t, canSet, onSet, onOpenMo, onOpenSo, draggable }: {
  undated: ProdEvent[]; t: T; canSet: (e: ProdEvent) => boolean; onSet: (e: ProdEvent, d: string | null) => Promise<void>;
  onOpenMo: (id: string) => void; onOpenSo: (id: string) => void; draggable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ProdEvent["base"] | "all">("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(TRAY_PAGE);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return undated.filter((e) => (kind === "all" || e.base === kind) && (!s || `${e.no} ${e.sku} ${e.name} ${e.who}`.toLowerCase().includes(s)));
  }, [undated, kind, q]);
  const cnt = (b: ProdEvent["base"]) => undated.filter((e) => e.base === b).length;
  return (
    <div className="border rounded-lg">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium bg-slate-50 rounded-t-lg">
        <Icon name={open ? "chevron-down" : "chevron-right"} />{t("ยังไม่มีวัน", "No date yet")}
        <span className="text-slate-500 font-normal">· {undated.length.toLocaleString("th-TH")}</span>
        {draggable && <span className="ml-auto text-xs text-slate-400 font-normal">{t("ลากลงวันในปฏิทินเพื่อตั้งวัน", "Drag onto a day to set the date")}</span>}
      </button>
      {open && (
        <div>
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b">
            {(["all", "mo", "wo", "so"] as const).map((b) => (
              <button key={b} type="button" onClick={() => { setKind(b); setLimit(TRAY_PAGE); }} className={`px-2 py-0.5 rounded-full border text-xs ${kind === b ? "bg-slate-900 text-white" : "hover:bg-slate-50"}`}>
                {b === "all" ? t("ทั้งหมด", "All") : calKindLabel(b, t)} {b === "all" ? undated.length : cnt(b)}
              </button>
            ))}
            <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(TRAY_PAGE); }} placeholder={t("ค้นเลขใบ / สินค้า", "Search no. / product")} className="ml-auto border rounded-md px-2 py-1 text-xs w-44" />
          </div>
          <div className="divide-y max-h-[420px] overflow-auto">
            {list.slice(0, limit).map((e) => <EventRow key={e.key} e={e} t={t} canSet={canSet(e)} onSet={onSet} onOpenMo={onOpenMo} onOpenSo={onOpenSo} draggable={draggable} />)}
            {!list.length && <div className="px-3 py-3 text-sm text-slate-400">{t("ไม่มีรายการ", "Nothing here")}</div>}
            {list.length > limit && <button type="button" className="w-full py-2 text-xs text-indigo-700 hover:bg-slate-50" onClick={() => setLimit((l) => l + TRAY_PAGE)}>{t(`ดูเพิ่ม (เหลือ ${list.length - limit})`, `Show more (${list.length - limit} left)`)}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
