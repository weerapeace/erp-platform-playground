"use client";

/**
 * 🎨 Creative Studio — ป๊อปทำ "ป้าย/สติกเกอร์" ใส่กล่อง
 *   รอบ 8: AI สร้าง / โหมด prompt · หาใน Freepik · ที่ทำไว้
 *   รอบ 15 (เจ้าของเลือก 2026-12-05 ข้อ 1-4): เต็มจอ 3 ช่อง (หมวด | วิธีทำ | ที่ทำไว้ เห็นตลอด) · มือถือเรียงบนลงล่าง
 *     หมวดสำเร็จรูป 8 หมวด (ELEMENT_CATEGORIES) — กดแล้วเติมคำบรรยาย + สไตล์ · ที่ทำไว้กรองตามหมวด · แก้หมวดของชิ้นได้ (ย้อนได้)
 *     คำค้น Freepik สั้นอัตโนมัติ (freepikTerms) — คำบรรยายยาวจาก ChatGPT ค้นไม่เจอ
 *     พรีวิวบนรูปตัวอย่างก่อนใส่ (preview) — กดรูป = เลือกดู · ดับเบิลคลิก / ปุ่ม "ใส่ชิ้นนี้ในกล่อง" = ใส่
 *   ทุกการเพิ่มย้อนได้จากแจ้งผลมุมจอ · ลบ/กู้ ที่รายการตัวหนังสือ (ถังขยะ)
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { ERPTextarea } from "@/components/form";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { AiModeSwitch, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import type { TypeItem } from "@/lib/creative-studio-type";
import { ELEMENT_CATEGORIES, ELEMENT_STYLES, STUDIO_ELEMENT_KEY, elementCategory, elementPrompt, freepikSearchUrl, freepikTerms, guessCategory } from "@/lib/creative-studio-elements";
import { FreepikPs } from "./freepik-ps";
import { studioWrite } from "./use-studio";
import { useTypeItems } from "./use-type";
import { tr } from "@/lib/lang";

const img = (key: string, w = 400) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
type Way = "ai" | "freepik" | "upload" | "library";
const StickerLibraryModal = dynamic(() => import("@/components/sticker-library").then((m) => m.StickerLibraryModal), { ssr: false });
type Scope = "cat" | "all";
/** กล่องที่จะใส่ บนรูปตัวอย่าง (สัดส่วน 0–1) — ไว้พรีวิวก่อนใส่ */
export type ElementPreview = { r2: string; box: { x: number; y: number; w: number; h: number } };
const CHECKER = "bg-[conic-gradient(#eee_25%,#fff_0_50%,#eee_0_75%,#fff_0)] bg-[length:16px_16px]";
const LINK = "inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs text-blue-700 hover:bg-blue-100";

