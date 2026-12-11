"use client";

/**
 * รวมใบสั่งขาย (เจ้าของสั่ง 2026-11-21 · เลือกจาก widget: รวม + เติมราคา + แยกคืนได้)
 *   ดูตัวอย่างก่อน (POST /api/so-orders/tidy action=preview — ไม่เขียนอะไร) → กดยืนยัน (action=merge)
 *   เลขแบบ ก (2026-12-11): ใบหลัก = เลขน้อยสุด · ใบอื่นเก็บเลขเดิม ขึ้นป้าย "รวมเข้า …" (ค้นเลขเก่าเจอ · แยกคืนได้จากใบหลัก)
 *   ไม่เลื่อนเลขใบถัดไปมาอุดช่องว่างแล้ว · ใบสั่งผลิตย้ายมาผูกใบหลัก
 *   ติ๊ก "เติมราคา" = รายการราคา 0 ใช้ราคาที่เคยขายล่าสุด (ลูกค้าเดียวกันก่อน)
 *   ไม่มีสิทธิ์ดูราคา (so.price.view) → เห็นตัวอย่างแต่ไม่เห็นยอดเงิน และกดรวมไม่ได้ (เซิร์ฟเวอร์กันซ้ำ)
 * ของกลาง: ERPModal · apiFetch · useToast · useT
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";

type Preview = {
  target_no: string; others: string[]; before_total: number | null; after_total: number | null; problems: string[]; price_hidden?: boolean;
  lines: { id: string; order_no: string; sku: string | null; name: string; qty: number; price: number | null; new_price: number | null; price_from: string | null; mo_no: string | null }[];
};
const money = (n: number | null) => "฿" + (Number(n) || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const num = (n: number | null) => (Number(n) || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });

export function SoMergeModal({ ids, onClose, onDone }: { ids: string[] | null; onClose: () => void; onDone: (r: { id: string; order_no: string }) => void }) {
  const toast = useToast();
  const t = useT();
  const [fill, setFill] = useState(true);
  const [p, setP] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = (ids ?? []).join(",");

  useEffect(() => {
    if (!ids?.length) return;
    setP(null); setErr(null);
    apiFetch("/api/so-orders/tidy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", ids, fill_prices: fill }) })
      .then((r) => r.json()).then((j) => { if (j.error) setErr(j.error); else setP(j.data as Preview); })
      .catch(() => setErr(t("โหลดตัวอย่างไม่สำเร็จ", "Couldn't load the preview")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fill]);

  const go = async () => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/so-orders/tidy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "merge", ids, fill_prices: fill }) });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || t("รวมใบไม่สำเร็จ", "Merge failed"));
      toast.success(t(`รวม ${j.merged + 1} ใบเป็น ${j.order_no} แล้ว${j.prices_filled ? ` · เติมราคา ${j.prices_filled} รายการ` : ""}`,
        `Merged ${j.merged + 1} orders into ${j.order_no}${j.prices_filled ? ` · filled ${j.prices_filled} prices` : ""}`));
      onDone({ id: j.id, order_no: j.order_no });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("รวมใบไม่สำเร็จ", "Merge failed")); }
    finally { setBusy(false); }
  };

  const hidden = !!p?.price_hidden;
  const filled = p?.lines.filter((l) => l.new_price != null).length ?? 0;
  const stillZero = p?.lines.filter((l) => !((l.price ?? 0) > 0) && l.new_price == null).length ?? 0;
  return (
    <ERPModal open={!!ids?.length} onClose={() => !busy && onClose()} size="lg" title={t("รวมใบสั่งขาย — ดูตัวอย่างก่อน", "Merge sales orders — preview first")}
      description={t("ยังไม่บันทึกจนกว่าจะกดยืนยัน · รวมแล้วแยกคืนได้จากใบหลัก", "Nothing is saved until you confirm · you can split them back from the main order")}
      footer={<>
        {!hidden && <label className="mr-auto flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} /> {t("เติมราคาที่ว่างจากราคาที่เคยขาย", "Fill empty prices from past sales")}</label>}
        <button onClick={onClose} disabled={busy} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
        <button onClick={() => void go()} disabled={busy || !p || p.problems.length > 0 || hidden} title={hidden ? t("ต้องมีสิทธิ์ดูราคาใบสั่งขายจึงรวมใบได้", "You need the sales order prices permission to merge") : undefined}
          className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
          {busy ? t("กำลังรวม…", "Merging…") : t(`ยืนยันรวม ${(p?.others.length ?? 0) + 1} ใบ`, `Merge ${(p?.others.length ?? 0) + 1} orders`)}</button>
      </>}>
      {err ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>
        : !p ? <div className="py-8 text-center text-sm text-slate-400">{t("กำลังคำนวณ…", "Calculating…")}</div> : (
        <div className="space-y-3">
          {p.problems.length > 0 && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{t("รวมไม่ได้", "Can't merge")}: {p.problems.join(" · ")}</div>}
          {hidden && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {t("ซ่อนราคา — คุณยังไม่มีสิทธิ์ \"ดูราคาใบสั่งขาย\" จึงรวมใบเองไม่ได้ · ขอให้หัวหน้าหรือแอดมินรวมให้ หรือเปิดสิทธิ์ให้",
              "Prices hidden — you don't have the \"Sales order prices\" permission, so you can't merge · ask a manager or admin to merge or grant it")}</div>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500">{t("ใบหลัก (เลขน้อยสุด)", "Main order (lowest no.)")}</div><div className="font-mono text-sm font-medium text-slate-800">{p.target_no}</div></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500">{t("รายการรวม", "Lines")}</div><div className="text-sm font-medium text-slate-800">{p.lines.length} {t("รายการ", "lines")}</div></div>
            {!hidden && <div className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500">{t("ยอดก่อน → หลัง", "Total before → after")}</div><div className="text-sm font-medium text-slate-800">{money(p.before_total)} → <span className="text-emerald-700">{money(p.after_total)}</span></div></div>}
            {!hidden && <div className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500">{t("ราคาที่เติม", "Prices filled")}</div><div className="text-sm font-medium text-slate-800">{filled} {t("รายการ", "lines")}{stillZero ? <span className="text-amber-700"> · {t("ว่าง", "empty")} {stillZero}</span> : ""}</div></div>}
          </div>
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[12px] text-sky-800">
            {t("เลขใบ: ใบอื่นเก็บเลขเดิม ขึ้นป้าย", "Numbers: the other orders keep their numbers, labelled")} <b className="font-medium">“{t("รวมเข้า", "merged into")} {p.target_no}”</b> · {t("ค้นเลขเก่าเจอ · เลขใบถัดไปไม่ถูกเลื่อน", "old numbers stay searchable · later numbers are not shifted")}
            <div className="mt-0.5 font-mono text-[11px] text-sky-700">{p.others.join(", ")}</div>
          </div>
          <div className="max-h-[45vh] overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500"><tr>
                <th className="px-2 py-1.5 text-left font-medium">#</th><th className="px-2 py-1.5 text-left font-medium">{t("สินค้า", "Product")}</th>
                <th className="hidden px-2 py-1.5 text-left font-medium sm:table-cell">{t("มาจาก", "From")}</th><th className="px-2 py-1.5 text-right font-medium">{t("จำนวน", "Qty")}</th>
                {!hidden && <th className="px-2 py-1.5 text-right font-medium">{t("ราคา", "Price")}</th>}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {p.lines.map((l, i) => (
                  <tr key={l.id}>
                    <td className="px-2 py-1.5 text-[11px] text-slate-400">{i + 1}</td>
                    <td className="px-2 py-1.5"><div className="text-slate-800">{l.name}</div><div className="text-[11px] text-slate-400"><code className="text-orange-700">{l.sku}</code>{l.mo_no ? ` · ${l.mo_no}` : ""}</div></td>
                    <td className="hidden px-2 py-1.5 font-mono text-[11px] text-slate-500 sm:table-cell">{l.order_no}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{num(l.qty)}</td>
                    {!hidden && <td className="px-2 py-1.5 text-right tabular-nums">
                      {(l.price ?? 0) > 0 ? num(l.price) : l.new_price != null
                        ? <span title={`${t("ราคาจาก", "Price from")} ${l.price_from}`}><span className="text-slate-300 line-through">0</span> <b className="font-medium text-emerald-700">{num(l.new_price)}</b><div className="text-[10px] text-slate-400">{t("จาก", "from")} {l.price_from}</div></span>
                        : <span className="text-amber-700">0 ({t("พิมพ์เอง", "type it")})</span>}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ERPModal>
  );
}
