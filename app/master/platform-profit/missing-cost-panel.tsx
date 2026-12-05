"use client";

/**
 * ขายดีแต่ยังไม่มีต้นทุน + ช่องกรอกต้นทุน/ชิ้นในหน้ารายงาน (เจ้าของเลือก 2026-11-30 ข้อเสนอ 2)
 *   บันทึกเข้า "ราคาซื้อ/ต้นทุน" ของ SKU จริง (skus_v2.standard_price) ผ่านทางเดียวกับ SkuPriceModal
 *   → PATCH /api/master-v2/skus/<id> (สิทธิ์ระดับฟิลด์ + audit ของกลาง) · ทุกหน้าที่คิดต้นทุนเห็นตรงกันทันที
 *   บันทึกแล้วมีปุ่ม "ย้อนกลับ" (คืนค่าเดิม) · ช่องหลายแถว = มีปุ่ม "บันทึกทั้งหมด"
 *   useSkuCostSave = ตัวบันทึก + ย้อนกลับ (ใช้ร่วมกับลิ้นชักต้นทุนรายสินค้า agg-breakdown.tsx · 2026-12-05)
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { MoneyInput } from "@/components/money-input";
import { useToast } from "@/components/toast";
import { apiSave } from "@/lib/save-toast";

export type MissingSku = { skuId: string; code: string; name: string; parentName: string; image: string | null; sales: number; qty: number; orders: number; share: number; standard_price: number | null; bom_suspect: number | null; href: string | null };
const baht = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");

type CostTarget = { skuId: string; code: string; standard_price: number | null };

/** บันทึกต้นทุน/ชิ้นของหลาย SKU (PATCH /api/master-v2/skus/<id> · audit ของกลาง) + แจ้งผลมีปุ่มย้อนกลับ */
export function useSkuCostSave(onSaved: () => void) {
  const toast = useToast();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const saveMany = async (list: CostTarget[]) => {
    const items = list.map((r) => ({ r, n: Number(vals[r.skuId]) }));
    const bad = items.find((x) => !Number.isFinite(x.n) || x.n <= 0);
    if (bad) { toast.error(`ต้นทุนของ ${bad.r.code} ต้องเป็นตัวเลขมากกว่า 0`); return; }
    setBusy(list.length === 1 ? list[0].skuId : "all");
    const done: { r: CostTarget; n: number }[] = [];
    for (const x of items) {
      const res = await apiSave(toast, `/api/master-v2/skus/${encodeURIComponent(x.r.skuId)}`, { body: { standard_price: x.n } }, { quiet: true });
      if (res.ok) done.push(x); else toast.error(`บันทึกต้นทุน ${x.r.code} ไม่สำเร็จ`);
    }
    setBusy(null);
    if (!done.length) return;
    setVals((v) => { const n = { ...v }; for (const d of done) delete n[d.r.skuId]; return n; });
    onSaved();
    toast.undo(done.length === 1 ? `บันทึกต้นทุน ${done[0].r.code} ฿${done[0].n.toLocaleString("th-TH")}/ชิ้นแล้ว` : `บันทึกต้นทุน ${done.length} รายการแล้ว`, async () => {
      let ok = 0;
      for (const d of done) {
        const res = await apiSave(toast, `/api/master-v2/skus/${encodeURIComponent(d.r.skuId)}`, { body: { standard_price: d.r.standard_price } }, { quiet: true });
        if (res.ok) ok++;
      }
      if (ok === done.length) toast.success("ย้อนกลับต้นทุนเดิมแล้ว"); else toast.error(`ย้อนกลับได้ ${ok}/${done.length} รายการ`);
      onSaved();
    }, { ms: 10_000 });
  };
  return { vals, setVals, busy, saveMany };
}

