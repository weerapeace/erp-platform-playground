"use client";

/**
 * 🤖 AiPromptPanel + useAiPrompt (ของกลาง) — "โหมด prompt" ใช้แทนการเรียก AI ที่เสียเงิน · กติกา lib/ai-prompt-mode.ts · คู่มือ docs/ai-prompt-mode.md
 *
 *   const ai = useAiPrompt("ai.studio_type_art");                 // สถานะ AI (ใช้ได้ไหม + เหตุผล) · prompt กลาง · prompt ที่กดดาว
 *   const mode = effectiveMode(ai.status.available, pick);         // ใช้ไม่ได้ = prompt เสมอ · ใช้ได้ = ผู้ใช้เลือกเองได้ (AiModeSwitch)
 *   <AiPromptPanel ai={ai} prompt={text} images={[url]} result="image" onFiles={(files, usedPrompt) => …} phone={phone} />
 *
 * 3 ขั้น: ① คัดลอกรูป แล้วคัดลอกข้อความ แยกกัน (ChatGPT วางรูป+ข้อความที่อยู่ในคลิปบอร์ดเดียวกันได้แค่ข้อความ · คัดลอกรูปไม่ได้ = ดาวน์โหลดไฟล์ให้ลากไปวาง · มือถือ = ปุ่มแชร์ส่งทั้งหมดพร้อมกัน)
 *         ② เปิด ChatGPT / Gemini แล้ววาง ③ เอาผลกลับ: รูป = ลาก/Ctrl+V/เลือกไฟล์ · ข้อความ = วางในกล่อง
 * แก้ prompt ก่อนคัดลอกได้ (ครั้งนี้) · กดดาว = เก็บไว้ใช้ซ้ำ (แก้ชื่อ/ลบ/ย้อนได้) · prompt กลางของปุ่ม แอดมินแก้ที่ศูนย์ AI
 * ห้ามใช้: ปุ่มที่ไม่ได้ลงทะเบียนใน AI_PROMPT_BUTTONS · ห้ามแปะรูปสินค้าที่ยังไม่เปิดตัวใน images (ผู้ใช้ส่งออกไปแอปภายนอกเอง)
 *
 * จำโหมดต่อคน: ai.mode / ai.setPick (useUserPref · ตามไปทุกเครื่อง) — <AiModeSwitch ai={ai} /> ไม่ต้องส่ง mode เอง
 * ผลข้อความอ่านไม่ออก: onText คืนข้อความผิดพลาด (string) → แผงโชว์เหตุผล + ปุ่มคัดลอก prompt ใหม่ / คัดลอกคำขอให้ AI ตอบใหม่
 * ป๊อปพร้อมใช้: <AiPromptDialog ai={ai} open title load={() => ดึง prompt} onText={…} onClose /> (ปุ่ม AI ในรายการ/การ์ด)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useFileDrop } from "@/components/file-drop";
import { copyImageToClipboard, copyTextWithImage, downloadImageAsJpg, shareTextWithImages } from "@/lib/image-clipboard";
import { ERPModal } from "@/components/modal";
import { useUserPref } from "@/lib/use-user-pref";
import { useMediaQuery } from "@/lib/use-media-query";
import { AI_APPS, PROMPT_RETRY_HINT, effectiveMode, modePrefKey, parseModePref, promptButton, type PromptMode, type PromptResultKind, type SavedPrompt } from "@/lib/ai-prompt-mode";
import { tr } from "@/lib/lang";

export type AiPromptState = {
  status: { available: boolean; reason: string | null };
  template: string | null; isCustom: boolean; defaultPrompt: string;
  saved: SavedPrompt[]; isAdmin: boolean;
};
const EMPTY: AiPromptState = { status: { available: false, reason: null }, template: null, isCustom: false, defaultPrompt: "", saved: [], isAdmin: false };

async function call<T>(path: string, method: "POST" | "PATCH" | "DELETE" | "PUT", body?: unknown): Promise<T> {
  const res = await apiFetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"));
  return j.data as T;
}

/** สถานะ AI + prompt ของปุ่ม (โหลดครั้งเดียว · reload หลังเปลี่ยนค่าที่ศูนย์ AI) */
export function useAiPrompt(serviceKey: string) {
  const [state, setState] = useState<AiPromptState>(EMPTY);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/ai-prompts?key=${encodeURIComponent(serviceKey)}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error);
      const d = j.data;
      setState({ status: d.status, template: d.template, isCustom: !!d.is_custom, defaultPrompt: d.default_prompt, saved: d.saved ?? [], isAdmin: !!d.can?.admin });
    } catch { setState((s) => ({ ...s, status: { available: false, reason: tr("เช็กสถานะ AI ไม่ได้ — ใช้โหมด prompt ไปก่อน", "Could not check the AI status — use prompt mode for now") } })); }
    finally { setLoading(false); }
  }, [serviceKey]);
  useEffect(() => { void reload(); }, [reload]);
  const setSaved = (fn: (s: SavedPrompt[]) => SavedPrompt[]) => setState((s) => ({ ...s, saved: fn(s.saved) }));
  // โหมดที่ผู้ใช้เลือกเอง — จำต่อคน (เลือก prompt ครั้งเดียว ครั้งหน้าเปิดมาเป็น prompt เลย) · AI ใช้ไม่ได้ = prompt เสมอ
  const [pick, setPickPref] = useUserPref<PromptMode | null>(modePrefKey(serviceKey), null, parseModePref);
  const setPick = useCallback((m: PromptMode) => setPickPref(m), [setPickPref]);
  const mode = effectiveMode(state.status.available, pick);
  return { ...state, loading, reload, setSaved, serviceKey, pick, setPick, mode };
}
export type AiPromptApi = ReturnType<typeof useAiPrompt>;

