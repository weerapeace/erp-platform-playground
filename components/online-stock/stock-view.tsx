"use client";

/**
 * หน้าสต็อกขายออนไลน์ (/master/online-stock) — แบบ A ราย SKU (เจ้าของเลือก 2026-11-30)
 *   การ์ดตัวเลขด้านบน = ตัวกรองกลุ่ม (กดซ้ำ = กลับไปทั้งหมด) · ตารางกลาง DataTable (ค้น · ส่งออก Excel · มือถือเป็นการ์ด · ติ๊กหลายแถว)
 *   กดแถว = ลิ้นชัก SKU (ข้อเสนอ 1) · ติ๊กแล้ว "ขอซื้อ/สั่งเติม" = PrCreateModal กลาง (ข้อเสนอ 2) · "พิมพ์" = /print/online-stock (ข้อเสนอ 6)
 *   ปุ่ม "ดึงยอดจากร้าน" = RefreshShops (ข้อเสนอ 4) · จุดเตือนใกล้หมด ตั้งในลิ้นชัก (ข้อเสนอ 3)
 * ⚠️ ดูอย่างเดียว — โปรแกรมเดิม (Louis Montini = Zort · IG International = BigSeller) ยังเป็นคนส่งยอดขึ้นร้าน หน้านี้ไม่ส่งอะไรขึ้นร้าน
 * กติกา lib/online-stock · ข้อมูล GET /api/online-stock · 2 ภาษา (useT / tr) 2026-12-16
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { LoadingState } from "@/components/state-views";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { ERPSelect } from "@/components/form";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import type { PrCreateItem } from "@/components/pr-create-modal";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { toneClass } from "@/lib/tone";
import {
  ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, STOCK_VIEWS, FLAG_META, COVER_WARN_DAYS, MISMATCH_TOLERANCE, deriveStock, inView, countViews, coverLabel, suggestRefillQty, centralStock, shopGaps, displayName,
  type OnlineStockRow, type StockView, type StockShop, type LowRules, type StockFlag,
} from "@/lib/online-stock";
import { FlagBadges } from "./flag-badges";
import type { AdjustRow } from "./adjust-modal";
import { RefreshShops } from "./refresh-shops";
import { useShopFill } from "./shop-fill";
import { shopFillOf, type ShopFill } from "@/lib/online-stock-fill";

// แท็บอื่น / ลิ้นชัก / ป๊อป โหลดเมื่อเปิดใช้ (2026-12-16: โค้ดหน้าแรกโต 511→572KB เพราะโหลดทุกแท็บพร้อมกัน)
const tabLoading = () => <LoadingState />;
const OnlineStockMatchView = dynamic(() => import("./match-view").then((m) => m.OnlineStockMatchView), { ssr: false, loading: tabLoading });
const OnlineStockSyncView = dynamic(() => import("./sync-view").then((m) => m.OnlineStockSyncView), { ssr: false, loading: tabLoading });
const OnlineStockAdjustView = dynamic(() => import("./adjust-view").then((m) => m.OnlineStockAdjustView), { ssr: false, loading: tabLoading });
const OnlineStockCompareView = dynamic(() => import("./compare-view").then((m) => m.OnlineStockCompareView), { ssr: false, loading: tabLoading });
const OnlineStockRefillView = dynamic(() => import("./refill-view").then((m) => m.OnlineStockRefillView), { ssr: false, loading: tabLoading });
const OnlineStockPlatformWhView = dynamic(() => import("./platform-wh-view").then((m) => m.OnlineStockPlatformWhView), { ssr: false, loading: tabLoading });
const OnlineStockDrawer = dynamic(() => import("./sku-drawer").then((m) => m.OnlineStockDrawer), { ssr: false });
const StockAdjustModal = dynamic(() => import("./adjust-modal").then((m) => m.StockAdjustModal), { ssr: false });
const StockTransferModal = dynamic(() => import("./adjust-modal").then((m) => m.StockTransferModal), { ssr: false });
const PrCreateModal = dynamic(() => import("@/components/pr-create-modal").then((m) => m.PrCreateModal), { ssr: false });

export const PRINT_IDS_KEY = "online-stock-print-ids";
/** ชิป "ร้านมียอด แต่คลังเราว่าง" (เจ้าของเลือก 2026-12-18 แบบ A) — กติกา lib/online-stock-fill · ไม่อยู่ใน STOCK_VIEWS (กติกาอยู่คนละไฟล์) */
const SHOP_ONLY = "shop_only" as const;
type PageView = StockView | typeof SHOP_ONLY;
// สต๊อกรวม (เจ้าของเลือก 2026-12-03 ข้อ 1-6): สต๊อก · ปรับ/นำเข้า · เทียบโปรแกรมเดิม · จับคู่ · ย้ายระบบ/ส่งยอดขึ้นร้าน
type OnlineStockTab = "stock" | "refill" | "platform" | "adjust" | "compare" | "match" | "sync";
/** ซื้อสินค้าสำเร็จรูปเข้าคลังออนไลน์ (เจ้าของเลือก 2026-12-17) — ใบขอซื้อ/ใบสั่งซื้อจำคลังนี้ รับของแล้วเข้าเอง */
const ONLINE_BUY_TARGET = { warehouseCode: "WH-ONLINE", label: "คลังออนไลน์", label_en: "online warehouse" };
const tabs = (): { key: OnlineStockTab; label: string }[] => [
  { key: "stock", label: tr("สต๊อกรวม", "Stock") },
  { key: "refill", label: tr("สั่งซื้อเติม", "Buy to refill") },   // ซื้อสำเร็จรูปเข้าคลังออนไลน์ (เจ้าของเลือก 2026-12-17 · refill-view)
  { key: "platform", label: tr("คลัง Shopee", "Shopee warehouse") },   // คลังแพลตฟอร์ม (เจ้าของเลือก 2026-12-17 · platform-wh-view)
  { key: "adjust", label: tr("ปรับ / นำเข้า", "Adjust / import") },
  { key: "compare", label: tr("เทียบโปรแกรมเดิม", "Compare old app") },
  { key: "match", label: tr("จับคู่รหัสร้าน", "Match shop codes") },
  { key: "sync", label: tr("ย้ายระบบ / ส่งยอดขึ้นร้าน", "Migration / send to shops") },
];
const TAB_KEYS: OnlineStockTab[] = ["stock", "refill", "platform", "adjust", "compare", "match", "sync"];

