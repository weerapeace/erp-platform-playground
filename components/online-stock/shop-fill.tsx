"use client";
/**
 * เติมคลังออนไลน์จากยอดบนร้าน (เจ้าของเลือก 2026-12-18 · แบบ A + ข้อเสนอ 1, 2, 3) — ของกลางของหน้าสต๊อกรวม
 *   ใช้: ชิป "ร้านมียอด แต่คลังเราว่าง" ในหน้าสต๊อกรวม (ทีละแถว / ทีละหลายแถว) · ผลลงสินค้า (ปุ่ม "ตั้งยอดคลังออนไลน์ตามนี้ด้วยไหม")
 *   กติกา lib/online-stock-fill (ค่าน้อยสุดบนร้าน + รอส่ง · ไม่นับชุด · หักคลัง Shopee)
 *   บันทึกผ่าน /api/online-stock/adjust (apply · reason opening · set · WH-ONLINE · source shop) ทีละ 250 → ลง ledger + ประวัติปรับสต๊อก
 *   ถามยืนยันทุกครั้ง (เกิน 50 = พิมพ์ "ยืนยัน") · ย้อนทั้งหมดได้จากแจ้งผลมุมจอ · ไม่ส่งอะไรขึ้นร้าน
 */
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL } from "@/lib/online-stock";
import { shopFillOf, shopFillLines, SHOP_FILL_CHUNK, SHOP_FILL_TYPED_OVER, SHOP_FILL_SOURCE, SHOP_FILL_NOTE, type ShopFillInput } from "@/lib/online-stock-fill";
import { postAdjust } from "./adjust-modal";

export type ShopFillRow = ShopFillInput & { sku_id: string; code: string };
const n0 = (n: number) => n.toLocaleString("th-TH");

/** ปุ่ม/ตาราง เรียก ask(rows) → ป๊อปยืนยัน → ตั้งยอด · วาง {dialog} ไว้ในหน้า */
export function useShopFill({ onChanged }: { onChanged: () => void }): { ask: (rows: ShopFillRow[]) => void; dialog: ReactNode; busy: boolean } {
  const toast = useToast();
  const t = useT();
  const [rows, setRows] = useState<ShopFillRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);

  const ask = (rs: ShopFillRow[]) => {
    const ok = rs.filter((r) => shopFillOf(r).eligible);
    if (!ok.length) { toast.info(t("แถวที่เลือกไม่มีตัวที่ร้านมียอดแต่คลังว่าง", "None of the selected rows has shop stock with an empty warehouse")); return; }
    setRows(ok);
  };

  const run = async (rs: ShopFillRow[]) => {
    const lines = shopFillLines(rs);
    if (!lines.length) { setRows(null); return; }
    setBusy(true); setProg({ done: 0, total: lines.length });
    const batches: string[] = []; let applied = 0; let failed: string | null = null;
    for (let i = 0; i < lines.length; i += SHOP_FILL_CHUNK) {
      const part = lines.slice(i, i + SHOP_FILL_CHUNK);
      try {
        const j = await postAdjust({ action: "apply", reason: "opening", note: SHOP_FILL_NOTE, source: SHOP_FILL_SOURCE, lines: part }) as { batch: string | null; applied: number };
        if (j.batch) batches.push(j.batch);
        applied += j.applied;
      } catch (e) { failed = e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save"); break; }
      setProg({ done: Math.min(lines.length, i + SHOP_FILL_CHUNK), total: lines.length });
    }
    if (batches.length) {
      const undoAll = async () => {
        try { for (const b of [...batches].reverse()) await postAdjust({ action: "undo", batch: b }); toast.success(t("ย้อนกลับแล้ว", "Undone")); onChanged(); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ — ย้อนต่อได้ที่แท็บ ปรับ / นำเข้า", "Couldn't undo — continue from the Adjust / import tab")); }
      };
      toast.undo(failed
        ? t(`ตั้งยอดไปแล้ว ${n0(applied)} จาก ${n0(lines.length)} รายการ แล้วหยุด: ${failed} · กดอีกครั้งเพื่อทำต่อ`, `Set ${n0(applied)} of ${n0(lines.length)} items, then stopped: ${failed} · press again to continue`)
        : t(`ตั้งยอดคลังออนไลน์ตามยอดบนร้านแล้ว ${n0(applied)} รายการ`, `Set the online warehouse from shop stock for ${n0(applied)} items`), undoAll, { ms: 15_000 });
    } else if (failed) toast.error(failed);
    onChanged();
    setBusy(false); setProg(null); setRows(null);
  };

  const list = rows ?? [];
  const dialog = (
    <ConfirmDialog open={!!rows} onClose={() => { if (!busy) setRows(null); }} loading={busy}
      title={t(`ตั้งยอดคลังออนไลน์ตามยอดบนร้าน ${n0(list.length)} รายการ?`, `Set the online warehouse from shop stock for ${n0(list.length)} items?`)}
      requireTyped={list.length > SHOP_FILL_TYPED_OVER ? t("ยืนยัน", "CONFIRM") : undefined}
      message={prog ? t(`กำลังตั้งยอด ${n0(prog.done)} / ${n0(prog.total)} รายการ… อย่าปิดหน้านี้`, `Setting ${n0(prog.done)} / ${n0(prog.total)} items… keep this page open`) : (
        <div className="space-y-2 text-sm">
          <p>{t("ตั้งยอดคลังออนไลน์ (WH-ONLINE) = ยอดน้อยสุดที่ร้านโชว์ + ของที่จองให้ออเดอร์รอส่ง · ร้านโชว์ไม่เท่ากันใช้ค่าน้อยสุด (กันขายเกิน) · เหตุผล: ยอดตั้งต้น · ลงประวัติ · ย้อนทั้งหมดได้ · ไม่ส่งอะไรขึ้นร้าน",
            "Sets the online warehouse (WH-ONLINE) to the lowest shop number + pieces reserved for orders to ship · Shops that disagree use the lowest (no overselling) · Reason: opening stock · Logged · Undo all of it · Nothing is sent to the shops")}</p>
          <div className="max-h-48 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-600">
            {list.slice(0, 30).map((r) => { const f = shopFillOf(r); return (
              <div key={r.sku_id} className="flex flex-wrap gap-x-2">
                <span className="font-mono text-slate-800">{r.code}</span>
                <span>{ONLINE_STOCK_SHOPS.filter((s) => f.perShop[s] != null).map((s) => `${STOCK_SHOP_LABEL[s]} ${f.perShop[s]}`).join(" · ")}</span>
                <span className="font-semibold text-slate-900">→ {f.target}</span>
                {r.pending > 0 && <span className="text-slate-400">{t(`(รวมจอง ${r.pending})`, `(incl. ${r.pending} reserved)`)}</span>}
              </div>); })}
            {list.length > 30 && <div>{t(`…และอีก ${n0(list.length - 30)} รายการ`, `…and ${n0(list.length - 30)} more`)}</div>}
          </div>
        </div>
      )}
      confirmText={t("ตั้งยอด", "Set stock")} onConfirm={() => void run(list)} />
  );
  return { ask, dialog, busy };
}
