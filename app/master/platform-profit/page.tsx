"use client";

/**
 * 💰 กำไร-ขาดทุนร้านออนไลน์ — /master/platform-profit · ข้อมูล /api/platform-profit (สูตรทั้งหมดอยู่ที่ API + lib/order-profit-calc)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-11-30 (แทน BigSeller ข้อ 3 · widget: ผัง A แท็บ 3 มุม + ข้อเสนอ 1-6)
 *   ยอดขาย − ร้านหัก (ค่าคอมฯ/ค่าบริการ/ค่าธุรกรรม/ค่าส่งที่ร้านออก/ส่วนลดร้าน/คืนเงิน) − ต้นทุน − ค่าแพ็ก = กำไร
 *   แท็บ: ต่อออเดอร์ (กดแถว = ใบแตกยอด) · ต่อวัน · ต่อร้าน
 *   1 ต้นทุนประมาณจากสูตรผลิตเมื่อไม่มีต้นทุน (ติดป้าย) · 2 ขายดีแต่ไม่มีต้นทุน + ช่องกรอก · 3 ค่าธรรมเนียมที่ยังไม่รู้ = ประมาณ (ติดป้าย)
 *   4 ไฮไลต์ขาดทุน + ปุ่ม "ขาดทุนเท่านั้น" + สาเหตุ · 5 ส่งออก Excel (DataTable) + พิมพ์ (/print/platform-profit) · 6 ค่าแพ็ก/กล่องต่อออเดอร์ (ตั้งค่า)
 * ⚠️ ต้นทุน/กำไร = เฉพาะคนมีสิทธิ์ดูต้นทุน — server ไม่ส่งตัวเลข (restricted) หน้าจอโชว์กุญแจแทน
 * ของกลาง: DataTable · PeriodPicker · PlatformIcon · HoverImage · Icon · state-views · ERPModal (ตั้งค่า) · MoneyInput · toast ย้อนกลับ · useMediaQuery
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { HoverImage } from "@/components/hover-image";
import { DataTable, type DataTableView } from "@/components/data-table";
import { PeriodPicker, periodPresets, type Period } from "@/components/date-input/period-picker";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useMediaQuery } from "@/lib/use-media-query";
import { TH_MONTHS } from "@/lib/date-range";
import type { DedCat, PackRule, ProfitAgg } from "@/lib/order-profit-calc";
import type { FeeRates } from "@/lib/parent-prices";
import { PROFIT_PRINT_STORE, type ProfitPrintMode, type ProfitPrintPayload, type ProfitPrintRow } from "@/lib/platform-profit-print-payload";
import { MissingCostPanel, type MissingSku } from "./missing-cost-panel";
import { ProfitSettingsModal } from "./settings-modal";

const baht = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");
const num = (n: number) => Math.round(n).toLocaleString("th-TH");
const bahtShort = (n: number) => (Math.abs(n) >= 1_000_000 ? `฿${(n / 1_000_000).toFixed(2)}M` : Math.abs(n) >= 10_000 ? `฿${(n / 1_000).toFixed(1)}K` : baht(n));
const pct = (n: number | null | undefined, d = 0) => (n == null ? "—" : `${(n * 100).toFixed(d)}%`);
const shortDate = (ymd: string | null) => (ymd ? `${+ymd.slice(8, 10)} ${TH_MONTHS[+ymd.slice(5, 7) - 1]}` : "—");
const hhmm = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

type Cat = { key: DedCat; label: string; color: string };
type OrderRow = {
  id: string; no: string | null; ordered_at: string | null; date: string | null; platform: string; platform_name: string; icon_key: string | null; shop: string; brand_id: string | null;
  items: string; lines: number; unmatched: number; image: string | null; qty: number;
  sales: number; ded: Record<DedCat, number> | null; dedTotal: number | null; feeSrc: "real" | "estimate" | "none" | "zero"; feeRate: number | null; payout: number | null;
  cost: number | null; costSrc: "real" | "estimate" | "partial" | "none" | null; pack: number | null; profit: number | null; margin: number | null; reasons: string[];
};
type Agg = Omit<ProfitAgg, "cost" | "costReal" | "costEst" | "costMissing" | "pack" | "profit" | "profitOrders" | "profitSales" | "margin" | "loss"> & {
  cost: number | null; costReal: number | null; costEst: number | null; costMissing: number | null; pack: number | null; profit: number | null; profitOrders: number | null; profitSales: number | null; margin: number | null; loss: number | null;
};
type ShopAgg = Agg & { label: string; platform: string; icon_key: string | null; brand_id: string | null };
type Resp = {
  range: { from: string; to: string; maxDays: number }; cats: Cat[];
  filters: { platforms: { id: string; code: string; name_th: string }[]; brands: { id: string; name: string }[] };
  total: Agg | null; shops: ShopAgg[]; days: Agg[]; orders: OrderRow[]; truncated: boolean; orderCount: number;
  missing: MissingSku[] | null; unmatched: { lines: number; sales: number };
  settings: { packRules: PackRule[]; feeRates: FeeRates }; restricted: boolean; error: string | null;
};
type Tab = ProfitPrintMode;
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "order", label: "ต่อออเดอร์", icon: "receipt" }, { key: "day", label: "ต่อวัน", icon: "calendar" }, { key: "shop", label: "ต่อร้าน", icon: "store" },
];

const Lock = () => <span className="inline-flex items-center gap-1 text-slate-400" title="ต้องมีสิทธิ์ดูต้นทุน"><Icon name="lock" /></span>;
const EstTag = ({ title }: { title: string }) => <span title={title} className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-medium text-amber-700">ประมาณ</span>;

function DedCell({ r }: { r: Pick<OrderRow, "dedTotal" | "feeSrc" | "sales"> }) {
  if (r.dedTotal == null) return <span className="text-xs text-slate-400" title="ร้านยังไม่ส่งค่าธรรมเนียม และยังไม่มี % ให้ประมาณ — ตั้ง % ได้ที่ปุ่มตั้งค่า">ยังไม่รู้</span>;
  if (r.feeSrc === "zero") return <span className="text-slate-400">฿0</span>;
  return <span className="text-rose-600">{baht(r.dedTotal)}{r.feeSrc === "estimate" && <EstTag title="ร้านยังไม่ส่งค่าธรรมเนียมจริงของใบนี้ — ใช้ % จริงของร้านเดียวกันในช่วงนี้ (หรือ % ที่ตั้งเอง)" />}</span>;
}
function CostCell({ cost, src, restricted }: { cost: number | null; src: OrderRow["costSrc"]; restricted: boolean }) {
  if (restricted) return <Lock />;
  if (cost == null) return <span className="text-xs text-amber-600">{src === "partial" ? "ไม่ครบ" : "ยังไม่มี"}</span>;
  return <span>{baht(cost)}{src === "estimate" && <EstTag title="บางรายการใช้ต้นทุนประมาณจากสูตรผลิต (วัตถุดิบ + ค่าแรงกลาง + งานเหมา)" />}</span>;
}
function ProfitCell({ profit, margin, restricted }: { profit: number | null; margin: number | null; restricted: boolean }) {
  if (restricted) return <Lock />;
  if (profit == null) return <span className="text-slate-300">—</span>;
  return <span className={profit < 0 ? "font-medium text-rose-600" : "text-emerald-600"}>{baht(profit)} <span className="text-xs text-slate-400">{pct(margin)}</span></span>;
}
function Card({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "danger" | "success" | "warn" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold sm:text-2xl ${tone === "danger" ? "text-rose-600" : tone === "success" ? "text-emerald-600" : tone === "warn" ? "text-amber-600" : "text-slate-900"}`}>{value}</div>
      {sub != null && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

/** ใบแตกยอดของ 1 ออเดอร์ */
function Waterfall({ r, cats, restricted }: { r: OrderRow; cats: Cat[]; restricted: boolean }) {
  const line = (label: React.ReactNode, v: number | null, cls = "text-slate-700", sign = "−") => (
    <li className="flex items-center justify-between gap-2 py-1.5"><span className="text-slate-600">{label}</span><span className={cls}>{v == null ? "—" : `${sign} ${baht(Math.abs(v))}`}</span></li>
  );
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2 text-xs text-slate-500"><PlatformIcon code={r.platform} iconKey={r.icon_key} size={16} /> {r.shop} · {shortDate(r.date)} {hhmm(r.ordered_at)}{r.no ? ` · ${r.no}` : ""}</div>
      <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{r.items}{r.unmatched > 0 && <span className="ml-1 text-amber-600">({r.unmatched} รายการยังไม่จับคู่สินค้า)</span>}</div>
      <ul className="divide-y divide-slate-100">
        <li className="flex justify-between py-1.5 font-medium"><span>ยอดขาย (มูลค่าสินค้า)</span><span>{baht(r.sales)}</span></li>
        {r.ded && r.feeSrc === "real"
          ? cats.filter((c) => Math.abs(r.ded![c.key]) >= 0.01).map((c) => <div key={c.key}>{line(<span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: c.color }} />{c.label}</span>, r.ded![c.key], r.ded![c.key] < 0 ? "text-emerald-600" : "text-rose-600", r.ded![c.key] < 0 ? "+" : "−")}</div>)
          : line(<>ร้านหัก {r.feeSrc === "estimate" ? <EstTag title={`ประมาณ ${pct(r.feeRate, 1)} ของยอด`} /> : r.feeSrc === "zero" ? "(ขายตรง ไม่มีค่าธรรมเนียม)" : "(ยังไม่รู้)"}</>, r.dedTotal, "text-rose-600")}
        {r.payout != null && <li className="flex justify-between py-1.5 text-slate-500"><span>= เงินเข้าร้าน{r.feeSrc === "real" ? " (จริง)" : ""}</span><span>{baht(r.payout)}</span></li>}
        {restricted ? <li className="flex justify-between py-1.5 text-slate-500"><span>ต้นทุน · ค่าแพ็ก · กำไร</span><Lock /></li> : <>
          {line(<>ต้นทุนสินค้า {r.costSrc === "estimate" && <EstTag title="ประมาณจากสูตรผลิต" />}{r.costSrc === "partial" && <span className="text-xs text-amber-600">(ไม่ครบทุกรายการ)</span>}{r.costSrc === "none" && <span className="text-xs text-amber-600">(ยังไม่มี)</span>}</>, r.cost)}
          {(r.pack ?? 0) > 0 && line("ค่าแพ็ก/กล่อง", r.pack)}
          <li className="flex justify-between border-t-2 border-slate-200 py-2 font-semibold"><span>กำไร</span><ProfitCell profit={r.profit} margin={r.margin} restricted={false} /></li>
          {r.reasons.length > 0 && <li className="py-1.5 text-xs text-rose-600"><Icon name="alert-triangle" /> ขาดทุนเพราะ: {r.reasons.join(" · ")}</li>}
        </>}
      </ul>
      {r.feeSrc === "real" && <p className="text-xs text-slate-400">ร้านหักรวม = ยอดขาย − เงินเข้าร้านจริง · ส่วนที่จัดหมวดไม่ได้อยู่ใน "อื่น ๆ"</p>}
    </div>
  );
}

