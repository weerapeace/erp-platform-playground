"use client";

/**
 * 💌 พิมพ์การ์ดของขวัญจากหมายเหตุออเดอร์ — /print/order-gift-cards?ids=<การ์ด,...>
 *   แบบพิมพ์: A4 หลายใบ (มีเส้นประให้ตัด) · 1 ใบต่อแผ่น (กระดาษขนาดการ์ด) · การ์ดคนละขนาดแยกหน้าให้เอง
 *   🧾 A5 แผ่นละ 4 ใบ (สเปก 7 ธ.ค.): ช่องที่เหลือของแผ่นสุดท้าย เติมการ์ดวันนี้ที่ยังไม่พิมพ์ → ข้อความสำเร็จรูป
 *       ดูก่อนพิมพ์ได้ทุกช่อง: สลับ ⇄ / แก้ข้อความ / เอาออก · เส้นตัดชัด (lib/gift-card-design cardsA5x4Html)
 *   กดพิมพ์ = ติ๊ก "พิมพ์แล้ว" ทุกใบในชุด (รวมใบที่เติม · กันพิมพ์ซ้ำ) · พิมพ์ไม่ออกกด "เอาติ๊กออก" ได้ · บันทึกประวัติพิมพ์ (usePrintLog · gift_card)
 * ของกลาง: lib/gift-card-design (cardsPrintHtml / cardsA5x4Html — สูตรเดียวกับตัวออกแบบ) · PrintFrame + printReportHtmlInNewWindow · usePrintLog
 * ข้อมูล: /api/order-gift-cards?ids= · ?view=fill · /api/order-ops?t=options (ข้อความสำเร็จรูป) · POST printed/unprint (audit) · สิทธิ์ order_ops.view (ติ๊กพิมพ์ = order_ops.edit)
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { LoadingState } from "@/components/state-views";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { usePrintLog } from "@/components/report/use-print-log";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { acceptsMessage, builtinTemplates, cardsA5x4Html, cardsPrintHtml, cleanDoc, fillTexts, isFolded, planA5Slots, roleTexts, A5X4, type A5Slot, type CardDoc, type CardPrintMode } from "@/lib/gift-card-design";
import { usePrintClipMasks } from "@/components/card-designer/card-layers";
import { sheetGrid, type GiftCardConfig } from "@/lib/website-gift-cards";

type Card = { id: string; order_no: string | null; doc: CardDoc; printed_at: string | null };
type Mode = CardPrintMode | "a5x4";

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const canEdit = usePermission("order_ops.edit");
  const ids = useMemo(() => (sp.get("ids") ?? "").split(",").filter(Boolean), [sp]);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // ค่าเริ่ม = A5 แผ่นละ 4 ใบ (สเปก 7 ธ.ค.) · จำแบบที่เลือกล่าสุดต่อเครื่อง
  const [mode, setModeState] = useState<Mode>(() => {
    const q = sp.get("mode");
    if (q === "a5x4" || q === "sheet" || q === "single") return q;
    const m = typeof window !== "undefined" ? window.localStorage.getItem("gift-card-print-mode") : null;
    return m === "sheet" || m === "single" ? m : "a5x4";
  });
  const setMode = (m: Mode) => { setModeState(m); try { window.localStorage.setItem("gift-card-print-mode", m); } catch { /* ไม่จำก็ได้ */ } };
  const [marked, setMarked] = useState(false);
  const [flipInside, setFlipInside] = useState(false);
  // A5 แผ่นละ 4 ใบ: ตัวเติม + ช่องที่ผู้ใช้แก้แล้ว
  const [extras, setExtras] = useState<Card[]>([]);
  const [presets, setPresets] = useState<string[]>([]);
  const [slots, setSlots] = useState<A5Slot<Card>[] | null>(null);
  const [editAt, setEditAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!ids.length) { setCards([]); return; }
    try {
      const res = await apiFetch(`/api/order-gift-cards?ids=${ids.join(",")}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "โหลดการ์ดไม่สำเร็จ");
      setCards((j.cards as Card[]).map((c) => ({ ...c, doc: cleanDoc(c.doc) })));
    } catch (e) { setErr((e as Error).message); }
  }, [ids]);
  useEffect(() => { void load(); }, [load]);

  // โหลดตัวเติม (ครั้งเดียวตอนเลือกโหมด A5)
  useEffect(() => {
    if (mode !== "a5x4" || !cards) return;
    let live = true;
    void Promise.all([
      apiFetch(`/api/order-gift-cards?view=fill&exclude=${cards.map((c) => c.id).join(",")}`).then((r) => r.json()).catch(() => ({})),
      apiFetch("/api/order-ops?t=options").then((r) => r.json()).catch(() => ({})),
    ]).then(([f, o]) => {
      if (!live) return;
      const ex = ((f.cards ?? []) as Card[]).map((c) => ({ ...c, doc: cleanDoc(c.doc) })).filter((c) => !isFolded(c.doc));
      const ps = ((o.options ?? []) as { kind: string; label: string; is_active: boolean; sort_order: number }[])
        .filter((x) => x.kind === "card_phrase" && x.is_active && !x.label.includes("{")).sort((a, b) => a.sort_order - b.sort_order).map((x) => x.label);
      setExtras(ex); setPresets(ps);
      setSlots((cur) => cur ?? planA5Slots(cards.filter((c) => !isFolded(c.doc)), ex, ps));
    });
    return () => { live = false; };
  }, [cards, mode]);

  // ช่องข้อความสำเร็จรูป = ยืมหน้าตาการ์ดในชุดที่กรอกข้อความได้ · ทั้งชุดเป็นการ์ดสำเร็จรูป = ใช้การ์ดเรียบ (ไม่งั้นข้อความไปทับลาย)
  const base = useMemo(() => {
    const flat = (cards ?? []).filter((c) => !isFolded(c.doc));
    if (!flat.length) return null;
    return flat.find((c) => acceptsMessage(c.doc))?.doc ?? builtinTemplates().find((x) => x.id === "builtin:plain")?.doc ?? null;
  }, [cards]);
  const presetDoc = useCallback((text: string) => (base ? fillTexts(base, { message: text, to: "", from: "" }) : null), [base]);
  const slotDoc = useCallback((s: A5Slot<Card>): CardDoc | null => (s.kind === "picked" || s.kind === "extra" ? s.card.doc : s.kind === "preset" ? presetDoc(s.text) : null), [presetDoc]);
  /** การ์ดจริงที่จะพิมพ์ในชุดนี้ (ติ๊กพิมพ์แล้ว + บันทึกประวัติ) */
  const printCards = useMemo(() => {
    if (mode !== "a5x4" || !slots) return cards ?? [];
    const folded = (cards ?? []).filter((c) => isFolded(c.doc));
    return [...slots.flatMap((s) => (s.kind === "picked" || s.kind === "extra" ? [s.card] : [])), ...folded];
  }, [cards, mode, slots]);

  const trackPrint = usePrintLog("gift_card", printCards.map((c) => ({ doc_id: c.id, doc_no: c.order_no })));
  // ชั้นตัดตามชั้นล่าง (รอบ 4 ข้อ 15): ทำรูปมาสก์ก่อน แล้วค่อยประกอบใบพิมพ์
  const maskDocs = useMemo(() => (mode === "a5x4" && slots ? slots.map(slotDoc).filter((d): d is CardDoc => !!d) : (cards ?? []).map((c) => c.doc)), [cards, mode, slots, slotDoc]);
  const { clipMask } = usePrintClipMasks(maskDocs);
  const html = useMemo(() => {
    if (!cards) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const r2ToUrl = (k: string) => { const u = r2ImageUrl(k, 1600); return u ? origin + u : null; };
    if (mode === "a5x4") return slots ? cardsA5x4Html(slots.map(slotDoc), { r2ToUrl, origin, title: `การ์ด A5 แผ่นละ 4 ใบ · ${printCards.length} ใบ`, clipMask }) : "";
    return cardsPrintHtml(cards.map((c) => c.doc), mode, { r2ToUrl, origin, title: `การ์ดของขวัญ ${cards.length} ใบ`, flipInside, clipMask });
  }, [cards, mode, flipInside, slots, slotDoc, printCards.length, clipMask]);

  const mark = async (printed: boolean) => {
    if (!printCards.length || !canEdit) return;
    try {
      const res = await apiFetch("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: printed ? "printed" : "unprint", ids: printCards.map((c) => c.id) }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      setMarked(printed);
      toast.success(printed ? `ติ๊ก "พิมพ์แล้ว" ${j.count} ใบ` : "เอาติ๊กพิมพ์แล้วออก");
    } catch (e) { toast.error((e as Error).message); }
  };
  const print = () => {
    if (!html) return;
    printReportHtmlInNewWindow(html);
    trackPrint("print");
    if (!marked) void mark(true);
  };

  // ── แก้ช่องบนแผ่น A5 ──
  const used = new Set((slots ?? []).flatMap((s) => (s.kind === "picked" || s.kind === "extra" ? [s.card.id] : [])));
  const swap = (i: number) => setSlots((cur) => {
    if (!cur) return cur;
    const s = cur[i];
    let next: A5Slot<Card>;
    const freeExtra = extras.find((c) => !used.has(c.id));
    if (s.kind === "preset" && presets.length) {
      const k = presets.indexOf(s.text);
      next = k >= 0 && k < presets.length - 1 ? { kind: "preset", text: presets[k + 1] } : freeExtra ? { kind: "extra", card: freeExtra } : { kind: "preset", text: presets[0] };
    } else if (freeExtra) next = { kind: "extra", card: freeExtra };
    else if (presets.length) next = { kind: "preset", text: presets[0] };
    else return cur;
    return cur.map((x, j) => (j === i ? next : x));
  });
  const removeAt = (i: number) => setSlots((cur) => (cur ? cur.map((x, j) => (j === i ? { kind: "empty" } : x)) : cur));
  const setText = (i: number, text: string) => setSlots((cur) => (cur ? cur.map((x, j) => (j === i ? { kind: "preset", text } : x)) : cur));
  const refill = () => setSlots(cards ? planA5Slots(cards.filter((c) => !isFolded(c.doc)), extras, presets) : null);

  const first = cards?.[0]?.doc;
  const g = first ? sheetGrid({ size: { preset: "custom", w: first.w, h: first.h } } as GiftCardConfig) : null;
  const already = printCards.filter((c) => c.printed_at).length;
  const foldN = (cards ?? []).filter((c) => isFolded(c.doc)).length;
  const sheets = slots ? Math.ceil(slots.length / A5X4.per) : 0;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:px-6">
        <button onClick={() => (window.history.length > 1 ? router.back() : router.push("/order-ops/instructions?tab=all&kind=card"))} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50">← กลับ</button>
        <span className="text-sm text-slate-600">การ์ดของขวัญ · {cards ? `${printCards.length} ใบ` : "กำลังโหลด…"}{first ? ` · ${first.w / 10} × ${first.h / 10} ซม.` : ""}{already ? ` · เคยพิมพ์แล้ว ${already} ใบ` : ""}</span>
        <span className="inline-flex flex-wrap overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
          {([["a5x4", "A5 แผ่นละ 4 ใบ (เติมช่องว่าง)"], ["sheet", g && g.cols * g.rows > 0 ? `A4 แผ่นละ ${g.cols * g.rows} ใบ (มีเส้นตัด)` : "A4 (การ์ดใหญ่เกิน — ใบละแผ่น)"], ["single", "1 ใบต่อแผ่น (กระดาษขนาดการ์ด)"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setMode(k); setMarked(false); }} className={`h-9 px-3 ${mode === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{l}</button>
          ))}
        </span>
        <div className="flex-1" />
        {marked && canEdit && <button onClick={() => void mark(false)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50" title="พิมพ์ไม่ออก/ต้องพิมพ์ใหม่">↩ เอาติ๊ก &quot;พิมพ์แล้ว&quot; ออก</button>}
        <button onClick={print} disabled={!html || (!printCards.length && !(slots ?? []).some((s) => s.kind === "preset"))} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์การ์ด</button>
      </div>
      <p className="no-print px-4 pt-3 text-xs text-slate-500 sm:px-6">ตอนพิมพ์ให้ตั้ง &quot;ขนาดจริง (100%)&quot; / ปิด &quot;ย่อให้พอดีหน้า&quot;{mode === "a5x4" ? " · กระดาษ A5" : ""} · กดพิมพ์แล้วระบบติ๊กว่าการ์ดชุดนี้พิมพ์แล้วให้เอง (กันพิมพ์ซ้ำ)</p>

      {mode === "a5x4" && (
        <div className="no-print mx-4 mt-3 rounded-lg border border-slate-200 bg-white p-3 sm:mx-6">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-slate-800">ช่องบนแผ่น A5 · {sheets} แผ่น · {slots?.length ?? 0} ช่อง</p>
            <span className="text-xs text-slate-500">ช่องที่เหลือเติมให้เอง: การ์ดวันนี้ที่ยังไม่พิมพ์ ({extras.length}) → ข้อความสำเร็จรูป ({presets.length})</span>
            <button type="button" onClick={refill} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"><Icon name="refresh" /> เติมใหม่</button>
          </div>
          {foldN > 0 && <p className="mb-2 rounded bg-sky-50 px-2 py-1 text-xs text-sky-900">การ์ดพับ {foldN} ใบ ไม่ลงช่อง A5 — พิมพ์แยกด้วยโหมด A4</p>}
          {!slots ? <LoadingState label="กำลังจัดช่อง…" boxClassName="text-sm text-slate-400" /> : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {slots.map((s, i) => {
                const tag = s.kind === "picked" ? { t: "ใบที่เลือก", c: "bg-slate-800 text-white" } : s.kind === "extra" ? { t: "เติม: การ์ดวันนี้", c: "bg-amber-100 text-amber-900" } : s.kind === "preset" ? { t: "เติม: ข้อความสำเร็จรูป", c: "bg-sky-100 text-sky-900" } : { t: "ว่าง", c: "bg-slate-100 text-slate-500" };
                const text = s.kind === "picked" || s.kind === "extra" ? roleTexts(s.card.doc).message : s.kind === "preset" ? s.text : "";
                return (
                  <div key={i} className="flex min-w-0 flex-col rounded-lg border border-slate-200 p-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400">แผ่น {Math.floor(i / A5X4.per) + 1} · ช่อง {(i % A5X4.per) + 1}</span>
                      <span className={`ml-auto rounded px-1.5 py-0.5 text-[10px] ${tag.c}`}>{tag.t}</span>
                    </div>
                    {s.kind === "extra" && <p className="mt-1 truncate font-mono text-[11px] text-slate-500">{s.card.order_no ?? "ไม่ผูกออเดอร์"}</p>}
                    {editAt === i && s.kind === "preset"
                      ? <textarea autoFocus value={s.text} onChange={(e) => setText(i, e.target.value)} onBlur={() => setEditAt(null)} rows={3} className="mt-1 w-full rounded border border-sky-300 px-1.5 py-1 text-xs" />
                      : <p className="mt-1 line-clamp-3 min-h-[3rem] whitespace-pre-wrap text-xs text-slate-700">{text || <span className="text-slate-300">—</span>}</p>}
                    {s.kind !== "picked" && (
                      <div className="mt-1 flex gap-1">
                        <button type="button" onClick={() => swap(i)} title="สลับเป็นใบอื่น" className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50">⇄ สลับ</button>
                        {s.kind === "preset" && <button type="button" onClick={() => setEditAt(i)} className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="edit" /> แก้</button>}
                        {s.kind === "extra" && <Link href={`/order-ops/gift-cards/edit?id=${s.card.id}`} target="_blank" className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="edit" /> แก้</Link>}
                        {s.kind !== "empty" && <button type="button" onClick={() => removeAt(i)} className="ml-auto rounded px-1.5 py-0.5 text-[11px] text-red-600 hover:bg-red-50">เอาออก</button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {mode !== "a5x4" && foldN > 0 && (
        <div className="no-print mx-4 mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-900 sm:mx-6">
          <b>การ์ดพับ {foldN} ใบ (กระดาษ A5 พับครึ่ง)</b> — หน้าแรก ๆ = ด้านนอกทุกใบ ต่อด้วยด้านในทุกใบ (ลำดับเดียวกัน) · วิธีพิมพ์: 1) สั่งพิมพ์เฉพาะหน้าด้านนอก ({foldN} หน้าแรก) 2) เอาปึกกระดาษที่พิมพ์แล้วกลับด้าน ใส่ถาดใหม่ 3) สั่งพิมพ์หน้าด้านในที่เหลือ · เครื่องพิมพ์ 2 หน้าอัตโนมัติ = เลือก &quot;พิมพ์ 2 หน้า พลิกขอบยาว&quot;
          <label className="ml-2 inline-flex items-center gap-1"><input type="checkbox" checked={flipInside} onChange={(e) => setFlipInside(e.target.checked)} /> ด้านในออกมากลับหัว → หมุนด้านใน 180°</label>
        </div>
      )}
      {err && <div className="mx-6 mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div>}
      {!err && cards && !cards.length && <div className="p-10 text-center text-sm text-slate-500">ไม่มีการ์ดที่จะพิมพ์ — เลือกการ์ดจากหน้าเขียนการ์ดของขวัญก่อน</div>}
      {html && cards?.length ? <div className="p-4 sm:p-6"><PrintFrame html={html} maxWidth={mode === "single" ? 640 : mode === "a5x4" ? 620 : 860} /></div> : null}
    </div>
  );
}

export default function OrderGiftCardsPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
