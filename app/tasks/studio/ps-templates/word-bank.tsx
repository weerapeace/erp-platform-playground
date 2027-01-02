"use client";

/** 💬 คลังคำ — เลือกหมวดโปร → กดสำนวน → ลงหัวเรื่องให้ทั้งชุด (ย้อนได้) · "แก้คลังคำ" เพิ่ม/แก้/ลบสำนวนเองได้ */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { ERPModal } from "@/components/modal";
import { Choice } from "@/components/choice";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SearchableSelect } from "@/components/searchable-select";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { TplText } from "@/lib/studio-psd-templates";
import { WORDS_AI_COUNT, WORDS_AI_KEY, SUB_MAX, WORD_GROUPS, WORD_LANGS, applyWords, nextDouble, subWords, wordTitle, type SubWords, type WordGroup, type WordLang, type WordSet } from "@/lib/studio-tpl-words";
import { studioWrite } from "../use-studio";

const IN = "w-full min-w-0 rounded-lg border border-slate-300 px-2 py-1 text-sm focus:border-violet-500 focus:outline-none";

const VIOLET = "#7c3aed";

export function WordBank({ texts, canEdit, themeWords = [], themeName = "", ai = false, onApply }: { /** มีปุ่ม AI คิดคำใหม่ (เฉพาะหน้าเทมเพลต) */ ai?: boolean; themeWords?: WordSet[]; themeName?: string; texts: TplText[]; canEdit: boolean; onApply: (words: Record<string, string>, title: string) => void }) {
  const t = useT();
  const [list, setList] = useState<WordSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [group, setGroup] = useState<WordGroup | "theme">("new");
  const [day, setDay] = useState(() => nextDouble(new Date()));
  const [lang, setLang] = useState<WordLang>("th");
  const [last, setLast] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const toast = useToast(), aiCost = useAiCostNotice(WORDS_AI_KEY);
  const [fresh, setFresh] = useState<WordSet[]>([]), [extra, setExtra] = useState(""), [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try { const r = await apiFetch("/api/studio/psd-words"), j = await r.json(); if (!r.ok || j.error) throw new Error(j.error); setList(j.data); }
    catch { setError(t("โหลดคลังคำไม่สำเร็จ", "Couldn't load the word bank")); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);
  // เลือกธีมที่มีคำประจำ → เปิดหมวดของธีมให้ก่อน · เอาธีมออก → กลับหมวดปกติ
  const has = themeWords.length > 0;
  useEffect(() => { setGroup((g) => (has ? "theme" : g === "theme" ? "new" : g)); }, [has, themeName]);
  const shown = group === "theme" ? themeWords : (list ?? []).filter((w) => w.group === group && (!w.lang || w.lang === lang)), langs = group !== "theme" && (list ?? []).some((w) => w.group === group && w.lang);
  const applySet = (w: WordSet) => { setLast(w.id); onApply(applyWords(texts, w, day), wordTitle(w, day)); };
  // สลับภาษา: ถ้าใช้สำนวนไหนอยู่ เปลี่ยนทั้งชุดเป็นคำเดียวกันของภาษานั้นเลย (จับคู่ด้วยอักษรจีน)
  const swap = (k: WordLang) => { setLang(k); const from = list?.find((w) => w.id === last), to = from?.zh ? list?.find((w) => w.group === from.group && w.lang === k && w.zh === from.zh) : null; if (to) applySet(to); };

  const want: WordGroup = group === "theme" ? "other" : group;
  const think = async () => {
    setBusy("ai");
    try {
      const avoid = [...fresh, ...shown].map((w) => wordTitle(w, day));
      const j = await studioWrite<{ data: WordSet[] }>("/api/studio/psd-words/ai", "POST", { group: want, lang, extra, avoid });
      setFresh((f) => [...j.data, ...f].slice(0, 30));
      const msg = t(`AI คิดคำใหม่ให้ ${j.data.length} ชุด`, `AI wrote ${j.data.length} new sets`);
      if (!(await aiCost.notify(1, msg))) toast.success(msg);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  // อ่านคลังล่าสุดก่อนเก็บเสมอ กันทับคำที่เพื่อนเพิ่งเพิ่ม
  const store = async (f: (l: WordSet[]) => WordSet[]) => { const r = await apiFetch("/api/studio/psd-words"), j = await r.json(); if (!r.ok || j.error) throw new Error(j.error); setList((await studioWrite<{ data: WordSet[] }>("/api/studio/psd-words", "PUT", { words: f(j.data) })).data); };
  const keep = async (w: WordSet) => {
    setBusy(w.id);
    try { await store((l) => [...l.filter((x) => x.id !== w.id), w]); toast.undo(t("เก็บเข้าคลังคำแล้ว ทีมหยิบใช้ได้เลย", "Saved to the word bank for the whole team"), () => store((l) => l.filter((x) => x.id !== w.id)).catch((e) => toast.error((e as Error).message))); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const aiShown = fresh.filter((w) => w.group === want && (!w.lang || w.lang === lang));
  const cards = (rows: WordSet[], isNew: boolean) => <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">{rows.map((w) => { const on = last === w.id, kept = isNew && !!list?.some((x) => x.id === w.id), f = (x: string) => x.replace(/\{d\}/g, String(day)); return (
    <div key={w.id} className={`flex flex-col overflow-hidden rounded-lg border bg-white ${on ? "border-violet-600 ring-2 ring-violet-600" : "border-slate-200 hover:border-violet-400"}`}>
      <button type="button" aria-pressed={on} onClick={() => applySet(w)} title={t("กดเพื่อใส่บนภาพ", "Press to put it on the picture")} className="flex min-h-24 flex-1 flex-col items-center justify-center px-1.5 py-2 text-center text-slate-800">
        <span className="max-w-full break-words text-[17px] font-bold leading-5">{f(w.top)}</span>
        {w.mid && <span className="text-[14px] italic leading-5 text-violet-700">{f(w.mid)}</span>}
        <span className="max-w-full break-words text-[17px] font-bold leading-5">{f(w.bottom)}</span>
        {w.line && <span className="line-clamp-2 pt-1 text-[10px] leading-3 text-slate-500">{f(w.line)}</span>}
      </button>
      {isNew && <button type="button" disabled={kept || !!busy} onClick={() => void keep(w)} className="border-t border-slate-100 py-1 text-[12px] text-violet-700 hover:bg-violet-50 disabled:text-slate-400">{kept ? t("เก็บแล้ว", "Saved") : busy === w.id ? t("กำลังเก็บ…", "Saving…") : <><Icon name="star" /> {t("เก็บเข้าคลัง", "Save to bank")}</>}</button>}
    </div>); })}</div>;

  return (
    <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/50 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium text-slate-700">{t("คลังคำ", "Word bank")}</span>
        {group === "double" && (
          <select aria-label={t("รอบ", "Date")} value={day} onChange={(e) => setDay(Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}.{d}</option>)}
          </select>
        )}
        {canEdit && list && <button type="button" onClick={() => setEdit(true)} className="ml-auto text-[12px] text-slate-500 hover:text-violet-700"><Icon name="edit" /> {t("แก้คลังคำ", "Edit words")}</button>}
      </div>
      <ScrollTabs variant="tiles" ariaLabel={t("ประเภทคำ", "Kind of words")} activeKey={group} onChange={(k) => setGroup(k as WordGroup | "theme")}
        items={[...(has ? [{ key: "theme", icon: "i:palette", label: t("ของธีม", "Theme"), title: t(`คำของธีม ${themeName}`, `Theme: ${themeName}`), color: VIOLET }] : []), ...WORD_GROUPS.map((g) => ({ key: g.key as string, icon: g.icon, label: t(g.short, g.short_en), title: t(g.th, g.en), color: VIOLET }))]} />
      {langs && <Choice use="one" value={lang} onChange={(k) => swap(k as WordLang)} options={WORD_LANGS.map((l) => ({ key: l.key, label: t(l.th, l.en) }))} />}
      {error ? <p className="text-[12px] text-rose-600">{error} <button type="button" className="underline" onClick={() => void load()}>{t("ลองใหม่", "Retry")}</button></p>
        : !list ? <p className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
        : !shown.length ? <p className="text-[12px] text-slate-500">{t("หมวดนี้ยังไม่มีคำ กด \"แก้คลังคำ\" เพื่อเพิ่ม", "No words here yet. Press \"Edit words\" to add some.")}</p>
        : cards(shown, false)}
      {ai && canEdit && list && <div className="space-y-2 border-t border-violet-200 pt-2">
        <input className={IN} maxLength={120} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={t("อยากได้แนวไหน (ไม่ใส่ก็ได้) เช่น สนุก วัยรุ่น", "What mood? (optional) such as fun, young")} aria-label={t("แนวคำที่อยากได้", "Mood of the words")} />
        <div className="flex items-center gap-1.5"><button type="button" disabled={!!busy} onClick={() => void think()} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon name="sparkles" /> {busy === "ai" ? t("กำลังคิด…", "Thinking…") : t(`AI คิดคำใหม่ ${WORDS_AI_COUNT} ชุด`, `AI: ${WORDS_AI_COUNT} new sets`)}</button><AiPriceTag k="ai.studio_words" place="bank" /></div>
        {aiShown.length > 0 && <><div className="text-[12px] text-slate-500">{t("AI เพิ่งคิด · กดเก็บชุดที่ชอบไว้ให้ทีมใช้ซ้ำ", "Fresh from AI. Save the ones you like for the team")}</div>{cards(aiShown, true)}</>}
      </div>}
      {edit && list && <WordEditor list={list} group={group === "theme" ? "other" : group} onClose={() => setEdit(false)} onSaved={setList} />}
    </div>
  );
}

