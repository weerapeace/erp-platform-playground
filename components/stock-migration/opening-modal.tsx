"use client";

/**
 * ป๊อป "ตั้งสต๊อกกลาง" (ตั้งค่า › ย้ายระบบ ขั้น 2)
 *   ยอดที่เสนอ = ยอดบนร้านต้นทาง + ยอดรอส่ง (ร้านโชว์แค่ยอดพร้อมขาย) · ร้านอื่นบอกไม่ตรง = ป้าย "ไม่ตรงกัน" ให้เลือกเอง
 *   ⚠️ ไม่ใช้ค่ามากสุดอัตโนมัติ — กดตัวเลขของร้านไหนก็ได้เพื่อใช้ยอดร้านนั้น หรือพิมพ์เอง · เว้นว่าง = ไม่ตั้ง
 *   บันทึก = ลงคลังออนไลน์ (WH-ONLINE) ผ่าน ledger กลาง เหตุผล "ยอดตั้งต้น" · ย้อนทีละชุดได้ (ปุ่มย้อนในแจ้งผล + หน้าย้ายระบบ) · ไม่ส่งอะไรขึ้นร้าน
 * + 2026-12-16 (เจ้าของเลือกรอบ 2 ข้อ 2, 3, 5):
 *   ข้อ 2 อัปไฟล์ Zort/BigSeller → เติมยอดให้ตัวที่ร้านต้นทางไม่มี (อ่านไฟล์ในเครื่อง · จับคู่รหัสที่ server ตัวเดียวกับหน้าเทียบยอด)
 *   ข้อ 3 ตัวที่มียอดในระบบแล้ว = ค่าเริ่มไม่ทับ (server เช็กซ้ำ) · ข้อ 5 สวิตช์ "ตั้งใหม่ทั้งหมด" ทับได้ ต้องพิมพ์ยืนยัน
 * ของกลาง: ERPModal · DataTable · ConfirmDialog · useToast (undo) · useT · parseImportFile
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DataTable } from "@/components/data-table";
import { LoadingState, ErrorState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { parseImportFile } from "@/lib/import";
import { STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { OPENING_BIG_GAP, OPENING_IGNORE_SHOPS, openingAlreadySet, openingDefault, type OpeningRow } from "@/lib/stock-migration";

type Row = OpeningRow & Record<string, unknown> & { set_text: string };
type Filter = "suspect" | "big" | "conflict" | "set" | "file" | "all";
const n0 = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("th-TH"));
const guess = (headers: string[], re: RegExp) => headers.find((h) => re.test(h.trim())) ?? "";

async function post(body: Record<string, unknown>) {
  const r = await apiFetch("/api/stock-migration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ");
  return j;
}

export function OpeningModal({ brandId, brandName, source, shops, toolLabel, canApply, onClose, onDone }: {
  brandId: string; brandName: string; source: StockShop; shops: StockShop[]; toolLabel: string; canApply: boolean; onClose: () => void; onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<OpeningRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [val, setVal] = useState<Record<string, number | null>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [overwrite, setOverwrite] = useState(false);
  const [fileInfo, setFileInfo] = useState<{ name: string; codes: number; matched: number; no_sku: number; other_brand: number; added: number } | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const fillDefaults = (list: OpeningRow[], ow: boolean) => setVal(Object.fromEntries(list.map((r) => [r.sku_id, openingDefault(r, ow)])));
  const pickFilter = (list: OpeningRow[]) => {
    if (list.some((r) => r.suspect)) setFilter("suspect"); else if (list.some((r) => r.gap > OPENING_BIG_GAP)) setFilter("big"); else if (list.some((r) => r.conflict)) setFilter("conflict"); else setFilter("all");
  };

  useEffect(() => {
    setRows(null); setErr(null); setFileInfo(null);
    apiFetch(`/api/stock-migration?opening=1&brand=${brandId}&source=${source}`).then((r) => r.json()).then((j) => {
      if (j.error) throw new Error(j.error);
      const list = (j.rows ?? []) as OpeningRow[];
      setRows(list); fillDefaults(list, false); pickFilter(list);
    }).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")));
  }, [brandId, source, t]);

  // ข้อ 2: อัปไฟล์ Zort/BigSeller เติมตัวที่ร้านต้นทางไม่มี
  const onFile = async (f: File) => {
    setFileBusy(true);
    try {
      const p = await parseImportFile(f, { detectHeader: true });
      const codeCol = guess(p.headers, /^(sku|seller ?sku|รหัส|รหัสสินค้า|รหัส sku|product ?code|code|merchant ?sku)$/i) || guess(p.headers, /sku|รหัส/i);
      const qtyCol = guess(p.headers, /^(พร้อมขาย|available|available ?stock|คงเหลือ|stock|qty|quantity|จำนวน|ยอด)$/i) || guess(p.headers, /พร้อมขาย|available|คงเหลือ|stock/i);
      if (!codeCol || !qtyCol) throw new Error(t("หาคอลัมน์รหัสสินค้า / ยอดพร้อมขายในไฟล์ไม่เจอ — ใช้ไฟล์ Export สต๊อกจากโปรแกรมเดิม", "Couldn't find the product code / available stock columns — use the stock export file from the old app"));
      const data = p.rows.map((r) => { const raw = String(r[qtyCol] ?? "").replace(/,/g, "").trim(); return { code: String(r[codeCol] ?? "").trim(), qty: raw === "" ? NaN : Number(raw) }; }).filter((r) => r.code && Number.isFinite(r.qty));
      if (!data.length) throw new Error(t("ไฟล์ไม่มีรหัส + ยอด", "The file has no code + quantity rows"));
      const j = await post({ action: "opening_file", brand_id: brandId, source, rows: data }) as { rows: OpeningRow[]; file: { codes: number; matched: number; no_sku: number; other_brand: number } };
      const before = new Set((rows ?? []).map((r) => r.sku_id));
      const filled = j.rows.filter((r) => r.from === "file").length;
      setRows(j.rows); fillDefaults(j.rows, overwrite); setDirty(false);
      setFileInfo({ name: f.name, ...j.file, added: j.rows.filter((r) => !before.has(r.sku_id)).length });
      setFilter(filled ? "file" : "all");
      toast.success(t(`เติมจากไฟล์ ${n0(filled)} รายการ`, `Filled ${n0(filled)} items from the file`));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("อ่านไฟล์ไม่สำเร็จ", "Couldn't read the file")); }
    finally { setFileBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const toggleOverwrite = (on: boolean) => { setOverwrite(on); if (rows) fillDefaults(rows, on); setDirty(true); };
  const pick = (id: string, v: number | null) => { setVal((m) => ({ ...m, [id]: v })); setDirty(true); };
  const match = (r: OpeningRow, f: Filter) => f === "all" || (f === "suspect" ? r.suspect : f === "big" ? r.gap > OPENING_BIG_GAP : f === "conflict" ? r.conflict : f === "set" ? openingAlreadySet(r) : r.from === "file");
  const shown: Row[] = useMemo(() => (rows ?? []).filter((r) => match(r, filter)).map((r) => ({ ...r, set_text: String(val[r.sku_id] ?? "") })), [rows, filter, val]);
  const toSet = useMemo(() => (rows ?? []).filter((r) => val[r.sku_id] != null && (overwrite || !openingAlreadySet(r))).map((r) => ({ sku_id: r.sku_id, qty: val[r.sku_id] as number })), [rows, val, overwrite]);
  const count = (f: Filter) => (rows ?? []).filter((r) => match(r, f)).length;
  const hasFile = (rows ?? []).some((r) => r.file_qty != null);

  const cols: ColumnDef<Row>[] = useMemo(() => {
    const numBtn = (row: OpeningRow, v: number, title: string) => {
      const total = Math.max(0, v) + Math.max(0, row.pending);
      const on = val[row.sku_id] === total;
      const locked = !canApply || (!overwrite && openingAlreadySet(row));
      return (
        <button type="button" disabled={locked} onClick={() => pick(row.sku_id, total)} title={title}
          className={`rounded px-2 py-0.5 tabular-nums disabled:cursor-default ${on ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300" : "hover:bg-slate-100"}`}>{n0(v)}</button>
      );
    };
    return [
      { accessorKey: "sku_code", header: "SKU", cell: ({ row }) => (
        <span className="font-mono text-xs">{row.original.sku_code ?? "–"}
          {openingAlreadySet(row.original) && <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-800" title={t("มียอดในระบบแล้ว — ไม่ทับ เว้นเปิด \"ตั้งใหม่ทั้งหมด\"", "Already has stock — not overwritten unless \"Reset all\" is on")}>{t("มียอดแล้ว", "Already set")}</span>}
          {row.original.from === "file" && <span className="ml-1.5 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] text-teal-800">{t(`จาก ${toolLabel}`, `From ${toolLabel}`)}</span>}
          {row.original.conflict && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">{t("ไม่ตรงกัน", "Mismatch")}</span>}
          {row.original.suspect && <span className="ml-1.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] text-violet-800" title={t("ยอดบนร้าน 90–100 อาจเป็นยอดลอย/ยอดสมมติ ไม่ได้นับจริง — ค่าเริ่มไม่ตั้ง", "Shop stock 90–100 may be a placeholder, not a real count — not set by default")}>{t("สงสัยยอดลอย", "Placeholder?")}</span>}
        </span>
      ) },
      { accessorKey: "current", header: t("ในระบบตอนนี้", "In ERP now"), cell: ({ row }) => n0(row.original.current) },
      ...shops.map((s): ColumnDef<Row> => ({
        id: `shop_${s}`, header: `${STOCK_SHOP_LABEL[s]}${s === source ? " ★" : OPENING_IGNORE_SHOPS.includes(s) ? t(" (ไม่นับ)", " (not counted)") : ""}`,
        cell: ({ row }) => {
          const v = row.original.shops[s];
          if (v == null) return <span className="text-slate-300">–</span>;
          return numBtn(row.original, v, t(`ใช้ยอด ${STOCK_SHOP_LABEL[s]} (${v} + รอส่ง ${row.original.pending})`, `Use ${STOCK_SHOP_LABEL[s]} (${v} + to ship ${row.original.pending})`));
        },
      })),
      ...(hasFile ? [{
        id: "file", header: t(`ไฟล์ ${toolLabel}`, `${toolLabel} file`),
        cell: ({ row }: { row: { original: Row } }) => row.original.file_qty == null ? <span className="text-slate-300">–</span>
          : numBtn(row.original, row.original.file_qty, t(`ใช้ยอดไฟล์ ${toolLabel} (${row.original.file_qty} + รอส่ง ${row.original.pending})`, `Use the ${toolLabel} file (${row.original.file_qty} + to ship ${row.original.pending})`)),
      } as ColumnDef<Row>] : []),
      { accessorKey: "pending", header: t("รอส่ง", "To ship"), cell: ({ row }) => n0(row.original.pending) },
      { accessorKey: "gap", header: t("ต่างมากสุด", "Max gap"), cell: ({ row }) => row.original.gap ? <span className={row.original.gap > OPENING_BIG_GAP ? "font-semibold text-amber-700" : "text-slate-500"}>{n0(row.original.gap)}</span> : <span className="text-slate-300">0</span> },
      {
        id: "set", header: t("ตั้งเป็น", "Set to"),
        cell: ({ row }) => {
          const locked = !canApply || (!overwrite && openingAlreadySet(row.original));
          return (
            <input type="number" min={0} inputMode="numeric" disabled={locked} value={locked && !overwrite && openingAlreadySet(row.original) ? "" : val[row.original.sku_id] ?? ""}
              placeholder={!overwrite && openingAlreadySet(row.original) ? t("ไม่ทับ", "Keep") : t("ไม่ตั้ง", "Skip")}
              onChange={(e) => { const x = e.target.value.trim(); const n = Math.floor(Number(x)); pick(row.original.sku_id, x === "" || !Number.isFinite(n) || n < 0 ? null : n); }}
              className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums disabled:bg-slate-50" />
          );
        },
      },
    ];
  }, [shops, source, val, canApply, overwrite, hasFile, toolLabel, t]);

  const apply = async () => {
    setBusy(true);
    try {
      const j = await post({ action: "opening_apply", brand_id: brandId, source, rows: toSet, overwrite, confirm_text: overwrite ? t("ตั้งใหม่ทั้งหมด", "RESET ALL") : undefined });
      const msg = t(`ตั้งสต๊อกกลางแล้ว ${n0(j.applied)} รายการ${j.kept ? ` · ไม่ทับ ${n0(j.kept)}` : ""}${j.skipped?.length ? ` · ข้าม ${j.skipped.length}` : ""}`, `Opening stock set for ${n0(j.applied)} items${j.kept ? ` · kept ${n0(j.kept)}` : ""}${j.skipped?.length ? ` · skipped ${j.skipped.length}` : ""}`);
      toast.undo(msg, async () => {
        try { await post({ action: "opening_undo", brand_id: brandId }); toast.success(t("ย้อนยอดชุดนี้แล้ว", "This batch was undone")); onDone(); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Couldn't undo")); }
      });
      setDirty(false); setAsk(false); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };

  const chip = (f: Filter, label: string, on: string) => (
    <button type="button" onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 ${filter === f ? on : "bg-slate-100 text-slate-600"}`}>{label}</button>
  );

  return (
    <ERPModal open onClose={onClose} size="xl" hasUnsavedChanges={dirty} storageKey="stock-migration-opening"
      title={t(`ตั้งสต๊อกกลาง · ${brandName}`, `Set opening stock · ${brandName}`)}
      description={t(`ต้นทาง ${STOCK_SHOP_LABEL[source]} ★ · ทุกแถวตั้งตามต้นทาง (+ รอส่ง) ไว้แล้ว ตรวจเฉพาะแถวที่ต่างมาก · กดตัวเลขร้านอื่นเพื่อใช้ยอดนั้นแทน`, `Source ${STOCK_SHOP_LABEL[source]} ★ · every row already uses the source (+ to ship); just review the big gaps · tap another shop's number to use it instead`)}
      footer={canApply ? (
        <div className="flex w-full flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{t(`จะตั้ง ${n0(toSet.length)} รายการ · ย้อนทีละชุดได้ · ไม่ส่งขึ้นร้าน`, `Will set ${n0(toSet.length)} items · undo per batch · nothing is sent to shops`)}</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={!toSet.length} onClick={() => setAsk(true)} className={`rounded-lg px-3 py-1.5 text-sm text-white disabled:opacity-40 ${overwrite ? "bg-rose-600" : "bg-emerald-600"}`}>{overwrite ? t("ตั้งใหม่ทั้งหมด", "Reset all") : t("ตั้งเป็นยอดตั้งต้น", "Set as opening stock")}</button>
        </div>
      ) : undefined}>
      {err ? <ErrorState title={err} /> : !rows ? <LoadingState /> : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <button type="button" disabled={fileBusy} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50 disabled:opacity-40">
              <Icon value="i:upload" /> {fileBusy ? t("กำลังอ่าน…", "Reading…") : t(`อัปไฟล์ ${toolLabel} เติมตัวที่ ${STOCK_SHOP_LABEL[source]} ไม่มี`, `Upload a ${toolLabel} file to fill items ${STOCK_SHOP_LABEL[source]} doesn't have`)}
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); }} />
            {fileInfo && <span className="text-xs text-slate-600">{t(`${fileInfo.name} · จับคู่ได้ ${n0(fileInfo.matched)}/${n0(fileInfo.codes)} รหัส · เพิ่มแถวใหม่ ${n0(fileInfo.added)}${fileInfo.no_sku ? ` · ไม่เจอ SKU ${n0(fileInfo.no_sku)}` : ""}${fileInfo.other_brand ? ` · แบรนด์อื่น ${n0(fileInfo.other_brand)} (ข้าม)` : ""}`, `${fileInfo.name} · matched ${n0(fileInfo.matched)}/${n0(fileInfo.codes)} codes · ${n0(fileInfo.added)} new rows${fileInfo.no_sku ? ` · ${n0(fileInfo.no_sku)} without SKU` : ""}${fileInfo.other_brand ? ` · ${n0(fileInfo.other_brand)} other brand (skipped)` : ""}`)}</span>}
            <span className="flex-1" />
            {canApply && (
              <label className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs ${overwrite ? "bg-rose-50 text-rose-800 ring-1 ring-rose-200" : "text-slate-600"}`}>
                <input type="checkbox" checked={overwrite} onChange={(e) => toggleOverwrite(e.target.checked)} />
                {t("ตั้งใหม่ทั้งหมด (ทับตัวที่มียอดแล้ว)", "Reset all (overwrite items that already have stock)")}
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {count("suspect") > 0 && chip("suspect", t(`สงสัยยอดลอย ${n0(count("suspect"))}`, `Looks like placeholder ${n0(count("suspect"))}`), "bg-violet-100 text-violet-900")}
            {chip("big", t(`ต่างเกิน ${OPENING_BIG_GAP} ชิ้น ${n0(count("big"))}`, `Off by more than ${OPENING_BIG_GAP} ${n0(count("big"))}`), "bg-rose-100 text-rose-900")}
            {chip("conflict", t(`ไม่ตรงกัน ${n0(count("conflict"))}`, `Mismatched ${n0(count("conflict"))}`), "bg-amber-100 text-amber-900")}
            {count("set") > 0 && chip("set", t(`มียอดแล้ว ${n0(count("set"))}`, `Already set ${n0(count("set"))}`), "bg-sky-100 text-sky-900")}
            {count("file") > 0 && chip("file", t(`จาก ${toolLabel} ${n0(count("file"))}`, `From ${toolLabel} ${n0(count("file"))}`), "bg-teal-100 text-teal-900")}
            {chip("all", t(`ทั้งหมด ${n0(rows.length)}`, `All ${n0(rows.length)}`), "bg-slate-800 text-white")}
          </div>
          <DataTable<Row> data={shown} columns={cols} tableId="stock-migration-opening" pageSize={50} searchPlaceholder={t("ค้นรหัส", "Search code")} searchableKeys={["sku_code"]}
            emptyMessage={t("ไม่มีรายการ", "No items")} exportFilename={`opening-${source}`} exportEntityType="stock_migration_opening"
            enableCards cardConfig={{ primary: "sku_code", metrics: ["current", "pending", "set_text"] }} />
        </div>
      )}
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={apply} loading={busy} variant={overwrite ? "danger" : "default"}
        requireTyped={overwrite ? t("ตั้งใหม่ทั้งหมด", "RESET ALL") : toSet.length > 50 ? t("ยืนยัน", "CONFIRM") : undefined}
        title={overwrite ? t(`ตั้งใหม่ทั้งหมด ${n0(toSet.length)} รายการ?`, `Reset ${n0(toSet.length)} items?`) : t(`ตั้งยอดตั้งต้น ${n0(toSet.length)} รายการ?`, `Set opening stock for ${n0(toSet.length)} items?`)}
        message={overwrite
          ? t(`ทับยอดในคลังออนไลน์ รวมตัวที่มียอดอยู่แล้ว ${n0(count("set"))} รายการ · ลงประวัติ · ย้อนทั้งชุดได้ (ปุ่มย้อนในแจ้งผล หรือหน้าย้ายระบบ) · ไม่ส่งอะไรขึ้นร้าน`, `Overwrites online warehouse stock, including ${n0(count("set"))} items that already have stock · logged · undo as a batch (undo in the notice or on the migration page) · nothing is sent to shops`)
          : t("ตั้งยอดคลังออนไลน์ตามตาราง (เหตุผล: ยอดตั้งต้น) · ตัวที่มียอดแล้วไม่ทับ · ลงประวัติ · ย้อนทั้งชุดได้ · ไม่ส่งอะไรขึ้นร้าน", "Sets online warehouse stock as in the table (reason: opening stock) · items that already have stock are kept · logged · undo as a batch · nothing is sent to shops")} />
    </ERPModal>
  );
}
