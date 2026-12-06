"use client";

/**
 * 🔄 ซิงค์สต๊อก — /master/stock-sync · แอป "ช่องทางขาย" (ออกแบบใหม่ตามสเปก 6 ธ.ค. ข้อ 6)
 *   เทียบ "ยอดที่ร้านโชว์" กับ "สต๊อกกลาง" — สูตรเดียวกับหน้าสต๊อกรวม (/master/online-stock) · lib/stock-sync/compare
 *   - เลือกร้านด้วยชิป แบรนด์ > ร้าน (โลโก้จริง + จำนวนที่ไม่ตรง) · จำร้านที่เลือกล่าสุดต่อเครื่อง
 *   - ป้ายสถานะ: คลังที่ใช้ · กันไว้ · โหมด · อัปเดตล่าสุด
 *   - ตาราง 7 คอลัมน์ (ตารางกลาง · หัวตารางล็อก) เรียงต่างมากสุดก่อน · กดแถว = ลิ้นชักกลางดูรายละเอียดที่เหลือ
 *   - BigSeller: ปุ่มหลัก "นำเข้าไฟล์" + ป๊อปสอนวิธีส่งออกไฟล์ · ใช้เป็นยอดตั้งต้น (เปิดรอบนับให้ตรวจก่อน)
 *   - Shopee/Lazada/TikTok/LINE: ยอดร้านดึงอัตโนมัติทุกชั่วโมง · จับคู่รหัสที่หน้าสต๊อกรวม แท็บจับคู่รหัสร้าน
 * ยังไม่ส่งอะไรออกไปที่ร้าน/BigSeller — docs/channel-stock-sync.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { PlaygroundShell } from "@/components/playground-shell";
import { LoadingState, ErrorState } from "@/components/state-views";
import { DataTable, type RowAction } from "@/components/data-table";
import { ConfirmDialog, Drawer, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { toneClass } from "@/lib/tone";
import { isStockShop, STOCK_SHOP_LABEL } from "@/lib/online-stock";
import { SYNC_STATUS, SYNC_STATUS_ORDER, isMismatchStatus, type SyncStatus } from "@/lib/stock-sync/compare";
import type { SyncCompareRow, SyncCompareResult } from "@/lib/stock-sync/compare-server";
import { BigSellerImportModal } from "@/components/stock-sync/bigseller-import-modal";
import { MatchSkuModal, type MatchTarget } from "@/components/stock-sync/match-sku-modal";
import { ChannelSettingsModal } from "@/components/stock-sync/channel-settings-modal";
import type { SyncChannelRow } from "@/app/api/stock-sync/channels/route";

const LAST_CHANNEL_KEY = "stock-sync-channel";
const n0 = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 2 });
const fmtWhen = (v: string | null | undefined) => v ? new Date(v).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : null;
const MODE_LABEL: Record<string, string> = { off: "ปิดอยู่ · ไม่ส่งยอด", compare: "เทียบอย่างเดียว · ยังไม่ส่งยอดออก", dry_run: "ทดลอง · ยังไม่ส่งจริง", live: "ส่งยอดจริง" };

type Counts = SyncCompareResult["counts"];
type Filter = "mismatch" | SyncStatus | "all";
type OpeningPlan = { lines: { product_id: string; counted_qty: number }[]; skipped: number };

const qtyCell = (v: number | null) => v == null ? <span className="text-xs text-slate-300">—</span> : <span className="tabular-nums">{n0(v)}</span>;
const statusChip = (s: SyncStatus) => <span title={SYNC_STATUS[s].hint} className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${toneClass(SYNC_STATUS[s].tone)}`}>{SYNC_STATUS[s].label}</span>;
const btn2 = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const btn1 = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700";

export default function StockSyncPage() {
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const canView = usePermission("products.platforms.view");
  const canEdit = usePermission("products.platforms.edit");
  const canStock = usePermission("stock.view");

  const [channels, setChannels] = useState<SyncChannelRow[]>([]);
  const [channelId, setChannelIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rows, setRows] = useState<SyncCompareRow[] | null>(null);
  const [counts, setCounts] = useState<Counts>({});
  const [fresh, setFresh] = useState<SyncCompareResult["fresh"]>({});
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("mismatch");
  const [open, setOpen] = useState<SyncCompareRow | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [howtoOpen, setHowtoOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [matchTarget, setMatchTarget] = useState<MatchTarget | null>(null);
  const [opening, setOpening] = useState<OpeningPlan | null>(null);
  const [openingBusy, setOpeningBusy] = useState(false);

  const setChannelId = (id: string) => { setChannelIdState(id); try { localStorage.setItem(LAST_CHANNEL_KEY, id); } catch { /* ไม่เป็นไร */ } };

  const loadChannels = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiFetch("/api/stock-sync/channels");
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      const list = ((j.channels ?? []) as SyncChannelRow[]).filter((c) => c.is_active !== false);
      setChannels(list);
      let saved: string | null = null;
      try { saved = localStorage.getItem(LAST_CHANNEL_KEY); } catch { /* ไม่เป็นไร */ }
      setChannelIdState((cur) => (cur && list.some((c) => c.id === cur) ? cur : saved && list.some((c) => c.id === saved) ? saved : list[0]?.id ?? null));
    } catch (e) { setLoadError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (canView) void loadChannels(); }, [canView, loadChannels]);

  const loadRows = useCallback(async (id: string, keepFilter = false) => {
    setRowsLoading(true); setRowsError(null);
    try {
      const res = await apiFetch(`/api/stock-sync/compare?channel_id=${encodeURIComponent(id)}`);
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      const c = (j.counts ?? {}) as Counts;
      setRows((j.data ?? []) as SyncCompareRow[]); setCounts(c); setFresh(j.fresh ?? {});
      if (!keepFilter) setFilter((c[id]?.mismatch ?? 0) > 0 ? "mismatch" : "all");
    } catch (e) { setRowsError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setRowsLoading(false); }
  }, []);
  useEffect(() => { if (channelId) { setRows(null); void loadRows(channelId); } }, [channelId, loadRows]);

  const channel = channels.find((c) => c.id === channelId) ?? null;
  const isFile = !!channel && !isStockShop(channel.provider);
  const refreshAll = useCallback(() => { void loadChannels(); if (channelId) void loadRows(channelId, true); }, [loadChannels, loadRows, channelId]);

  // ชิปร้าน: แบรนด์ > ร้าน
  const byBrand = useMemo(() => {
    const m = new Map<string, SyncChannelRow[]>();
    for (const c of channels) { const k = c.brand_name ?? "ไม่ระบุแบรนด์"; m.set(k, [...(m.get(k) ?? []), c]); }
    return [...m.entries()];
  }, [channels]);

  const myCounts = (channelId && counts[channelId]) || null;
  const visible = useMemo(() => {
    if (!rows) return [];
    if (filter === "all") return rows;
    if (filter === "mismatch") return rows.filter((r) => isMismatchStatus(r.status));
    return rows.filter((r) => r.status === filter);
  }, [rows, filter]);

  const shopLabel = channel ? (isStockShop(channel.provider) ? STOCK_SHOP_LABEL[channel.provider] : "BigSeller") : "ร้าน";

  const columns = useMemo<ColumnDef<SyncCompareRow>[]>(() => [
    { id: "status_label", accessorKey: "status_label", header: "สถานะ", size: 150, cell: ({ row }) => statusChip(row.original.status),
      meta: { help: "ผลเทียบ: ร้านโชว์มากกว่า = เสี่ยงขายเกินของจริง · ร้านโชว์น้อยกว่า = อาจเสียยอดขาย · ต่างไม่เกิน 5 ชิ้นนับว่าตรงกัน (เกณฑ์เดียวกับหน้าสต๊อกรวม)" } },
    { id: "code", accessorKey: "code", header: "SKU", size: 190,
      cell: ({ row }) => { const r = row.original; return (
        <div className="min-w-0 leading-tight">
          {r.sku_code ? <div className="truncate text-sm font-medium text-slate-800">{r.sku_code}</div> : <div className="text-xs text-slate-400">ยังไม่จับคู่</div>}
          {r.external_sku && r.external_sku !== r.sku_code && <div className="truncate text-[11px] text-slate-500">รหัสร้าน {r.external_sku}</div>}
        </div>
      ); },
      meta: { help: "บรรทัดบน = SKU ในระบบ · บรรทัดล่าง = รหัสที่ร้าน/BigSeller ใช้ (โชว์เมื่อไม่เหมือน SKU)" } },
    { id: "sku_name", accessorFn: (r) => r.sku_name ?? r.external_name ?? "", header: "ชื่อ", size: 240,
      cell: ({ row }) => <span className="line-clamp-2 text-xs text-slate-600">{row.original.sku_name ?? row.original.external_name ?? "—"}</span> },
    { id: "central", accessorFn: (r) => r.central, header: "สต๊อกกลาง", size: 100,
      cell: ({ row }) => row.original.central == null && row.original.sku_id
        ? <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("neutral")}`}>ยังไม่ตั้งยอด</span>
        : qtyCell(row.original.central),
      meta: { help: "ยอดที่ควรโชว์บนร้าน = มีในคลังออนไลน์ − จองออเดอร์รอส่ง (ตัวเดียวกับหน้าสต๊อกรวม) · ยังไม่ตั้งยอด = ไปตั้งที่หน้าสต๊อกรวม แท็บเทียบ Zort/BigSeller" } },
    { id: "shop", accessorFn: (r) => r.shop, header: `${shopLabel} โชว์`, size: 100, cell: ({ row }) => qtyCell(row.original.shop),
      meta: { help: isFile ? "ยอดพร้อมขายในไฟล์ BigSeller ที่นำเข้าล่าสุด" : "ยอดที่ร้านโชว์ตอนนี้ (ระบบดึงจากร้านเองทุกชั่วโมง)" } },
    { id: "gap", accessorFn: (r) => r.gap, header: "ส่วนต่าง", size: 90,
      cell: ({ row }) => { const g = row.original.gap; if (g == null) return <span className="text-xs text-slate-300">—</span>;
        return <span className={`tabular-nums font-medium ${!isMismatchStatus(row.original.status) ? "text-emerald-600" : g > 0 ? "text-rose-600" : "text-amber-600"}`}>{g > 0 ? "+" : ""}{n0(g)}</span>; },
      meta: { help: "ร้านโชว์ − (สต๊อกกลาง − กันไว้) · + = ร้านโชว์เกิน · − = ร้านโชว์ขาด" } },
  ], [shopLabel, isFile]);

  const rowActions = useMemo<RowAction<SyncCompareRow>[]>(() => {
    if (!canEdit) return [];
    if (isFile) return [{ id: "match", label: "จับคู่", icon: <Icon value="i:link" />, defaultPlacement: "inline", show: (r: SyncCompareRow) => !!r.external_sku && !r.is_combo,
      onClick: (r: SyncCompareRow) => { if (r.external_sku && !r.is_combo) setMatchTarget({ id: r.id, external_sku: r.external_sku, external_name: r.external_name, sku_id: r.sku_id, sku_code: r.sku_code, sku_name: r.sku_name }); } }];
    return [{ id: "match", label: "จับคู่ที่หน้าสต๊อกรวม", icon: <Icon value="i:link" />, defaultPlacement: "inline", show: (r: SyncCompareRow) => !r.sku_id || r.status === "duplicate",
      onClick: () => router.push("/master/online-stock?tab=match") }];
  }, [canEdit, isFile, router]);

  // ยอดตั้งต้น (BigSeller): ยอด "ในคลัง" ของไฟล์ก่อน ไม่มีใช้ "พร้อมขาย" · ข้ามที่ยังไม่จับคู่/ซ้ำ/ชุด/ไม่มียอด
  const planOpening = () => {
    if (!rows) return;
    const plan: OpeningPlan = { lines: [], skipped: 0 };
    for (const r of rows) {
      if (r.status === "not_in_channel") continue;
      const q = r.shop_on_hand ?? r.shop;
      if (r.is_combo || !r.sku_id || r.status === "duplicate" || q == null) { plan.skipped++; continue; }
      plan.lines.push({ product_id: r.sku_id, counted_qty: q });
    }
    if (!plan.lines.length) { toast.warning("ยังไม่มีรายการที่จับคู่แล้วและมียอด — นำเข้าไฟล์จาก BigSeller ก่อน"); return; }
    setOpening(plan);
  };
  const runOpening = async () => {
    if (!channel || !opening) return;
    setOpeningBusy(true);
    try {
      const post = (body: Record<string, unknown>) => apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
      const o = await post({ action: "open", warehouse_id: channel.warehouse_id });
      if (o.error) throw new Error(o.error);
      const imp = await post({ action: "import_lines", count_id: o.id, lines: opening.lines, source: `stock_sync:${channel.provider}` });
      if (imp.error) throw new Error(imp.error);
      toast.success(`เปิดรอบนับคลัง ${channel.warehouse_code ?? ""} แล้ว — เติมยอด ${(imp.added + imp.updated).toLocaleString()} รายการ · ตรวจแล้วกด "ยืนยันปรับสต๊อก"`);
      setOpening(null);
      router.push(`/inventory/count?id=${encodeURIComponent(String(o.id))}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปิดรอบนับไม่สำเร็จ"); }
    finally { setOpeningBusy(false); }
  };

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  const lastAt = channel ? (isFile ? channel.last_import_at : fresh[channel.provider as keyof typeof fresh]) : null;
  const filterChips: { key: Filter; label: string; n: number }[] = myCounts ? [
    { key: "mismatch", label: "ไม่ตรง", n: myCounts.mismatch },
    ...SYNC_STATUS_ORDER.filter((s) => !isMismatchStatus(s) && (myCounts[s] ?? 0) > 0).map((s) => ({ key: s as Filter, label: SYNC_STATUS[s].label, n: myCounts[s] ?? 0 })),
    { key: "all", label: "ทั้งหมด", n: myCounts.total },
  ] : [];
  // ป้ายบนชิปร้าน: ไม่ตรง = แดง+จำนวน · ตรงจริง = เขียว · ยังไม่ตั้งยอดกลาง = เทา (ไม่บอกว่าตรงทั้งที่ยังไม่ได้เทียบ)
  const chipBadge = (c: Counts[string] | undefined) => {
    if (!c) return null;
    if (c.mismatch > 0) return <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${toneClass("danger")}`}>{n0(c.mismatch)}</span>;
    if ((c.match ?? 0) > 0 && !(c.no_central ?? 0)) return <span className={`rounded-full px-1.5 text-[11px] ${toneClass("success")}`}>ตรง</span>;
    if ((c.no_central ?? 0) > 0) return <span title="ยังไม่ตั้งสต๊อกกลาง — เทียบไม่ได้" className={`rounded-full px-1.5 text-[11px] ${toneClass("neutral")}`}>ยังไม่ตั้งยอด</span>;
    return null;
  };
  const matchOpen = (r: SyncCompareRow) => { setMatchTarget({ id: r.id, external_sku: r.external_sku ?? "", external_name: r.external_name, sku_id: r.sku_id, sku_code: r.sku_code, sku_name: r.sku_name }); setOpen(null); };

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] space-y-3 p-3 sm:p-5">
        {/* หัวหน้า */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Icon value="i:refresh" />ซิงค์สต๊อก</h1>
            <p className="text-xs text-slate-500">เทียบยอดที่แต่ละร้านโชว์กับสต๊อกกลาง — สูตรเดียวกับ <Link href="/master/online-stock" className="text-blue-600 hover:underline">หน้าสต๊อกรวม</Link> · ดูอย่างเดียว ยังไม่ส่งยอดออกไปที่ร้าน</p>
          </div>
          {channel && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setHowtoOpen(true)} className={btn2}><Icon value="i:help-circle" />วิธีใช้</button>
              {canEdit && <button type="button" onClick={() => setSettingsOpen(true)} className={btn2}><Icon value="i:settings" />ตั้งค่า</button>}
              {isFile && canEdit && canStock && (
                <button type="button" onClick={planOpening} disabled={!rows?.length} title={rows?.length ? "เปิดรอบนับคลังออนไลน์ + เติมยอดจาก BigSeller ให้ตรวจก่อนยืนยัน" : "นำเข้าไฟล์ก่อน"} className={btn2}>
                  <Icon value="i:package" />ใช้เป็นยอดตั้งต้น
                </button>
              )}
              {isFile && canEdit && channel.provider === "bigseller" && (
                <button type="button" onClick={() => setImportOpen(true)} className={btn1}><Icon value="i:upload" />นำเข้าไฟล์จาก BigSeller</button>
              )}
              {!isFile && <Link href="/master/online-stock" className={btn1}><Icon value="i:arrow-right" />ไปหน้าสต๊อกรวม</Link>}
            </div>
          )}
        </div>

        {loading ? <LoadingState /> : loadError ? (
          <ErrorState title="เกิดข้อผิดพลาดในการโหลดข้อมูล" hint={loadError} onRetry={() => { setLoading(true); void loadChannels(); }} />
        ) : !channel ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center text-sm text-slate-500">ยังไม่มีปลายทางซิงค์สต๊อก — ให้ผู้ดูแลระบบตั้งค่าก่อน</div>
        ) : (<>
          {/* ชิปร้าน แบรนด์ > ร้าน */}
          <div className="space-y-1.5">
            {byBrand.map(([brand, list]) => (
              <div key={brand} className="flex flex-wrap items-center gap-1.5">
                <span className="w-full shrink-0 text-xs font-medium text-slate-500 sm:w-28">{brand}</span>
                {list.map((c) => {
                  const on = c.id === channelId;
                  const label = isStockShop(c.provider) ? STOCK_SHOP_LABEL[c.provider] : c.provider === "bigseller" ? "BigSeller" : c.label;
                  return (
                    <button key={c.id} type="button" onClick={() => setChannelId(c.id)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition ${on ? "border-blue-400 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                      {isStockShop(c.provider) ? <PlatformIcon code={c.provider} size={16} title={false} /> : <Icon value="i:file-spreadsheet" />}
                      {label}
                      {chipBadge(counts[c.id])}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* ป้ายสถานะ */}
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className={`rounded-full px-2 py-0.5 ${toneClass("info")}`}>คลัง {channel.warehouse_code ?? "—"}</span>
            <span className={`rounded-full px-2 py-0.5 ${toneClass("neutral")}`}>กันไว้ {n0(channel.buffer_qty)} ชิ้น</span>
            <span className={`rounded-full px-2 py-0.5 ${toneClass(channel.mode === "live" ? "success" : "warning")}`}>{MODE_LABEL[channel.mode] ?? channel.mode}</span>
            <span className={`rounded-full px-2 py-0.5 ${toneClass("neutral")}`}>
              <Icon value="i:clock" className="mr-0.5" />{isFile ? "นำเข้าไฟล์ล่าสุด" : "ยอดร้านอัปเดต"} {fmtWhen(lastAt) ?? "ยังไม่มี"}{isFile && channel.last_import_by ? ` โดย ${channel.last_import_by}` : ""}
            </span>
          </div>

          {rowsError ? <ErrorState title="โหลดตารางเทียบไม่สำเร็จ" hint={rowsError} onRetry={() => void loadRows(channel.id)} />
            : !rows ? <LoadingState />
            : rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center">
                <Icon value={isFile ? "i:file-spreadsheet" : "i:package"} className="text-3xl text-slate-300" />
                {isFile ? (<>
                  <p className="mt-2 text-sm font-medium text-slate-700">ยังไม่มีข้อมูลจาก BigSeller</p>
                  <p className="mt-1 text-xs text-slate-500">ส่งออกไฟล์สต๊อกจาก BigSeller แล้วกด &quot;นำเข้าไฟล์จาก BigSeller&quot; เพื่อเริ่มเทียบ — ยังไม่เปลี่ยนสต๊อกในระบบ</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {canEdit && <button type="button" onClick={() => setImportOpen(true)} className={btn1}><Icon value="i:upload" />นำเข้าไฟล์จาก BigSeller</button>}
                    <button type="button" onClick={() => setHowtoOpen(true)} className={btn2}><Icon value="i:help-circle" />ดูวิธีส่งออกไฟล์จาก BigSeller</button>
                  </div>
                </>) : (<>
                  <p className="mt-2 text-sm font-medium text-slate-700">ยังไม่มีสินค้าบนร้านนี้ที่ดึงมา</p>
                  <p className="mt-1 text-xs text-slate-500">ระบบดึงรายการสินค้าจากร้านเองทุกชั่วโมง ถ้าร้านเพิ่งเชื่อม รอสักครู่ หรือกด &quot;ดึงยอดจากร้าน&quot; ที่หน้าสต๊อกรวม</p>
                </>)}
              </div>
            ) : (<>
              <div className="flex flex-wrap gap-1.5">
                {filterChips.map((f) => (
                  <button key={f.key} type="button" onClick={() => setFilter(f.key)}
                    className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs ${filter === f.key ? "border-blue-400 bg-blue-50 font-medium text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                    {f.label}<span className="tabular-nums text-slate-400">{n0(f.n)}</span>
                  </button>
                ))}
              </div>
              <DataTable<SyncCompareRow>
                key={`${channel.id}:${filter}`}
                data={visible}
                columns={columns}
                loading={rowsLoading && !rows}
                emptyMessage={filter === "mismatch" ? "ไม่มีรายการที่ไม่ตรง" : "ไม่มีรายการในกลุ่มนี้"}
                searchPlaceholder="ค้น SKU / รหัสร้าน / ชื่อ"
                searchableKeys={["code", "sku_code", "external_sku", "sku_name"]}
                onRowClick={(r) => setOpen(r)}
                rowActions={rowActions}
                enableCards
                cardConfig={{ primary: "code", subtitle: "status_label", metrics: ["central", "shop", "gap"] }}
              />
            </>)}
        </>)}
      </div>

      {open && (
        <Drawer open onClose={() => setOpen(null)} title={open.sku_code ?? open.external_sku ?? "รายละเอียด"} description={open.sku_name ?? open.external_name ?? undefined} size="md" storageKey="stock-sync-row">
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">{statusChip(open.status)}<span className="text-xs text-slate-500">{SYNC_STATUS[open.status].hint}</span></div>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 rounded-lg border border-slate-200 p-3">
              <dt className="text-slate-500">มีในคลังออนไลน์</dt><dd className="text-right tabular-nums">{open.on_hand == null ? "ยังไม่ตั้งยอด" : n0(open.on_hand)}</dd>
              <dt className="text-slate-500">จองออเดอร์รอส่ง</dt><dd className="text-right tabular-nums">{n0(open.pending)}</dd>
              <dt className="font-medium text-slate-700">สต๊อกกลาง</dt><dd className="text-right font-medium tabular-nums">{open.central == null ? "—" : n0(open.central)}</dd>
              <dt className="text-slate-500">กันไว้ (ไม่โชว์บนร้าน)</dt><dd className="text-right tabular-nums">{n0(open.buffer)}</dd>
              <dt className="text-slate-500">{shopLabel} โชว์</dt><dd className="text-right tabular-nums">{open.shop == null ? "—" : n0(open.shop)}</dd>
              {open.shop_on_hand != null && (<><dt className="text-slate-500">ในคลัง (ไฟล์ BigSeller)</dt><dd className="text-right tabular-nums">{n0(open.shop_on_hand)}</dd></>)}
              <dt className="font-medium text-slate-700">ส่วนต่าง</dt><dd className="text-right font-medium tabular-nums">{open.gap == null ? "—" : `${open.gap > 0 ? "+" : ""}${n0(open.gap)}`}</dd>
            </dl>
            <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
              <dt className="text-slate-500">รหัสร้าน</dt><dd className="break-all">{open.external_sku ?? "—"}</dd>
              {open.external_name && (<><dt className="text-slate-500">ชื่อบนร้าน/ไฟล์</dt><dd>{open.external_name}</dd></>)}
              <dt className="text-slate-500">SKU ในระบบ</dt><dd>{open.sku_code ?? "ยังไม่จับคู่"}</dd>
              <dt className="text-slate-500">จับคู่โดย</dt><dd>{open.match_label || "—"}</dd>
              {open.shop_warehouse && (<><dt className="text-slate-500">คลังใน BigSeller</dt><dd>{open.shop_warehouse}</dd></>)}
              <dt className="text-slate-500">ยอดร้าน ณ</dt><dd>{fmtWhen(open.shop_at) ?? "—"}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              {open.sku_id && <Link href={`/master/online-stock?sku=${encodeURIComponent(open.sku_id)}`} className={btn2}><Icon value="i:arrow-right" />ดูที่หน้าสต๊อกรวม</Link>}
              {canEdit && isFile && open.external_sku && !open.is_combo && (
                <button type="button" onClick={() => matchOpen(open)} className={btn2}><Icon value="i:link" />{open.sku_id ? "เปลี่ยนคู่" : "จับคู่"}</button>
              )}
              {canEdit && !isFile && (!open.sku_id || open.status === "duplicate") && (
                <Link href="/master/online-stock?tab=match" className={btn2}><Icon value="i:link" />จับคู่ที่หน้าสต๊อกรวม</Link>
              )}
            </div>
          </div>
        </Drawer>
      )}

      <ERPModal open={howtoOpen} onClose={() => setHowtoOpen(false)} title="วิธีใช้หน้าซิงค์สต๊อก" size="md">
        <div className="space-y-4 text-sm text-slate-700">
          <section>
            <h3 className="mb-1 font-medium text-slate-900">ส่งออกไฟล์สต๊อกจาก BigSeller</h3>
            <ol className="list-decimal space-y-1 pl-5 text-[13px]">
              <li>เข้า BigSeller → เมนู <b>สินค้าคงคลัง (Inventory)</b> → <b>รายการสินค้าคงคลัง (Inventory List)</b></li>
              <li>กด <b>Import &amp; Export</b> → <b>Export</b> เลือกส่งออกทั้งหมด แล้วดาวน์โหลดไฟล์ Excel</li>
              <li>กลับมาหน้านี้ เลือกชิป <b>IG International · BigSeller</b> แล้วกด <b>นำเข้าไฟล์จาก BigSeller</b></li>
              <li>เลือกไฟล์ → ตรวจว่าคอลัมน์จับคู่ถูก (รหัส SKU · พร้อมขาย · ในคลัง) → กดนำเข้า</li>
            </ol>
            <p className="mt-1 text-xs text-slate-500">การนำเข้าไฟล์ <b>ยังไม่เปลี่ยนสต๊อกในระบบ</b> แค่เก็บยอดของ BigSeller ไว้เทียบ</p>
          </section>
          <section>
            <h3 className="mb-1 font-medium text-slate-900">อ่านตาราง</h3>
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              <li><b>สต๊อกกลาง</b> = มีในคลังออนไลน์ − จองออเดอร์รอส่ง (ตัวเลขเดียวกับหน้าสต๊อกรวม)</li>
              <li><b>ส่วนต่าง</b> = ร้านโชว์ − (สต๊อกกลาง − กันไว้) · ต่างไม่เกิน 5 ชิ้นนับว่าตรงกัน</li>
              <li><span className={`rounded px-1 ${toneClass("danger")}`}>ร้านโชว์มากกว่า</span> เสี่ยงขายเกินของจริง ควรดูก่อน · <span className={`rounded px-1 ${toneClass("warning")}`}>ร้านโชว์น้อยกว่า</span> อาจเสียยอดขาย</li>
              <li>ยังไม่ตั้งยอดกลาง → ไปตั้งที่หน้าสต๊อกรวม แท็บ &quot;เทียบ Zort/BigSeller&quot;</li>
              <li>Shopee / Lazada / TikTok / LINE ระบบดึงยอดร้านเองทุกชั่วโมง · จับคู่รหัสร้านที่หน้าสต๊อกรวม แท็บ &quot;จับคู่รหัสร้าน&quot;</li>
            </ul>
          </section>
        </div>
      </ERPModal>

      {channel && (<>
        <BigSellerImportModal channelId={channel.id} open={importOpen} actor={user?.email} onClose={() => setImportOpen(false)} onDone={refreshAll} />
        <ChannelSettingsModal channel={channel} open={settingsOpen} onClose={() => setSettingsOpen(false)}
          onSaved={(msg) => { setSettingsOpen(false); toast.success(msg); refreshAll(); }} />
        <ConfirmDialog open={!!opening} onClose={() => !openingBusy && setOpening(null)} onConfirm={runOpening}
          loading={openingBusy} confirmText="เปิดรอบนับ + เติมยอด"
          title={`ใช้ยอด BigSeller เป็นยอดตั้งต้นของคลัง ${channel.warehouse_code ?? ""}`}
          message={opening ? (
            <div className="space-y-2 text-sm text-slate-600">
              <p>ระบบจะ <b>เปิดรอบนับสต๊อกใหม่</b> ของคลัง {channel.warehouse_code} แล้วเติมยอดจาก BigSeller ให้ <b>{opening.lines.length.toLocaleString()} รายการ</b></p>
              <p>สต๊อกในระบบ <b>ยังไม่เปลี่ยน</b> จนกว่าคุณจะตรวจในหน้านับ แล้วกด &quot;ยืนยันปรับสต๊อก&quot; เอง (ยกเลิกรอบนับได้)</p>
              {opening.skipped > 0 && <p className="text-amber-700">ข้าม {opening.skipped.toLocaleString()} รายการ (ยังไม่จับคู่ · SKU ซ้ำหลายรหัส · สินค้าชุด · ไม่มียอด)</p>}
            </div>
          ) : ""} />
      </>)}
      <MatchSkuModal target={matchTarget} onClose={() => setMatchTarget(null)}
        onSaved={(msg) => { setMatchTarget(null); toast.success(msg); refreshAll(); }} />
    </PlaygroundShell>
  );
}
