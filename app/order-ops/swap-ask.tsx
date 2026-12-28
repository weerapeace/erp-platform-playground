"use client";

// 🔁 ถามตอนบันทึก "สินค้าไม่ตรงกับใบอื่น" + เติมตัวใหม่จากใบเดิมให้ (เจ้าของเลือกแบบ A + ข้อ 1-3 · 2026-12-27) — docs/order-swap.md
// ใช้ใน: ฟอร์มงานซ่อม / ของคืน (after-sales) · ฟอร์มคำสั่งพิเศษ (instruction-form) · ของกลาง: ERPModal · API swap/check + swap

import { useEffect, useRef, useState } from "react";
import { ERPModal, topModalZ } from "@/components/modal";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { formatDateTime } from "@/lib/date";
import type { SwapSource } from "@/lib/order-swap";
import { opsJson } from "./shared";

type Peer = { source: SwapSource; id: string; to_id: string | null; to_code: string; color: string | null; by: string | null; at: string | null; fixable: boolean };
type Check = { order_id: string | null; to: { id: string; code: string; color: string | null } | null; others: Peer[]; suggest: Peer | null };
export type SwapAskArgs = { source: SwapSource; id?: string | null; order_id?: string | null; order_no?: string | null; sku?: string | null; item_id?: string | null; qty?: number | null; to?: string };
/** fix = แก้ใบอื่นให้ตรง คืนตัวย้อนกลับ · ไม่มี = ไม่ต้องแก้ใบอื่น */
export type SwapAskResult = { go: boolean; fix?: () => Promise<() => Promise<void>> };

const check = (a: SwapAskArgs) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(a)) if (v != null && v !== "") q.set(k, String(v));
  return opsJson<Check>(`/api/order-ops/swap/check?${q.toString()}`);
};
const useSourceName = () => { const t = useT(); return (s: SwapSource) => (s === "instruction" ? t("คำสั่งพิเศษ", "Special instruction") : s === "repair" ? t("งานซ่อม", "Repair") : t("งานรับคืน", "Return")); };
const putBody = (order_id: string, sets: { source: SwapSource; id: string; to_sku_id: string | null }[]) => ({ method: "PATCH", body: JSON.stringify({ order_id, sets }) });

/** ask() ก่อนบันทึก → รอคนเลือก · วาง node ไว้ในฟอร์ม */
export function useSwapAsk() {
  const t = useT();
  const toast = useToast();
  const name = useSourceName();
  const [open, setOpen] = useState<{ d: Check; source: SwapSource; z?: number } | null>(null);
  const done = useRef<((r: SwapAskResult) => void) | null>(null);
  const finish = (r: SwapAskResult) => { setOpen(null); done.current?.(r); done.current = null; };
  useEffect(() => () => { done.current?.({ go: false }); done.current = null; }, []);

  const ask = async (a: SwapAskArgs): Promise<SwapAskResult> => {
    let d: Check;
    try { d = await check(a); }
    catch { toast.warning(t("เช็กกับใบอื่นของออเดอร์นี้ไม่ได้ — จะบันทึกใบนี้ต่อให้ ดูในศูนย์ออเดอร์อีกครั้งว่าตรงกันไหม", "Couldn't compare with this order's other records. Saving anyway; check the order page to confirm they match")); return { go: true }; }
    if (!d.others.length) return { go: true };
    const top = topModalZ();
    return new Promise((resolve) => { done.current = resolve; setOpen({ d, source: a.source, z: top > 50 ? top + 10 : undefined }); });
  };

  const d = open?.d, fixable = d?.others.filter((o) => o.fixable) ?? [];
  const canFix = !!d?.to && !!d.order_id && fixable.length > 0;
  const fixAll = () => {
    if (!d?.to || !d.order_id) return;
    const { order_id, to } = d as { order_id: string; to: { id: string } };
    finish({ go: true, fix: async () => {
      await opsJson("/api/order-ops/swap", putBody(order_id, fixable.map((o) => ({ source: o.source, id: o.id, to_sku_id: to.id }))));
      return async () => { const back = fixable.filter((o) => o.to_id); if (back.length) await opsJson("/api/order-ops/swap", putBody(order_id, back.map((o) => ({ source: o.source, id: o.id, to_sku_id: o.to_id })))); };
    } });
  };
  const btn = "h-11 rounded-lg border border-slate-200 px-4 text-sm sm:h-9";
  const node = open && d ? (
    <ERPModal open onClose={() => finish({ go: false })} size="md" defaultExpanded={false} zIndex={open.z} title={t("สินค้าไม่ตรงกับใบอื่น", "Item doesn't match the other records")}
      description={t("ออเดอร์เดียวกันควรส่งตัวเดียวกัน — ไม่ตรงกัน ระบบจะยังไม่ตัดสต๊อก", "Records of the same order should name the same item. Stock stays on hold until they match")}
      footer={<div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => finish({ go: false })} className={btn}>{t("กลับไปแก้", "Go back")}</button>
        <button type="button" onClick={() => finish({ go: true })} className={btn}>{t("บันทึกแค่ใบนี้", "Save this one only")}</button>
        {canFix && <button type="button" onClick={fixAll} className="h-11 rounded-lg bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-700 sm:h-9">{fixable.length === d.others.length ? t(`ใช้ ${d.to!.code} ทุกใบ`, `Use ${d.to!.code} on all`) : t(`แก้ใบที่ยังไม่ส่งเป็น ${d.to!.code}`, `Use ${d.to!.code} on unsent ones`)}</button>}
      </div>}>
      <div className="divide-y divide-slate-100 text-sm">
        <div className="flex flex-wrap justify-between gap-2 py-2.5"><span>{t("ใบนี้", "This one")} ({name(open.source)})</span><b className="font-medium text-sky-700"><span className="font-mono">{d.to?.code}</span> {d.to?.color}</b></div>
        {d.others.map((o) => (
          <div key={o.source + o.id} className="flex flex-wrap justify-between gap-2 py-2.5">
            <span>{name(o.source)}<span className="block text-xs text-slate-500">{[o.by && t(`${o.by} ใส่ไว้`, `Set by ${o.by}`), o.at && formatDateTime(o.at)].filter(Boolean).join(" · ")}</span>
              {!o.fixable && <span className="block text-xs text-amber-700">{t("ส่งหรือตัดสต๊อกไปแล้ว — ไม่แก้ให้", "Already sent or deducted — won't be changed")}</span>}</span>
            <span><span className="font-mono">{o.to_code}</span> {o.color}</span>
          </div>
        ))}
      </div>
    </ERPModal>
  ) : null;
  return { ask, node };
}

