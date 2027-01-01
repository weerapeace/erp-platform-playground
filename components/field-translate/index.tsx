"use client";
/**
 * 🌐 ปุ่มแปลรายช่อง (ของกลาง · เจ้าของเลือกแบบ A 2027-01-01) — AI ตัวถูก (Claude Haiku)
 *   TranslateFieldButton + TranslateFieldPanel = ฟอร์มที่มีช่องคู่ภาษา (ปลายทางว่าง = ใส่ให้เลย · มีข้อความแล้ว = โชว์ให้เลือกก่อน)
 *   DraftTranslate = ช่องเดียวไม่มีคู่ภาษา (ร่างลงร้าน) แปลข้อความที่กำลังแก้ → โชว์ให้เลือกก่อนเสมอ
 *   ผลเก็บนอก component → สลับภาษา/แท็บแล้วไม่หาย · ต้นฉบับเปลี่ยน = ผลเก่าไม่โชว์
 *   คู่มือ: docs/field-translate.md
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Spinner } from "@/components/spinner";
import { useToast } from "@/components/toast";
import { hasThai, isBlankText, issueText, type TranslationIssue } from "@/lib/field-translate";
import { translateFormText, translateListingText, type FieldTranslation } from "@/lib/field-translate-client";
import { isHtmlNote, noteToText } from "@/lib/rich-note";

type Slot = { busy: boolean; src: string; got: FieldTranslation | null };
const EMPTY: Slot = { busy: false, src: "", got: null };
const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
const slotOf = (id: string) => slots.get(id) ?? EMPTY;
const setSlot = (id: string, s: Slot | null) => { if (s) slots.set(id, s); else slots.delete(id); listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const useSlot = (id: string) => useSyncExternalStore(subscribe, () => slotOf(id), () => EMPTY);

const BTN = "inline-flex items-center gap-1 rounded-full border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50 disabled:opacity-50 max-sm:min-h-8";

function ResultBox({ got, useLabel, saving, onUse, onDismiss }: { got: FieldTranslation; useLabel: string; saving: boolean; onUse: () => void; onDismiss: () => void }) {
  const t = useT();
  return (
    // อยู่ใน <label> ของช่อง → กันคลิกในกล่องไปกดปุ่มแรกของหัวช่อง
    <div onClick={(e) => e.preventDefault()} data-translate-panel className="mt-1.5 rounded-lg border border-sky-200 bg-white p-3 text-[13px] font-normal text-slate-700">
      <div className="font-medium text-sky-700"><Icon value="🌐" size={14} className="mr-1 inline-block align-[-2px]" />{t("คำแปล", "Translation")}</div>
      <div className="mt-1.5 max-h-72 overflow-y-auto whitespace-pre-wrap break-words leading-relaxed">{isHtmlNote(got.text) ? noteToText(got.text) : got.text}</div>
      <IssueList issues={got.issues} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={saving} onClick={onUse} className="h-8 rounded-md bg-sky-600 px-3 text-[12.5px] font-medium text-white hover:bg-sky-700 disabled:opacity-50 max-sm:h-10 max-sm:flex-1">{saving ? t("กำลังบันทึก…", "Saving…") : useLabel}</button>
        <button type="button" disabled={saving} onClick={onDismiss} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-600 hover:bg-slate-50 disabled:opacity-50 max-sm:h-10 max-sm:flex-1">{t("ไม่ใช้", "Dismiss")}</button>
      </div>
    </div>
  );
}
function IssueList({ issues }: { issues: TranslationIssue[] }) {
  const t = useT();
  if (!issues.length) return null;
  return (
    <ul role="alert" className="mt-2 space-y-0.5 text-[12px] text-amber-700">
      {issues.map((i) => <li key={i.kind}><Icon name="warning" size={13} className="mr-1 inline-block align-[-2px]" />{issueText(i, t)}</li>)}
    </ul>
  );
}

export type TranslateFieldProps = {
  /** รายการ + ช่องปลายทาง (ไม่ซ้ำทั้งหน้า) */
  id: string;
  to: string;
  /** ชื่อภาษาต้นทาง ตามภาษาหน้าจอ เช่น "ไทย" */
  fromLabel: string;
  src: string;
  /** true = หน้าดู (กดใช้แล้วบันทึกทันที) → โชว์ให้ดูก่อนเสมอ */
  savesNow: boolean;
  /** ค่าปลายทางล่าสุด · null = ผู้ใช้เปลี่ยนรายการ/โหมดไปแล้ว */
  current: () => string | null;
  apply: (text: string) => Promise<boolean>;
};

