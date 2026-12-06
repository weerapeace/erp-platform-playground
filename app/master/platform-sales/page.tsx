"use client";

// ============================================================
// 📈 สินค้าที่ขายได้บนแพลตฟอร์ม (รายเดือน / รายวัน) — /master/platform-sales
//   URL: ?view=daily&date=YYYY-MM-DD = ดูรายวัน (ลิงก์เดิม ?date= ก็ใช้ได้) · ?month=YYYY-MM = รายเดือน
// ข้อมูล: ออเดอร์จากแพลตฟอร์มทุกแหล่ง (ดึงจากร้าน Shopee/Lazada/TikTok/LINE + เมล + ไฟล์) → /api/platform-sales/report
//   ตัวนับ = ของกลาง lib/platform-sales/server (ตัวเดียวกับแดชบอร์ด/หน้ากำไร/รายงานอัตโนมัติรายวัน — ตัวเลขตรงกันเมื่อเปิดเวลาเดียวกัน)
// เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 2 · รอบ 1-4 + ข้อเสนอ 1-5):
//   2.1 จับคู่ในหน้า (ของกลาง components/order-line-match) · 2.2 เทียบเดือนก่อนช่วงวันเดียวกัน · 2.3 แยกช่องทาง + แผงรายละเอียดแถว
//   2.4 หักคืนสินค้าตามสถานะบนร้าน · 2.5 กราฟพับได้ · 2.6 ปุ่มทางลัด + ป้ายแนะนำ · 2.7 ตัวเลขนับขึ้น (CountUp playKey) · 2.8 ปุ่มกลับ/วันก่อน-ถัดไป/Back ของเบราว์เซอร์ (useStepHistory)
// ของกลาง: DataTable · MiniTable · CountUp · useStepHistory · OrderLineMatchDialog · DateInput · MonthNav · ERPSelect · ToneChip · useReportOptions
// ตั้งค่า/สถานะการดึงเมล: /admin/platform-email · ส่งสรุปรายวันอัตโนมัติ: /admin/email-reports · เอกสาร docs/platform-sales.md
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { MonthNav } from "@/components/month-nav";
import { DateInput } from "@/components/date-input";
import { PlatformIcon } from "@/components/platform-icon";
import { ERPSelect } from "@/components/form";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { useReportOptions } from "@/components/report-sections";
import { CountUp } from "@/components/count-up";
import { Icon } from "@/components/icon";
import { ErrorState } from "@/components/state-views";
import { useStepHistory } from "@/lib/use-step-history";
import { thisMonth } from "@/lib/month";
import { apiFetch } from "@/lib/api";
import { pctChange } from "@/lib/platform-sales/products";
import type { DailyTotal } from "@/lib/platform-sales/server";
import type { Report } from "./types";
import { ProductsSection, type RowFilter } from "./products-section";

const ChartsPanel = dynamic(() => import("./charts-panel").then((m) => m.ChartsPanel), { ssr: false, loading: () => <div className="h-40 animate-pulse rounded-xl bg-slate-100" /> });

const baht = (n: number) => `฿${Math.round(n || 0).toLocaleString("th-TH")}`;
const num = (n: number) => Math.round(n || 0).toLocaleString("th-TH");
/** วันที่ไทย "YYYY-MM-DD" (shift = -1 → เมื่อวาน) — ใช้ Date.UTC เลี่ยงกับดัก timezone */
const thaiDate = (shift = 0) => new Date(Date.now() + 7 * 3600_000 + shift * 86400_000).toISOString().slice(0, 10);
const shiftDate = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const dateLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayShort = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const timeTh = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });

/** ก้าวของหน้า (Back ของเบราว์เซอร์ย้อนทีละก้าว · ข้อ 2.8) */
type Step = { mode: "month" | "day"; month: string; date: string; platformId: string; brandId: string; scrollY?: number; from?: string };

