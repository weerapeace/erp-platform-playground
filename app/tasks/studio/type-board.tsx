"use client";

/**
 * 🎨 Creative Studio รอบ 5 — แท็บ "ตัวหนังสือ" (แบบ A · เจ้าของเลือก 2026-12-04)
 *   ซ้าย: คำที่จะทำ · ① ฟอนต์ใกล้เคียง (จากที่ AI อ่านรูปตัวอย่าง · ฟรี แก้คำได้) · ③ ทะเบียนฟอนต์ + สิทธิ์
 *   ขวา:  ② ตัวหนังสือศิลป์ (เป็นรูป แก้คำไม่ได้) — มีงบ = AI สร้าง 4 แบบ · ไม่มีงบ/เลือกเอง = โหมด prompt (ของกลาง components/ai-prompt-mode)
 *         ④ เพดานต่อโปรเจกต์ + ยอดใช้ · ⑤ ดาว = เก็บเข้าคลังรูป "Studio type"
 *   "ใส่แบบร่าง" = ส่งชิ้นไปแท็บแบบร่าง (ใส่ในแบบร่างที่เปิดอยู่ · ย้อนได้ · ยังไม่บันทึกจนกดบันทึก)
 *   มือถือ: คอลัมน์เดียว · แตะรูป = แผ่นล่าง (ใส่แบบร่าง · ดาว · แก้คำ · ลบ)
 */
import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { BottomSheet, ConfirmDialog, ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ERPFormField, ERPInput, ERPSelect } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { useCardFonts } from "@/components/card-designer/preview";
import { AiModeSwitch, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { effectiveMode, type PromptMode } from "@/lib/ai-prompt-mode";
import { fontStack } from "@/lib/gift-card-design";
import type { StudioListRow } from "@/lib/creative-studio";
import {
  STUDIO_TYPE_KEY, TYPE_PER_RUN, TYPE_STYLES, capLeft, fontMatches, licenseInfo, typePrompt, typeStyle,
  type DraftInsert, type TypeItem, type TypeShape,
} from "@/lib/creative-studio-type";
import { studioWrite } from "./use-studio";
import { useReferences } from "./use-references";
import { uploadedOf, useBrandFonts, useTypeItems } from "./use-type";
import { FontRegistry } from "./font-library";

const img = (key: string, w = 600) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const card = "rounded-xl border border-slate-200 bg-white p-3";
const checker = { background: "repeating-conic-gradient(#f1f5f9 0 25%, #fff 0 50%) 0 0 / 14px 14px" };
const ratioOf = (url: string) => new Promise<number>((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth / Math.max(1, im.naturalHeight)); im.onerror = () => res(1.5); im.src = url; });
const sizeOfFile = (f: File) => new Promise<{ w: number; h: number } | null>((res) => {
  const u = URL.createObjectURL(f); const im = new Image();
  im.onload = () => { res({ w: im.naturalWidth, h: im.naturalHeight }); URL.revokeObjectURL(u); };
  im.onerror = () => { res(null); URL.revokeObjectURL(u); }; im.src = u;
});