type ApiResult = {
  rows: OnlineStockRow[]; unmatched: Partial<Record<StockShop, number>>; variants: Partial<Record<StockShop, number>>;
  fresh: Partial<Record<StockShop, string | null>>; rules: LowRules; window_days: number; erp_warehouse: string; generated_at: string; error?: string;
};
/** แถวแบนสำหรับตาราง/ส่งออก Excel (คอลัมน์ต่อร้าน = ตัวเลขตรง ๆ) */
type TableRow = OnlineStockRow & Record<StockShop, number | null> & {
  available: number | null;
  /** สต๊อกกลาง = คลังออนไลน์ − จอง · null = ยังไม่ตั้งยอด */
  central: number | null;
  gaps: { shop: StockShop; diff: number }[]; gaps_text: string;
  ref: number | null; cover_days: number | null; flags: StockFlag[]; flags_text: string; name_text: string;
  /** เติมคลังจากยอดร้าน: ยอดที่จะตั้ง (คำนวณทุกแถว ใช้เฉพาะชิป shop_only) */
  fill: ShopFill; fill_target: number | null;
} & Record<string, unknown>;

const n0 = (n: number) => n.toLocaleString("th-TH");
const sinceLabel = (iso: string | null | undefined) => {
  if (!iso) return tr("ยังไม่เคยดึง", "never pulled");
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 60) return tr(`${Math.max(1, mins)} นาทีก่อน`, `${Math.max(1, mins)} min ago`);
  const h = Math.round(mins / 60); if (h < 48) return tr(`${h} ชม.ก่อน`, `${h} h ago`);
  return tr(`${Math.round(h / 24)} วันก่อน`, `${Math.round(h / 24)} days ago`);
};
function StockCell({ v, lowAt }: { v: number | null | undefined; lowAt: number }) {
  if (v === undefined) return <span className="text-slate-300">–</span>;
  if (v === null) return <span className="text-slate-400">?</span>;
  const cls = v <= 0 ? "font-semibold text-rose-600" : v <= lowAt ? "font-semibold text-amber-700" : "text-slate-800";
  return <span className={`tabular-nums ${cls}`}>{n0(v)}</span>;
}