export default function PlatformProfitPage() {
  const { can } = useAuth();
  const isWide = useMediaQuery("(min-width: 768px)");
  const [tab, setTab] = useState<Tab>("order");
  const [platformId, setPlatformId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [period, setPeriod] = useState<Period>(() => periodPresets()[3].range);   // ค่าเริ่ม = เดือนนี้
  const [d, setD] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [lossOnly, setLossOnly] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => { try { const t = new URLSearchParams(window.location.search).get("tab"); if (t === "day" || t === "shop" || t === "order") setTab(t); } catch { /* ignore */ } }, []);
  const pickTab = (t: Tab) => { setTab(t); try { const u = new URL(window.location.href); u.searchParams.set("tab", t); window.history.replaceState(null, "", u); } catch { /* ignore */ } };

  const load = useCallback(async (silent = false) => {
    const my = ++seq.current;
    if (!silent) { setLoading(true); setErr(null); }
    try {
      const q = new URLSearchParams({ from: period.from, to: period.to });
      if (platformId) q.set("platform_id", platformId);
      if (brandId) q.set("brand_id", brandId);
      const res = await apiFetch(`/api/platform-profit?${q}`);
      const j = (await res.json()) as Resp;
      if (!res.ok || j.error) throw new Error(j.error || "โหลดรายงานไม่สำเร็จ");
      if (my === seq.current) setD(j);
    } catch (e) { if (my === seq.current) setErr(e instanceof Error ? e.message : "โหลดรายงานไม่สำเร็จ"); }
    finally { if (my === seq.current) setLoading(false); }
  }, [period, platformId, brandId]);
  useEffect(() => { void load(); }, [load]);

  const restricted = d?.restricted ?? true;
  const cats = d?.cats ?? [];

  const orderCols = useMemo<ColumnDef<OrderRow>[]>(() => [
    { accessorKey: "date", header: "วันที่", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-slate-600">{shortDate(row.original.date)} <span className="text-slate-400">{hhmm(row.original.ordered_at)}</span></span> },
    { accessorKey: "shop", header: "ร้าน", cell: ({ row }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"><PlatformIcon code={row.original.platform} iconKey={row.original.icon_key} size={15} /> {row.original.shop}</span> },
    { accessorKey: "items", header: "ออเดอร์", cell: ({ row }) => (
      <span className="flex items-center gap-2">
        <HoverImage url={row.original.image} size={30} previewSize={220} fallback={<span className="flex h-[30px] w-[30px] items-center justify-center rounded bg-slate-100 text-slate-300"><Icon name="package" /></span>} />
        <span className="min-w-0"><span className="block max-w-[220px] truncate text-slate-800">{row.original.items}</span><span className="block text-xs text-slate-400">{row.original.no ?? "—"} · {num(row.original.qty)} ชิ้น</span></span>
      </span>
    ) },
    { accessorKey: "sales", header: "ยอดขาย", cell: ({ getValue }) => baht(getValue() as number) },
    { accessorKey: "dedTotal", header: "ร้านหัก", cell: ({ row }) => <DedCell r={row.original} /> },
    { accessorKey: "cost", header: "ต้นทุน", cell: ({ row }) => <CostCell cost={row.original.cost} src={row.original.costSrc} restricted={restricted} /> },
    { accessorKey: "profit", header: "กำไร", cell: ({ row }) => (
      <span className="whitespace-nowrap"><ProfitCell profit={row.original.profit} margin={row.original.margin} restricted={restricted} />
        {row.original.reasons.length > 0 && <span className="block text-[11px] text-rose-500">{row.original.reasons[0]}</span>}</span>
    ) },
  ], [restricted]);
  const orderViews = useMemo<DataTableView[]>(() => [
    { id: "all", label: "ทั้งหมด" },
    { id: "nocost", label: "ยังไม่มีต้นทุน", filter: (r) => (r as unknown as OrderRow).cost == null },
    { id: "est", label: "ร้านหักประมาณ", filter: (r) => (r as unknown as OrderRow).feeSrc === "estimate" },
    { id: "nofee", label: "ยังไม่รู้ค่าธรรมเนียม", filter: (r) => (r as unknown as OrderRow).feeSrc === "none" },
  ], []);

  const aggCols = useCallback(<T extends Agg>(first: ColumnDef<T>): ColumnDef<T>[] => [
    first,
    { accessorKey: "orders", header: "ใบ", cell: ({ getValue }) => num(getValue() as number) },
    { accessorKey: "sales", header: "ยอดขาย", cell: ({ getValue }) => baht(getValue() as number) },
    { accessorKey: "ded", header: "ร้านหัก", cell: ({ row }) => <span className="text-rose-600">{baht(row.original.ded)} <span className="text-xs text-slate-400">{pct(row.original.sales > 0 ? row.original.ded / row.original.sales : null)}</span></span> },
    { id: "feeCov", header: "ค่าธรรมเนียมจริง", cell: ({ row }) => <span className="text-xs text-slate-500">{num(row.original.feeReal)}/{num(row.original.orders)}{row.original.feeEst ? ` · ประมาณ ${num(row.original.feeEst)}` : ""}{row.original.feeUnknown ? ` · ไม่รู้ ${num(row.original.feeUnknown)}` : ""}</span> },
    { accessorKey: "cost", header: "ต้นทุน", cell: ({ row }) => (restricted ? <Lock /> : <span>{baht(row.original.cost ?? 0)} <span className="block text-[11px] text-slate-400">รู้ {num((row.original.costReal ?? 0) + (row.original.costEst ?? 0))}/{num(row.original.orders)} ใบ{row.original.costEst ? ` (ประมาณ ${num(row.original.costEst)})` : ""}</span></span>) },
    { accessorKey: "profit", header: "กำไร (ใบที่คิดได้)", cell: ({ row }) => (restricted ? <Lock /> : row.original.profitOrders ? <span><ProfitCell profit={row.original.profit} margin={row.original.margin} restricted={false} /><span className="block text-[11px] text-slate-400">{num(row.original.profitOrders)} ใบ{row.original.loss ? <span className="text-rose-500"> · ขาดทุน {num(row.original.loss)}</span> : ""}</span></span> : <span className="text-xs text-slate-400">รอต้นทุน</span>) },
  ], [restricted]);
  const dayCols = useMemo(() => aggCols<Agg>({ accessorKey: "key", header: "วัน", cell: ({ getValue }) => <span className="whitespace-nowrap">{shortDate(getValue() as string)}</span> }), [aggCols]);
  const shopCols = useMemo(() => aggCols<ShopAgg>({ accessorKey: "label", header: "ร้าน", cell: ({ row }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><PlatformIcon code={row.original.platform} iconKey={row.original.icon_key} size={16} /> {row.original.label}</span> }), [aggCols]);

  const orders = useMemo(() => (lossOnly ? (d?.orders ?? []).filter((o) => (o.profit ?? 0) < 0) : d?.orders ?? []), [d, lossOnly]);
  const t = d?.total ?? null;
  const lossCount = useMemo(() => (d?.orders ?? []).filter((o) => (o.profit ?? 0) < 0).length, [d]);
  // ช่องทางที่ยังไม่มีค่าธรรมเนียมจริงให้เทียบเลย → ตั้ง % ประมาณได้
  const estPlatforms = useMemo(() => {
    const byPf = new Map<string, { real: number; name: string }>();
    for (const s of d?.shops ?? []) { const g = byPf.get(s.platform) ?? { real: 0, name: s.label.split(" · ")[0] }; g.real += s.feeReal; byPf.set(s.platform, g); }
    for (const code of Object.keys(d?.settings.feeRates ?? {})) if (!byPf.has(code)) byPf.set(code, { real: 0, name: code });
    return [...byPf.entries()].filter(([, g]) => g.real < 10).map(([code, g]) => ({ code, name_th: g.name }));
  }, [d]);
  const canSettings = can("products.edit");
  const scopeText = d ? `${shortDate(d.range.from)} – ${shortDate(d.range.to)} ${+d.range.to.slice(0, 4) + 543}${platformId ? ` · ${d.filters.platforms.find((p) => p.id === platformId)?.name_th ?? ""}` : ""}${brandId ? ` · ${d.filters.brands.find((b) => b.id === brandId)?.name ?? ""}` : ""}` : "";

  const openPrint = () => {
    if (!d) return;
    const aggRow = (a: Agg, extra: Partial<ProfitPrintRow>): ProfitPrintRow => ({
      ...extra, orders: a.orders, sales: a.sales, ded: a.ded, dedEst: a.feeEst > 0, cost: a.cost, costEst: (a.costEst ?? 0) > 0, pack: a.pack, profit: a.profitOrders ? a.profit : null, margin: a.margin,
      note: `ค่าธรรมเนียมจริง ${a.feeReal}/${a.orders}${restricted ? "" : ` · ต้นทุน ${(a.costReal ?? 0) + (a.costEst ?? 0)}/${a.orders}`}`,
    });
    const rows: ProfitPrintRow[] = tab === "order"
      ? orders.map((o) => ({ date: o.date, shop: o.shop, no: o.no, items: o.items, sales: o.sales, ded: o.dedTotal, dedEst: o.feeSrc === "estimate", cost: o.cost, costEst: o.costSrc === "estimate", pack: o.pack, profit: o.profit, margin: o.margin, note: o.reasons.join(" · ") || null }))
      : tab === "day" ? d.days.map((a) => aggRow(a, { date: a.key })) : d.shops.map((a) => aggRow(a, { shop: a.label }));
    const payload: ProfitPrintPayload = {
      mode: tab, scope: scopeText + (tab === "order" && lossOnly ? " · เฉพาะขาดทุน" : ""), restricted, at: Date.now(), rows,
      total: { orders: t?.orders ?? 0, sales: t?.sales ?? 0, ded: t?.ded ?? 0, cost: t?.cost ?? null, pack: t?.pack ?? null, profit: t?.profitOrders ? t.profit : null, profitOrders: t?.profitOrders ?? null, margin: t?.margin ?? null },
    };
    const k = String(Date.now());
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) { const key = localStorage.key(i); if (key?.startsWith(PROFIT_PRINT_STORE)) localStorage.removeItem(key); }
      localStorage.setItem(PROFIT_PRINT_STORE + k, JSON.stringify(payload));
    } catch { /* เต็ม/ปิดอยู่ — หน้าพิมพ์จะบอกเอง */ }
    window.open(`/print/platform-profit?k=${k}`, "_blank", "noopener");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-slate-900">กำไร-ขาดทุนร้านออนไลน์</h1>
            <p className="text-sm text-slate-500">ยอดขาย − ร้านหัก (ค่าธรรมเนียม · ค่าส่ง · ส่วนลดร้าน) − ต้นทุน − ค่าแพ็ก = กำไร · ต่อออเดอร์ / ต่อวัน / ต่อร้าน</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/marketing/dashboard?tab=profit" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="package" /> กำไรรายสินค้า</Link>
            <button type="button" onClick={openPrint} disabled={!d} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="print" /> พิมพ์</button>
            {canSettings && <button type="button" onClick={() => setSettingsOpen(true)} disabled={!d} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="settings" /> ตั้งค่า</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
      </header>

      {loading && !d ? <LoadingState label="กำลังคิดกำไรทุกออเดอร์…" /> : err && !d ? <ErrorState title="โหลดรายงานกำไรไม่สำเร็จ" hint={err} onRetry={() => void load()} /> : !d || !t ? (
        <EmptyState title="ไม่มีออเดอร์ในช่วงนี้" hint="ลองเปลี่ยนช่วงวันที่ หรือเลือกทุกร้าน" />
      ) : (
        <div className={`space-y-4 ${loading ? "opacity-60 transition-opacity" : ""}`}>
          {restricted ? (
            <div className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800"><Icon name="lock" className="mt-0.5 shrink-0" /><span>คุณไม่มีสิทธิ์ดูต้นทุน — เห็นยอดขายและเงินที่ร้านหักเท่านั้น · ขอสิทธิ์ "ดูต้นทุน" จากแอดมินถ้าต้องการเห็นกำไร</span></div>
          ) : (t.profitOrders ?? 0) < t.orders * 0.5 && (
            <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <Icon name="alert-triangle" className="mt-0.5 shrink-0" />
              <span>คิดกำไรได้ {num(t.profitOrders ?? 0)} จาก {num(t.orders)} ออเดอร์ ({pct(t.orders ? (t.profitOrders ?? 0) / t.orders : 0)}) — ที่เหลือยังไม่มีต้นทุนครบทุกรายการ · กรอกต้นทุนตัวขายดีด้านล่างแล้วตัวเลขจะครบขึ้นทันที{d.unmatched.lines > 0 ? ` · มี ${num(d.unmatched.lines)} รายการ (${bahtShort(d.unmatched.sales)}) ยังไม่จับคู่สินค้า` : ""}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card label="ยอดขาย (มูลค่าสินค้า)" value={bahtShort(t.sales)} sub={`${num(t.orders)} ออเดอร์`} />
            <Card label="ร้านหัก" value={`-${bahtShort(t.ded)}`} tone="danger" sub={`${pct(t.sales ? t.ded / t.sales : null, 1)} · จริง ${num(t.feeReal)} ใบ${t.feeEst ? ` · ประมาณ ${num(t.feeEst)}` : ""}${t.feeUnknown ? ` · ไม่รู้ ${num(t.feeUnknown)}` : ""}`} />
            <Card label="ต้นทุนสินค้า" value={restricted ? <Lock /> : `-${bahtShort(t.cost ?? 0)}`} sub={restricted ? "ต้องมีสิทธิ์ดูต้นทุน" : `รู้ ${num((t.costReal ?? 0) + (t.costEst ?? 0))} ใบ${t.costEst ? ` (ประมาณ ${num(t.costEst)})` : ""}${(t.pack ?? 0) > 0 ? ` · ค่าแพ็ก ${bahtShort(t.pack ?? 0)}` : ""}`} />
            <Card label="กำไร (ใบที่คิดได้)" value={restricted ? <Lock /> : t.profitOrders ? bahtShort(t.profit ?? 0) : "—"} tone={restricted || !t.profitOrders ? undefined : (t.profit ?? 0) >= 0 ? "success" : "danger"} sub={restricted ? "ต้องมีสิทธิ์ดูต้นทุน" : t.profitOrders ? `${pct(t.margin, 1)} ของยอด · ${num(t.profitOrders)} ใบ` : "กรอกต้นทุนแล้วจะเห็นตัวเลข"} />
            <Card label="ออเดอร์ขาดทุน" value={restricted ? <Lock /> : num(t.loss ?? 0)} tone={!restricted && (t.loss ?? 0) > 0 ? "danger" : undefined} sub={restricted ? "" : <button type="button" disabled={!(t.loss ?? 0)} onClick={() => { pickTab("order"); setLossOnly(true); }} className="text-rose-600 hover:underline disabled:text-slate-400 disabled:no-underline">ดูเฉพาะขาดทุน →</button>} />
          </div>

          {!restricted && d.missing && d.missing.length > 0 && <MissingCostPanel rows={d.missing} canEdit={can("products.edit")} onSaved={() => void load(true)} />}

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="tablist">
              {TABS.map((x) => (
                <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => pickTab(x.key)}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm ${tab === x.key ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}><Icon name={x.icon} /> {x.label}</button>
              ))}
            </div>
            {tab === "order" && !restricted && (
              <button type="button" aria-pressed={lossOnly} onClick={() => setLossOnly((v) => !v)}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs ${lossOnly ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                <Icon name={lossOnly ? "check" : "alert-triangle"} /> ขาดทุนเท่านั้น ({num(lossCount)})
              </button>
            )}
            {tab === "order" && d.truncated && <span className="text-xs text-slate-400">แสดง {num(d.orders.length)} ใบล่าสุดจาก {num(d.orderCount)} ใบ (ตัวเลขสรุปนับครบทุกใบ)</span>}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-2 sm:p-4">
            {tab === "order" && (
              <DataTable<OrderRow> key={`o-${isWide}`} tableId="platform-profit-orders" data={orders} columns={orderCols} views={orderViews} pageSize={50}
                searchableKeys={["items", "no", "shop"]} searchPlaceholder="ค้นหา เลขออเดอร์ / รหัสสินค้า / ร้าน…"
                exportFilename="กำไรต่อออเดอร์" exportEntityType="platform_profit" emptyMessage={lossOnly ? "ไม่มีออเดอร์ขาดทุนในช่วงนี้" : "ไม่มีออเดอร์ในช่วงนี้"}
                enableCards defaultViewMode={isWide ? "table" : "cards"} cardConfig={{ primary: "items", subtitle: "shop", metrics: ["sales", "dedTotal", "profit"], lines: ["date"], layout: "compact" }}
                drawerTitle={(r) => `ออเดอร์ ${r.no ?? ""}`} drawerContent={(r) => <Waterfall r={r} cats={cats} restricted={restricted} />} />
            )}
            {tab === "day" && (
              <DataTable<Agg> key={`d-${isWide}`} tableId="platform-profit-days" data={d.days} columns={dayCols} pageSize={62}
                exportFilename="กำไรต่อวัน" exportEntityType="platform_profit" emptyMessage="ไม่มีออเดอร์ในช่วงนี้"
                enableCards defaultViewMode={isWide ? "table" : "cards"} cardConfig={{ primary: "key", metrics: ["sales", "ded", "profit"], lines: ["orders"], layout: "compact" }} />
            )}
            {tab === "shop" && (
              <DataTable<ShopAgg> key={`s-${isWide}`} tableId="platform-profit-shops" data={d.shops} columns={shopCols} pageSize={50}
                exportFilename="กำไรต่อร้าน" exportEntityType="platform_profit" emptyMessage="ไม่มีออเดอร์ในช่วงนี้"
                enableCards defaultViewMode={isWide ? "table" : "cards"} cardConfig={{ primary: "label", metrics: ["sales", "ded", "profit"], lines: ["orders"], layout: "compact" }}
                drawerTitle={(r) => `ร้านหักของ ${r.label}`} drawerContent={(r) => (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {cats.map((c) => (
                      <li key={c.key} className="flex items-center justify-between gap-2 py-2">
                        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: c.color }} /> {c.label}</span>
                        <span className="text-slate-700">{baht(r.byCat[c.key] || 0)} <span className="text-xs text-slate-400">({pct(r.dedReal ? (r.byCat[c.key] || 0) / r.sales : null, 1)})</span></span>
                      </li>
                    ))}
                    <li className="py-2 text-xs text-slate-400">แยกหมวดจาก {num(r.feeReal)} ใบที่ร้านส่งค่าธรรมเนียมจริงแล้ว{r.feeEst ? ` · อีก ${num(r.feeEst)} ใบใช้ % ประมาณ` : ""}</li>
                  </ul>
                )} />
            )}
          </div>

          <p className="px-1 text-xs text-slate-400">
            ยอดขาย = มูลค่าสินค้าหลังส่วนลดร้าน (ตรงกับ Shopee) · ร้านหักจริง = ยอดขาย − เงินเข้าร้านจริง (ดึงจากร้านทุก 30 นาที · Lazada ลงหลังตัดรอบ · TikTok ยังดึงไม่ได้) ·
            ต้นทุน = ราคาซื้อของ SKU → ต้นทุนรุ่น → ประมาณจากสูตรผลิต (วัตถุดิบ + ค่าแรงกลาง + งานเหมา) · ใบที่ต้นทุนไม่ครบทุกรายการไม่คิดกำไร (ไม่เดา)
          </p>
        </div>
      )}

      {d && <ProfitSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} onSaved={() => void load(true)}
        packRules={d.settings.packRules} feeRates={d.settings.feeRates} estPlatforms={estPlatforms} canPack={!restricted} />}
    </div>
  );
}