/** ใบใหม่ที่ยังไม่เลือกตัวใหม่ → เติมจากใบอื่นของออเดอร์ให้ (เอาออกได้ · คนเลือกเองแล้วไม่ทับ) */
export function SwapPrefill({ args, value, onFill }: { /** null = ไม่ต้องเติม */ args: SwapAskArgs | null; value: string; onFill: (v: { sku_id: string; sku_code: string }) => void }) {
  const t = useT();
  const name = useSourceName();
  const [from, setFrom] = useState<Peer | null>(null);
  const cur = useRef({ value, onFill, from }); cur.current = { value, onFill, from };
  const key = args && (args.order_id || (args.order_no ?? "").trim().length >= 4) && args.sku ? JSON.stringify([args.source, args.id, args.order_id, args.order_no, args.sku]) : "";
  useEffect(() => {
    const c = cur.current;
    let had = c.value;
    if (c.from && c.value === c.from.to_code) { c.onFill({ sku_id: "", sku_code: "" }); had = ""; }   // เปลี่ยนออเดอร์/สินค้า = ของที่เติมไว้ไม่ใช่แล้ว
    setFrom(null);
    if (!key || had) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      const [source, id, order_id, order_no, sku] = JSON.parse(key) as [SwapSource, string | null, string | null, string | null, string];
      check({ source, id, order_id, order_no, sku }).then((d) => {
        if (!alive || !d.suggest?.to_id || cur.current.value) return;
        cur.current.onFill({ sku_id: d.suggest.to_id, sku_code: d.suggest.to_code }); setFrom(d.suggest);
      }).catch(() => {});   // ตัวช่วยเติม — ไม่ได้ก็เลือกเอง (ตอนบันทึกยังเช็กอีกรอบ)
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [key]);
  if (!from || value !== from.to_code) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs text-indigo-800">
      <Icon name="sparkles" className="h-3.5 w-3.5" /><span>{t(`เติม ${from.to_code} จาก${name(from.source)}ให้แล้ว`, `Filled ${from.to_code} from: ${name(from.source)}`)}{from.by ? ` (${from.by})` : ""}</span>
      <button type="button" onClick={() => { setFrom(null); onFill({ sku_id: "", sku_code: "" }); }} className="ml-auto rounded-md border border-indigo-200 bg-white px-2 py-0.5 hover:bg-indigo-100">{t("เอาออก", "Remove")}</button>
    </div>
  );
}
