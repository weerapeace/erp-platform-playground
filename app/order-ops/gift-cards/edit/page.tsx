"use client";

// ============================================================
// 💌 หน้าเขียนการ์ด — /order-ops/gift-cards/edit?id=<การ์ด> | ?order=<ออเดอร์> | ?new=1 (การ์ดไม่ผูกออเดอร์)
// แบบ A (เจ้าของเลือก 2026-11-24): เลือกแม่แบบ → แก้แค่ข้อความ (ใส่จากหมายเหตุลูกค้าให้แล้ว) · กด "แก้ทั้งใบ" = ตัวออกแบบลากวางเต็ม
// AI ช่วยเรียบเรียง (ข้อ 5) · พิมพ์ · บันทึก PNG (ข้อ 10) · ติ๊กเขียนมือแล้ว · ย้อนการบันทึกครั้งก่อน · ลบ = ถังขยะ (ย้อนได้)
// API /api/order-gift-cards · กติกา lib/gift-card-design · ตัวออกแบบ components/card-designer
// ============================================================

import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { AccessDenied, useAuth, usePermission } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PlatformBadge } from "@/components/platform-icon";
import { SaveBar } from "@/components/save-bar";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { CardDesignerAny, CardFitNote, CardPreview, fitDoc, useCardFonts, useFitTick, type UploadedFont } from "@/components/card-designer";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { formatDateTime } from "@/lib/date";
import { downloadBlob } from "@/lib/image-clipboard";
import { CardPhrasePicker } from "../../card-phrase-picker";
import type { OptionRow } from "../../shared";
import { FONT_SIZE_MIN, acceptsMessage, cardStatus, faceDoc, fillTemplate, fillTexts, suggestMessage, foldLine, groupTemplates, hasRole, isFolded, roleLook, roleTexts, withRoleLook, type CardDoc, type CardTexts, TEMPLATE_FILL_LABEL } from "@/lib/gift-card-design";
import { lockManualSize, unlockSize } from "@/lib/gift-card-fit";

type Order = { id: string; order_no: string | null; customer_name: string | null; status: string | null; ordered_at: string | null; ship_by_at: string | null; packed_at: string | null; platform: string | null; platform_code: string | null; brand_id: string | null; brand_name: string | null; note: string | null };
type Card = { id: string; platform_order_id: string | null; order_no: string | null; platform: string | null; brand_id: string | null; customer_note: string | null; template_id: string | null; doc: CardDoc; message: string | null; note: string | null; print_count: number; printed_at: string | null; printed_by_name: string | null; hand_written_at: string | null; hand_written_by_name: string | null; created_by_name: string | null; updated_at: string; updated_by_name: string | null; deleted_at: string | null; has_prev: boolean };
type Tpl = { id: string; name: string; brand_id: string | null; doc: CardDoc; is_default: boolean; builtin: boolean; group?: string | null; sort_order?: number; replaces_builtin?: string | null };
type Loaded = { card: Card | null; order: Order | null; note: string | null; draft: { template_id: string; doc: CardDoc } | null; siblings: { id: string; message: string | null; printed_at: string | null; hand_written_at: string | null }[]; templates: Tpl[]; history: { id: string; action: string; metadata: Record<string, unknown>; created_at: string }[] };

async function gcJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong. Please try again."));
  return j;
}
const ACTION_LABEL: Record<string, { label: string; label_en: string }> = {
  create: { label: "สร้างการ์ด", label_en: "Created card" },
  update: { label: "แก้การ์ด", label_en: "Edited card" },
  print: { label: "พิมพ์", label_en: "Printed" },
  unprint: { label: "เอาติ๊กพิมพ์ออก", label_en: "Removed printed mark" },
  hand_written: { label: "ติ๊กเขียนมือแล้ว", label_en: "Marked as hand-written" },
  hand_written_undo: { label: "เอาติ๊กเขียนมือออก", label_en: "Removed hand-written mark" },
  revert: { label: "ย้อนเวอร์ชัน", label_en: "Reverted version" },
  delete: { label: "ลบ", label_en: "Deleted" },
  restore: { label: "กู้คืน", label_en: "Restored" },
};
/** ชื่อกลุ่ม "ไม่มีกลุ่ม" เป็นค่าจาก groupTemplates — แปลแค่ตอนแสดง */
const NO_GROUP = "ไม่มีกลุ่ม";

