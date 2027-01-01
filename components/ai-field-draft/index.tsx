"use client";
/**
 * ✨ AiFieldButton + AiFieldPanel — ปุ่ม "AI คิด" รายช่อง (ชื่อสินค้า / Introduction / Description) + กล่องผลใต้ช่อง
 *   AI ตัวเดียวกับป๊อป "ให้ AI คิดรายละเอียด" (components/ai-product-detail) · ไม่ทับของเดิมจนกด "ใช้อันนี้"
 *   ผลเก็บนอก component (ต่อสินค้า + ต่อช่อง) → สลับภาษา/แท็บ/ปิดลิ้นชัก แล้วผลที่จ่ายเงินไปแล้วไม่หาย และไม่สั่ง AI ซ้ำเอง
 *   คู่มือ: docs/ai-field-draft.md
 */
import { useState, useSyncExternalStore } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Spinner } from "@/components/spinner";
import { useToast } from "@/components/toast";
import { AiPriceTag, useAiCostNotice, useAiPrice } from "@/components/ai-price-tag";
import { Popover } from "@/components/popover";
import { apiFetch } from "@/lib/api";
import { ECONOMY_MODEL } from "@/lib/ai-caption-models";
import { formatAiThb, shortModelLabel } from "@/lib/ai-price";
import { tr } from "@/lib/lang";
import { useUserPref } from "@/lib/use-user-pref";
import { DRAFT_SETUP_KEY, normalizeSetup, templateFor } from "@/lib/ai-draft-setup";
import { FALLBACK_POPUP_DEFAULTS, readMyPopupDefaults, type PartHow } from "@/lib/product-detail-draft";
import { AI_FIELD_PARTS, draftFromResult, draftPatch, refinePart, type AiFieldDraft } from "@/lib/ai-field-draft";

