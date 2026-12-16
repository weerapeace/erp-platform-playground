"use client";
/**
 * แท็บ "สร้าง" ในแผงซ้ายของสตูดิโอวิดีโอโปรโมท (เจ้าของเลือก 2026-12-16 · Claude วาด + Gemini/ChatGPT + แยกชิ้น · ข้อเสนอ 1-6)
 *   Claude วาด     = พิมพ์สิ่งที่อยากได้ → Claude เขียนภาพเส้น 1–4 แบบ (สีแบรนด์/ข้อมูลแบรนด์ใส่ให้เอง) → เลือก → พิมพ์แก้ต่อได้ → ใส่ลงฉาก
 *                    คุณภาพ สวย (Opus) / ประหยัด (Haiku) · ป้ายราคาปุ่ม (AiPriceTag) · ติ๊ก "ขยับได้" = Claude เลือกท่าขยับวนให้ (ElLoop)
 *   Gemini/ChatGPT = โหมด prompt กลาง (AiPromptPanel) 3 แบบ: แผ่นสติกเกอร์ → ส่งไปแยกชิ้น · ภาพสมจริง → ตัดพื้นแล้วใส่ · พื้นหลัง → ใส่เต็มจอ
 *   แยกชิ้น        = รูปจากที่ไหนก็ได้ (ลาก/วาง Ctrl+V · คลังไฟล์ · จาก Gemini) → หาชิ้นเอง (lib/promo-video/split-image) → ติ๊ก → ใส่ลงฉาก / เก็บเข้าคลัง
 *   ทุกชิ้นที่ใส่/เก็บ = PNG พื้นใสเข้าคลังไฟล์ อัลบั้มอัตโนมัติ "AI สร้าง" (โฟลเดอร์ promo-ai) · ลงฉากแล้วย้อนกลับได้ (Ctrl+Z ของหน้าแก้)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { AssetPicker } from "@/components/asset-picker";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { AiPriceTag, useAiCostNotice } from "@/components/ai-price-tag";
import { AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { uploadPromoFile } from "@/lib/promo-video/client";
import { EL_LOOP_LABEL, type ElLoop, type PromoElement } from "@/lib/promo-video/elements";
import { SVG_ART_KINDS, svgArtKey, type SvgArtKind, type SvgArtQuality, type SvgArtVariant } from "@/lib/promo-video/svg-art";
import { PROMPT_BG_KEY, PROMPT_REAL_KEY, PROMPT_SHEET_KEY, fillCopyPrompt } from "@/lib/promo-video/create-prompts";
import { cropPiece, planSplit } from "@/lib/promo-video/split-image";
import type { LibItem } from "@/lib/promo-video/element-library";
import { SaveActions, libApi, type SaveMode, type SaveTarget } from "./element-library";

type Mode = "claude" | "gem" | "split";
/** ใส่หลายชิ้นในครั้งเดียว (หน้าแก้ทำย้อนกลับได้ทั้งชุด) */
type Add = (els: Omit<PromoElement, "id">[]) => void;
type Piece = { url: string; blob: Blob; w: number; h: number; on: boolean };

