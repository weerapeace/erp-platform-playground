"use client";

// แดชบอร์ดรวมผู้บริหาร (หลายแพลตฟอร์ม) — ยอดขาย/ออเดอร์/สินค้าบนแพลตฟอร์ม/สต๊อก · ข้อมูลจาก /api/platform-dashboard (สูตรทั้งหมดอยู่ที่ API)
// หน้าตา (เจ้าของขอ 2026-11-22 · เลือกใน widget "8 ข้อ + ข้อเสริม 1-7"):
//   ดีไซน์ปกติ (การ์ด) + แอนิเมชัน (ตัวเลขวิ่ง CountUp · แท่งค่อย ๆ ยืด) · ค่าเริ่ม = วันนี้ · ยอดเดือนนี้ + เป้า (แก้/ลบได้)
//   สถานะการเชื่อมต่อทุกร้าน (กด = หน้าสถานะดึงออเดอร์) · เลือกวัน/เดือน/ปี/ช่วง (PeriodPicker) · ปุ่ม "อัปเดตตอนนี้" (ดึงออเดอร์ทุกร้านที่ต่อ API)
//   ยอดหลัก = ราคาสินค้าแบบหน้าร้าน (ตรงกับ Shopee) + บรรทัดรอง "ลูกค้าจ่ายจริง" · ต้องส่งวันนี้/เลยกำหนด · ยกเลิก % · เฉลี่ยต่อออเดอร์
//   รายการในออเดอร์ที่ยังไม่จับคู่ SKU · ยอดตามชั่วโมงเทียบวันก่อน (เลือกวันเดียว) · ออเดอร์ล่าสุด · ขายดี (สลับตามยอด/ชิ้น)
//   สต๊อกใกล้หมดเฉพาะที่ขายได้ใน 30 วัน · รีเฟรชเองทุก 5 นาที (ตอนเปิดหน้าอยู่)
// 2026-12-05 (สเปกช่องทางขาย 1.1 + 1.3 · แบบ A): กราฟ 5 ตัว + สต๊อกใกล้หมดจากหน้าแนะนำสั่ง + ปุ่มสั่งผลิต + การ์ดยอดเทียบ ณ เวลาเดียวกัน → ./charts.tsx
// ของกลาง: PeriodPicker · CountUp · components/charts · ProduceNowButton · PlatformIcon · Icon · ERPModal · MoneyInput · LoadingState/ErrorState · useToast

import { ErrorState, LoadingState } from "@/components/state-views";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { CountUp } from "@/components/count-up";
import { PeriodPicker, todayPeriod, type Period } from "@/components/date-input/period-picker";
import { ERPModal } from "@/components/modal";
import { OrderDetailDrawer } from "@/app/master/platform-orders/order-detail-drawer";
import { MoneyInput } from "@/components/money-input";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { TH_MONTHS } from "@/lib/date-range";
import { Card, DashboardCharts, LowStockCard, NowCompareLine, type ChartsData, type NowCompare } from "./charts";

const ST: Record<string, string> = { new: "ใหม่", confirmed: "ยืนยันแล้ว", packed: "แพ็คแล้ว", shipped: "ส่งแล้ว", cancelled: "ยกเลิก" };
const ST_CLS: Record<string, string> = { new: "bg-sky-50 text-sky-700", confirmed: "bg-sky-50 text-sky-700", packed: "bg-amber-50 text-amber-700", shipped: "bg-emerald-50 text-emerald-700", cancelled: "bg-rose-50 text-rose-700" };
const PF_COLOR: Record<string, string> = { shopee: "#ee4d2d", tiktok: "#111827", lazada: "#1a3cc8", line_shopping: "#06c755", website: "#7c3aed" };
const STATE_CLS: Record<string, string> = { ok: "text-emerald-600", slow: "text-amber-600", token: "text-amber-600", stale: "text-rose-600", error: "text-rose-600", off: "text-slate-400" };
const REFRESH_MS = 5 * 60_000;

