"use client";

/**
 * ลบยอดนับ + แท็บ "ที่ลบไป" ของหน้านับสต๊อก (เจ้าของเลือกแบบ A + ข้อเสนอ 1-3 · 2026-12-24)
 *   useCountDelete   ถามก่อนลบ (เลือกช่องได้) → ลบ → แจ้งผลพร้อมปุ่มย้อนกลับ · ใช้ที่ตาราง "บันทึกในรอบนี้" · "ผลต่างยอดนับ" · ป๊อปแก้ไข
 *   DeletedCounts    รายการที่ลบไป กู้คืนได้จนกว่าจะปิดรอบ
 * ของกลาง: ConfirmDialog · MiniTable · toast.undo · API /api/inventory/count/deleted · กติกา lib/stock-count-delete
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/modal";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { itemOf, lineTotal, type DeletableLine, type DeletedEntry } from "@/lib/stock-count-delete";
import { lineCounted } from "@/lib/stock-count-round";
import type { CountLine } from "@/app/api/inventory/count/route";
import { binLabel } from "./count-helpers";
import { fmtQty } from "./count-edit-api";

const URL_ = "/api/inventory/count/deleted";
/** ลบ/กู้คืนแล้ว → ส่วนอื่นของหน้า (ผลต่าง · แท็บที่ลบไป) โหลดใหม่ */
export const COUNT_DELETED_EVENT = "erp:stock-count-deleted";
const announce = (countId: string) => window.dispatchEvent(new CustomEvent(COUNT_DELETED_EVENT, { detail: countId }));
export function useCountDeletedEvent(countId: string, fn: () => void) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === countId) ref.current(); };
    window.addEventListener(COUNT_DELETED_EVENT, on);
    return () => window.removeEventListener(COUNT_DELETED_EVENT, on);
  }, [countId]);
}

async function send(body: Record<string, unknown>) {
  const res = await apiFetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `(${res.status})`);
  return j as { failed?: number; audit_ids?: string[]; restored?: number; conflicts?: string[] };
}

export function useCountDelete({ countId, lines, reload }: { countId: string; lines: CountLine[]; reload: () => Promise<void> }): {
  /** เปิดหน้ายืนยัน — ids = บรรทัดที่ติ๊กไว้ก่อน (สินค้าเดียวหลายช่อง เลือกช่องเพิ่ม/ลดได้) */
  ask: (ids: string[], onDone?: () => void) => void;
  dialog: ReactNode;
} {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState<{ ids: string[]; onDone?: () => void } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const all = lines as unknown as DeletableLine[];
  const asked = open ? all.filter((l) => open.ids.includes(l.id)) : [];
  const items = [...new Set(asked.map(itemOf))];
  const bins = items.length === 1 ? all.filter((l) => itemOf(l) === items[0] && lineCounted(l)) : asked;
  const chosen = bins.filter((l) => picked.has(l.id));
  const isNew = asked.length > 0 && asked.every((l) => !l.product_id);

  const ask = useCallback((ids: string[], onDone?: () => void) => { setPicked(new Set(ids)); setOpen({ ids, onDone }); }, []);
  const failText = (e: unknown) => (e instanceof Error && e.message ? e.message : t("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong. Try again."));

  const run = async () => {
    if (busy) return;
    if (!chosen.length) { toast.warning(t("เลือกช่องที่จะลบก่อน", "Pick at least one bin to delete")); return; }
    setBusy(true);
    try {
      const j = await send({ action: "delete", count_id: countId, line_ids: chosen.map((l) => l.id) });
      const done = j.audit_ids?.length ?? 0;
      open?.onDone?.();
      setOpen(null);
      await reload(); announce(countId);
      if (j.failed) toast.warning(t(`ลบไม่สำเร็จ ${j.failed} รายการ ลองใหม่อีกครั้ง`, `${j.failed} item(s) could not be deleted. Try again.`));
      toast.undo(t(`ลบยอดนับแล้ว ${done} รายการ`, `Deleted ${done} count(s)`), async () => {
        try {
          const r = await send({ action: "restore", count_id: countId, audit_ids: j.audit_ids });
          await reload(); announce(countId);
          if (r.conflicts?.length) toast.warning(t(`คืนแล้ว ${r.restored} · มีคนนับใหม่แล้ว ${r.conflicts.length} ช่อง ไม่ทับให้`, `Restored ${r.restored} · ${r.conflicts.length} bin(s) already recounted, left as is`));
          else toast.success(t("คืนยอดนับแล้ว", "Counts restored"));
        } catch (e) { toast.error(failText(e)); }
      });
    } catch (e) { toast.error(failText(e)); }
    finally { setBusy(false); }
  };

  const dialog = (
    <ConfirmDialog open={!!open} onClose={() => { if (!busy) setOpen(null); }} onConfirm={() => void run()} loading={busy} variant="danger"
      title={items.length === 1 ? t(`ลบยอดนับ ${asked[0]?.product_sku ?? ""}?`, `Delete count for ${asked[0]?.product_sku ?? ""}?`) : t(`ลบยอดนับ ${chosen.length} รายการ?`, `Delete ${chosen.length} counts?`)}
      confirmText={t(`ลบ ${chosen.length} ${items.length === 1 ? "ช่อง" : "รายการ"}`, `Delete ${chosen.length}`)} cancelText={t("ไม่ลบ", "Keep")}
      message={
        <div className="space-y-2">
          <p className="text-sm text-slate-600">{isNew
            ? t("ยอดนับจะถูกเอาออกจากรอบนี้ (ข้อมูลสินค้าใหม่ยังอยู่)", "The count is removed from this round (the new item itself is kept).")
            : t("ช่องที่เลือกจะถูกเอาออก · สินค้าที่ไม่เหลือยอดนับจะกลับเป็น \"ยังไม่นับ\"", "Selected bins are removed. Items left with no count go back to \"Not counted\".")}</p>
          <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200">
            {bins.map((l) => (
              <label key={l.id} className="flex min-h-[44px] cursor-pointer items-center gap-2 border-b border-slate-100 px-3 py-1.5 text-sm last:border-b-0">
                <input type="checkbox" checked={picked.has(l.id)} disabled={busy}
                  onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} />
                <span className="min-w-0 flex-1">
                  {items.length > 1 && <span className="block truncate text-slate-700">{l.product_sku} {l.product_name}</span>}
                  <span className="block truncate font-mono text-xs text-slate-500">{binLabel(l.location_code)}</span>
                </span>
                <span className="font-medium tabular-nums text-slate-800">{fmtQty(lineTotal(l))}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-400">{t("กู้คืนได้จากแท็บ \"ที่ลบไป\" จนกว่าจะปิดรอบ", "You can restore from the \"Deleted\" tab until the round is closed.")}</p>
        </div>
      } />
  );
  return { ask, dialog };
}