/** สวิตช์ "ให้ AI ทำ / โหมด prompt" — โชว์เมื่อ AI ใช้ได้ (ใช้ไม่ได้ = บอกเหตุผล + โหมด prompt อย่างเดียว) */
export function AiModeSwitch({ ai, mode: modeProp, onChange: onChangeProp, apiLabel = tr("ให้ AI ทำ (เสียเงิน)", "Let AI do it (paid)") }: { ai: AiPromptApi; mode?: PromptMode; onChange?: (m: PromptMode) => void; apiLabel?: string }) {
  const mode = modeProp ?? ai.mode;
  const onChange = onChangeProp ?? ai.setPick;
  if (ai.loading) return null;
  if (!ai.status.available) {
    return <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[12px] text-slate-600"><Icon name="info-circle" />{tr("โหมด prompt · ฟรี", "Prompt mode · free")}{ai.status.reason ? ` — ${ai.status.reason}` : ""}</span>;
  }
  const b = (m: PromptMode, label: string) => (
    <button type="button" onClick={() => onChange(m)} aria-pressed={mode === m}
      className={`h-7 px-2.5 text-[12px] ${mode === m ? "bg-violet-50 font-medium text-violet-700" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
  );
  return <div className="inline-flex overflow-hidden rounded-md border border-slate-300">{b("api", apiLabel)}{b("prompt", tr("โหมด prompt (ฟรี)", "Prompt mode (free)"))}</div>;
}

export function AiPromptPanel({ ai, prompt, images = [], result, onFiles, onText, phone = false, busy = false }: {
  ai: AiPromptApi;
  /** prompt ที่ประกอบเสร็จแล้ว (ข้อความเดียวกับที่ส่ง AI) */
  prompt: string;
  /** รูปที่ส่งไปด้วย (ลิงก์ในโดเมนเดียวกัน เช่น r2ImageUrl) */
  images?: string[];
  result: PromptResultKind;
  /** ผลเป็นรูป: ไฟล์ที่ผู้ใช้วาง + prompt ที่ใช้จริง */
  onFiles?: (files: File[], usedPrompt: string) => void | Promise<void>;
  /** ผลเป็นข้อความ: ข้อความที่ผู้ใช้วาง + prompt ที่ใช้จริง · คืน string = อ่านไม่ออก (แผงโชว์เหตุผล + ปุ่มคัดลอกใหม่) */
  onText?: (text: string, usedPrompt: string) => void | string | Promise<void | string>;
  phone?: boolean; busy?: boolean;
}) {
  const t = useT(), toast = useToast();
  const btn = promptButton(ai.serviceKey);
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(prompt);
  const touched = useRef(false);
  useEffect(() => { if (!touched.current) setText(prompt); }, [prompt]);
  const [copied, setCopied] = useState<number | "text" | null>(null);
  const [pasted, setPasted] = useState("");
  const [pasteErr, setPasteErr] = useState<string | null>(null);
  const submitText = async () => {
    setPasteErr(null);
    const r = await onText?.(pasted, text);
    if (typeof r === "string" && r) setPasteErr(r);
  };
  const copyRetry = async () => {
    try { await copyTextWithImage(PROMPT_RETRY_HINT, null); toast.info(t("คัดลอกแล้ว — วางในแชตเดิมของ AI แล้วกดส่ง", "Copied. Paste it into the same AI chat and send")); }
    catch { toast.error(t("คัดลอกไม่สำเร็จ", "Couldn't copy")); }
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const drop = useFileDrop((files) => void onFiles?.(files, text), { accept: "image/", disabled: busy, onReject: () => toast.error(t("วางได้เฉพาะรูป", "Images only")) });

  const flash = (k: number | "text") => { setCopied(k); setTimeout(() => setCopied((c) => (c === k ? null : c)), 1600); };
  const copy = async (imgIdx: number | null) => {
    try {
      const got = await copyTextWithImage(text, imgIdx == null ? null : images[imgIdx] ?? null);
      flash(imgIdx ?? "text");
      if (imgIdx != null && got === "text") toast.info(t("คัดลอกได้แค่ข้อความ — แนบรูปเองในแอป AI", "Only the text was copied. Attach the picture yourself in the AI app"));
    } catch { toast.error(t("คัดลอกไม่สำเร็จ — เลือกข้อความในกล่อง แล้วกด Ctrl+C", "Couldn't copy. Select the text in the box and press Ctrl+C")); setEdit(true); }
  };
  // รูปอย่างเดียว (ChatGPT ไม่รับรูปที่มาพร้อมข้อความในคลิปบอร์ดเดียวกัน) · คัดลอกไม่ได้ = ดาวน์โหลดไฟล์ให้ลากไปวาง
  const copyImage = async (i: number) => {
    const url = images[i];
    if (!url) return;
    try {
      await copyImageToClipboard(url);
      flash(i);
      toast.info(t("คัดลอกรูปแล้ว — วาง (Ctrl+V) ในแชต AI แล้วกลับมากด \"คัดลอกข้อความ\"", "Picture copied. Paste it (Ctrl+V) in the AI chat, then come back and press \"Copy text\""));
    } catch {
      try { await downloadImageAsJpg(url, `image-${i + 1}`); flash(i); toast.info(t("คัดลอกรูปไม่ได้ — ดาวน์โหลดไฟล์ให้แล้ว ลากไฟล์ไปวางในแชต AI", "Couldn't copy the picture, so the file was downloaded. Drag it into the AI chat")); }
      catch { toast.error(t("เตรียมรูปไม่สำเร็จ — แนบรูปเองในแอป AI", "Couldn't prepare the picture. Attach it yourself in the AI app")); }
    }
  };
  const share = async () => {
    const ok = await shareTextWithImages(text, images);
    if (!ok) { await copy(images.length ? 0 : null); }
  };
  const star = async () => {
    try {
      const s = await call<SavedPrompt>("/api/ai-prompts", "POST", { service_key: ai.serviceKey, body: text, title: text.split("\n").find((l) => l.trim())?.slice(0, 60) });
      ai.setSaved((list) => [s, ...list]);
      toast.undo(t("เก็บ prompt นี้ไว้แล้ว", "Prompt saved"), async () => {
        try { await call(`/api/ai-prompts/${s.id}`, "DELETE"); ai.setSaved((list) => list.filter((x) => x.id !== s.id)); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const removeSaved = async (s: SavedPrompt) => {
    try {
      await call(`/api/ai-prompts/${s.id}`, "DELETE");
      ai.setSaved((list) => list.filter((x) => x.id !== s.id));
      toast.undo(t("ลบ prompt ที่เก็บไว้แล้ว", "Saved prompt deleted"), async () => {
        try { const back = await call<SavedPrompt>(`/api/ai-prompts/${s.id}`, "PATCH", { restore: true }); ai.setSaved((list) => [back, ...list]); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const renameSaved = async (s: SavedPrompt) => {
    const title = window.prompt(t("ตั้งชื่อ prompt นี้", "Name this prompt"), s.title ?? "");
    if (title == null) return;
    try { const n = await call<SavedPrompt>(`/api/ai-prompts/${s.id}`, "PATCH", { title }); ai.setSaved((list) => list.map((x) => (x.id === s.id ? n : x))); }
    catch (e) { toast.error((e as Error).message); }
  };
  const useSaved = (s: SavedPrompt) => { touched.current = true; setText(s.body); setEdit(true); };
  const resetText = () => { touched.current = false; setText(prompt); };

  const step = (n: number, title: string, body: React.ReactNode) => (
    <div className="flex gap-2 rounded-lg border border-slate-200 bg-white p-2.5">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[11px] font-medium text-sky-700">{n}</span>
      <div className="min-w-0 flex-1"><div className="text-[13px] text-slate-700">{title}</div><div className="mt-1.5">{body}</div></div>
    </div>
  );
  const small = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  const done = (k: number | "text") => copied === k;

  return (
    <div className="space-y-2">
      {step(1, phone ? t("ส่ง prompt + รูป ไปแอป AI", "Send the prompt + picture to an AI app") : t("คัดลอก prompt + รูป", "Copy the prompt + picture"), (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {phone && <button type="button" onClick={() => void share()} className={`${small} w-full justify-center`}><Icon name="share" />{t("แชร์ prompt", "Share prompt")}{images.length ? t(` + รูป ${images.length}`, ` + ${images.length} picture(s)`) : ""} → {t("แอป AI", "AI app")}</button>}
            {!phone && images.map((_, i) => (
              <button key={i} type="button" onClick={() => void copyImage(i)} className={small}><Icon name={done(i) ? "check" : "photo"} />{images.length > 1 ? t(`คัดลอกรูป ${i + 1}`, `Copy picture ${i + 1}`) : t("① คัดลอกรูป", "① Copy picture")}</button>
            ))}
            <button type="button" onClick={() => void copy(null)} className={small}><Icon name={done("text") ? "check" : "copy"} />{images.length && !phone ? t("② คัดลอกข้อความ", "② Copy text") : t("คัดลอก prompt", "Copy prompt")}</button>
            <button type="button" onClick={() => setEdit((v) => !v)} className={small}><Icon name="pencil" />{edit ? t("ซ่อน prompt", "Hide prompt") : t("ดู/แก้ prompt", "View/edit prompt")}</button>
          </div>
          {!phone && images.length > 0 && <p className="text-[11px] text-slate-500">{t("แอป AI วางได้ทีละอย่าง: กดคัดลอกรูป → วางในแชต → กลับมากดคัดลอกข้อความ → วาง แล้วกดส่ง", "AI apps take one paste at a time: copy the picture → paste it in the chat → come back, copy the text → paste, then send")}</p>}
          {edit && (
            <div className="space-y-1.5">
              <textarea value={text} onChange={(e) => { touched.current = true; setText(e.target.value); }} rows={phone ? 6 : 7}
                className="w-full rounded-md border border-slate-300 p-2 font-mono text-[12px] leading-5 text-slate-700" aria-label={t("prompt ที่จะคัดลอก", "Prompt to copy")} />
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => void star()} className={small}><Icon name="star" />{t("เก็บ prompt นี้", "Save this prompt")}</button>
                {touched.current && text !== prompt && <button type="button" onClick={resetText} className={small}><Icon name="arrow-back-up" />{t("กลับเป็นค่าตั้งต้น", "Back to default")}</button>}
                {ai.isCustom && <span className="text-[11px] text-slate-500">{t("ใช้ prompt กลางที่แอดมินแก้ไว้", "Using the shared prompt set by an admin")}</span>}
              </div>
              {ai.saved.length > 0 && (
                <div className="rounded-md border border-slate-200">
                  <div className="border-b border-slate-100 px-2 py-1 text-[11px] text-slate-500">{t("prompt ที่เก็บไว้", "Saved prompts")} ({ai.saved.length})</div>
                  <ul className="max-h-40 overflow-auto">
                    {ai.saved.map((s) => (
                      <li key={s.id} className="flex items-center gap-1 px-2 py-1 text-[12px] hover:bg-slate-50">
                        <button type="button" onClick={() => useSaved(s)} className="min-w-0 flex-1 truncate text-left text-slate-700" title={s.body}>{s.title || s.body.slice(0, 60)}</button>
                        <button type="button" onClick={() => void renameSaved(s)} className="rounded p-1 text-slate-400 hover:text-slate-700" aria-label={t("เปลี่ยนชื่อ", "Rename")}><Icon name="pencil" /></button>
                        <button type="button" onClick={() => void removeSaved(s)} className="rounded p-1 text-slate-400 hover:text-rose-600" aria-label={t("ลบ", "Delete")}><Icon name="trash" /></button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {step(2, t("เปิดแอปแล้ววาง (Ctrl+V)", "Open the app and paste (Ctrl+V)"), (
        <div className="flex flex-wrap gap-1.5">
          {(btn?.apps ?? ["chatgpt", "gemini"]).map((a) => (
            <a key={a} href={AI_APPS[a].url} target="_blank" rel="noopener noreferrer" className={small}>{t("เปิด", "Open")} {AI_APPS[a].th} <Icon name="external-link" /></a>
          ))}
        </div>
      ))}
      {step(3, result === "image" ? t("เอารูปที่ได้กลับมา", "Bring the picture back") : t("วางคำตอบกลับมา", "Paste the answer back"), result === "image" ? (
        <div {...drop.guard}>
          <div {...drop.zone("result")} tabIndex={0}
            className={`rounded-lg border border-dashed px-3 py-4 text-center text-[12px] text-slate-500 ${drop.over === "result" ? "border-violet-400 bg-violet-50" : "border-slate-300"}`}>
            {phone ? t("บันทึกรูปจากแอป แล้วกดเลือกรูป", "Save the picture from the app, then choose it here") : t("ลากรูปมาวาง หรือชี้ตรงนี้แล้วกด Ctrl+V", "Drop the picture here, or point here and press Ctrl+V")}
            <div className="mt-2"><button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={small}><Icon name="photo" />{busy ? t("กำลังบันทึก…", "Saving…") : t("เลือกรูปผลลัพธ์", "Choose the result")}</button></div>
            <input ref={fileRef} type="file" accept="image/png,image/webp,image/jpeg" multiple hidden
              onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void onFiles?.(fs, text); }} />
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <textarea value={pasted} onChange={(e) => { setPasted(e.target.value); setPasteErr(null); }} rows={4} placeholder={t("วางคำตอบจาก ChatGPT / Gemini ตรงนี้", "Paste the answer from ChatGPT / Gemini here")}
            className={`w-full rounded-md border p-2 text-[13px] ${pasteErr ? "border-rose-300" : "border-slate-300"}`} />
          {pasteErr && (
            <div role="alert" className="rounded-md bg-rose-50 px-2.5 py-2 text-[12px] text-rose-700">
              <div><Icon name="warning" /> {t("อ่านคำตอบไม่ได้", "Couldn't read the answer")}: {pasteErr}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => void copyRetry()} className={small}><Icon name="copy" />{t("คัดลอกคำขอให้ AI ตอบใหม่", "Copy a request to answer again")}</button>
                <button type="button" onClick={() => void copy(null)} className={small}><Icon name="copy" />{t("คัดลอก prompt ใหม่ทั้งหมด", "Copy the whole prompt again")}</button>
              </div>
            </div>
          )}
          <button type="button" disabled={busy || !pasted.trim()} onClick={() => void submitText()} className={small}><Icon name="check" />{busy ? t("กำลังใส่…", "Applying…") : t("ใช้คำตอบนี้", "Use this answer")}</button>
        </div>
      ))}
    </div>
  );
}

/**
 * ป๊อปโหมด prompt สำเร็จรูป — ปุ่ม AI ที่อยู่ในรายการ/การ์ด (ไม่มีที่วางแผงในหน้า) เปิดป๊อปนี้แทนการเรียก AI
 *   load = ดึง prompt (+ รูป) จาก API ของปุ่ม (prompt_only) · โหลดใหม่ทุกครั้งที่เปิด
 *   onText = อ่านคำตอบที่วาง → คืน string = อ่านไม่ออก (ป๊อปค้างไว้ให้แก้) · ไม่คืน = สำเร็จ (ป๊อปปิดเอง)
 */
export function AiPromptDialog({ ai, open, title, description, load, onText, onClose }: {
  ai: AiPromptApi; open: boolean; title: string; description?: string;
  load: () => Promise<{ prompt: string; images?: string[] }>;
  onText: (text: string, usedPrompt: string) => void | string | Promise<void | string>;
  onClose: () => void;
}) {
  const phone = !useMediaQuery("(min-width: 640px)");
  const [data, setData] = useState<{ prompt: string; images: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setData(null); setErr(null);
    loadRef.current().then((d) => { if (alive) setData({ prompt: d.prompt, images: d.images ?? [] }); })
      .catch((e) => { if (alive) setErr((e as Error).message || tr("เตรียม prompt ไม่สำเร็จ กรุณาลองใหม่", "Could not prepare the prompt. Please try again")); });
    return () => { alive = false; };
  }, [open]);
  const handle = async (text: string, used: string) => {
    setBusy(true);
    try {
      const r = await onText(text, used);
      if (typeof r === "string" && r) return r;
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <ERPModal open={open} onClose={busy ? () => {} : onClose} size="md" title={title}
      description={description ?? tr("โหมด prompt (ฟรี) — คัดลอกไปวางใน ChatGPT / Gemini ของเราเอง แล้ววางคำตอบกลับ", "Prompt mode (free) — copy it into your own ChatGPT / Gemini, then paste the answer back")}>
      <div className="space-y-2">
        {!ai.loading && !ai.status.available && <AiModeSwitch ai={ai} />}
        {err && <p role="alert" className="rounded-md bg-rose-50 px-2.5 py-1.5 text-[12px] text-rose-700">{err}</p>}
        {!data && !err && <p className="py-6 text-center text-sm text-slate-400">{tr("กำลังเตรียม prompt…", "Preparing the prompt…")}</p>}
        {data && <AiPromptPanel ai={ai} prompt={data.prompt} images={data.images} result="text" onText={handle} phone={phone} busy={busy} />}
      </div>
    </ERPModal>
  );
}
