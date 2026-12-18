"use client";
/**
 * ผลลงสินค้า → "ตั้งยอดคลังออนไลน์ตามนี้ด้วยไหม" (เจ้าของเลือก 2026-12-18 ข้อเสนอ 3)
 *   ลงสินค้าแบบยอดไม่ได้มาจากคลังออนไลน์ (Shopee/Lazada ส่ง 0 · TikTok ร่าง 1 · คนพิมพ์ยอดจริงเองในหลังร้าน)
 *   กดแล้ว: อ่านยอดบนร้านล่าสุดของรุ่นที่เพิ่งลง (GET /api/online-stock?fresh=1) → ป๊อปยืนยันของกลาง useShopFill → ตั้งยอด (ย้อนได้)
 *   ไม่ทำเองเงียบ ๆ — ถามยืนยันทุกครั้ง · ไม่มีสิทธิ์ปรับสต๊อก = ไม่โชว์
 */
import { useState } from "react";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { OnlineStockRow } from "@/lib/online-stock";
import { shopFillOf } from "@/lib/online-stock-fill";
import { useShopFill } from "./shop-fill";

export function PublishStockFill({ parentIds }: { parentIds: string[] }) {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const shopFill = useShopFill({ onChanged: () => setDone(true) });
  if (!can("stock.adjust") || !parentIds.length) return null;

  const start = async () => {
    setLoading(true);
    try {
      const r = await apiFetch("/api/online-stock?fresh=1");
      const j = await r.json() as { rows?: OnlineStockRow[]; error?: string };
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดยอดไม่สำเร็จ", "Couldn't load stock"));
      const want = new Set(parentIds);
      const rows = (j.rows ?? []).filter((x) => x.parent_id && want.has(x.parent_id) && shopFillOf(x).eligible);
      if (!rows.length) {
        toast.info(t("ยังไม่มียอดบนร้านที่ต้องตั้ง (หรือคลังออนไลน์มียอดแล้ว) — พิมพ์ยอดจริงในหลังร้านก่อน แล้วกดปุ่มนี้อีกครั้ง หรือไปที่ สต๊อกรวม › การ์ด \"ร้านมียอด แต่คลังเราว่าง\"",
          "No shop stock to set yet (or the online warehouse already has stock) — type the real stock in Seller Center first, then press this again, or use Online stock › \"Shop has stock, our warehouse is empty\""));
        return;
      }
      shopFill.ask(rows);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("โหลดยอดไม่สำเร็จ", "Couldn't load stock")); }
    finally { setLoading(false); }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
      <Icon value="i:building-warehouse" />
      <span className="min-w-0 flex-1">{done
        ? t("ตั้งยอดคลังออนไลน์แล้ว · ย้อนได้จากแจ้งผลมุมจอ หรือแท็บ ปรับ / นำเข้า ในหน้าสต๊อกรวม", "Online warehouse stock set · undo from the corner notice or the Adjust / import tab on the Online stock page")
        : t("สต๊อกบนร้านไม่ได้มาจากคลังออนไลน์ของเรา — ถ้าพิมพ์ยอดเองในหลังร้าน คลังออนไลน์จะยังว่าง", "Shop stock didn't come from our online warehouse — if you type stock in Seller Center yourself, the online warehouse stays empty")}</span>
      {!done && (
        <button type="button" disabled={loading || shopFill.busy} onClick={() => void start()} className="h-8 rounded-md bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {loading ? t("กำลังอ่านยอดบนร้าน…", "Reading shop stock…") : t("ตั้งยอดคลังออนไลน์ตามนี้ด้วยไหม", "Also set the online warehouse to this?")}
        </button>
      )}
      {shopFill.dialog}
    </div>
  );
}
