"use client";

/**
 * หน้ารายงานสินค้าจมทุน (/master/dead-stock) — แบบ A ราย SKU (เจ้าของเลือก 2026-11-30)
 *   ปุ่มช่วงด้านบน = ตัวกรอง (ไม่ขาย 7 วัน / 1 เดือน / 3 เดือน / 1 ปี / ไม่เคยขาย) · ตารางกลาง DataTable (ค้น · ส่งออก Excel = ข้อ 6 · มือถือเป็นการ์ด)
 *   ข้อ 2 ติ๊กแล้ว "เตรียมโปรลดราคา" = ทำรายการราคาโปร + Excel (ไม่ส่งขึ้นร้าน) · ข้อ 3 กรอกต้นทุนเร็วในตาราง (สิทธิ์ต้นทุน + แก้สินค้า · ย้อนกลับได้)
 *   ข้อ 4 วัตถุดิบที่หลุดอยู่บนร้าน แยกเป็นกล่อง "ควรเช็ก" (ไม่ปนในตัวเลข) · ส่วนล่าง = ขายดีประจำเดือน
 * ⚠️ ดูอย่างเดียว — ไม่ส่งอะไรขึ้นร้าน · กติกา lib/dead-stock · ข้อมูล GET /api/dead-stock
 */
import { tr } from "@/lib/lang";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { ERPSelect } from "@/components/form";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { STOCK_SHOP_LABEL } from "@/lib/online-stock";
import {
  DEAD_PERIODS, DEFAULT_DEAD_PERIOD, countByPeriod, idleLabel, isDeadIn, summarizeDead, thMonth,
  type BestSeller, type DeadPeriod, type DeadStockRow,
} from "@/lib/dead-stock";
import { CostCell } from "./cost-cell";
import { PromoPrepModal } from "./promo-prep-modal";

type ApiResult = {
  rows: DeadStockRow[]; best: BestSeller[]; months: string[]; data_since: string | null; unmatched_items: number; with_cost: boolean;
  month: { ym: string; sales: number; qty: number; orders: number; prev: { ym: string; sales: number; qty: number; orders: number } };
  fresh: Record<string, string | null | undefined>; generated_at: string; error?: string;
};
type TableRow = DeadStockRow & { name_text: string; last_text: string; shop_text: string } & Record<string, unknown>;