export default function GiftCardEditPage() {
  const t = useT();
  const { permsReady } = useAuth();
  const canView = usePermission("order_ops.view");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 pb-24 pt-3 sm:px-4">
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking permissions…")} />
          : !canView ? <AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูงานหลังขาย (order_ops.view)", "This page requires permission to view after-sales work (order_ops.view)")} />
          : <Suspense fallback={<LoadingState />}><Editor /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}

function Editor() {
  const t = useT();
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const id = sp.get("id"), orderId = sp.get("order"), isNew = sp.get("new") === "1";
  const [data, setData] = useState<Loaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [doc, setDoc] = useState<CardDoc | null>(null);
  const [savedDoc, setSavedDoc] = useState<string>("");
  const [templateId, setTemplateId] = useState<string | null>(null);
  /** ข้อความที่พิมพ์ไว้ก่อนสลับไปการ์ดสำเร็จรูป (ไม่ขึ้นบนการ์ด) — สลับกลับแม่แบบที่กรอกได้ = ใส่คืนให้ */
  const [kept, setKept] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [note, setNote] = useState("");
  const [savedMeta, setSavedMeta] = useState("");
  const [full, setFull] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ai, setAi] = useState<string[] | null>(null);
  const [fonts, setFonts] = useState<UploadedFont[]>([]);
  useCardFonts(fonts);
  /** ระบบย่อข้อความให้อยู่ (พิมพ์/เปลี่ยนแม่แบบ) → ฟอนต์โหลดเสร็จแล้ววัดใหม่ · การ์ดที่บันทึกไว้แล้วแค่เปิดดู = ไม่แตะ */
  const autoFit = useRef(false);
  const fontTick = useFitTick();
  useEffect(() => { if (autoFit.current) setDoc((d) => (d ? fitDoc(d) : d)); }, [fontTick]);
  const setFitted = (d: CardDoc) => { autoFit.current = true; setDoc(fitDoc(d)); };
  /** คนปรับขนาดเอง (ปุ่ม −/+ หรือแก้ทั้งใบ) → เก็บตามนั้น ไม่ย่อทับ */
  const setManual = (next: CardDoc) => setDoc((cur) => (cur ? lockManualSize(cur, next) : next));

  const load = useCallback(async () => {
    setErr(null);
    try {
      const qs = id ? `id=${encodeURIComponent(id)}` : orderId ? `order=${encodeURIComponent(orderId)}` : null;
      const [j, f] = await Promise.all([
        qs ? gcJson<Loaded>(`/api/order-gift-cards?${qs}`) : gcJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates").then((res): Loaded => {
          const tpl = res.templates.find((x) => x.is_default && !x.brand_id) ?? res.templates.find((x) => x.builtin) ?? res.templates[0];
          return { card: null, order: null, note: null, draft: tpl ? { template_id: tpl.id, doc: tpl.doc } : null, siblings: [], templates: res.templates, history: [] };
        }),
        gcJson<{ fonts: UploadedFont[] }>("/api/order-gift-cards?view=fonts"),
      ]);
      setData(j); setFonts(f.fonts);
      const d = j.card?.doc ?? j.draft?.doc ?? null;
      autoFit.current = !j.card;
      setDoc(d && !j.card ? fitDoc(d) : d); setSavedDoc(j.card ? JSON.stringify(j.card.doc) : "");
      setTemplateId(j.card?.template_id ?? j.draft?.template_id ?? null);
      setKept(suggestMessage(j.card?.customer_note ?? j.note ?? null));
      setOrderNo(j.card?.order_no ?? ""); setNote(j.card?.note ?? "");
      setSavedMeta(JSON.stringify([j.card?.order_no ?? "", j.card?.note ?? ""]));
    } catch (e) { setErr((e as Error).message); }
  }, [id, orderId]);
  useEffect(() => { void load(); }, [load]);

  const card = data?.card ?? null;
  const order = data?.order ?? null;
  // การ์ดไม่ผูกออเดอร์ → กลับไปป๊อป "ออกแบบการ์ด" · การ์ดของออเดอร์ → หน้างานพิเศษ
  const backHref = (card ? !card.platform_order_id : isNew) ? "/order-ops/instructions?design=1" : "/order-ops/instructions";
  // ข้อความสำเร็จรูป (สเปก 1.7) — ใช้ชุดเดียวกับกล่องการ์ดในคำสั่งพิเศษ
  const [phraseOpts, setPhraseOpts] = useState<OptionRow[]>([]);
  useEffect(() => { gcJson<{ options: OptionRow[] }>("/api/order-ops?t=options").then((r) => setPhraseOpts(r.options)).catch(() => {}); }, []);
  const custNote = card?.customer_note ?? data?.note ?? null;
  const dirty = !!doc && (!card || JSON.stringify(doc) !== savedDoc || JSON.stringify([orderNo, note]) !== savedMeta);
  const texts = doc ? roleTexts(doc) : { message: "", to: "", from: "" };
  /** การ์ดใบนี้มีช่องข้อความลูกค้าไหม (การ์ดสำเร็จรูป = ไม่มี → ซ่อนช่องพิมพ์ ไม่เอาข้อความไปทับลาย) */
  const canType = !!doc && acceptsMessage(doc);
  const thumbMsg = useDeferredValue(canType ? texts.message : kept);   // รูปแม่แบบเล็กตามหลังได้ → พิมพ์ข้อความไม่หน่วง
  const setText = (k: keyof CardTexts, v: string) => { if (!doc) return; const next = fillTexts(doc, { [k]: v }); if (k === "message") setFitted(next); else setDoc(next); };
  const msgSize = doc ? roleLook(doc)?.size ?? 0 : 0;
  const bumpSize = (d: 1 | -1) => doc && msgSize > 0 && setManual(withRoleLook(doc, { scale: Math.max(FONT_SIZE_MIN, msgSize + d) / msgSize }));
  const brandId = card?.brand_id ?? order?.brand_id ?? null;
  const templates = useMemo(() => {
    const list = data?.templates ?? [];
    return [...list.filter((x) => brandId && x.brand_id === brandId), ...list.filter((x) => !x.brand_id), ...list.filter((x) => x.brand_id && x.brand_id !== brandId)];
  }, [data, brandId]);

  const applyTemplate = async (tpl: Tpl) => {
    if (!doc) return;
    const tplSame = templates.find((x) => x.id === templateId);
    const customized = tplSame && JSON.stringify(fitDoc(fillTemplate(tplSame.doc, roleTexts(doc)))) !== JSON.stringify(doc);
    if (customized && !(await askConfirm({
      title: t("เปลี่ยนแม่แบบ?", "Change template?"),
      message: t("การ์ดนี้ถูกแก้หน้าตาไว้ (แก้ทั้งใบ) — เปลี่ยนแม่แบบแล้วหน้าตาที่แก้จะหาย ข้อความยังอยู่ · ย้อนได้ด้วยการไม่กดบันทึก", "This card's design was customized (full edit). Changing the template removes those design changes but keeps the text · To undo, just don't save"),
      confirmText: t("เปลี่ยนแม่แบบ", "Change template"),
    }))) return;
    const message = canType ? texts.message : kept;
    setKept(message);
    setFitted(fillTemplate(tpl.doc, { ...texts, message })); setTemplateId(tpl.id);
  };

  const save = async (): Promise<string | null> => {
    if (!doc || !canEdit) return null;
    setSaving(true);
    try {
      const j = await gcJson<{ id: string }>("/api/order-gift-cards", { method: "POST", body: JSON.stringify({
        action: "save_card", id: card?.id, doc, template_id: templateId && !templateId.startsWith("builtin:") ? templateId : null,
        note, ...(card?.platform_order_id || order ? {} : { order_no: orderNo }), ...(card ? {} : { platform_order_id: order?.id ?? null }),
      }) });
      toast.success(t("บันทึกการ์ดแล้ว", "Card saved"));
      if (!card) { router.replace(`/order-ops/gift-cards/edit?id=${j.id}`); return j.id; }
      await load();
      return j.id;
    } catch (e) { toast.error((e as Error).message); return null; }
    finally { setSaving(false); }
  };
  const print = async () => {
    const cid = dirty || !card ? await save() : card.id;
    if (cid) window.open(`/print/order-gift-cards?ids=${cid}`, "_blank");
  };
  const png = async () => {
    if (!doc) return;
    setBusy("png");
    try {
      const { cardToPngBlob } = await import("@/lib/gift-card-png");
      const blob = await cardToPngBlob(doc);
      downloadBlob(blob, `${t("การ์ด", "Card")} ${card?.order_no ?? order?.order_no ?? orderNo ?? ""}`.trim() + ".png");
      toast.success(t("บันทึกรูป PNG แล้ว — ดูในโฟลเดอร์ดาวน์โหลด", "PNG saved — check your Downloads folder"));
    } catch (e) { toast.error((e as Error).message || t("สร้างรูปไม่สำเร็จ (ลองใช้ Chrome/Edge)", "Couldn't create the image (try Chrome/Edge)")); }
    finally { setBusy(null); }
  };
  const written = async (on: boolean) => {
    if (!card) return;
    try { await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "written", id: card.id, on }) }); toast.success(on ? t("ติ๊กว่าเขียนมือแล้ว", "Marked as hand-written") : t("เอาติ๊กออกแล้ว", "Mark removed")); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const unprint = async () => {
    if (!card) return;
    try { await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "unprint", ids: [card.id] }) }); toast.success(t("เอาติ๊กพิมพ์แล้วออก", "Printed mark removed")); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const revert = async () => {
    if (!card || !(await askConfirm({
      title: t("ย้อนไปเวอร์ชันก่อนหน้า?", "Revert to previous version?"),
      message: t("การ์ดจะกลับไปเป็นแบบก่อนการบันทึกครั้งล่าสุด (กดย้อนอีกครั้งเพื่อกลับมาได้)", "The card will go back to how it was before the last save (revert again to come back)"),
      confirmText: t("ย้อน", "Revert"),
    }))) return;
    try { await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "revert", id: card.id }) }); toast.success(t("ย้อนแล้ว", "Reverted")); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const remove = async () => {
    if (!card || !(await askConfirm({
      title: t("ลบการ์ดนี้?", "Delete this card?"),
      message: t("ย้ายลงถังขยะ กู้คืนได้จากแท็บ \"การ์ดทั้งหมด\" › ถังขยะ", "Moves it to the trash. You can restore it from the \"All cards\" tab › Trash"),
      confirmText: t("ย้ายลงถังขยะ", "Move to trash"), variant: "danger",
    }))) return;
    try {
      await gcJson("/api/order-gift-cards", { method: "DELETE", body: JSON.stringify({ kind: "card", ids: [card.id] }) });
      const cid = card.id;
      toast.undo(t("ย้ายการ์ดลงถังขยะแล้ว", "Card moved to trash"), async () => { await gcJson("/api/order-gift-cards", { method: "DELETE", body: JSON.stringify({ kind: "card", ids: [cid], restore: true }) }); router.push(`/order-ops/gift-cards/edit?id=${cid}`); });
      router.push(backHref);
    } catch (e) { toast.error((e as Error).message); }
  };
  const askAi = async () => {
    setBusy("ai"); setAi(null);
    try { const j = await gcJson<{ options: string[] }>("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "ai", note: custNote ?? "", message: texts.message, brand_id: brandId }) }); setAi(j.options); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!data || !doc) return <LoadingState />;
  if (!id && !orderId && !isNew) return <ErrorState title={t("ไม่ได้ระบุการ์ดหรือออเดอร์", "No card or order specified")} />;
  const st = cardStatus(card);
  const readOnly = !canEdit || !!card?.deleted_at;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <>
      {/* หัว: ออเดอร์ + หมายเหตุลูกค้า */}
      <div className="mb-3 flex flex-wrap items-start gap-3">
        <Link href={backHref} className="mt-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" aria-label={t("กลับ", "Back")}><Icon value="i:arrow-left" /></Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900">{card ? t("การ์ด", "Card") : t("เขียนการ์ด", "Write card")} {card?.order_no ?? order?.order_no ?? (isNew ? t("(ไม่ผูกออเดอร์)", "(no order)") : "")}</h1>
            {(order?.platform || card?.platform) && <PlatformBadge code={order?.platform_code} name={order?.platform ?? card?.platform} size="xs" />}
            {order?.brand_name && <span className="text-[12px] text-slate-500">{order.brand_name}</span>}
            {card && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.tone === "success" ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-700"}`}>{t(st.label, st.label_en)}{card.printed_at ? ` · ${formatDateTime(card.printed_at)}` : ""}</span>}
            {card?.deleted_at && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">{t("อยู่ในถังขยะ", "In trash")}</span>}
          </div>
          {order && <div className="text-[12px] text-slate-500">{order.customer_name ?? ""}{order.ordered_at ? ` · ${t("สั่ง", "Ordered")} ${formatDateTime(order.ordered_at)}` : ""}{order.ship_by_at ? ` · ${t("ส่งภายใน", "Ship by")} ${formatDateTime(order.ship_by_at)}` : ""}{order.packed_at ? ` · ${t("แพ็กแล้ว", "Packed")}` : ""}</div>}
        </div>
        {data.siblings.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[12px]">
            {data.siblings.map((s, i) => <Link key={s.id} href={`/order-ops/gift-cards/edit?id=${s.id}`} className={`rounded-md border px-2 py-1 ${s.id === card?.id ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{t(`ใบที่ ${i + 1}`, `Card ${i + 1}`)}</Link>)}
            {card && order && canEdit && <Link href={`/order-ops/gift-cards/edit?order=${order.id}`} className="rounded-md border border-dashed border-slate-300 px-2 py-1 text-slate-500 hover:bg-slate-50">{t("+ ใบใหม่", "+ New card")}</Link>}
          </div>
        )}
      </div>
      {custNote && (
        <div className="mb-3 flex flex-wrap items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Icon value="i:message-circle" className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1 whitespace-pre-line"><b className="font-semibold">{t("ลูกค้าเขียนมา:", "Customer wrote:")}</b> {custNote}</span>
          {!readOnly && canType && <button type="button" onClick={() => setText("message", custNote)} className="shrink-0 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[12px] hover:bg-amber-100">{t("ใช้ข้อความนี้ทั้งหมด", "Use this whole message")}</button>}
        </div>
      )}

      {full && !readOnly ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700">{t("แก้ทั้งใบ (ลากวาง) — ใบนี้ใบเดียว ไม่กระทบแม่แบบ", "Full edit (drag & drop) — this card only, the template is not changed")}</span>
            <button type="button" onClick={() => setFull(false)} className={btn}><Icon value="i:check" /> {t("เสร็จ กลับไปแก้ข้อความ", "Done, back to text")}</button>
          </div>
          <CardDesignerAny value={doc} onChange={setManual} uploadedFonts={fonts} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          {/* ซ้าย: ข้อความ + แม่แบบ */}
          <div className="order-2 space-y-3 lg:order-1">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <label className="text-[12px] font-medium text-slate-500">{t("ข้อความบนการ์ด", "Card message")}</label>
              {!canType && (
                <div className="mt-1 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
                  <Icon value="i:lock" className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    {t("การ์ดสำเร็จรูป — ข้อความพิมพ์มาในตัว ข้อความลูกค้าจะไม่ขึ้นบนการ์ด · ถ้าอยากใส่ข้อความ เลือกแม่แบบที่ไม่มีป้าย \"สำเร็จรูป\"", "Pre-printed card — the text is already on it, so the customer's message won't appear. To add a message, pick a template without the \"Pre-printed\" tag.")}
                    {!readOnly && kept.trim() && <span className="mt-1 block text-[12px] text-amber-800">{t("ข้อความของลูกค้ายังเก็บไว้จนกว่าจะบันทึกหรือออกจากหน้านี้ — เปลี่ยนแม่แบบแล้วใส่คืนให้เอง", "The customer message is kept until you save or leave this page — it returns when you switch templates.")}</span>}
                  </span>
                </div>
              )}
              {canType && <textarea value={texts.message} disabled={readOnly} onChange={(e) => setText("message", e.target.value)} rows={4} maxLength={600} placeholder={t("เช่น Happy Birthday ขอให้มีความสุขมาก ๆ", "e.g. Happy Birthday, wishing you lots of happiness")}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-base disabled:bg-slate-50" />}
              {canType && !readOnly && (
                <div className="mt-1.5 flex items-center gap-2 text-[12px] text-slate-600" role="group" aria-label={t("ขนาดตัวหนังสือ", "Text size")}>
                  <button type="button" onClick={() => bumpSize(-1)} disabled={msgSize <= FONT_SIZE_MIN} aria-label={t("ตัวเล็กลง", "Smaller text")} className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40">−</button>
                  <span className="min-w-[56px] text-center tabular-nums">{t(`ขนาด ${msgSize}`, `Size ${msgSize}`)}</span>
                  <button type="button" onClick={() => bumpSize(1)} aria-label={t("ตัวใหญ่ขึ้น", "Bigger text")} className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 bg-white hover:bg-slate-50">+</button>
                </div>
              )}
              {!readOnly && canType && <div className="mt-1.5"><CardPhrasePicker options={phraseOpts} message={texts.message} onMessage={(v) => setText("message", v)} customerName={order?.customer_name} /></div>}
              <div className="mt-2 grid grid-cols-2 gap-2">
                {hasRole(doc, "to") && <label className="text-[12px] text-slate-500">{t("ถึง", "To")}<input value={texts.to} disabled={readOnly} onChange={(e) => setText("to", e.target.value)} placeholder={t("(ว่างได้)", "(optional)")} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-800" /></label>}
                {hasRole(doc, "from") && <label className="text-[12px] text-slate-500">{t("จาก", "From")}<input value={texts.from} disabled={readOnly} onChange={(e) => setText("from", e.target.value)} placeholder={t("(ว่างได้)", "(optional)")} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-800" /></label>}
              </div>
              {!readOnly && canType && (
                <div className="mt-3">
                  <button type="button" onClick={() => void askAi()} disabled={busy === "ai"} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 text-[13px] font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-60"><Icon value="i:sparkles" /> {busy === "ai" ? t("AI กำลังคิด…", "AI is thinking…") : t("ให้ AI ช่วยเรียบเรียง", "Polish with AI")}</button>
                  {ai && (
                    <div className="mt-2 space-y-1.5">
                      <div className="text-[11px] text-slate-400">{t("กดเลือกเพื่อใส่ในการ์ด (ตรวจก่อนพิมพ์ทุกครั้ง)", "Click one to put it on the card (always check before printing)")}</div>
                      {ai.map((o, i) => <button key={i} type="button" onClick={() => { setText("message", o); setAi(null); }} className="block w-full whitespace-pre-line rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:border-violet-300 hover:bg-violet-50">{o}</button>)}
                    </div>
                  )}
                </div>
              )}
            </div>
            {isNew && !card?.platform_order_id && (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <label className="text-[12px] font-medium text-slate-500">{t("เลขออเดอร์ (ใส่ทีหลังได้)", "Order number (can add later)")}</label>
                <input value={orderNo} disabled={readOnly} onChange={(e) => setOrderNo(e.target.value)} placeholder={t("เช่น 261124ABCD หรือชื่อลูกค้าในแชต", "e.g. 261124ABCD or the customer's chat name")} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
              </div>
            )}
            {card && !card.platform_order_id && !isNew && (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <label className="text-[12px] font-medium text-slate-500">{t("เลขออเดอร์ / อ้างอิง", "Order number / reference")}</label>
                <input value={orderNo} disabled={readOnly} onChange={(e) => setOrderNo(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
              </div>
            )}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-medium text-slate-500">{t("แม่แบบ", "Template")}</span>
                {!readOnly && <button type="button" onClick={() => setFull(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50"><Icon value="i:palette" /> {t("แก้ทั้งใบ (ฟอนต์ สี รูป)", "Full edit (fonts, colors, images)")}</button>}
              </div>
              <div className="space-y-3">
                {groupTemplates(templates.filter((x) => !x.builtin), templates.filter((x) => x.builtin)).map(({ group, items }) => (
                  <div key={group}>
                    <div className="mb-1 text-[11px] font-medium text-slate-500">{group === NO_GROUP ? t("ไม่มีกลุ่ม", "No group") : group}</div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {items.map((tpl, i) => (
                        <button key={tpl.id} type="button" disabled={readOnly} onClick={() => void applyTemplate(tpl)} className={`rounded-lg border p-1.5 text-left ${tpl.id === templateId ? "border-violet-400 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`}>
                          <CardPreview doc={faceDoc(fillTemplate(tpl.doc, { message: thumbMsg || t("ข้อความ", "Message") }), "out")} fit maxHeight={64} fold={foldLine(tpl.doc)} />
                          <div className="mt-1 flex items-center gap-1"><span className="text-[10px] font-medium text-violet-600">{i + 1}</span><span className="min-w-0 flex-1 truncate text-[11px] text-slate-600">{tpl.name}</span></div>
                          <div className="flex flex-wrap gap-0.5">
                            {!acceptsMessage(tpl.doc) && <span className="rounded bg-slate-100 px-1 text-[9px] text-slate-500">{t(TEMPLATE_FILL_LABEL.fixed.th, TEMPLATE_FILL_LABEL.fixed.en)}</span>}
                            {isFolded(tpl.doc) && <span className="rounded bg-sky-50 px-1 text-[9px] text-sky-700">{t("พับ A6", "A6 folded")}</span>}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <label className="text-[12px] font-medium text-slate-500">{t("โน้ตภายใน (ไม่พิมพ์บนการ์ด)", "Internal note (not printed on the card)")}</label>
              <input value={note} disabled={readOnly} onChange={(e) => setNote(e.target.value)} placeholder={t("เช่น ใช้การ์ดสีชมพู · ลูกค้าขอทางแชต", "e.g. Use the pink card · customer asked in chat")} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
            </div>
            {data.history.length > 0 && (
              <details className="rounded-xl border border-slate-200 bg-white p-3 text-[12px] text-slate-600">
                <summary className="cursor-pointer font-medium text-slate-500"><Icon value="i:history" className="mr-1" />{t("ประวัติ", "History")} ({data.history.length})</summary>
                <ul className="mt-2 space-y-1">{data.history.map((h) => { const a = ACTION_LABEL[h.action]; return <li key={h.id}>{formatDateTime(h.created_at)} · {String(h.metadata?.actor ?? "")} · {a ? t(a.label, a.label_en) : h.action}</li>; })}</ul>
              </details>
            )}
          </div>
          {/* ขวา: ตัวอย่างการ์ด */}
          <div className="order-1 lg:order-2">
            <div className="rounded-xl bg-slate-100 p-4 lg:sticky lg:top-3">
              {isFolded(doc) ? (
                <div className="space-y-3">
                  <div><div className="mb-1 text-[11px] font-medium text-slate-500">{t("ด้านนอก (หลัง + ปกหน้า)", "Outside (back + front cover)")}</div><CardPreview doc={faceDoc(doc, "out")} maxHeight={220} fold={foldLine(doc)} /></div>
                  <div><div className="mb-1 text-[11px] font-medium text-slate-500">{t("ด้านใน (ข้อความจากลูกค้า)", "Inside (customer message)")}</div><CardPreview doc={faceDoc(doc, "in")} maxHeight={220} fold={foldLine(doc)} /></div>
                </div>
              ) : <CardPreview doc={doc} maxHeight={420} />}
              {canType && <CardFitNote doc={doc} className="mt-2" onFit={readOnly ? undefined : () => setFitted(unlockSize(doc))} />}
              <div className="mt-2 text-center text-[11px] text-slate-500">{isFolded(doc)
                ? t(`การ์ดพับ A6 · กระดาษ A5 ${doc.w / 10} × ${doc.h / 10} ซม. · เส้นปะแดง = รอยพับ (ไม่ติดตอนพิมพ์)`, `A6 folded card · A5 paper ${doc.w / 10} × ${doc.h / 10} cm · red dashed line = fold (not printed)`)
                : t(`ขนาดจริง ${doc.w / 10} × ${doc.h / 10} ซม. · หน้าตาตอนพิมพ์`, `Actual size ${doc.w / 10} × ${doc.h / 10} cm · as it will print`)}</div>
            </div>
          </div>
        </div>
      )}

      {/* ปุ่มงาน */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void print()} disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"><Icon value="i:printer" /> {t("พิมพ์การ์ด", "Print card")}</button>
        <button type="button" onClick={() => void png()} disabled={busy === "png"} className={btn}><Icon value="i:download" /> {busy === "png" ? t("กำลังสร้างรูป…", "Creating image…") : t("บันทึก PNG", "Save PNG")}</button>
        {card && canEdit && (card.hand_written_at
          ? <button type="button" onClick={() => void written(false)} className={btn}><Icon value="i:x" /> {t("เอาติ๊กเขียนมือออก", "Remove hand-written mark")}</button>
          : <button type="button" onClick={() => void written(true)} className={btn}><Icon value="i:check" /> {t("ติ๊กว่าเขียนมือแล้ว", "Mark as hand-written")}</button>)}
        {card?.printed_at && canEdit && <button type="button" onClick={() => void unprint()} className={btn}>{t("เอาติ๊กพิมพ์แล้วออก", "Remove printed mark")}</button>}
        {card?.has_prev && canEdit && <button type="button" onClick={() => void revert()} className={btn}><Icon value="i:arrow-back-up" /> {t("ย้อนการบันทึกครั้งก่อน", "Undo last save")}</button>}
        <span className="flex-1" />
        {card && canDelete && !card.deleted_at && <button type="button" onClick={() => void remove()} className={`${btn} text-rose-600`}><Icon value="i:trash" /> {t("ลบการ์ด", "Delete card")}</button>}
      </div>
      {!readOnly && <SaveBar dirty={dirty} saving={saving} onSave={async () => { await save(); }} onDiscard={card ? () => { setDoc(card.doc); setOrderNo(card.order_no ?? ""); setNote(card.note ?? ""); } : undefined} saveLabel={card ? t("บันทึก", "Save") : t("บันทึกการ์ด", "Save card")} />}
    </>
  );
}