/* ───────── ตัวช่วยรูป (เบราว์เซอร์) ───────── */
/** ลิงก์รูปชั่วคราว (blob:) ของแผงนี้ — คืนหน่วยความจำตอนปิดแผงทีเดียว (ห้ามคืนตอนรายการเปลี่ยน: ติ๊ก/แก้แบบยังใช้ลิงก์เดิม) */
function useBlobUrls() {
  const urls = useRef<string[]>([]);
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = []; }, []);
  return useMemo(() => (b: Blob) => { const u = URL.createObjectURL(b); urls.current.push(u); return u; }, []);
}
const svgUrl = (svg: string) => URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
function loadImg(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image(); if (cors) img.crossOrigin = "anonymous";
    img.onload = () => res(img); img.onerror = () => rej(new Error("โหลดรูปไม่ได้")); img.src = src;
  });
}
const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("แปลงรูปไม่ได้"))), "image/png"));
/** ภาพเส้น → PNG พื้นใส (ด้านยาว px) */
async function svgToPng(svg: string, px = 1024): Promise<{ blob: Blob; w: number; h: number }> {
  const url = svgUrl(svg);
  try {
    const img = await loadImg(url);
    const k = px / Math.max(img.naturalWidth || px, img.naturalHeight || px);
    const w = Math.max(1, Math.round((img.naturalWidth || px) * k)), h = Math.max(1, Math.round((img.naturalHeight || px) * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return { blob: await toBlob(c), w, h };
  } finally { URL.revokeObjectURL(url); }
}
/** รูป → แคนวาส rgba (ด้านยาว ≤ maxSide) */
function imageData(img: HTMLImageElement | HTMLCanvasElement, maxSide = 1600) {
  const sw = img instanceof HTMLImageElement ? img.naturalWidth : img.width, sh = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(img, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h), w, h };
}
/** ขนาดชิ้นบนจอ: w = สัดส่วนความกว้างเฟรม · h = สัดส่วนความสูงเฟรม · ด้านยาวของรูป ≈ size × ความกว้างเฟรม · aspect = กว้าง/สูงของเฟรม */
const placeSize = (w: number, h: number, size: number, aspect: number) => {
  const r = h / Math.max(1, w);
  const ew = Math.min(0.95, r > 1 ? size / r : size);
  return { w: ew, h: Math.min(0.95, ew * r * aspect) };
};

/** ชิ้นจากคลังที่จะ "แก้ต่อด้วย Claude" (key เปลี่ยน = โหลดใหม่) */
export type CreateSeed = { key: number; item: LibItem };

export function CreateTab({ canEdit, canAi, onAdd, brand, brandId, brandColors, aspect, seed = null, compact = false }: {
  canEdit: boolean;
  /** มีสิทธิ์ใช้ AI (ai.caption) — ไม่มี = ปิดปุ่ม Claude วาด (Gemini/แยกชิ้นใช้ได้) */
  canAi: boolean;
  onAdd: Add;
  brand: { name: string; color: string | null } | null; brandId: string | null;
  /** สีแบรนด์ (ข้อเสนอ 1 · ส่งให้ Claude อัตโนมัติ) */
  brandColors: string[];
  /** กว้าง/สูงของเฟรมงานนี้ (9:16 = 0.5625) */
  aspect: number;
  seed?: CreateSeed | null;
  compact?: boolean;
}) {
  const t = useT();
  // อัปโหลดเสร็จหลังจอเปลี่ยนไปแล้ว → เรียกตัวใส่ของรอบล่าสุดเสมอ (ไม่ใช่ของตอนกดปุ่ม)
  const addRef = useRef(onAdd); addRef.current = onAdd;
  const add = useMemo<Add>(() => (els) => addRef.current(els), []);
  const [mode, setMode] = useState<Mode>("claude");
  const [splitSrc, setSplitSrc] = useState<{ url: string; name: string } | null>(null);
  const toSplit = (url: string, name: string) => { setSplitSrc({ url, name }); setMode("split"); };
  useEffect(() => { if (seed) setMode("claude"); }, [seed]);
  return (
    <div className="space-y-2.5">
      <Choice use="one" fill value={mode} onChange={(m) => setMode(m as Mode)} collapseAt={false} options={[
        { key: "claude", label: "Claude วาด", label_en: "Claude draws", icon: "sparkles" },
        { key: "gem", label: "Gemini / ChatGPT", icon: "external-link" },
        { key: "split", label: "แยกชิ้น", label_en: "Split", icon: "layout-grid" },
      ]} />
      {mode === "claude" && <ClaudePanel canEdit={canEdit && canAi} canSave={canEdit} seed={seed} onAdd={add} brand={brand} brandId={brandId} brandColors={brandColors} aspect={aspect} compact={compact} />}
      {mode === "gem" && <GeminiPanel canEdit={canEdit} onAdd={add} brand={brand} brandColors={brandColors} aspect={aspect} onSheet={toSplit} phone={compact} />}
      {mode === "split" && <SplitPanel canEdit={canEdit} onAdd={add} aspect={aspect} src={splitSrc} onSrc={setSplitSrc} />}
      <div className="text-[11px] text-[var(--ui-muted)]"><Icon name="books" /> {t("บันทึกเข้าคลัง = ไปอยู่แท็บตามหมวด (ป้าย · สติกเกอร์ · ข้อความ · กรอบ+พื้นหลัง) ทั้งทีมใช้ซ้ำได้ · รูปทุกชิ้นอยู่คลังไฟล์ อัลบั้ม \"AI สร้าง\" ด้วย", "Saved pieces show up in the matching tab (Badges · Stickers · Text · Frames) for the whole team · every image is also in the file library album \"AI-made\"")}</div>
    </div>
  );
}

/* ───────── Claude วาด ───────── */
type Variant = SvgArtVariant & { url: string };
function ClaudePanel({ canEdit, canSave, seed, onAdd, brand, brandId, brandColors, aspect, compact }: { canEdit: boolean; canSave: boolean; seed: CreateSeed | null; onAdd: Add; brand: { name: string } | null; brandId: string | null; brandColors: string[]; aspect: number; compact: boolean }) {
  const t = useT();
  const toast = useToast();
  const [req, setReq] = useState("");
  const [kind, setKind] = useState<SvgArtKind>("price");
  const [quality, setQuality] = useState<SvgArtQuality>("best");
  const [animated, setAnimated] = useState(false);
  const [useBrand, setUseBrand] = useState(true);
  const [busy, setBusy] = useState<"draw" | "edit" | "add" | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  /** ชิ้นในคลังที่กำลังแก้ต่อ (บันทึกทับได้) */
  const [seedItem, setSeedItem] = useState<LibItem | null>(null);
  const [sel, setSel] = useState(0);
  const [editText, setEditText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const cost = useAiCostNotice(svgArtKey(quality));
  const blobUrl = useBlobUrls();
  const n = 4;
  useEffect(() => {
    if (!seed?.item.svg) return;
    const it = seed.item;
    setKind(it.kind); setSeedItem(it); setSel(0); setErr(null); setEditText("");
    setVariants([{ name: it.name, svg: it.svg!, loop: it.loop ?? "none", url: blobUrl(new Blob([it.svg!], { type: "image/svg+xml" })) }]);
  }, [seed, blobUrl]);

  const run = async (edit: boolean) => {
    if (!canEdit || busy) return;
    const cur = variants[sel];
    if (edit && (!cur || !editText.trim())) { setErr(t("พิมพ์ว่าอยากแก้อะไรก่อน", "Type what to change first")); return; }
    if (!edit && !req.trim()) { setErr(t("พิมพ์ว่าอยากได้อะไรก่อน", "Type what you want first")); return; }
    setErr(null); setBusy(edit ? "edit" : "draw");
    try {
      const res = await apiFetch("/api/promo-video/svg-art", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        request: req, kind, quality, animated, n: edit ? 2 : n,
        brand_id: useBrand ? brandId : null, brand_name: useBrand ? brand?.name ?? null : null, colors: useBrand ? brandColors : [],
        edit: edit && cur ? { svg: cur.svg, instruction: editText } : null,
      }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || t("Claude วาดไม่สำเร็จ", "Claude couldn't draw it"));
      const got = (j.data?.variants ?? []) as SvgArtVariant[];
      const next = got.map((v) => ({ ...v, url: blobUrl(new Blob([v.svg], { type: "image/svg+xml" })) }));
      // แก้แบบ = แบบใหม่ต่อท้าย (แบบเดิมยังอยู่ ย้อนไปใช้ได้) · วาดใหม่ = แทนชุดเดิม
      setVariants((old) => (edit ? [...old, ...next] : next));
      setSel(edit ? variants.length : 0);
      if (edit) setEditText("");
      await cost.notify(1, t(`ได้ ${next.length} แบบ`, `${next.length} designs ready`)) || toast.success(t(`ได้ ${next.length} แบบ`, `${next.length} designs ready`));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };

  /** แบบที่เลือก → PNG พื้นใส → คลังไฟล์ (คืน key + ขนาดบนจอ) */
  const render = async (v: Variant, k: SvgArtKind) => {
    const png = await svgToPng(v.svg, k === "pattern" ? 1600 : 1024);
    const key = await uploadPromoFile(new File([png.blob], `claude-${k}-${Date.now()}.png`, { type: "image/png" }), "promo-ai");
    return { key, sz: k === "pattern" ? { w: 1, h: 1 } : placeSize(png.w, png.h, 0.45, aspect) };
  };
  const go = async (mode: SaveMode, tg: SaveTarget) => {
    const v = variants[sel]; if (!v || busy) return;
    setBusy("add");
    try {
      const { key, sz } = await render(v, tg.kind);
      const full = tg.kind === "pattern";
      if (mode !== "save") onAdd([{ kind: "image", image_key: key, name: v.name, x: 0.5, y: full ? 0.5 : 0.3, ...sz, anim: full ? "fade" : "pop", at: full ? 0 : 0.2, ...(v.loop !== "none" ? { loop: v.loop } : {}) }]);
      if (mode !== "place") {
        const it = await libApi.create({ kind: tg.kind, cat_id: tg.catId, scope: tg.scope, name: v.name, image_key: key, svg: v.svg, loop: v.loop, w: sz.w, h: sz.h, source: "claude" });
        toast.undo(t(`บันทึก "${v.name}" เข้าคลังแล้ว`, `Saved "${v.name}" to the library`), () => libApi.remove(it).catch(() => {}));
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };
  /** บันทึกทับชิ้นเดิมในคลัง (แก้ต่อด้วย Claude) · ย้อนกลับ = คืนรูป/โค้ดเดิม */
  const overwrite = async (tg: SaveTarget) => {
    const v = variants[sel], old = seedItem; if (!v || !old || busy) return;
    setBusy("add");
    try {
      const { key, sz } = await render(v, tg.kind);
      const it = await libApi.update(old.id, { image_key: key, svg: v.svg, loop: v.loop, w: sz.w, h: sz.h, kind: tg.kind, cat_id: tg.catId ?? old.cat_id, scope: tg.scope });
      setSeedItem(it);
      toast.undo(t(`บันทึกทับ "${old.name}" แล้ว`, `Replaced "${old.name}"`), () => libApi.update(old.id, { image_key: old.image_key, svg: old.svg, loop: old.loop, w: old.w, h: old.h, kind: old.kind, cat_id: old.cat_id, scope: old.scope }).then(setSeedItem).catch(() => {}));
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-2">
      <textarea value={req} onChange={(e) => { setReq(e.target.value); setErr(null); }} rows={2} disabled={!canEdit}
        placeholder={t("ป้ายลด 50% ธีมคริสต์มาส สีแดงทอง มีดาววิบวับ", "50% off badge, Christmas theme, red and gold, sparkles")}
        className="w-full resize-y rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 py-1.5 text-[12.5px]" aria-label={t("อยากได้อะไร", "What you want")} />
      <Choice use="one" label={t("แบบไหน", "Kind")} value={kind} onChange={(k) => setKind(k as SvgArtKind)} collapseAt={compact ? 3 : 6}
        options={SVG_ART_KINDS.map((k) => ({ key: k.key, label: k.th, label_en: k.en }))} />
      <div className="flex flex-wrap items-center gap-2">
        <Choice use="one" value={quality} onChange={(q) => setQuality(q as SvgArtQuality)} collapseAt={false} options={[
          { key: "best", label: "สวย", label_en: "Best" }, { key: "cheap", label: "ประหยัด", label_en: "Economy" },
        ]} />
        {quality === "best" ? <AiPriceTag k="ai.promo_svg_art" /> : <AiPriceTag k="ai.promo_svg_art_cheap" />}
      </div>
      <label className="flex items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]"><input type="checkbox" checked={animated} onChange={(e) => setAnimated(e.target.checked)} /> {t("ให้ขยับได้ในวิดีโอ (Claude เลือกท่าขยับให้)", "Make it move in the video (Claude picks a motion)")}</label>
      <label className="flex items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
        <input type="checkbox" checked={useBrand} onChange={(e) => setUseBrand(e.target.checked)} disabled={!brand} />
        {brand ? t(`ใช้สีและโทนของแบรนด์ ${brand.name}`, `Use ${brand.name}'s colours and tone`) : t("เลือกแบรนด์ที่แถบบน = ใช้สีแบรนด์ให้เอง", "Pick a brand in the top bar to use its colours")}
        {useBrand && brandColors.slice(0, 4).map((c) => <span key={c} className="inline-block h-3 w-3 rounded-sm border border-black/10" style={{ background: c }} />)}
      </label>
      <button disabled={!canEdit || !!busy} onClick={() => void run(false)}
        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--ui-accent)] text-[12.5px] font-medium text-white disabled:opacity-50">
        <Icon name={busy === "draw" ? "refresh" : "sparkles"} className={busy === "draw" ? "animate-spin" : ""} />
        {busy === "draw" ? t("Claude กำลังวาด… (~20-60 วิ)", "Claude is drawing… (~20-60s)") : t(`วาด ${n} แบบ`, `Draw ${n} designs`)}
      </button>
      {err && <div className="text-[12px] text-[var(--ui-danger-text)]">{err}</div>}
      {variants.length > 0 && (
        <div className="space-y-2">
          <div className={`grid gap-1.5 ${compact ? "grid-cols-2" : "grid-cols-2"}`}>
            {variants.map((v, i) => (
              <button key={v.url} onClick={() => setSel(i)} aria-pressed={sel === i} title={v.name}
                className={`relative flex aspect-square items-center justify-center rounded-lg border bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-1.5 ${sel === i ? "border-[var(--ui-accent)] ring-2 ring-[var(--ui-accent)]" : "border-[var(--ui-border-soft)]"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.url} alt={v.name} className="max-h-full max-w-full object-contain" />
                {v.loop !== "none" && <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1 text-[10px] text-white">{t(...EL_LOOP_LABEL[v.loop as ElLoop])}</span>}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input value={editText} onChange={(e) => { setEditText(e.target.value); setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") void run(true); }}
              placeholder={t("แก้แบบที่เลือก เช่น เปลี่ยนเป็นสีเขียว", "Edit the selected one, e.g. make it green")}
              className="h-8 min-w-0 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px]" />
            <button disabled={!canEdit || !!busy} onClick={() => void run(true)} className="h-8 shrink-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px] disabled:opacity-50">
              <Icon name={busy === "edit" ? "refresh" : "edit"} className={busy === "edit" ? "animate-spin" : ""} /> {t("แก้", "Edit")}
            </button>
          </div>
          <SaveActions defaultKind={kind} busy={busy === "add"} disabled={!canSave || !!busy} onRun={(m, tg) => void go(m, tg)}
            overwrite={seedItem && canSave ? { name: seedItem.name, onRun: (tg) => void overwrite(tg) } : null} />
        </div>
      )}
    </div>
  );
}

/* ───────── Gemini / ChatGPT (โหมด prompt กลาง) ───────── */
const GEM_KINDS = [
  { key: PROMPT_SHEET_KEY, th: "แผ่นสติกเกอร์", en: "Sticker sheet" },
  { key: PROMPT_REAL_KEY, th: "ภาพสมจริง", en: "Realistic" },
  { key: PROMPT_BG_KEY, th: "พื้นหลังฉาก", en: "Background" },
];
function GeminiPanel({ canEdit, onAdd, brand, brandColors, aspect, onSheet, phone }: { canEdit: boolean; onAdd: Add; brand: { name: string } | null; brandColors: string[]; aspect: number; onSheet: (url: string, name: string) => void; phone: boolean }) {
  const t = useT();
  const toast = useToast();
  const [kind, setKind] = useState(PROMPT_SHEET_KEY);
  const [req, setReq] = useState("");
  const [count, setCount] = useState(6);
  const [busy, setBusy] = useState(false);
  const ai = useAiPrompt(kind);
  const prompt = useMemo(() => fillCopyPrompt(ai.template ?? ai.defaultPrompt ?? "", {
    request: req || t("ของแต่งโปรโมทสินค้า", "promo decorations"), colors: brandColors.join(", "), brand: brand?.name ?? "", count: String(count),
  }), [ai.template, ai.defaultPrompt, req, brandColors, brand, count, t]);

  const onFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/")).slice(0, 12);
    if (!imgs.length) return;
    // แผ่นสติกเกอร์ 1 รูป = ส่งไปแยกชิ้น · หลายรูป (Gemini แยกเลเยอร์มาให้แล้ว) = ใส่ทีละชิ้นเลย
    if (kind === PROMPT_SHEET_KEY && imgs.length === 1) { onSheet(URL.createObjectURL(imgs[0]), imgs[0].name); return; }
    setBusy(true);
    try {
      let i = 0;
      const els: Omit<PromoElement, "id">[] = [];
      for (const f of imgs) {
        const img = await loadImg(URL.createObjectURL(f));
        const key = await uploadPromoFile(f, "promo-ai");
        const bg = kind === PROMPT_BG_KEY;
        const sz = bg ? { w: 1, h: 1 } : placeSize(img.naturalWidth, img.naturalHeight, 0.45, aspect);
        els.push({ kind: "image", image_key: key, name: f.name.replace(/\.\w+$/, "").slice(0, 30), x: bg ? 0.5 : 0.3 + (i % 3) * 0.2, y: bg ? 0.5 : 0.3 + Math.floor(i / 3) * 0.15, ...sz, anim: bg ? "fade" : "pop", at: bg ? 0 : 0.2 });
        i++;
      }
      onAdd(els);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-2">
      <Choice use="one" fill value={kind} onChange={(k) => setKind(k)} collapseAt={false} options={GEM_KINDS.map((k) => ({ key: k.key, label: k.th, label_en: k.en }))} />
      <input value={req} onChange={(e) => setReq(e.target.value)} placeholder={t("ธีมคริสต์มาส ของขวัญ ดาว ต้นสน", "Christmas theme: gifts, stars, pine trees")}
        className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12.5px]" aria-label={t("อยากได้อะไร", "What you want")} />
      {kind === PROMPT_SHEET_KEY && (
        <label className="flex items-center gap-2 text-[12px] text-[var(--ui-text-2)]">{t("จำนวนชิ้น", "Pieces")}
          <input type="number" min={2} max={12} value={count} onChange={(e) => setCount(Math.max(2, Math.min(12, Number(e.target.value) || 6)))} className="h-7 w-16 rounded border border-[var(--ui-border)] px-1.5" />
        </label>
      )}
      <AiPromptPanel ai={ai} prompt={prompt} result="image" onFiles={canEdit ? (f) => onFiles(f) : undefined} phone={phone} busy={busy} />
      {kind === PROMPT_SHEET_KEY && <div className="text-[11px] text-[var(--ui-muted)]">{t("วางรูปแผ่นเดียว = ระบบแยกชิ้นให้ · วางหลายรูป (Gemini แยกเลเยอร์มา) = ใส่ทีละชิ้นเลย", "Drop one sheet = split automatically · several images (layers from Gemini) = added one by one")}</div>}
    </div>
  );
}

/* ───────── แยกชิ้น ───────── */
function SplitPanel({ canEdit, onAdd, aspect, src, onSrc }: { canEdit: boolean; onAdd: Add; aspect: number; src: { url: string; name: string } | null; onSrc: (s: { url: string; name: string } | null) => void }) {
  const t = useT();
  const toast = useToast();
  const [lib, setLib] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [busy, setBusy] = useState(false);
  const drop = useFileDrop((files) => { const f = files.find((x) => x.type.startsWith("image/")); if (f) onSrc({ url: URL.createObjectURL(f), name: f.name }); }, { accept: "image/*", disabled: !canEdit });
  const runId = useRef(0);
  const blobUrl = useBlobUrls();

  useEffect(() => {
    if (!src) { setPieces([]); return; }
    const my = ++runId.current;
    (async () => {
      setStage(t("กำลังหาชิ้น…", "Finding pieces…")); setPieces([]);
      try {
        const img = await loadImg(src.url, !src.url.startsWith("blob:"));
        let { data, w, h } = imageData(img);
        let plan = planSplit(data.data, w, h);
        if (plan.bg === "other") {
          // พื้นไม่ขาว/ไม่ใส (รูปถ่าย) → ตัดพื้นด้วย AI ในเครื่องก่อน แล้วหาชิ้นอีกรอบ
          setStage(t("พื้นหลังไม่เรียบ — กำลังตัดพื้นก่อน…", "Busy background — removing it first…"));
          const { removeBackground } = await import("@/lib/remove-bg");
          const cut = await removeBackground(src.url, { trim: true });
          const img2 = await loadImg(URL.createObjectURL(cut));
          ({ data, w, h } = imageData(img2));
          plan = planSplit(data.data, w, h);
        }
        if (my !== runId.current) return;
        if (!plan.map || !plan.pieces.length) { setStage(t("ไม่เจอชิ้นในรูปนี้", "No pieces found in this image")); return; }
        const out: Piece[] = [];
        for (const p of plan.pieces) {
          const c = cropPiece(data.data, w, h, p, plan.map);
          const cv = document.createElement("canvas"); cv.width = c.w; cv.height = c.h;
          cv.getContext("2d")!.putImageData(new ImageData(c.data, c.w, c.h), 0, 0);
          const blob = await toBlob(cv);
          out.push({ url: blobUrl(blob), blob, w: c.w, h: c.h, on: true });
        }
        if (my !== runId.current) return;
        setPieces(out); setStage(null);
      } catch (e) { if (my === runId.current) setStage(e instanceof Error ? e.message : String(e)); }
    })();
  }, [src, t, blobUrl]);

  const picked = pieces.filter((p) => p.on);
  const save = async (mode: SaveMode, tg: SaveTarget) => {
    if (!picked.length || busy) return;
    setBusy(true);
    const saved: LibItem[] = [];
    try {
      const base = (src?.name ?? "piece").replace(/\.\w+$/, "").slice(0, 24) || "piece";
      let i = 0;
      const els: Omit<PromoElement, "id">[] = [];
      for (const p of picked) {
        const key = await uploadPromoFile(new File([p.blob], `${base}_${String(i + 1).padStart(2, "0")}.png`, { type: "image/png" }), "promo-ai");
        const sz = placeSize(p.w, p.h, 0.24, aspect), name = `${base} ${i + 1}`;
        if (mode !== "save") els.push({ kind: "image", image_key: key, name, x: 0.25 + (i % 3) * 0.25, y: 0.25 + Math.floor(i / 3) % 4 * 0.17, ...sz, anim: "pop", at: 0.2 + i * 0.08 });
        if (mode !== "place") saved.push(await libApi.create({ kind: tg.kind, cat_id: tg.catId, scope: tg.scope, name, image_key: key, w: sz.w, h: sz.h, source: "split" }));
        i++;
      }
      if (els.length) onAdd(els);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally {
      setBusy(false);
      if (saved.length) toast.undo(t(`บันทึก ${saved.length} ชิ้นเข้าคลังแล้ว`, `Saved ${saved.length} pieces to the library`), () => Promise.all(saved.map((s) => libApi.remove(s))).then(() => {}).catch(() => {}));
    }
  };

  return (
    <div className="space-y-2">
      <div {...drop.zone("split")} className="relative rounded-lg border-[1.5px] border-dashed border-[var(--ui-border)] p-2 text-center text-[12px] text-[var(--ui-text-2)]">
        <FileDropHint show={!!drop.over} label={t("ปล่อยรูปที่นี่", "Drop the image here")} />
        {src
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={src.url} alt="" className="mx-auto max-h-36 object-contain" />
          : <div className="py-3"><Icon name="upload" /> {t("ลากรูปมาวาง หรือ Ctrl+V · รูปพื้นขาว/พื้นใสแยกได้ดีสุด", "Drop or paste an image · white/transparent backgrounds split best")}</div>}
      </div>
      <div className="flex gap-1.5">
        <button disabled={!canEdit} onClick={() => setLib(true)} className="h-8 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] text-[12px] disabled:opacity-50"><Icon name="folder" /> {t("เลือกจากคลังไฟล์", "From the library")}</button>
        {src && <button onClick={() => onSrc(null)} className="h-8 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px]" aria-label={t("ล้างรูป", "Clear image")}><Icon name="x" /></button>}
      </div>
      {lib && <AssetPicker open onClose={() => setLib(false)} typeFilter="image" title={t("รูปที่จะแยกชิ้น", "Image to split")}
        onSelect={(a) => { setLib(false); const k = a[0]?.r2_key; const u = k ? r2ImageUrl(k, 2000) : null; if (u) onSrc({ url: u, name: a[0]?.file_name ?? "piece" }); }} />}
      {stage && <div className="flex items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]"><Icon name="refresh" className="animate-spin" /> {stage}</div>}
      {pieces.length > 0 && (
        <>
          <div className="flex items-center justify-between text-[12px] text-[var(--ui-text-2)]">
            <span>{t(`เจอ ${pieces.length} ชิ้น · เลือก ${picked.length}`, `${pieces.length} pieces · ${picked.length} picked`)}</span>
            <button className="text-[var(--ui-info-text)]" onClick={() => setPieces((ps) => ps.map((p) => ({ ...p, on: picked.length !== ps.length })))}>{picked.length === pieces.length ? t("ไม่เลือกเลย", "None") : t("เลือกทั้งหมด", "All")}</button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {pieces.map((p, i) => (
              <button key={p.url} onClick={() => setPieces((ps) => ps.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} aria-pressed={p.on}
                className={`relative flex aspect-square items-center justify-center rounded-lg border bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:14px_14px] p-1 ${p.on ? "border-[var(--ui-accent)] ring-2 ring-[var(--ui-accent)]" : "border-[var(--ui-border-soft)] opacity-60"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="max-h-full max-w-full object-contain" />
                {p.on && <Icon name="check" className="absolute right-1 top-1 rounded-full bg-[var(--ui-accent)] text-white" />}
              </button>
            ))}
          </div>
          <SaveActions defaultKind="sticker" count={picked.length} busy={busy} disabled={!canEdit || busy || !picked.length} onRun={(m, tg) => void save(m, tg)} />
        </>
      )}
    </div>
  );
}
