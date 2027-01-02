"use client";
/**
 * รายละเอียดของวันในแผน Mass (เจ้าของเลือก 2027-01-02 แบบ A + ข้อเสนอ 1-5) — เปิดจากกดวันในปฏิทินภาพรวม
 *   ป๊อปกลาง ERPModal ทั้งคอมและมือถือ (เจ้าของเปลี่ยนจากแผงข้าง 2027-01-03 · ป๊อปอยู่ที่ mass-plan-modal)
 *   แต่ละโพสต์ของวัน: เลือกไอเดียจาก AI 3 แบบ (มีเหตุผล) · หยิบจากคลัง · เขียนไอเดียเอง · รูป/ลิงก์อ้างอิง (ของกลาง BriefRefSlots) · สินค้าของวันนี้
 *   กติกาทั้งหมด lib/marketing/mass-ideas · ยังไม่ลงปฏิทินจริง เก็บในดราฟต์ของแผน
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { AiPriceTag } from "@/components/ai-price-tag";
import { useT } from "@/components/i18n";
import { usePushToast, useToast } from "@/components/toast";
import { getLang } from "@/lib/lang";
import { thaiDateLabel, weekdayOf, type MassProduct } from "@/lib/marketing/mass-plan";
import { PIECE_KINDS, PIECE_KIND_LOOK } from "@/lib/marketing/mass-pieces";
import { KindMark } from "./mass-kind-mark";
import { SLOT_MAX_PRODUCTS, ideaPool, optionsOf, patchSlot, pickIdea, removeIdea, restoreIdeas, slotDone, usedIn, type DayIdea, type DaySlot, type IdeaProduct, type MassIdeas, type SlotPlan } from "@/lib/marketing/mass-ideas";
import { BriefRefSlots } from "../content/brief-ref-slots";
import { platformMeta } from "../use-options";
import type { OverviewUnit } from "./mass-plan-overview";

const inputCls = "w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-violet-400 focus:outline-none";
const btn = "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs disabled:opacity-50 max-sm:h-10";
/** วันที่แบบอ่านง่าย + ชื่อวัน */
export const dayTitle = (key: string) => getLang() === "en"
  ? new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" })
  : `${["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์"][weekdayOf(key)]} ${thaiDateLabel(key)}`;

export type MassDayDetailProps = {
  date: string;
  /** โพสต์ทั้งแผน (ใช้รู้ว่าไอเดียถูกใช้วันไหนแล้ว) */
  slots: DaySlot[];
  units: OverviewUnit[];
  ideas: MassIdeas;
  onIdeas: (fn: (cur: MassIdeas) => MassIdeas) => void;
  skipped: boolean;
  onRestoreDay: () => void;
  special?: string;
  existing: string[];
  labelOf: (code: string) => string;
  /** สินค้าที่เลือกไว้ทั้งแผน — กดใส่วันนี้ได้เลย */
  products: MassProduct[];
  canPickSku: boolean;
  onPickSku: (slotKey: string) => void;
  /** ai = ให้ AI ในระบบคิด (เสียเงิน) · ไม่ใช่ = เปิดป๊อปขอ prompt */
  aiReady: boolean;
  busy: boolean;
  onAsk: (slots: DaySlot[], viaPrompt: boolean) => void;
};

export function MassDayDetail(p: MassDayDetailProps) {
  const t = useT();
  const mine = p.slots.filter((s) => s.date === p.date);
  const has = mine.some((s) => optionsOf(p.ideas, s.key).length > 0);
  if (p.skipped) return (
    <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <div className="font-medium">{t("ตั้งไว้ว่าไม่ลงวันนี้", "This day is skipped")}</div>
      <div className="text-xs">{t("ไอเดียและรูปที่เคยใส่ไว้ไม่หาย เอาวันกลับมาแล้วจะอยู่ครบ", "Ideas and references you added are kept and come back with the day")}</div>
      <button type="button" onClick={p.onRestoreDay} className={`${btn} border-rose-300 bg-white`}><Icon name="back" /> {t("กลับมาลงวันนี้", "Post on this day again")}</button>
    </div>
  );
  return (
    <div className="space-y-3">
      {(p.special || p.existing.length > 0) && (
        <div className="space-y-0.5 text-xs text-slate-600">
          {p.special && <div className="text-amber-700"><Icon name="calendar" /> {p.special}</div>}
          {p.existing.length > 0 && <div>{t("มีในปฏิทินแล้ว", "Already on the calendar")}: {p.existing.slice(0, 4).join(" · ")}{p.existing.length > 4 && ` +${p.existing.length - 4}`}</div>}
        </div>
      )}
      {!mine.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">{t("วันนี้ยังไม่มีโพสต์ในแผน — เพิ่มจำนวนที่จะลง แล้วระบบกระจายวันให้", "No posts planned for this day — raise the counts and they'll be spread out")}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={p.busy} onClick={() => p.onAsk(mine, !p.aiReady)} className={`${btn} border-violet-200 text-violet-700 hover:bg-violet-50`}>
              <Icon name="ai" /> {p.busy ? t("AI กำลังคิด…", "AI is thinking…") : p.aiReady ? (has ? t("ขอไอเดียใหม่เฉพาะวันนี้", "New ideas for this day") : t("ให้ AI คิดเฉพาะวันนี้", "AI ideas for this day")) : t("ขอ prompt หาไอเดียวันนี้ (ฟรี)", "Get an idea prompt for this day (free)")}
            </button>
            {p.aiReady && <AiPriceTag k="ai.mass_plan" />}
            {has && <span className="text-[11px] text-slate-500">{t("ไอเดียเดิมย้ายเข้าคลัง ไม่หาย", "Current ideas move to the pool")}</span>}
          </div>
          {mine.map((s) => <SlotCard key={s.key} s={s} {...p} />)}
        </>
      )}
    </div>
  );
}

