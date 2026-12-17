"use client";
/**
 * แท็บ "คลัง Shopee" ในหน้าสต๊อกรวม (/master/online-stock?tab=platform) — เจ้าของเลือก 2026-12-17 รอบ 1
 *   การ์ดตัวเลข = ตัวกรอง (กดซ้ำ = ทั้งหมด) · ตารางกลาง DataTable ต่อ SKU (คลังเรา / คลังแพลตฟอร์ม / ระหว่างทาง / ขายที่แพลตฟอร์มส่ง / พอขาย)
 *   ติ๊กแล้ว "ส่งไปคลัง" = เปิดใบส่งของพร้อมสินค้า · รายการใบส่งของ (ตารางกลาง) กด = เปิดใบ · ถังขยะ = ใบที่ลบ กู้คืนได้
 *   โครงรองรับหลายร้าน (lib/platform-warehouse PLATFORM_WAREHOUSES) — ตอนนี้เปิด Shopee ร้านเดียว
 *   รอบ 2: ส่วนตัดคลังอัตโนมัติ (platform-wh-auto-panel) · ติ๊กแล้ว "ตั้งยอดคลัง" = ป๊อปปรับสต๊อกกลาง (StockAdjustModal) ตั้งคลังแพลตฟอร์มไว้
 *   รอบ 3: เทียบยอดกับแพลตฟอร์ม + แนะนำส่งเติม (platform-wh-reconcile) — อยู่ใต้ตารางสินค้า
 *   ข้อมูล /api/online-stock/platform-wh · สิทธิ์ดู stock.view · ทำรายการ stock.adjust · 2 ภาษา
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  enabledPlatformWarehouses, platformWhViews, inPlatformWhView, coverDays, PLATFORM_WH_LOW_DAYS,
  type PlatformWhCode, type PlatformWhRow, type PlatformWhView,
} from "@/lib/platform-warehouse";
import type { Shipment } from "@/lib/platform-warehouse-server";
import { PlatformWhShipmentModal, StatusPill, type ShipmentSeed } from "./platform-wh-shipment-modal";
import { PlatformWhAutoPanel } from "./platform-wh-auto-panel";
import { PlatformWhReconcile } from "./platform-wh-reconcile";
import { StockAdjustModal, type AdjustRow } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
type Overview = { rows: PlatformWhRow[]; window_days: number; fulfilled_orders: number; flag_seen: boolean };
type Row = PlatformWhRow & { name_text: string; cover: number | null } & Record<string, unknown>;
type ShipRow = Shipment & { qty_text: string; from_text: string } & Record<string, unknown>;

export function OnlineStockPlatformWhView({ onChanged }: { onChanged?: () => void }) {
  const t = useT();
  const { can } = useAuth();
  const canEdit = can("stock.adjust");
  const platforms = enabledPlatformWarehouses();
  const [platform, setPlatform] = useState<PlatformWhCode>(platforms[0]?.code ?? "shopee");
  const def = platforms.find((p) => p.code === platform);
  const pname = def ? t(def.label, def.label_en) : platform;
  const [data, setData] = useState<{ overview: Overview; shipments: Shipment[] } | null>(null);
  const [trash, setTrash] = useState<Shipment[] | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<PlatformWhView>("all");
  const [open, setOpen] = useState<{ id: string | null; seed?: ShipmentSeed[] } | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [adjust, setAdjust] = useState<AdjustRow[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock/platform-wh?platform=${platform}`);
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? t("โหลดไม่สำเร็จ", "Load failed"));
      setData(j);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Load failed, please try again")); }
    finally { setLoading(false); }
  }, [platform, t]);
  useEffect(() => { void load(); }, [load]);
  const loadTrash = useCallback(async () => {
    const r = await apiFetch(`/api/online-stock/platform-wh?platform=${platform}&trash=1`);
    const j = await r.json(); if (r.ok) setTrash(j.shipments as Shipment[]);
  }, [platform]);
  useEffect(() => { if (showTrash) void loadTrash(); }, [showTrash, loadTrash]);
  const changed = () => { void load(); if (showTrash) void loadTrash(); setResetKey((k) => k + 1); onChanged?.(); };

  const wd = data?.overview.window_days ?? 30;
  const all: Row[] = useMemo(() => (data?.overview.rows ?? []).map((r) => ({ ...r, name_text: [r.name, r.color].filter(Boolean).join(" · "), cover: coverDays(r, wd) })), [data, wd]);
  const rows = useMemo(() => all.filter((r) => inPlatformWhView(view, r, wd)), [all, view, wd]);
  const totals = useMemo(() => ({
    stock: all.reduce((a, r) => a + r.stock, 0), transit: all.reduce((a, r) => a + r.transit, 0),
    low: all.filter((r) => inPlatformWhView("low", r, wd)).length, empty: all.filter((r) => inPlatformWhView("empty", r, wd)).length,
  }), [all, wd]);
  const seedOf = (rs: Row[]): ShipmentSeed[] => rs.map((r) => ({ sku_id: r.sku_id, code: r.code, name: r.name, color: r.color, image_key: r.image_key }));

  const columns: ColumnDef<Row>[] = useMemo(() => [
    { id: "code", accessorKey: "code", header: t("สินค้า", "Product"), cell: ({ row: { original: r } }) => (
      <div className="flex items-center gap-2"><HoverImage url={r2ImageUrl(r.image_key, 120)} size={34} />
        <div className="min-w-0"><div className="font-mono text-xs font-medium">{r.code}</div><div className="truncate text-xs text-slate-500">{r.name_text}</div></div></div>) },
    { id: "online", accessorKey: "online", header: t("คลังเรา (ออนไลน์)", "Our online stock"), meta: { summary: "sum", help: t("ของในคลังออนไลน์ของเรา — ใช้ส่งเติมคลังแพลตฟอร์มได้", "Stock in our online warehouse — can be sent to top up the platform warehouse") }, cell: ({ getValue }) => <span className="tabular-nums text-slate-600">{n0(Number(getValue()) || 0)}</span> },
    { id: "stock", accessorKey: "stock", header: t(`คลัง ${pname}`, `${pname} warehouse`), meta: { summary: "sum" }, cell: ({ getValue }) => { const v = Number(getValue()) || 0; return <span className={`tabular-nums font-medium ${v <= 0 ? "text-rose-600" : "text-slate-900"}`}>{n0(v)}</span>; } },
    { id: "transit", accessorKey: "transit", header: t("ระหว่างทาง", "In transit"), meta: { summary: "sum", help: t("ส่งออกจากเราแล้ว รอแพลตฟอร์มยืนยันรับ", "Shipped by us, waiting for the platform to confirm receipt") }, cell: ({ getValue }) => { const v = Number(getValue()) || 0; return v ? <span className="tabular-nums text-blue-700">{n0(v)}</span> : <span className="text-slate-300">–</span>; } },
    { id: "sold", accessorKey: "sold", header: t(`${pname} ส่งให้ ${wd} วัน`, `${pname} shipped ${wd}d`), meta: { help: t("ชิ้นที่ขายในออเดอร์ที่แพลตฟอร์มแพ็คส่งเองจากคลังของมัน", "Pieces sold in orders the platform packed and shipped from its own warehouse") }, cell: ({ getValue }) => <span className="tabular-nums">{n0(Number(getValue()) || 0)}</span> },
    { id: "cover", accessorKey: "cover", header: t("พอขาย", "Days left"), meta: { help: t("ของในคลังแพลตฟอร์มพอขายอีกกี่วัน ตามยอดขายเฉลี่ย", "How many days the platform stock lasts at the average sales rate") }, cell: ({ getValue }) => { const v = getValue() as number | null; return v === null ? <span className="text-slate-300">–</span> : <span className={`tabular-nums ${v < PLATFORM_WH_LOW_DAYS ? "font-medium text-amber-700" : ""}`}>{t(`${n0(v)} วัน`, `${n0(v)} d`)}</span>; } },
  ], [t, pname, wd]);
  const adjustOf = (rs: Row[]): AdjustRow[] => rs.map((r) => ({ sku_id: r.sku_id, code: r.code, erp: r.online, fg: null }));
  const bulkActions: BulkAction<Row>[] = canEdit ? [{ label: t(`ส่งไปคลัง ${pname}`, `Send to ${pname}`), onClick: (rs) => setOpen({ id: null, seed: seedOf(rs) }) }, { label: t(`ตั้งยอดคลัง ${pname}`, `Set ${pname} stock`), onClick: (rs) => setAdjust(adjustOf(rs)) }] : [];
  const rowActions: RowAction<Row>[] = canEdit ? [{ label: t(`ส่งไปคลัง ${pname}`, `Send to ${pname}`), icon: <Icon value="i:truck-delivery" />, onClick: (r) => setOpen({ id: null, seed: seedOf([r]) }) }, { label: t(`ตั้งยอดคลัง ${pname}`, `Set ${pname} stock`), icon: <Icon value="i:adjustments-horizontal" />, onClick: (r) => setAdjust(adjustOf([r])) }] : [];

  const shipRows: ShipRow[] = useMemo(() => ((showTrash ? trash : data?.shipments) ?? []).map((s) => ({
    ...s, from_text: s.from_warehouse === "WH-FG" ? t("คลังสินค้าสำเร็จ", "Finished goods") : t("คลังออนไลน์", "Online warehouse"),
    qty_text: s.total_received !== null && s.total_received !== s.total_qty ? t(`รับ ${n0(s.total_received)}/${n0(s.total_qty)}`, `got ${n0(s.total_received)}/${n0(s.total_qty)}`) : n0(s.total_qty),
  })), [data, trash, showTrash, t]);
  const shipCols: ColumnDef<ShipRow>[] = useMemo(() => [
    { id: "doc_no", accessorKey: "doc_no", header: t("เลขที่", "No."), cell: ({ row: { original: s } }) => <div><div className="font-mono text-xs font-medium">{s.doc_no}</div>{s.ref_no && <div className="text-[11px] text-slate-500">{s.ref_no}</div>}</div> },
    { id: "status", accessorKey: "status", header: t("สถานะ", "Status"), cell: ({ row: { original: s } }) => <StatusPill status={s.status} deleted={!!s.deleted_at} /> },
    { id: "from_text", accessorKey: "from_text", header: t("ส่งจาก", "From") },
    { id: "qty_text", accessorKey: "qty_text", header: t("จำนวน", "Qty"), cell: ({ row: { original: s } }) => <span className={`tabular-nums ${s.total_received !== null && s.total_received < s.total_qty ? "font-medium text-amber-700" : ""}`}>{s.qty_text} <span className="text-xs text-slate-400">· {t(`${s.line_count} รายการ`, `${s.line_count} items`)}</span></span> },
    { id: "created_at", accessorKey: "created_at", header: t("สร้างเมื่อ", "Created"), cell: ({ getValue }) => <span className="text-xs text-slate-500">{new Date(String(getValue())).toLocaleDateString(t("th-TH", "en-GB"), { day: "2-digit", month: "short", year: "2-digit" })}</span> },
    { id: "note", accessorKey: "note", header: t("หมายเหตุ", "Note"), cell: ({ getValue }) => <span className="text-xs text-slate-500">{String(getValue() ?? "")}</span> },
  ], [t]);

  const card = (key: PlatformWhView | null, label: string, value: number, tone = "") => (
    <button type="button" onClick={() => key && setView(view === key ? "all" : key)} disabled={!key}
      className={`rounded-xl border px-3 py-2.5 text-left ${key && view === key ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white"} ${key ? "hover:border-blue-300" : "cursor-default"}`}>
      <div className="text-xs text-slate-500">{label}</div><div className={`text-xl font-semibold tabular-nums ${tone}`}>{n0(value)}</div>
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {platforms.length > 1 && platforms.map((p) => (
          <button key={p.code} type="button" onClick={() => setPlatform(p.code)} className={`h-8 rounded-full border px-3 text-sm ${p.code === platform ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600"}`}>{t(p.label, p.label_en)}</button>
        ))}
        <div className="min-w-0 text-sm text-slate-600">{t(`ของที่ฝากไว้คลัง ${pname} ขายได้เฉพาะทาง ${pname} · ${pname} เป็นคนแพ็คส่ง`, `Stock kept in the ${pname} warehouse sells on ${pname} only · ${pname} packs and ships it`)}</div>
        <div className="flex-1" />
        <button type="button" onClick={() => setShowTrash((v) => !v)} className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm ${showTrash ? "border-slate-400 bg-slate-100" : "border-slate-200 hover:bg-slate-50"}`}><Icon value="i:trash" />{t("ถังขยะ", "Trash")}</button>
        {canEdit && <button type="button" onClick={() => setOpen({ id: null })} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"><Icon value="i:truck-delivery" />{t(`ส่งของไปคลัง ${pname}`, `Send stock to ${pname}`)}</button>}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {card(null, t(`อยู่ในคลัง ${pname}`, `In ${pname} warehouse`), totals.stock)}
        {card("transit", t("ระหว่างทาง", "In transit"), totals.transit, totals.transit ? "text-blue-700" : "")}
        {card("low", t(`ใกล้หมด (< ${PLATFORM_WH_LOW_DAYS} วัน)`, `Running low (< ${PLATFORM_WH_LOW_DAYS} d)`), totals.low, totals.low ? "text-amber-700" : "")}
        {card("empty", t("หมดในคลัง", "Out in warehouse"), totals.empty, totals.empty ? "text-rose-600" : "")}
      </div>
      {def && <PlatformWhAutoPanel platform={platform} pname={pname} canEdit={canEdit} onChanged={changed} />}
      {data && !data.overview.flag_seen && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">{t(`ระบบเริ่มจดว่าออเดอร์ไหน ${pname} เป็นคนส่ง ตั้งแต่ 17 ธ.ค. 2569 — ยอด "${pname} ส่งให้" และ "พอขาย" จะเริ่มขึ้นเมื่อมีออเดอร์ใหม่เข้ามา`, `The system started recording which orders ${pname} ships on 17 Dec 2026 — "${pname} shipped" and "Days left" fill in as new orders arrive`)}</p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {platformWhViews().map((v) => <button key={v.key} type="button" onClick={() => setView(v.key)} className={`h-8 rounded-full border px-3 text-xs ${view === v.key ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600"}`}>{v.label}</button>)}
      </div>
      <DataTable<Row>
        data={rows} columns={columns} loading={loading && !data} error={error ?? undefined} onRetry={() => void load()}
        emptyMessage={view === "all" ? t(`ยังไม่มีของในคลัง ${pname} — กด "ส่งของไปคลัง ${pname}" เพื่อเริ่ม`, `Nothing in the ${pname} warehouse yet — press "Send stock to ${pname}" to start`) : t("ไม่มีสินค้าในกลุ่มนี้", "Nothing in this group")}
        searchPlaceholder={t("ค้นรหัส SKU / ชื่อ / สี", "Search SKU / name / colour")} searchableKeys={["code", "name_text"]}
        rowActions={rowActions} selectable={canEdit} selectionResetKey={resetKey} bulkActions={bulkActions} bulkUnit="SKU" bulkRowLabel={(r) => r.code}
        tableId={`platform-wh-${platform}`} exportFilename={`platform-warehouse-${platform}`} pageSize={50}
        enableCards cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["online", "stock", "transit", "cover"] }}
      />

      {def && <PlatformWhReconcile def={def} pname={pname} canEdit={canEdit} rows={data?.overview.rows ?? []} windowDays={wd} onChanged={changed} onCreateShipment={(seed) => setOpen({ id: null, seed })} />}

      <div className="pt-2">
        <div className="mb-2 text-sm font-semibold text-slate-800">{showTrash ? t("ใบส่งของในถังขยะ", "Shipments in trash") : t(`ใบส่งของไปคลัง ${pname}`, `Shipments to ${pname}`)}</div>
        <DataTable<ShipRow>
          data={shipRows} columns={shipCols} loading={loading && !data} onRowClick={(s) => setOpen({ id: s.id })}
          emptyMessage={showTrash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีใบส่งของ", "No shipments yet")}
          searchPlaceholder={t("ค้นเลขที่ / เลขอ้างอิง / หมายเหตุ", "Search no. / reference / note")} searchableKeys={["doc_no", "ref_no", "note"]}
          tableId={`platform-wh-shipments-${platform}`} exportFilename={`platform-wh-shipments-${platform}`} pageSize={20}
          enableCards cardConfig={{ primary: "doc_no", subtitle: "from_text", metrics: ["qty_text"], lines: ["note"] }}
        />
      </div>

      {adjust && <StockAdjustModal rows={adjust} defaultWarehouse={def?.stock} defaultMode="set" defaultReason="opening" defaultNote={t(`ยอดตั้งต้นคลัง ${pname}`, `${pname} opening stock`)} source={`platform-wh:${platform}`} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); changed(); }} />}
      {open && <PlatformWhShipmentModal platform={platform} id={open.id} seed={open.seed} canEdit={canEdit} onClose={() => setOpen(null)} onChanged={changed} />}
    </div>
  );
}