type Platform = { id: string; code: string; name_th: string; icon_key: string | null };
type Brand = { id: string; name: string };
type Dash = {
  /** false = ไม่มีสิทธิ์ดูยอดเงิน (platform_dashboard.money) → ช่องบาทเป็น null · กราฟเป็นจำนวนออเดอร์ */
  money?: boolean;
  filters: { platforms: Platform[]; brands: Brand[] };
  kpi: { salesTotal: number | null; salesPaid: number | null; salesOrders: number; aov: number | null; ordersCount: number; ordersPending: number; ordersToShip: number; cancelled: number; cancelRate: number; unpaid: number; catalogTotal: number; catalogMatched: number; catalogUnmatched: number };
  month: { ym: string; from: string; to: string; sales: number | null; paid: number | null; orders: number; prev: { from: string; to: string; sales: number | null; orders: number }; target: number | null };
  byPlatform: { id: string; code: string; name_th: string; icon_key: string | null; orders: number; sales: number | null; paid: number | null; catalog: number; matched: number }[];
  byStatus: { status: string; count: number }[];
  topProducts: { key: string; name: string; sku: string | null; qty: number; sales: number | null; image?: string | null }[];
  byDay: { unit: "day" | "month"; from: string; to: string; points: { date: string; sales: number | null; orders: number }[] };
  hourly: { day: string; prevDay: string; cur: number[]; prev: number[] } | null;
  prev: { from: string; to: string; salesPaid: number | null; ordersCount: number } | null;
  nowCompare: NowCompare | null;
  charts: ChartsData;
  shipDue: { late: number; today: number; tomorrow: number };
  unmatched: { lines: number; codes: number; top: { code: string; qty: number }[] };
  latest: { id: string; ordered_at: string | null; platform_code: string | null; platform_name: string | null; icon_key: string | null; order_no: string | null; total: number | null; status: string; unpaid: boolean; products?: { sku_code: string | null; name: string | null; qty: number; image: string | null }[]; item_count?: number }[];
  connection: { shops: { platform: string; brand_id: string | null; label: string; mode: string; state: string; headline: string; fix: string | null; last_run_at: string | null; catalog: { ok: boolean; at: string | null; error: string | null } | null }[]; last_pull_at: string | null };
  today: string;
};

