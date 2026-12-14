"use client";
/**
 * 💌 CardAiPromptDialog — ป๊อปเล็ก "Prompt สร้างการ์ดด้วย AI" (เจ้าของสั่ง 2026-12-14 · เลือกแบบตัวอย่าง + ข้อ 1-5)
 *   2 การ์ด: การ์ดเรียบ · การ์ดพับ (พับข้าง/พับบน) → คัดลอก prompt / คัดลอก + เปิด ChatGPT / Gemini
 *   ผู้ใช้แนบรูป reference ของเองในแอป AI · prompt บังคับให้เปลี่ยนพื้นหลัง/ภาพหลัก/ชิ้นตกแต่ง/ตัวหนังสือ (ห้ามเหมือนก๊อป)
 *   ข้อ 1 ขนาด/ทิศพับ ดึงจากแม่แบบที่เปิดอยู่ (doc) · ข้อ 2 prompt กลางแอดมินแก้ได้ (ระบบ prompt กลาง · copyOnly · มีประวัติ)
 *   ข้อ 3 คัดลอก + เปิดแอปคลิกเดียว · ข้อ 4 โอกาส + โน้ต (จำต่อคน) · ข้อ 5 สวิตช์หัวข้อสั้น (ค่าเริ่ม = ไม่ใส่ตัวหนังสือ)
 * ใช้: {open && <CardAiPromptDialog doc={doc} onClose={() => setOpen(false)} />}  (doc ไม่ส่ง = เลือกขนาดในป๊อป)
 * กติกา/prompt ค่าเริ่ม = lib/gift-card-ai-prompt.ts · คู่มือ docs/order-gift-cards.md
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { copyText } from "@/components/copy-button";
import { useAiPrompt } from "@/components/ai-prompt-mode";
import { PromptTemplateModal } from "@/components/ai-prompt-mode/template-card";
import { useUserPref } from "@/lib/use-user-pref";
import { AI_APPS, promptButton } from "@/lib/ai-prompt-mode";
import { CARD_SIZES, CARD_SIZE_LABEL_EN, isFolded, type CardDoc, type CardFold } from "@/lib/gift-card-design";
import {
  CARD_OCCASIONS, CARD_PROMPT_DEFAULTS, CARD_PROMPT_PREFS_DEFAULT, CARD_PROMPT_PREF_KEY, NOTE_MAX, buildCardPrompt, cardPromptKey, cardRatioText,
  flatPromptVars, foldPromptVars, parseCardPromptPrefs, type CardPromptKind, type CardPromptPrefs,
} from "@/lib/gift-card-ai-prompt";

const DOC_SIZE = "doc";

export function CardAiPromptDialog({ doc, onClose }: { doc?: CardDoc | null; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [prefs, setPrefs] = useUserPref<CardPromptPrefs>(CARD_PROMPT_PREF_KEY, CARD_PROMPT_PREFS_DEFAULT, parseCardPromptPrefs);
  const lang = prefs.lang;
  const patch = (p: Partial<CardPromptPrefs>) => setPrefs({ ...prefs, ...p });
  const [note, setNote] = useState(prefs.note);
  useEffect(() => { setNote(prefs.note); }, [prefs.note]);

  // ข้อ 1: ขนาดจากแม่แบบที่เปิดอยู่ — การ์ดแผ่นเดียว = ขนาดแม่แบบ · การ์ดพับ = ทิศพับของแม่แบบ
  const docFlat = doc && !isFolded(doc) ? doc : null;
  const docPreset = docFlat ? CARD_SIZES.find((s) => s.w === docFlat.w && s.h === docFlat.h)?.key ?? null : null;
  const [sizeKey, setSizeKey] = useState<string>(docFlat ? (docPreset ?? DOC_SIZE) : "a6");
  const [fold, setFold] = useState<CardFold>(doc && isFolded(doc) && doc.fold ? doc.fold : "side");
  const size = useMemo(() => {
    if (sizeKey === DOC_SIZE && docFlat) return { w: docFlat.w, h: docFlat.h, label: null as string | null, th: t("ขนาดแม่แบบนี้", "This template's size") };
    const s = CARD_SIZES.find((x) => x.key === sizeKey) ?? CARD_SIZES[0];
    const en = CARD_SIZE_LABEL_EN[s.key] ?? s.label;
    return { w: s.w, h: s.h, label: lang === "en" ? en.replace(/\s*\(.*\)$/, "") : s.label.replace(/\s*\(.*\)$/, ""), th: t(s.label, en) };
  }, [sizeKey, docFlat, lang, t]);

  // ข้อ 2: prompt กลาง (แอดมินแก้ได้) · ยังโหลดไม่เสร็จ = ค่าเริ่มในโค้ด
  const flatAi = useAiPrompt(cardPromptKey("flat", lang));
  const foldAi = useAiPrompt(cardPromptKey("fold", lang));
  const opts = { lang, occasion: prefs.occasion, note, headline: prefs.headline };
  // สลับภาษาแล้วของใหม่ยังโหลดไม่เสร็จ = state ยังเป็นของภาษาเดิม → เช็กว่า prompt ค่าเริ่มที่ได้ตรงกับ key นี้ก่อนใช้
  const tplOf = (ai: typeof flatAi, kind: CardPromptKind) => {
    const def = CARD_PROMPT_DEFAULTS[cardPromptKey(kind, lang)];
    return ai.defaultPrompt === def && ai.template ? ai.template : def;
  };
  const built: Record<CardPromptKind, string> = {
    flat: buildCardPrompt(tplOf(flatAi, "flat"), flatPromptVars(size, opts)),
    fold: buildCardPrompt(tplOf(foldAi, "fold"), foldPromptVars(fold, opts)),
  };
  // แก้ prompt ครั้งนี้ได้ (ไม่บันทึก) · คืนค่า = กลับไปตามตัวเลือก
  const [edited, setEdited] = useState<Partial<Record<CardPromptKind, string>>>({});
  const finalText = (k: CardPromptKind) => edited[k] ?? built[k];
  const [show, setShow] = useState<CardPromptKind | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editTpl, setEditTpl] = useState<CardPromptKind | null>(null);

  // ข้อ 3: คัดลอก (+ เปิดแอป AI) — เริ่มคัดลอกก่อนเปิดแท็บใหม่ (แท็บใหม่แย่งโฟกัส = คัดลอกไม่ได้)
  const copy = async (k: CardPromptKind, app?: keyof typeof AI_APPS) => {
    const job = copyText(finalText(k));
    if (app) window.open(AI_APPS[app].url, "_blank", "noopener,noreferrer");
    if (await job) {
      const id = `${k}:${app ?? "copy"}`;
      setCopied(id); setTimeout(() => setCopied((c) => (c === id ? null : c)), 1500);
      toast.info(app
        ? t(`คัดลอกแล้ว — ใน ${AI_APPS[app].th} แนบรูป reference แล้ววาง (Ctrl+V) กดส่ง`, `Copied — in ${AI_APPS[app].th}, attach your reference image, paste (Ctrl+V) and send`)
        : t("คัดลอก prompt แล้ว — แนบรูป reference ในแอป AI แล้ววาง", "Prompt copied — attach your reference image in the AI app and paste"));
    } else {
      setShow(k);
      toast.error(t("คัดลอกไม่สำเร็จ — เลือกข้อความในกล่อง prompt แล้วกด Ctrl+C", "Couldn't copy — select the text in the prompt box and press Ctrl+C"));
    }
  };

  const isAdmin = flatAi.isAdmin || foldAi.isAdmin;
  const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-[12px] ${on ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const seg = (on: boolean) => `h-7 px-2.5 text-[12px] ${on ? "bg-violet-600 font-medium text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`;
  const small = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50";
  const done = (id: string) => copied === id;

  const card = (k: CardPromptKind) => {
    const fl = k === "flat";
    const sub = fl
      ? `${size.th} · ${cardRatioText(size.w, size.h, lang)}`
      : fold === "side" ? t("A5 พับข้าง → หน้าการ์ด A6 แนวตั้ง · 1.42 : 1", "A5 side fold → A6 portrait faces · 1.42 : 1") : t("A5 พับบน → หน้าการ์ด A6 แนวนอน · 1 : 1.42", "A5 top fold → A6 landscape faces · 1 : 1.42");
    return (
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2.5">
          <svg width="44" height="32" viewBox="0 0 46 34" fill="none" stroke="currentColor" strokeWidth="1.4" className="shrink-0 text-slate-400" aria-hidden>
            {fl ? <><rect x="2" y="3" width="42" height="28" rx="2" /><rect x="11" y="10" width="24" height="14" strokeDasharray="2 2" /></>
              : fold === "side" ? <><rect x="2" y="3" width="42" height="28" rx="2" /><line x1="23" y1="3" x2="23" y2="31" strokeDasharray="2 2" /></>
              : <><rect x="9" y="1" width="28" height="32" rx="2" /><line x1="9" y1="17" x2="37" y2="17" strokeDasharray="2 2" /></>}
          </svg>
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-800">{fl ? t("การ์ดเรียบ", "Flat card") : t("การ์ดพับ", "Folded card")}</div>
            <div className="truncate text-[11px] text-slate-500" title={sub}>{sub}</div>
          </div>
        </div>
        {fl ? (
          <div className="flex flex-wrap gap-1">
            {docFlat && !docPreset && <button type="button" onClick={() => setSizeKey(DOC_SIZE)} className={chip(sizeKey === DOC_SIZE)}>{t("ขนาดแม่แบบนี้", "This template")}</button>}
            {CARD_SIZES.map((s) => (
              <button key={s.key} type="button" onClick={() => setSizeKey(s.key)} className={chip(sizeKey === s.key)} title={t(s.label, CARD_SIZE_LABEL_EN[s.key] ?? s.label)}>
                {t(s.label.replace(/\s*\(.*\)$/, ""), (CARD_SIZE_LABEL_EN[s.key] ?? s.label).replace(/\s*\(.*\)$/, ""))}
              </button>
            ))}
          </div>
        ) : (
          <div className="inline-flex self-start overflow-hidden rounded-md border border-slate-300">
            {(["side", "top"] as const).map((f) => <button key={f} type="button" onClick={() => setFold(f)} className={seg(fold === f)}>{f === "side" ? t("พับข้าง", "Side fold") : t("พับบน", "Top fold")}</button>)}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => void copy(k)} className="inline-flex h-8 items-center gap-1 rounded-md bg-violet-600 px-2.5 text-[12px] font-medium text-white hover:bg-violet-700">
            <Icon value={done(`${k}:copy`) ? "i:check" : "i:copy"} />{done(`${k}:copy`) ? t("คัดลอกแล้ว", "Copied") : t("คัดลอก prompt", "Copy prompt")}
          </button>
          {(["chatgpt", "gemini"] as const).map((a) => (
            <button key={a} type="button" onClick={() => void copy(k, a)} className={small} title={t(`คัดลอกแล้วเปิด ${AI_APPS[a].th}`, `Copy and open ${AI_APPS[a].th}`)}>
              <Icon value={done(`${k}:${a}`) ? "i:check" : "i:external-link"} />{AI_APPS[a].th}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" onClick={() => setShow(show === k ? null : k)} aria-expanded={show === k} className="inline-flex items-center gap-1 text-[12px] text-violet-700 hover:underline">
            <Icon value={show === k ? "i:eye-off" : "i:eye"} />{show === k ? t("ซ่อน prompt", "Hide prompt") : t("ดู/แก้ prompt", "View/edit prompt")}
          </button>
          {isAdmin && <button type="button" onClick={() => setEditTpl(k)} className="inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-800"><Icon value="i:settings" />{t("แก้ prompt กลาง", "Edit default prompt")}</button>}
        </div>
      </div>
    );
  };

  const tplBtn = editTpl ? promptButton(cardPromptKey(editTpl, lang)) : null;
  return (
    <ERPModal open onClose={onClose} title={t("Prompt สร้างการ์ดด้วย AI", "AI card prompt")} size="lg" defaultExpanded={false} storageKey="card-ai-prompt"
      description={t("คัดลอกไปวางใน ChatGPT / Gemini พร้อมรูป reference — AI เอาแค่ไอเดีย แล้วเปลี่ยนพื้นหลัง ภาพหลัก ชิ้นตกแต่ง และตัวหนังสือทั้งหมด", "Paste into ChatGPT / Gemini with your reference image — the AI keeps only the idea and changes the background, main subject, decorations and all text")}>
      <div className="space-y-3">
        <ol className="grid gap-1 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600 sm:grid-cols-3">
          <li><b className="font-medium text-slate-800">1</b> {t("คัดลอก prompt การ์ดที่ต้องการ", "Copy the prompt for the card type")}</li>
          <li><b className="font-medium text-slate-800">2</b> {t("เปิด ChatGPT / Gemini แนบรูป reference แล้ววาง", "Open ChatGPT / Gemini, attach the reference and paste")}</li>
          <li><b className="font-medium text-slate-800">3</b> {t("ได้รูปแล้ว ลากมาวางในตัวออกแบบ หรือกด \"รูปพื้น\"", "Drag the result into the designer, or press \"Background image\"")}</li>
        </ol>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] text-slate-500">{t("โอกาส", "Occasion")}</span>
          {CARD_OCCASIONS.map((o) => <button key={o.key} type="button" onClick={() => patch({ occasion: o.key })} className={chip(prefs.occasion === o.key)}>{t(o.th, o.en)}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))} onBlur={() => { if (note !== prefs.note) patch({ note }); }} maxLength={NOTE_MAX}
            placeholder={t("โน้ตเพิ่ม เช่น โทนพาสเทล ดูหรู มินิมอล", "Extra notes, e.g. pastel tones, luxurious, minimal")} aria-label={t("โน้ตเพิ่ม", "Extra notes")}
            className="h-8 min-w-[180px] flex-1 rounded-md border border-slate-300 px-2 text-[13px]" />
          <label className="flex items-center gap-1.5 text-[12px] text-slate-600" title={t("ปิด = ไม่ให้ AI ใส่ตัวหนังสือเลย (AI มักสะกดผิด โดยเฉพาะภาษาไทย) แล้วใส่หัวข้อเองในตัวออกแบบ", "Off = no text from the AI at all (AIs often misspell, especially Thai); add headlines yourself in the designer")}>
            <input type="checkbox" checked={prefs.headline} onChange={(e) => patch({ headline: e.target.checked })} />{t("ให้ AI ใส่หัวข้อสั้น (อังกฤษ)", "Let the AI add a short English headline")}
          </label>
          <div className="inline-flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label={t("ภาษา prompt", "Prompt language")} title={t("อังกฤษ = AI เข้าใจแม่นกว่า", "English = AI follows it more precisely")}>
            {(["en", "th"] as const).map((l) => <button key={l} type="button" onClick={() => { patch({ lang: l }); setEdited({}); }} className={seg(lang === l)}>{l === "en" ? "EN" : t("ไทย", "Thai")}</button>)}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">{card("flat")}{card("fold")}</div>

        {show && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-medium text-slate-700">{show === "flat" ? t("prompt การ์ดเรียบ", "Flat card prompt") : t(`prompt การ์ดพับ (${fold === "side" ? "พับข้าง" : "พับบน"})`, `Folded card prompt (${fold === "side" ? "side fold" : "top fold"})`)}</span>
              {edited[show] !== undefined
                ? <button type="button" onClick={() => setEdited((e) => ({ ...e, [show]: undefined }))} className="ml-auto inline-flex items-center gap-1 text-violet-700 hover:underline"><Icon value="i:arrow-back-up" />{t("กลับไปตามตัวเลือก", "Back to the options")}</button>
                : <span className="ml-auto text-slate-400">{t("แก้ครั้งนี้ได้ (ไม่บันทึก)", "You can edit it for this copy (not saved)")}</span>}
            </div>
            <textarea value={finalText(show)} onChange={(e) => { const v = e.target.value; setEdited((x) => ({ ...x, [show]: v })); }} rows={12}
              className="w-full rounded-md border border-slate-300 p-2 font-mono text-[12px] leading-5 text-slate-700" aria-label={t("prompt ที่จะคัดลอก", "Prompt to copy")} />
            {edited[show] !== undefined && <p className="text-[11px] text-amber-700">{t("กำลังใช้ข้อความที่แก้เอง — ตัวเลือกด้านบนไม่มีผลจนกว่าจะกด \"กลับไปตามตัวเลือก\"", "Using your edited text — the options above have no effect until you press \"Back to the options\"")}</p>}
          </div>
        )}
        <p className="text-[11px] text-slate-400">{t("สัดส่วนรูปที่ได้ไม่พอดีเป๊ะได้ — ใส่เป็นรูปพื้น ระบบครอปขอบให้เต็มการ์ดเอง · การ์ดพับ: รูปที่ 1 = ด้านนอก รูปที่ 2 = ด้านใน", "The image ratio doesn't need to be exact — as a background image it's cropped to fill the card · Folded card: image 1 = outside, image 2 = inside")}</p>
      </div>
      {tplBtn && <PromptTemplateModal btn={tplBtn} canManage={isAdmin} onClose={() => { setEditTpl(null); void flatAi.reload(); void foldAi.reload(); setEdited({}); }} />}
    </ERPModal>
  );
}
