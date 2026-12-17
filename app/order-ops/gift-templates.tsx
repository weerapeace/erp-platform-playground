"use client";

// ============================================================
// แม่แบบการ์ด · ฟอนต์ · ถังขยะแม่แบบ — หัวข้อในหน้า คำสั่งพิเศษ › ตั้งค่า (สิทธิ์ order_ops.manage)
// สเปก 6 ธ.ค. 1.8-1.9 (เจ้าของเลือก 2026-12-06 + ข้อเสนอ 3):
//   - ลบได้ทุกใบ รวมใบในตัว → ถังขยะแม่แบบ (กู้คืนได้เสมอ) · ถูกใช้ในการ์ดเก่า → เตือนก่อน (การ์ดเก่าเก็บหน้าตาตัวเอง เปิด/พิมพ์ซ้ำได้)
//   - เลื่อนลำดับได้ทุกใบ ไม่ต้องกดแก้ก่อน: ลากด้ามจับ ⋮⋮ (ข้ามกลุ่มได้) + ปุ่ม ▲▼ · บันทึกอัตโนมัติ + ย้อนกลับในแจ้งผล
//   - ย้ายกลุ่มจากเมนู "ย้ายไปกลุ่ม…" · เลข 1, 2, 3 = ลำดับที่พนักงานเห็นตอนเลือกการ์ด
//   - ปุ่มต่อใบเหมือนกันทุกใบ: แก้ / ทำสำเนา / ย้ายกลุ่ม / ลบ (+ คืนค่าเดิม ถ้าเป็นในตัวที่แก้แล้ว)
//   - ชนิดการ์ด (ธรรมดา/พิเศษ) = ป้ายอ่านอย่างเดียว เปลี่ยนในหน้าแก้เท่านั้น (เอาปุ่ม "เป็นพิเศษ/เป็นธรรมดา" ออก)
//   แม่แบบในตัวที่ถูกลบ/เลื่อน = สร้าง "ฉบับแทน" ให้ในฐานข้อมูล (API materializeBuiltin) · ทุกการกระทำลงประวัติ
// API /api/order-gift-cards · กติกา lib/gift-card-design
// 2 ภาษา: useT() ในคอมโพเนนต์ · tr() ในตัวช่วยนอกคอมโพเนนต์ · ชื่อกลุ่ม "ไม่มีกลุ่ม" เป็นค่าข้อมูล (ส่ง API) แปลแค่ตอนแสดง
// ============================================================

import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmbedModal } from "@/components/embed-modal";
import dynamic from "next/dynamic";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Popover } from "@/components/popover";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { CardPreview, useCardFonts, type UploadedFont } from "@/components/card-designer";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { tr } from "@/lib/lang";
import { acceptsMessage, foldLine, groupTemplates, isFolded, isSpecialTemplate, TEMPLATE_FILL_LABEL, type CardDoc } from "@/lib/gift-card-design";

type Tpl = { id: string; name: string; brand_id: string | null; doc: CardDoc; is_default: boolean; is_special?: boolean | null; builtin: boolean; group?: string | null; sort_order?: number; replaces_builtin?: string | null; updated_at: string | null; updated_by_name: string | null; deleted_at: string | null };
type Font = UploadedFont & { format: string; size_bytes: number | null };
const NO_GROUP = "ไม่มีกลุ่ม";
/** ป๊อป prompt สร้างการ์ดด้วย AI — โหลดตอนกดเท่านั้น */
const CardAiPromptDialog = dynamic(() => import("@/components/card-designer/ai-prompt-dialog").then((m) => m.CardAiPromptDialog), { ssr: false });

async function gcJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong. Please try again."));
  return j;
}
const post = <T = Record<string, unknown>,>(body: Record<string, unknown>) => gcJson<T>("/api/order-gift-cards", { method: "POST", body: JSON.stringify(body) });
const del = (body: Record<string, unknown>) => gcJson<{ ids?: string[] }>("/api/order-gift-cards", { method: "DELETE", body: JSON.stringify(body) });