function WordEditor({ list, group, onClose, onSaved }: { list: WordSet[]; group: WordGroup; onClose: () => void; onSaved: (l: WordSet[]) => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState(list);
  const [g, setG] = useState(group);
  const [saving, setSaving] = useState(false);
  const dirty = useMemo(() => JSON.stringify(rows) !== JSON.stringify(list), [rows, list]);
  const set = (id: string, p: Partial<WordSet>) => setRows((r) => r.map((w) => (w.id === id ? { ...w, ...p } : w)));
  const put = async (words: WordSet[]) => (await studioWrite<{ data: WordSet[] }>("/api/studio/psd-words", "PUT", { words })).data;
  const save = async () => {
    setSaving(true);
    try {
      onSaved(await put(rows));
      toast.undo(t("บันทึกคลังคำแล้ว", "Word bank saved"), async () => { onSaved(await put(list)); });
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  const add = () => setRows((r) => [...r, { id: `n${Date.now().toString(36)}`, group: g, top: "", mid: "", bottom: "", big: ["", "", ""], line: "", ...(g === "cny" ? { lang: "th" as const, zh: "" } : {}) }]);
  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="studio-word-bank" hasUnsavedChanges={dirty} title={t("แก้คลังคำ", "Edit word bank")}
      description={t("แบบส่วนใหญ่ใช้ตัวอังกฤษและตัวเลข (ฟอนต์ไม่มีตัวไทย) ยกเว้นแบบตรุษจีน · {d} = เลขรอบ เช่น {d}.{d} ออกมาเป็น 2.2", "Most designs need English letters and numbers (no Thai in their fonts), except the Lunar New Year ones. {d} is the date number, so {d}.{d} becomes 2.2")}
      footer={<><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} saving={saving} disabled={!dirty} /></>}>
      <div className="mb-3 max-w-xs"><SearchableSelect value={g} onChange={(v) => v && setG(v as WordGroup)} options={WORD_GROUPS.map((x) => ({ value: x.key, label: t(x.th, x.en) }))} /></div>
      <div className="space-y-2">
        {rows.filter((w) => w.group === g).map((w) => (
          <WordRow key={w.id} w={w} onChange={(p) => set(w.id, p)} onDelete={() => setRows((r) => r.filter((x) => x.id !== w.id))} />
        ))}
        <button type="button" onClick={add} className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">{t("＋ เพิ่มสำนวน", "＋ Add a phrase")}</button>
      </div>
    </ERPModal>
  );
}

/** คำประกอบ: ไม่กรอก = ใช้คำตั้งต้นของหมวด (โชว์จาง ๆ ในช่อง) */
const SUB_FIELDS: { key: keyof SubWords; th: string; en: string }[] = [{ key: "tag", th: "คำโปรย", en: "Tagline" }, { key: "th", th: "คำโปรยไทย", en: "Thai tagline" }, { key: "left", th: "มุมซ้าย", en: "Left corner" }, { key: "right", th: "มุมขวา", en: "Right corner" }];
/** ช่องแก้ 1 สำนวน (คลังคำ · คำประจำธีม) · narrow = แผงแคบ */
export function WordRow({ w, narrow = false, onChange, onDelete }: { w: WordSet; narrow?: boolean; onChange: (p: Partial<WordSet>) => void; onDelete: () => void }) {
  const t = useT();
  return (
    <div className={`grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-2 text-[12px] text-slate-500 ${narrow ? "" : "md:grid-cols-[1fr_1fr_1fr_9rem_1.6fr_auto] md:items-end"}`}>
      <label>{t("หัวเรื่องบน", "Top line")}<input className={IN} maxLength={14} value={w.top} onChange={(e) => onChange({ top: e.target.value })} /></label>
      <label>{t("คำกลาง", "Middle word")}<input className={IN} maxLength={16} value={w.mid} onChange={(e) => onChange({ mid: e.target.value })} /></label>
      <label>{t("หัวเรื่องล่าง", "Bottom line")}<input className={IN} maxLength={14} value={w.bottom} onChange={(e) => onChange({ bottom: e.target.value })} /></label>
      <div>{t("ตัวใหญ่ 3 ช่อง", "3 big letters")}<div className="flex gap-1">{([0, 1, 2] as const).map((i) => <input key={i} aria-label={`${t("ตัวที่", "Letter")} ${i + 1}`} className={`${IN} text-center`} maxLength={3} value={w.big[i]} onChange={(e) => onChange({ big: w.big.map((x, k) => (k === i ? e.target.value : x)) as WordSet["big"] })} />)}</div></div>
      <label>{t("บรรทัดเล็ก", "Small line")}<input className={IN} maxLength={60} value={w.line} onChange={(e) => onChange({ line: e.target.value })} /></label>
      {w.lang && <div className="col-span-2 grid grid-cols-2 gap-2 md:col-span-full md:order-last md:max-w-sm">
        <label>{t("ภาษา", "Language")}<select className={IN} value={w.lang} onChange={(e) => onChange({ lang: e.target.value as WordLang })}>{WORD_LANGS.map((l) => <option key={l.key} value={l.key}>{t(l.th, l.en)}</option>)}</select></label>
        <label>{t("อักษรจีน 4 ตัว", "4 Chinese characters")}<input className={IN} maxLength={8} value={w.zh ?? ""} onChange={(e) => onChange({ zh: e.target.value })} /></label>
      </div>}
      <div className={`col-span-2 grid grid-cols-2 gap-2 md:col-span-full md:order-last ${narrow ? "" : "md:grid-cols-4"}`}>
        {SUB_FIELDS.map((f) => <label key={f.key}>{t(f.th, f.en)}<input className={IN} maxLength={SUB_MAX[f.key]} value={w.sub?.[f.key] ?? ""} placeholder={subWords({ ...w, sub: undefined })[f.key]} onChange={(e) => onChange({ sub: { ...w.sub, [f.key]: e.target.value } })} /></label>)}
      </div>
      <button type="button" aria-label={t("ลบ", "Delete")} title={t("ลบสำนวนนี้", "Delete this phrase")} className="h-8 justify-self-end px-2 text-rose-600" onClick={onDelete}><Icon name="trash" /></button>
    </div>
  );
}