export function MissingCostPanel({ rows, canEdit, onSaved }: { rows: MissingSku[]; canEdit: boolean; onSaved: () => void }) {
  const { vals, setVals, busy, saveMany } = useSkuCostSave(onSaved);
  const [open, setOpen] = useState(true);
  const filled = useMemo(() => rows.filter((r) => (vals[r.skuId] ?? "").trim() !== ""), [rows, vals]);
  const top10Share = rows.slice(0, 10).reduce((a, r) => a + r.share, 0);

  if (!rows.length) return null;
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 sm:p-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-baseline justify-between gap-2 text-left">
        <span className="flex items-center gap-1.5 text-sm font-medium text-amber-900"><Icon name="warning" /> ขายดีแต่ยังไม่มีต้นทุน ({rows.length} รายการ)</span>
        <span className="text-xs text-amber-800">กรอก 10 ตัวแรก = คิดกำไรได้เพิ่ม {Math.round(top10Share * 100)}% ของยอด <Icon name={open ? "chevron-up" : "chevron-down"} /></span>
      </button>
      {open && (
        <>
          <ul className="mt-2 divide-y divide-amber-100">
            {rows.map((r) => (
              <li key={r.skuId} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <HoverImage url={r.image} size={32} previewSize={240} fallback={<span className="flex h-8 w-8 items-center justify-center rounded bg-white text-slate-300"><Icon name="package" /></span>} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-800">{r.code}</span>
                  <span className="block truncate text-xs text-slate-500">{r.name}{r.parentName ? ` · ${r.parentName}` : ""}</span>
                  {r.bom_suspect != null && (
                    <span className="block text-xs text-rose-600" title="ต้นทุนจากสูตรผลิตสูงกว่าราคาขายเฉลี่ย — มักเป็นปริมาณ/หน่วยในสูตรผิด ระบบจึงยังไม่ใช้คิดกำไร">
                      <Icon name="alert-triangle" /> สูตรผลิตคิดได้ {baht(r.bom_suspect)}/ชิ้น สูงกว่าราคาขาย — ตรวจสูตร{r.href ? <> · <a href={r.href} target="_blank" rel="noopener" className="underline">เปิดหน้ารุ่น</a></> : null}
                    </span>
                  )}
                </span>
                <span className="w-28 shrink-0 text-right text-xs text-slate-600"><span className="block text-sm text-slate-800">{baht(r.sales)}</span>{r.qty.toLocaleString("th-TH")} ชิ้น · {(r.share * 100).toFixed(1)}%</span>
                {canEdit ? (
                  <span className="flex shrink-0 items-center gap-1">
                    <MoneyInput value={vals[r.skuId] ?? ""} onChange={(v) => setVals((m) => ({ ...m, [r.skuId]: v }))} placeholder="ต้นทุน/ชิ้น"
                      className="h-8 w-24 rounded-lg border border-amber-300 bg-white px-2 text-right text-sm"
                      onKeyDown={(e) => { if (e.key === "Enter" && (vals[r.skuId] ?? "").trim()) void saveMany([r]); }} />
                    <button type="button" disabled={!(vals[r.skuId] ?? "").trim() || !!busy} onClick={() => void saveMany([r])}
                      className="h-8 rounded-lg bg-amber-600 px-2.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-40">{busy === r.skuId ? "…" : "บันทึก"}</button>
                  </span>
                ) : r.href ? (
                  <a href={r.href} target="_blank" rel="noopener" className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs text-amber-800 hover:bg-amber-100">เปิดหน้ารุ่น <Icon name="open" /></a>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-amber-800/80">บันทึกเข้า "ราคาซื้อ/ต้นทุน" ของ SKU (ทุกหน้าที่คิดต้นทุนใช้ค่านี้) · ไม่ใส่ = ระบบลองประมาณจากสูตรผลิตให้</p>
            {canEdit && filled.length > 1 && (
              <button type="button" disabled={!!busy} onClick={() => void saveMany(filled)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-600 px-3 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50">
                <Icon name="save" /> {busy === "all" ? "กำลังบันทึก…" : `บันทึกทั้งหมด (${filled.length})`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
