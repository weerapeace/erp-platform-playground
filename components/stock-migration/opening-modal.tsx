"use client";

/**
 * ป๊อป "ตั้งสต๊อกกลาง" (ตั้งค่า › ย้ายระบบ ขั้น 2)
 *   ยอดที่เสนอ = ยอดบนร้านต้นทาง + ยอดรอส่ง (ร้านโชว์แค่ยอดพร้อมขาย) · ร้านอื่นบอกไม่ตรง = ป้าย "ไม่ตรงกัน" ให้เลือกเอง
 *   ⚠️ ไม่ใช้ค่ามากสุดอัตโนมัติ — กดตัวเลขของร้านไหนก็ได้เพื่อใช้ยอดร้านนั้น หรือพิมพ์เอง · เว้นว่าง = ไม่ตั้ง
 *   บันทึก = ลงคลังออนไลน์ (WH-ONLINE) ผ่าน ledger กลาง เหตุผล "ยอดตั้งต้น" · ย้อนทั้งชุดได้ในหน้าย้ายระบบ · ไม่ส่งอะไรขึ้นร้าน
 * ของกลาง: ERPModal · DataTable · ConfirmDialog · useToast · useT
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DataTable } from "@/components/data-table";
import { LoadingState, ErrorState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { OPENING_BIG_GAP, OPENING_IGNORE_SHOPS, type OpeningRow } from "@/lib/stock-migration";

type Row = OpeningRow & Record<string, unknown> & { set_text: string };
const n0 = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("th-TH"));

export function OpeningModal({ brandId, brandName, source, shops, canApply, onClose, onDone }: {
  brandId: string; brandName: string; source: StockShop; shops: StockShop[]; canApply: boolean; onClose: () => void; onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<OpeningRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [val, setVal] = useState<Record<string, number | null>>({});
  const [filter, setFilter] = useState<"suspect" | "big" | "conflict" | "all">("all");
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setRows(null); setErr(null);
    apiFetch(`/api/stock-migration?opening=1&brand=${brandId}&source=${source}`).then((r) => r.json()).then((j) => {
      if (j.error) throw new Error(j.error);
      const list = (j.rows ?? []) as OpeningRow[];
      setRows(list);
      setVal(Object.fromEntries(list.map((r) => [r.sku_id, r.suspect ? null : r.proposed])));
      if (list.some((r) => r.suspect)) setFilter("suspect"); else if (list.some((r) => r.gap > OPENING_BIG_GAP)) setFilter("big"); else if (list.some((r) => r.conflict)) setFilter("conflict");
    }).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")));
  }, [brandId, source, t]);

  const pick = (id: string, v: number | null) => { setVal((m) => ({ ...m, [id]: v })); setDirty(true); };
  const shown: Row[] = useMemo(() => (rows ?? []).filter((r) => filter === "all" || (filter === "suspect" ? r.suspect : filter === "big" ? r.gap > OPENING_BIG_GAP : r.conflict)).map((r) => ({ ...r, set_text: String(val[r.sku_id] ?? "") })), [rows, filter, val]);
  const toSet = useMemo(() => (rows ?? []).filter((r) => val[r.sku_id] != null).map((r) => ({ sku_id: r.sku_id, qty: val[r.sku_id] as number })), [rows, val]);
  const conflicts = (rows ?? []).filter((r) => r.conflict).length;
  const big = (rows ?? []).filter((r) => r.gap > OPENING_BIG_GAP).length;
  const suspects = (rows ?? []).filter((r) => r.suspect).length;

  const cols: ColumnDef<Row>[] = useMemo(() => [
    { accessorKey: "sku_code", header: "SKU", cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku_code ?? "–"}{row.original.conflict && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">{t("ไม่ตรงกัน", "Mismatch")}</span>}{row.original.suspect && <span className="ml-1.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] text-violet-800" title={t("ยอดบนร้าน 90–100 อาจเป็นยอดลอย/ยอดสมมติ ไม่ได้นับจริง — ค่าเริ่มไม่ตั้ง", "Shop stock 90–100 may be a placeholder, not a real count — not set by default")}>{t("สงสัยยอดลอย", "Placeholder?")}</span>}</span> },
    { accessorKey: "current", header: t("ในระบบตอนนี้", "In ERP now"), cell: ({ row }) => n0(row.original.current) },
    ...shops.map((s): ColumnDef<Row> => ({
      id: `shop_${s}`, header: `${STOCK_SHOP_LABEL[s]}${s === source ? " ★" : OPENING_IGNORE_SHOPS.includes(s) ? t(" (ไม่นับ)", " (not counted)") : ""}`,
      cell: ({ row }) => {
        const v = row.original.shops[s];
        if (v == null) return <span className="text-slate-300">–</span>;
        const total = Math.max(0, v) + Math.max(0, row.original.pending);
        const on = val[row.original.sku_id] === total;
        return (
          <button type="button" disabled={!canApply} onClick={() => pick(row.original.sku_id, total)} title={t(`ใช้ยอด ${STOCK_SHOP_LABEL[s]} (${v} + รอส่ง ${row.original.pending})`, `Use ${STOCK_SHOP_LABEL[s]} (${v} + to ship ${row.original.pending})`)}
            className={`rounded px-2 py-0.5 tabular-nums ${on ? "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300" : "hover:bg-slate-100"}`}>{n0(v)}</button>
        );
      },
    })),
    { accessorKey: "pending", header: t("รอส่ง", "To ship"), cell: ({ row }) => n0(row.original.pending) },
    { accessorKey: "gap", header: t("ต่างมากสุด", "Max gap"), cell: ({ row }) => row.original.gap ? <span className={row.original.gap > OPENING_BIG_GAP ? "font-semibold text-amber-700" : "text-slate-500"}>{n0(row.original.gap)}</span> : <span className="text-slate-300">0</span> },
    {
      id: "set", header: t("ตั้งเป็น", "Set to"),
      cell: ({ row }) => (
        <input type="number" min={0} inputMode="numeric" disabled={!canApply} value={val[row.original.sku_id] ?? ""} placeholder={t("ไม่ตั้ง", "Skip")}
          onChange={(e) => { const x = e.target.value.trim(); const n = Math.floor(Number(x)); pick(row.original.sku_id, x === "" || !Number.isFinite(n) || n < 0 ? null : n); }}
          className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums" />
      ),
    },
  ], [shops, source, val, canApply, t]);

  const apply = async () => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/stock-migration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "opening_apply", brand_id: brandId, source, rows: toSet }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
      toast.success(t(`ตั้งสต๊อกกลางแล้ว ${j.applied} รายการ${j.skipped?.length ? ` · ข้าม ${j.skipped.length}` : ""}`, `Opening stock set for ${j.applied} items${j.skipped?.length ? ` · skipped ${j.skipped.length}` : ""}`));
      setDirty(false); setAsk(false); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={onClose} size="xl" hasUnsavedChanges={dirty} storageKey="stock-migration-opening"
      title={t(`ตั้งสต๊อกกลาง · ${brandName}`, `Set opening stock · ${brandName}`)}
      description={t(`ต้นทาง ${STOCK_SHOP_LABEL[source]} ★ · ทุกแถวตั้งตามต้นทาง (+ รอส่ง) ไว้แล้ว ตรวจเฉพาะแถวที่ต่างมาก · กดตัวเลขร้านอื่นเพื่อใช้ยอดนั้นแทน`, `Source ${STOCK_SHOP_LABEL[source]} ★ · every row already uses the source (+ to ship); just review the big gaps · tap another shop's number to use it instead`)}
      footer={canApply ? (
        <div className="flex w-full flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{t(`จะตั้ง ${n0(toSet.length)} รายการ · ย้อนทั้งชุดได้ · ไม่ส่งขึ้นร้าน`, `Will set ${n0(toSet.length)} items · undo as a batch · nothing is sent to shops`)}</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={!toSet.length} onClick={() => setAsk(true)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white disabled:opacity-40">{t("ตั้งเป็นยอดตั้งต้น", "Set as opening stock")}</button>
        </div>
      ) : undefined}>
      {err ? <ErrorState title={err} /> : !rows ? <LoadingState /> : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {suspects > 0 && <button type="button" onClick={() => setFilter("suspect")} className={`rounded-full px-3 py-1 ${filter === "suspect" ? "bg-violet-100 text-violet-900" : "bg-slate-100 text-slate-600"}`}>{t(`สงสัยยอดลอย ${n0(suspects)}`, `Looks like placeholder ${n0(suspects)}`)}</button>}
            <button type="button" onClick={() => setFilter("big")} className={`rounded-full px-3 py-1 ${filter === "big" ? "bg-rose-100 text-rose-900" : "bg-slate-100 text-slate-600"}`}>{t(`ต่างเกิน ${OPENING_BIG_GAP} ชิ้น ${n0(big)}`, `Off by more than ${OPENING_BIG_GAP} ${n0(big)}`)}</button>
            <button type="button" onClick={() => setFilter("conflict")} className={`rounded-full px-3 py-1 ${filter === "conflict" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"}`}>{t(`ไม่ตรงกัน ${n0(conflicts)}`, `Mismatched ${n0(conflicts)}`)}</button>
            <button type="button" onClick={() => setFilter("all")} className={`rounded-full px-3 py-1 ${filter === "all" ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600"}`}>{t(`ทั้งหมด ${n0(rows.length)}`, `All ${n0(rows.length)}`)}</button>
          </div>
          <DataTable<Row> data={shown} columns={cols} tableId="stock-migration-opening" pageSize={50} searchPlaceholder={t("ค้นรหัส", "Search code")} searchableKeys={["sku_code"]}
            emptyMessage={t("ไม่มีรายการ", "No items")} exportFilename={`opening-${source}`} exportEntityType="stock_migration_opening"
            enableCards cardConfig={{ primary: "sku_code", metrics: ["current", "pending", "set_text"] }} />
        </div>
      )}
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={apply} loading={busy} requireTyped={toSet.length > 50 ? t("ยืนยัน", "CONFIRM") : undefined}
        title={t(`ตั้งยอดตั้งต้น ${n0(toSet.length)} รายการ?`, `Set opening stock for ${n0(toSet.length)} items?`)}
        message={t("ตั้งยอดคลังออนไลน์ตามตาราง (เหตุผล: ยอดตั้งต้น) · ลงประวัติ · ย้อนทั้งชุดได้ที่หน้าย้ายระบบ · ไม่ส่งอะไรขึ้นร้าน", "Sets online warehouse stock as in the table (reason: opening stock) · logged · undo as a batch from the migration page · nothing is sent to shops")} />
    </ERPModal>
  );
}
