"use client";
/**
 * แท็บคลัง Shopee รอบ 3 (เจ้าของเลือก 2026-12-17: แหล่งยอด C + ข้อเสนอ 1-4)
 *   ① เทียบยอดกับแพลตฟอร์ม: ดึงตรงจาก Shopee (หลัก) หรืออัปโหลดไฟล์ Seller Center (สำรอง) → ในระบบ vs ที่แพลตฟอร์ม
 *      "ใช้ยอดแพลตฟอร์มเป็นยอดตั้งต้น" (ทั้งหมดทีเดียว) · "ปรับให้ตรง" รายตัว/หลายตัว — ผ่านปรับสต๊อกกลาง ลงประวัติ แจ้งผลมีปุ่มย้อน
 *   ② แนะนำส่งเติม: อยากให้พอขายกี่วัน → ควรส่ง = ขาย/วัน × วัน − (คลัง + ระหว่างทาง) ไม่เกินที่คลังเรามี → ติ๊กแล้วสร้างใบส่งของ
 *   เทียบอัตโนมัติวันละ 2 รอบ + กระดิ่งเมื่อไม่ตรง = ฝั่ง server (lib/platform-warehouse-reconcile-server · พ่วงตัวจดสต๊อกรายวัน)
 *   ของกลาง: DataTable · ERPModal · ConfirmDialog · useToast · HoverImage · parseImportFile · postAdjust (ปรับสต๊อกกลาง) · 2 ภาษา
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { parseImportFile, type ParsedFile } from "@/lib/import";
import {
  reconcileRows, mismatchCount, refillSuggest, guessFileColumns, fileStockRows, coverDays, REFILL_DEFAULT_DAYS,
  type PlatformSnapshot, type PlatformWhDef, type PlatformWhRow, type ReconcileRow,
} from "@/lib/platform-warehouse";
import { platformWhPost, type ShipmentSeed } from "./platform-wh-shipment-modal";
import { postAdjust } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
type SkuInfo = { name: string | null; color: string | null; image_key: string | null };
type RecRow = ReconcileRow & { name_text: string; image_key: string | null; status_text: string } & Record<string, unknown>;
type RefRow = PlatformWhRow & { name_text: string; rate: number; need: number; can: number; short: number; cover: number | null; have: number } & Record<string, unknown>;

export function PlatformWhReconcile({ def, pname, canEdit, rows, windowDays, onChanged, onCreateShipment }: {
  def: PlatformWhDef; pname: string; canEdit: boolean; rows: PlatformWhRow[]; windowDays: number; onChanged: () => void; onCreateShipment: (seed: ShipmentSeed[]) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [snap, setSnap] = useState<PlatformSnapshot | null>(null);
  const [skus, setSkus] = useState<Record<string, SkuInfo>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(true);
  const [confirm, setConfirm] = useState<{ kind: "opening" | "match"; rows: RecRow[] } | null>(null);
  const [file, setFile] = useState<{ name: string; parsed: ParsedFile; sku: string; qty: string } | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [days, setDays] = useState(() => { if (typeof window === "undefined") return REFILL_DEFAULT_DAYS; const v = Number(window.localStorage.getItem(`platform-wh-refill-days:${def.code}`)); return v > 0 ? v : REFILL_DEFAULT_DAYS; });
  const [showAllRefill, setShowAllRefill] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock/platform-wh?platform=${def.code}&reconcile=1`);
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? t("โหลดไม่สำเร็จ", "Load failed"));
      setSnap(j.snapshot as PlatformSnapshot | null); setSkus(j.skus ?? {});
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Load failed")); }
    finally { setLoading(false); }
  }, [def.code, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { try { window.localStorage.setItem(`platform-wh-refill-days:${def.code}`, String(days)); } catch { /* ไม่มีที่เก็บ */ } }, [days, def.code]);

  const fmt = (iso: string) => new Date(iso).toLocaleString(t("th-TH", "en-GB"), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });
  const infoOf = useMemo(() => {
    const m = new Map<string, SkuInfo>(Object.entries(skus));
    for (const r of rows) m.set(r.sku_id, { name: r.name, color: r.color, image_key: r.image_key });
    return m;
  }, [skus, rows]);

  // ① เทียบยอด
  const rec: RecRow[] = useMemo(() => reconcileRows(rows.map((r) => ({ sku_id: r.sku_id, code: r.code, stock: r.stock })), snap).map((r) => {
    const i = infoOf.get(r.sku_id);
    return { ...r, name_text: [i?.name, i?.color].filter(Boolean).join(" · "), image_key: i?.image_key ?? null,
      status_text: r.diff === null ? t("ไม่รู้ยอด", "Unknown") : r.diff === 0 ? t("ตรง", "Match") : r.diff > 0 ? t(`${pname} มากกว่า`, `${pname} has more`) : t(`${pname} น้อยกว่า`, `${pname} has less`) };
  }), [rows, snap, infoOf, t, pname]);
  const mm = mismatchCount(rec);
  const recShown = useMemo(() => onlyDiff ? rec.filter((r) => r.diff !== null && r.diff !== 0) : rec, [rec, onlyDiff]);

  const fetchApi = async () => {
    setBusy("fetch");
    try { const j = await platformWhPost({ action: "reconcile_fetch", platform: def.code }) as { snapshot: PlatformSnapshot }; setSnap(j.snapshot); await load(); toast.success(t(`ดึงยอดจาก ${pname} แล้ว · ${n0(j.snapshot.rows.length)} SKU`, `Fetched from ${pname} · ${n0(j.snapshot.rows.length)} SKUs`)); if (j.snapshot.errors.length) toast.warning(j.snapshot.errors[0]); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ดึงไม่สำเร็จ", "Fetch failed")); }
    finally { setBusy(null); }
  };
  const onFile = async (f: File) => {
    try {
      const parsed = await parseImportFile(f);
      if (!parsed.rows.length) { toast.error(t("ไฟล์ว่าง หรืออ่านไม่ได้", "The file is empty or unreadable")); return; }
      const g = guessFileColumns(parsed.headers);
      setFile({ name: f.name, parsed, sku: g.sku ?? parsed.headers[0] ?? "", qty: g.qty ?? parsed.headers[1] ?? "" });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("อ่านไฟล์ไม่สำเร็จ", "Couldn't read the file")); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  };
  const fileRows = useMemo(() => file && file.sku && file.qty ? fileStockRows(file.parsed.rows, file.sku, file.qty) : [], [file]);
  const sendFile = async () => {
    if (!file) return;
    setBusy("file");
    try { const j = await platformWhPost({ action: "reconcile_file", platform: def.code, file_name: file.name, rows: fileRows }) as { snapshot: PlatformSnapshot }; setFile(null); await load(); toast.success(t(`นำเข้ายอดจากไฟล์แล้ว · จับคู่ได้ ${n0(j.snapshot.rows.length)} SKU${j.snapshot.missing.length ? ` · ไม่รู้จัก ${n0(j.snapshot.missing.length)} รหัส` : ""}`, `Imported · matched ${n0(j.snapshot.rows.length)} SKUs${j.snapshot.missing.length ? ` · ${n0(j.snapshot.missing.length)} unknown codes` : ""}`)); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("นำเข้าไม่สำเร็จ", "Import failed")); }
    finally { setBusy(null); }
  };
  const applyMatch = async (kind: "opening" | "match", rs: RecRow[]) => {
    const lines = rs.filter((r) => r.platform !== null && r.diff !== 0).map((r) => ({ sku_id: r.sku_id, warehouse: def.stock, mode: "set", qty: r.platform! }));
    if (!lines.length) { setConfirm(null); toast.warning(t("ไม่มีรายการที่ต้องปรับ", "Nothing to adjust")); return; }
    setBusy("apply");
    try {
      const j = await postAdjust({ action: "apply", reason: kind === "opening" ? "opening" : "count", note: kind === "opening" ? `ยอดตั้งต้นคลัง ${pname} จาก ${pname}` : `ปรับให้ตรงกับ ${pname}`, source: `platform-wh:${def.code}`, lines }) as { batch: string | null; applied: number; skipped: { code: string; error: string }[] };
      const msg = t(`${kind === "opening" ? "ตั้งยอดตั้งต้น" : "ปรับให้ตรง"} ${n0(j.applied)} รายการ${j.skipped.length ? ` · ข้าม ${j.skipped.length}` : ""}`, `${kind === "opening" ? "Opening stock set" : "Matched"}: ${n0(j.applied)}${j.skipped.length ? ` · skipped ${j.skipped.length}` : ""}`);
      if (j.batch) toast.undo(msg, async () => { await postAdjust({ action: "undo", batch: j.batch }); onChanged(); });
      else toast.success(msg);
      setConfirm(null); setResetKey((k) => k + 1); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ปรับไม่สำเร็จ", "Adjust failed")); }
    finally { setBusy(null); }
  };

  const recCols: ColumnDef<RecRow>[] = useMemo(() => [
    { id: "code", accessorKey: "code", header: t("สินค้า", "Product"), cell: ({ row: { original: r } }) => (
      <div className="flex items-center gap-2"><HoverImage url={r2ImageUrl(r.image_key, 120)} size={30} />
        <div className="min-w-0"><div className="font-mono text-xs font-medium">{r.code}</div><div className="truncate text-xs text-slate-500">{r.name_text}</div></div></div>) },
    { id: "ours", accessorKey: "ours", header: t("ในระบบ", "In ERP"), meta: { summary: "sum" }, cell: ({ getValue }) => <span className="tabular-nums">{n0(Number(getValue()) || 0)}</span> },
    { id: "platform", accessorKey: "platform", header: t(`ที่ ${pname}`, `At ${pname}`), meta: { summary: "sum" }, cell: ({ getValue }) => { const v = getValue() as number | null; return v === null ? <span className="text-slate-300">–</span> : <span className="tabular-nums">{n0(v)}</span>; } },
    { id: "diff", accessorKey: "diff", header: t("ต่าง", "Diff"), meta: { help: t(`ยอดที่ ${pname} − ในระบบ`, `${pname} − ERP`) }, cell: ({ getValue }) => { const v = getValue() as number | null; return v === null ? <span className="text-slate-300">–</span> : v === 0 ? <span className="text-xs text-emerald-700">{t("ตรง", "Match")}</span> : <span className={`tabular-nums font-medium ${v < 0 ? "text-rose-600" : "text-amber-700"}`}>{v > 0 ? "+" : ""}{n0(v)}</span>; } },
  ], [t, pname]);
  const recBulk: BulkAction<RecRow>[] = canEdit && snap ? [{ label: t("ปรับให้ตรง", "Match to platform"), onClick: (rs) => setConfirm({ kind: "match", rows: rs }) }] : [];
  const recRowAct: RowAction<RecRow>[] = canEdit && snap ? [{ label: t("ปรับให้ตรง", "Match to platform"), icon: <Icon value="i:arrows-exchange" />, onClick: (r) => setConfirm({ kind: "match", rows: [r] }) }] : [];

  // ② แนะนำส่งเติม
  const ref: RefRow[] = useMemo(() => rows.map((r) => {
    const s = refillSuggest(r, days, windowDays);
    return { ...r, ...s, name_text: [r.name, r.color].filter(Boolean).join(" · "), cover: coverDays(r, windowDays), have: r.stock + r.transit };
  }).filter((r) => showAllRefill ? r.sold > 0 : r.need > 0).sort((a, b) => b.need - a.need), [rows, days, windowDays, showAllRefill]);
  const refCols: ColumnDef<RefRow>[] = useMemo(() => [
    { id: "code", accessorKey: "code", header: t("สินค้า", "Product"), cell: ({ row: { original: r } }) => (
      <div className="flex items-center gap-2"><HoverImage url={r2ImageUrl(r.image_key, 120)} size={30} />
        <div className="min-w-0"><div className="font-mono text-xs font-medium">{r.code}</div><div className="truncate text-xs text-slate-500">{r.name_text}</div></div></div>) },
    { id: "rate", accessorKey: "rate", header: t("ขาย/วัน", "Sold/day"), cell: ({ getValue }) => <span className="tabular-nums">{(Number(getValue()) || 0).toFixed(1)}</span> },
    { id: "have", accessorKey: "have", header: t("คลัง + ระหว่างทาง", "Stock + transit"), cell: ({ getValue }) => <span className="tabular-nums">{n0(Number(getValue()) || 0)}</span> },
    { id: "cover", accessorKey: "cover", header: t("พอขาย", "Days left"), cell: ({ getValue }) => { const v = getValue() as number | null; return v === null ? <span className="text-slate-300">–</span> : <span className={`tabular-nums ${v < days ? "text-amber-700" : ""}`}>{t(`${n0(v)} วัน`, `${n0(v)} d`)}</span>; } },
    { id: "need", accessorKey: "need", header: t("ควรส่ง", "Suggested"), meta: { summary: "sum" }, cell: ({ getValue }) => <span className="tabular-nums font-medium">{n0(Number(getValue()) || 0)}</span> },
    { id: "online", accessorKey: "online", header: t("คลังเรามี", "We have"), cell: ({ row: { original: r } }) => <span className={`tabular-nums ${r.short > 0 ? "font-medium text-amber-700" : "text-slate-600"}`}>{n0(r.online)}{r.short > 0 && <span className="ml-1 text-[11px]">{t(`(ขาด ${n0(r.short)})`, `(short ${n0(r.short)})`)}</span>}</span> },
  ], [t, days]);
  const seedOf = (rs: RefRow[]): ShipmentSeed[] => rs.filter((r) => r.need > 0).map((r) => ({ sku_id: r.sku_id, code: r.code, name: r.name, color: r.color, image_key: r.image_key, qty: r.can > 0 ? r.can : r.need }));
  const refBulk: BulkAction<RefRow>[] = canEdit ? [{ label: t("สร้างใบส่งของ", "Create shipment"), onClick: (rs) => onCreateShipment(seedOf(rs)) }] : [];

  const srcText = snap ? (snap.source === "api" ? t(`ดึงจาก ${pname} ${fmt(snap.at)}`, `From ${pname} ${fmt(snap.at)}`) : t(`ไฟล์ ${snap.file_name ?? ""} ${fmt(snap.at)}`, `File ${snap.file_name ?? ""} ${fmt(snap.at)}`)) : t("ยังไม่เคยดึงยอด", "Not fetched yet");
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="text-sm font-semibold text-slate-800">{t(`เทียบยอดกับ ${pname}`, `Compare with ${pname}`)}</div>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{srcText}</span>
          {snap && <span className={`rounded-full px-2 py-0.5 text-[11px] ${mm ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{mm ? t(`ไม่ตรง ${n0(mm)} รายการ`, `${n0(mm)} mismatched`) : t("ตรงทั้งหมด", "All match")}</span>}
          <div className="flex-1" />
          {canEdit && def.code === "shopee" && <button type="button" disabled={!!busy} onClick={() => void fetchApi()} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50 disabled:opacity-50"><Icon value="i:refresh" />{busy === "fetch" ? t("กำลังดึง… (ไม่เกิน 1 นาที)", "Fetching… (up to 1 min)") : t(`ดึงยอดจาก ${pname}`, `Fetch from ${pname}`)}</button>}
          {canEdit && <button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50 disabled:opacity-50"><Icon value="i:upload" />{t("อัปโหลดไฟล์ Seller Center", "Upload Seller Center file")}</button>}
          {canEdit && snap && <button type="button" disabled={!!busy} onClick={() => setConfirm({ kind: "opening", rows: rec })} className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{t(`ใช้ยอด ${pname} เป็นยอดตั้งต้น`, `Use ${pname} as opening stock`)}</button>}
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
        </div>
        {snap && (snap.missing.length > 0 || snap.errors.length > 0) && (
          <div className="mb-2 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {snap.errors.length > 0 && <div>{t("ดึงไม่ครบ:", "Incomplete:")} {snap.errors.slice(0, 3).join(" · ")}</div>}
            {snap.missing.length > 0 && <div>{snap.source === "api" ? t(`หาในร้าน ${pname} ไม่เจอ ${n0(snap.missing.length)} SKU:`, `Not found in the ${pname} shop: ${n0(snap.missing.length)} SKUs:`) : t(`รหัสในไฟล์ที่ระบบไม่รู้จัก ${n0(snap.missing.length)} รหัส:`, `Unknown codes in the file: ${n0(snap.missing.length)}:`)} {snap.missing.slice(0, 10).join(" · ")}{snap.missing.length > 10 ? " …" : ""}</div>}
          </div>
        )}
        <div className="mb-2 flex gap-1.5">
          <button type="button" onClick={() => setOnlyDiff(true)} className={`h-7 rounded-full border px-3 text-xs ${onlyDiff ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600"}`}>{t("เฉพาะที่ไม่ตรง", "Mismatched only")}</button>
          <button type="button" onClick={() => setOnlyDiff(false)} className={`h-7 rounded-full border px-3 text-xs ${!onlyDiff ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600"}`}>{t("ทั้งหมด", "All")}</button>
        </div>
        <DataTable<RecRow> data={recShown} columns={recCols} loading={loading} error={error ?? undefined} onRetry={() => void load()}
          emptyMessage={!snap ? t(`กด "ดึงยอดจาก ${pname}" หรืออัปโหลดไฟล์ เพื่อเริ่มเทียบ`, `Press "Fetch from ${pname}" or upload a file to start`) : onlyDiff ? t("ตรงทุกรายการ", "Everything matches") : t("ไม่มีรายการ", "Nothing here")}
          searchPlaceholder={t("ค้นรหัส SKU / ชื่อ", "Search SKU / name")} searchableKeys={["code", "name_text"]}
          selectable={canEdit && !!snap} selectionResetKey={resetKey} bulkActions={recBulk} rowActions={recRowAct} bulkUnit="SKU" bulkRowLabel={(r) => r.code}
          tableId={`platform-wh-reconcile-${def.code}`} exportFilename={`platform-wh-reconcile-${def.code}`} pageSize={30}
          enableCards cardConfig={{ primary: "code", subtitle: "status_text", metrics: ["ours", "platform", "diff"] }} />
        <p className="mt-1 text-[11px] text-slate-400">{t(`ระบบดึงเทียบเองวันละ 2 รอบ (06:00 / 18:00) — ถ้าเปิดตัดอัตโนมัติแล้วยอดไม่ตรง จะเด้งเตือนที่กระดิ่ง วันละครั้ง`, `Compared automatically twice a day (06:00 / 18:00) — with auto-deduct on, mismatches ring the bell once a day`)}</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="text-sm font-semibold text-slate-800">{t(`แนะนำส่งเติมคลัง ${pname}`, `Refill suggestions for ${pname}`)}</div>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">{t("อยากให้พอขาย", "Cover")}
            <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.max(1, Math.min(365, Math.round(Number(e.target.value) || REFILL_DEFAULT_DAYS))))} className="h-8 w-16 rounded-lg border border-slate-300 px-2 text-sm tabular-nums" />{t("วัน", "days")}</label>
          <span className="text-[11px] text-slate-400">{t(`ขาย/วัน = ยอดที่ ${pname} ส่งให้ ${windowDays} วัน ÷ ${windowDays}`, `Sold/day = ${pname}-shipped in ${windowDays} days ÷ ${windowDays}`)}</span>
          <div className="flex-1" />
          <button type="button" onClick={() => setShowAllRefill((v) => !v)} className="h-7 rounded-full border border-slate-200 px-3 text-xs text-slate-600">{showAllRefill ? t("เฉพาะที่ควรส่ง", "Only to send") : t("ดูทุกตัวที่มียอดขาย", "All with sales")}</button>
        </div>
        <DataTable<RefRow> data={ref} columns={refCols}
          emptyMessage={t(`ยังไม่มีตัวที่ต้องเติม — ตัวที่มียอดขายผ่าน ${pname} ส่งเอง และของในคลังพอขายไม่ถึง ${days} วัน จะขึ้นที่นี่`, `Nothing to refill — products ${pname} ships that won't last ${days} days show up here`)}
          searchPlaceholder={t("ค้นรหัส SKU / ชื่อ", "Search SKU / name")} searchableKeys={["code", "name_text"]}
          selectable={canEdit} selectionResetKey={resetKey} bulkActions={refBulk} bulkUnit="SKU" bulkRowLabel={(r) => r.code}
          tableId={`platform-wh-refill-${def.code}`} exportFilename={`platform-wh-refill-${def.code}`} pageSize={30}
          enableCards cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["need", "cover", "online"] }} />
        <p className="mt-1 text-[11px] text-slate-400">{t("ติ๊กแล้วกด \"สร้างใบส่งของ\" = จำนวนเท่าที่คลังเรามี (ไม่พอ = ใส่จำนวนที่ควรส่ง แก้ได้ในใบร่าง)", "Tick and \"Create shipment\" = qty we can send (if short, the suggested qty — editable in the draft)")}</p>
      </section>

      <ERPModal open={!!file} onClose={() => busy !== "file" && setFile(null)} size="md" title={t("นำเข้ายอดจากไฟล์ Seller Center", "Import Seller Center file")} description={file?.name}
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setFile(null)} disabled={busy === "file"} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void sendFile()} disabled={busy === "file" || !fileRows.length} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy === "file" ? t("กำลังนำเข้า…", "Importing…") : t(`นำเข้า ${n0(fileRows.length)} รหัส`, `Import ${n0(fileRows.length)} codes`)}</button>
        </div>}>
        {file && <div className="space-y-3 text-sm">
          <p className="text-xs text-slate-500">{t(`เลือกคอลัมน์รหัส SKU และคอลัมน์จำนวนที่อยู่คลัง ${pname} (ระบบเดาให้แล้ว) · ยังไม่ปรับสต๊อก — แค่เอามาเทียบ`, `Pick the SKU column and the ${pname} warehouse qty column (pre-guessed) · nothing is adjusted yet — it's just for comparing`)}</p>
          {(["sku", "qty"] as const).map((k) => (
            <label key={k} className="block"><span className="mb-1 block text-xs font-medium text-slate-600">{k === "sku" ? t("คอลัมน์รหัส SKU", "SKU column") : t("คอลัมน์จำนวน", "Qty column")}</span>
              <select value={file[k]} onChange={(e) => setFile({ ...file, [k]: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm">
                {file.parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
              </select></label>
          ))}
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t("ตัวอย่าง:", "Preview:")} {fileRows.slice(0, 5).map((r) => `${r.code} = ${n0(r.qty)}`).join(" · ") || t("ไม่พบแถวที่ใช้ได้", "No usable rows")}</div>
        </div>}
      </ERPModal>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={busy === "apply"} onConfirm={() => confirm && void applyMatch(confirm.kind, confirm.rows)}
        title={confirm?.kind === "opening" ? t(`ใช้ยอด ${pname} เป็นยอดตั้งต้น?`, `Use ${pname} as opening stock?`) : t(`ปรับยอดให้ตรงกับ ${pname}?`, `Match stock to ${pname}?`)}
        confirmText={confirm?.kind === "opening" ? t("ตั้งยอดตั้งต้น", "Set opening stock") : t("ปรับให้ตรง", "Match")}
        message={confirm ? t(`ตั้งยอดคลัง ${pname} ในระบบ = ยอดที่ ${pname} บอก ${n0(confirm.rows.filter((r) => r.platform !== null && r.diff !== 0).length)} รายการ (ตัวที่ตรงอยู่แล้ว/ไม่รู้ยอด ข้าม) · ลงประวัติปรับสต๊อก · ย้อนได้จากแจ้งผลมุมจอ หรือแท็บ ปรับ/นำเข้า`, `Set ${n0(confirm.rows.filter((r) => r.platform !== null && r.diff !== 0).length)} ${pname} warehouse items to what ${pname} reports (matching/unknown skipped) · logged · undo from the toast or the Adjust/Import tab`) : ""} />
    </div>
  );
}
