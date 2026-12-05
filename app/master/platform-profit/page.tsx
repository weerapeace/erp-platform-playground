"use client";

/**
 * 💰 กำไร-ขาดทุนร้านออนไลน์ — /master/platform-profit · ข้อมูล /api/platform-profit (สูตรทั้งหมดอยู่ที่ API + lib/order-profit-calc)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-11-30 (แทน BigSeller ข้อ 3 · widget: ผัง A แท็บ 3 มุม + ข้อเสนอ 1-6)
 *   ยอดขาย − ร้านหัก (ค่าคอมฯ/ค่าบริการ/ค่าธุรกรรม/ค่าส่งที่ร้านออก/ส่วนลดร้าน/คืนเงิน) − ต้นทุน − ค่าแพ็ก = กำไร
 *   แท็บ: ต่อออเดอร์ (กดแถว = ใบแตกยอด) · ต่อวัน · ต่อร้าน · ค่าธรรมเนียมแยกแพลตฟอร์ม
 *   1 ต้นทุนประมาณจากสูตรผลิตเมื่อไม่มีต้นทุน (ติดป้าย) · 2 ขายดีแต่ไม่มีต้นทุน + ช่องกรอก · 3 ค่าธรรมเนียมที่ยังไม่รู้ = ประมาณ (ติดป้าย)
 *   4 ไฮไลต์ขาดทุน + ปุ่ม "ขาดทุนเท่านั้น" + สาเหตุ · 5 ส่งออก Excel (DataTable) + พิมพ์ (/print/platform-profit) · 6 ค่าแพ็ก/กล่องต่อออเดอร์ (ตั้งค่า)
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3 · กราฟแท่งซ้อน + ข้อเสนอ 1-8)
 *   3.1 กดการ์ด/ช่อง "ร้านหัก" "ต้นทุน" ของวัน/ร้าน → ลิ้นชักแตกยอด (agg-breakdown.tsx) · กดออเดอร์ทีละใบ = ลิ้นชักออเดอร์ตัวกลาง OrderDetailDrawer (ก่อน/ถัดไป · ↑↓)
 *   3.2 แท็บค่าธรรมเนียมแยกแพลตฟอร์ม (fee-tab.tsx) · กดตัวเลข → แท็บต่อออเดอร์กรองเฉพาะใบนั้น (OrderPick)
 *   3.3 ป้าย รอตัดรอบ/ตัดรอบบางส่วน (Lazada) · LINE SHOPPING อยู่ในตัวกรองเสมอ · TikTok/LINE ตั้ง % ประมาณได้ (มีค่าแนะนำ ไม่บันทึกเอง)
 *   3.5 การ์ดกำไรโชว์ "ยอดขายที่คิดกำไรได้" + เตือนเมื่อคิดได้ไม่ครบ · ปุ่มจับคู่สินค้า (ป๊อปของกลาง OrderItemsMatchView) → คิดใหม่ทันที
 * ⚠️ ต้นทุน/กำไร = เฉพาะคนมีสิทธิ์ดูต้นทุน — server ไม่ส่งตัวเลข (restricted) หน้าจอโชว์กุญแจแทน
 * ของกลาง: DataTable · PeriodPicker · PlatformIcon · HoverImage · Icon · state-views · ERPModal · Drawer · CountUp · MoneyInput · toast ย้อนกลับ · useMediaQuery
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { HoverImage } from "@/components/hover-image";
import { CountUp } from "@/components/count-up";
import { Drawer, ERPModal } from "@/components/modal";
import { DataTable, type DataTableView } from "@/components/data-table";
import { PeriodPicker, periodPresets, type Period } from "@/components/date-input/period-picker";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { OrderItemsMatchView } from "@/components/sku-matcher/orders-view";
import { OrderDetailDrawer } from "@/app/master/platform-orders/order-detail-drawer";
import { useMediaQuery } from "@/lib/use-media-query";
import { TH_MONTHS } from "@/lib/date-range";
import { PROFIT_PRINT_STORE, type ProfitPrintMode, type ProfitPrintPayload, type ProfitPrintRow } from "@/lib/platform-profit-print-payload";
import { MissingCostPanel } from "./missing-cost-panel";
import { ProfitSettingsModal } from "./settings-modal";
import { AggBreakdown, FeeBadges } from "./agg-breakdown";
import { FeeTab } from "./fee-tab";
import { baht, bahtShort, num, orderMatchesPick, pct, thDateTime, type Agg, type Cat, type OrderPick, type OrderRow, type Resp, type ShopAgg } from "./types";

const shortDate = (ymd: string | null) => (ymd ? `${+ymd.slice(8, 10)} ${TH_MONTHS[+ymd.slice(5, 7) - 1]}` : "—");
const hhmm = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

type Tab = ProfitPrintMode | "fees";
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "order", label: "ต่อออเดอร์", icon: "receipt" }, { key: "day", label: "ต่อวัน", icon: "calendar" }, { key: "shop", label: "ต่อร้าน", icon: "store" },
  { key: "fees", label: "ค่าธรรมเนียมแยกแพลตฟอร์ม", icon: "money" },
];
/** ลิ้นชักแตกยอดที่เปิดอยู่ */
type Brk = { agg: Agg; group: "all" | "day" | "shop"; key: string; section: "ded" | "cost" | null; title: string };

