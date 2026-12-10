"use client";

/**
 * ถังขยะแบรนด์ (หน้า /master/brands · 2026-12-10) — แบรนด์ที่ลบแบบเก็บไว้ (is_active=false) · กด "กู้คืน" = กลับมาในรายการ
 * ไม่มีลบถาวร: แบรนด์ถูกอ้างถึงจากสินค้า/ร้าน/ออเดอร์ ลบถาวรแล้วข้อมูลเก่าจะพัง
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { brandInitials } from "./brand-drawer";

type TrashBrand = { id: string; name: string; name_en: string | null; color: string | null; logo_url: string | null; updated_at: string | null };

export function BrandTrashModal({ open, onClose, onRestored }: { open: boolean; onClose: () => void; onRestored: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<TrashBrand[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { const r = await apiFetch("/api/brands?trash=1"); const j = await r.json(); if (j.error) throw new Error(j.error); setRows(j.data ?? []); }
    catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, [t]);
  useEffect(() => { if (open) { setRows(null); void load(); } }, [open, load]);

  const restore = async (b: TrashBrand) => {
    setBusy(b.id);
    try {
      const r = await apiFetch("/api/brands", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.id, restore: true }) });
      const j = await r.json(); if (j.error) throw new Error(j.error);
      setRows((rs) => (rs ?? []).filter((x) => x.id !== b.id));
      toast.success(t(`กู้คืน ${b.name} แล้ว`, `Restored ${b.name_en || b.name}`));
      onRestored();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Couldn't restore")); }
    finally { setBusy(null); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title={t("ถังขยะแบรนด์", "Brand trash")} size="sm" storageKey="brand-trash"
      description={t("แบรนด์ที่ลบแล้ว — กู้คืนได้ทุกเมื่อ", "Deleted brands — restore any time")}>
      {err ? <ErrorState hint={err} onRetry={() => void load()} />
        : rows === null ? <LoadingState />
        : rows.length === 0 ? <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} hint={t("แบรนด์ที่ลบจะมาอยู่ที่นี่", "Deleted brands show up here")} />
        : (
          <div className="divide-y divide-slate-100">
            {rows.map((b) => {
              const logo = r2ImageUrl(b.logo_url, 80);
              return (
                <div key={b.id} className="flex items-center gap-3 py-2">
                  {logo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={logo} alt="" className="h-9 w-9 rounded-full border border-slate-200 object-contain bg-white" />
                    : <span className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: b.color || "#94a3b8" }}>{brandInitials(b.name)}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-slate-800">{t(b.name, b.name_en || b.name)}</div>
                    {b.updated_at && <div className="text-[11px] text-slate-400">{t("ลบเมื่อ", "Deleted")} {new Date(b.updated_at).toLocaleDateString(t("th-TH", "en-GB"))}</div>}
                  </div>
                  <button type="button" disabled={busy === b.id} onClick={() => void restore(b)}
                    className="h-8 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("กู้คืน", "Restore")}</button>
                </div>
              );
            })}
          </div>
        )}
    </ERPModal>
  );
}
