"use client";

// 📦 ตารางสินค้าที่ขายได้ (หน้า /master/platform-sales) — ตารางกลาง DataTable
//   2.1 ปุ่มจับคู่ในแถว (ของกลาง OrderLineMatchDialog) + ปุ่ม "ยืนยันทุกตัวที่ระบบเดา" (ดูรายการก่อนยืนยัน · ย้อนกลับทั้งชุดได้)
//   2.2 คอลัมน์เทียบเดือนก่อน · 2.3 คอลัมน์แยกช่องทาง (สลับ รวม/แยก) + กดแถวเปิดแผงรายละเอียด · 2.4 คอลัมน์คืนสินค้า
//   2.6 ปุ่มทางลัด (ชี้แถว = แบนเนอร์ · โปร · ที่เหลือในเมนู "…") + ป้าย มีโปร/งานค้าง/มีแบนเนอร์ + ป้ายแนะนำอัตโนมัติ (ตั้งเกณฑ์/ปิดได้)
//   ข้อมูลเสริม (สต๊อก/โปร/งาน/แบนเนอร์) โหลดทีหลังจาก /api/platform-sales/extras — ตารางโชว์ก่อน ป้ายตามมา
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { ToneChip } from "@/components/tone-chip";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { useReportOptions } from "@/components/report-sections";
import { useAuth, usePermission } from "@/components/auth";
import { ProduceNowModal } from "@/components/produce-now";
import { useToast } from "@/components/toast";
import { OrderLineMatchDialog, useOrderLineMatch, type OrderLineToMatch } from "@/components/order-line-match";
import { apiFetch } from "@/lib/api";
import { productThumb } from "@/lib/sold-products";
import { DEFAULT_TAG_SETTINGS, SALES_TAG_INFO, groupByParent, pctChange, salesTags, type ProductRow, type SalesTag, type TagSettings } from "@/lib/platform-sales/products";
import type { Report, TableRow } from "./types";
import { ProductDetail } from "./product-detail";

/** ตัวกรองแถวจากการ์ด/กราฟ (หน้าแม่ถือไว้) */
export type RowFilter = { match?: "none" | "matched"; platform?: string; key?: string; tag?: SalesTag };
type Extras = { stock: Record<string, number>; promo: string[]; tasks: Record<string, { n: number; list: { id: string; no: string | null; title: string | null }[] }>; banner: string[] };

const baht = (n: number) => `฿${Math.round(n || 0).toLocaleString("th-TH")}`;
const num = (n: number) => Math.round(n || 0).toLocaleString("th-TH");
const open = (href: string) => window.open(href, "_blank", "noopener");

/** ลิงก์ทางลัด (เปิดแท็บใหม่ · หน้าปลายทางอ่านพารามิเตอร์เอง) */
const parentCodes = (rows: TableRow[]) => [...new Set(rows.map((r) => r.parent?.code ?? (r.match === "model" ? r.code : null)).filter(Boolean) as string[])];
const LINK = {
  banner: (codes: string[]) => `/tasks/studio?new=1&parent=${encodeURIComponent(codes.join(","))}`,
  task: (codes: string[]) => `/tasks?new=1&parent=${encodeURIComponent(codes.join(","))}`,
  content: (codes: string[]) => `/tasks/content-calendar?new=1&parent=${encodeURIComponent(codes.join(","))}`,
  promo: () => "/master/promotions",
  stock: (r: TableRow) => (r.sku_id ? `/master/online-stock?sku=${r.sku_id}` : r.parent ? `/master/parent-skus?open=${r.parent.id}` : "/master/online-stock"),
  product: (r: TableRow) => (r.sku_id ? `/master/skus?open=${r.sku_id}` : r.parent ? `/master/parent-skus?open=${r.parent.id}` : null),
};

function Toggle({ on, onChange, children, title }: { on: boolean; onChange: (v: boolean) => void; children: React.ReactNode; title?: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} title={title}
      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${on ? "border-indigo-200 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
      {children}
    </button>
  );
}