async function sendForm(path: string, form: FormData) {
  const res = await apiFetch(path, { method: "POST", body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ กรุณาลองใหม่", "Could not upload. Please try again"));
  return j;
}

export function ElementMaker({ projectId, open, onClose, onPick, colors = [], mood = "", hint = "", zoneType = null, preview = null, phone = false }: {
  projectId: string; open: boolean; onClose: () => void;
  /** kind "asset" = หยิบจากคลังสติกเกอร์กลาง (id = ไฟล์ในคลัง) · ไม่ส่ง = ของในโปรเจกต์นี้ */
  onPick: (it: { r2_key: string; id: string; words: string; kind?: "asset" }) => void;
  colors?: string[]; mood?: string; hint?: string;
  /** ชนิดกล่อง (ช่วยเดาหมวด) */ zoneType?: string | null;
  /** รูปตัวอย่าง + กล่อง สำหรับพรีวิวก่อนใส่ */ preview?: ElementPreview | null;
  phone?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const api = useTypeItems(projectId, false, "element");
  const ai = useAiPrompt(STUDIO_ELEMENT_KEY);
  const [cat, setCat] = useState<string | null>(() => guessCategory(hint, zoneType));
  const [what, setWhat] = useState(hint);
  useEffect(() => { if (open) setWhat((w) => w || hint); }, [open, hint]);
  const [styleKey, setStyleKey] = useState(() => elementCategory(guessCategory(hint, zoneType))?.style ?? ELEMENT_STYLES[0].key);
  const [way, setWay] = useState<Way>("ai");
  const [libOpen, setLibOpen] = useState(false);
  const [scope, setScope] = useState<Scope>("cat");
  const [n, setN] = useState(2);
  const [busy, setBusy] = useState<null | "ai" | "paste" | "cat">(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const prompt = useMemo(() => elementPrompt({ what, styleKey, colors, mood }, ai.template), [what, styleKey, colors, mood, ai.template]);
  const terms = useMemo(() => freepikTerms(what, cat), [what, cat]);
  const [term, setTerm] = useState("");
  const fpTerm = term && terms.includes(term) ? term : terms[0] ?? "";
  const mode = ai.mode;
  const thb = api.ai.shapes[0]?.thb ?? 1.5;
  const catInfo = elementCategory(cat);
  const catCount = (k: string) => api.items.filter((it) => it.category === k).length;

  const shown = useMemo(() => (scope === "cat" && cat ? api.items.filter((it) => it.category === cat) : api.items), [api.items, scope, cat]);
  const focusItem = api.items.find((it) => it.id === (hover ?? focus)) ?? null;
  const picked = api.items.find((it) => it.id === focus) ?? null;

  const chooseCat = (k: string | null) => {
    const prev = elementCategory(cat);
    const next = elementCategory(k);
    setCat(k); setTerm("");
    if (next) {
      setStyleKey(next.style);
      if (!what.trim() || (prev && what.trim() === prev.what)) setWhat(next.what);
    }
  };
  const place = (it: TypeItem) => { onPick({ r2_key: it.r2_key, id: it.id, words: it.words }); onClose(); };

  const added = (list: TypeItem[], label: string) => {
    api.addMany(list);
    if (list[0]) setFocus(list[0].id);
    toast.undo(label, async () => {
      for (const it of list) { try { await studioWrite(`/api/studio/type/${it.id}?undo=1`, "DELETE"); api.drop(it.id); } catch { /* ข้าม */ } }
    });
  };

  const runAi = async () => {
    if (!what.trim()) { toast.error(t("บอกก่อนว่าอยากได้ป้าย/สติกเกอร์แบบไหน", "Describe the sticker first")); return; }
    setBusy("ai");
    try {
      const j = await studioWrite<{ data: TypeItem[] }>(`/api/studio/${projectId}/type`, "POST", { kind: "element", words: what, style_key: styleKey, category: cat, n, colors, mood });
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
      if (cat) fd.append("category", cat);
      if (usedPrompt) fd.append("prompt", usedPrompt);
      const j = await sendForm(`/api/studio/${projectId}/type`, fd);
      added(j.data as TypeItem[], t(`เพิ่มป้าย ${(j.data as TypeItem[]).length} รูปแล้ว`, `Added ${(j.data as TypeItem[]).length} sticker(s)`));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const drop = useFileDrop((files) => void upload(files, way === "freepik" ? "freepik" : "manual"), { accept: "image/", disabled: way === "ai" || way === "library" || !!busy, paste: open && !libOpen && way !== "ai" && way !== "library" });

  // แก้หมวดของชิ้นที่ทำไว้ (ย้อนได้)
  const setItemCat = async (it: TypeItem, k: string | null) => {
    const prev = it.category ?? null;
    setBusy("cat");
    try {
      const j = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action: "edit", category: k });
      api.upsert(j.data);
      toast.undo(t("เปลี่ยนหมวดแล้ว", "Category changed"), async () => {
        const back = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action: "edit", category: prev });
        api.upsert(back.data);
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  // ── Freepik API (ถ้าเชื่อมแล้ว) ──
  const [fp, setFp] = useState<{ available: boolean; reason: string | null } | null>(null);
  useEffect(() => {
    if (!open || way !== "freepik" || fp) return;
    apiFetch("/api/studio/freepik").then((r) => r.json()).then((j) => setFp(j.data ?? { available: false, reason: null })).catch(() => setFp({ available: false, reason: null }));
  }, [open, way, fp]);

  // ── ช่องซ้าย: หมวด (มือถือ = แถบเลื่อนแนวนอน) ──
  const cats = [{ key: null as string | null, th: "ทั้งหมด", en: "All", icon: "i:layout-grid" }, ...ELEMENT_CATEGORIES];
  const catList = (
    <nav aria-label={t("หมวด", "Categories")} className={phone ? "w-0 min-w-full" : ""}>
      <div className={phone ? "flex gap-1.5 overflow-x-auto pb-1" : "space-y-0.5"}>
        {cats.map((c) => {
          const on = cat === c.key;
          const count = c.key ? catCount(c.key) : api.items.length;
          return phone ? (
            <button key={c.key ?? "all"} type="button" onClick={() => chooseCat(c.key)} aria-pressed={on}
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-[12px] ${on ? "border-violet-500 bg-violet-50 font-medium text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>
              <Icon value={c.icon} /> {t(c.th, c.en)}
            </button>
          ) : (
            <button key={c.key ?? "all"} type="button" onClick={() => chooseCat(c.key)} aria-pressed={on}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] ${on ? "bg-violet-50 font-medium text-violet-700" : "text-slate-600 hover:bg-slate-50"}`}>
              <Icon value={c.icon} /> <span className="min-w-0 flex-1 truncate">{t(c.th, c.en)}</span>
              {count > 0 && <span className="text-[11px] text-slate-400">{count}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );

  const wayBtn = (k: Way, icon: string, title: string, sub: string) => (
    <button type="button" onClick={() => setWay(k)} aria-pressed={way === k}
      className={`min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-left ${way === k ? "border-violet-500 bg-violet-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
      <span className={`flex items-center gap-1 text-[13px] font-medium ${way === k ? "text-violet-700" : "text-slate-700"}`}><Icon name={icon} /> {title}</span>
      {!phone && <span className="mt-0.5 block truncate text-[11px] text-slate-500">{sub}</span>}
    </button>
  );

  const dropBox = (label: string, source: "manual" | "freepik") => (
    <div className="rounded-lg border-2 border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
      <p>{label}{" "}
        <label className="cursor-pointer text-violet-700 underline">{t("เลือกไฟล์", "choose file")}
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void upload(f, source); }} />
        </label>
      </p>
      {source === "freepik" && <p className="mt-1 text-amber-700">{t("ไฟล์ฟรีของ Freepik ต้องใส่เครดิตผู้สร้างเมื่อเอาไปใช้", "Free Freepik files require crediting the author")}</p>}
    </div>
  );

  // ── ช่องกลาง: อยากได้อะไร + วิธีทำ ──
  const middle = (
    <div {...drop.zone("mid")} className="relative min-w-0 space-y-3">
      <FileDropHint show={drop.over === "mid" && way !== "ai" && way !== "library"} label={t("วางรูปที่นี่", "Drop the image here")} />
      <div>
        <div className="mb-1 flex items-center gap-1.5 text-xs text-slate-500">
          {t("อยากได้อะไร", "What do you need")}
          {catInfo && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700">{t(catInfo.th, catInfo.en)}</span>}
        </div>
        <ERPTextarea value={what} onChange={(e) => setWhat(e.target.value)} rows={phone ? 2 : 3} maxLength={300}
          placeholder={t("เช่น ป้าย SALE 50% · ดาววิบวับ · ริบบิ้นของขวัญ", "e.g. SALE 50% badge · sparkles · gift ribbon")} />
      </div>
      <div className={phone ? "grid grid-cols-2 gap-1.5" : "flex gap-1.5"}>
        {wayBtn("ai", "sparkles", t("ให้ AI สร้าง", "AI create"), t("ChatGPT ฟรี / AI ในระบบ", "ChatGPT free / built-in AI"))}
        {wayBtn("freepik", "search", t("หาใน Freepik", "Find on Freepik"), t("ค้นด้วยคำสั้น อังกฤษ", "Short English keywords"))}
        {wayBtn("upload", "upload", t("อัปโหลดเอง", "Upload"), t("ลากไฟล์ / Ctrl+V", "Drag a file / Ctrl+V"))}
        {wayBtn("library", "sticker", t("คลังกลาง", "Library"), t("สติกเกอร์ที่มีแล้ว", "Existing stickers"))}
      </div>

      {way === "ai" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("สไตล์", "Style")}</span>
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
            <AiPromptPanel ai={ai} prompt={prompt} images={preview ? [img(preview.r2, 1200)] : []} result="image" phone={phone} busy={busy === "paste"} onFiles={(files, used) => upload(files, "manual", used)} />
          )}
        </div>
      )}

      {way === "freepik" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">{t("คำค้น", "Search words")}</span>
            {terms.map((k) => (
              <button key={k} type="button" onClick={() => setTerm(k)} aria-pressed={fpTerm === k}
                className={`rounded-full border px-2.5 py-1 text-xs ${fpTerm === k ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{k}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <a href={freepikSearchUrl(fpTerm, "sticker")} target="_blank" rel="noopener noreferrer" className={LINK}><Icon name="external-link" /> {t("สติกเกอร์ (Flaticon)", "Stickers (Flaticon)")}</a>
            <a href={freepikSearchUrl(fpTerm, "png")} target="_blank" rel="noopener noreferrer" className={LINK}><Icon name="external-link" /> {t("PNG พื้นใส", "Transparent PNG")}</a>
            <a href={freepikSearchUrl(fpTerm, "vector")} target="_blank" rel="noopener noreferrer" className={LINK}><Icon name="external-link" /> {t("เวกเตอร์", "Vector")}</a>
          </div>
          {dropBox(t("โหลดไฟล์จากเว็บแล้ว ลากมาวางตรงนี้ · กด Ctrl+V · หรือ", "Download from the site, then drag here · Ctrl+V · or"), "freepik")}
          {fp?.available ? (
            <div className="border-t border-slate-100 pt-2"><FreepikPs key={fpTerm} projectId={projectId} initialTerm={fpTerm} phone={phone} /></div>
          ) : fp && <p className="text-[11px] text-slate-400">{t("ค้นในป๊อปได้เมื่อเชื่อม Freepik API (ผู้ดูแลตั้งค่า)", "In-app search works once Freepik API is connected (admin)")}</p>}
        </div>
      )}

      {way === "library" && (
        <div className="rounded-lg border border-slate-200 p-4 text-center text-xs text-slate-500">
          <p className="mb-2">{t("หยิบสติกเกอร์จากคลังกลาง เปลี่ยนสีก่อนใส่ได้", "Pick from the shared sticker library — recolour before placing")}</p>
          <button type="button" onClick={() => setLibOpen(true)} className="h-9 rounded-lg bg-violet-600 px-4 text-[13px] font-medium text-white hover:bg-violet-700">{t("เปิดคลังสติกเกอร์", "Open sticker library")}</button>
          {libOpen && <StickerLibraryModal page="studio" onClose={() => setLibOpen(false)} onUse={(rows) => {
            const a = rows[0]; if (!a?.r2_key) return;
            setLibOpen(false); onPick({ r2_key: a.r2_key, id: a.id, words: a.title, kind: "asset" }); onClose();
          }} />}
        </div>
      )}

      {way === "upload" && dropBox(t("ลากรูปมาวางตรงนี้ · กด Ctrl+V · หรือ", "Drag an image here · Ctrl+V · or"), "manual")}
    </div>
  );

  // ── ช่องขวา: พรีวิวในกล่อง + ที่ทำไว้ ──
  const previewBox = (
    <div className="space-y-1.5">
      {preview ? (
        <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          <img src={img(preview.r2, 600)} alt="" className="block w-full" />
          <div className="absolute border-2 border-dashed border-violet-500"
            style={{ left: `${preview.box.x * 100}%`, top: `${preview.box.y * 100}%`, width: `${preview.box.w * 100}%`, height: `${preview.box.h * 100}%` }}>
            {focusItem && <img src={img(focusItem.r2_key)} alt="" className="h-full w-full object-contain" />}
          </div>
        </div>
      ) : focusItem ? (
        <div className={`grid aspect-square place-items-center rounded-lg border border-slate-200 p-2 ${CHECKER}`}><img src={img(focusItem.r2_key)} alt="" className="max-h-full max-w-full object-contain" /></div>
      ) : null}
      {picked ? (
        <div className="space-y-1.5">
          <button type="button" onClick={() => place(picked)} className="h-9 w-full rounded-lg bg-violet-600 text-[13px] font-medium text-white hover:bg-violet-700">{t("ใส่ชิ้นนี้ในกล่อง", "Place this in the box")}</button>
          <label className="flex items-center gap-1.5 text-[11px] text-slate-500">{t("หมวดของชิ้นนี้", "This piece's category")}
            <select value={picked.category ?? ""} disabled={busy === "cat"} onChange={(e) => void setItemCat(picked, e.target.value || null)} className="min-w-0 flex-1 rounded border border-slate-200 px-1 py-0.5 text-[12px] text-slate-700">
              <option value="">{t("ยังไม่จัดหมวด", "No category")}</option>
              {ELEMENT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{t(c.th, c.en)}</option>)}
            </select>
          </label>
        </div>
      ) : api.items.length > 0 && <p className="text-center text-[11px] text-slate-400">{phone ? t("แตะรูปเพื่อดูในกล่อง แล้วกดใส่", "Tap an image to preview it, then place it") : t("ชี้รูปเพื่อดูในกล่อง · กดเพื่อเลือก · ดับเบิลคลิกใส่เลย", "Hover to preview · click to select · double-click to place")}</p>}
    </div>
  );

  const mine = (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center gap-1.5">
        <span className="text-[13px] font-medium text-slate-700">{t("ที่ทำไว้", "Made")}</span>
        {cat && (
          <div className="ml-auto inline-flex overflow-hidden rounded-md border border-slate-300 text-[11px]">
            {(["cat", "all"] as Scope[]).map((s) => (
              <button key={s} type="button" onClick={() => setScope(s)} aria-pressed={scope === s}
                className={`px-2 py-0.5 ${scope === s ? "bg-violet-50 font-medium text-violet-700" : "bg-white text-slate-600"}`}>
                {s === "cat" ? t(`หมวดนี้ ${catCount(cat)}`, `This ${catCount(cat)}`) : t(`ทั้งหมด ${api.items.length}`, `All ${api.items.length}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      {previewBox}
      {!shown.length ? (
        <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
          {api.items.length && scope === "cat" && cat ? t("หมวดนี้ยังไม่มี — สร้างใหม่ หรือดูทั้งหมด", "Nothing in this category yet — make one or view all") : t("ยังไม่มีป้ายในโปรเจกต์นี้ — ให้ AI สร้าง หรือหาใน Freepik", "No stickers yet — create with AI or find on Freepik")}
        </p>
      ) : (
        <div className={`grid gap-1.5 ${phone ? "grid-cols-4" : "grid-cols-3"}`}>
          {shown.map((it) => (
            <button key={it.id} type="button" title={it.words}
              onClick={() => setFocus(it.id)} onDoubleClick={() => place(it)}
              onMouseEnter={() => { if (!phone) setHover(it.id); }} onMouseLeave={() => setHover(null)}
              className={`group relative aspect-square overflow-hidden rounded-lg border p-1 ${CHECKER} ${focus === it.id ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-violet-400"}`}>
              <img src={img(it.r2_key)} alt={it.words} className="h-full w-full object-contain" loading="lazy" />
              <span className="absolute inset-x-0 bottom-0 truncate bg-white/85 px-1 text-[10px] text-slate-600">{it.source === "freepik" ? "Freepik · " : it.source === "ai" ? "AI · " : ""}{it.words}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <ERPModal open={open} onClose={busy ? () => {} : onClose} size="xl" storageKey="studio-element-maker-v2"
      title={t("ป้าย / สติกเกอร์", "Badge / sticker")}
      description={t("เลือกหมวด → เลือกวิธีทำ → กดรูปเพื่อใส่ในกล่อง", "Pick a category → pick how to make it → click an image to place it")}>
      {phone ? (
        <div className="space-y-3 text-sm">{catList}{middle}<div className="border-t border-slate-100 pt-3">{mine}</div></div>
      ) : (
        <div className="grid min-h-[60vh] gap-4 text-sm" style={{ gridTemplateColumns: "170px minmax(0,1fr) 280px" }}>
          <div className="border-r border-slate-100 pr-2">{catList}</div>
          {middle}
          <div className="border-l border-slate-100 pl-4">{mine}</div>
        </div>
      )}
    </ERPModal>
  );
}
