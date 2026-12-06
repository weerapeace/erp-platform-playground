"use client";
/**
 * คลังไฟล์ × ✂️ ตัวแยกชิ้น (รอบ 5 · 2026-12-06) — จุดเสียบเล็ก ๆ ให้ index.tsx แก้น้อยที่สุด
 *   splitBulkItem   = ปุ่ม "แยกชิ้น (n)" ในแถบหลายไฟล์ / คลิกขวา เมื่อติ๊กไฟล์ที่แยกได้ (ai/eps/pdf/svg/psd หรือมีต้นฉบับใน Drive)
 *   useSplitDriveRetry = เปิดคลังแล้วลองอัป PNG ชิ้นที่ค้าง/พังขึ้น Drive ให้เอง (ข้อ 3) ครั้งเดียวต่อรอบเปิดเว็บ เงียบ ๆ
 *   SplitBadge      = ป้าย "แยกชิ้นแล้ว" (ต้นทาง) / "Drive รอลองใหม่" (ชิ้น) บนการ์ด
 */
import { useEffect } from "react";
import { apiFetch } from "@/lib/api";
import { canSplitAsset } from "@/lib/split-source-client";
import type { AssetRow } from "@/app/api/assets/shared";
import type { AssetActionItem } from "./bulk-actions";

export { canSplitAsset };

export function splitBulkItem(selectedRows: AssetRow[], t: (th: string, en: string) => string): AssetActionItem[] {
  const n = selectedRows.filter(canSplitAsset).length;
  return n ? [{ key: "split", label: `${t("แยกชิ้น", "Split pieces")} (${n})`, icon: "i:scissors" }] : [];
}

let retried = false;
export function useSplitDriveRetry() {
  useEffect(() => {
    if (retried) return;
    retried = true;
    const id = setTimeout(() => {
      void apiFetch("/api/assets/split-pieces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "retry" }) }).catch(() => null);
    }, 4000);   // รอหน้าโหลดเสร็จก่อน ไม่แย่งโหลด
    return () => clearTimeout(id);
  }, []);
}

export function SplitBadge({ a }: { a: Pick<AssetRow, "split_at" | "piece_drive" | "source_asset_id"> }) {
  if (a.piece_drive && a.piece_drive.status !== "ok")
    return <span title={a.piece_drive.error ?? "รออัปขึ้น Google Drive"} className="text-[10px] leading-none px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800">Drive รอลองใหม่</span>;
  if (a.split_at && !a.source_asset_id)
    return <span title={`แยกชิ้นล่าสุด ${new Date(a.split_at).toLocaleString("th-TH")}`} className="text-[10px] leading-none px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">แยกชิ้นแล้ว</span>;
  return null;
}
