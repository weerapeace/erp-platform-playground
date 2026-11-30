"use client";

/**
 * ป๊อป "เตรียมโปรลดราคา" — ข้อเสนอ 2 ของรายงานสินค้าจมทุน (เจ้าของเลือก 2026-11-30)
 *   ใส่ % ส่วนลด → เห็นราคาโปรของทุกตัวที่ติ๊ก → ดาวน์โหลด Excel ไปตั้งโปรในหลังร้าน/BigSeller เอง
 *   ⚠️ ไม่ส่งอะไรขึ้นร้าน · ไม่บันทึกอะไรลงระบบ (มีแค่ประวัติการส่งออกไฟล์ของ exportTable กลาง)
 */
import { useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { exportTable } from "@/lib/export";
import { PROMO_PCT_MAX, PROMO_PCT_MIN, idleLabel, promoPrice, type DeadStockRow } from "@/lib/dead-stock";
import { STOCK_SHOP_LABEL } from "@/lib/online-stock";

const n0 = (n: number) => Math.round(n).toLocaleString("th-TH");
const PRESETS = [10, 20, 30, 50];

export function PromoPrepModal({ rows, onClose }: { rows: DeadStockRow[]; onClose: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const [pct, setPct] = useState(20);
  const [busy, setBusy] = useState(false);
  const pctOk = pct >= PROMO_PCT_MIN && pct <= PROMO_PCT_MAX;
  const lines = useMemo(() => rows.map((r) => ({ ...r, promo: promoPrice(r.list_price, pct) })), [rows, pct]);
  const noPrice = lines.filter((l) => l.promo == null).length;
  const promoValue = lines.reduce((s, l) => s + (l.promo ?? 0) * l.qty, 0);

  const download = async () => {
    if (!pctOk) return;
    setBusy(true);
    try {
      await exportTable({
        format: "excel", filename: `promo-dead-stock-${pct}pct`,
        rows: lines.map((l) => ({
          code: l.code, parent: l.parent_code ?? "", name: [l.name, l.color].filter(Boolean).join(" · "), qty: l.qty, shop: STOCK_SHOP_LABEL[l.qty_from],
          last: idleLabel(l.idle_days), list_price: l.list_price ?? "", pct, promo_price: l.promo ?? "",
        })),
        columns: [
          { key: "code", header: "รหัส SKU" }, { key: "parent", header: "รุ่น" }, { key: "name", header: "สินค้า" },
          { key: "qty", header: "คงเหลือ" }, { key: "shop", header: "ยอดจากร้าน" }, { key: "last", header: "ขายล่าสุด" },
          { key: "list_price", header: "ราคากลาง" }, { key: "pct", header: "ลด %" }, { key: "promo_price", header: "ราคาโปร" },
        ],
        context: { entityType: "dead_stock_promo", mode: "selected", totalRows: lines.length, filterDesc: `ลด ${pct}%` },
        can: (p) => can(p as Parameters<typeof can>[0]),
      });
      toast.success(`ดาวน์โหลดรายการโปร ${n0(lines.length)} SKU แล้ว`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งออกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={onClose} title={`เตรียมโปรลดราคา (${n0(rows.length)} SKU)`} size="lg"
      description="ทำรายการราคาโปรไว้ให้ — ระบบไม่ส่งขึ้นร้าน · ดาวน์โหลด Excel แล้วไปตั้งโปรในหลังร้าน/BigSeller"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500">มูลค่าที่ราคาโปร ≈ ฿{n0(promoValue)}{noPrice ? ` · ${n0(noPrice)} ตัวไม่มีราคากลาง` : ""}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">ปิด</button>
            <button type="button" onClick={() => void download()} disabled={busy || !pctOk} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "กำลังทำไฟล์…" : "ดาวน์โหลด Excel"}</button>
          </div>
        </div>
      )}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="promo-pct" className="text-sm text-slate-700">ลดราคา</label>
          <input id="promo-pct" type="number" min={PROMO_PCT_MIN} max={PROMO_PCT_MAX} step={1} value={pct}
            onChange={(e) => setPct(Math.round(Number(e.target.value) || 0))}
            className={`h-9 w-20 rounded-lg border px-2 text-right text-sm ${pctOk ? "border-slate-300" : "border-rose-400"}`} />
          <span className="text-sm text-slate-700">%</span>
          {PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => setPct(p)} className={`h-8 rounded-full border px-3 text-xs ${pct === p ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{p}%</button>
          ))}
          {!pctOk && <span className="text-xs text-rose-600">ใส่ {PROMO_PCT_MIN}–{PROMO_PCT_MAX}%</span>}
        </div>
        <div className="max-h-[50vh] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
              <tr><th className="px-2 py-1.5 text-left">รหัส</th><th className="px-2 py-1.5 text-right">คงเหลือ</th><th className="px-2 py-1.5 text-right">ราคากลาง</th><th className="px-2 py-1.5 text-right">ราคาโปร</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l) => (
                <tr key={l.sku_id}>
                  <td className="px-2 py-1.5"><div className="font-mono text-xs">{l.code}</div><div className="truncate text-[11px] text-slate-400">{idleLabel(l.idle_days)}</div></td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{n0(l.qty)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{l.list_price != null ? `฿${n0(l.list_price)}` : "–"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums font-medium text-emerald-700">{l.promo != null ? `฿${n0(l.promo)}` : <span className="text-slate-300">ไม่มีราคา</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ERPModal>
  );
}