async function sendForm(path: string, form: FormData) {
  const res = await apiFetch(path, { method: "POST", body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ กรุณาลองใหม่", "Upload failed, please try again"));
  return j;
}

export function TypeBoard({ project, phone, onInsert }: { project: StudioListRow; phone: boolean; onInsert: (x: DraftInsert) => void }) {
  const toast = useToast();
  const t = useT();
  const refsApi = useReferences(project.id);
  const fontsApi = useBrandFonts();
  const [trash, setTrash] = useState(false);
  const typeApi = useTypeItems(project.id, trash);
  const ai = useAiPrompt(STUDIO_TYPE_KEY);
  useCardFonts(useMemo(() => uploadedOf(fontsApi.fonts), [fontsApi.fonts]));

  const [words, setWords] = useState(project.name.slice(0, 60));
  const [styleKey, setStyleKey] = useState<string>(TYPE_STYLES[0].key);
  const [shape, setShape] = useState<TypeShape["key"]>("wide");
  const [pick, setPick] = useState<PromptMode | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<TypeItem | null>(null);
  const [editing, setEditing] = useState<TypeItem | null>(null);
  const [hardItem, setHardItem] = useState<TypeItem | null>(null);
  const [capOpen, setCapOpen] = useState(false);

  // ผลอ่านรูปตัวอย่าง (รอบ 2) — ฟอนต์ · สี · อารมณ์ ของรูปที่อ่านแล้วทุกรูป
  const read = useMemo(() => {
    const rs = refsApi.refs.filter((r) => r.ai_result);
    return {
      fonts: [...new Set(rs.flatMap((r) => r.ai_result!.fonts.map((f) => f.name)))],
      colors: [...new Set(rs.flatMap((r) => r.ai_result!.palette.map((c) => c.hex)))].slice(0, 4),
      mood: rs.map((r) => r.ai_result!.mood).filter(Boolean)[0] ?? "",
      refKeys: rs.map((r) => r.r2_key).filter((k): k is string => !!k).slice(0, 3),
    };
  }, [refsApi.refs]);
  const matches = useMemo(() => fontMatches(read.fonts, read.mood, fontsApi.fonts.filter((f) => !f.deleted_at)), [read, fontsApi.fonts]);
  const prompt = useMemo(() => typePrompt({ words, styleKey, colors: read.colors, mood: read.mood, shape }, ai.template), [words, styleKey, read, shape, ai.template]);
  const mode = effectiveMode(ai.status.available, pick);
  const left = capLeft(typeApi.usage.used, typeApi.usage.cap);
  const shapeInfo = typeApi.ai.shapes.find((s) => s.key === shape);
  const runN = Math.min(TYPE_PER_RUN, left);
  const canEdit = typeApi.can.edit;

  // ── ② AI สร้าง ──
  const generate = async () => {
    if (!words.trim()) { toast.error(t("พิมพ์คำที่จะทำก่อน", "Type the words first")); return; }
    setBusy("gen");
    try {
      const j = await studioWrite<{ data: TypeItem[]; usage: { used: number; cap: number } }>(`/api/studio/${project.id}/type`, "POST",
        { words, style_key: styleKey, shape, n: runN, colors: read.colors, mood: read.mood });
      typeApi.addMany(j.data); typeApi.setUsage(j.usage);
      toast.success(t(`ได้ตัวหนังสือ ${j.data.length} แบบ — เป็นรูป แก้คำไม่ได้ ถ้าคำผิดให้สร้างใหม่`, `Got ${j.data.length} lettering designs — they are images, words can't be edited; regenerate if a word is wrong`));
    } catch (e) {
      const msg = (e as Error).message;
      toast.error(msg); void ai.reload(); setPick("prompt");
    } finally { setBusy(null); }
  };
  // ── โหมด prompt: วางรูปผลลัพธ์ ──
  const pasteFiles = async (files: File[], usedPrompt: string) => {
    if (!canEdit) { toast.error(t("คุณไม่มีสิทธิ์เพิ่มตัวหนังสือในโปรเจกต์นี้", "You don't have permission to add lettering in this project")); return; }
    setBusy("paste");
    try {
      const fd = new FormData();
      for (const f of files.slice(0, 4)) fd.append("file", f);
      fd.append("words", words); fd.append("style_key", styleKey); fd.append("prompt", usedPrompt);
      if (files.length === 1) { const s = await sizeOfFile(files[0]); if (s) { fd.append("width", String(s.w)); fd.append("height", String(s.h)); } }
      const j = await sendForm(`/api/studio/${project.id}/type`, fd);
      const added = j.data as TypeItem[];
      typeApi.addMany(added);
      toast.undo(t(`เพิ่มตัวหนังสือ ${added.length} รูปแล้ว`, `Added ${added.length} lettering images`), async () => {
        for (const it of added) { try { await studioWrite(`/api/studio/type/${it.id}`, "DELETE"); typeApi.drop(it.id); } catch { /* ลบไม่ได้ข้าม */ } }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  // ── รายการ: ใส่แบบร่าง · ดาว · แก้คำ · ลบ ──
  const insertItem = async (it: TypeItem) => {
    const ratio = it.width && it.height ? it.width / it.height : await ratioOf(img(it.r2_key, 400));
    onInsert({ kind: "image", r2Key: it.r2_key, ratio, label: it.words || tr("ตัวหนังสือศิลป์", "Lettering") });
  };
  const act = async (it: TypeItem, action: "star" | "unstar" | "restore") => {
    setBusy(it.id);
    try {
      const j = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action });
      if (action === "restore") { typeApi.drop(it.id); toast.success(t("กู้คืนแล้ว", "Restored")); }
      else {
        typeApi.upsert(j.data);
        const back = action === "star" ? "unstar" : "star";
        toast.undo(action === "star" ? t("เก็บเข้าคลังรูปแล้ว (แท็ก Studio type)", "Saved to the image library (tag Studio type)") : t("เอาออกจากคลังรูปแล้ว", "Removed from the image library"), async () => {
          try { const r = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action: back }); typeApi.upsert(r.data); }
          catch (e) { toast.error((e as Error).message); }
        });
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const remove = async (it: TypeItem, hard = false) => {
    setBusy(it.id);
    try {
      await studioWrite(`/api/studio/type/${it.id}${hard ? "?hard=1" : ""}`, "DELETE");
      typeApi.drop(it.id); setSheet(null);
      if (hard) toast.success(t("ลบถาวรแล้ว", "Permanently deleted"));
      else toast.undo(t("ย้ายเข้าถังขยะแล้ว", "Moved to trash"), async () => {
        try { const r = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action: "restore" }); typeApi.upsert(r.data); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  if (typeApi.loading && !typeApi.items.length) return <LoadingState variant="cards" rows={3} />;
  if (typeApi.error) return <ErrorState title={t("โหลดตัวหนังสือไม่ได้", "Could not load lettering")} hint={typeApi.error} onRetry={() => void typeApi.reload()} />;

  // ── ซ้าย ──
  const leftCol = (
    <div className="space-y-3">
      <div className={card}>
        <label className="mb-1 block text-[12px] text-slate-500" htmlFor="type-words">{t("คำที่จะทำ", "Words to make")}</label>
        <ERPInput id="type-words" value={words} maxLength={120} onChange={(e) => setWords(e.target.value)} placeholder={t("เช่น Louis Montini 12.12", "e.g. Louis Montini 12.12")} />
        <div className="mt-2 flex flex-wrap gap-1">
          {read.fonts.length || read.mood
            ? <><span className="text-[11px] text-slate-500">{t("AI อ่านจากรูปตัวอย่าง:", "AI read from reference images:")}</span>{read.fonts.map((f) => <ToneChip key={f} tone="neutral">{f}</ToneChip>)}{read.mood && <ToneChip tone="info">{read.mood.slice(0, 40)}</ToneChip>}</>
            : <span className="text-[11px] text-slate-500">{t("ยังไม่มีรูปตัวอย่างที่ AI อ่านแล้ว — แนะนำฟอนต์ทั่วไปไปก่อน (อ่านรูปที่แท็บรูปตัวอย่าง)", "No reference images read by AI yet — showing general fonts for now (read images in the References tab)")}</span>}
        </div>
      </div>
      <div className={card}>
        <div className="mb-2 flex items-center gap-2"><span className="text-[13px] font-medium text-slate-700">{t("ฟอนต์ใกล้เคียง", "Similar fonts")}</span><span className="text-[11px] text-slate-500">{t("ฟรี · แก้คำได้", "Free · editable words")}</span></div>
        <ul className="grid grid-cols-1 gap-1.5">
          {matches.map((m) => {
            const lic = licenseInfo(m.license);
            return (
              <li key={m.font} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[18px] leading-7 text-slate-800" style={{ fontFamily: fontStack(m.font) }}>{words || t("ตัวอย่าง Aa", "Sample Aa")}</div>
                  <div className="truncate text-[11px] text-slate-500">{m.label} · {m.reason}</div>
                </div>
                <ToneChip tone={lic.tone}>{t(lic.th, lic.en)}</ToneChip>
                {canEdit && <button type="button" className={btn} onClick={() => onInsert({ kind: "text", text: words || t("พิมพ์ข้อความ", "Your text"), font: m.font })} title={t("ใส่เป็นข้อความในแบบร่าง (แก้คำได้)", "Add as text in the draft (editable)")}>
                  <Icon name="plus" />{phone ? "" : t(" ใส่แบบร่าง", " Add to draft")}</button>}
              </li>
            );
          })}
        </ul>
      </div>
      <FontRegistry api={fontsApi} phone={phone} />
    </div>
  );

  // ── ขวา ──
  const items = typeApi.items;
  const rightCol = (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-slate-700">{t("ตัวหนังสือศิลป์", "Art lettering")}</span>
          <ToneChip tone="warning">{t("เป็นรูป แก้คำไม่ได้", "Image — words not editable")}</ToneChip>
          <span className="ml-auto"><AiModeSwitch ai={ai} mode={mode} onChange={setPick} apiLabel={t(`ให้ AI ทำ${shapeInfo ? ` ≈ ฿${Math.round(shapeInfo.thb * runN)}` : ""}`, `Let AI make it${shapeInfo ? ` ≈ ฿${Math.round(shapeInfo.thb * runN)}` : ""}`)} /></span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {TYPE_STYLES.map((s) => (
            <button key={s.key} type="button" onClick={() => setStyleKey(s.key)} aria-pressed={styleKey === s.key}
              className={`h-7 rounded-full border px-2.5 text-[12px] ${styleKey === s.key ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{t(s.th, s.en)}</button>
          ))}
          <span className="mx-1 w-px self-stretch bg-slate-200" />
          {(["wide", "square"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setShape(k)} aria-pressed={shape === k}
              className={`h-7 rounded-full border px-2.5 text-[12px] ${shape === k ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{k === "wide" ? t("แนวนอน", "Landscape") : t("จัตุรัส", "Square")}</button>
          ))}
        </div>
        <div className="mt-3">
          {mode === "api" ? (
            <div className="space-y-1.5">
              <button type="button" disabled={!canEdit || busy === "gen" || runN <= 0 || !words.trim()} onClick={() => void generate()}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">
                <Icon name="sparkles" /> {busy === "gen" ? t("AI กำลังสร้าง… (ราว 30–60 วินาที)", "AI is generating… (about 30–60 seconds)") : runN > 0 ? t(`สร้าง ${runN} แบบ${shapeInfo ? ` · ≈ ฿${Math.round(shapeInfo.thb * runN * 10) / 10}` : ""}`, `Generate ${runN} designs${shapeInfo ? ` · ≈ ฿${Math.round(shapeInfo.thb * runN * 10) / 10}` : ""}`) : t("ครบเพดานโปรเจกต์แล้ว", "Project limit reached")}
              </button>
              {runN <= 0 && <p className="text-[12px] text-amber-700">{t("ใช้โหมด prompt ได้ฟรี หรือให้หัวหน้าเพิ่มเพดาน", "Use prompt mode for free, or ask a lead to raise the limit")}</p>}
            </div>
          ) : (
            <AiPromptPanel ai={ai} prompt={prompt} images={read.refKeys.map((k) => img(k, 1200))} result="image" phone={phone} busy={busy === "paste"} onFiles={pasteFiles} />
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
          <span>{t("รูป AI ของโปรเจกต์นี้", "AI images in this project")} {typeApi.usage.used} / {typeApi.usage.cap}{left <= 4 && left > 0 ? t(" (ใกล้เต็ม)", " (almost full)") : ""}</span>
          {typeApi.can.approve && <button type="button" className="text-violet-600 hover:underline" onClick={() => setCapOpen(true)}>{t("ตั้งเพดาน", "Set limit")}</button>}
          <span>{t("พื้นใส วางบนแบบร่างได้เลย", "Transparent background, ready to place on drafts")}</span>
        </div>
      </div>

      <div className={card}>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[13px] font-medium text-slate-700">{trash ? t("ถังขยะ", "Trash") : t(`ที่ทำไว้ (${items.length})`, `Made so far (${items.length})`)}</span>
          <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-slate-800" onClick={() => setTrash((v) => !v)}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>
        </div>
        {!items.length ? (
          <EmptyState icon={<Icon name="typography" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีตัวหนังสือศิลป์", "No art lettering yet")} hint={trash ? "" : t("เลือกสไตล์แล้วกดสร้าง หรือใช้โหมด prompt แล้ววางรูปที่ได้กลับมา", "Pick a style and press Generate, or use prompt mode and paste the resulting image back")} />
        ) : (
          <div className={`grid gap-2 ${phone ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-3"}`}>
            {items.map((it) => (
              <div key={it.id} className="overflow-hidden rounded-lg border border-slate-200">
                <button type="button" className="block w-full" style={checker} onClick={() => (phone ? setSheet(it) : trash ? undefined : void insertItem(it))} title={phone ? t("แตะเพื่อดูคำสั่ง", "Tap for actions") : trash ? "" : t("กด = ใส่แบบร่าง", "Click = add to draft")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img(it.r2_key, 500)} alt={it.words} loading="lazy" className="mx-auto h-24 w-full object-contain p-1" />
                </button>
                <div className="flex items-center gap-1 border-t border-slate-100 px-1.5 py-1 text-[11px] text-slate-500">
                  <span className="min-w-0 flex-1 truncate" title={it.words}>{(typeStyle(it.style_key) ? t(typeStyle(it.style_key)!.th, typeStyle(it.style_key)!.en) : null) ?? (it.source === "manual" ? t("โหมด prompt", "Prompt mode") : "AI")} · {it.words || "—"}</span>
                  {!phone && !trash && canEdit && <>
                    <button type="button" disabled={busy === it.id} onClick={() => void act(it, it.starred_at ? "unstar" : "star")} className={`rounded p-1 ${it.starred_at ? "text-amber-500" : "hover:text-amber-500"}`} title={it.starred_at ? t("อยู่ในคลังรูปแล้ว (กดเพื่อเอาออก)", "In the image library (click to remove)") : t("เก็บเข้าคลังรูป", "Save to image library")}><Icon name="star" /></button>
                    <button type="button" onClick={() => setEditing(it)} className="rounded p-1 hover:text-slate-800" title={t("แก้คำ/สไตล์ที่จดไว้", "Edit saved words/style")}><Icon name="pencil" /></button>
                    <button type="button" disabled={busy === it.id} onClick={() => void remove(it)} className="rounded p-1 hover:text-rose-600" title={t("ลบ (เข้าถังขยะ)", "Delete (to trash)")}><Icon name="trash" /></button>
                  </>}
                  {!phone && trash && canEdit && <>
                    <button type="button" disabled={busy === it.id} onClick={() => void act(it, "restore")} className="rounded p-1 hover:text-emerald-600" title={t("กู้คืน", "Restore")}><Icon name="arrow-back-up" /></button>
                    {typeApi.can.manage && <button type="button" onClick={() => setHardItem(it)} className="rounded p-1 hover:text-rose-600" title={t("ลบถาวร", "Delete permanently")}><Icon name="trash" /></button>}
                  </>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {phone ? <div className="space-y-3">{rightCol}{leftCol}</div>
        : <div className="grid gap-3" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.25fr)" }}>{leftCol}{rightCol}</div>}

      <BottomSheet open={!!sheet} onClose={() => setSheet(null)} title={sheet?.words || t("ตัวหนังสือศิลป์", "Art lettering")}>
        {sheet && (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="rounded-lg" style={checker}><img src={img(sheet.r2_key, 900)} alt={sheet.words} className="mx-auto max-h-56 object-contain p-2" /></div>
            {trash ? (
              <button type="button" className={`${btn} w-full justify-center`} onClick={() => { void act(sheet, "restore"); setSheet(null); }}><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={`${btn} justify-center`} onClick={() => { void insertItem(sheet); setSheet(null); }}><Icon name="plus" /> {t("ใส่แบบร่าง", "Add to draft")}</button>
                {canEdit && <button type="button" className={`${btn} justify-center`} onClick={() => { void act(sheet, sheet.starred_at ? "unstar" : "star"); setSheet(null); }}><Icon name="star" /> {sheet.starred_at ? t("เอาออกจากคลัง", "Remove from library") : t("เก็บเข้าคลัง", "Save to library")}</button>}
                {canEdit && <button type="button" className={`${btn} justify-center`} onClick={() => { setEditing(sheet); setSheet(null); }}><Icon name="pencil" /> {t("แก้คำที่จดไว้", "Edit saved words")}</button>}
                {canEdit && <button type="button" className={`${btn} justify-center text-rose-600`} onClick={() => void remove(sheet)}><Icon name="trash" /> {t("ลบ", "Delete")}</button>}
              </div>
            )}
          </div>
        )}
      </BottomSheet>
      <ItemEditModal item={editing} phone={phone} onClose={() => setEditing(null)} onSaved={(it) => typeApi.upsert(it)} />
      <CapModal open={capOpen} onClose={() => setCapOpen(false)} projectId={project.id} cap={typeApi.usage.cap} used={typeApi.usage.used}
        onSaved={(cap) => typeApi.setUsage({ ...typeApi.usage, cap })} />
      <ConfirmDialog open={!!hardItem} onClose={() => setHardItem(null)} variant="danger" loading={!!hardItem && busy === hardItem.id}
        onConfirm={() => { const it = hardItem; setHardItem(null); if (it) void remove(it, true); }}
        title={t("ลบถาวร?", "Delete permanently?")} message={t("ย้อนไม่ได้ · ถ้าเคยเก็บเข้าคลังรูปไว้ รูปในคลังยังอยู่", "This can't be undone · if it was saved to the image library, the library copy stays")} confirmText={t("ลบถาวร", "Delete permanently")} />
    </div>
  );
}

// ── แก้คำ/สไตล์ที่จดไว้ (รูปไม่เปลี่ยน) ──
function ItemEditModal({ item, phone, onClose, onSaved }: { item: TypeItem | null; phone: boolean; onClose: () => void; onSaved: (it: TypeItem) => void }) {
  const toast = useToast();
  const t = useT();
  const [w, setW] = useState(""); const [s, setS] = useState("");
  const [saving, setSaving] = useState(false);
  const opened = useRef<string | null>(null);
  if (item && opened.current !== item.id) { opened.current = item.id; setW(item.words); setS(item.style_key ?? ""); }
  if (!item && opened.current) opened.current = null;
  const dirty = !!item && (w !== item.words || s !== (item.style_key ?? ""));
  const save = async () => {
    if (!item) return;
    setSaving(true);
    try {
      const before = { words: item.words, style_key: item.style_key };
      const j = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${item.id}`, "PATCH", { action: "edit", words: w, style_key: s || null });
      onSaved(j.data); onClose();
      toast.undo(t("บันทึกแล้ว", "Saved"), async () => {
        try { const r = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${item.id}`, "PATCH", { action: "edit", ...before }); onSaved(r.data); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const body = (
    <div className="space-y-3">
      <p className="text-[12px] text-slate-500">{t("แก้ได้แค่ข้อมูลที่จดไว้ (ใช้ค้นหา/ตั้งชื่อในคลัง) — คำในรูปแก้ไม่ได้ ถ้าคำผิดให้สร้างใหม่", "Only the saved info can be edited (used for search/naming in the library) — words in the image can't change; regenerate if a word is wrong")}</p>
      <ERPFormField label={t("คำ", "Words")}><ERPInput value={w} maxLength={120} onChange={(e) => setW(e.target.value)} /></ERPFormField>
      <ERPFormField label={t("สไตล์", "Style")}>
        <ERPSelect value={s} onChange={(e) => setS(e.target.value)} options={[{ value: "", label: t("ไม่ระบุ", "Not set") }, ...TYPE_STYLES.map((x) => ({ value: x.key, label: t(x.th, x.en) }))]} />
      </ERPFormField>
      <div className="flex justify-end"><SaveButton onSave={save} saving={saving} disabled={!dirty} /></div>
    </div>
  );
  return phone
    ? <BottomSheet open={!!item} onClose={onClose} title={t("แก้คำที่จดไว้", "Edit saved words")}>{body}</BottomSheet>
    : <ERPModal open={!!item} onClose={onClose} title={t("แก้คำที่จดไว้", "Edit saved words")} size="sm" hasUnsavedChanges={dirty}>{body}</ERPModal>;
}

// ── เพดานรูป AI ต่อโปรเจกต์ (หัวหน้า) ──
function CapModal({ open, onClose, projectId, cap, used, onSaved }: { open: boolean; onClose: () => void; projectId: string; cap: number; used: number; onSaved: (cap: number) => void }) {
  const toast = useToast();
  const t = useT();
  const [v, setV] = useState(String(cap));
  const [saving, setSaving] = useState(false);
  const was = useRef(false);
  if (open && !was.current) { was.current = true; if (v !== String(cap)) setV(String(cap)); }
  if (!open && was.current) was.current = false;
  const save = async () => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 500) { toast.error(t("ใส่จำนวนเต็ม 0–500", "Enter a whole number 0–500")); return; }
    setSaving(true);
    try {
      await studioWrite(`/api/studio/${projectId}/type`, "PATCH", { type_cap: n });
      onSaved(n); onClose();
      toast.undo(t(`ตั้งเพดานเป็น ${n} รูปแล้ว`, `Limit set to ${n} images`), async () => {
        try { await studioWrite(`/api/studio/${projectId}/type`, "PATCH", { type_cap: cap }); onSaved(cap); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title={t("เพดานรูป AI ของโปรเจกต์", "Project AI image limit")} size="sm" hasUnsavedChanges={v !== String(cap)}>
      <div className="space-y-3">
        <p className="text-[12px] text-slate-500">{t(`นับเฉพาะรูปที่ AI สร้างแบบเสียเงิน (ใช้ไปแล้ว ${used} รูป) · โหมด prompt ไม่นับ · 0 = ปิดการสร้างด้วย AI ในโปรเจกต์นี้`, `Counts only paid AI-generated images (${used} used) · prompt mode doesn't count · 0 = turn off AI generation in this project`)}</p>
        <ERPFormField label={t("จำนวนรูปสูงสุด", "Max images")}><ERPInput type="number" min={0} max={500} value={v} onChange={(e) => setV(e.target.value)} /></ERPFormField>
        <div className="flex justify-end"><SaveButton onSave={save} saving={saving} disabled={v === String(cap)} /></div>
      </div>
    </ERPModal>
  );
}

// ── ③ ทะเบียนฟอนต์แบรนด์ + สิทธิ์ ──