const n0 = (n: number) => Math.round(n).toLocaleString("th-TH");
const baht = (n: number) => `฿${n0(n)}`;
const bahtShort = (n: number) => (n >= 1_000_000 ? `฿${(n / 1_000_000).toFixed(2)}M` : n >= 10_000 ? `฿${(n / 1000).toFixed(1)}K` : baht(n));
const thDate = (ymd: string | null) => (ymd ? new Date(`${ymd}T00:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }) : "—");
const isoDate = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10) : null);

export function DeadStockView() {
  const { can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<ApiResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<DeadPeriod>(DEFAULT_DEAD_PERIOD);
  const [showMaterial, setShowMaterial] = useState(false);
  const [brandId, setBrandId] = useState("");
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [month, setMonth] = useState("");
  const [promoRows, setPromoRows] = useState<DeadStockRow[] | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const withCost = !!data?.with_cost;
  const canEditCost = withCost && can("products.edit");

  const load = useCallback(async (opts: { fresh?: boolean; month?: string } = {}) => {
    setLoading(true); setError(null);
    try {
      const q = new URLSearchParams();
      if (opts.month) q.set("month", opts.month);
      if (opts.fresh) q.set("fresh", "1");
      const r = await apiFetch(`/api/dead-stock${q.size ? `?${q}` : ""}`);
      const j = (await r.json()) as ApiResult;
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j);
    } catch (e) { setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    apiFetch("/api/platform-accounts").then((r) => r.json())
      .then((j) => setBrands(((j.brands ?? []) as { id: string; name: string }[]).map((b) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, []);

  const byBrand = useMemo(() => (data?.rows ?? []).filter((r) => !brandId || r.brand_id === brandId), [data, brandId]);
  const goods = useMemo(() => byBrand.filter((r) => !r.material), [byBrand]);
  const materials = useMemo(() => byBrand.filter((r) => r.material && isDeadIn(period, r)), [byBrand, period]);
  const counts = useMemo(() => countByPeriod(goods), [goods]);
  const dead = useMemo(() => (showMaterial ? materials : goods.filter((r) => isDeadIn(period, r))), [goods, materials, period, showMaterial]);
  const sum = useMemo(() => summarizeDead(dead, withCost), [dead, withCost]);
  const rows: TableRow[] = useMemo(() => dead.map((r) => ({
    ...r, name_text: [r.name, r.color].filter(Boolean).join(" · "),
    last_text: r.last_sale_at ? `${thDate(isoDate(r.last_sale_at))} (${idleLabel(r.idle_days)})` : "ไม่เคยขาย",
    shop_text: STOCK_SHOP_LABEL[r.qty_from],
  })).sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.qty - a.qty), [dead]);

  /** กรอกต้นทุนแล้ว → อัปเดตแถวในหน้าทันที (ไม่ต้องโหลดใหม่) */
  const applyCost = (skuId: string, cost: number | null) => {
    setData((d) => d && { ...d, rows: d.rows.map((r) => (r.sku_id === skuId ? { ...r, unit_cost: cost, cost_from: cost == null ? null : "sku", cost_value: cost == null ? null : cost * r.qty } : r)) });
  };

  const columns: ColumnDef<TableRow>[] = [
    {
      id: "code", accessorKey: "code", header: "สินค้า", size: 300,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex min-w-0 items-start gap-2">
            <HoverImage url={r2ImageUrl(r.image_key, 120)} size={36} />
            <div className="min-w-0">
              <div className="font-mono text-xs text-slate-800">{r.code}</div>
              <div className="truncate text-xs text-slate-500">{r.name_text || r.parent_code || "—"}</div>
            </div>
          </div>
        );
      },
    },
    { id: "qty", accessorKey: "qty", header: "คงเหลือ", size: 86, cell: ({ row }) => <span className="tabular-nums font-medium" title={`ยอดจาก ${row.original.shop_text}`}>{n0(row.original.qty)}<span className="ml-1 text-[10px] font-normal text-slate-400">{row.original.shop_text}</span></span> },
    { id: "last_text", accessorKey: "last_text", header: "ขายล่าสุด", size: 150, cell: ({ row }) => <span className={`text-xs ${row.original.last_sale_at ? "text-slate-600" : "font-medium text-amber-700"}`}>{row.original.last_text}</span> },
    { id: "sold_total", accessorKey: "sold_total", header: "ขายรวม", size: 74, cell: ({ row }) => <span className="tabular-nums text-slate-600">{row.original.sold_total ? n0(row.original.sold_total) : <span className="text-slate-300">0</span>}</span> },
    { id: "list_price", accessorKey: "list_price", header: "ราคากลาง", size: 90, cell: ({ row }) => row.original.list_price != null ? <span className="tabular-nums">{baht(row.original.list_price)}</span> : <span className="text-slate-300">–</span> },
    { id: "value", accessorKey: "value", header: "มูลค่า (ราคากลาง)", size: 120, cell: ({ row }) => row.original.value != null ? <span className="tabular-nums font-medium">{baht(row.original.value)}</span> : <span className="text-slate-300">–</span> },
    ...(withCost ? [
      {
        id: "unit_cost", accessorKey: "unit_cost", header: "ต้นทุน/ชิ้น", size: 130,
        cell: ({ row }) => <CostCell row={row.original} canEdit={canEditCost} onSaved={applyCost} toast={toast} />,
      } as ColumnDef<TableRow>,
      { id: "cost_value", accessorKey: "cost_value", header: "มูลค่าทุน", size: 110, cell: ({ row }) => row.original.cost_value != null ? <span className="tabular-nums font-medium text-rose-700">{baht(row.original.cost_value)}</span> : <span className="text-slate-300">–</span> } as ColumnDef<TableRow>,
    ] : []),
    { id: "parent_code", accessorKey: "parent_code", header: "รุ่น", size: 100 },
    { id: "name_text", accessorKey: "name_text", header: "ชื่อ/สี", size: 180 },
  ];

  const bulkActions: BulkAction<TableRow>[] = [
    { label: "เตรียมโปรลดราคา", onClick: (sel: TableRow[]) => setPromoRows(sel) },
  ];

  const p = DEAD_PERIODS.find((x) => x.key === period)!;
  const sinceDays = data?.data_since ? Math.round((Date.now() - Date.parse(`${data.data_since}T00:00:00Z`)) / 86_400_000) : null;
  const yearShort = sinceDays != null && sinceDays < 365;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-900">สินค้าจมทุน</h1>
          <p className="text-xs text-slate-500">สินค้าที่ยังมีของบนร้าน แต่ไม่มียอดขายเลยในช่วงที่เลือก · ยอดคงเหลือจากร้าน (Shopee ก่อน) · หน้านี้ดูอย่างเดียว ไม่ส่งอะไรขึ้นร้าน</p>
          {data?.data_since && <p className="mt-0.5 text-[11px] text-slate-400">มีข้อมูลยอดขายตั้งแต่ {thDate(data.data_since)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40"><ERPSelect value={brandId} onChange={(e) => setBrandId(e.target.value)} options={[{ value: "", label: "ทุกแบรนด์" }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} /></div>
          <button type="button" onClick={() => void load({ fresh: true, month })} disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50 disabled:opacity-60"><Icon value="i:refresh" />โหลดใหม่</button>
          <Link href="/master/online-stock" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:building-warehouse" />{tr("คลังสินค้าออนไลน์", "Online warehouse")}</Link>
        </div>
      </div>

      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0">
        {DEAD_PERIODS.map((x) => {
          const on = period === x.key && !showMaterial;
          return (
            <button key={x.key} type="button" onClick={() => { setPeriod(x.key); setShowMaterial(false); setResetKey((k) => k + 1); }}
              className={`min-w-[112px] shrink-0 rounded-xl border px-3 py-2 text-left transition sm:min-w-0 ${on ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <div className={`text-lg font-semibold tabular-nums ${on ? "text-blue-800" : "text-slate-800"}`}>{data ? n0(counts[x.key]) : "…"}</div>
              <div className="text-[11px] leading-tight text-slate-500">{x.label}{x.key === "365" && yearShort ? " *" : ""}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={showMaterial ? "วัตถุดิบบนร้าน (SKU)" : `SKU ที่${p.label}`} value={data ? n0(sum.skus) : "…"} sub={data ? `${n0(sum.models)} รุ่น` : undefined} />
        <Stat label="ชิ้นคงเหลือ" value={data ? n0(sum.qty) : "…"} />
        <Stat label="มูลค่าตามราคากลาง" value={data ? bahtShort(sum.value) : "…"} sub="ราคาตั้ง ไม่ใช่ต้นทุน" />
        {withCost
          ? <Stat label="มูลค่าทุนที่จม" value={data ? (sum.costKnown ? bahtShort(sum.costValue ?? 0) : "—") : "…"} sub={data ? `มีต้นทุน ${n0(sum.costKnown)}/${n0(sum.skus)} SKU` : undefined} tone="danger" />
          : <Stat label="มูลค่าทุน" value="—" sub="เห็นเฉพาะผู้มีสิทธิ์ดูต้นทุน" />}
      </div>

      {data && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {period === "365" && yearShort && !showMaterial && <div><Icon value="i:info-circle" className="mr-1" />* ข้อมูลยอดขายยังไม่ครบ 1 ปี (เริ่ม {thDate(data.data_since)}) — ตอนนี้ &quot;1 ปี&quot; = ไม่ขายเลยตั้งแต่มีข้อมูล</div>}
          {data.unmatched_items > 0 && <div><Icon value="i:alert-triangle" className="mr-1" />มีรายการขาย {n0(data.unmatched_items)} รายการที่ยังจับคู่ SKU ไม่ได้ — บางตัวในรายการนี้อาจขายไปแล้วแต่ระบบไม่รู้ · <Link href="/admin/platform-email" className="underline">ไปจับคู่</Link></div>}
          {withCost && sum.skus > 0 && sum.costKnown < sum.skus && !showMaterial && <div><Icon value="i:coin" className="mr-1" />สินค้า {n0(sum.skus - sum.costKnown)} SKU ยังไม่มีต้นทุน — กด &quot;กรอก&quot; ในคอลัมน์ต้นทุน/ชิ้นได้เลย มูลค่าทุนจะขึ้นทันที</div>}
        </div>
      )}

      {!showMaterial && materials.length > 0 && (
        <button type="button" onClick={() => { setShowMaterial(true); setResetKey((k) => k + 1); }}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-600 hover:bg-slate-100">
          <span><Icon value="i:box" className="mr-1" />ควรเช็ก: วัตถุดิบ/อะไหล่ {n0(materials.length)} รายการอยู่บนร้าน ({p.label}) — แยกออกจากตัวเลขด้านบนแล้ว</span>
          <span className="shrink-0 font-medium text-blue-700">ดูรายการ <Icon value="i:arrow-right" /></span>
        </button>
      )}
      {showMaterial && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          <span>กำลังดู วัตถุดิบ/อะไหล่ที่อยู่บนร้าน ({p.label}) — ถ้าไม่ได้ตั้งใจขาย ควรปิดรายการบนร้าน</span>
          <button type="button" onClick={() => { setShowMaterial(false); setResetKey((k) => k + 1); }} className="shrink-0 font-medium underline">กลับไปสินค้า</button>
        </div>
      )}

      <DataTable<TableRow>
        data={rows}
        columns={columns}
        loading={loading && !data}
        error={error ?? undefined}
        onRetry={() => void load({ fresh: true, month })}
        emptyMessage={showMaterial ? "ไม่มีวัตถุดิบบนร้านในช่วงนี้" : `ไม่มีสินค้าที่${p.label} — ดีมาก`}
        searchPlaceholder="ค้นรหัส SKU / รุ่น / ชื่อ / สี"
        searchableKeys={["code", "parent_code", "name_text"]}
        selectable
        selectionResetKey={resetKey}
        bulkActions={bulkActions}
        bulkUnit="SKU"
        bulkRowLabel={(r) => r.code}
        tableId="dead-stock"
        exportFilename={`dead-stock-${period}`}
        exportEntityType="dead_stock"
        canCheck={(perm) => can(perm as Parameters<typeof can>[0])}
        pageSize={50}
        enableCards
        cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["qty", "value", ...(withCost ? ["cost_value"] : [])], lines: ["last_text"] }}
      />

      <BestSellers data={data} month={month} onMonth={(m) => { setMonth(m); void load({ month: m }); }} />

      {promoRows && <PromoPrepModal rows={promoRows} onClose={() => { setPromoRows(null); setResetKey((k) => k + 1); }} />}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone === "danger" ? "text-rose-700" : "text-slate-800"}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

