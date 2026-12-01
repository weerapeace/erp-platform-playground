"use client";
/**
 * 🔗 จับคู่รหัสปลายทาง (เช่น BigSeller) ↔ SKU ใน ERP ทีละแถว — ใช้ในหน้า 🔄 ซิงค์สต๊อก
 * 2026-12-01: ใช้ป๊อปของกลาง SkuMatchDialog (components/sku-matcher) — เลือก SKU · สร้าง SKU ใหม่ (ฟอร์ม SKU กลาง) · ยกเลิกจับคู่
 * บันทึกผ่าน /api/stock-sync/match (มี audit) · นำเข้าไฟล์รอบหน้าจะไม่ทับการจับคู่นี้
 */
import { SkuMatchDialog } from "@/components/sku-matcher";
import { apiFetch } from "@/lib/api";

export type MatchTarget = {
  id: string;
  external_sku: string;
  external_name: string | null;
  sku_id: string | null;
  sku_code: string | null;
  sku_name: string | null;
};

export function MatchSkuModal({ target, onClose, onSaved }: {
  target: MatchTarget | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const save = async (skuId: string | null) => {
    if (!target) return;
    const res = await apiFetch("/api/stock-sync/match", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mapping_id: target.id, sku_id: skuId }),
    });
    const j = await res.json();
    if (j.error) throw new Error(j.error);
    onSaved(skuId ? `จับคู่ ${target.external_sku} → ${j.sku_code} แล้ว` : `ยกเลิกจับคู่ ${target.external_sku} แล้ว`);
  };
  return (
    <SkuMatchDialog
      title="🔗 จับคู่กับ SKU ใน ERP"
      item={target ? { code: target.external_sku, label: target.external_name, source: "รหัสในโปรแกรมเดิม (BigSeller)", current: target.sku_id ? { sku_id: target.sku_id, code: target.sku_code ?? "" } : null } : null}
      onClose={onClose}
      onMatch={(skuId) => save(skuId)}
      onUnmatch={target?.sku_id ? () => save(null) : undefined}
    />
  );
}