function SlotCard({ s, slots, units, ideas, onIdeas, labelOf, products, canPickSku, onPickSku }: MassDayDetailProps & { s: DaySlot }) {
  const t = useT();
  const pushToast = usePushToast();
  const toast = useToast();
  const [poolOpen, setPoolOpen] = useState(false);
  const u = units.find((x) => x.id === s.unit);
  const plan = s.plan, own = optionsOf(ideas, s.key), pool = ideaPool(ideas, slots, s.key);
  const picked = plan?.pick ? ideas.ideas.find((x) => x.id === plan.pick) ?? null : null;
  const shown = picked && picked.home !== s.key ? [picked, ...own] : own;
  const patch = (x: Partial<Omit<SlotPlan, "id" | "unit">>) => onIdeas((cur) => patchSlot(cur, s, x));
  const kind = PIECE_KINDS.find((k) => k.value === u?.kind);
  const mine = plan?.products ?? [];
  const toggleProduct = (x: IdeaProduct) => {
    if (mine.some((y) => y.id === x.id)) { patch({ products: mine.filter((y) => y.id !== x.id) }); return; }
    if (mine.length >= SLOT_MAX_PRODUCTS) { pushToast("warning", t(`เลือกได้ไม่เกิน ${SLOT_MAX_PRODUCTS} รุ่นต่อโพสต์`, `Max ${SLOT_MAX_PRODUCTS} models per post`)); return; }
    patch({ products: [...mine, { id: x.id, code: x.code, name: x.name }] });
  };
  const choices = [...mine, ...products.filter((x) => !mine.some((y) => y.id === x.id))];
  const drop = (x: DayIdea) => {
    const before = ideas;
    onIdeas((cur) => removeIdea(cur, x.id));
    toast.undo(t(`ลบไอเดีย "${x.title}" แล้ว`, `Deleted "${x.title}"`), () => onIdeas((cur) => restoreIdeas(cur, before)));
  };
  const card = (x: DayIdea) => {
    const on = plan?.pick === x.id, other = on ? null : usedIn(slots, x.id);
    return (
      <div key={x.id} className={`relative rounded-lg border ${on ? "border-violet-500 bg-violet-50 ring-1 ring-violet-500" : "border-slate-200 bg-white"} ${other ? "opacity-60" : ""}`}>
        <button type="button" role="radio" aria-checked={on} disabled={!!other} onClick={() => { onIdeas((cur) => pickIdea(cur, s, x.id)); setPoolOpen(false); }} className="block w-full rounded-lg p-2.5 pr-9 text-left hover:bg-violet-50/60 disabled:cursor-default">
          <span className="flex items-start gap-1.5 text-sm font-medium text-slate-800">
            <span aria-hidden className={`mt-0.5 inline-flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border text-[10px] ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300"}`}>{on && <Icon value="i:check" />}</span>
            <span className="min-w-0 break-words">{x.title}</span>
          </span>
          {x.idea && <span className="mt-1 block text-xs text-slate-600">{x.idea}</span>}
          {x.reason && <span className="mt-1 block text-xs text-emerald-700">{t("เพราะ", "Why")}: {x.reason}</span>}
          {(x.product || other) && <span className="mt-1 flex flex-wrap gap-1 text-[11px]">
            {x.product && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800" title={x.product.name}>{x.product.code}</span>}
            {other && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t("ใช้แล้ววันที่", "Used on")} {Number(other.date.slice(8))}/{Number(other.date.slice(5, 7))}</span>}
          </span>}
        </button>
        {!other && <button type="button" onClick={() => drop(x)} aria-label={t("ลบไอเดียนี้", "Delete this idea")} title={t("ลบไอเดียนี้", "Delete this idea")} className="absolute right-1 top-1 h-7 w-7 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:trash" /></button>}
      </div>
    );
  };
  return (
    <section className={`space-y-2.5 rounded-xl border p-3 ${slotDone(plan) ? "border-emerald-300" : "border-slate-200"} bg-white`}>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
        {u && <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${PIECE_KIND_LOOK[u.kind].cls}`}><KindMark kind={u.kind} /> {kind && t(kind.label, kind.label_en)}</span>}
        {u?.platforms.map((code, i) => <span key={`${code}${i}`} className="inline-flex items-center gap-1"><PlatformIcon code={code} iconKey={platformMeta(code)?.icon_key ?? null} size={14} />{labelOf(code)}</span>)}
        {slotDone(plan) && <span className="ml-auto text-emerald-700"><Icon name="done" /> {t("เลือกแล้ว", "Chosen")}</span>}
      </div>

      {shown.length > 0 ? (
        <div role="radiogroup" aria-label={t("ไอเดียให้เลือก", "Ideas to choose from")} className="space-y-1.5">{shown.map(card)}</div>
      ) : <div className="text-xs text-slate-500">{t("ยังไม่มีไอเดียจาก AI — กดให้ AI คิด หรือเขียนเองด้านล่าง", "No AI ideas yet — ask the AI or write your own below")}</div>}

      {pool.length > 0 && (
        <div>
          <button type="button" aria-expanded={poolOpen} onClick={() => setPoolOpen((v) => !v)} className={`${btn} border-slate-200 text-slate-700 hover:bg-slate-50`}><Icon name="bookmark" /> {t(`เลือกจากคลังไอเดีย (${pool.length})`, `Pick from the idea pool (${pool.length})`)} <Icon value={poolOpen ? "i:chevron-up" : "i:chevron-down"} /></button>
          {poolOpen && <div className="mt-1.5 max-h-72 space-y-1.5 overflow-y-auto rounded-lg bg-slate-50 p-2">{pool.map(card)}</div>}
        </div>
      )}

      <label className="block text-xs text-slate-600">{t("หัวข้อโพสต์", "Post title")}
        <input value={plan?.title ?? ""} maxLength={120} onChange={(e) => patch({ title: e.target.value })} placeholder={t("เลือกไอเดียแล้วขึ้นให้ แก้ได้", "Filled from the idea you pick — editable")} className={`${inputCls} mt-1 h-9`} />
      </label>
      <label className="block text-xs text-slate-600">{t("ไอเดียของเรา", "Our own idea")}
        <textarea value={plan?.note ?? ""} maxLength={2000} rows={2} onChange={(e) => patch({ note: e.target.value })} placeholder={t("เช่น ถ่ายบนโต๊ะทำงาน โทนอุ่น ให้เห็นช่องด้านใน", "e.g. shoot on a desk, warm tone, show the inside pockets")} className={`${inputCls} mt-1 py-2`} />
      </label>

      <div>
        <div className="mb-1 text-xs text-slate-600">{t("สินค้าของโพสต์นี้", "Products for this post")} <span className="text-slate-400">{t("· AI คิดรอบสินค้าที่เลือก", "· AI ideas follow these")}</span></div>
        <div className="flex flex-wrap gap-1.5">
          {choices.slice(0, Math.max(mine.length, 12)).map((x) => {
            const on = mine.some((y) => y.id === x.id);
            return <button key={x.id} type="button" aria-pressed={on} title={x.name} onClick={() => toggleProduct(x)} className={`h-7 rounded-full border px-2.5 text-xs max-sm:h-9 ${on ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:border-emerald-300"}`}>{on && <><Icon name="done" /> </>}{x.code}</button>;
          })}
          {canPickSku && <button type="button" onClick={() => onPickSku(s.key)} className="h-7 rounded-full border border-dashed border-violet-300 px-2.5 text-xs text-violet-700 hover:bg-violet-50 max-sm:h-9"><Icon name="add" /> {t("เลือกรุ่นอื่น", "Other models")}</button>}
          {!canPickSku && !choices.length && <span className="text-[11px] text-slate-400">{t("เลือกรุ่นได้เมื่อมีสิทธิ์ดูหน้า SKU การตลาด", "Picking models needs marketing SKU access")}</span>}
        </div>
      </div>

      <BriefRefSlots title={t("รูปและลิงก์อ้างอิง", "Reference images and links")} images={plan?.images ?? []} links={plan?.links ?? []}
        onImages={(images) => patch({ images })} onLinks={(links) => patch({ links })} onMessage={pushToast} />
    </section>
  );
}