/** แม่แบบการ์ด — part = หัวข้อไหนในหน้าตั้งค่า · reloadKey เปลี่ยน = โหลดใหม่ · onChanged = แจ้งหัวข้ออื่น (ถังขยะ ↔ รายการ)
 *  newTab = ปุ่มแก้/สร้าง/ทำสำเนา เปิดตัวออกแบบเป็นป๊อปในหน้านี้ (EmbedModal · ใช้ในป๊อปตั้งค่าการ์ดของหน้าทำตัวอย่าง — งานที่ทำค้างไม่หาย)
 *    เดิมเปิดแท็บใหม่ → แอปที่ติดตั้ง (/app/<key> · PWA) เด้งออกไป Chrome (เจ้าของแจ้ง 2026-12-17) จึงเปลี่ยนเป็นป๊อป · ชื่อ prop คงเดิมกันหน้าอื่นพัง */
export function GiftTemplates({ part = "templates", reloadKey = 0, onChanged, newTab = false }: { part?: "templates" | "fonts" | "trash"; reloadKey?: number; onChanged?: () => void; newTab?: boolean }) {
  if (part === "fonts") return <BrandFonts />;
  if (part === "trash") return <TemplateTrash reloadKey={reloadKey} onChanged={onChanged} />;
  return <TemplateList reloadKey={reloadKey} onChanged={onChanged} newTab={newTab} />;
}

