"use client";

/** 🔤 แท็บ "คลังคำเด่น": สร้างพร้อมป์ → วาดใน ChatGPT / Gemini ของเราเอง → วางรูปกลับ → คนตรวจคำสะกด → ทีมหยิบใช้ (เป็นรูป แก้คำไม่ได้) */
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { Choice } from "@/components/choice";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { STUDIO_TYPE_KEY, TYPE_STYLES, typePrompt, type TypeShape } from "@/lib/creative-studio-type";
import { r2ImageUrl } from "@/lib/r2-image";
import { GREEN_LINE, LINE_MAX, letteringWords, type Lettering } from "@/lib/studio-lettering";
import { useMediaQuery } from "@/lib/use-media-query";
import { studioWrite } from "../use-studio";
import { drawStage, heroPng } from "./lettering-render";
import { SavedGrid, urlOf, type LetteringApi } from "./saved-grid";
import { saveFile } from "./type-tab";
import { sendLettering, useSafeUndo } from "./use-letterings";

const LetterSetToLettering = dynamic(() => import("../letter-to-lettering").then((m) => m.LetterSetToLettering), { ssr: false });
const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const IN = "mt-1 w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800 focus:border-violet-500 focus:outline-none";
const STYLE_EN: Record<string, string> = { gold: "Glossy gold", neon: "Neon", "3d": "3D", script: "Elegant script", editorial: "Magazine", y2k: "Y2K" };