const Lock = () => <span className="inline-flex items-center gap-1 text-slate-400" title="ต้องมีสิทธิ์ดูต้นทุน"><Icon name="lock" /></span>;
const EstTag = ({ title }: { title: string }) => <span title={title} className="ml-1 rounded bg-amber-50 px-1 text-[10px] font-medium text-amber-700">ประมาณ</span>;
const PendTag = ({ partial }: { partial: boolean }) => (
  <span title={partial ? "ร้านตัดรอบให้แล้วบางรายการ (เช่น Lazada จ่ายทีละส่วน) — ระบบถามซ้ำจนครบ ระหว่างนี้ใช้ % ประมาณ" : "ร้านยังไม่ตัดรอบเงินของใบนี้ — ระบบถามซ้ำทุก 30 นาที ระหว่างนี้ใช้ % ประมาณ"}
    className="ml-1 rounded bg-sky-50 px-1 text-[10px] font-medium text-sky-700">{partial ? "ตัดรอบบางส่วน" : "รอตัดรอบ"}</span>
);

function DedCell({ r }: { r: Pick<OrderRow, "dedTotal" | "feeSrc" | "sales" | "feeState"> }) {
  if (r.dedTotal == null) return <span className="text-xs text-slate-400" title="ร้านยังไม่ส่งค่าธรรมเนียม และยังไม่มี % ให้ประมาณ — ตั้ง % ได้ที่ปุ่มตั้งค่า">ยังไม่รู้{r.feeState === "pending" || r.feeState === "partial" ? <PendTag partial={r.feeState === "partial"} /> : null}</span>;
  if (r.feeSrc === "zero") return <span className="text-slate-400">฿0</span>;
  const pend = r.feeState === "pending" || r.feeState === "partial";
  return <span className="text-rose-600">{baht(r.dedTotal)}{pend ? <PendTag partial={r.feeState === "partial"} /> : r.feeSrc === "estimate" && <EstTag title="ร้านยังไม่ส่งค่าธรรมเนียมจริงของใบนี้ — ใช้ % จริงของร้านเดียวกันในช่วงนี้ (หรือ % ที่ตั้งเอง)" />}</span>;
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
function Card({ label, value, sub, tone, onClick, hint }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "danger" | "success" | "warn"; onClick?: () => void; hint?: string }) {
  const body = <>
    <div className="flex items-center justify-between gap-1 text-xs text-slate-500">{label}{onClick && <Icon name="chevron-right" className="text-slate-300" />}</div>
    <div className={`mt-1 text-lg font-semibold sm:text-2xl ${tone === "danger" ? "text-rose-600" : tone === "success" ? "text-emerald-600" : tone === "warn" ? "text-amber-600" : "text-slate-900"}`}>{value}</div>
    {sub != null && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
  </>;
  return onClick
    ? <button type="button" onClick={onClick} title={hint} className="rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300 hover:shadow-sm sm:p-4">{body}</button>
    : <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">{body}</div>;
}
/** ช่องตัวเลขในตารางวัน/ร้านที่กดได้ (ไม่เปิดลิ้นชักของแถว) */
const CellBtn = ({ onClick, children, title }: { onClick: () => void; children: React.ReactNode; title: string }) => (
  <button type="button" title={title} onClick={(e) => { e.stopPropagation(); onClick(); }} className="-mx-1 rounded px-1 text-left hover:bg-violet-50 hover:underline decoration-dotted">{children}</button>
);

/** ใบแตกยอดของ 1 ออเดอร์ — เลิกใช้ในหน้านี้แล้ว (2026-12-05 ย้ายไปลิ้นชักออเดอร์ตัวกลาง OrderDetailDrawer) · เก็บไว้ตามที่ session หลักขอ */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function Waterfall({ r, cats, restricted }: { r: OrderRow; cats: Cat[]; restricted: boolean }) {
  const line = (label: React.ReactNode, v: number | null, cls = "text-slate-700", sign = "−") => (
    <li className="flex items-center justify-between gap-2 py-1.5"><span className="text-slate-600">{label}</span><span className={cls}>{v == null ? "—" : `${sign} ${baht(Math.abs(v))}`}</span></li>
  );
  const pend = r.feeState === "pending" || r.feeState === "partial";
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2 text-xs text-slate-500"><PlatformIcon code={r.platform} iconKey={r.icon_key} size={16} /> {r.shop} · {shortDate(r.date)} {hhmm(r.ordered_at)}{r.no ? ` · ${r.no}` : ""}</div>
      <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{r.items}{r.unmatched > 0 && <span className="ml-1 text-amber-600">({r.unmatched} รายการยังไม่จับคู่สินค้า)</span>}</div>
      <ul className="divide-y divide-slate-100">
        <li className="flex justify-between py-1.5 font-medium"><span>ยอดขาย (มูลค่าสินค้า)</span><span>{baht(r.sales)}</span></li>
        {r.ded && r.feeSrc === "real"
          ? cats.filter((c) => Math.abs(r.ded![c.key]) >= 0.01).map((c) => <div key={c.key}>{line(<span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: c.color }} />{c.label}</span>, r.ded![c.key], r.ded![c.key] < 0 ? "text-emerald-600" : "text-rose-600", r.ded![c.key] < 0 ? "+" : "−")}</div>)
          : line(<>ร้านหัก {pend ? <PendTag partial={r.feeState === "partial"} /> : r.feeSrc === "estimate" ? <EstTag title={`ประมาณ ${pct(r.feeRate, 1)} ของยอด`} /> : r.feeSrc === "zero" ? "(ขายตรง ไม่มีค่าธรรมเนียม)" : "(ยังไม่รู้)"}</>, r.dedTotal, "text-rose-600")}
        {r.payout != null && <li className="flex justify-between py-1.5 text-slate-500"><span>= เงินเข้าร้าน{r.feeSrc === "real" ? " (จริง)" : ""}</span><span>{baht(r.payout)}</span></li>}
        {restricted ? <li className="flex justify-between py-1.5 text-slate-500"><span>ต้นทุน · ค่าแพ็ก · กำไร</span><Lock /></li> : <>
          {line(<>ต้นทุนสินค้า {r.costSrc === "estimate" && <EstTag title="ประมาณจากสูตรผลิต" />}{r.costSrc === "partial" && <span className="text-xs text-amber-600">(ไม่ครบทุกรายการ)</span>}{r.costSrc === "none" && <span className="text-xs text-amber-600">(ยังไม่มี)</span>}</>, r.cost)}
          {(r.pack ?? 0) > 0 && line("ค่าแพ็ก/กล่อง", r.pack)}
          <li className="flex justify-between border-t-2 border-slate-200 py-2 font-semibold"><span>กำไร</span><ProfitCell profit={r.profit} margin={r.margin} restricted={false} /></li>
          {r.reasons.length > 0 && <li className="py-1.5 text-xs text-rose-600"><Icon name="alert-triangle" /> ขาดทุนเพราะ: {r.reasons.join(" · ")}</li>}
        </>}
      </ul>
      {r.feeSrc === "real" && <p className="text-xs text-slate-400">ร้านหักรวม = ยอดขาย − เงินเข้าร้านจริง · ส่วนที่จัดหมวดไม่ได้อยู่ใน &quot;อื่น ๆ&quot;{r.otherSplit && Math.abs(r.otherSplit.priceDiff) >= 1 ? ` (ราคาในรายการไม่ตรงกับที่ร้านคิด ${baht(r.otherSplit.priceDiff)})` : ""}</p>}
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
  const [pick, setPick] = useState<OrderPick | null>(null);
  const [brk, setBrk] = useState<Brk | null>(null);
  const [matchOpen, setMatchOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => { try { const t = new URLSearchParams(window.location.search).get("tab"); if (t === "day" || t === "shop" || t === "order" || t === "fees") setTab(t); } catch { /* ignore */ } }, []);
  const pickTab = (t: Tab) => { setTab(t); try { const u = new URL(window.location.href); u.searchParams.set("tab", t); window.history.replaceState(null, "", u); } catch { /* ignore */ } };

  const query = useMemo(() => {
    const q = new URLSearchParams({ from: period.from, to: period.to });
    if (platformId) q.set("platform_id", platformId);
    if (brandId) q.set("brand_id", brandId);
    return q.toString();
  }, [period, platformId, brandId]);
  const load = useCallback(async (silent = false) => {
    const my = ++seq.current;
    if (!silent) { setLoading(true); setErr(null); }
    try {
      const res = await apiFetch(`/api/platform-profit?${query}`);
      const j = (await res.json()) as Resp;
      if (!res.ok || j.error) throw new Error(j.error || "โหลดรายงานไม่สำเร็จ");
      if (my === seq.current) setD(j);
    } catch (e) { if (my === seq.current) setErr(e instanceof Error ? e.message : "โหลดรายงานไม่สำเร็จ"); }
    finally { if (my === seq.current) setLoading(false); }
  }, [query]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPick(null); }, [query]);

  const restricted = d?.restricted ?? true;
  const cats = d?.cats ?? [];
  const canSettings = can("products.edit");
  const canMatch = can("products.platforms.edit");
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const openBrk = useCallback((b: Brk) => setBrk(b), []);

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
    { id: "pend", label: "รอตัดรอบ", filter: (r) => { const s = (r as unknown as OrderRow).feeState; return s === "pending" || s === "partial"; } },
    { id: "nofee", label: "ยังไม่รู้ค่าธรรมเนียม", filter: (r) => (r as unknown as OrderRow).feeSrc === "none" },
  ], []);

  const aggCols = useCallback(<T extends Agg>(first: ColumnDef<T>, group: "day" | "shop", titleOf: (a: T) => string): ColumnDef<T>[] => [
    first,
    { accessorKey: "orders", header: "ใบ", cell: ({ getValue }) => num(getValue() as number) },
    { accessorKey: "sales", header: "ยอดขาย", cell: ({ getValue }) => baht(getValue() as number) },
    { accessorKey: "ded", header: "ร้านหัก", cell: ({ row }) => (
      <CellBtn title="ดูว่าร้านหักอะไรบ้าง" onClick={() => openBrk({ agg: row.original, group, key: row.original.key, section: "ded", title: `ร้านหัก · ${titleOf(row.original)}` })}>
        <span className="text-rose-600">{baht(row.original.ded)} <span className="text-xs text-slate-400">{pct(row.original.sales > 0 ? row.original.ded / row.original.sales : null)}</span></span>
      </CellBtn>
    ) },
    { id: "feeCov", header: "ค่าธรรมเนียมจริง", cell: ({ row }) => <span className="text-xs text-slate-500">{num(row.original.feeReal)}/{num(row.original.orders)}{row.original.feeEst ? ` · ประมาณ ${num(row.original.feeEst)}` : ""}{row.original.feePending + row.original.feePartial ? ` (รอตัดรอบ ${num(row.original.feePending + row.original.feePartial)})` : ""}{row.original.feeUnknown ? ` · ไม่รู้ ${num(row.original.feeUnknown)}` : ""}</span> },
    { accessorKey: "cost", header: "ต้นทุน", cell: ({ row }) => (restricted ? <Lock /> : (
      <CellBtn title="ดูต้นทุนแยกรายสินค้า" onClick={() => openBrk({ agg: row.original, group, key: row.original.key, section: "cost", title: `ต้นทุน · ${titleOf(row.original)}` })}>
        <span>{baht(row.original.cost ?? 0)} <span className="block text-[11px] text-slate-400">รู้ {num((row.original.costReal ?? 0) + (row.original.costEst ?? 0))}/{num(row.original.orders)} ใบ{row.original.costEst ? ` (ประมาณ ${num(row.original.costEst)})` : ""}</span></span>
      </CellBtn>
    )) },
    { accessorKey: "profit", header: "กำไร (ใบที่คิดได้)", cell: ({ row }) => (restricted ? <Lock /> : row.original.profitOrders ? <span><ProfitCell profit={row.original.profit} margin={row.original.margin} restricted={false} /><span className="block text-[11px] text-slate-400">{num(row.original.profitOrders)} ใบ{row.original.loss ? <span className="text-rose-500"> · ขาดทุน {num(row.original.loss)}</span> : ""}</span></span> : <span className="text-xs text-slate-400">รอต้นทุน</span>) },
  ], [restricted, openBrk]);
  const dayCols = useMemo(() => aggCols<Agg>({ accessorKey: "key", header: "วัน", cell: ({ getValue }) => <span className="whitespace-nowrap">{shortDate(getValue() as string)}</span> }, "day", (a) => shortDate(a.key)), [aggCols]);
  const shopCols = useMemo(() => aggCols<ShopAgg>({ accessorKey: "label", header: "ร้าน", cell: ({ row }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><PlatformIcon code={row.original.platform} iconKey={row.original.icon_key} size={16} /> {row.original.label}</span> }, "shop", (a) => a.label), [aggCols]);

  const orders = useMemo(() => {
    let xs = d?.orders ?? [];
    if (lossOnly) xs = xs.filter((o) => (o.profit ?? 0) < 0);
    if (pick) xs = xs.filter((o) => orderMatchesPick(o, pick));
    return xs;
  }, [d, lossOnly, pick]);
  const t = d?.total ?? null;
  const lossCount = useMemo(() => (d?.orders ?? []).filter((o) => (o.profit ?? 0) < 0).length, [d]);
  // ช่องทางที่ตั้ง % ประมาณได้ = ยังไม่มีค่าธรรมเนียมจริงให้เทียบ + TikTok/LINE SHOPPING เสมอ (ยังดึงตัวจริงไม่ได้)
  // ค่าแนะนำ = % จริงของ Shopee ช่วงนี้ (ไม่รวมส่วนลดร้าน) — โชว์เป็นตัวช่วยกรอกเท่านั้น ไม่บันทึกเอง
  const estPlatforms = useMemo(() => {
    const names = new Map((d?.filters.platforms ?? []).map((p) => [p.code, p.name_th]));
    const byPf = new Map<string, { real: number; name: string }>();
    let shDed = 0, shDisc = 0, shSales = 0;
    for (const s of d?.shops ?? []) {
      const g = byPf.get(s.platform) ?? { real: 0, name: names.get(s.platform) ?? s.label.split(" · ")[0] }; g.real += s.feeReal; byPf.set(s.platform, g);
      if (s.platform === "shopee") { shDed += s.dedReal; shDisc += s.byCat.discount ?? 0; shSales += s.salesReal; }
    }
    for (const code of ["tiktok", "line_shopping", ...Object.keys(d?.settings.feeRates ?? {})]) if (!byPf.has(code)) byPf.set(code, { real: 0, name: names.get(code) ?? code });
    const hint = shSales > 0 ? Math.round(((shDed - shDisc) / shSales) * 1000) / 10 : null;
    return [...byPf.entries()].filter(([code, g]) => g.real < 10 || code === "tiktok" || code === "line_shopping")
      .map(([code, g]) => ({ code, name_th: g.name, hint: hint != null && hint > 0 ? hint : null }));
  }, [d]);
  const scopeText = d ? `${shortDate(d.range.from)} – ${shortDate(d.range.to)} ${+d.range.to.slice(0, 4) + 543}${platformId ? ` · ${d.filters.platforms.find((p) => p.id === platformId)?.name_th ?? ""}` : ""}${brandId ? ` · ${d.filters.brands.find((b) => b.id === brandId)?.name ?? ""}` : ""}` : "";
  const goPick = useCallback((p: OrderPick) => { setPick(p); setLossOnly(false); pickTab("order"); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const openPrint = () => {
    if (!d || tab === "fees") return;
    const aggRow = (a: Agg, extra: Partial<ProfitPrintRow>): ProfitPrintRow => ({
      ...extra, orders: a.orders, sales: a.sales, ded: a.ded, dedEst: a.feeEst > 0, cost: a.cost, costEst: (a.costEst ?? 0) > 0, pack: a.pack, profit: a.profitOrders ? a.profit : null, margin: a.margin,
      note: `ค่าธรรมเนียมจริง ${a.feeReal}/${a.orders}${restricted ? "" : ` · ต้นทุน ${(a.costReal ?? 0) + (a.costEst ?? 0)}/${a.orders}`}`,
    });
    const rows: ProfitPrintRow[] = tab === "order"
      ? orders.map((o) => ({ date: o.date, shop: o.shop, no: o.no, items: o.items, sales: o.sales, ded: o.dedTotal, dedEst: o.feeSrc === "estimate", cost: o.cost, costEst: o.costSrc === "estimate", pack: o.pack, profit: o.profit, margin: o.margin, note: o.reasons.join(" · ") || null }))
      : tab === "day" ? d.days.map((a) => aggRow(a, { date: a.key })) : d.shops.map((a) => aggRow(a, { shop: a.label }));
    const payload: ProfitPrintPayload = {
      mode: tab, scope: scopeText + (tab === "order" && lossOnly ? " · เฉพาะขาดทุน" : "") + (tab === "order" && pick ? ` · ${pick.label}` : ""), restricted, at: Date.now(), rows,
      total: { orders: t?.orders ?? 0, sales: t?.sales ?? 0, ded: t?.ded ?? 0, cost: t?.cost ?? null, pack: t?.pack ?? null, profit: t?.profitOrders ? t.profit : null, profitOrders: t?.profitOrders ?? null, margin: t?.margin ?? null },
    };
    const k = String(Date.now());
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) { const key = localStorage.key(i); if (key?.startsWith(PROFIT_PRINT_STORE)) localStorage.removeItem(key); }
      localStorage.setItem(PROFIT_PRINT_STORE + k, JSON.stringify(payload));
    } catch { /* เต็ม/ปิดอยู่ — หน้าพิมพ์จะบอกเอง */ }
    window.open(`/print/platform-profit?k=${k}`, "_blank", "noopener");
  };

  const profitShare = t && t.sales > 0 && t.profitSales != null ? t.profitSales / t.sales : null;

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-slate-900">กำไร-ขาดทุนร้านออนไลน์</h1>
            <p className="text-sm text-slate-500">ยอดขาย − ร้านหัก (ค่าธรรมเนียม · ค่าส่ง · ส่วนลดร้าน) − ต้นทุน − ค่าแพ็ก = กำไร · กดตัวเลขร้านหัก/ต้นทุนเพื่อดูว่ามาจากอะไร</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/marketing/dashboard?tab=profit" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="package" /> กำไรรายสินค้า</Link>
            <button type="button" onClick={openPrint} disabled={!d || tab === "fees"} title={tab === "fees" ? "แท็บนี้ใช้ปุ่มส่งออก Excel ในตาราง" : undefined} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="print" /> พิมพ์</button>
            {canSettings && <button type="button" onClick={openSettings} disabled={!d} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="settings" /> ตั้งค่า</button>}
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
            <div className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800"><Icon name="lock" className="mt-0.5 shrink-0" /><span>คุณไม่มีสิทธิ์ดูต้นทุน — เห็นยอดขายและเงินที่ร้านหักเท่านั้น · ขอสิทธิ์ &quot;ดูต้นทุน&quot; จากแอดมินถ้าต้องการเห็นกำไร</span></div>
          ) : (t.profitOrders ?? 0) < t.orders && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <Icon name="alert-triangle" className="shrink-0" />
              <span className="min-w-0 flex-1">คิดกำไรได้ {num(t.profitOrders ?? 0)} จาก {num(t.orders)} ออเดอร์ ({pct(t.orders ? (t.profitOrders ?? 0) / t.orders : 0)}) — ที่เหลือยังไม่มีต้นทุนครบทุกรายการ · กรอกต้นทุนตัวขายดีด้านล่างแล้วตัวเลขจะครบขึ้นทันที{d.unmatched.lines > 0 ? ` · มี ${num(d.unmatched.lines)} รายการ (${bahtShort(d.unmatched.sales)}) ยังไม่จับคู่สินค้า` : ""}</span>
              {d.unmatched.lines > 0 && canMatch && <button type="button" onClick={() => setMatchOpen(true)} className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-white px-2 text-amber-800 hover:bg-amber-100"><Icon name="link" /> จับคู่สินค้า</button>}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card label="ยอดขาย (มูลค่าสินค้า)" value={<CountUp value={t.sales} format={bahtShort} />} sub={`${num(t.orders)} ออเดอร์`} />
            <Card label="ร้านหัก" value={<>-<CountUp value={t.ded} format={bahtShort} /></>} tone="danger" hint="ดูว่าร้านหักอะไรบ้าง"
              onClick={() => openBrk({ agg: t, group: "all", key: "", section: "ded", title: `ร้านหัก · ${scopeText}` })}
              sub={`${pct(t.sales ? t.ded / t.sales : null, 1)} · จริง ${num(t.feeReal)} ใบ${t.feeEst ? ` · ประมาณ ${num(t.feeEst)}` : ""}${t.feeUnknown ? ` · ไม่รู้ ${num(t.feeUnknown)}` : ""}`} />
            <Card label="ต้นทุนสินค้า" value={restricted ? <Lock /> : <>-<CountUp value={t.cost ?? 0} format={bahtShort} /></>} hint="ดูต้นทุนแยกรายสินค้า"
              onClick={restricted ? undefined : () => openBrk({ agg: t, group: "all", key: "", section: "cost", title: `ต้นทุน · ${scopeText}` })}
              sub={restricted ? "ต้องมีสิทธิ์ดูต้นทุน" : `รู้ ${num((t.costReal ?? 0) + (t.costEst ?? 0))} ใบ${t.costEst ? ` (ประมาณ ${num(t.costEst)})` : ""}${(t.pack ?? 0) > 0 ? ` · ค่าแพ็ก ${bahtShort(t.pack ?? 0)}` : ""}`} />
            <Card label="กำไร (ใบที่คิดได้)" value={restricted ? <Lock /> : t.profitOrders ? <CountUp value={t.profit ?? 0} format={bahtShort} /> : "—"} tone={restricted || !t.profitOrders ? undefined : (t.profit ?? 0) >= 0 ? "success" : "danger"}
              sub={restricted ? "ต้องมีสิทธิ์ดูต้นทุน" : t.profitOrders ? <>
                {pct(t.margin, 1)} ของยอดที่คิดได้ · {num(t.profitOrders)} ใบ
                <span className="block">ยอดขายที่คิดกำไรได้ {bahtShort(t.profitSales ?? 0)}</span>
                {profitShare != null && profitShare < 0.9 && <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-50 px-1 text-[11px] font-medium text-amber-700"><Icon name="alert-triangle" /> คิดได้แค่ {pct(profitShare)} ของยอดขาย</span>}
              </> : "กรอกต้นทุนแล้วจะเห็นตัวเลข"} />
            <Card label="ออเดอร์ขาดทุน" value={restricted ? <Lock /> : <CountUp value={t.loss ?? 0} />} tone={!restricted && (t.loss ?? 0) > 0 ? "danger" : undefined} sub={restricted ? "" : <button type="button" disabled={!(t.loss ?? 0)} onClick={() => { setPick(null); pickTab("order"); setLossOnly(true); }} className="text-rose-600 hover:underline disabled:text-slate-400 disabled:no-underline">ดูเฉพาะขาดทุน →</button>} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-slate-500">
            <span>ค่าธรรมเนียม:</span><FeeBadges a={t} />
            {thDateTime(d.feeAt) && <span className="text-slate-400">· ดึงจากร้านล่าสุด {thDateTime(d.feeAt)}</span>}
          </div>

          {!restricted && d.missing && d.missing.length > 0 && <MissingCostPanel rows={d.missing} canEdit={can("products.edit")} onSaved={() => void load(true)} />}

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-0.5" role="tablist">
              {TABS.map((x) => (
                <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => pickTab(x.key)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${tab === x.key ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}><Icon name={x.icon} /> {x.label}</button>
              ))}
            </div>
            {tab === "order" && !restricted && (
              <button type="button" aria-pressed={lossOnly} onClick={() => setLossOnly((v) => !v)}
                className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs ${lossOnly ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                <Icon name={lossOnly ? "check" : "alert-triangle"} /> ขาดทุนเท่านั้น ({num(lossCount)})
              </button>
            )}
            {tab === "order" && pick && (
              <span className="inline-flex h-8 items-center gap-1 rounded-full border border-violet-300 bg-violet-50 pl-3 pr-1 text-xs text-violet-800">
                <PlatformIcon code={pick.platform} size={13} /> {pick.label} ({num(orders.length)} ใบ)
                <button type="button" onClick={() => setPick(null)} aria-label="ล้างตัวกรองนี้" className="rounded-full p-1 hover:bg-violet-100"><Icon name="x" /></button>
              </span>
            )}
            {tab === "order" && d.truncated && <span className="text-xs text-slate-400">แสดง {num(d.orders.length)} ใบล่าสุดจาก {num(d.orderCount)} ใบ (ตัวเลขสรุปนับครบทุกใบ)</span>}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-2 sm:p-4">
            {tab === "order" && (
              <DataTable<OrderRow> key={`o-${isWide}`} stickyMode="page" defaultTotals tableId="platform-profit-orders" data={orders} columns={orderCols} views={orderViews} pageSize={50}
                searchableKeys={["items", "no", "shop"]} searchPlaceholder="ค้นหา เลขออเดอร์ / รหัสสินค้า / ร้าน…"
                exportFilename="กำไรต่อออเดอร์" exportEntityType="platform_profit" emptyMessage={lossOnly ? "ไม่มีออเดอร์ขาดทุนในช่วงนี้" : pick ? "ไม่มีออเดอร์ที่เข้าเงื่อนไขนี้ในรายการที่แสดง" : "ไม่มีออเดอร์ในช่วงนี้"}
                enableCards defaultViewMode={isWide ? "table" : "cards"} cardConfig={{ primary: "items", subtitle: "shop", metrics: ["sales", "dedTotal", "profit"], lines: ["date"], layout: "compact" }}
                onRowClick={(r) => setOpenId(r.id)} />
            )}
            {tab === "day" && (
              <DataTable<Agg> key={`d-${isWide}`} stickyMode="page" defaultTotals tableId="platform-profit-days" data={d.days} columns={dayCols} pageSize={62}
                exportFilename="กำไรต่อวัน" exportEntityType="platform_profit" emptyMessage="ไม่มีออเดอร์ในช่วงนี้"
                enableCards defaultViewMode={isWide ? "table" : "cards"} cardConfig={{ primary: "key", metrics: ["sales", "ded", "profit"], lines: ["orders"], layout: "compact" }}
                drawerTitle={(r) => `วันที่ ${shortDate(r.key)}`} drawerContent={(r) => (
                  <AggBreakdown agg={r} cats={cats} restricted={restricted} query={query} group="day" groupKey={r.key} section={null} feeAt={d.feeAt}
                    canEditCost={canSettings} canSettings={canSettings} onOpenSettings={openSettings} onSaved={() => void load(true)} onMatch={canMatch ? () => setMatchOpen(true) : undefined} />
                )} />
            )}
            {tab === "shop" && (
              <DataTable<ShopAgg> key={`s-${isWide}`} stickyMode="page" defaultTotals tableId="platform-profit-shops" data={d.shops} columns={shopCols} pageSize={50}
                exportFilename="กำไรต่อร้าน" exportEntityType="platform_profit" emptyMessage="ไม่มีออเดอร์ในช่วงนี้"
                enableCards defaultViewMode={isWide ? "table" : "cards"} cardConfig={{ primary: "label", metrics: ["sales", "ded", "profit"], lines: ["orders"], layout: "compact" }}
                drawerTitle={(r) => r.label} drawerContent={(r) => (
                  <AggBreakdown agg={r} cats={cats} restricted={restricted} query={query} group="shop" groupKey={r.key} section={null} feeAt={d.feeAt}
                    canEditCost={canSettings} canSettings={canSettings} onOpenSettings={openSettings} onSaved={() => void load(true)} onMatch={canMatch ? () => setMatchOpen(true) : undefined} />
                )} />
            )}
            {tab === "fees" && (
              <FeeTab shops={d.shops} cats={cats} platforms={d.filters.platforms} query={query} canSettings={canSettings} onOpenSettings={openSettings}
                onPick={goPick} tiktokFinance={d.tiktokFinance} isWide={isWide} />
            )}
          </div>

          <p className="px-1 text-xs text-slate-400">
            ยอดขาย = มูลค่าสินค้าหลังส่วนลดร้าน (ตรงกับ Shopee) · ร้านหักจริง = ยอดขาย − เงินเข้าร้านจริง (ดึงจากร้านทุก 30 นาที · Lazada ลงหลังตัดรอบ และถามซ้ำจนครบ · TikTok ดึงได้เมื่อเปิดสิทธิ์การเงินให้แอป · LINE SHOPPING ใช้ % ที่ตั้งเอง) ·
            ต้นทุน = ราคาซื้อของ SKU → ต้นทุนรุ่น → ประมาณจากสูตรผลิต (วัตถุดิบ + ค่าแรงกลาง + งานเหมา) · ใบที่ต้นทุนไม่ครบทุกรายการไม่คิดกำไร (ไม่เดา)
          </p>
        </div>
      )}

      {d && brk && (
        <Drawer open onClose={() => setBrk(null)} title={brk.title} size="lg" storageKey="platform-profit-breakdown">
          <AggBreakdown agg={(brk.group === "all" ? d.total : brk.group === "day" ? d.days.find((x) => x.key === brk.key) : d.shops.find((x) => x.key === brk.key)) ?? brk.agg} cats={cats} restricted={restricted} query={query} group={brk.group} groupKey={brk.key} section={brk.section} feeAt={d.feeAt}
            canEditCost={canSettings} canSettings={canSettings} onOpenSettings={openSettings} onSaved={() => void load(true)} onMatch={canMatch ? () => setMatchOpen(true) : undefined} />
        </Drawer>
      )}
      {openId && (
        <OrderDetailDrawer id={openId} ids={orders.map((r) => r.id)} onNavigate={setOpenId} title={orders.find((r) => r.id === openId)?.no ?? d?.orders.find((r) => r.id === openId)?.no ?? null}
          onClose={() => setOpenId(null)} onChanged={() => void load(true)} />
      )}
      {matchOpen && (
        <ERPModal open onClose={() => setMatchOpen(false)} title="จับคู่สินค้าในออเดอร์" description="จับคู่แล้วระบบคิดต้นทุน/กำไรของออเดอร์นั้นใหม่ให้ทันที" size="xl">
          <OrderItemsMatchView onMatched={() => void load(true)} />
        </ERPModal>
      )}
      {d && <ProfitSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} onSaved={() => void load(true)}
        packRules={d.settings.packRules} feeRates={d.settings.feeRates} estPlatforms={estPlatforms} canPack={!restricted} />}
    </div>
  );
}