function Delta({ cur, prev, label }: { cur: number; prev: number | null | undefined; label: string }) {
  if (prev == null) return null;
  const p = pctChange(cur, prev);
  if (p == null) return <span className="text-slate-400">{label} {num(prev)}</span>;
  const up = p >= 0;
  return <span className={up ? "text-emerald-700" : "text-rose-700"}>{up ? "▲" : "▼"} {Math.abs(p)}% <span className="text-slate-400">{label} ({num(prev)})</span></span>;
}

function Kpi({ label, value, format, hint, tone = "slate", playKey, i, onClick, active, href }: {
  label: string; value: number; format: (n: number) => string; hint?: React.ReactNode; tone?: "slate" | "emerald" | "amber" | "rose";
  playKey: string; i: number; onClick?: () => void; active?: boolean; href?: string;
}) {
  const color = { slate: "text-slate-800", emerald: "text-emerald-700", amber: "text-amber-700", rose: "text-rose-700" }[tone];
  const cls = `block rounded-xl border bg-white p-3 text-left motion-safe:animate-[psFadeUp_.35s_ease-out_both] ${active ? "border-amber-400 ring-2 ring-amber-100" : "border-slate-200"} ${onClick || href ? "hover:border-slate-300" : ""}`;
  const body = (
    <>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-0.5 text-xl font-semibold ${color}`}><CountUp value={value} format={format} playKey={playKey} delay={i * 90} duration={1000} /></div>
      {hint && <div className="mt-0.5 text-[11px] leading-snug">{hint}</div>}
    </>
  );
  const style = { animationDelay: `${i * 90}ms` };
  if (href) return <Link href={href} className={cls} style={style}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls} style={style}>{body}</button>;
  return <div className={cls} style={style}>{body}</div>;
}

export default function PlatformSalesPage() {
  const canView = usePermission("platform_orders.view");
  const canManage = usePermission("platform_orders.manage");
  const [mode, setMode] = useState<"month" | "day">("month");
  const [month, setMonth] = useState(thisMonth());
  const [date, setDate] = useState(thaiDate(-1));
  const [platformId, setPlatformId] = useState("");
  const [brandId, setBrandId] = useState("");
  // 🎁 ชุดสินค้า: นับเป็นชุด (ค่าเริ่ม) / แตกเป็นชิ้น — lib/sku-set
  const [setView, setSetView] = useState<"sets" | "pieces">("sets");
  const [rep, setRep] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // ตัวกรองแถวสินค้า (การ์ด "ยังไม่จับคู่" / กดกราฟ) — ข้อ 2.1 + 2.5
  const [rowFilter, setRowFilter] = useState<RowFilter>({});
  const [lastDay, setLastDay] = useState<string | null>(null);   // วันที่เพิ่งกดดู → ไฮไลต์ตอนกลับมา
  const [cameFromList, setCameFromList] = useState(false);
  const pendingScroll = useRef<number | null>(null);
  const { opts, set } = useReportOptions("platform_sales_page", { charts: true, net: true });

  // ── ก้าวของหน้า (ข้อ 2.8): Back ของเบราว์เซอร์ = ปุ่ม "← กลับ" ──
  const applyStep = useCallback((s: Step | null) => {
    if (!s) { setMode("month"); setCameFromList(false); return; }
    setMode(s.mode); setMonth(s.month); setDate(s.date); setPlatformId(s.platformId); setBrandId(s.brandId);
    if (s.mode === "month") { setCameFromList(false); if (s.scrollY != null) pendingScroll.current = s.scrollY; if (s.from) setLastDay(s.from); }
  }, []);
  const steps = useStepHistory<Step>("platform-sales", applyStep);
  const urlOf = (s: Pick<Step, "mode" | "month" | "date">) => (s.mode === "day" ? `?view=daily&date=${s.date}` : `?month=${s.month}`);

  // ลิงก์เข้า: ?view=daily&date= / ?date= (ลิงก์จากรายงานอัตโนมัติ) → รายวัน · ?month= → รายเดือน
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const d = sp.get("date"); const m = sp.get("month");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) { setDate(d); setMonth(d.slice(0, 7)); setMode("day"); }
    else if (m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) { setMonth(m); setMode("month"); }
  }, []);

  const openDay = (d: string) => {
    const cur: Step = { mode: "month", month, date, platformId, brandId, scrollY: window.scrollY, from: d };
    steps.replace(cur, urlOf(cur));
    const next: Step = { mode: "day", month, date: d, platformId, brandId };
    steps.push(next, urlOf(next));
    setDate(d); setMode("day"); setCameFromList(true); setLastDay(d);
    window.scrollTo({ top: 0 });
  };
  const goBack = useCallback(() => {
    if (cameFromList) { window.history.back(); return; }
    // เปิดหน้ารายวันมาจากลิงก์ตรง → กลับไปรายเดือนของวันนั้น
    const s: Step = { mode: "month", month: date.slice(0, 7), date, platformId, brandId, from: date };
    steps.replace(s, `?month=${s.month}`); applyStep(s);
  }, [cameFromList, date, platformId, brandId, steps, applyStep]);
  const pickDay = (d: string) => { setDate(d); setLastDay(d); steps.replace({ mode: "day", month, date: d, platformId, brandId }, `?view=daily&date=${d}`); };

  // Esc / Backspace (นอกช่องกรอก · ไม่มีป๊อปเปิดอยู่) = กลับ
  useEffect(() => {
    if (mode !== "day") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      if (e.key === "Escape" || e.key === "Backspace") { e.preventDefault(); goBack(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, goBack]);

  // ── โหลดข้อมูล ──
  const query = useMemo(() => {
    const q = new URLSearchParams(mode === "day" ? { date } : { month });
    if (platformId) q.set("platform_id", platformId);
    if (brandId) q.set("brand_id", brandId);
    if (setView === "pieces") q.set("sets", "pieces");
    return q.toString();
  }, [mode, date, month, platformId, brandId, setView]);
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/platform-sales/report?${query}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setRep(j as Report);
    } catch (e) { setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, [query]);
  useEffect(() => { if (canView) void load(); }, [canView, load]);
  // กลับมาหน้ารายเดือน → เลื่อนกลับตำแหน่งเดิม
  useEffect(() => {
    if (!loading && mode === "month" && pendingScroll.current != null) { const y = pendingScroll.current; pendingScroll.current = null; requestAnimationFrame(() => window.scrollTo({ top: y })); }
  }, [loading, mode]);

  // ตัวเลขนับขึ้นเล่นเมื่อเปิดหน้า/เปลี่ยนตัวกรอง — รีเฟรชเบื้องหลัง (หลังจับคู่ / กดรีเฟรช) ไม่เล่นซ้ำ (ข้อเสนอ 5)
  const playKey = query;
  const periodLabel = mode === "day" ? dateLabel(date) : `เดือน ${monthLabel(month)}`;

  const prevDailyByDay = useMemo(() => new Map((rep?.prev_daily ?? []).map((d) => [d.date.slice(8, 10), d])), [rep]);
  const dailyCols: MiniColumn<DailyTotal>[] = [
    { key: "date", header: "วันที่", width: "1fr", sortValue: (r) => r.date, cell: (r) => <span className={`font-medium ${r.date === lastDay ? "rounded bg-amber-100 px-1.5 py-0.5 text-amber-900" : "text-slate-700"}`}>{dayShort(r.date)}</span> },
    { key: "orders", header: "ออเดอร์", width: "5rem", align: "right", sortValue: (r) => r.orders, cell: (r) => <span className="tabular-nums">{num(r.orders)}</span> },
    { key: "qty", header: "ชิ้น", width: "5rem", align: "right", sortValue: (r) => r.qty, cell: (r) => <span className="tabular-nums">{num(r.qty)}</span> },
    { key: "amount", header: "ยอด (บาท)", width: "7.5rem", align: "right", sortValue: (r) => r.amount, cell: (r) => <span className="font-mono tabular-nums text-slate-800">{baht(r.amount)}</span> },
    { key: "prev", header: "วันเดียวกันเดือนก่อน", label: "วันเดียวกันเดือนก่อน", width: "10rem", align: "right", sortValue: (r) => prevDailyByDay.get(r.date.slice(8, 10))?.amount ?? 0,
      cell: (r) => { const p = prevDailyByDay.get(r.date.slice(8, 10)); if (!p) return <span className="text-slate-300">—</span>; const pc = pctChange(r.amount, p.amount);
        return <span className="tabular-nums text-slate-500">{baht(p.amount)} {pc != null && <span className={pc >= 0 ? "text-emerald-700" : "text-rose-700"}>{pc >= 0 ? "▲" : "▼"}{Math.abs(pc)}%</span>}</span>; } },
    { key: "cancelled", header: "ยกเลิก", width: "4.5rem", align: "right", sortValue: (r) => r.cancelled, cell: (r) => <span className="tabular-nums text-slate-400">{r.cancelled ? num(r.cancelled) : "—"}</span> },
    { key: "open", header: "", width: "5.5rem", align: "right", cell: () => <span className="text-xs font-medium text-blue-600">ดูรายวัน →</span> },
  ];

  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูออเดอร์จากแพลตฟอร์ม (platform_orders.view)" /></PlaygroundShell>;
  const s = rep?.summary;
  const cmp = rep?.compare ?? null;
  const prevDay = mode === "day" ? rep?.prev ?? null : null;
  const net = s ? s.amount - s.returned_amount : 0;
  const unmatchedOn = rowFilter.match === "none";

  return (
    <PlaygroundShell>
      <style>{"@keyframes psFadeUp{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}"}</style>
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        {/* ── หัวหน้ารายวัน: ปุ่มกลับติดบนหัวแม้เลื่อน (ข้อ 2.8) ── */}
        {mode === "day" && (
          <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
            <button type="button" onClick={goBack} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50" title="กลับ (Esc)">
              <Icon name="arrow-left" size={16} /> กลับ
            </button>
            <span className="font-semibold text-slate-800">{dateLabel(date)}</span>
            <span className="flex-1" />
            <button type="button" onClick={() => pickDay(shiftDate(date, -1))} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-600 hover:bg-slate-50">◀ วันก่อน</button>
            <div className="w-36"><DateInput value={date} onChange={(v) => v && pickDay(v)} /></div>
            <button type="button" onClick={() => pickDay(shiftDate(date, 1))} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-600 hover:bg-slate-50">วันถัดไป ▶</button>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-800">📈 สินค้าที่ขายได้บนแพลตฟอร์ม</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              ออเดอร์ทุกร้าน (ดึงจากร้านอัตโนมัติทุก 15 นาที + เมล + ไฟล์) · ไม่นับออเดอร์ยกเลิก/ยังไม่จ่าย
              {rep && <> · <span className="text-emerald-700" title="ตัวเลขของหน้านี้ ณ เวลานี้ — ออเดอร์วันนี้ยังเข้าเรื่อย ๆ ถ้าเทียบกับหน้าอื่นที่เปิดคนละเวลา ตัวเลขอาจต่างกันเล็กน้อย">อัปเดตล่าสุด {timeTh(rep.loaded_at)} น.</span>
                <button type="button" onClick={() => void load(true)} className="ml-1 text-xs text-blue-600 hover:underline">รีเฟรช</button></>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mode === "month" && (
              <>
                <MonthNav value={month} onChange={(m) => { setMonth(m); steps.replace({ mode: "month", month: m, date, platformId, brandId }, `?month=${m}`); }} />
                <button type="button" onClick={() => openDay(thaiDate(-1))} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">ดูเมื่อวาน</button>
              </>
            )}
            <Link href="/master/platform-orders" className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">📥 ออเดอร์</Link>
            {canManage && <Link href="/admin/platform-email" className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">📧 ตั้งค่าดึงจากเมล</Link>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500"><b className="text-slate-700">{periodLabel}</b>{cmp && <span className="ml-1 text-xs text-slate-400">· เทียบ {cmp.label}</span>}</span>
          {/* ตัวกรองแพลตฟอร์ม: รายการเลือกใส่รูปไม่ได้ → โชว์โลโก้ของตัวที่เลือกไว้ข้างช่อง (สเปก v2 ข้อเสนอ 4) */}
          {platformId && <PlatformIcon code={rep?.platforms.find((p) => p.id === platformId)?.code} size={20} />}
          <div className="w-40"><ERPSelect value={platformId} onChange={(e) => setPlatformId(e.target.value)} options={[{ value: "", label: "ทุกแพลตฟอร์ม" }, ...(rep?.platforms ?? []).map((p) => ({ value: p.id, label: p.name_th }))]} /></div>
          <div className="w-44"><ERPSelect value={brandId} onChange={(e) => setBrandId(e.target.value)} options={[{ value: "", label: "ทุกแบรนด์" }, ...(rep?.brands ?? []).map((b) => ({ value: b.id, label: b.name }))]} /></div>
          <div className="inline-flex h-9 overflow-hidden rounded-lg border border-slate-200 bg-white text-xs" title="ชุดสินค้า (Gift set) นับเป็นชุด หรือแตกเป็นชิ้นในชุด">
            {([["sets", "🎁 นับเป็นชุด"], ["pieces", "แตกชุดเป็นชิ้น"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setSetView(k)} className={`px-2.5 ${setView === k ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}>{l}</button>
            ))}
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={opts.net} onChange={(e) => set({ net: e.target.checked })} /> โชว์ยอดสุทธิหลังหักคืน</label>
          <Link href="/admin/email-reports" className="ml-auto text-xs text-blue-600 hover:underline">🔔 ตั้งส่งสรุปรายวันทาง Gmail / LINE / Discord →</Link>
        </div>

        {error && <ErrorState title={error} onRetry={() => void load()} />}

        {loading || !s || !rep ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />)}</div>
        ) : (
          <>
            {/* ── การ์ดสรุป (ข้อ 2.2 เทียบเดือนก่อน · 2.4 คืน · 2.1 ยังไม่จับคู่ · 2.7 นับขึ้น) ── */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Kpi i={0} playKey={playKey} label="ออเดอร์" value={s.orders} format={num}
                hint={<div className="space-y-0.5">{prevDay && <div><Delta cur={s.orders} prev={prevDay.orders} label="วันก่อน" /></div>}{cmp && <div><Delta cur={s.orders} prev={cmp.orders} label={cmp.label} /></div>}{s.cancelled > 0 && <div className="text-slate-400">ยกเลิก {num(s.cancelled)} (ไม่นับ)</div>}</div>} />
              <Kpi i={1} playKey={playKey} label="ชิ้นที่ขายได้" value={s.qty} format={(n) => `${num(n)} ชิ้น`}
                hint={<div className="space-y-0.5">{prevDay && <div><Delta cur={s.qty} prev={prevDay.qty} label="วันก่อน" /></div>}{cmp && <div><Delta cur={s.qty} prev={cmp.qty} label={cmp.label} /></div>}</div>} />
              <Kpi i={2} playKey={playKey} label="ยอดขายสินค้า" value={s.amount} format={baht} tone="emerald"
                hint={<div className="space-y-0.5">
                  {opts.net && <div className="text-slate-600">สุทธิหลังหักคืน <b className="text-emerald-800">{baht(net)}</b></div>}
                  {prevDay && <div><Delta cur={s.amount} prev={prevDay.amount} label="วันก่อน" /></div>}
                  {cmp && <div><Delta cur={s.amount} prev={cmp.amount} label={cmp.label} /></div>}
                  {!cmp && !prevDay && <div className="text-slate-400">ราคาสินค้า × จำนวน · ไม่รวมค่าส่ง</div>}
                </div>} />
              <Kpi i={3} playKey={playKey} label="คืนสินค้า / คืนเงิน" value={s.returned_orders} format={(n) => `${num(n)} ออเดอร์`} tone={s.returned_orders ? "rose" : "slate"} href={s.returns > 0 ? "/order-ops/returns?tab=refunds" : "/order-ops/returns?tab=list"}
                hint={<div className="space-y-0.5 text-slate-500">
                  <div>{num(s.returned_qty)} ชิ้น · {baht(s.returned_amount)}{s.qty > 0 && s.returned_qty > 0 && <> ({((s.returned_qty / s.qty) * 100).toFixed(1)}%)</>}</div>
                  {s.returns > 0 && <div className="text-amber-700">คำขอคืนจากเมล (IG International) ยังไม่รู้สินค้า {num(s.returns)} รายการ → กดไปเลือกสินค้า</div>}
                </div>} />
              <Kpi i={4} playKey={playKey} label="ยังไม่จับคู่ SKU" value={s.unmatched_rows} format={(n) => `${num(n)} รายการ`} tone={s.unmatched_rows ? "amber" : "slate"}
                onClick={s.unmatched_rows ? () => setRowFilter((f) => (f.match === "none" ? {} : { match: "none" })) : undefined} active={unmatchedOn}
                hint={<span className="text-slate-500">{num(s.unmatched_qty)} ชิ้น · {baht(s.unmatched_amount)}{s.unmatched_rows > 0 && <span className="text-amber-700"> · {unmatchedOn ? "กดอีกครั้งเพื่อดูทั้งหมด" : "กดเพื่อกรอง"}</span>}</span>} />
            </div>

            {s.no_price_orders > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">ℹ️ {num(s.no_price_orders)} ออเดอร์ไม่มีราคา (เมล Lazada ไม่บอกจำนวน/ราคา) — นับรายการละ 1 ชิ้น ยอดเงินเป็น 0</div>}

            {/* ── กราฟ (ข้อ 2.5 · พับเก็บได้ · จำค่ารายคน · กดกราฟ = กรองตาราง) ── */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <button type="button" onClick={() => set({ charts: !opts.charts })} className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold text-slate-700" aria-expanded={opts.charts}>
                <span className="inline-flex items-center gap-1.5"><Icon name="chart-bar" size={16} /> กราฟ</span>
                <Icon name={opts.charts ? "chevron-up" : "chevron-down"} size={16} />
              </button>
              {opts.charts && <div className="border-t border-slate-100 p-3"><ChartsPanel rep={rep} mode={mode} playKey={playKey} filter={rowFilter} onFilter={setRowFilter} onOpenDay={mode === "month" ? openDay : undefined} /></div>}
            </div>

            {mode === "month" && rep.daily.length > 0 && (
              <MiniTable rows={rep.daily} columns={dailyCols} rowKey={(r) => r.date} hideSearch dense countUnit="วัน" stickyHeader
                title={<span className="text-sm font-semibold text-slate-800">ยอดรายวัน <span className="font-normal text-slate-400">— กดวันไหนเพื่อดูสินค้าที่ขายได้ของวันนั้น</span></span>}
                onRowClick={(r) => openDay(r.date)} maxHeightClass="max-h-[320px]" />
            )}

            {s.orders === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
                <div className="font-medium text-slate-600">{periodLabel} ยังไม่มีออเดอร์จากแพลตฟอร์ม</div>
                <div className="mt-1 text-sm text-slate-500">ลองเปลี่ยนเดือน/ตัวกรอง หรือดูสถานะการดึงออเดอร์ที่ <Link href="/master/platform-orders" className="text-blue-600 underline">ศูนย์ออเดอร์</Link></div>
              </div>
            ) : (
              <ProductsSection rep={rep} mode={mode} month={month} date={date} platformId={platformId} brandId={brandId}
                filter={rowFilter} onFilter={setRowFilter} onReload={() => void load(true)} />
            )}
          </>
        )}
      </div>
    </PlaygroundShell>
  );
}