export function ProductsSection({ rep, mode, month, date, platformId, brandId, filter, onFilter, onReload }: {
  rep: Report; mode: "month" | "day"; month: string; date: string; platformId: string; brandId: string;
  filter: RowFilter; onFilter: (f: RowFilter) => void; onReload: () => void;
}) {
  const canManage = usePermission("platform_orders.manage");
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";   // ปุ่มสั่งผลิต = แอดมินเท่านั้น (กติกาเดียวกับของกลาง ProduceNowButton · เซิร์ฟเวอร์เช็กซ้ำ)
  const [produce, setProduce] = useState<TableRow | null>(null);
  const toast = useToast();
  const { opts, set } = useReportOptions("platform_sales_table", { byParent: false, split: false, prev: true, ret: true, net: false });
  const [matchLine, setMatchLine] = useState<OrderLineToMatch | null>(null);
  const [extras, setExtras] = useState<Extras | null>(null);
  const [tagCfg, setTagCfg] = useState<TagSettings>(rep.tag_settings ?? DEFAULT_TAG_SETTINGS);
  const [tagOpen, setTagOpen] = useState(false);
  const [review, setReview] = useState<TableRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { matchMany } = useOrderLineMatch(onReload);
  useEffect(() => setTagCfg(rep.tag_settings ?? DEFAULT_TAG_SETTINGS), [rep.tag_settings]);

  // ข้อมูลเสริม (โหลดใหม่เมื่อชุดสินค้าเปลี่ยน)
  const idsKey = useMemo(() => {
    const sku = [...new Set(rep.rows.map((r) => r.sku_id).filter(Boolean) as string[])].sort();
    const par = [...new Set(rep.rows.map((r) => r.parent?.id).filter(Boolean) as string[])].sort();
    return JSON.stringify([sku, par]);
  }, [rep.rows]);
  useEffect(() => {
    const [sku_ids, parent_ids] = JSON.parse(idsKey) as [string[], string[]];
    if (!sku_ids.length && !parent_ids.length) { setExtras({ stock: {}, promo: [], tasks: {}, banner: [] }); return; }
    let alive = true;
    apiFetch("/api/platform-sales/extras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sku_ids, parent_ids }) })
      .then((r) => r.json()).then((j) => { if (alive && !j.error) setExtras(j as Extras); }).catch(() => { /* ป้ายเป็นของเสริม */ });
    return () => { alive = false; };
  }, [idsKey]);

  const promoSet = useMemo(() => new Set(extras?.promo ?? []), [extras]);
  const bannerSet = useMemo(() => new Set(extras?.banner ?? []), [extras]);

  const toRow = useCallback((r: ProductRow & { children?: ProductRow[] }): TableRow => {
    const stock = extras == null ? null
      : r.sku_id ? (extras.stock[r.sku_id] ?? null)
      : r.children ? r.children.reduce<number | null>((s, c) => (c.sku_id && extras.stock[c.sku_id] != null ? (s ?? 0) + extras.stock[c.sku_id] : s), null)
      : null;
    const pid = r.parent?.id ?? null;
    return {
      ...r,
      pct: pctChange(r.amt, r.prev_amt),
      ret_rate: r.qty > 0 ? (r.ret_qty / r.qty) * 100 : null,
      stock,
      tags: salesTags(r, rep.days, stock, tagCfg),
      badges: extras && pid ? { promo: promoSet.has(pid), tasks: extras.tasks[pid]?.n ?? 0, banner: bannerSet.has(pid) } : null,
      net_amt: r.amt - r.ret_amt,
    };
  }, [extras, rep.days, tagCfg, promoSet, bannerSet]);

  const allRows = useMemo(() => (opts.byParent ? groupByParent(rep.rows) : rep.rows).map(toRow), [rep.rows, opts.byParent, toRow]);
  const rows = useMemo(() => allRows.filter((r) => {
    if (filter.match === "none" && r.match !== "none") return false;
    if (filter.match === "matched" && r.match === "none") return false;
    if (filter.platform && !(r.by_platform[filter.platform]?.qty)) return false;
    if (filter.key && r.key !== filter.key && !(r.children ?? []).some((c) => c.key === filter.key)) return false;
    if (filter.tag && !r.tags.includes(filter.tag)) return false;
    return true;
  }), [allRows, filter]);
  const guessed = useMemo(() => allRows.filter((r) => r.match === "none" && r.ref?.suggest), [allRows]);
  const tagCount = useMemo(() => { const c: Partial<Record<SalesTag, number>> = {}; for (const r of allRows) for (const t of r.tags) c[t] = (c[t] ?? 0) + 1; return c; }, [allRows]);

  const openMatch = (r: TableRow) => {
    if (!r.ref) return;
    const pf = Object.keys(r.by_platform).map((k) => rep.by_platform.find((p) => p.code === k)?.name ?? k).join(", ");
    setMatchLine({ ref: r.ref, code: r.ref.kind === "api" ? r.ref.code : `${r.title}${r.color ? ` · ${r.color}` : ""}`, label: r.title, source: `${pf} · ${num(r.qty)} ชิ้น` });
  };
  const confirmGuesses = async () => {
    if (!review?.length) return;
    setBusy(true);
    try { await matchMany(review.map((r) => ({ ref: r.ref!, sku_id: r.ref!.suggest!.sku_id }))); setReview(null); }
    finally { setBusy(false); }
  };

  // ── คอลัมน์ ──
  const columns = useMemo<ColumnDef<TableRow>[]>(() => {
    const cols: ColumnDef<TableRow>[] = [
      { id: "image", accessorFn: (r) => productThumb(r.image, 320), header: "รูป", size: 56, enableSorting: false,
        cell: ({ row }) => <HoverImage url={productThumb(row.original.image, 320)} size={40} previewSize={260} /> },
      { id: "product", accessorFn: (r) => `${r.code ?? ""} ${r.title} ${r.color ?? ""}`, header: "สินค้า", size: 320,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 py-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {r.code ? <code className="font-mono text-xs text-slate-700">{r.code}</code> : <ToneChip tone="warning">ยังไม่จับคู่</ToneChip>}
                {r.match === "model" && !r.children && <span className="text-[11px] text-slate-400">(รู้แค่รุ่น)</span>}
                {r.children && <span className="text-[11px] text-slate-400">{r.children.length} SKU</span>}
                {r.color && <span className="text-xs text-slate-500">{r.color}</span>}
                {r.set_items && <span title={r.set_items.map((s) => `${s.code} ×${s.qty}`).join(" · ")} className="text-[11px] text-indigo-600">🎁 ชุด</span>}
              </div>
              <div className="truncate text-xs text-slate-500" title={r.title}>{r.title}</div>
              {(r.tags.length > 0 || r.badges) && (
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {r.tags.map((t) => <ToneChip key={t} tone={SALES_TAG_INFO[t].tone} title={`แนะนำ: ${SALES_TAG_INFO[t].advice}`}>{SALES_TAG_INFO[t].label}</ToneChip>)}
                  {r.badges?.promo && <ToneChip tone="info" title="มีโปรโมชันกำลังใช้อยู่บนร้าน">มีโปรอยู่</ToneChip>}
                  {!!r.badges?.tasks && <ToneChip tone="neutral" title="งานที่ยังไม่ปิดของสินค้านี้">งานค้าง {r.badges.tasks}</ToneChip>}
                  {r.badges?.banner && <ToneChip tone="success" title="มีโปรเจกต์ใน Creative Studio แล้ว">มีแบนเนอร์แล้ว</ToneChip>}
                </div>
              )}
              {r.match === "none" && (
                <button type="button" onClick={(e) => { e.stopPropagation(); openMatch(r); }} disabled={!r.ref}
                  className="mt-0.5 text-[11px] font-medium text-amber-700 hover:underline disabled:text-slate-400 disabled:no-underline"
                  title={r.ref ? "" : "รายการนี้ไม่มีรหัสบนร้าน — จับคู่ที่หน้าดึงออเดอร์"}>
                  {r.ref?.suggest ? `🔗 จับคู่ (ระบบเดา ${r.ref.suggest.code})` : "🔗 จับคู่ก่อน แล้วค่อยใช้ปุ่มทางลัด"}
                </button>
              )}
            </div>
          );
        } },
      { id: "qty", accessorKey: "qty", header: "ชิ้น", size: 80, meta: { summary: "sum" },
        cell: ({ getValue }) => <span className="block text-right tabular-nums">{num(getValue() as number)}</span> },
      { id: "amt", accessorKey: "amt", header: "ยอด (บาท)", size: 110, meta: { summary: "sum" },
        cell: ({ getValue }) => <span className="block text-right font-mono tabular-nums text-slate-800">{baht(getValue() as number)}</span> },
    ];
    if (opts.prev && rep.compare) {
      cols.push(
        { id: "prev_amt", accessorFn: (r) => r.prev_amt ?? 0, header: `${rep.compare.label} (฿)`, size: 120, meta: { group: "เทียบเดือนก่อน", summary: "sum" },
          cell: ({ row }) => <span className="block text-right tabular-nums text-slate-500">{row.original.prev_amt ? baht(row.original.prev_amt) : "—"}</span> },
        { id: "pct", accessorFn: (r) => r.pct ?? -Infinity, header: "เปลี่ยน", size: 80, meta: { group: "เทียบเดือนก่อน" },
          cell: ({ row }) => { const p = row.original.pct; if (p == null) return <span className="block text-right text-[11px] text-slate-400">{row.original.prev_amt === 0 ? "ใหม่" : "—"}</span>;
            return <span className={`block text-right text-xs font-medium tabular-nums ${p >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{p >= 0 ? "▲" : "▼"}{Math.abs(p)}%</span>; } },
      );
    }
    if (opts.split) {
      for (const p of rep.by_platform) {
        cols.push({ id: `pf_${p.code}`, accessorFn: (r) => r.by_platform[p.code]?.amt ?? 0, header: p.name, size: 110, meta: { group: "แยกช่องทาง", summary: "sum" },
          cell: ({ row }) => { const v = row.original.by_platform[p.code]; if (!v?.qty) return <span className="block text-right text-slate-300">—</span>;
            return <span className="block text-right text-xs tabular-nums"><span className="text-slate-700">{baht(v.amt)}</span><br /><span className="text-slate-400">{num(v.qty)} ชิ้น</span></span>; } });
      }
    } else {
      cols.push({ id: "platforms", accessorFn: (r) => Object.keys(r.by_platform).join(" "), header: "ช่องทาง", size: 110, enableSorting: false,
        cell: ({ row }) => <span className="inline-flex flex-wrap gap-1">{Object.entries(row.original.by_platform).filter(([, v]) => v?.qty).sort((a, b) => (b[1]?.amt ?? 0) - (a[1]?.amt ?? 0))
          .map(([k, v]) => <PlatformIcon key={k} code={k} size={16} title={`${rep.by_platform.find((x) => x.code === k)?.name ?? k}: ${num(v!.qty)} ชิ้น · ${baht(v!.amt)}`} />)}</span> });
    }
    if (opts.ret) {
      cols.push(
        { id: "ret_qty", accessorKey: "ret_qty", header: "คืน (ชิ้น)", size: 80, meta: { group: "คืนสินค้า", summary: "sum" },
          cell: ({ row }) => <span className={`block text-right tabular-nums ${row.original.ret_qty ? "text-rose-700" : "text-slate-300"}`}>{row.original.ret_qty ? num(row.original.ret_qty) : "—"}</span> },
        { id: "ret_rate", accessorFn: (r) => r.ret_rate ?? 0, header: "อัตราคืน", size: 80, meta: { group: "คืนสินค้า" },
          cell: ({ row }) => <span className="block text-right text-xs tabular-nums text-slate-500">{row.original.ret_qty && row.original.ret_rate != null ? `${row.original.ret_rate.toFixed(1)}%` : "—"}</span> },
      );
      if (opts.net) cols.push({ id: "net_amt", accessorKey: "net_amt", header: "สุทธิหลังคืน", size: 110, meta: { group: "คืนสินค้า", summary: "sum" },
        cell: ({ getValue }) => <span className="block text-right font-mono tabular-nums text-emerald-800">{baht(getValue() as number)}</span> });
    }
    cols.push({ id: "stock", accessorFn: (r) => r.stock ?? -1, header: "คงเหลือบนร้าน", size: 100,
      cell: ({ row }) => <span className="block text-right tabular-nums text-slate-600">{extras == null ? <span className="text-slate-300">…</span> : row.original.stock == null ? "—" : num(row.original.stock)}</span> });
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.prev, opts.split, opts.ret, opts.net, rep.compare, rep.by_platform, extras]);

  // ── ปุ่มทางลัดในแถว (2 ปุ่มหลักโชว์ตอนชี้ · ที่เหลือในเมนู "…") ──
  const matched = (r: TableRow) => r.match !== "none" && !!(r.parent || r.match === "model");
  const rowActions: RowAction<TableRow>[] = [
    { id: "match", label: "จับคู่ SKU", icon: <Icon name="link" size={15} />, onClick: openMatch, show: (r) => r.match === "none" && !!r.ref, defaultPlacement: "inline", showLabel: true, variant: "success" },
    { id: "banner", label: "ทำแบนเนอร์", icon: <Icon name="photo" size={15} />, onClick: (r) => open(LINK.banner(parentCodes([r]))), show: matched, defaultPlacement: "inline", group: "ทางลัด", description: "เปิด Creative Studio สร้างโปรเจกต์ใหม่ใส่สินค้านี้ให้" },
    { id: "promo", label: "ดูโปรโมชัน", icon: <Icon name="tag" size={15} />, onClick: () => open(LINK.promo()), show: matched, defaultPlacement: "inline", group: "ทางลัด", description: "ศูนย์โปรโมชันทุกร้าน (ดูอย่างเดียว)" },
    { id: "task", label: "สร้างงาน", icon: <Icon name="speakerphone" size={15} />, onClick: (r) => open(LINK.task(parentCodes([r]))), show: matched, defaultPlacement: "menu", group: "ทางลัด" },
    { id: "content", label: "ลงปฏิทินคอนเทนต์", icon: <Icon name="calendar" size={15} />, onClick: (r) => open(LINK.content(parentCodes([r]))), show: matched, defaultPlacement: "menu", group: "ทางลัด" },
    { id: "stock", label: "ดูสต๊อก", icon: <Icon name="building-warehouse" size={15} />, onClick: (r) => open(LINK.stock(r)), show: matched, defaultPlacement: "menu", group: "ทางลัด" },
    { id: "produce", label: "สั่งผลิต", icon: <Icon value="i:hammer" />, onClick: (r) => setProduce(r), show: (r) => isAdmin && !!r.sku_id && !!r.code, defaultPlacement: "menu", group: "ทางลัด", description: "สร้างใบสั่งผลิตพร้อมจำนวนแนะนำ (ของกลางเดียวกับแดชบอร์ด)" },
    { id: "product", label: "เปิดหน้าสินค้า", icon: <Icon name="external-link" size={15} />, onClick: (r) => { const h = LINK.product(r); if (h) open(h); }, show: (r) => !!LINK.product(r), defaultPlacement: "menu", group: "ทางลัด" },
  ];
  const bulkActions: BulkAction<TableRow>[] = [
    { label: "ทำแบนเนอร์ (สินค้าที่เลือก)", onClick: (rs) => { const c = parentCodes(rs.filter(matched)); if (c.length) open(LINK.banner(c)); else toast.warning("สินค้าที่เลือกยังไม่จับคู่ — จับคู่ก่อน"); } },
    { label: "สร้างงาน (สินค้าที่เลือก)", onClick: (rs) => { const c = parentCodes(rs.filter(matched)); if (c.length) open(LINK.task(c)); else toast.warning("สินค้าที่เลือกยังไม่จับคู่ — จับคู่ก่อน"); } },
    { label: "ลงปฏิทินคอนเทนต์", onClick: (rs) => { const c = parentCodes(rs.filter(matched)); if (c.length) open(LINK.content(c)); else toast.warning("สินค้าที่เลือกยังไม่จับคู่ — จับคู่ก่อน"); } },
    { label: "ยืนยันตัวที่ระบบเดา (ที่เลือก)", keepSelection: true, onClick: (rs) => { const g = rs.filter((r) => r.match === "none" && r.ref?.suggest); if (g.length) setReview(g); else toast.warning("ในที่เลือกไม่มีรายการที่ระบบเดาไว้"); } },
  ];

  const chips: { k: string; label: string; clear: RowFilter }[] = [];
  if (filter.match) chips.push({ k: "m", label: filter.match === "none" ? "ยังไม่จับคู่" : "จับคู่แล้ว", clear: { ...filter, match: undefined } });
  if (filter.platform) chips.push({ k: "p", label: rep.by_platform.find((p) => p.code === filter.platform)?.name ?? filter.platform, clear: { ...filter, platform: undefined } });
  if (filter.key) chips.push({ k: "k", label: allRows.find((r) => r.key === filter.key)?.code ?? "สินค้าที่กดจากกราฟ", clear: { ...filter, key: undefined } });
  if (filter.tag) chips.push({ k: "t", label: SALES_TAG_INFO[filter.tag].label, clear: { ...filter, tag: undefined } });

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-800">สินค้าที่ขายได้</h2>
        <Toggle on={opts.byParent} onChange={(v) => set({ byParent: v })} title="รวม SKU ในรุ่นเดียวกันเป็นแถวเดียว">รวมตามรุ่น</Toggle>
        <Toggle on={opts.split} onChange={(v) => set({ split: v })} title="คอลัมน์ยอดแยก Shopee / Lazada / TikTok / LINE / เว็บ">แยกช่องทาง</Toggle>
        {rep.compare && <Toggle on={opts.prev} onChange={(v) => set({ prev: v })}>เทียบเดือนก่อน</Toggle>}
        <Toggle on={opts.ret} onChange={(v) => set({ ret: v })}>คืนสินค้า</Toggle>
        {opts.ret && <Toggle on={opts.net} onChange={(v) => set({ net: v })}>ยอดสุทธิหลังคืน</Toggle>}
        <span className="flex-1" />
        {guessed.length > 0 && (
          <button type="button" onClick={() => setReview(guessed)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700">
            <Icon name="link" size={14} /> ยืนยันทุกตัวที่ระบบเดา ({num(guessed.length)})
          </button>
        )}
      </div>

      {/* ป้ายแนะนำ: กดเพื่อกรอง · ตั้งเกณฑ์/ปิดได้ */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {tagCfg.enabled ? (Object.keys(SALES_TAG_INFO) as SalesTag[]).filter((t) => tagCount[t]).map((t) => (
          <button key={t} type="button" onClick={() => onFilter(filter.tag === t ? { ...filter, tag: undefined } : { ...filter, tag: t })} className={filter.tag && filter.tag !== t ? "opacity-40" : ""} title={`แนะนำ: ${SALES_TAG_INFO[t].advice}`}>
            <ToneChip tone={SALES_TAG_INFO[t].tone}>{SALES_TAG_INFO[t].label} {tagCount[t]}</ToneChip>
          </button>
        )) : <span className="text-slate-400">ป้ายแนะนำปิดอยู่</span>}
        {extras == null && <span className="text-slate-400">กำลังโหลดสต๊อก/โปร/งาน…</span>}
        <button type="button" onClick={() => setTagOpen(true)} className="text-blue-600 hover:underline">⚙️ ตั้งเกณฑ์ป้าย</button>
        {chips.length > 0 && <span className="ml-2 text-slate-400">กรองอยู่:</span>}
        {chips.map((c) => (
          <button key={c.k} type="button" onClick={() => onFilter(c.clear)} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 hover:bg-amber-200">{c.label} <Icon name="x" size={12} /></button>
        ))}
        {chips.length > 1 && <button type="button" onClick={() => onFilter({})} className="text-slate-500 hover:underline">ล้างทั้งหมด</button>}
      </div>

      <DataTable<TableRow>
        stickyMode="page" defaultTotals
        tableId="platform-sales-products"
        data={rows}
        columns={columns}
        searchableKeys={["code", "title", "color"] as (keyof TableRow)[]}
        searchPlaceholder="ค้นหารหัส / ชื่อสินค้า / ตัวเลือก"
        rowActions={rowActions}
        rowMenuLabel="อื่น ๆ"
        bulkActions={bulkActions}
        bulkBarPosition="bottom"
        bulkUnit="สินค้า"
        drawerTitle={(r) => `${r.code ?? "ยังไม่จับคู่"} · ${r.title}`}
        drawerContent={(r) => <ProductDetail row={r} rep={rep} mode={mode} month={month} date={date} platformId={platformId} brandId={brandId} />}
        enableCards
        cardConfig={{ primary: "product", image: "image", metrics: ["qty", "amt"], layout: "horizontal" }}
        exportFilename={`สินค้าที่ขายได้-${mode === "day" ? date : month}`}
        exportEntityType="platform_sales_products"
        emptyMessage={chips.length ? "ไม่มีสินค้าตรงตัวกรอง — กดกากบาทที่ป้ายกรองเพื่อดูทั้งหมด" : "ช่วงนี้ยังไม่มีสินค้าที่ขาย"}
        pageSize={50}
      />

      {produce?.sku_id && produce.code && (
        <ProduceNowModal skuId={produce.sku_id} code={produce.code} onClose={() => setProduce(null)} onCreated={() => setProduce(null)} />
      )}

      <OrderLineMatchDialog line={matchLine} onClose={() => setMatchLine(null)} onDone={onReload} />

      <ConfirmDialog open={!!review} onClose={() => !busy && setReview(null)} onConfirm={() => void confirmGuesses()} loading={busy}
        title={`ยืนยันจับคู่ตามที่ระบบเดา ${num(review?.length ?? 0)} รายการ`} confirmText="ยืนยันทั้งหมด"
        message={
          <div className="space-y-2 text-sm">
            <p className="text-slate-600">ตรวจรายการก่อน — ระบบจะจำคู่ไว้ใช้กับออเดอร์ต่อไป และรวมยอดย้อนหลังเข้า SKU · ผิดกด &quot;ย้อนกลับ&quot; ที่แจ้งมุมจอได้ 10 วินาที</p>
            <div className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
              {(review ?? []).map((r) => (
                <div key={r.key} className="flex items-center gap-2 px-2 py-1 text-xs">
                  <span className="min-w-0 flex-1 truncate text-slate-600" title={r.title}>{r.ref?.kind === "api" ? <code className="font-mono">{r.ref.code}</code> : r.title}{r.color ? ` · ${r.color}` : ""}</span>
                  <span className="text-slate-400">→</span>
                  <code className="font-mono font-semibold text-emerald-700">{r.ref?.suggest?.code}</code>
                  <span className="w-14 text-right tabular-nums text-slate-400">{num(r.qty)} ชิ้น</span>
                </div>
              ))}
            </div>
          </div>
        } />

      <TagSettingsModal open={tagOpen} value={tagCfg} canEdit={canManage} onClose={() => setTagOpen(false)}
        onSaved={(next, prev) => {
          setTagCfg(next);
          toast.undo("บันทึกเกณฑ์ป้ายแล้ว", async () => {
            const r = await apiFetch("/api/platform-sales/extras", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag_settings: prev }) });
            if (r.ok) setTagCfg(prev);
          }, { ms: 10000 });
        }} />
    </section>
  );
}

// ── ตั้งเกณฑ์ป้ายแนะนำ (แอดมินออเดอร์ · ใช้ทุกคน) ──
function TagSettingsModal({ open: isOpen, value, canEdit, onClose, onSaved }: {
  open: boolean; value: TagSettings; canEdit: boolean; onClose: () => void; onSaved: (next: TagSettings, prev: TagSettings) => void;
}) {
  const [d, setD] = useState(value);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (isOpen) { setD(value); setErr(null); } }, [isOpen, value]);
  const dirty = JSON.stringify(d) !== JSON.stringify(value);
  const save = async () => {
    setSaving(true); setErr(null);
    try {
      const r = await apiFetch("/api/platform-sales/extras", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag_settings: d }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      onSaved(j.tag_settings as TagSettings, value); onClose();
    } catch (e) { setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };
  const N = (k: keyof TagSettings, suffix: string) => (
    <span className="inline-flex items-center gap-1">
      <input type="number" min={1} disabled={!canEdit || !d.enabled} value={d[k] as number} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })}
        className="h-8 w-20 rounded-lg border border-slate-200 px-2 text-right text-sm disabled:bg-slate-50" />
      <span className="text-xs text-slate-500">{suffix}</span>
    </span>
  );
  const row = (t: SalesTag, body: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-2 py-1.5"><span className="w-36"><ToneChip tone={SALES_TAG_INFO[t].tone}>{SALES_TAG_INFO[t].label}</ToneChip></span>{body}</div>
  );
  return (
    <ERPModal open={isOpen} onClose={onClose} title="เกณฑ์ป้ายแนะนำ" size="md" hasUnsavedChanges={dirty} defaultExpanded={false}
      description="ป้ายบอกสินค้าที่ควรทำอะไรต่อ (ใช้กับทุกคน) · เทียบกับช่วงเดียวกันของเดือนก่อน · สต๊อก = ยอดบนร้าน"
      footer={canEdit ? (
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setD(DEFAULT_TAG_SETTINGS)} className="text-xs text-slate-500 hover:underline">คืนค่าเริ่มต้น</button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
          </div>
        </div>
      ) : <span className="text-xs text-slate-500">ดูได้อย่างเดียว — แก้เกณฑ์ต้องมีสิทธิ์จัดการออเดอร์</span>}>
      <div className="space-y-1 text-sm">
        <label className="flex items-center gap-2 pb-2 font-medium text-slate-700"><input type="checkbox" disabled={!canEdit} checked={d.enabled} onChange={(e) => setD({ ...d, enabled: e.target.checked })} /> เปิดใช้ป้ายแนะนำ</label>
        {row("rising", <>โตอย่างน้อย {N("rising_pct", "%")} และขายอย่างน้อย {N("rising_min_qty", "ชิ้น")}</>)}
        {row("falling", <>ลดลงอย่างน้อย {N("falling_pct", "%")} (เดือนก่อนขาย ≥ {N("falling_min_prev", "ชิ้น")})</>)}
        {row("low_stock", <>สต๊อกพอขายไม่ถึง {N("low_days", "วัน")}</>)}
        {row("slow", <>สต๊อกพอขายเกิน {N("slow_days", "วัน")}</>)}
        {row("returns", <>คืนอย่างน้อย {N("return_pct", "%")} (ขาย ≥ {N("return_min_qty", "ชิ้น")})</>)}
        {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
      </div>
    </ERPModal>
  );
}