type Slot = { open: boolean; busy: boolean; err: string | null; drafts: AiFieldDraft[]; at: number; reason: string };
const EMPTY: Slot = { open: false, busy: false, err: null, drafts: [], at: 0, reason: "" };
const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
const slotOf = (id: string) => slots.get(id) ?? EMPTY;
const setSlot = (id: string, patch: Partial<Slot>) => { slots.set(id, { ...slotOf(id), ...patch }); listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const useSlot = (id: string) => useSyncExternalStore(subscribe, () => slotOf(id), () => EMPTY);

type Common = { parentId: string; fieldKey: string; values: Record<string, unknown> };

const SERVICE = "ai.product_detail";
type Mode = "team" | "economy";
const parseMode = (v: unknown): Mode | null => (v === "team" || v === "economy" ? v : null);

/** รุ่นที่คนนี้เลือกไว้ (จำต่อคน · ทุกปุ่ม "AI คิด" ใช้ค่าเดียวกัน) — team = รุ่นที่ศูนย์ AI ตั้งไว้ · economy = Haiku เฉพาะครั้งที่กด ไม่เปลี่ยนค่าของทีม */
function useMode() {
  const [saved, setMode] = useUserPref<Mode>("ai_field_model", "team", parseMode);
  const teamModel = useAiPrice(SERVICE)?.model ?? null;
  const canPick = teamModel !== ECONOMY_MODEL;   // ทีมตั้งเป็นรุ่นประหยัดอยู่แล้ว = ไม่มีอะไรให้เลือก
  const mode: Mode = canPick ? saved : "team";
  const model = mode === "economy" ? ECONOMY_MODEL : undefined;
  return { mode, setMode, canPick, model, name: shortModelLabel(model ?? teamModel).replace(/\s[\d.]+$/, "") };
}

function ModeMenu({ mode, pick }: { mode: Mode; pick: (m: Mode) => void }) {
  const t = useT();
  const team = useAiPrice(SERVICE);
  const eco = useAiPrice(SERVICE, null, ECONOMY_MODEL);
  const rows = [
    { m: "team" as const, name: shortModelLabel(team?.model) || t("รุ่นของทีม", "Team model"), note: t("รุ่นที่ทีมตั้งไว้ เขียนละเอียดกว่า", "Team default, richer writing"), cost: team?.cost },
    { m: "economy" as const, name: shortModelLabel(ECONOMY_MODEL), note: t("เร็ว ประหยัด", "Fast and cheap"), cost: eco?.cost },
  ];
  return (
    <div role="group" aria-label={t("เลือกรุ่น AI", "Choose AI model")}>
      {rows.map((r) => (
        <button key={r.m} type="button" aria-pressed={mode === r.m} onClick={() => pick(r.m)}
          className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-slate-50 ${mode === r.m ? "bg-fuchsia-50 text-fuchsia-700" : "text-slate-700"}`}>
          <span><span className="block font-medium">{r.name}</span><span className="block text-[11px] text-slate-500">{r.note}</span></span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-500">{r.cost && `~${formatAiThb(r.cost.per_call_thb)}`}{mode === r.m && <Icon name="check" />}</span>
        </button>
      ))}
    </div>
  );
}

/** ลูกศรเลือกรุ่น ต่อท้ายปุ่ม — คลิกในเมนูไม่ไปถึง <label>/แถวของช่อง */
function ModePicker({ mode, setMode, disabled, className }: { mode: Mode; setMode: (m: Mode) => void; disabled: boolean; className: string }) {
  const t = useT();
  return (
    <span className="inline-flex [&>div]:flex" onClick={(e) => e.stopPropagation()}>
      <Popover width={250} panelClassName="w-[250px] p-1" trigger={(toggle, open) => (
        <button type="button" disabled={disabled} aria-expanded={open} aria-label={t("เลือกรุ่น AI", "Choose AI model")} title={t("เลือกรุ่น AI", "Choose AI model")}
          onClick={(e) => { e.preventDefault(); toggle(); }} className={className}><Icon name="chevron-down" /></button>
      )}>
        {(close) => <ModeMenu mode={mode} pick={(m) => { setMode(m); close(); }} />}
      </Popover>
    </span>
  );
}

/** เรียก AI 1 ครั้ง — ไม่มี how = ร่างแรก (ดูรูป) · มี how = ปรับจากฉบับที่โชว์อยู่ (ไม่ส่งรูป) · คืน true เมื่อได้ผล */
async function runAi({ parentId, fieldKey, values }: Common, opts: { how?: PartHow; hint?: string; model?: string } = {}): Promise<boolean> {
  const id = `${parentId}:${fieldKey}`;
  const cur = slotOf(id);
  if (cur.busy) return false;
  const { part } = AI_FIELD_PARTS[fieldKey];
  const shown = cur.drafts[cur.at];
  setSlot(id, { open: true, busy: true, err: null });
  try {
    // แม่แบบของแบรนด์ + สไตล์เริ่มต้น = ชุดเดียวกับป๊อปคิดรวม (โหลดไม่ได้ = หยุด ไม่เขียนผิดแม่แบบ)
    const cfgRes = await apiFetch(`/api/ui-config?key=${DRAFT_SETUP_KEY}`);
    const cfg = await cfgRes.json().catch(() => ({}));
    if (!cfgRes.ok || cfg?.error) throw new Error(cfg?.error || tr("โหลดแม่แบบการเขียนไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the writing template. Please try again."));
    const setup = normalizeSetup(cfg.value);
    const defaults = readMyPopupDefaults() ?? setup.popup_defaults ?? FALLBACK_POPUP_DEFAULTS;
    const brandId = typeof values.brand_id === "string" ? values.brand_id : null;
    const r = await apiFetch("/api/ai/product-detail", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        parent_id: parentId, fields: [part], template: templateFor(setup, brandId) ?? undefined, style: defaults.style,
        override: brandId ? { brand_id: brandId } : undefined, hint: opts.hint?.trim() || undefined, model: opts.model,
        ...(opts.how && shown ? { part: refinePart(part, opts.how, shown, values) } : { examples: defaults.examples }),
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) throw new Error(j?.error || tr(`เรียก AI ไม่สำเร็จ (${r.status})`, `AI call failed (${r.status})`));
    const draft = draftFromResult(part, j.data);
    if (!draft) throw new Error(tr("AI ไม่ได้ส่งข้อความกลับมา ลองกดอีกครั้ง", "AI returned no text. Please try again."));
    const drafts = [...slotOf(id).drafts, draft];
    setSlot(id, { busy: false, drafts, at: drafts.length - 1, reason: String(j.data?.desc_short_reason ?? "") });
    return true;
  } catch (e) {
    setSlot(id, { busy: false, err: e instanceof Error ? e.message : tr("เรียก AI ไม่สำเร็จ", "Could not reach AI") });
    return false;
  }
}

export function AiFieldButton(p: Common) {
  const t = useT();
  const id = `${p.parentId}:${p.fieldKey}`;
  const slot = useSlot(id);
  const cost = useAiCostNotice(SERVICE);
  const ai = useMode();
  return (
    <span className="ml-1.5 inline-flex flex-wrap items-center gap-1 align-middle font-normal not-italic">
      <span className="inline-flex items-stretch">
      <button type="button" disabled={slot.busy || slot.open} data-ai-field={p.fieldKey}
        onClick={(e) => {
          e.preventDefault(); e.stopPropagation();
          if (slot.drafts.length) { setSlot(id, { open: true }); return; }   // มีผลที่คิดไว้แล้ว = เปิดดู ไม่เสียเงินซ้ำ
          void runAi(p, { model: ai.model }).then((ok) => { if (ok) void cost.notify(1, t("AI คิดให้แล้ว", "AI draft is ready")); });
        }}
        title={t("ให้ AI ดูรูปและข้อมูลที่บันทึกไว้ แล้วเขียนเฉพาะช่องนี้ (ไทย + อังกฤษ) · ยังไม่ทับของเดิมจนกดใช้", "AI looks at the images and saved data, then writes this field only (Thai + English). Nothing is replaced until you accept.")}
        className={`inline-flex items-center gap-1 border border-fuchsia-300 h-6 bg-white px-2 text-[11px] font-medium text-fuchsia-700 hover:bg-fuchsia-50 disabled:opacity-50 max-sm:h-9 ${ai.canPick ? "rounded-l-full" : "rounded-full"}`}>
        {slot.busy ? <Spinner size={12} /> : <Icon value="✨" size={12} />}
        {slot.busy ? t("กำลังคิด…", "Thinking…") : slot.drafts.length && !slot.open ? t("ดูที่ AI คิดไว้", "View AI draft") : <>{t("AI คิด", "AI write")}{ai.name && ` · ${ai.name}`}</>}
      </button>
      {ai.canPick && <ModePicker mode={ai.mode} setMode={ai.setMode} disabled={slot.busy}
        className="h-6 rounded-r-full border border-l-0 border-fuchsia-300 bg-white px-1.5 text-[11px] text-fuchsia-700 hover:bg-fuchsia-50 disabled:opacity-50 max-sm:h-9 max-sm:px-3" />}
      </span>
      <AiPriceTag k="ai.product_detail" model={ai.model} />
    </span>
  );
}

/** apply = เขียนค่าลงฟอร์ม (โหมดดู = บันทึกเลย) · คืน false = ไม่สำเร็จ */
export function AiFieldPanel({ canWrite, savesNow, apply, ...p }: Common & {
  canWrite: (key: string) => boolean; savesNow: boolean; apply: (patch: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = useT();
  const toast = useToast();
  const id = `${p.parentId}:${p.fieldKey}`;
  const slot = useSlot(id);
  const cost = useAiCostNotice(SERVICE);
  const ai = useMode();
  const [hint, setHint] = useState("");
  const [saving, setSaving] = useState(false);
  if (!slot.open) return null;
  const draft = slot.drafts[slot.at];
  const off = slot.busy || saving;

  const run = async (how?: PartHow) => {
    if (await runAi(p, { how, hint, model: ai.model })) { setHint(""); void cost.notify(1, t("AI คิดให้แล้ว", "AI draft is ready")); }
  };
  const use = async () => {
    const patch = draftPatch(p.fieldKey, draft, canWrite);
    const keys = Object.keys(patch);
    if (!keys.length) return;
    const before = Object.fromEntries(keys.map((k) => [k, p.values[k] ?? null]));
    setSaving(true);
    const ok = await apply(patch).finally(() => setSaving(false));
    if (!ok) return;
    const kept = slotOf(id);
    setSlot(id, EMPTY);
    toast.undo(savesNow ? t("บันทึกข้อความจาก AI แล้ว", "AI text saved") : t("ใส่ข้อความจาก AI แล้ว อย่าลืมกดบันทึก", "AI text added. Remember to save."),
      async () => { if (await apply(before)) setSlot(id, { ...kept, open: true }); });
  };
  const close = () => setSlot(id, { open: false, err: null });

  const btn = "h-8 rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-600 hover:bg-slate-50 disabled:opacity-50 max-sm:h-10 max-sm:flex-1 max-sm:basis-[45%]";
  return (
    // อยู่ใน <label> ของช่อง → กันคลิกในกล่องไปกดปุ่มแรกของหัวช่อง
    <div onClick={(e) => e.preventDefault()} data-ai-field-panel={p.fieldKey}
      className="mt-1.5 rounded-lg border border-fuchsia-200 bg-white p-3 text-[13px] font-normal text-slate-700">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fuchsia-700"><Icon value="✨" size={14} className="mr-1 inline-block align-[-2px]" />{t("AI เสนอ", "AI suggestion")}</span>
        {slot.drafts.length > 1 && (
          <span className="inline-flex items-center gap-1 text-[12px] text-slate-500">
            <button type="button" disabled={off || slot.at === 0} onClick={() => setSlot(id, { at: slot.at - 1 })} aria-label={t("ฉบับก่อนหน้า", "Previous version")} className="h-7 w-7 rounded border border-slate-200 disabled:opacity-40">‹</button>
            {t("ฉบับ", "Version")} {slot.at + 1}/{slot.drafts.length}
            <button type="button" disabled={off || slot.at >= slot.drafts.length - 1} onClick={() => setSlot(id, { at: slot.at + 1 })} aria-label={t("ฉบับถัดไป", "Next version")} className="h-7 w-7 rounded border border-slate-200 disabled:opacity-40">›</button>
          </span>
        )}
      </div>
      {slot.busy && <div role="status" className="mt-2 flex items-center gap-2 text-slate-500"><Spinner size={14} />{draft ? t("AI กำลังปรับข้อความ…", "AI is rewriting…") : t("AI กำลังดูรูปและข้อมูลสินค้า…", "AI is looking at the product…")}</div>}
      {slot.err && <div role="alert" className="mt-2 text-rose-600">{slot.err}</div>}
      {draft && (
        <div className={`mt-2 grid gap-3 md:grid-cols-2 ${slot.busy ? "opacity-50" : ""}`}>
          {([["TH", draft.th], ["EN", draft.en]] as const).map(([lg, text]) => (
            <div key={lg} className="min-w-0">
              <div className="text-[11px] text-slate-400">{lg}</div>
              <div className="whitespace-pre-wrap break-words leading-relaxed">{text || "—"}</div>
            </div>
          ))}
        </div>
      )}
      {draft && slot.reason && slot.at === slot.drafts.length - 1 && <div className="mt-2 text-[12px] text-amber-700">{slot.reason}</div>}
      {draft && (
        <input value={hint} onChange={(e) => setHint(e.target.value)} disabled={off} maxLength={400}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (hint.trim()) void run("redo"); } }}
          aria-label={t("บอก AI เพิ่ม", "Tell AI more")} placeholder={t("บอก AI เพิ่ม เช่น เน้นเรื่องหนัง แล้วกดคิดใหม่", "Tell AI more, e.g. focus on the leather, then Rewrite")}
          className="mt-3 h-9 w-full rounded-md border border-slate-200 px-3 text-[13px] max-sm:h-10 max-sm:text-base" />
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {draft ? <>
          <button type="button" disabled={off} onClick={() => void use()} className="h-8 rounded-md bg-fuchsia-600 px-3 text-[12.5px] font-medium text-white hover:bg-fuchsia-700 disabled:opacity-50 max-sm:h-10 max-sm:flex-1 max-sm:basis-[45%]">
            {saving ? t("กำลังบันทึก…", "Saving…") : savesNow ? t("ใช้และบันทึก", "Use & save") : t("ใช้อันนี้", "Use this")}
          </button>
          <button type="button" disabled={off} onClick={() => void run("redo")} className={btn}>{t("คิดใหม่", "Rewrite")}{ai.name && ` · ${ai.name}`}</button>
          {ai.canPick && <ModePicker mode={ai.mode} setMode={ai.setMode} disabled={off} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50 max-sm:h-10 max-sm:px-3" />}
          <button type="button" disabled={off} onClick={() => void run("shorter")} className={btn}>{t("สั้นลง", "Shorter")}</button>
          <button type="button" disabled={off} onClick={() => void run("longer")} className={btn}>{t("ยาวขึ้น", "Longer")}</button>
        </> : slot.err && <button type="button" disabled={off} onClick={() => void run()} className={btn}>{t("ลองใหม่", "Try again")}</button>}
        {!slot.busy && <button type="button" disabled={saving} onClick={close} className={btn}>{t("ไม่เอา", "Dismiss")}</button>}
      </div>
    </div>
  );
}