/** โหลดรายการที่ลบไปของรอบ (จำนวนบนแท็บ + ตาราง) */
export function useDeletedCounts(countId: string) {
  const [items, setItems] = useState<DeletedEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`${URL_}?count_id=${encodeURIComponent(countId)}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error);
      setItems(j.items as DeletedEntry[]); setError(null);
    } catch (e) { setError(e instanceof Error && e.message ? e.message : "—"); }
  }, [countId]);
  useEffect(() => { void load(); }, [load]);
  useCountDeletedEvent(countId, () => void load());
  return { items, error, load };
}

export function DeletedCounts({ countId, locked, state, reload }: {
  countId: string; locked: boolean; state: ReturnType<typeof useDeletedCounts>; reload: () => Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const restore = async (e: DeletedEntry) => {
    if (busy) return;
    setBusy(e.audit_id);
    try {
      await send({ action: "restore", count_id: countId, audit_ids: [e.audit_id] });
      await reload(); announce(countId);
      toast.success(t(`กู้คืนยอดนับ ${e.line.product_sku ?? ""} แล้ว`, `Restored count for ${e.line.product_sku ?? ""}`));
    } catch (err) { toast.error(err instanceof Error && err.message ? err.message : t("กู้คืนไม่สำเร็จ", "Couldn't restore")); void state.load(); }
    finally { setBusy(null); }
  };

  const columns: MiniColumn<DeletedEntry>[] = useMemo(() => [
    { key: "code", header: "SKU", width: "8.5rem", sortValue: (r) => r.line.product_sku ?? "", cell: (r) => <span className="font-mono text-xs text-slate-700">{r.line.product_sku ?? "—"}</span> },
    { key: "name", header: t("ชื่อ", "Name"), width: "minmax(9rem,2fr)", sortValue: (r) => r.line.product_name ?? "", cell: (r) => <span className="truncate text-sm text-slate-800">{r.line.product_name || "—"}</span> },
    { key: "bin", header: t("ชั้น", "Bin"), width: "8rem", sortValue: (r) => r.line.location_code ?? "", cell: (r) => <span className="truncate font-mono text-xs text-slate-600">{binLabel(r.line.location_code)}</span> },
    { key: "qty", header: t("ยอดเดิม", "Count"), width: "5.5rem", align: "right", sortValue: (r) => lineTotal(r.line), cell: (r) => <span className="font-medium tabular-nums text-slate-800">{fmtQty(lineTotal(r.line))}</span> },
    { key: "by", header: t("ลบโดย", "Deleted by"), width: "8rem", sortValue: (r) => r.deleted_at,
      cell: (r) => <span className="min-w-0 text-xs text-slate-500"><span className="block truncate">{r.deleted_by?.split("@")[0] ?? "—"}</span>{new Date(r.deleted_at).toLocaleString(t("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> },
    { key: "act", header: "", label: t("ปุ่ม", "Actions"), width: "7rem", locked: true, align: "right", noExport: true,
      cell: (r) => locked ? null : r.recounted
        ? <span className="text-xs text-slate-400" title={t("ช่องนี้นับใหม่แล้ว ระบบไม่ทับให้", "This bin was recounted, so it won't be overwritten")}>{t("นับใหม่แล้ว", "Recounted")}</span>
        : <button type="button" disabled={!!busy} onClick={() => void restore(r)} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:h-7"><Icon name="arrow-back-up" />{t("กู้คืน", "Restore")}</button> },
  ], [t, locked, busy, countId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state.error) return <ErrorState title={t("โหลดรายการที่ลบไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load deleted counts. Try again.")} onRetry={() => void state.load()} />;
  if (!state.items) return <LoadingState />;
  return <MiniTable<DeletedEntry> rows={state.items} columns={columns} rowKey={(r) => r.audit_id} dense
    searchText={(r) => `${r.line.product_sku ?? ""} ${r.line.product_name ?? ""} ${r.line.location_code ?? ""}`} searchPlaceholder={t("ค้นในตาราง…", "Search table…")}
    countUnit={t("รายการ", "items")} emptyText={t("ยังไม่มียอดนับที่ลบในรอบนี้", "No deleted counts in this round")} className="px-1 pb-1" />;
}
