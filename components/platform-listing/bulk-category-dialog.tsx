"use client";

/**
 * 🗂️ ตั้งหมวดกลางให้หลายสินค้า — ป๊อปของหน้า ลงสินค้าบนแพลตฟอร์ม
 * ใช้ตัวเลือกหมวดกลางเดิม (CentralCategoryPicker: ค้นหา/เพิ่มหมวด/จับคู่หมวดกับแต่ละร้านได้ในตัว)
 * บันทึกผ่าน PATCH /api/product-platforms { set_platform_category, parent_sku_ids } (มีประวัติต่อสินค้า)
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { CentralCategoryPicker } from "@/components/central-category-picker";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";

export function BulkCategoryDialog({ open, rows, platformName, onClose, onDone }: {
  open: boolean;
  rows: { id: string; code: string }[];
  platformName: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const t = useT();
  const [catId, setCatId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setCatId(null); setError(null); } }, [open]);

  const apply = async () => {
    if (!catId) return;
    setBusy(true); setError(null);
    try {
      const ids = rows.map((r) => r.id);
      for (let i = 0; i < ids.length; i += 500) {
        const res = await apiFetch("/api/product-platforms", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ set_platform_category: true, parent_sku_ids: ids.slice(i, i + 500), platform_category_id: catId }),
        });
        const j = await res.json();
        if (j.error) throw new Error(j.error);
      }
      onDone(t(`ตั้งหมวดกลางให้ ${rows.length.toLocaleString()} สินค้าแล้ว`, `Central category set for ${rows.length.toLocaleString()} products`));
    } catch (e) { setError(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Could not save")); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open={open} onClose={() => !busy && onClose()} size="md" defaultExpanded={false} storageKey="platform-listing-bulk-category"
      title={t("🗂️ ตั้งหมวดกลางให้หลายสินค้า", "🗂️ Set central category in bulk")} hasUnsavedChanges={!!catId}
      description={t(`หมวดบน ${platformName} จะมาจากการจับคู่หมวดกลาง → หมวดของร้าน (ทำครั้งเดียวต่อหมวด ใช้กับทุกสินค้าในหมวดนั้น)`, `The ${platformName} category comes from mapping central category → shop category (done once per category, applies to all its products)`)}
      footer={
        <>
          <button onClick={onClose} disabled={busy} className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-50">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={apply} disabled={busy || !catId} className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40">
            {busy ? t("กำลังบันทึก...", "Saving...") : t(`ตั้งหมวดให้ ${rows.length.toLocaleString()} สินค้า`, `Set category for ${rows.length.toLocaleString()} products`)}
          </button>
        </>
      }>
      <div className="space-y-3">
        <div className="text-sm text-slate-700">{t("เลือกไว้", "Selected")} <b>{rows.length.toLocaleString()}</b> {t("สินค้า", "products")}{rows.length <= 6 ? `: ${rows.map((r) => r.code).join(", ")}` : ""}</div>
        <CentralCategoryPicker value={catId} onChange={setCatId} disabled={busy} placeholder={t("— เลือกหมวดกลาง —", "— Select central category —")} />
        <p className="text-xs text-slate-500">{t("ยังไม่มีหมวดที่ต้องการ: กด \"➕ เพิ่มหมวดใหม่\" ในช่องเลือกได้เลย · หมวดนี้ยังไม่จับคู่กับ", "Category missing? Choose \"➕ Add new category\" in the picker · Category not mapped to")} {platformName}{t(": กดปุ่มจับคู่หมวดข้างช่องเลือก", "? Use the mapping button next to the picker")}</p>
        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>}
      </div>
    </ERPModal>
  );
}
