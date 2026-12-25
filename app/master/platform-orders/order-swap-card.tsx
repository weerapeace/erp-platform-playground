"use client";

// 🔁 การ์ด "สินค้าที่ส่งจริง" + "สต๊อกของใบนี้" บนสุดของรายละเอียดออเดอร์ (เจ้าของเลือกแบบ A 2026-12-25) — docs/order-swap.md
// ข้อมูล/บันทึก: /api/order-ops/swap (อ่านจากคำสั่งพิเศษ + งานซ่อม/คืน ไม่ต้องกรอกซ้ำ) · ยกเลิกแล้วย้อนกลับได้

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { r2ImageUrl } from "@/lib/r2-image";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { ConfirmDialog } from "@/components/modal";
import type { ExternalStep, OrderSwap, SwapPhase, SwapSource } from "@/lib/order-swap";
import type { SwapModalItem } from "./order-swap-modal";

const OrderSwapModal = dynamic(() => import("./order-swap-modal").then((m) => m.OrderSwapModal), { ssr: false });

type Side = { id: string | null; code: string | null; name: string | null; color: string | null; image_key: string | null; on_hand: number | null; pending: number };
type SwapView = OrderSwap & { from: Side; to: Side; steps: ExternalStep[] };
type Data = { phase: SwapPhase; status: string; packed: boolean; can_edit: boolean; platform_wh: boolean; ledger_on?: boolean; tool?: "zort" | "bigseller" | null; swaps: SwapView[]; moves?: { sku: string | null; delta: number; kind: string; at: string }[] };
const TOOL = { zort: "ZORT", bigseller: "BigSeller" } as const;