export function TranslateFieldButton(p: TranslateFieldProps) {
  const t = useT();
  const toast = useToast();
  const slot = useSlot(p.id);
  const cost = useAiCostNotice("ai.translate", "form");
  const shown = !!slot.got && slot.src === p.src;
  const go = async () => {
    if (slotOf(p.id).busy) return;
    setSlot(p.id, { busy: true, src: p.src, got: null });
    try {
      const got = await translateFormText(p.src, p.to);
      const before = p.current();
      if (before !== null && isBlankText(before) && !p.savesNow && !got.issues.length) {
        setSlot(p.id, null);
        if (await p.apply(got.text)) toast.undo(t("แปลแล้ว ยังไม่บันทึกจนกว่าจะกดบันทึก", "Translated. Not saved until you press Save."), async () => { await p.apply(before); });
      } else setSlot(p.id, { busy: false, src: p.src, got });
      if (got.calls) void cost.notify(got.calls, t("แปลแล้ว", "Translated"));
      else toast.info(t("AI ใช้ไม่ได้ตอนนี้ ใช้ตัวแปลฟรีแทน ควรอ่านทวน", "AI is unavailable, so the free translator was used. Please proofread."));
    } catch (e) {
      setSlot(p.id, null);
      toast.error(e instanceof Error ? e.message : t("แปลไม่สำเร็จ", "Translation failed"));
    }
  };
  return (
    <span className="ml-1.5 inline-flex flex-wrap items-center gap-1 align-middle font-normal not-italic">
      <button type="button" disabled={slot.busy || shown} data-translate-field={p.id} className={BTN}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); void go(); }}
        title={t("แปลช่องนี้ด้วย AI ตัวประหยัด · มีข้อความอยู่แล้วจะให้ดูก่อน ไม่ทับเอง", "Translate this field with the low-cost AI. Existing text is never overwritten without asking.")}>
        {slot.busy ? <Spinner size={12} /> : <Icon value="🌐" size={12} />}
        {slot.busy ? t("กำลังแปล…", "Translating…") : t(`แปลจาก${p.fromLabel}`, `From ${p.fromLabel}`)}
      </button>
      <AiPriceTag k="ai.translate" place="form" />
    </span>
  );
}

export function TranslateFieldPanel(p: TranslateFieldProps) {
  const t = useT();
  const toast = useToast();
  const slot = useSlot(p.id);
  const [saving, setSaving] = useState(false);
  if (!slot.got || slot.src !== p.src) return null;
  const got = slot.got;
  const onUse = async () => {
    const before = p.current();
    if (before === null) return;
    setSaving(true);
    const ok = await p.apply(got.text).finally(() => setSaving(false));
    if (!ok) return;
    setSlot(p.id, null);
    toast.undo(p.savesNow ? t("บันทึกคำแปลแล้ว", "Translation saved") : t("ใส่คำแปลแล้ว ยังไม่บันทึกจนกว่าจะกดบันทึก", "Translation added. Not saved until you press Save."), async () => { await p.apply(before); });
  };
  return <ResultBox got={got} saving={saving} useLabel={p.savesNow ? t("ใช้และบันทึก", "Use & save") : t("ใช้ข้อความนี้", "Use this text")} onUse={() => void onUse()} onDismiss={() => setSlot(p.id, null)} />;
}

/** ร่างลงร้าน: ช่องเดียวไม่มีคู่ภาษา — มีอักษรไทย = แปลเป็นอังกฤษ · ไม่มี = แปลเป็นไทย · ใส่ลงช่องที่กำลังแก้ (ยังไม่บันทึกร่าง) */
export function DraftTranslate({ value, onUse }: { value: string; onUse: (text: string) => void }) {
  const t = useT();
  const toast = useToast();
  const cost = useAiCostNotice("ai.translate", "listing");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ src: string; got: FieldTranslation } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const plain = isHtmlNote(value) ? noteToText(value) : value;
  const to = hasThai(plain) ? "en" : "th";
  const go = async () => {
    setBusy(true);
    try {
      const got = await translateListingText(value, to);
      if (alive.current) setRes({ src: value, got });
      if (got.calls) void cost.notify(got.calls, t("แปลแล้ว", "Translated"));
      else toast.info(t("AI ใช้ไม่ได้ตอนนี้ ใช้ตัวแปลฟรีแทน ควรอ่านทวน", "AI is unavailable, so the free translator was used. Please proofread."));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("แปลไม่สำเร็จ", "Translation failed")); }
    finally { if (alive.current) setBusy(false); }
  };
  const use = (text: string) => {
    const before = value;
    onUse(text); setRes(null);
    toast.undo(t("ใส่คำแปลแล้ว ยังไม่บันทึกลงร่าง", "Translation added. Not saved to the draft yet."),
      () => { if (alive.current) onUse(before); else toast.info(t("ปิดช่องแก้ไขไปแล้ว จึงไม่ได้ย้อนให้", "The editor is closed, so nothing was undone")); });
  };
  const shown = res && res.src === value ? res.got : null;
  return (
    <div data-draft-translate>
      <span className="inline-flex flex-wrap items-center gap-1">
        <button type="button" disabled={busy || !!shown || isBlankText(plain)} onClick={() => void go()} className={BTN}>
          {busy ? <Spinner size={12} /> : <Icon value="🌐" size={12} />}
          {busy ? t("กำลังแปล…", "Translating…") : to === "en" ? t("แปลเป็นอังกฤษ", "Translate to English") : t("แปลเป็นไทย", "Translate to Thai")}
        </button>
        <AiPriceTag k="ai.translate" place="listing" />
      </span>
      {shown && <ResultBox got={shown} saving={false} useLabel={t("ใช้ข้อความนี้", "Use this text")} onUse={() => use(shown.text)} onDismiss={() => setRes(null)} />}
    </div>
  );
}