export function HeroTab({ api, trash }: { api: LetteringApi; trash: boolean }) {
  const t = useT(), toast = useToast(), router = useRouter(), phone = !useMediaQuery("(min-width: 768px)");
  const ai = useAiPrompt(STUDIO_TYPE_KEY);
  const undo = useSafeUndo();
  const [line1, setLine1] = useState(""), [line2, setLine2] = useState(""), [style, setStyle] = useState("gold"), [shape, setShape] = useState<TypeShape["key"]>("wide");
  const [busy, setBusy] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [check, setCheck] = useState<Lettering | null>(null);
  const [back, setBack] = useState<"red" | "cream">("cream");
  const [edit, setEdit] = useState<{ line1: string; line2: string } | null>(null);
  const [letters, setLetters] = useState(false);
  const stage = useRef<HTMLCanvasElement>(null);
  const rows = api.rows.filter((x) => x.kind === "ai"), wait = rows.filter((x) => !x.checked_at), ready = rows.filter((x) => x.checked_at);
  const cur = rows.find((x) => x.id === active) ?? wait[0] ?? ready[0] ?? null;
  const words = `${line1} ${line2}`.trim();
  const prompt = useMemo(() => `${typePrompt({ words, styleKey: style, shape }, ai.template)}\n${GREEN_LINE}`, [words, style, shape, ai.template]);
  useEffect(() => { setEdit(null); }, [cur?.id]);
  useEffect(() => {
    const c = stage.current; if (!c) return;
    if (!cur) { drawStage(c, null, back); return; }
    let on = true; const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => { if (on) drawStage(c, im, back); }; im.onerror = () => { if (on) drawStage(c, null, back); };
    im.src = r2ImageUrl(cur.r2_key, 1200) ?? "";
    return () => { on = false; };
  }, [cur, back, trash]);

  const wrap = async (key: string, fn: () => Promise<void>) => { setBusy(key); try { await fn(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); } };
  const paste = (files: File[], used: string) => wrap("paste", async () => {
    if (!words) throw new Error(t("พิมพ์คำที่อยู่ในรูปก่อน จะได้ตรวจคำสะกดได้", "Type the words in the picture first so the spelling can be checked"));
    let solid = 0;
    const added: Lettering[] = [];
    try {
      for (const f of files.slice(0, 4)) { const p = await heroPng(f); if (!p.clear) solid++; added.push(...await sendLettering<Lettering[]>("/api/studio/letterings", "POST", p.blob, { kind: "ai", line1, line2, style_key: style, prompt: used })); }
    } finally { await api.reload(); }
    setActive(added[0]?.id ?? null);
    undo(t(`เพิ่ม ${added.length} รูปแล้ว รอตรวจคำสะกด`, `${added.length} added, waiting for a spelling check`), async () => { for (const x of added) await studioWrite(urlOf(x), "DELETE"); await api.reload(); });
    if (solid) toast.warning(t(`${solid} รูปพื้นหลังไม่ใส จะเห็นเป็นกรอบบนแบนเนอร์ บอก AI ในแชตเดิมว่า "ขอ PNG พื้นใสจริง" แล้วโหลดไฟล์มาวางใหม่`, `${solid} picture(s) have a solid background and will show as a box. Ask the AI in the same chat for a real transparent PNG, then download it and paste it again`));
  });
  const confirm = (x: Lettering) => wrap(x.id, async () => {
    await studioWrite(urlOf(x), "PATCH", { action: "check" }); await api.reload();
    undo(t("ตรวจแล้ว ทีมหยิบใช้ได้", "Checked. The team can use it now"), async () => { await studioWrite(urlOf(x), "PATCH", { action: "uncheck" }); await api.reload(); });
  });
  const uncheck = (x: Lettering) => wrap(x.id, async () => {
    await studioWrite(urlOf(x), "PATCH", { action: "uncheck" }); await api.reload();
    undo(t("ยกเลิกการตรวจแล้ว ทีมจะไม่เห็น", "Check removed. The team can't see it now"), async () => { await studioWrite(urlOf(x), "PATCH", { action: "check" }); await api.reload(); });
  });
  const saveWords = (x: Lettering, w: { line1: string; line2: string }) => wrap(x.id, async () => {
    const j = await studioWrite<{ data: Lettering }>(urlOf(x), "PATCH", { action: "edit", ...w, updated_at: x.updated_at }); setEdit(null); await api.reload();
    undo(t("แก้คำที่จดไว้แล้ว", "Noted words updated"), async () => { await studioWrite(urlOf(x), "PATCH", { action: "edit", line1: x.line1, line2: x.line2, updated_at: j.data.updated_at }); await api.reload(); });
  });
  const download = (x: Lettering) => wrap("png", async () => { const r = await fetch(`/api/r2-image?key=${encodeURIComponent(x.r2_key)}`); if (!r.ok) throw new Error(t("โหลดรูปไม่สำเร็จ ลองใหม่", "Couldn't download the picture. Try again")); saveFile(await r.blob(), letteringWords(x)); });
  const grid = (list: Lettering[], empty: string) => (
    <SavedGrid api={api} rows={list} trash={trash} activeId={cur?.id ?? null} onPick={(x) => { setActive(x.id); stage.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }} onGone={() => setActive(null)} empty={empty}
      badge={(x) => (x.checked_at ? <span className="text-emerald-700"><Icon name="check" /> {x.checked_by_name || t("ตรวจแล้ว", "Checked")}</span> : <span className="rounded bg-amber-100 px-1.5 text-amber-800">{t("รอตรวจคำสะกด", "Spelling not checked")}</span>)}
      actions={(x) => api.can.edit && (x.checked_at ? <button type="button" disabled={!!busy} className="hover:text-violet-700" onClick={() => void uncheck(x)}>{t("ยกเลิกตรวจ", "Undo check")}</button> : <button type="button" disabled={!!busy} className="font-medium text-violet-700 hover:underline" onClick={() => setCheck(x)}>{t("ตรวจ", "Check")}</button>)} />
  );
  if (trash) return grid(rows, "");
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="order-2 space-y-3 lg:order-1">
          {api.can.edit && <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold text-slate-700">{t("เพิ่มคำเด่น", "Add hero words")}</h2><span className="ml-auto text-[12px] text-slate-500">{t("ฟรี ใช้ ChatGPT หรือ Gemini ของเราเอง", "Free, with your own ChatGPT or Gemini")}</span></div>
            <button type="button" className={BTN} onClick={() => setLetters(true)}><Icon name="typography" /> {t("พิมพ์จากชุดตัวอักษร A–Z", "Type with an A–Z letter set")}</button>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[12px] text-slate-500">{t("บรรทัด 1", "Line 1")}<input className={IN} maxLength={LINE_MAX} value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="Happy" /></label>
              <label className="text-[12px] text-slate-500">{t("บรรทัด 2", "Line 2")}<input className={IN} maxLength={LINE_MAX} value={line2} onChange={(e) => setLine2(e.target.value)} placeholder="New Year" /></label>
            </div>
            <Choice use="one" label={t("สไตล์", "Style")} value={style} onChange={setStyle} options={TYPE_STYLES.map((s) => ({ key: s.key, label: s.th, label_en: STYLE_EN[s.key] ?? s.key }))} collapseAt={8} />
            <Choice use="one" label={t("ทรง", "Shape")} value={shape} onChange={setShape} options={[{ key: "wide", label: "แนวนอน", label_en: "Landscape" }, { key: "square", label: "จัตุรัส", label_en: "Square" }]} />
            {words ? <AiPromptPanel ai={ai} prompt={prompt} result="image" phone={phone} busy={busy === "paste"} onFiles={paste} /> : <p className="text-[13px] text-slate-500">{t("พิมพ์คำก่อน แล้วพร้อมป์จะขึ้นให้คัดลอก", "Type the words first and the prompt will appear")}</p>}
          </section>}
          {api.can.edit && wait.length > 0 && <section className="space-y-2"><h2 className="text-sm font-semibold text-slate-700">{t(`รอตรวจคำสะกด ${wait.length} ชิ้น`, `${wait.length} waiting for a spelling check`)}</h2>{grid(wait, "")}</section>}
          <section className="space-y-2"><h2 className="text-sm font-semibold text-slate-700">{t("พร้อมใช้", "Ready to use")}</h2>{grid(ready, t("ยังไม่มีคำเด่นที่ตรวจแล้ว", "No checked hero words yet"))}</section>
        </div>
        <div className="order-1 space-y-2 lg:sticky lg:top-3 lg:order-2 lg:self-start">
          <canvas ref={stage} width={720} height={900} role="img" aria-label={t("ตัวอย่างบนแบนเนอร์", "Preview on a banner")} className="mx-auto block max-h-[46vh] max-w-full rounded-xl lg:max-h-[68vh]" />
          <div className="flex justify-center"><Choice use="one" value={back} onChange={setBack} options={[{ key: "cream", label: "ฉากครีม", label_en: "Cream scene" }, { key: "red", label: "ฉากแดง", label_en: "Red scene" }]} /></div>
          {cur && <div className="flex flex-wrap justify-center gap-2">
            {api.can.edit && !cur.checked_at && <button type="button" className={BTN} disabled={!!busy} onClick={() => setCheck(cur)}><Icon name="check" /> {t("ตรวจคำสะกด", "Check spelling")}</button>}
            {api.can.edit && !cur.checked_at && !edit && <button type="button" className={BTN} onClick={() => setEdit({ line1: cur.line1, line2: cur.line2 })}><Icon name="edit" /> {t("แก้คำที่จดไว้", "Edit noted words")}</button>}
            <button type="button" className={BTN} disabled={!!busy} onClick={() => void download(cur)}><Icon name="download" /> {t("PNG พื้นใส", "Transparent PNG")}</button>
            {api.can.edit && <button type="button" className={BTN} disabled={!cur.checked_at} title={cur.checked_at ? undefined : t("ตรวจคำสะกดก่อน", "Check the spelling first")} onClick={() => router.push(`/tasks/studio/ps-templates?lettering=${cur.id}`)}><Icon name="send" /> {t("ใส่ Photoshop", "Use in Photoshop")}</button>}
          </div>}
          {cur && edit && <div className="flex flex-wrap items-end justify-center gap-2">
            {(["line1", "line2"] as const).map((k, i) => <label key={k} className="w-36 text-[12px] text-slate-500">{t(`บรรทัด ${i + 1}`, `Line ${i + 1}`)}<input className={IN} maxLength={LINE_MAX} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></label>)}
            <button type="button" className={BTN} disabled={!!busy || !(edit.line1.trim() || edit.line2.trim())} onClick={() => void saveWords(cur, edit)}>{t("บันทึกคำ", "Save words")}</button>
            <button type="button" className="px-2 py-1.5 text-sm text-slate-500" onClick={() => setEdit(null)}>{t("ยกเลิก", "Cancel")}</button>
          </div>}
          <p className="text-center text-[12px] text-slate-500">{t("คำเด่นเป็นรูป แก้คำในรูปไม่ได้ ถ้าสะกดผิดให้ลบ แล้วให้ ChatGPT หรือ Gemini วาดใหม่", "Hero words are pictures. If the spelling is wrong, delete it and draw again")}</p>
        </div>
      </div>
      {letters && <LetterSetToLettering onClose={() => setLetters(false)} onSaved={async (x) => {
        setLetters(false); await api.reload(); setActive(x.id);
        undo(t("เก็บคำแล้ว รอตรวจคำสะกด", "Saved, waiting for a spelling check"), async () => { await studioWrite(urlOf(x), "DELETE"); await api.reload(); });
      }} />}
      <ConfirmDialog open={!!check} onClose={() => setCheck(null)} title={t("สะกดถูกทุกตัวไหม", "Is every letter spelled correctly?")} confirmText={t("สะกดถูก ให้ทีมใช้", "Correct, let the team use it")}
        message={check && <span className="block space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r2ImageUrl(check.r2_key, 1000) ?? ""} alt="" className="mx-auto max-h-56 rounded-lg object-contain p-2" style={{ background: back === "red" ? "#8f1218" : "#f3eadb" }} />
          <span className="block text-center">{t("คำที่ควรจะเป็น", "It should read")}: <b>{letteringWords(check)}</b></span>
          <span className="block text-center text-[13px] text-slate-500">{t("ดูสระ วรรณยุกต์ และตัวที่เกินหรือหายไป", "Look for wrong vowels, tone marks, and extra or missing letters")}</span>
        </span>}
        onConfirm={() => { const x = check; setCheck(null); if (x) void confirm(x); }} />
    </div>
  );
}