export function OrderSwapCard({ orderId, items, reloadKey, onChanged }: { orderId: string; items: SwapModalItem[]; reloadKey: number; onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ swap: SwapView | null; startTo?: { id: string; code: string; item_id: string | null } } | null>(null);
  const [cancel, setCancel] = useState<SwapView | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/order-ops/swap?order_id=${encodeURIComponent(orderId)}`); const j = await r.json();
      if (!r.ok || j.error) throw new Error(t(j.error ?? "โหลดไม่สำเร็จ", j.error_en ?? j.error ?? "Couldn't load"));
      setD(j as Data); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [orderId, t]);
  useEffect(() => { void load(); }, [load, reloadKey]);

  const send = async (method: string, body: Record<string, unknown>) => {
    const r = await apiFetch("/api/order-ops/swap", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: orderId, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(t(j.error ?? "บันทึกไม่สำเร็จ", j.error_en ?? j.error ?? "Couldn't save"));
  };
  const refresh = () => { void load(); onChanged(); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); refresh(); return true; } catch (e) { toast.error((e as Error).message); return false; } finally { setBusy(false); } };
  /** ค่าเดิมของทุกใบ (ไว้ย้อนกลับ) — ใบที่ไม่รู้รหัสตัวใหม่ย้อนไม่ได้ */
  const setsOf = (s: SwapView) => s.records.filter((r) => r.to_id).map((r) => ({ source: r.source, id: r.id, to_sku_id: r.to_id, qty: r.source === "return" ? undefined : r.qty ?? undefined, reason: r.source === "return" ? undefined : r.reason ?? "", item_id: r.item_id ?? undefined }));

  const saved = (before: SwapView | null, created?: { source: SwapSource; id: string }) => {
    setEdit(null); refresh();
    toast.undo(t("บันทึกสินค้าที่ส่งจริงแล้ว", "Shipped item saved"), async () => {
      await run(() => (before ? send("PATCH", { sets: setsOf(before) }) : send("DELETE", { records: created ? [created] : [] })));
    });
  };
  const doCancel = async () => {
    const s = cancel; if (!s) return;
    if (await run(() => send("DELETE", { records: s.records.map((r) => ({ source: r.source, id: r.id })) }))) {
      setCancel(null);
      toast.undo(t("ยกเลิกการเปลี่ยนสินค้าแล้ว", "Item change cancelled"), async () => { await run(() => send("PATCH", { sets: setsOf(s) })); });
    }
  };

  if (err) return <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800"><span><Icon value="i:alert-triangle" className="mr-1" />{err}</span><button type="button" onClick={() => void load()} className="underline">{t("ลองใหม่", "Retry")}</button></div>;
  if (!d) return null;   // การ์ดเสริม — ระหว่างโหลดไม่ดันหน้า
  const swaps = d.swaps.filter((s) => !s.same);
  const modal = edit && <OrderSwapModal orderId={orderId} phase={edit.swap?.phase ?? d.phase} packed={d.packed} items={items} swap={edit.swap} startTo={edit.startTo} onClose={() => setEdit(null)} onSaved={(u) => saved(edit.swap, u.created)} />;
  const free = items.some((i) => !swaps.some((s) => s.phase === d.phase && !s.shipped_at && (s.item_id === i.id || !s.item_id)));   // ยังมีชิ้นที่ไม่ได้เปลี่ยน
  const addBtn = d.can_edit && !(d.phase === "before" && d.platform_wh) && free && (
    <button type="button" onClick={() => setEdit({ swap: null })} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50"><Icon value="i:refresh" />{t("เปลี่ยนสินค้า", "Change item")}</button>
  );
  if (!swaps.length) return addBtn ? <div className="mb-4">{addBtn}{modal}</div> : null;

  const Item = ({ s, label, strong }: { s: Side; label: string; strong?: boolean }) => (
    <div className={`flex min-w-0 flex-1 gap-3 rounded-lg border p-2.5 ${strong ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
      <HoverImage url={r2ImageUrl(s.image_key, 480)} size={56} previewSize={320} rounded="rounded-lg" />
      <div className="min-w-0 text-xs"><div className={strong ? "font-medium text-emerald-800" : "text-slate-500"}>{label}</div><div className="font-mono text-sm text-slate-900">{s.code ?? "—"}</div><div className="truncate text-slate-500">{[s.color, s.name].filter(Boolean).join(" · ")}</div></div>
    </div>
  );
  const problem = (s: SwapView) => s.problem === "conflict" ? t(`ข้อมูลไม่ตรงกัน: ${s.records.map((r) => `${src(r.source)} = ${r.to_code}`).join(" · ")} — กด "แก้สินค้า" เลือกตัวที่ถูก ระบบจะแก้ให้ตรงกันทุกที่`, `Records disagree: ${s.records.map((r) => `${src(r.source)} = ${r.to_code}`).join(" · ")} — use Edit to pick the right one and fix them all`)
    : s.problem === "no_line" ? t("ไม่รู้ว่าเปลี่ยนชิ้นไหนของออเดอร์ — กด \"แก้สินค้า\" แล้วเลือกชิ้น", "Unclear which order item was changed — use Edit to choose it")
    : t(`ไม่พบรหัส ${s.to_code} ในระบบ — กด "แก้สินค้า" แล้วเลือกใหม่`, `Code ${s.to_code} isn't in the system — use Edit to pick again`);
  const src = (x: SwapSource) => (x === "instruction" ? t("คำสั่งพิเศษ", "Special instruction") : x === "repair" ? t("งานซ่อม/เปลี่ยน", "Repair/exchange") : t("งานรับคืน", "Return"));
  const srcHref = (x: SwapSource) => (x === "instruction" ? "/order-ops/instructions" : x === "repair" ? "/order-ops/after-sales" : "/order-ops/returns");
  const kind = (m: { kind: string; delta: number }) => m.kind === "online_return" ? t("รับของคืน", "Returned") : m.kind === "online_swap" ? t("ส่งสินค้าที่เปลี่ยน", "Changed item sent") : m.kind === "platform_order_cancel" ? t("ยกเลิกออเดอร์", "Order cancelled") : t("ส่งออเดอร์", "Order shipped");

  return (
    <div className="mb-4 space-y-3">
      {swaps.map((s) => {
        const onlyNote = s.phase === "after" && s.records.every((r) => r.source === "instruction");
        const tool = d.tool ? TOOL[d.tool] : null, main = s.records[0];
        return (
          <div key={s.key} className="grid gap-3 md:grid-cols-2">
            <section className="rounded-xl border border-amber-300 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-800"><Icon value="i:package" className="mr-1.5 text-slate-400" />{t("สินค้าที่ส่งจริง", "Item actually shipped")}{s.qty > 1 && ` ×${s.qty}`}</h2>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{t("ออเดอร์พิเศษ: เปลี่ยนสินค้า", "Special order: item changed")}</span>
              </div>
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <Item s={s.from} label={s.phase === "before" ? t("ลูกค้าสั่ง", "Ordered") : t("ส่งไปรอบแรก", "Sent first")} />
                <Icon value="i:chevron-right" size={20} className="mx-auto shrink-0 rotate-90 text-slate-400 sm:rotate-0" />
                <Item s={s.to} label={s.phase === "before" ? t("ส่งจริง", "Actually ships") : s.shipped_at ? t("ส่งตัวใหม่แล้ว", "New item sent") : t("จะส่งตัวใหม่", "New item to send")} strong />
              </div>
              {s.problem && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700"><Icon value="i:alert-triangle" className="mr-1" />{problem(s)}</p>}
              <p className="mt-3 text-xs text-slate-600">{t("เหตุผล", "Reason")}: {main.reason || "—"}</p>
              <p className="mt-1 text-[11px] text-slate-500">{main.by ?? "—"} · {main.at ? formatDateTime(main.at) : "—"} · {t("จาก", "from")} {s.records.map((r, i) => <span key={r.id}>{i > 0 && " + "}<Link href={srcHref(r.source)} className="text-sky-700 hover:underline">{src(r.source)}</Link>{r.trial && ` (${t("ทดลอง", "trial")})`}</span>)}</p>
              {d.can_edit && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(!(s.phase === "before" && d.phase === "after") || s.problem === "no_line") && <button type="button" disabled={busy} onClick={() => setEdit({ swap: s })} className="h-8 rounded-lg border border-slate-200 px-3 text-xs hover:bg-slate-50 disabled:opacity-50"><Icon value="i:pencil" className="mr-1" />{t("แก้สินค้า", "Edit item")}</button>}
                  {!(s.phase === "before" && d.phase === "after") && !s.shipped_at && <button type="button" disabled={busy} onClick={() => setCancel(s)} className="h-8 rounded-lg border border-rose-200 px-3 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50">{t("ยกเลิกการเปลี่ยน", "Cancel change")}</button>}
                  {onlyNote && s.to_id && <button type="button" disabled={busy} onClick={() => setEdit({ swap: null, startTo: { id: s.to_id!, code: s.to_code, item_id: s.item_id } })} className="h-8 rounded-lg border border-sky-200 px-3 text-xs text-sky-700 hover:bg-sky-50">{t("เปิดงานส่งตัวใหม่", "Open a job to send it")}</button>}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
              <h2 className="mb-3 text-sm font-semibold text-slate-800"><Icon value="i:arrows-exchange" className="mr-1.5 text-slate-400" />{t("สต๊อกของใบนี้", "Stock for this order")}</h2>
              <ul className="space-y-1.5">
                {s.problem ? <li>{t("ยังไม่ตัดสต๊อกของตัวที่เปลี่ยน จนกว่าจะแก้ข้อมูลให้ตรงกัน", "Stock for the changed item is on hold until the records are fixed")}</li> : s.phase === "before" ? <>
                  <li><b className="font-mono">{s.from.code}</b> — {t("ไม่ตัด (ไม่ได้ส่งออก)", "not deducted (not shipped)")}</li>
                  <li><b className="font-mono">{s.to.code}</b> — {t(`ตัด ${s.qty} ชิ้นตอนส่ง`, `deduct ${s.qty} when shipped`)}{s.to.on_hand != null && ` · ${t("คลังออนไลน์เหลือ", "online stock")} ${s.to.on_hand}`}</li>
                </> : <>
                  <li><b className="font-mono">{s.from.code}</b> — {s.returned_at ? t("กลับเข้าสต๊อกแล้ว", "back in stock") : t("เข้าสต๊อกเมื่อของกลับมา ตรวจแล้วสภาพดี และกด \"รับเข้าสต๊อก\" ในงานรับคืน", "goes back to stock once returned, checked good, and \"Receive into stock\" is pressed in Returns")}</li>
                  <li><b className="font-mono">{s.to.code}</b> — {s.shipped_at ? t(`ส่งแล้ว ตัด ${s.qty} ชิ้น`, `sent, deduct ${s.qty}`) : onlyNote ? t("ยังเป็นแค่โน้ต — ต้องเปิดงานส่งตัวใหม่ก่อน", "only a note so far — open a job to send it") : t(`ตัด ${s.qty} ชิ้นเมื่องานซ่อมเป็น "ส่งคืนลูกค้าแล้ว"`, `deduct ${s.qty} when the job is marked "Sent back"`)}{s.to.on_hand != null && ` · ${t("คลังออนไลน์เหลือ", "online stock")} ${s.to.on_hand}`}</li>
                </>}
              </ul>
              {!!d.moves?.length && <div className="mt-2 border-t border-slate-100 pt-2"><div className="text-slate-500">{t("ลงสมุดสต๊อกแล้ว", "Already in the stock ledger")}</div>{d.moves.map((m, i) => <div key={i} className="flex justify-between gap-2"><span><span className="font-mono">{m.sku}</span> · {kind(m)}</span><b className={m.delta < 0 ? "text-rose-600" : "text-emerald-600"}>{m.delta > 0 ? "+" : ""}{m.delta}</b></div>)}</div>}
              {!d.ledger_on && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-800"><Icon value="i:alert-triangle" className="mr-1" />{tool ? t(`ERP ยังไม่ตัดสต๊อกออนไลน์เอง — ตอนนี้ ${tool} ตัดตามรหัสเดิมจากร้าน ต้องไปแก้ใน ${tool} เอง`, `ERP doesn't deduct online stock yet — ${tool} deducts the original shop code, so fix it in ${tool}`) : t("ERP ยังไม่ตัดสต๊อกออนไลน์เอง (ปิดอยู่)", "ERP online stock deduction is off")}</p>}
              {tool && s.steps.length > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <div className="mb-1 font-medium text-slate-800">{t(`สิ่งที่ต้องแก้ใน ${tool}`, `What to change in ${tool}`)}</div>
                  <ol className="list-decimal space-y-0.5 pl-5">{s.steps.map((x) => <li key={x.code + x.when}><span className="font-mono">{x.code}</span> <b className={x.delta < 0 ? "text-rose-600" : "text-emerald-600"}>{x.delta > 0 ? "+" : ""}{x.delta}</b> {x.when === "now" ? "" : x.when === "ship" ? t("(ตอนส่งตัวใหม่)", "(when the new item is sent)") : t("(เมื่อรับของคืนสภาพดี)", "(when returned in good condition)")}</li>)}</ol>
                  <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={s.ext_done} disabled={!d.can_edit || busy} onChange={(e) => { const done = e.target.checked; void run(() => send("PATCH", { external: { source: main.source, id: main.id, done } })); }} className="h-4 w-4" />{t(`แก้ใน ${tool} ครบแล้ว`, `All changed in ${tool}`)}</label>
                </div>
              )}
            </section>
          </div>
        );
      })}
      {addBtn}
      {modal}
      <ConfirmDialog open={!!cancel} onClose={() => setCancel(null)} loading={busy} variant="danger" title={t("ยกเลิกการเปลี่ยนสินค้า?", "Cancel the item change?")}
        message={cancel ? t(`กลับไปใช้ ${cancel.from.code} ตามที่ลูกค้าสั่ง · ย้อนกลับได้จากแจ้งเตือนมุมจอ`, `Back to ${cancel.from.code} as ordered · you can undo from the notice`) : ""}
        confirmText={t("ยกเลิกการเปลี่ยน", "Cancel change")} onConfirm={() => void doCancel()} />
    </div>
  );
}