/** initialBrandId / initialTab = ค่าตั้งต้นจากหน้าทางเข้า (entry-view · 2026-12-18) — ไม่ส่ง = เหมือนเดิม */
export function OnlineStockView({ initialBrandId = "", initialTab }: { initialBrandId?: string; initialTab?: string } = {}) {
  const { can } = useAuth();
  const t = useT();
  const canEdit = can("products.platforms.edit");
  const [data, setData] = useState<ApiResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<PageView>("all");
  // ลิงก์จากหน้าแรก "งานวันนี้" (ศูนย์ร้านออนไลน์): ?view=low → เปิดมาที่มุมมองนั้นเลย
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v && (v === "attention" || v === SHOP_ONLY || STOCK_VIEWS.some((x) => x.key === v))) setView(v as PageView);
  }, []);
  const [brandId, setBrandId] = useState(initialBrandId);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState<TableRow | null>(null);
  const [prItems, setPrItems] = useState<PrCreateItem[] | null>(null);
  /** true = ป๊อปขอซื้อแบบ "ซื้อเข้าคลังออนไลน์" (เลือกบริษัท/ร้าน · ใบจำคลังปลายทาง) */
  const [prToOnline, setPrToOnline] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  // คอลัมน์ยอดแต่ละร้าน: พับเก็บไว้ก่อน มีปุ่มขยายทั้งตาราง (เจ้าของเลือกแบบ A 6 ธ.ค.) · จำในเครื่องของแต่ละคน
  const SHOW_SHOPS_KEY = "online-stock-show-shops";
  const [showShops, setShowShopsState] = useState(false);
  useEffect(() => { try { setShowShopsState(localStorage.getItem(SHOW_SHOPS_KEY) === "1"); } catch { /* เปิดแบบส่วนตัว = ใช้ค่าเริ่ม */ } }, []);
  const setShowShops = (v: boolean) => { setShowShopsState(v); try { localStorage.setItem(SHOW_SHOPS_KEY, v ? "1" : "0"); } catch { /* ไม่เป็นไร */ } };
  const canAdjust = can("stock.adjust");
  const [adjustRows, setAdjustRows] = useState<AdjustRow[] | null>(null);
  const [transferRows, setTransferRows] = useState<AdjustRow[] | null>(null);
  const toAdjust = (r: TableRow): AdjustRow => ({ sku_id: r.sku_id, code: r.code, erp: r.erp, fg: r.fg ?? null });
  // แท็บ: สต็อก / จับคู่รหัสร้าน — จำใน URL (?tab=match) ให้ลิงก์ตรงเข้าแท็บได้
  const [tab, setTabState] = useState<OnlineStockTab>(TAB_KEYS.some((x) => x === initialTab) ? (initialTab as OnlineStockTab) : "stock");
  useEffect(() => { const q = new URLSearchParams(window.location.search).get("tab"); if (TAB_KEYS.some((x) => x === q)) setTabState(q as OnlineStockTab); }, []);
  const setTab = (next: OnlineStockTab) => {
    setTabState(next);
    try { const u = new URL(window.location.href); if (next === "stock") u.searchParams.delete("tab"); else u.searchParams.set("tab", next); window.history.replaceState(null, "", u.toString()); } catch { /* ไม่เป็นไร */ }
  };

  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock${fresh ? "?fresh=1" : ""}`);
      const j = (await r.json()) as ApiResult;
      if (!r.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Couldn't load"));
      setData(j);
    } catch (e) { setError(e instanceof Error ? e.message : tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Couldn't load the data — please try again")); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    apiFetch("/api/platform-accounts").then((r) => r.json())
      .then((j) => setBrands(((j.brands ?? []) as { id: string; name: string }[]).map((b) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, []);

  const byBrand = useMemo(() => (data?.rows ?? []).filter((r) => !brandId || r.brand_id === brandId), [data, brandId]);
  const counts = useMemo(() => countViews(byBrand), [byBrand]);
  const shopOnlyCount = useMemo(() => byBrand.filter((r) => shopFillOf(r).eligible).length, [byBrand]);
  const shopOnly = view === SHOP_ONLY;
  const rows: TableRow[] = useMemo(() => byBrand.filter((r) => (view === SHOP_ONLY ? shopFillOf(r).eligible : inView(view, r))).map((r) => {
    const fill = shopFillOf(r);
    const d = deriveStock(r, data?.window_days);
    const shopVals = Object.fromEntries(ONLINE_STOCK_SHOPS.map((s) => [s, r.shops[s] ? r.shops[s]!.stock : null])) as Record<StockShop, number | null>;
    const gaps = shopGaps(r);
    return { ...r, ...shopVals, available: r.erp == null ? null : r.erp - r.pending, central: centralStock(r), gaps,
      gaps_text: gaps.map((g) => `${STOCK_SHOP_LABEL[g.shop]} ${g.diff > 0 ? "+" : ""}${g.diff}`).join(", "), ref: d.ref, cover_days: d.coverDays == null ? null : Math.floor(d.coverDays), flags: d.flags,
      flags_text: d.flags.map((f) => t(FLAG_META[f].label, FLAG_META[f].label_en)).join(", "), name_text: displayName(r), fill, fill_target: fill.target,
      ...Object.fromEntries(ONLINE_STOCK_SHOPS.map((s) => [`fill_${s}`, fill.perShop[s] ?? null])), erp_listed_text: (r.erp_listed ?? []).length ? `${t("ลงจาก ERP", "Listed from ERP")}: ${(r.erp_listed ?? []).map((s) => STOCK_SHOP_LABEL[s]).join(", ")}` : "" };
  }), [byBrand, view, data, t]);
  // ?sku=<sku_id> → เปิดลิ้นชัก SKU นั้นทันทีหลังโหลด (ทางลัด "ดูสต๊อก" จากหน้าสินค้าที่ขายได้) · ครั้งเดียว
  const skuLinked = useRef(false);
  useEffect(() => {
    if (skuLinked.current || !data) return;
    const id = new URLSearchParams(window.location.search).get("sku");
    if (!id) { skuLinked.current = true; return; }
    const r = rows.find((x) => x.sku_id === id);
    if (r) { skuLinked.current = true; setOpen(r); } else if (view !== "all") setView("all"); else skuLinked.current = true;
  }, [data, rows, view]);

  /** ลิ้นชักแก้จุดเตือนแล้ว → อัปเดตแถวรุ่นเดียวกันในหน้าทันที (ไม่ต้องโหลดใหม่) */
  const applyLowAt = (parentId: string | null, lowAt: number, custom: boolean) => {
    if (!parentId) return;
    setData((d) => d && { ...d, rows: d.rows.map((r) => (r.parent_id === parentId ? { ...r, low_at: lowAt, low_at_custom: custom } : r)) });
    setOpen((o) => (o && o.parent_id === parentId ? { ...o, low_at: lowAt, low_at_custom: custom } : o));
  };
  const applyFloat = (parentId: string | null, qty: number | null) => {
    if (!parentId) return;
    setData((d) => d && { ...d, rows: d.rows.map((r) => (r.parent_id === parentId ? { ...r, float_qty: qty } : r)) });
    setOpen((o) => (o && o.parent_id === parentId ? { ...o, float_qty: qty } : o));
  };

  const shopCol = (s: StockShop): ColumnDef<TableRow> => ({
    id: s, accessorKey: s, header: STOCK_SHOP_LABEL[s], size: 82,
    cell: ({ row }) => {
      const c = row.original.shops[s];
      return <span title={c && c.listings > 1 ? t(`ลงไว้ ${c.listings} รายการ (โชว์ค่ามากสุด)`, `${c.listings} listings (showing the highest)`) : undefined}><StockCell v={c ? c.stock : undefined} lowAt={row.original.low_at} />{c && c.listings > 1 && <span className="ml-0.5 text-[10px] text-slate-400">×{c.listings}</span>}</span>;
    },
  });
  const hasFg = rows.some((r) => (r.fg ?? 0) !== 0);
  const hasBin = rows.some((r) => !!r.bin);
  const columns: ColumnDef<TableRow>[] = [
    {
      id: "code", accessorKey: "code", header: t("สินค้า", "Product"), size: 300,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex min-w-0 items-start gap-2">
            <HoverImage url={r2ImageUrl(r.image_key, 120)} size={36} />
            <div className="min-w-0">
              <div className="font-mono text-xs text-slate-800">{r.code}</div>
              <div className="truncate text-xs text-slate-500">{r.name_text || r.parent_code || "—"}</div>
              {r.flags.length > 0 && <div className="mt-0.5"><FlagBadges flags={r.flags} /></div>}
            </div>
          </div>
        );
      },
    },
    {
      id: "central", accessorKey: "central", header: t("สต๊อกกลาง", "Central stock"), size: 110,
      meta: { help: t(`ของจริงที่ขายได้ตอนนี้ = มีในคลังออนไลน์ (${data?.erp_warehouse ?? "WH-ONLINE"}) − จองให้ออเดอร์รอส่ง · ตัวเลขเดียวที่ใช้เทียบกับร้านและใช้ส่งยอดขึ้นร้านเมื่อเปิดย้ายระบบ`, `What can really be sold now = in the online warehouse (${data?.erp_warehouse ?? "WH-ONLINE"}) − reserved for orders to ship · the one number compared with shops and sent to shops after migration`) },
      cell: ({ row }) => {
        const r = row.original;
        if (r.central == null) return (
          <div onClick={(e) => e.stopPropagation()}>
            <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("neutral")}`}>{t("ยังไม่ตั้งยอด", "Not set yet")}</span>
            {canAdjust && <button type="button" onClick={() => setTab("compare")} className="block text-[11px] text-blue-700 underline">{t("ตั้งจาก Zort/BigSeller", "Set from Zort/BigSeller")}</button>}
          </div>
        );
        return (
          <div>
            <span className={`tabular-nums font-semibold ${r.central <= 0 ? "text-rose-600" : r.central <= r.low_at ? "text-amber-700" : "text-slate-900"}`}>{n0(r.central)}</span>
            <div className="text-[11px] text-slate-400">{t("มี", "Have")} {n0(r.erp ?? 0)}{r.pending ? t(` − จอง ${n0(r.pending)}`, ` − reserved ${n0(r.pending)}`) : ""}</div>
          </div>
        );
      },
    },
    ...(showShops ? ONLINE_STOCK_SHOPS.map(shopCol) : []),
    {
      id: "gaps_text", accessorKey: "gaps_text", header: t("ร้านไม่ตรง", "Shops off"), size: 170,
      meta: { help: t(`ร้านที่โชว์ยอดต่างจากสต๊อกกลางเกิน ${MISMATCH_TOLERANCE} ชิ้น · + = ร้านโชว์มากกว่าของจริง (เสี่ยงขายเกิน) · − = ร้านโชว์น้อยกว่า (เสียยอดขาย) · ยังไม่ตั้งยอดกลาง = เทียบร้านกันเอง`, `Shops showing more than ${MISMATCH_TOLERANCE} away from central stock · + = shop shows more than real (risk of overselling) · − = shop shows less (lost sales) · no central stock yet = shops compared with each other`) },
      cell: ({ row }) => {
        const r = row.original;
        if (r.gaps.length) return <div className="flex flex-wrap gap-1">{r.gaps.slice(0, 2).map((g) => <span key={g.shop} className={`rounded px-1.5 py-px text-[11px] ${toneClass(g.diff > 0 ? "danger" : "warning")}`}>{STOCK_SHOP_LABEL[g.shop]} {g.diff > 0 ? "+" : ""}{n0(g.diff)}</span>)}{r.gaps.length > 2 && <span className="text-[11px] text-slate-400">+{r.gaps.length - 2}</span>}</div>;
        if (r.central == null) return r.flags.includes("mismatch") ? <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("warning")}`}>{t("ร้านโชว์ต่างกันเอง", "Shops differ")}</span> : <span className="text-slate-300">–</span>;
        return ONLINE_STOCK_SHOPS.some((s) => r.shops[s]) ? <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("success")}`}>{t("ตรงกัน", "Match")}</span> : <span className="text-slate-300">–</span>;
      },
    },
    { id: "sold", accessorKey: "sold", header: t(`ขาย ${data?.window_days ?? 30} วัน`, `Sold ${data?.window_days ?? 30}d`), size: 86, meta: { help: t("จำนวนชิ้นที่ขายได้ทุกร้านรวมกันใน 30 วันล่าสุด (ไม่นับที่ยกเลิก)", "Pieces sold across all shops in the last 30 days (cancelled not counted)") }, cell: ({ row }) => <span className="tabular-nums">{row.original.sold ? n0(row.original.sold) : <span className="text-slate-300">0</span>}</span> },
    { id: "pending", accessorKey: "pending", header: t("รอส่ง", "To ship"), size: 74, meta: { help: t("ชิ้นในออเดอร์ที่ยังไม่ได้ส่ง (ใหม่/ยืนยัน/แพ็กแล้ว) — ถูกจองไว้ หักออกจากสต๊อกกลางแล้ว", "Pieces in orders not shipped yet (new / confirmed / packed) — reserved and already taken off central stock") }, cell: ({ row }) => row.original.pending ? <span className="tabular-nums font-medium text-blue-700" title={t(`${row.original.pending_orders} ออเดอร์`, `${row.original.pending_orders} orders`)}>{n0(row.original.pending)}</span> : <span className="text-slate-300">–</span> },
    { id: "cover_days", accessorKey: "cover_days", header: t("พอขายอีก", "Days left"), size: 90, meta: { help: t(`ของที่เหลือพอขายอีกกี่วันตามยอดขายเฉลี่ย 30 วัน · น้อยกว่า ${COVER_WARN_DAYS} วัน = ควรเติม`, `How many days the stock lasts at the 30-day average · under ${COVER_WARN_DAYS} days = refill`) }, cell: ({ row }) => {
      const d = row.original.cover_days;
      return <span className={`tabular-nums ${d != null && d < COVER_WARN_DAYS ? "font-semibold text-amber-700" : "text-slate-600"}`}>{coverLabel(d)}</span>;
    } },
    // คอลัมน์ที่ข้อมูลว่างทุกแถว = ซ่อนเอง (สเปก 6 ธ.ค. ข้อ 2) · ยังดูได้ในลิ้นชักเมื่อกดแถว
    ...(hasFg ? [{ id: "fg", accessorKey: "fg", header: t("คลังสินค้าสำเร็จ", "Finished goods"), size: 100, meta: { help: t("สินค้าสำเร็จรูปในคลังผลิต (WH-FG) ที่ยังไม่ได้โอนมาคลังออนไลน์ — โอนเข้าได้จากปุ่มในแถว", "Finished goods in the production warehouse (WH-FG) not moved to the online warehouse yet — move them with the row button") }, cell: ({ row }) => row.original.fg ? <span className="tabular-nums text-slate-600">{n0(row.original.fg)}</span> : <span className="text-slate-300">–</span> } as ColumnDef<TableRow>] : []),
    ...(hasBin ? [{ id: "bin", accessorKey: "bin", header: t("ช่องหลัก", "Main bin"), size: 84, meta: { help: t("ชั้น/ช่องที่เก็บของ SKU นี้ในคลังออนไลน์ (ใช้ตอนหยิบของ)", "Shelf / bin holding this SKU in the online warehouse (for picking)") }, cell: ({ row }) => row.original.bin ? <span className="font-mono text-xs">{row.original.bin}</span> : <span className="text-slate-300">–</span> } as ColumnDef<TableRow>] : []),
    { id: "low_at", accessorKey: "low_at", header: t("จุดเตือน", "Alert level"), size: 76, meta: { help: t("เหลือเท่านี้หรือน้อยกว่า = ขึ้นป้ายใกล้หมด · ตั้งเองรายรุ่นได้ในลิ้นชัก", "At or below this = shows Low stock · set per model in the side panel") }, cell: ({ row }) => <span className={`tabular-nums text-xs ${row.original.low_at_custom ? "font-medium text-slate-700" : "text-slate-400"}`} title={row.original.low_at_custom ? t("ตั้งเองรายรุ่น", "Set for this model") : t("ค่าเริ่ม", "Default")}>≤ {row.original.low_at}</span> },
    { id: "flags_text", accessorKey: "flags_text", header: t("ป้ายเตือน", "Alerts"), size: 160, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.flags_text || "—"}</span> },
    { id: "parent_code", accessorKey: "parent_code", header: t("รุ่น", "Model"), size: 110 },
    { id: "name_text", accessorKey: "name_text", header: t("ชื่อ/สี", "Name / colour"), size: 180 },
  ];

  const shopFill = useShopFill({ onChanged: () => { void load(true); setResetKey((k) => k + 1); } });
  /** คอลัมน์เฉพาะชิป "ร้านมียอด แต่คลังเราว่าง": ยอดแต่ละร้าน (ทุกร้าน) + คลังเรา + จะตั้งเป็น */
  const fillColumns: ColumnDef<TableRow>[] = [
    columns[0],
    ...ONLINE_STOCK_SHOPS.map((s): ColumnDef<TableRow> => ({ id: `fill_${s}`, accessorKey: `fill_${s}`, header: STOCK_SHOP_LABEL[s], size: 80,
      cell: ({ row }) => { const v = row.original.fill.perShop[s]; const raw = row.original.shops[s]?.stock;
        if (v == null) return <span className="text-slate-300">–</span>;
        const isMin = v > 0 && v === row.original.fill.shopMin && row.original.fill.disagree;
        return <span className={`tabular-nums ${v <= 0 ? "text-slate-400" : isMin ? "font-semibold text-blue-700" : "text-slate-800"}`} title={s === "shopee" && row.original.pwh ? t(`Shopee โชว์ ${raw} · หักคลัง Shopee ${row.original.pwh}`, `Shopee shows ${raw} · minus Shopee warehouse ${row.original.pwh}`) : isMin ? t("ค่าน้อยสุด (ใช้ค่านี้)", "Lowest (used)") : undefined}>{n0(v)}{s === "shopee" && row.original.pwh ? "*" : ""}</span>; } })),
    { id: "erp_wh", accessorKey: "erp", header: t("คลังเรา", "Our warehouse"), size: 80, cell: ({ row }) => <span className="tabular-nums text-rose-600">{row.original.erp == null ? t("ว่าง", "Empty") : n0(row.original.erp)}</span> },
    { id: "fill_target", accessorKey: "fill_target", header: t("จะตั้งเป็น", "Will set to"), size: 110,
      meta: { help: t("ยอดน้อยสุดที่ร้านโชว์ (ร้านที่โชว์ 0 ไม่นับ · Shopee หักคลัง Shopee แล้ว) + ของที่จองให้ออเดอร์รอส่ง → หลังตั้ง สต๊อกกลาง = ยอดน้อยสุดบนร้าน", "Lowest number shown by the shops (shops showing 0 ignored · Shopee minus the Shopee warehouse) + pieces reserved for orders to ship → afterwards central stock = the lowest shop number") },
      cell: ({ row }) => { const r = row.original; return (
        <div>
          <span className="tabular-nums font-semibold text-slate-900">{r.fill_target == null ? "–" : n0(r.fill_target)}</span>
          {(r.pending > 0 || r.fill.disagree) && <div className="text-[11px] text-slate-400">{[r.fill.disagree ? t("ร้านไม่เท่ากัน · ใช้น้อยสุด", "Shops differ · lowest used") : null, r.pending > 0 ? t(`รวมจอง ${n0(r.pending)}`, `incl. ${n0(r.pending)} reserved`) : null].filter(Boolean).join(" · ")}</div>}
        </div>); } },
    { id: "erp_listed_text", accessorKey: "erp_listed_text", header: t("ที่มา", "Source"), size: 120,
      meta: { help: t("ลงจาก ERP = รายการบนร้านนี้สร้างจากปุ่มลงสินค้าในระบบ (ดูจากประวัติการลงสินค้า)", "Listed from ERP = this shop listing was created by the system's publish button (from the publish history)") },
      cell: ({ row }) => row.original.erp_listed?.length ? <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("info")}`} title={row.original.erp_listed.map((s) => STOCK_SHOP_LABEL[s]).join(", ")}>{t("ลงจาก ERP", "Listed from ERP")}</span> : <span className="text-slate-300">–</span> },
  ];
  const rowActions: RowAction<TableRow>[] = shopOnly ? (canAdjust ? [
    { id: "shop_fill", label: t("ใช้ยอดนี้", "Use this stock"), iconKey: "check", showLabel: true, defaultPlacement: "inline", onClick: (r) => shopFill.ask([r]) },
  ] : []) : canAdjust ? [
    { id: "adjust", label: t("ปรับสต๊อก", "Adjust stock"), iconKey: "edit", showLabel: true, defaultPlacement: "inline", onClick: (r) => setAdjustRows([toAdjust(r)]) },
    { id: "transfer", label: t("โอนเข้าคลังออนไลน์", "Move to online warehouse"), defaultPlacement: "menu", onClick: (r) => setTransferRows([toAdjust(r)]), show: (r) => (r.fg ?? 0) > 0 },
  ] : [];
  const bulkActions: BulkAction<TableRow>[] = [
    ...(shopOnly && canAdjust ? [{ label: t("ใช้ยอดบนร้านทั้งหมด", "Use shop stock for all"), keepSelection: true, onClick: (sel: TableRow[]) => shopFill.ask(sel) }] : []),
    ...(canAdjust && !shopOnly ? [
      { label: t("ปรับหลายตัว", "Adjust selected"), keepSelection: true, onClick: (sel: TableRow[]) => setAdjustRows(sel.map(toAdjust)) },
      { label: t("โอนเข้าคลังออนไลน์", "Move to online warehouse"), keepSelection: true, onClick: (sel: TableRow[]) => setTransferRows(sel.filter((r) => (r.fg ?? 0) > 0).map(toAdjust)) },
    ] : []),
    ...(can("pr.create") ? [{
      label: t("ขอซื้อ / สั่งเติม", "Request purchase / refill"),
      onClick: (sel: TableRow[]) => { setPrToOnline(true); setPrItems(sel.map((r) => ({ sku_id: r.sku_id, code: r.code, name: r.name_text || r.code, image: r2ImageUrl(r.image_key, 120), image_key: r.image_key, qty: r.sold > 0 ? suggestRefillQty(r) : null }))); },
    }] : []),
    {
      label: t("พิมพ์รายการ", "Print list"),
      keepSelection: true,
      onClick: (sel: TableRow[]) => {
        try { sessionStorage.setItem(PRINT_IDS_KEY, JSON.stringify(sel.map((r) => r.sku_id))); } catch { /* เก็บไม่ได้ = พิมพ์ทั้งกลุ่ม */ }
        window.open(`/print/online-stock?view=${shopOnly ? "all" : view}${brandId ? `&brand=${brandId}` : ""}&selected=1`, "_blank", "noopener");
      },
    },
  ];

  const unmatchedTotal = Object.values(data?.unmatched ?? {}).reduce((a, b) => a + (b ?? 0), 0);
  const stale = ONLINE_STOCK_SHOPS.filter((s) => data?.fresh[s] && Date.now() - Date.parse(data.fresh[s]!) > 86400_000);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-900">{t("สต๊อกรวม", "Online stock")}</h1>
          <p className="text-xs text-slate-500">{t("ยอดทุกคลังทุกร้านในที่เดียว · ปรับ/นำเข้า/โอนคลังได้ (ย้อนกลับได้) · ตอนนี้ Zort ส่งยอดให้ Louis Montini · BigSeller ส่งยอดให้ IG International — ระบบนี้ยังไม่ส่งอะไรขึ้นร้านจนกว่าจะเปิดย้ายระบบรายร้าน", "Every warehouse and shop in one place · adjust / import / transfer (can be undone) · today Zort sends stock for Louis Montini and BigSeller for IG International — this system sends nothing to shops until migration is switched on per shop")}</p>
          {data && (
            <p className="mt-0.5 text-[11px] text-slate-400">
              {t("อัปเดตจากร้าน", "Updated from shops")}: {ONLINE_STOCK_SHOPS.map((s) => `${STOCK_SHOP_LABEL[s]} ${sinceLabel(data.fresh[s])}`).join(" · ")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40"><ERPSelect value={brandId} onChange={(e) => setBrandId(e.target.value)} options={[{ value: "", label: t("ทุกแบรนด์", "All brands") }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} /></div>
          {canEdit && <RefreshShops onDone={() => void load(true)} />}
          <button type="button" onClick={() => window.open(`/print/online-stock?view=${shopOnly ? "all" : view}${brandId ? `&brand=${brandId}` : ""}`, "_blank", "noopener")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:printer" />{t("พิมพ์", "Print")}</button>
          <Link href="/inventory/count" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:clipboard-check" />{t("นับสต็อก", "Stock count")}</Link>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {tabs().filter((tb) => tb.key !== "platform" || can("stock.view")).map((tb) => (
          <button key={tb.key} type="button" onClick={() => setTab(tb.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === tb.key ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            {tb.label}{tb.key === "match" && data && unmatchedTotal > 0 ? <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-800">{n0(unmatchedTotal)}</span> : null}
          </button>
        ))}
      </div>

      {tab === "refill" ? <OnlineStockRefillView loading={!data} rows={byBrand} windowDays={data?.window_days ?? 30} canBuy={can("pr.create")} onGoAdjust={() => setTab("adjust")} onBuy={(items) => { setPrToOnline(true); setPrItems(items); }} />
        : tab === "platform" ? <OnlineStockPlatformWhView onChanged={() => void load(true)} /> : tab === "match" ? <OnlineStockMatchView onChanged={() => void load(true)} /> : tab === "sync" ? <OnlineStockSyncView onGoMatch={() => setTab("match")} />
        : tab === "adjust" ? <OnlineStockAdjustView onChanged={() => void load(true)} /> : tab === "compare" ? <OnlineStockCompareView onChanged={() => void load(true)} /> : (<>
      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-0 lg:grid-cols-10">
        {STOCK_VIEWS.map((v) => {
          const on = view === v.key;
          return (
            <button key={v.key} type="button" title={t(v.hint, v.hint_en)} onClick={() => { setView(on && v.key !== "all" ? "all" : v.key); setResetKey((k) => k + 1); }}
              className={`min-w-[112px] shrink-0 rounded-xl border px-3 py-2 text-left transition sm:min-w-0 ${on ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <div className={`text-lg font-semibold tabular-nums ${on ? "text-blue-800" : "text-slate-800"}`}>{data ? n0(counts[v.key]) : "…"}</div>
              <div className="text-[11px] leading-tight text-slate-500">{t(v.label, v.label_en)}</div>
            </button>
          );
        })}
        <button type="button" title={t("ร้านโชว์ยอด > 0 แต่คลังออนไลน์ (WH-ONLINE) ของเรายังว่าง/เป็น 0 — กด \"ใช้ยอดนี้\" เพื่อตั้งยอดตั้งต้นตามยอดบนร้าน (ไม่นับชุดสินค้า · ไม่นับคลัง Shopee)", "A shop shows stock > 0 but our online warehouse (WH-ONLINE) is empty / 0 — press \"Use this stock\" to set opening stock from the shops (sets and Shopee warehouse not counted)")}
          onClick={() => { setView(shopOnly ? "all" : SHOP_ONLY); setResetKey((k) => k + 1); }}
          className={`min-w-[132px] shrink-0 rounded-xl border px-3 py-2 text-left transition sm:min-w-0 ${shopOnly ? "border-blue-400 bg-blue-50" : shopOnlyCount ? "border-amber-300 bg-amber-50/60 hover:bg-amber-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <div className={`text-lg font-semibold tabular-nums ${shopOnly ? "text-blue-800" : shopOnlyCount ? "text-amber-800" : "text-slate-800"}`}>{data ? n0(shopOnlyCount) : "…"}</div>
          <div className="text-[11px] leading-tight text-slate-500">{t("ร้านมียอด แต่คลังเราว่าง", "Shop has stock, our warehouse is empty")}</div>
        </button>
      </div>
      {shopOnly && data && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <Icon value="i:info-circle" className="mr-1" />{t("ร้านโชว์ยอด แต่คลังออนไลน์ของเรายังไม่มีของ (เช่น ลงสินค้าจาก ERP แล้วพิมพ์ยอดในหลังร้านเอง) · \"จะตั้งเป็น\" = ยอดน้อยสุดบนร้าน + ของที่จองให้ออเดอร์รอส่ง · กดใช้ยอดนี้ทีละแถว หรือติ๊กหลายแถวแล้วกด \"ใช้ยอดบนร้านทั้งหมด\" · ย้อนได้ · ไม่ส่งอะไรขึ้นร้าน · * = Shopee หักของในคลัง Shopee แล้ว",
            "Shops show stock but our online warehouse is empty (e.g. listed from ERP, then stock typed in Seller Center) · \"Will set to\" = the lowest shop number + pieces reserved for orders to ship · Use per row, or tick rows and press \"Use shop stock for all\" · Can be undone · Nothing is sent to the shops · * = Shopee minus the Shopee warehouse")}
        </div>
      )}

      {data && stale.length > 0 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <Icon value="i:clock" className="mr-1" />{t("ยอดจาก", "Stock from")} {stale.map((s) => `${STOCK_SHOP_LABEL[s]} (${t("เช็กล่าสุด", "last checked")} ${new Date(data.fresh[s]!).toLocaleString(t("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})`).join(", ")} {t("เก่าเกิน 1 วัน — ปกติระบบดึงเองทุกชั่วโมง ถ้ายังเก่าอยู่แปลว่าตัวดึงของร้านนั้นมีปัญหา · กด \"ดึงยอดจากร้าน\" เพื่อลองดึงเอง", "is over 1 day old — normally pulled every hour, so that shop's puller may be broken · press \"Pull from shops\" to try now")}
        </div>
      )}
      {data && unmatchedTotal > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {unmatchedTotal > 0 && (
            <div>
              <Icon value="i:alert-triangle" className="mr-1" />
              {t(`ตัวเลือกบนร้าน ${n0(unmatchedTotal)} ตัว หา SKU ในระบบด้วยรหัสไม่เจอ (ไม่อยู่ในตาราง)`, `${n0(unmatchedTotal)} shop variants have no SKU with that code (not in the table)`)} — {ONLINE_STOCK_SHOPS.filter((s) => data.unmatched[s]).map((s) => `${STOCK_SHOP_LABEL[s]} ${n0(data.unmatched[s]!)}`).join(" · ")}
              {" · "}<button type="button" onClick={() => setTab("match")} className="underline">{t("ไปจับคู่รหัสร้าน", "Go match shop codes")}</button>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <button type="button" onClick={() => setShowShops(!showShops)} aria-expanded={showShops}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs ${showShops ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          {showShops ? <>{t("ซ่อนยอดแต่ละร้าน", "Hide per-shop stock")} <Icon value="i:chevron-left" /></> : <>{t("แสดงยอดแต่ละร้าน", "Show per-shop stock")} ({ONLINE_STOCK_SHOPS.length}) <Icon value="i:chevron-right" /></>}
        </button>
      </div>
      <DataTable<TableRow>
        data={rows}
        columns={shopOnly ? fillColumns : columns}
        loading={loading && !data}
        error={error ?? undefined}
        onRetry={() => void load(true)}
        emptyMessage={view === "all" ? t("ยังไม่มีสินค้าบนร้านที่จับรหัสกับระบบได้", "No shop products matched to SKUs yet") : t("ไม่มีสินค้าในกลุ่มนี้", "Nothing in this group")}
        searchPlaceholder={t("ค้นรหัส SKU / รุ่น / ชื่อ / สี", "Search SKU / model / name / colour")}
        searchableKeys={["code", "parent_code", "name_text"]}
        onRowClick={(r) => setOpen(r)}
        rowActions={rowActions}
        selectable
        selectionResetKey={resetKey}
        bulkActions={bulkActions}
        bulkUnit="SKU"
        bulkRowLabel={(r) => r.code}
        tableId={shopOnly ? "online-stock-shop-fill" : "online-stock"}
        exportFilename="online-stock"
        exportEntityType="online_stock"
        exportExtraColumns={[{ key: "central", header: t("สต๊อกกลาง", "Central stock") }, ...ONLINE_STOCK_SHOPS.map((s) => ({ key: s, header: STOCK_SHOP_LABEL[s] })), { key: "gaps_text", header: t("ร้านไม่ตรง", "Shops off") }, { key: "name_text", header: t("ชื่อ/สี", "Name / colour") }]}
        canCheck={(p) => can(p as Parameters<typeof can>[0])}
        pageSize={50}
        enableCards
        cardConfig={shopOnly ? { primary: "code", subtitle: "name_text", metrics: [...ONLINE_STOCK_SHOPS.map((s) => `fill_${s}`), "fill_target"], lines: ["erp_listed_text"] } : { primary: "code", subtitle: "name_text", metrics: ["central", "pending", ...(showShops ? ONLINE_STOCK_SHOPS : [])], lines: ["gaps_text", "flags_text"] }}
      />
      </>)}

      {open && (
        <OnlineStockDrawer row={open} windowDays={data?.window_days ?? 30} canEdit={canEdit} onClose={() => setOpen(null)} onLowAt={applyLowAt} onFloat={applyFloat}
          onRefill={can("pr.create") ? () => { setPrToOnline(true); setPrItems([{ sku_id: open.sku_id, code: open.code, name: open.name_text || open.code, image: r2ImageUrl(open.image_key, 120), image_key: open.image_key, qty: open.sold > 0 ? suggestRefillQty(open) : null }]); } : undefined}
          suggestQty={suggestRefillQty(open)} onProductChanged={() => void load(true)} />
      )}
      {shopFill.dialog}
      {adjustRows && <StockAdjustModal rows={adjustRows} onClose={() => setAdjustRows(null)} onDone={() => { void load(true); setResetKey((k) => k + 1); }} />}
      {transferRows && <StockTransferModal rows={transferRows} onClose={() => setTransferRows(null)} onDone={() => { void load(true); setResetKey((k) => k + 1); }} />}
      {prItems && (
        <PrCreateModal items={prItems} sourceNote={t("จากหน้าคลังสินค้าออนไลน์ (ใกล้หมด/ควรเติม)", "From the online warehouse page (low / refill)")} onClose={() => setPrItems(null)}
          stockTarget={prToOnline ? ONLINE_BUY_TARGET : null} defaultReason={prToOnline ? t("เติมคลังออนไลน์", "Refill online warehouse") : null} subtractOpen={prToOnline}
          onCreated={() => { setPrItems(null); setResetKey((k) => k + 1); }} />
      )}
    </div>
  );
}