const baht = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");
const num = (n: number) => Math.round(n).toLocaleString("th-TH");
const bahtShort = (n: number) => n >= 1_000_000 ? `฿${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `฿${Math.round(n / 1_000)}k` : `฿${Math.round(n)}`;
const shortDate = (ymd: string) => `${+ymd.slice(8, 10)} ${TH_MONTHS[+ymd.slice(5, 7) - 1]}`;
const shortMonth = (ym: string) => `${TH_MONTHS[+ym.slice(5, 7) - 1]} ${String(+ym.slice(0, 4) + 543).slice(2)}`;
const hhmm = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const agoText = (iso: string | null) => {
  if (!iso) return "ยังไม่มีข้อมูล";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 2 ? "เมื่อสักครู่" : m < 60 ? `${m} นาทีก่อน` : m < 48 * 60 ? `${Math.round(m / 60)} ชม.ก่อน` : `${Math.round(m / 1440)} วันก่อน`;
};
const pct = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

function Delta({ cur, prev, title }: { cur: number; prev: number | undefined | null; title: string }) {
  const p = prev == null ? null : pct(cur, prev);
  if (p == null) return null;
  const up = p >= 0;
  return <span title={title} className={`inline-flex items-center gap-0.5 font-medium ${up ? "text-emerald-600" : "text-rose-600"}`}><Icon value={up ? "i:trending-up" : "i:trending-down"} />{up ? "+" : ""}{p.toFixed(1)}%</span>;
}

/** แท่งแนวนอนที่ค่อย ๆ ยืดตอนแสดง */
function GrowBar({ pct: p, color, ready }: { pct: number; color: string; ready: boolean }) {
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: ready ? `${Math.max(p, p > 0 ? 1.5 : 0)}%` : "0%", background: color }} />
    </div>
  );
}

export default function PlatformDashboardPage() {
  const { can } = useAuth();
  const toast = useToast();
  const canPull = can("platform_orders.manage");
  const canTarget = can("products.platforms.edit");
  const [d, setD] = useState<Dash | null>(null);
  const [platformId, setPlatformId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [period, setPeriod] = useState<Period>(() => todayPeriod());   // ค่าเริ่ม = วันนี้ (เจ้าของขอ)
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);          // แท่งเริ่มยืดหลังโหลดเสร็จ
  const [openOrder, setOpenOrder] = useState<string | null>(null);   // drawer ออเดอร์ตัวกลาง (ข้อ 1.2 · 2026-12-05)
  const [pulling, setPulling] = useState<string | null>(null);
  const [targetOpen, setTargetOpen] = useState(false);
  const [targetVal, setTargetVal] = useState("");
  const [savingTarget, setSavingTarget] = useState(false);
  const seqRef = useRef(0);

  const load = useCallback(async (silent = false) => {
    const seq = ++seqRef.current;
    if (!silent) { setLoading(true); setFailed(false); }
    try {
      const q = new URLSearchParams();
      if (platformId) q.set("platform_id", platformId);
      if (brandId) q.set("brand_id", brandId);
      q.set("from", period.from); q.set("to", period.to);
      const res = await apiFetch(`/api/platform-dashboard?${q}`);
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as Dash;
      if (seq !== seqRef.current) return;
      setD(j); setFailed(false);
      requestAnimationFrame(() => setReady(true));
    } catch { if (seq === seqRef.current && !silent) setFailed(true); }
    finally { if (seq === seqRef.current) setLoading(false); }
  }, [platformId, brandId, period]);
  useEffect(() => { setReady(false); void load(); }, [load]);

  // รีเฟรชเองทุก 5 นาที (เฉพาะตอนหน้าเปิดอยู่) — อ่านจากระบบ ไม่ถามร้าน
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(true); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  // อัปเดตตอนนี้ = ดึงออเดอร์ทุกร้านที่ต่อ API ทันที (ตัวกลางเดียวกับปุ่ม "ดึงตอนนี้" หน้าสถานะ) แล้วโหลดใหม่
  const pullNow = useCallback(async () => {
    const shops = (d?.connection.shops ?? []).filter((s) => s.mode === "api" || s.mode === "direct");
    if (!shops.length) { toast.warning("ยังไม่มีร้านที่ดึงออเดอร์ผ่าน API ได้"); return; }
    let fail = 0;
    for (const s of shops) {
      setPulling(s.label);
      try {
        const j = await apiFetch("/api/platform-orders/pull", { method: "POST", body: JSON.stringify({ platform: s.platform, brand_id: s.brand_id }) }).then((r) => r.json());
        if (!j.ok) fail++;
      } catch { fail++; }
    }
    setPulling(null);
    if (fail) toast.warning(`อัปเดตแล้ว แต่ ${fail} ร้านดึงไม่สำเร็จ — ดูที่หน้าสถานะการเชื่อมต่อ`); else toast.success("อัปเดตยอดล่าสุดจากทุกร้านแล้ว");
    void load(true);
  }, [d, load, toast]);

  const saveTarget = useCallback(async (clear = false) => {
    if (!d) return;
    setSavingTarget(true);
    try {
      const j = await apiFetch("/api/platform-dashboard", { method: "PATCH", body: JSON.stringify({ set_target: true, month: d.month.ym, brand_id: brandId || null, amount: clear ? null : (Number(targetVal) || null) }) }).then((r) => r.json());
      if (j.error) { toast.error(`บันทึกเป้าไม่สำเร็จ: ${j.error}`); return; }
      toast.success(clear || !j.target ? "ลบเป้ายอดขายแล้ว" : "บันทึกเป้ายอดขายแล้ว");
      setTargetOpen(false); void load(true);
    } finally { setSavingTarget(false); }
  }, [d, brandId, targetVal, load, toast]);

  const kpi = d?.kpi;
  const singleDay = period.from === period.to;
  const isToday = singleDay && d && period.from === d.today;
  const rangeLabel = isToday ? "วันนี้" : singleDay ? shortDate(period.from) : `${shortDate(period.from)} – ${shortDate(period.to)}`;
  const money = d?.money !== false;
  const pfVal = (p: { sales: number | null; orders: number }) => (money ? p.sales ?? 0 : p.orders);
  const ranked = useMemo(() => [...(d?.byPlatform ?? [])].sort((a, b) => pfVal(b) - pfVal(a) || b.orders - a.orders), [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxPf = Math.max(1, ...ranked.map(pfVal));
  const ordersHref = brandId ? `/master/platform-orders?brand=${encodeURIComponent(brandId)}` : "/master/platform-orders";
  const conn = d?.connection.shops ?? [];
  const connBad = conn.filter((s) => s.state !== "ok" && s.state !== "off").length + conn.filter((s) => s.catalog && !s.catalog.ok).length;
  const target = d?.month.target ?? null;
  const targetPct = target && d ? Math.min(100, ((d.month.sales ?? 0) / target) * 100) : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
      {/* หัวหน้า + ตัวกรอง */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-slate-900">แดชบอร์ดช่องทางขาย</h1>
            <p className="text-sm text-slate-500">ยอดขาย ออเดอร์ สินค้าบนแพลตฟอร์ม และสต๊อก — รวมทุกช่องทางไว้ที่เดียว</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span title="เวลาที่ดึงออเดอร์จากร้านครั้งล่าสุด (ดึงเองทุก 15 นาที)">อัปเดตล่าสุด {agoText(d?.connection.last_pull_at ?? null)}</span>
            {canPull && (
              <button type="button" onClick={() => void pullNow()} disabled={!!pulling || !d}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                <span className={pulling ? "inline-flex animate-spin" : "inline-flex"}><Icon value="i:refresh" /></span>{pulling ? `กำลังดึง ${pulling}…` : "อัปเดตตอนนี้"}
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {platformId && (() => { const p = d?.filters.platforms.find((x) => x.id === platformId); return p ? <PlatformIcon code={p.code} iconKey={p.icon_key} size={20} /> : null; })()}
          <select value={platformId} onChange={(e) => setPlatformId(e.target.value)} aria-label="แพลตฟอร์ม" className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs">
            <option value="">ทุกแพลตฟอร์ม</option>
            {(d?.filters.platforms ?? []).map((p) => <option key={p.id} value={p.id}>{p.name_th}</option>)}
          </select>
          <select value={brandId} onChange={(e) => setBrandId(e.target.value)} aria-label="แบรนด์/ร้าน" className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs">
            <option value="">ทุกแบรนด์/ร้าน</option>
            {(d?.filters.brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <PeriodPicker value={period} onChange={setPeriod} />
        </div>
        {/* สถานะการเชื่อมต่อ (ดึงออเดอร์ + ดึงสินค้า) — กด = หน้าสถานะ */}
        {conn.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500">การเชื่อมต่อ</span>
            {conn.map((s) => {
              const catBad = s.catalog && !s.catalog.ok;
              const bad = s.state !== "ok" || catBad;
              return (
                <Link key={`${s.platform}:${s.brand_id}`} href="/master/platform-orders/pull-status"
                  title={[s.headline, s.fix, s.catalog ? `ดึงสินค้า: ${s.catalog.ok ? `ปกติ (${agoText(s.catalog.at)})` : s.catalog.error ?? "มีปัญหา"}` : null].filter(Boolean).join("\n")}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${bad ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600"}`}>
                  <span className={STATE_CLS[catBad ? "slow" : s.state] ?? "text-slate-400"}><Icon value={bad ? "i:alert-triangle" : "i:circle-check"} /></span>
                  {s.label}{bad && <span className="max-w-[12rem] truncate"> · {catBad ? "ดึงสินค้าไม่สำเร็จ" : s.headline}</span>}
                </Link>
              );
            })}
            <Link href="/master/platform-orders/pull-status" className="text-violet-700 hover:underline">{connBad ? `มีปัญหา ${connBad} จุด — ดูหน้าสถานะ →` : "ดูหน้าสถานะ →"}</Link>
          </div>
        )}
      </header>

      {loading && !d ? <LoadingState /> : failed && !d ? <ErrorState title="โหลดข้อมูลไม่สำเร็จ" onRetry={() => void load()} /> : !kpi || !d ? null : (
        <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {failed && <p className="text-xs text-rose-600">โหลดข้อมูลล่าสุดไม่สำเร็จ — ตัวเลขเป็นของรอบก่อน <button type="button" onClick={() => void load()} className="underline">ลองใหม่</button></p>}

          {/* การ์ดตัวเลขหลัก */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">{money ? "ยอดขาย" : "ออเดอร์ที่ขายได้"}{rangeLabel === "วันนี้" ? "วันนี้" : ` · ${rangeLabel}`}</div>
              {money ? (
                <>
                  <CountUp value={kpi.salesTotal ?? 0} format={baht} className="mt-1 block text-2xl font-semibold text-slate-900 sm:text-3xl" />
                  <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-slate-500" title="ยอดหลัก = ราคาสินค้าแบบหน้าร้าน (ตรงกับ Shopee) · ลูกค้าจ่ายจริง = หลังโค้ดส่วนลดของแพลตฟอร์ม/Coins">
                    <span>ลูกค้าจ่ายจริง {baht(kpi.salesPaid ?? 0)}</span>
                    {!d.nowCompare && d.prev && <Delta cur={kpi.salesPaid ?? 0} prev={d.prev.salesPaid} title={`เทียบช่วงก่อนหน้า ${shortDate(d.prev.from)} – ${shortDate(d.prev.to)}`} />}
                  </div>
                </>
              ) : (
                <CountUp value={kpi.salesOrders} format={(n) => `${num(n)} ออเดอร์`} className="mt-1 block text-2xl font-semibold text-slate-900 sm:text-3xl" />
              )}
              {d.nowCompare && <NowCompareLine nc={d.nowCompare} money={money} />}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center text-xs text-slate-500">ยอดเดือนนี้ ({shortMonth(d.month.ym)})
                {canTarget && money && <button type="button" onClick={() => { setTargetVal(target ? String(target) : ""); setTargetOpen(true); }} title={target ? "แก้/ลบเป้ายอดขายเดือนนี้" : "ตั้งเป้ายอดขายเดือนนี้"} className="ml-auto text-slate-400 hover:text-violet-700"><Icon value="i:target" /></button>}
              </div>
              {money
                ? <CountUp value={d.month.sales ?? 0} format={baht} className="mt-1 block text-2xl font-semibold text-slate-900 sm:text-3xl" />
                : <CountUp value={d.month.orders} format={(n) => `${num(n)} ออเดอร์`} className="mt-1 block text-2xl font-semibold text-slate-900 sm:text-3xl" />}
              {!money ? (
                <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-slate-500">
                  <span>เดือนก่อนช่วงเดียวกัน {num(d.month.prev.orders)} ออเดอร์</span>
                  <Delta cur={d.month.orders} prev={d.month.prev.orders} title={`เทียบ ${shortDate(d.month.prev.from)} – ${shortDate(d.month.prev.to)}`} />
                </div>
              ) : target ? (
                <div className="mt-1.5">
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-500 transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: ready ? `${targetPct}%` : "0%" }} /></div>
                  <div className="mt-0.5 text-[11px] text-slate-500">เป้า {baht(target)} · ได้ {targetPct.toFixed(0)}%</div>
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-slate-500">
                  <span>เดือนก่อนช่วงเดียวกัน {baht(d.month.prev.sales ?? 0)}</span>
                  <Delta cur={d.month.sales ?? 0} prev={d.month.prev.sales} title={`เทียบ ${shortDate(d.month.prev.from)} – ${shortDate(d.month.prev.to)}`} />
                </div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">ออเดอร์ · {rangeLabel}</div>
              <CountUp value={kpi.ordersCount} format={num} className="mt-1 block text-2xl font-semibold text-slate-900 sm:text-3xl" />
              <div className="mt-1 text-[11px] text-slate-500">{money && kpi.aov != null ? `เฉลี่ย ${baht(kpi.aov)}/ออเดอร์ · ` : ""}ยกเลิก {num(kpi.cancelled)} ({(kpi.cancelRate * 100).toFixed(0)}%){kpi.unpaid ? ` · ยังไม่จ่าย ${num(kpi.unpaid)}` : ""}</div>
            </div>
            <Link href={ordersHref} className="group rounded-xl border border-slate-200 bg-white p-4 hover:border-violet-300">
              <div className="text-xs text-slate-500">ต้องส่งวันนี้</div>
              <CountUp value={d.shipDue.today} format={num} className={`mt-1 block text-2xl font-semibold sm:text-3xl ${d.shipDue.today ? "text-amber-600" : "text-slate-900"}`} />
              <div className="mt-1 text-[11px] text-slate-500">
                {d.shipDue.late > 0 && <span className="font-medium text-rose-600">เลยกำหนด {num(d.shipDue.late)} · </span>}
                พรุ่งนี้ {num(d.shipDue.tomorrow)} · รอแพ็ค {num(kpi.ordersPending)} · รอส่ง {num(kpi.ordersToShip)}
                <span className="ml-1 text-violet-700 group-hover:underline">→</span>
              </div>
            </Link>
          </div>

          {/* เตือน: รายการในออเดอร์ยังไม่จับคู่ SKU */}
          {d.unmatched.lines > 0 && (
            <Link href={ordersHref} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 hover:bg-amber-100">
              <Icon value="i:alert-triangle" />
              <span>มีสินค้าในออเดอร์ {num(d.unmatched.lines)} รายการ ({num(d.unmatched.codes)} รหัส) ที่ยังไม่จับคู่ SKU — ตัดสต๊อกและนับขายดีไม่ได้</span>
              <span className="text-amber-700">{d.unmatched.top.map((t) => t.code).join(" · ")}</span>
              <span className="ml-auto font-medium">ไปจับคู่ →</span>
            </Link>
          )}

          {/* กราฟ 5 ตัว — การ์ดเดียวแท็บสลับเอง (v2 · ข้อ 1.3) */}
          <DashboardCharts charts={d.charts} byDay={d.byDay} byStatus={d.byStatus} platforms={d.filters.platforms} rangeLabel={rangeLabel}
            ordersQuery={brandId ? `brand=${encodeURIComponent(brandId)}` : ""} money={money} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <Card title="ยอดขายแยกช่องทาง" icon="i:building-store" right={<span className="text-[11px] font-normal text-slate-400">กด = ดูเฉพาะช่องทางนั้น</span>}>
                {ranked.length === 0 ? <p className="py-3 text-sm text-slate-400">ยังไม่มีข้อมูล</p> : ranked.map((p) => (
                  <button key={p.id} type="button" onClick={() => setPlatformId((c) => (c === p.id ? "" : p.id))}
                    className={`flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left text-sm hover:bg-slate-50 ${platformId === p.id ? "bg-violet-50" : ""}`}>
                    <span className="inline-flex w-28 shrink-0 items-center gap-1.5 truncate"><PlatformIcon code={p.code} iconKey={p.icon_key} size={16} />{p.name_th}</span>
                    <GrowBar pct={(pfVal(p) / maxPf) * 100} color={PF_COLOR[p.code] ?? "#64748b"} ready={ready} />
                    <span className="w-24 shrink-0 text-right tabular-nums text-slate-800">{money ? baht(p.sales ?? 0) : `${num(p.orders)} ออเดอร์`}</span>
                    {money && <span className="hidden w-20 shrink-0 text-right text-[11px] text-slate-400 sm:block">{num(p.orders)} ออเดอร์</span>}
                  </button>
                ))}
              </Card>

              <Card title="ออเดอร์ล่าสุด" icon="i:receipt" right={<Link href={ordersHref} className="text-[11px] font-normal text-violet-700 hover:underline">ศูนย์ออเดอร์ →</Link>}>
                {d.latest.length === 0 ? <p className="py-2 text-sm text-slate-400">ยังไม่มีออเดอร์</p> : (
                  <div className="divide-y divide-slate-100">
                    {d.latest.map((o) => {
                      const ps = o.products ?? [];
                      const more = Math.max(0, (o.item_count ?? ps.length) - 1);
                      return (
                        <button key={o.id} type="button" onClick={() => setOpenOrder(o.id)} title="กดดูรายละเอียดออเดอร์"
                          className={`flex w-full items-center gap-2 rounded-lg px-1 py-2 text-left text-sm hover:bg-slate-50 ${openOrder === o.id ? "bg-violet-50" : ""}`}>
                          <span className="w-11 shrink-0 text-xs tabular-nums text-slate-400">{hhmm(o.ordered_at)}</span>
                          {/* รูปสินค้า: ซ้อนไม่เกิน 3 รูป · ไม่มีรูป = กล่องว่าง */}
                          <span className="relative flex h-8 shrink-0 items-center" style={{ width: 32 + Math.min(2, Math.max(0, ps.length - 1)) * 10 }}>
                            {ps.length === 0 ? <span className="flex h-8 w-8 items-center justify-center rounded bg-slate-50 text-slate-300"><Icon value="i:photo" /></span>
                              : ps.slice(0, 3).map((p, i) => p.image
                                ? <img key={i} src={p.image} alt="" loading="lazy" className="absolute h-8 w-8 rounded border-2 border-white object-cover" style={{ left: i * 10, zIndex: 3 - i }} />
                                : <span key={i} className="absolute flex h-8 w-8 items-center justify-center rounded border-2 border-white bg-slate-100 text-slate-300" style={{ left: i * 10, zIndex: 3 - i }}><Icon value="i:photo" /></span>)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-1 font-mono text-[11px] text-slate-700">{o.platform_code && <PlatformIcon code={o.platform_code} iconKey={o.icon_key} size={12} />}<span className="min-w-0 truncate">{ps[0]?.sku_code || ps[0]?.name || "—"}</span>{more > 0 && <span className="shrink-0 font-sans text-slate-400">+{more}</span>}</span>
                            <span className="block truncate font-mono text-[10px] text-slate-400">{o.order_no ?? "—"}</span>
                          </span>
                          {money && o.total != null && <span className="tabular-nums text-slate-800">{baht(o.total)}</span>}
                          <span className={`w-20 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] ${o.unpaid ? "bg-slate-100 text-slate-500" : ST_CLS[o.status] ?? "bg-slate-100 text-slate-600"}`}>{o.unpaid ? "ยังไม่จ่าย" : ST[o.status] ?? o.status}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>

            <div className="space-y-4">
              <LowStockCard brandId={brandId} />
            </div>
          </div>

          {kpi.catalogUnmatched > 0 && (
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <Icon value="i:link" />สินค้าบนแพลตฟอร์ม {num(kpi.catalogTotal)} รายการ · จับคู่ ERP แล้ว {num(kpi.catalogMatched)} · ยังไม่จับคู่ <b className="font-medium text-slate-800">{num(kpi.catalogUnmatched)}</b>
              <Link href="/master/platform-catalog" className="text-violet-700 hover:underline">ไปจับคู่ →</Link>
            </p>
          )}
        </div>
      )}

      {/* ตั้ง/แก้/ลบเป้ายอดขายเดือนนี้ */}
      {openOrder && d && (
        <OrderDetailDrawer id={openOrder} ids={d.latest.map((o) => o.id)} onNavigate={setOpenOrder}
          title={d.latest.find((o) => o.id === openOrder)?.order_no ?? null} onClose={() => setOpenOrder(null)} />
      )}
      {targetOpen && d && (
        <ERPModal open onClose={() => setTargetOpen(false)} size="sm" title={`เป้ายอดขาย ${shortMonth(d.month.ym)}${brandId ? ` · ${(d.filters.brands.find((b) => b.id === brandId)?.name) ?? ""}` : " · ทุกแบรนด์"}`}
          footer={
            <div className="flex items-center gap-2">
              {target && <button type="button" disabled={savingTarget} onClick={() => void saveTarget(true)} className="h-9 rounded-lg border border-rose-200 px-3 text-sm text-rose-700 hover:bg-rose-50">ลบเป้า</button>}
              <span className="flex-1" />
              <button type="button" onClick={() => setTargetOpen(false)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
              <button type="button" disabled={savingTarget || !(Number(targetVal) > 0)} onClick={() => void saveTarget(false)} className="h-9 rounded-lg bg-violet-600 px-4 text-sm text-white hover:bg-violet-700 disabled:opacity-50">บันทึก</button>
            </div>}>
          <label className="block text-sm text-slate-600">ยอดขายเป้าหมายทั้งเดือน (บาท · นับแบบราคาสินค้าหน้าร้าน)</label>
          <MoneyInput value={targetVal} onChange={setTargetVal} placeholder="เช่น 500,000" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3" autoFocus />
          <p className="mt-2 text-xs text-slate-500">ตอนนี้ได้ {baht(d.month.sales ?? 0)} · แก้หรือลบเป้าได้ตลอด (เก็บประวัติการแก้ไว้)</p>
        </ERPModal>
      )}
    </div>
  );
}
