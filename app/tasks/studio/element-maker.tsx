"use client";

/**
 * 🎨 Creative Studio รอบ 8 — ป๊อปทำ "ป้าย/สติกเกอร์" ใส่กล่อง (เจ้าของเลือก 2026-12-04: ทำในเว็บ)
 *   ① ให้ AI สร้าง (ศูนย์ AI "ai.studio_element_art" · ปิดอยู่ = โหมด prompt คัดลอกไป ChatGPT แล้ววางรูปกลับ)
 *   ② หาใน Freepik — เปิดหน้าค้นหาบนเว็บ Freepik/Flaticon (ฟรี) แล้วลากไฟล์ที่โหลดมาวาง · ถ้าเชื่อม Freepik API แล้ว ค้น+ดึงในป๊อปได้เลย
 *   ③ เลือกจากป้ายที่ทำไว้แล้วในโปรเจกต์
 *   เลือกแล้วคืน r2_key ให้กล่อง · ป้ายที่ทำไว้ลบ/กู้ได้ที่รายการ (ถังขยะ) · ทุกการเพิ่มย้อนได้จากแจ้งผลมุมจอ
 */
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ERPInput } from "@/components/form";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { AiModeSwitch, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import type { TypeItem } from "@/lib/creative-studio-type";
import { ELEMENT_STYLES, STUDIO_ELEMENT_KEY, elementPrompt, freepikSearchUrl, type FreepikHit } from "@/lib/creative-studio-elements";
import { studioWrite } from "./use-studio";
import { useTypeItems } from "./use-type";

const img = (key: string, w = 400) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
type Tab = "ai" | "freepik" | "mine";

async function sendForm(path: string, form: FormData) {
  const res = await apiFetch(path, { method: "POST", body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "อัปโหลดไม่สำเร็จ กรุณาลองใหม่");
  return j;
}

export function ElementMaker({ projectId, open, onClose, onPick, colors = [], mood = "", hint = "", phone = false }: {
  projectId: string; open: boolean; onClose: () => void;
  onPick: (it: { r2_key: string; id: string; words: string }) => void;
  colors?: string[]; mood?: string; hint?: string; phone?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const api = useTypeItems(projectId, false, "element");
  const ai = useAiPrompt(STUDIO_ELEMENT_KEY);
  const [tab, setTab] = useState<Tab>("ai");
  const [what, setWhat] = useState(hint);
  useEffect(() => { if (open) setWhat((w) => w || hint); }, [open, hint]);
  const [styleKey, setStyleKey] = useState(ELEMENT_STYLES[0].key);
  const [n, setN] = useState(2);
  const [busy, setBusy] = useState<null | "ai" | "paste" | "fp">(null);
  const prompt = useMemo(() => elementPrompt({ what, styleKey, colors, mood }, ai.template), [what, styleKey, colors, mood, ai.template]);
  const mode = ai.mode;
  const thb = api.ai.shapes[0]?.thb ?? 1.5;

  const added = (list: TypeItem[], label: string) => {
    api.addMany(list);
    setTab("mine");
    toast.undo(label, async () => {
      for (const it of list) { try { await studioWrite(`/api/studio/type/${it.id}`, "DELETE"); api.drop(it.id); } catch { /* ข้าม */ } }
    });
  };

  const runAi = async () => {
    if (!what.trim()) { toast.error(t("บอกก่อนว่าอยากได้ป้าย/สติกเกอร์แบบไหน", "Describe the sticker first")); return; }
    setBusy("ai");
    try {
      const j = await studioWrite<{ data: TypeItem[] }>(`/api/studio/${projectId}/type`, "POST", { kind: "element", words: what, style_key: styleKey, n, colors, mood });
      added(j.data, t(`AI สร้างป้าย ${j.data.length} แบบแล้ว — เลือกใส่กล่องได้เลย`, `AI made ${j.data.length} stickers — pick one`));
    } catch (e) { toast.error((e as Error).message); void ai.reload(); ai.setPick("prompt"); }
    finally { setBusy(null); }
  };

  const upload = async (files: File[], source: "manual" | "freepik", usedPrompt = "") => {
    const imgs = files.filter((f) => f.type.startsWith("image/")).slice(0, 4);
    if (!imgs.length) { toast.error(t("รับเฉพาะไฟล์รูป (PNG พื้นใสดีที่สุด)", "Images only (transparent PNG works best)")); return; }
    setBusy("paste");
    try {
      const fd = new FormData();
      for (const f of imgs) fd.append("file", f);
      fd.append("kind", "element"); fd.append("source", source);
      fd.append("words", what || imgs[0].name.replace(/\.[^.]+$/, "")); fd.append("style_key", styleKey);
      if (usedPrompt) fd.append("prompt", usedPrompt);
      const j = await sendForm(`/api/studio/${projectId}/type`, fd);
      added(j.data as TypeItem[], t(`เพิ่มป้าย ${(j.data as TypeItem[]).length} รูปแล้ว`, `Added ${(j.data as TypeItem[]).length} sticker(s)`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const drop = useFileDrop((files) => void upload(files, "freepik"), { accept: "image/", disabled: tab !== "freepik" || !!busy, paste: open && tab === "freepik" });

  // ── Freepik API (ถ้าเชื่อมแล้ว) ──
  const [fp, setFp] = useState<{ available: boolean; reason: string | null } | null>(null);
  const [hits, setHits] = useState<FreepikHit[] | null>(null);
  useEffect(() => {
    if (!open || tab !== "freepik" || fp) return;
    apiFetch("/api/studio/freepik").then((r) => r.json()).then((j) => setFp(j.data ?? { available: false, reason: null })).catch(() => setFp({ available: false, reason: null }));
  }, [open, tab, fp]);
  const searchFp = async () => {
    if (!what.trim()) return;
    setBusy("fp");
    try {
      const r = await apiFetch(`/api/studio/freepik?term=${encodeURIComponent(what.trim())}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "ค้นไม่สำเร็จ");
      setHits(j.data.hits ?? []);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const takeFp = async (h: FreepikHit) => {
    setBusy("fp");
    try {
      const j = await studioWrite<{ data: TypeItem[] }>("/api/studio/freepik", "POST", { project_id: projectId, id: h.id, words: h.title || what });
      added(j.data, t("ดึงไฟล์จาก Freepik แล้ว", "Downloaded from Freepik"));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const tabBtn = (k: Tab, icon: string, label: string) => (
    <button type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs ${tab === k ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
      <Icon name={icon} /> {label}
    </button>
  );

  return (
    <ERPModal open={open} onClose={busy ? () => {} : onClose} size="lg" title={t("ป้าย / สติกเกอร์", "Badge / sticker")}
      description={t("ให้ AI สร้าง · หาใน Freepik · หรือเลือกที่ทำไว้แล้ว — กดรูปเพื่อใส่ในกล่อง", "Let AI make one · find on Freepik · or reuse — click an image to place it")}>
      <div className="space-y-3 text-sm">
        <div className="flex gap-1.5">
          {tabBtn("ai", "sparkles", t("ให้ AI สร้าง", "AI create"))}
          {tabBtn("freepik", "search", t("หาใน Freepik", "Find on Freepik"))}
          {tabBtn("mine", "photo", t(`ที่ทำไว้ (${api.items.length})`, `Made (${api.items.length})`))}
        </div>

        {tab !== "mine" && (
          <ERPInput value={what} onChange={(e) => setWhat(e.target.value)} maxLength={120}
            placeholder={t("อยากได้อะไร เช่น ป้าย SALE 50% · ดาววิบวับ · ริบบิ้นของขวัญ", "What do you need? e.g. SALE 50% badge · sparkles · gift ribbon")} />
        )}

        {tab === "ai" && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {ELEMENT_STYLES.map((s) => (
                <button key={s.key} type="button" onClick={() => setStyleKey(s.key)} aria-pressed={styleKey === s.key}
                  className={`rounded-full border px-2.5 py-1 text-xs ${styleKey === s.key ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  {t(s.th, s.en)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AiModeSwitch ai={ai} apiLabel={t(`ให้ AI ทำ ≈ ฿${Math.round(thb * n)}`, `AI ≈ ฿${Math.round(thb * n)}`)} />
              {mode === "api" && (
                <label className="inline-flex items-center gap-1 text-xs text-slate-500">{t("จำนวน", "Count")}
                  <select value={n} onChange={(e) => setN(Number(e.target.value))} className="rounded border border-slate-200 px-1 py-0.5">
                    {[1, 2, 3, 4].map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </label>
              )}
            </div>
            {mode === "api" ? (
              <button type="button" onClick={() => void runAi()} disabled={!!busy || !what.trim()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 font-medium text-white disabled:opacity-50">
                <Icon name="sparkles" /> {busy === "ai" ? t("กำลังสร้าง…", "Creating…") : t(`สร้าง ${n} แบบ (พื้นใส)`, `Create ${n} (transparent)`)}
              </button>
            ) : (
              <AiPromptPanel ai={ai} prompt={prompt} result="image" phone={phone} busy={busy === "paste"} onFiles={(files, used) => upload(files, "manual", used)} />
            )}
          </div>
        )}

        {tab === "freepik" && (
          <div {...drop.zone("fp")} className="relative space-y-2">
            <FileDropHint show={drop.over === "fp"} label={t("วางไฟล์ที่โหลดจาก Freepik ที่นี่", "Drop the Freepik file here")} />
            <div className="flex flex-wrap gap-1.5">
              <a href={freepikSearchUrl(what, "sticker")} target="_blank" rel="noopener noreferrer" className={LINK}><Icon name="external-link" /> {t("สติกเกอร์ (Flaticon)", "Stickers (Flaticon)")}</a>
              <a href={freepikSearchUrl(what, "png")} target="_blank" rel="noopener noreferrer" className={LINK}><Icon name="external-link" /> {t("PNG พื้นใส", "Transparent PNG")}</a>
              <a href={freepikSearchUrl(what, "vector")} target="_blank" rel="noopener noreferrer" className={LINK}><Icon name="external-link" /> {t("เวกเตอร์", "Vector")}</a>
            </div>
            <div className="rounded-lg border-2 border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
              <p>{t("โหลดไฟล์จากเว็บแล้ว ลากมาวางตรงนี้ · กด Ctrl+V · หรือ", "Download from the site, then drag here · Ctrl+V · or")}{" "}
                <label className="cursor-pointer text-violet-700 underline">{t("เลือกไฟล์", "choose file")}
                  <input type="file" accept="image/*" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void upload(f, "freepik"); }} />
                </label>
              </p>
              <p className="mt-1 text-amber-700">{t("ไฟล์ฟรีของ Freepik ต้องใส่เครดิตผู้สร้างเมื่อเอาไปใช้", "Free Freepik files require crediting the author")}</p>
            </div>
            {fp?.available ? (
              <div className="space-y-2">
                <button type="button" onClick={() => void searchFp()} disabled={!!busy || !what.trim()} className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-white disabled:opacity-50">
                  <Icon name="search" /> {busy === "fp" ? t("กำลังค้น…", "Searching…") : t("ค้นในป๊อปนี้ (Freepik API)", "Search here (Freepik API)")}
                </button>
                {hits && (!hits.length ? <p className="text-xs text-slate-400">{t("ไม่เจอ ลองคำอื่น (ภาษาอังกฤษเจอง่ายกว่า)", "Nothing found — try other (English) words")}</p> : (
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {hits.map((h) => (
                      <button key={h.id} type="button" onClick={() => void takeFp(h)} disabled={!!busy} title={h.title}
                        className="aspect-square overflow-hidden rounded-lg border border-slate-200 bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:16px_16px] p-1 hover:border-violet-400">
                        <img src={h.thumb} alt={h.title} className="h-full w-full object-contain" loading="lazy" />
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ) : fp && <p className="text-[11px] text-slate-400">{t("ค้นในป๊อปได้เมื่อเชื่อม Freepik API (ผู้ดูแลตั้งค่า)", "In-app search works once Freepik API is connected (admin)")}</p>}
          </div>
        )}

        {tab === "mine" && (
          !api.items.length ? <p className="py-6 text-center text-xs text-slate-400">{t("ยังไม่มีป้ายในโปรเจกต์นี้ — ให้ AI สร้าง หรือหาใน Freepik", "No stickers yet — create with AI or find on Freepik")}</p> : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {api.items.map((it) => (
                <button key={it.id} type="button" onClick={() => { onPick({ r2_key: it.r2_key, id: it.id, words: it.words }); onClose(); }} title={it.words}
                  className="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:16px_16px] p-1 hover:border-violet-500">
                  <img src={img(it.r2_key)} alt={it.words} className="h-full w-full object-contain" loading="lazy" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-white/85 px-1 text-[10px] text-slate-600">{it.source === "freepik" ? "Freepik · " : it.source === "ai" ? "AI · " : ""}{it.words}</span>
                </button>
              ))}
            </div>
          )
        )}
      </div>
    </ERPModal>
  );
}
const LINK = "inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs text-blue-700 hover:bg-blue-100";