/** ขายดีประจำเดือน — สูตรเดียวกับการ์ด "ขายดี" ในแดชบอร์ดช่องทางขาย (มูลค่าสินค้า) */
function BestSellers({ data, month, onMonth }: { data: ApiResult | null; month: string; onMonth: (m: string) => void }) {
  if (!data) return null;
  const m = data.month;
  const change = m.prev.sales > 0 ? Math.round(((m.sales - m.prev.sales) / m.prev.sales) * 100) : null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon value="i:flame" /> ขายดีประจำเดือน {thMonth(m.ym)}</h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">รวม {bahtShort(m.sales)} · {n0(m.qty)} ชิ้น · {n0(m.orders)} ออเดอร์{change != null ? ` · ${change >= 0 ? "+" : ""}${change}% จาก ${thMonth(m.prev.ym, "short")}` : ""}</span>
          <div className="w-36"><ERPSelect value={month || m.ym} onChange={(e) => onMonth(e.target.value)} options={data.months.map((x) => ({ value: x, label: thMonth(x) }))} /></div>
        </div>
      </div>
      {data.best.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">เดือนนี้ยังไม่มียอดขาย</p> : (
        <ol className="mt-2 divide-y divide-slate-100">
          {data.best.map((b, i) => {
            const up = b.prev_qty == null ? null : b.qty - b.prev_qty;
            return (
              <li key={b.key} className="flex items-center gap-2 py-2 text-sm">
                <span className="w-5 shrink-0 text-right text-xs text-slate-400">{i + 1}</span>
                <HoverImage url={r2ImageUrl(b.image_key, 120)} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate"><span className="font-mono text-xs font-medium text-slate-800">{b.code ?? "—"}</span>{b.parent_code && <span className="ml-1 text-xs text-slate-400">{b.parent_code}</span>}</span>
                  <span className="block truncate text-xs text-slate-500">{b.name}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block tabular-nums">{n0(b.qty)} ชิ้น · {baht(b.sales)}</span>
                  <span className="block text-[11px]">
                    {up == null ? <span className="text-emerald-700">ใหม่เดือนนี้</span> : <span className={up >= 0 ? "text-emerald-700" : "text-rose-600"}>{up >= 0 ? "▲" : "▼"} {thMonth(m.prev.ym, "short")} {n0(b.prev_qty!)}</span>}
                    {b.stock != null && <span className={`ml-2 ${b.stock <= 3 ? "font-medium text-rose-600" : "text-slate-400"}`}>เหลือ {n0(b.stock)}</span>}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-2 text-[11px] text-slate-400">สูตรเดียวกับ &quot;ขายดี&quot; ในแดชบอร์ดช่องทางขาย (จำนวน × ราคาขายต่อชิ้น · ไม่นับยกเลิก) · <Link href="/master/platform-dashboard" className="underline">เปิดแดชบอร์ด</Link></p>
    </div>
  );
}