function TemplateList({ reloadKey, onChanged, newTab }: { reloadKey: number; onChanged?: () => void; newTab: boolean }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [tpls, setTpls] = useState<Tpl[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kind, setKind] = useState<"" | "msg" | "fixed" | "fold" | "special">("");
  const [drag, setDrag] = useState<{ id: string; group: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);   // id ใบที่ลากมาวางทับ / "g:กลุ่ม" = ท้ายกลุ่ม
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  /** ตัวออกแบบที่เปิดเป็นป๊อปอยู่ (โหมด newTab) — null = ปิด */
  const [embed, setEmbed] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { setTpls((await gcJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates")).templates); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load, reloadKey]);
  const changed = () => { void load(); onChangedRef.current?.(); };

  const groups = tpls ? groupTemplates(tpls.filter((tp) => !tp.builtin), tpls.filter((tp) => tp.builtin)) : [];
  const groupNames = groups.map((g) => g.group);
  /** ชื่อกลุ่มที่แสดง — "ไม่มีกลุ่ม" เป็นค่าข้อมูล แปลแค่ตอนแสดง */
  const groupLabel = (g: string) => (g === NO_GROUP ? t("ไม่มีกลุ่ม", "No group") : g);
  // ลำดับมีผลแค่ภายในกลุ่ม → เริ่มที่ 0 ทุกครั้ง (10, 20, 30…) ย้อนกลับได้ตรงตัว
  const baseOf = (_items: Tpl[]) => 0;

  /** บันทึกลำดับใหม่ของกลุ่ม (ส่ง id ในตัวได้ — API สร้างฉบับแทนให้) · คืน map id ในตัว → id ใหม่ */
  const saveOrder = async (group: string, ids: string[], base: number) => (await post<{ map: Record<string, string> }>({ action: "template_order", group, ids, base })).map ?? {};

  /** ย้ายใบ id ไปกลุ่ม toGroup ตำแหน่ง toIndex (ไม่ใส่ = ท้ายกลุ่ม) — ย้อนกลับได้ */
  const moveTo = async (id: string, toGroup: string, toIndex?: number) => {
    if (busy) return;
    const src = groups.find((g) => g.items.some((tp) => tp.id === id));
    if (!src) return;
    const dest = groups.find((g) => g.group === toGroup) ?? { group: toGroup, items: [] as Tpl[] };
    const srcBefore = src.items.map((tp) => tp.id);
    const destBefore = dest.items.map((tp) => tp.id);
    const destNext = destBefore.filter((x) => x !== id);
    const at = toIndex == null ? destNext.length : Math.max(0, Math.min(toIndex, destNext.length));
    destNext.splice(at, 0, id);
    if (src.group === toGroup && destNext.join() === destBefore.join()) return;
    setBusy(true);
    try {
      const destBase = baseOf(dest.items);
      const map = await saveOrder(toGroup, destNext, destBase);
      const m = (x: string) => map[x] ?? x;
      let srcMap: Record<string, string> = {};
      const srcBase = baseOf(src.items);
      if (src.group !== toGroup) srcMap = await saveOrder(src.group, srcBefore.filter((x) => x !== id).map(m), srcBase).catch(() => ({}));
      changed();
      const name = tpls?.find((x) => x.id === id)?.name ?? "";
      toast.undo(src.group === toGroup ? t(`เลื่อน "${name}" แล้ว`, `Moved "${name}"`) : t(`ย้าย "${name}" ไปกลุ่ม ${toGroup} แล้ว`, `Moved "${name}" to group ${groupLabel(toGroup)}`), async () => {
        const mm = (x: string) => srcMap[x] ?? map[x] ?? x;
        if (src.group !== toGroup) await saveOrder(toGroup, destBefore.map(mm), destBase);
        await saveOrder(src.group, srcBefore.map(mm), srcBase);
        changed();
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const moveToNewGroup = async (id: string) => {
    const to = (await askText({ title: t("ย้ายไปกลุ่มใหม่", "Move to new group"), message: t("ชื่อกลุ่มใหม่", "New group name"), required: true, confirmText: t("ย้าย", "Move") }))?.trim();
    if (to) void moveTo(id, to);
  };
  const copy = async (tp: Tpl) => {
    try {
      const j = await post<{ id: string }>({ action: "template_copy", from: tp.id });
      const url = `/order-ops/gift-cards/template?id=${j.id}`;
      if (newTab) { changed(); setEmbed(url); } else router.push(url);
    } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (tp: Tpl) => {
    let cards = 0;
    try { cards = (await gcJson<{ cards: number }>(`/api/order-gift-cards?view=template_usage&ids=${encodeURIComponent(tp.id)}`)).cards; } catch { /* นับไม่ได้ = ไม่เตือน */ }
    if (cards > 0 && !(await askConfirm({
      title: t(`ลบแม่แบบ "${tp.name}"?`, `Delete template "${tp.name}"?`),
      message: t(
        `แม่แบบนี้ใช้กับการ์ดไปแล้ว ${cards.toLocaleString("th-TH")} ใบ — การ์ดเก่ายังเปิดและพิมพ์ซ้ำได้ตามเดิม (เก็บหน้าตาไว้ในการ์ดแล้ว) · ใบใหม่จะเลือกแม่แบบนี้ไม่ได้ · กู้คืนได้จากถังขยะแม่แบบ`,
        `This template is already used on ${cards.toLocaleString("en-US")} cards — old cards can still be opened and reprinted (their design is saved in the card) · New cards can't use this template · You can restore it from the template trash`,
      ),
      confirmText: t("ย้ายลงถังขยะ", "Move to trash"), variant: "danger",
    }))) return;
    try {
      const r = await del({ kind: "template", ids: [tp.id] });
      changed();
      toast.undo(t(`ย้าย "${tp.name}" ลงถังขยะแล้ว`, `Moved "${tp.name}" to trash`), async () => { await del({ kind: "template", ids: r.ids ?? [tp.id], restore: true }); changed(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const resetBuiltin = async (tp: Tpl) => {
    try {
      const r = await post<{ builtin: string }>({ action: "template_reset_builtin", id: tp.id });
      changed();
      toast.undo(t(`คืนค่าเดิม "${tp.name}" แล้ว (ฉบับที่แก้อยู่ในถังขยะ)`, `Restored original "${tp.name}" (edited version is in the trash)`), async () => { await post({ action: "template_unreset", id: tp.id, builtin: r.builtin }); changed(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const renameGroup = async (from: string) => {
    const to = (await askText({ title: t("เปลี่ยนชื่อกลุ่ม", "Rename group"), message: t("ชื่อกลุ่มใหม่ (ทุกแม่แบบในกลุ่มย้ายตาม)", "New group name (all templates in the group move with it)"), initial: from, required: true, confirmText: t("เปลี่ยนชื่อ", "Rename") }))?.trim();
    if (!to || to === from) return;
    try {
      await post({ action: "template_group_rename", from, to });
      changed();
      toast.undo(t(`เปลี่ยนชื่อกลุ่มเป็น "${to}" แล้ว`, `Renamed group to "${to}"`), async () => { await post({ action: "template_group_rename", from: to, to: from }); changed(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  // ── ลาก-วาง (ด้ามจับ ⋮⋮) ──
  const onDrop = (e: DragEvent, group: string, index?: number) => {
    e.preventDefault(); e.stopPropagation();
    const d = drag; setDrag(null); setOver(null);
    if (d) void moveTo(d.id, group, index);
  };

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!tpls) return <LoadingState />;
  const pass = (tp: Tpl) => (kind === "msg" ? acceptsMessage(tp.doc) : kind === "fixed" ? !acceptsMessage(tp.doc) : kind === "fold" ? isFolded(tp.doc) : kind === "special" ? isSpecialTemplate(tp) : true);
  const iconBtn = "inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30";
  const textBtn = "inline-flex h-7 items-center rounded-md border border-slate-200 px-2 text-[12px] hover:bg-slate-50";
  const changeTypeHint = t("เปลี่ยนชนิดในหน้าแก้", "Change the type on the edit page");
  // โหมด newTab: กดลิงก์ = เปิดตัวออกแบบเป็นป๊อปในหน้านี้ (ไม่เปิดแท็บใหม่ — แอปที่ติดตั้งจะเด้งไป Chrome)
  const tab = newTab ? { onClick: (e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); setEmbed(e.currentTarget.getAttribute("href")); } } : {};
  return (
    <div>
      {embed && (
        <EmbedModal url={embed} title={t("ออกแบบแม่แบบการ์ด", "Card template designer")} storageKey="gift-template-embed" zClass="z-[260]" portal
          onClose={() => { setEmbed(null); void load(); changed(); }} />
      )}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-slate-500">{t("ออกแบบครั้งเดียว ใบต่อไปพนักงานแก้แค่ข้อความ · ลากด้ามจับ ⋮⋮ หรือกด ▲▼ เพื่อเลื่อนลำดับ (บันทึกเอง ย้อนได้) · เลข 1, 2, 3 = ลำดับที่พนักงานเห็นตอนเลือกการ์ด", "Design once — after that staff only edit the message · Drag the ⋮⋮ handle or press ▲▼ to reorder (saves automatically, can be undone) · Numbers 1, 2, 3 = the order staff see when picking a card")}</p>
        <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setAiOpen(true)} title={t("คัดลอก prompt ไปสร้างรูปการ์ดใน ChatGPT / Gemini จากรูป reference", "Copy a prompt to make card artwork in ChatGPT / Gemini from a reference image")}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 text-sm text-violet-700 hover:bg-violet-50"><Icon value="i:sparkles" /> {t("Prompt การ์ด AI", "AI card prompt")}</button>
        <Popover align="right" panelClassName="w-64 p-1.5 text-[13px]" trigger={(toggle) => <button type="button" onClick={toggle} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:plus" /> {t("ออกแบบแม่แบบใหม่", "Design new template")}</button>}>
          {() => (
            <div className="space-y-0.5">
              <Link {...tab} href="/order-ops/gift-cards/template" className="block rounded px-2 py-1.5 hover:bg-slate-50"><b className="font-medium">{t("การ์ดแผ่นเดียว", "Single card")}</b><span className="block text-[11px] text-slate-500">{t("ขนาด A6 / นามบัตร / กำหนดเอง", "A6 / business card / custom size")}</span></Link>
              <Link {...tab} href="/order-ops/gift-cards/template?new=fold-side" className="block rounded px-2 py-1.5 hover:bg-slate-50"><b className="font-medium">{t("การ์ดพับ A6 · พับข้าง", "A6 folded card · side fold")}</b><span className="block text-[11px] text-slate-500">{t("กระดาษ A5 พับครึ่ง เปิดแบบหนังสือ · ข้อความลูกค้าอยู่ด้านใน", "A5 paper folded in half, opens like a book · customer message inside")}</span></Link>
              <Link {...tab} href="/order-ops/gift-cards/template?new=fold-top" className="block rounded px-2 py-1.5 hover:bg-slate-50"><b className="font-medium">{t("การ์ดพับ A6 · พับบน", "A6 folded card · top fold")}</b><span className="block text-[11px] text-slate-500">{t("กระดาษ A5 พับครึ่ง เปิดขึ้น · ข้อความลูกค้าอยู่ด้านใน", "A5 paper folded in half, opens upward · customer message inside")}</span></Link>
            </div>
          )}
        </Popover>
        </div>
      </div>
      {aiOpen && <CardAiPromptDialog onClose={() => setAiOpen(false)} />}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {([["", t("ทั้งหมด", "All")], ["msg", t(TEMPLATE_FILL_LABEL.fillable.th, TEMPLATE_FILL_LABEL.fillable.en)], ["fixed", t(TEMPLATE_FILL_LABEL.fixed.th, TEMPLATE_FILL_LABEL.fixed.en)], ["fold", t("การ์ดพับ", "Folded card")], ["special", t("การ์ดพิเศษ", "Special card")]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`h-7 rounded-full border px-3 text-[12px] ${kind === k ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
        ))}
        {kind && <span className="self-center text-[11px] text-slate-400">{t("กำลังกรองอยู่ — กด \"ทั้งหมด\" เพื่อเลื่อนลำดับ", "Filter is on — press \"All\" to reorder")}</span>}
      </div>
      {groups.map(({ group, items }) => {
        const shown = items.filter(pass);
        if (!shown.length && kind) return null;
        return (
          <div key={group}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(`g:${group}`); } }}
            onDrop={(e) => onDrop(e, group)}
            className={`mb-4 rounded-xl border bg-white p-3 transition-colors ${over === `g:${group}` && drag ? "border-violet-300 bg-violet-50/30" : "border-slate-200"}`}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Icon value="i:folder" />
              <b className="text-sm font-semibold text-slate-800">{groupLabel(group)}</b>
              <span className="text-[12px] text-slate-400">{t(`${items.length} แบบ`, `${items.length} templates`)}</span>
              <span className="flex-1" />
              {group !== NO_GROUP && items.some((tp) => !tp.builtin) && <button type="button" onClick={() => void renameGroup(group)} className={textBtn}>{t("เปลี่ยนชื่อกลุ่ม", "Rename group")}</button>}
              <Link {...tab} href={`/order-ops/gift-cards/template?group=${encodeURIComponent(group === NO_GROUP ? "" : group)}`} className={`${textBtn} gap-1 text-slate-600`}><Icon value="i:plus" /> {t("เพิ่มในกลุ่มนี้", "Add to this group")}</Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {shown.map((tp) => {
                const i = items.indexOf(tp);
                const editedBuiltin = !!tp.replaces_builtin;
                return (
                  <div key={tp.id}
                    onDragOver={(e) => { if (drag && drag.id !== tp.id) { e.preventDefault(); e.stopPropagation(); setOver(tp.id); } }}
                    onDrop={(e) => onDrop(e, group, i)}
                    className={`rounded-lg border p-2 transition ${drag?.id === tp.id ? "opacity-40" : ""} ${over === tp.id && drag ? "border-violet-400 ring-2 ring-violet-200" : "border-slate-200"}`}>
                    <CardPreview doc={tp.doc} maxHeight={130} marks fold={foldLine(tp.doc)} />
                    <div className="mt-2 flex items-center gap-1.5">
                      {!kind && (
                        <span draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", tp.id); setDrag({ id: tp.id, group }); }} onDragEnd={() => { setDrag(null); setOver(null); }}
                          title={t("ลากเพื่อเลื่อนลำดับ / ย้ายกลุ่ม", "Drag to reorder / move to another group")} aria-label={t("ลากเพื่อเลื่อนลำดับ", "Drag to reorder")} className="cursor-grab text-slate-400 hover:text-slate-600 active:cursor-grabbing"><Icon value="i:grip-vertical" /></span>
                      )}
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-50 text-[11px] font-medium text-violet-700">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-800" title={tp.name}>{tp.name}</span>
                      {!kind && <>
                        <button type="button" disabled={busy || i === 0} onClick={() => void moveTo(tp.id, group, i - 1)} aria-label={t("เลื่อนขึ้น", "Move up")} title={t("เลื่อนขึ้น", "Move up")} className={iconBtn}><Icon value="i:chevron-up" /></button>
                        <button type="button" disabled={busy || i === items.length - 1} onClick={() => void moveTo(tp.id, group, i + 1)} aria-label={t("เลื่อนลง", "Move down")} title={t("เลื่อนลง", "Move down")} className={iconBtn}><Icon value="i:chevron-down" /></button>
                      </>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {acceptsMessage(tp.doc) ? <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700" title={t("มีช่องให้กรอกข้อความลูกค้า", "Has a box for the customer's message")}>{t(TEMPLATE_FILL_LABEL.fillable.th, TEMPLATE_FILL_LABEL.fillable.en)}</span> : <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 text-[10px] text-amber-800" title={t("ข้อความพิมพ์มาในตัว กรอกเพิ่มไม่ได้", "Text is printed in — no message box")}><Icon value="i:lock" className="h-2.5 w-2.5" />{t(TEMPLATE_FILL_LABEL.fixed.th, TEMPLATE_FILL_LABEL.fixed.en)}</span>}
                      {isFolded(tp.doc) && <span className="rounded-full bg-sky-50 px-1.5 text-[10px] text-sky-700">{t("การ์ดพับ A6", "A6 folded card")}</span>}
                      {/* ชนิดการ์ด = ป้ายอ่านอย่างเดียว เปลี่ยนในหน้า "แก้" (สเปก 1.9) */}
                      {isSpecialTemplate(tp) ? <span className="rounded-full bg-violet-100 px-1.5 text-[10px] font-medium text-violet-800" title={changeTypeHint}>{t("การ์ดพิเศษ", "Special card")}</span> : <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500" title={changeTypeHint}>{t("การ์ดธรรมดา", "Standard card")}</span>}
                      {tp.builtin && <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">{t("ในตัว", "Built-in")}</span>}
                      {editedBuiltin && <span className="rounded bg-amber-50 px-1.5 text-[10px] text-amber-700">{t("ในตัว · แก้แล้ว", "Built-in · edited")}</span>}
                      {tp.is_default && <span className="rounded bg-emerald-50 px-1.5 text-[10px] text-emerald-700">{t("หลัก", "Default")}</span>}
                    </div>
                    {/* ปุ่มแถวเดียว (เจ้าของสั่ง 2026-12-14): แก้ + เมนู ⋯ (ทำสำเนา · ย้ายกลุ่ม · คืนค่าเดิม · ลบ) */}
                    <div className="mt-2 flex items-center gap-1">
                      <Link {...tab} href={`/order-ops/gift-cards/template?id=${encodeURIComponent(tp.id)}`} className={`${textBtn} gap-1`}><Icon value="i:pencil" className="h-3.5 w-3.5" />{t("แก้", "Edit")}</Link>
                      <span className="flex-1" />
                      <Popover align="right" panelClassName="w-56 p-1 text-[13px]"
                        trigger={(toggle) => <button type="button" onClick={toggle} aria-label={t(`คำสั่งอื่นของ ${tp.name}`, `More actions for ${tp.name}`)} title={t("ทำสำเนา · ย้ายกลุ่ม · ลบ", "Duplicate · Move · Delete")} className={iconBtn}><Icon value="i:dots-vertical" /></button>}>
                        {(close) => (
                          <TplMoreMenu close={close} newTab={newTab} otherGroups={groupNames.filter((g) => g !== group).map((g) => ({ key: g, label: groupLabel(g) }))} editedBuiltin={editedBuiltin}
                            onCopy={() => void copy(tp)} onMove={(g) => void moveTo(tp.id, g)} onMoveNew={() => void moveToNewGroup(tp.id)} onReset={() => void resetBuiltin(tp)} onDelete={() => void remove(tp)} />
                        )}
                      </Popover>
                    </div>
                  </div>
                );
              })}
              {drag && drag.group !== group && <div className="flex min-h-[4rem] items-center justify-center rounded-lg border-2 border-dashed border-violet-200 text-[12px] text-violet-500">{t("วางที่นี่ = ย้ายมากลุ่มนี้", "Drop here to move to this group")}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** เมนู ⋯ ใต้การ์ดแม่แบบ — ย้ายกลุ่มกางรายการกลุ่มในเมนูเดียวกัน (ไม่ซ้อนป๊อป) */
function TplMoreMenu({ close, newTab, otherGroups, editedBuiltin, onCopy, onMove, onMoveNew, onReset, onDelete }: {
  close: () => void; newTab: boolean; otherGroups: { key: string; label: string }[]; editedBuiltin: boolean;
  onCopy: () => void; onMove: (group: string) => void; onMoveNew: () => void; onReset: () => void; onDelete: () => void;
}) {
  const t = useT();
  const [moving, setMoving] = useState(false);
  const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-50";
  const run = (fn: () => void) => () => { close(); fn(); };
  if (moving) return (
    <div>
      <button type="button" onClick={() => setMoving(false)} className={`${item} text-[12px] text-slate-500`}><Icon value="i:chevron-right" className="h-3.5 w-3.5 rotate-180" />{t("ย้ายไปกลุ่ม…", "Move to group…")}</button>
      <div className="my-1 border-t border-slate-100" />
      <div className="max-h-56 overflow-y-auto">
        {otherGroups.map((g) => <button key={g.key} type="button" onClick={run(() => onMove(g.key))} className={item}><Icon value="i:folder" className="h-3.5 w-3.5 text-slate-400" />{g.label}</button>)}
        <button type="button" onClick={run(onMoveNew)} className={`${item} text-violet-700 hover:bg-violet-50`}><Icon value="i:plus" className="h-3.5 w-3.5" />{t("กลุ่มใหม่…", "New group…")}</button>
      </div>
    </div>
  );
  return (
    <div>
      {/* ทำสำเนา: แท็บใหม่ต้องเปิดตอนกด — onCopy เปิดแท็บก่อนรอ API (ปิดเมนูหลังเรียก) */}
      <button type="button" onClick={() => { onCopy(); close(); }} className={item}><Icon value="i:copy" className="h-3.5 w-3.5 text-slate-500" />{t("ทำสำเนา", "Duplicate")}</button>
      <button type="button" onClick={() => setMoving(true)} className={item}><Icon value="i:folder" className="h-3.5 w-3.5 text-slate-500" />{t("ย้ายกลุ่ม…", "Move to group…")}<Icon value="i:chevron-right" className="ml-auto h-3.5 w-3.5 text-slate-400" /></button>
      {editedBuiltin && <button type="button" onClick={run(onReset)} className={`${item} text-amber-700 hover:bg-amber-50`}><Icon value="i:arrow-back-up" className="h-3.5 w-3.5" />{t("คืนค่าเดิม", "Restore original")}</button>}
      <div className="my-1 border-t border-slate-100" />
      <button type="button" onClick={run(onDelete)} className={`${item} text-rose-600 hover:bg-rose-50`}><Icon value="i:trash" className="h-3.5 w-3.5" />{t("ลบ (ไปถังขยะ)", "Delete (to trash)")}</button>
    </div>
  );
}

/** ถังขยะแม่แบบ — หัวข้อของตัวเองในหน้าตั้งค่า (ข้อเสนอ 3) · กู้คืนได้เสมอ */
function TemplateTrash({ reloadKey, onChanged }: { reloadKey: number; onChanged?: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<Tpl[] | null>(null);
  const load = useCallback(async () => {
    try { setRows((await gcJson<{ templates: Tpl[] }>("/api/order-gift-cards?view=templates&trash=1")).templates); }
    catch (e) { toast.error((e as Error).message); setRows([]); }
  }, [toast]);
  useEffect(() => { void load(); }, [load, reloadKey]);
  const restore = async (tp: Tpl) => {
    try {
      await del({ kind: "template", ids: [tp.id], restore: true });
      void load(); onChanged?.();
      toast.undo(t(`กู้ "${tp.name}" คืนแล้ว`, `Restored "${tp.name}"`), async () => { await del({ kind: "template", ids: [tp.id] }); void load(); onChanged?.(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  if (!rows) return <LoadingState />;
  if (!rows.length) return <p className="rounded-lg bg-slate-50 p-3 text-[12px] text-slate-500">{t("ถังขยะแม่แบบว่าง", "Template trash is empty")}</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {rows.map((tp) => (
        <div key={tp.id} className="rounded-lg border border-slate-200 bg-white p-2">
          <div className="opacity-60"><CardPreview doc={tp.doc} maxHeight={90} fold={foldLine(tp.doc)} /></div>
          <p className="mt-1.5 truncate text-[12px] font-medium text-slate-700" title={tp.name}>{tp.name}</p>
          <p className="text-[11px] text-slate-400">{tp.replaces_builtin ? t("แม่แบบในตัว · ", "Built-in template · ") : ""}{t("ลบเมื่อ", "Deleted")} {tp.deleted_at ? formatDateTime(tp.deleted_at) : "—"}</p>
          <button type="button" onClick={() => void restore(tp)} className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[12px] text-sky-700 hover:bg-slate-50"><Icon value="i:arrow-back-up" /> {t("กู้คืน", "Restore")}</button>
        </div>
      ))}
    </div>
  );
}

/** ฟอนต์ของแบรนด์ — อัปโหลด .ttf/.otf/.woff/.woff2 ใช้ในตัวออกแบบการ์ด */
function BrandFonts() {
  const t = useT();
  const toast = useToast();
  const [fonts, setFonts] = useState<Font[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fontRef = useRef<HTMLInputElement>(null);
  useCardFonts(fonts ?? []);
  const load = useCallback(async () => {
    try { setFonts((await gcJson<{ fonts: Font[] }>("/api/order-gift-cards?view=fonts")).fonts); }
    catch (e) { toast.error((e as Error).message); setFonts([]); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  const remove = async (f: Font) => {
    try {
      await del({ kind: "font", ids: [f.id] });
      void load();
      toast.undo(t(`ลบฟอนต์ "${f.name}" แล้ว`, `Deleted font "${f.name}"`), async () => { await del({ kind: "font", ids: [f.id], restore: true }); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", f);
      const res = await apiFetch("/api/order-gift-cards/fonts", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
      toast.success(t(`เพิ่มฟอนต์ "${j.font.name}" แล้ว`, `Added font "${j.font.name}"`)); void load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); if (fontRef.current) fontRef.current.value = ""; }
  };
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-slate-500">{t("อัปโหลดไฟล์ .ttf / .otf / .woff / .woff2 (ไม่เกิน 4 MB) แล้วเลือกใช้ในตัวออกแบบได้ทันที · มีฟอนต์ Google ให้ 20 แบบอยู่แล้ว", "Upload a .ttf / .otf / .woff / .woff2 file (max 4 MB) and use it in the card designer right away · 20 Google fonts are already included")}</p>
        <button type="button" disabled={busy} onClick={() => fontRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:upload" /> {busy ? t("กำลังอัปโหลด…", "Uploading…") : t("อัปโหลดฟอนต์", "Upload font")}</button>
        <input ref={fontRef} type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {!fonts ? <LoadingState /> : fonts.length === 0 ? <p className="rounded-lg bg-slate-50 p-3 text-[12px] text-slate-500">{t("ยังไม่มีฟอนต์ของแบรนด์", "No brand fonts yet")}</p> : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {fonts.map((f) => (
            <div key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
              {/* "สวัสดี Aa" = ตัวอย่างตัวอักษร ให้เห็นว่าฟอนต์มีไทย+อังกฤษ — ไม่แปล */}
              <span className="min-w-0 flex-1 truncate text-lg" style={{ fontFamily: `'gcf-${f.id.replace(/[^a-z0-9]/gi, "").slice(0, 32)}', sans-serif` }}>{f.name} สวัสดี Aa</span>
              <span className="text-[11px] text-slate-400">{f.format}</span>
              <button type="button" onClick={() => void remove(f)} className="text-[12px] text-rose-600 hover:underline">{t("ลบ", "Delete")}</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
