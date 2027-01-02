"use client";

/**
 * 🎬 แท็บ "ภาพขยับ" — เปิดมาเจอหน้าเลือกแบบ (motion-gallery.tsx) → กดแล้วเปิดหน้าแก้ (โครงเดียวกับเทมเพลตรูป editor-shell.tsx)
 *   แบบ "กำลังโหลด → เฉลย": โยนรูปกระเป๋า 3–6 ใบ/เลือกจากรหัสสินค้า → แก้คำ → ทำไฟล์ 3:4 + 9:16
 *   แบบฉากหลายชิ้น (เมฆเปิดฉาก แพะทอง 2027) มีหน้าแก้ของตัวเอง scene-editor.tsx
 *   เจ้าของเลือกแบบ A + ข้อเสนอ 4 ข้อ (2027-01-01) · กติกา lib/studio-reveal.ts · คู่มือ docs/studio-psd-templates.md
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { useHistory } from "@/components/design-library/pin-shortcuts";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { RangeInput } from "@/components/range-input";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { ImageDropBox, resizeAndCap, useUploadResize } from "@/components/upload-resize";
import { createPromoProject, updatePromoProject, uploadPromoFile } from "@/lib/promo-video/client";
import { loadPromoImage } from "@/lib/promo-video/media";
import type { PromoItem, PromoMusic, PromoProject } from "@/lib/promo-video/types";
import { r2ImageUrl } from "@/lib/r2-image";
import { EMPTY_ITEM, REVEAL_DEFAULT, REVEAL_KEY, REVEAL_MAX, cleanReveal, itemKey, placeItems, sixItems, type RevealSet } from "@/lib/studio-reveal";
import { motionTemplate } from "@/lib/studio-motion";
import { SCENE_KEY } from "@/lib/studio-scene";
import type { TplText } from "@/lib/studio-psd-templates";
import { BTN, IN } from "./detail-parts";
import { EditorShell } from "./editor-shell";
import { MotionGallery } from "./motion-gallery";
import { useEditorKeys } from "./use-editor-draft";
import type { Festivals } from "./use-festivals";
import { RevealPlayer, type Sfx } from "./reveal-player";
import type { RevealWords } from "./reveal-render";
import type { SceneAsk } from "./scene-editor";
import { WordBank } from "./word-bank";

const SkuMultiPickerModal = dynamic(() => import("@/components/sku-multi-picker").then((m) => m.SkuMultiPickerModal), { ssr: false });
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const ItemImagePicker = dynamic(() => import("@/app/marketing/promo-video/item-images").then((m) => m.ItemImagePicker), { ssr: false });
const SceneEditor = dynamic(() => import("./scene-editor").then((m) => m.SceneEditor), { ssr: false });
const RevealExport = dynamic(() => import("./reveal-export").then((m) => m.RevealExport), { ssr: false });

type Draft = { /** แบบภาพขยับที่ใช้ */ tpl: string; id: string | null; name: string; items: PromoItem[]; words: RevealWords; set: RevealSet; music: PromoMusic | null; sfx: Sfx; albumId: string | null };
const fresh = (): Draft => ({ tpl: REVEAL_KEY, id: null, name: "", items: sixItems([]), words: { w1: "we", w2: "love", big: "THIS", brand: "LOUIS MONTINI" }, set: REVEAL_DEFAULT, music: null, sfx: { on: true, volume: 0.5 }, albumId: null });
const ofProject = (p: PromoProject): Draft => ({ tpl: motionTemplate(p.template_key).key, id: p.id, name: p.name, items: sixItems(p.items), words: { w1: p.texts.hl1 ?? "", w2: p.texts.hl2 ?? "", big: p.texts.title ?? "", brand: p.texts.brand ?? "" }, set: cleanReveal(p.options.reveal), music: p.options.music ?? null, sfx: p.options.sfx ?? { on: false, volume: 0.5 }, albumId: p.album_id });
/** ช่องคำ → ชนิดชิ้นคำของคลังคำ (ดู partOf ใน lib/studio-tpl-words) */
const BANK: TplText[] = [{ id: "w1", label: "หัวเรื่องบน", label_en: "Top line" }, { id: "w2", label: "คำกลาง", label_en: "Middle" }, { id: "big", label: "หัวเรื่องล่าง", label_en: "Bottom line" }].map((x) => ({ ...x, text: "" }));
const TOOL = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";

export function MotionTab({ canEdit, active, fest, onEditing }: { canEdit: boolean; active: boolean; fest: Festivals; /** เปิดหน้าแก้อยู่ = ซ่อนแถบแท็บด้านบน */ onEditing: (on: boolean) => void }) {
  const t = useT();
  const toast = useToast();
  const rz = useUploadResize("gift_card", { initial: 1600 });
  const [d, setD] = useState<Draft>(fresh);
  const [saved, setSaved] = useState<Draft>(d);
  const [sel, setSel] = useState<number | null>(null);
  const [swap, setSwap] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const [pop, setPop] = useState<"sku" | "lib" | "images" | "export" | null>(null);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [edit, setEdit] = useState(false), [cat, setCat] = useState("photo");
  // แบบฉากหลายชิ้น: หน้าแก้แยกไฟล์ โหลดเมื่อเปิดครั้งแรก แล้วเก็บงานค้างไว้ในตัวมันเอง
  const [ask, setAsk] = useState<SceneAsk | null>(null), [scene, setScene] = useState(false), [sceneWork, setSceneWork] = useState<{ title: string; dirty: boolean; id: string | null } | null>(null), [gone, setGone] = useState<string | null>(null);
  const openScene = (x: Omit<SceneAsk, "n">) => setAsk((a) => ({ n: (a?.n ?? 0) + 1, ...x }));
  useEffect(() => { onEditing(edit || scene); }, [edit, scene]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = useHistory<Draft>();
  const drag = useRef<number | null>(null);

  // อัปโหลด/ตัดพื้นใช้เวลา ผู้ใช้อาจแก้อย่างอื่นไปแล้ว → เขียนทับจากค่าล่าสุดเสมอ
  const cur = useRef(d); cur.current = d;
  const put = (p: Partial<Draft>) => { const n = { ...cur.current, ...p }; cur.current = n; setD(n); };
  const set = (p: Partial<Draft>) => { h.record(cur.current); put(p); };
  // ย้อนเฉพาะเนื้องาน งานที่บันทึกแล้วยังเป็นงานเดิม
  const back = (x: Draft | null) => { if (x) put({ ...x, id: cur.current.id }); };
  const hist = { undo: () => back(h.undo(cur.current)), redo: () => back(h.redo(cur.current)), canUndo: h.canUndo(), canRedo: h.canRedo() };
  useEditorKeys(hist, () => false, edit && active);
  const undoable = (msg: string, p: Partial<Draft>) => { const before = Object.fromEntries(Object.keys(p).map((k) => [k, cur.current[k as keyof Draft]])) as Partial<Draft>; set(p); toast.undo(msg, () => set(before)); };
  const dirty = d !== saved && JSON.stringify(d) !== JSON.stringify(saved);
  useEffect(() => { if (!dirty && !busy) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h); }, [dirty, busy]);
  const open = (n: Draft) => { cur.current = n; setD(n); setSaved(n); setSel(null); setSwap(false); setPop(null); h.reset(); setCat("photo"); setEdit(true); };
  const hasWork = !!d.id || d.items.some((x) => itemKey(x));
  const guard = (fn: () => void) => { if (dirty && hasWork) setLeave(() => fn); else fn(); };

  const keys = useMemo(() => d.items.map((x) => itemKey(x)), [d.items]);
  const n = d.set.n, have = keys.slice(0, n).filter(Boolean).length, item = sel !== null && sel < n ? d.items[sel] : undefined, hasPhoto = !!itemKey(item);

  const patchItems = (fn: (l: PromoItem[]) => PromoItem[], step = true) => (step ? set : put)({ items: fn(cur.current.items) });
  const cut = async (srcs: string[], force = false) => {
    let fail = 0;
    for (let i = 0; i < srcs.length; i++) {
      setBusy(t(`กำลังตัดพื้นหลังรูปที่ ${i + 1} จาก ${srcs.length}`, `Removing the background, photo ${i + 1} of ${srcs.length}`));
      try {
        // รูปที่พื้นใสอยู่แล้วไม่ต้องตัดซ้ำ
        if (!force && (await loadPromoImage(srcs[i], 900)).transparent) continue;
        const { cutBag } = await import("@/lib/studio-reveal-cut");
        const key = await uploadPromoFile(await cutBag(r2ImageUrl(srcs[i], 1600) ?? ""), "promo-video");
        // ระหว่างรอผู้ใช้อาจสลับช่อง → หาจากรูปต้นฉบับ ไม่ใช่เลขช่อง
        patchItems((l) => l.map((x) => (x.image_key === srcs[i] ? { ...x, cutout_key: key } : x)), false);
      } catch { fail++; }
    }
    if (fail) toast.error(t(`ตัดพื้นหลังไม่สำเร็จ ${fail} รูป ใช้รูปเดิมไปก่อน กด "ตัดพื้นใหม่" ได้`, `${fail} photo(s) couldn't be cut out. The original is used for now; press "Cut out again" to retry`));
  };
  const add = async (list: PromoItem[]) => {
    const to = placeItems(cur.current.items, cur.current.set.n, sel, list.length);
    if (!to.at.length) { toast.info(t("ครบทุกช่องแล้ว เลือกช่องที่จะเปลี่ยน แล้วใส่ทีละรูป", "Every slot is filled. Select the one to replace and add a single photo")); return; }
    patchItems((l) => l.map((x, i) => { const k = to.at.indexOf(i); return k >= 0 ? list[k] : x; }));
    if (to.n !== cur.current.set.n) set({ set: { ...cur.current.set, n: to.n } });
    const next = cur.current.items.findIndex((x, i) => i < to.n && !itemKey(x)); setSel(next >= 0 ? next : to.at[0]);
    if (list.length > to.at.length) toast.info(t(`ใส่ได้สูงสุด ${REVEAL_MAX} ใบ รูปเกินมา ${list.length - to.at.length} รูปยังไม่ได้ใช้`, `Up to ${REVEAL_MAX} bags fit. ${list.length - to.at.length} extra photo(s) were not used`));
    if (auto) await cut([...new Set(to.at.map((_, k) => list[k].image_key).filter((k): k is string => !!k))]);
  };
  const upload = async (files: File[]) => {
    const size = await rz.resolve(); if (!size) return;
    const list: PromoItem[] = [], use = files.slice(0, REVEAL_MAX);
    try {
      for (let i = 0; i < use.length; i++) {
        setBusy(t(`กำลังอัปโหลดรูปที่ ${i + 1} จาก ${use.length}`, `Uploading photo ${i + 1} of ${use.length}`));
        // PNG/WebP อาจพื้นใสอยู่แล้ว → ส่งไฟล์เดิม ไม่ย่อเป็น JPG
        const f = /png|webp/.test(use[i].type) && use[i].size < 4e6 ? use[i] : (await resizeAndCap(use[i], size, "long")).file;
        list.push({ ...EMPTY_ITEM, name: use[i].name.replace(/\.[^.]+$/, "").slice(0, 120), image_key: await uploadPromoFile(f, "promo-video") });
      }
    } catch (e) { toast.error((e as Error).message); }
    if (files.length > use.length) toast.info(t(`ใช้ ${REVEAL_MAX} รูปแรก`, `Using the first ${REVEAL_MAX} photos`));
    try { if (list.length) await add(list); } finally { setBusy(null); }
  };
  const addReady = async (list: PromoItem[]) => { setPop(null); try { await add(list); } finally { setBusy(null); } };
  const doSwap = (a: number, b: number) => { undoable(t("สลับรูปแล้ว", "Photos swapped"), { items: cur.current.items.map((x, i, l) => (i === a ? l[b] : i === b ? l[a] : x)) }); setSwap(false); setSel(b); };
  const choose = (i: number) => { if (swap && sel !== null && sel !== i) doSwap(sel, i); else { setSel(i); setSwap(false); } };

  const save = async () => {
    const x = cur.current, name = x.name.trim() || [x.words.w1, x.words.w2, x.words.big].filter(Boolean).join(" ").trim() || t("ภาพขยับ", "Motion");
    const body: Partial<PromoProject> = { name, items: x.items, texts: { hl1: x.words.w1, hl2: x.words.w2, title: x.words.big, brand: x.words.brand }, options: { reveal: x.set, music: x.music, sfx: x.sfx }, album_id: x.albumId };
    try {
      const r = x.id ? await updatePromoProject(x.id, body) : await createPromoProject({ ...body, template_key: x.tpl, aspect: "9:16" });
      const s = { ...x, id: r.id, name }; setSaved(s); put({ id: r.id, ...(cur.current.name === x.name ? { name } : {}) });
      toast.success(t("บันทึกงานแล้ว", "Saved"));
    } catch (e) { toast.error((e as Error).message); }
  };

  const WORDS: [keyof RevealWords, string, string][] = [["w1", "ลายมือบรรทัด 1", "Handwriting, line 1"], ["w2", "ลายมือบรรทัด 2", "Handwriting, line 2"], ["big", "คำใหญ่", "Large word"], ["brand", "ชื่อแบรนด์", "Brand"]];
  const H = "text-sm font-semibold text-slate-700";

  const tpl = motionTemplate(d.tpl), title = d.name.trim() || [d.words.w1, d.words.w2, d.words.big].filter(Boolean).join(" ");
  const photoCat = <>
          {canEdit && <section className="space-y-2">
            <div className="flex flex-wrap items-center gap-2"><h2 className={H}>{t("รูปกระเป๋า", "Bags")}</h2><span className="text-[12px] text-slate-500">{have === n ? t("ครบแล้ว", "All added") : t(`ใส่แล้ว ${have} จาก ${n} ใบ`, `${have} of ${n} added`)}</span>
              <label className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-slate-600"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {t("ตัดพื้นหลังให้อัตโนมัติ", "Remove backgrounds automatically")}</label></div>
            <Choice use="one" label={t("จำนวนกระเป๋า", "Number of bags")} value={String(n)} onChange={(v) => set({ set: { ...d.set, n: Number(v) } })} options={["3", "4", "5", "6"].map((k) => ({ key: k, label: `${k} ใบ`, label_en: k }))} />
            <ImageDropBox rz={rz} busy={!!busy} onFiles={(f) => void upload(f)} title={busy ?? t("โยนรูปมาพร้อมกันได้เลย ระบบตัดพื้นและปรับขนาดให้เท่ากัน", "Drop all the photos at once. They are cut out and sized to match")}
              extra={<><button type="button" className={BTN} disabled={!!busy} onClick={() => setPop("sku")}><Icon name="package" /> {t("เลือกจากรหัสสินค้า", "Pick products")}</button><button type="button" className={BTN} disabled={!!busy} onClick={() => setPop("lib")}><Icon name="photo" /> {t("จากคลังรูป", "From the library")}</button></>} />
            <div className="flex gap-2 overflow-x-auto p-0.5">
              {d.items.slice(0, n).map((x, i) => { const k = itemKey(x); return (
                <button key={i} type="button" draggable={!!k} aria-pressed={sel === i} onClick={() => choose(i)} title={x.code || x.name || undefined} aria-label={t(`ช่อง ${i + 1}${k ? "" : " ยังไม่มีรูป"}`, `Slot ${i + 1}${k ? "" : ", empty"}`)}
                  onDragStart={(e) => { drag.current = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }} onDragOver={(e) => { if (drag.current !== null) e.preventDefault(); }} onDragEnd={() => { drag.current = null; }}
                  onDrop={(e) => { const a = drag.current; drag.current = null; if (a === null || a === i) return; e.preventDefault(); e.stopPropagation(); doSwap(a, i); }}
                  className={`w-20 shrink-0 overflow-hidden rounded-lg border text-[12px] ${sel === i ? "border-violet-600 ring-1 ring-violet-600" : swap ? "border-dashed border-violet-400" : k ? "border-slate-200" : "border-dashed border-slate-300"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <span className="flex h-20 items-center justify-center bg-slate-50 text-slate-400">{k ? <img src={r2ImageUrl(k, 240) ?? ""} alt="" draggable={false} className="h-full w-full object-contain" /> : i + 1}</span>
                  <span className="block truncate px-1 py-0.5 text-slate-600">{x.code || x.name || t("ว่าง", "Empty")}</span>
                </button>); })}
            </div>
            {hasPhoto && item && sel !== null && <div className="flex flex-wrap gap-2">
              {item.sku_id && <button type="button" className={TOOL} disabled={!!busy} onClick={() => setPop("images")}><Icon name="photo" /> {t("ใช้รูปอื่นของสินค้านี้", "Other photos of this product")}</button>}
              <button type="button" className={TOOL} aria-pressed={swap} onClick={() => setSwap((v) => !v)}><Icon name="arrows-exchange" /> {swap ? t("แตะช่องที่จะสลับด้วย", "Tap the slot to swap with") : t("สลับที่", "Swap")}</button>
              {item.cutout_key ? <button type="button" className={TOOL} disabled={!!busy} onClick={() => undoable(t("กลับไปใช้รูปเดิมแล้ว", "Using the original photo"), { items: d.items.map((x, i) => (i === sel ? { ...x, cutout_key: null } : x)) })}>{t("ใช้รูปก่อนตัดพื้น", "Use the original")}</button>
                : item.image_key && <button type="button" className={TOOL} disabled={!!busy} onClick={() => void cut([item.image_key!], true).finally(() => setBusy(null))}><Icon name="scissors" /> {t("ตัดพื้นใหม่", "Cut out again")}</button>}
              <button type="button" className={`${TOOL} text-rose-600`} disabled={!!busy} onClick={() => undoable(t("เอารูปออกแล้ว", "Photo removed"), { items: d.items.map((x, i) => (i === sel ? EMPTY_ITEM : x)) })}><Icon name="trash" /> {t("เอาออก", "Remove")}</button>
            </div>}
          </section>}
          {!canEdit && <p className="text-[13px] text-slate-500">{t("ดูได้อย่างเดียว", "View only")}</p>}</>;
  const wordCat = (
          <section className="space-y-2">
            <h2 className={H}>{t("คำบนภาพ", "Words")}</h2>
            <div className="grid grid-cols-2 gap-2">
              {WORDS.map(([k, th, en]) => <label key={k} className="text-[13px] text-slate-600">{t(th, en)}<input className={IN} disabled={!canEdit} maxLength={40} value={d.words[k]} onChange={(e) => set({ words: { ...cur.current.words, [k]: e.target.value } })} /></label>)}
            </div>
            {canEdit && <WordBank texts={BANK} canEdit={canEdit} onApply={(w, title) => undoable(t(`ใส่คำ "${title}" แล้ว`, `"${title}" applied`), { words: { ...cur.current.words, w1: w.w1 ?? "", w2: w.w2 ?? "", big: w.big ?? "" } })} />}
          </section>
  );
  const job = <>
          <label className="block text-[13px] text-slate-600">{t("ชื่องาน", "Name")}<input value={d.name} disabled={!canEdit} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder={t("ตั้งชื่องาน", "Name this work")} className={`${IN} mt-1`} /></label>
          {canEdit && <section className="grid gap-3 text-[13px] ">
            <h2 className={`${H}`}>{t("จังหวะ", "Timing")}</h2>
            <RangeInput label={t("ความเบลอตอนโหลด", "Blur while loading")} ariaLabel={t("ความเบลอตอนโหลด", "Blur while loading")} value={d.set.blur} defaultValue={REVEAL_DEFAULT.blur} min={6} max={34} hardMin={6} hardMax={34} onChange={(v) => set({ set: { ...cur.current.set, blur: v } })} />
            <RangeInput label={t("ค้างภาพเฉลย", "Hold the reveal")} ariaLabel={t("ค้างภาพเฉลย", "Hold the reveal")} value={d.set.hold} defaultValue={REVEAL_DEFAULT.hold} min={2} max={6} hardMin={2} hardMax={6} step={0.5} unit={t("วิ", "s")} onChange={(v) => set({ set: { ...cur.current.set, hold: v } })} />
          </section>}</>;
  const bar = <span className="flex min-w-0 items-center gap-1.5">
    {canEdit && active && <SaveButton onSave={save} disabled={!!busy || (!dirty && !!d.id)} variant="subtle" />}
    <button type="button" className={BTN} onClick={() => setEdit(false)}><Icon name="arrows-exchange" /> {t("เปลี่ยนแบบ", "Change design")}</button>
  </span>;

  return (
    <div>
      {edit ? <EditorShell title={t(tpl.th, tpl.en)} badge={bar} onBack={() => setEdit(false)} hist={canEdit ? hist : null} cat={cat} onCat={setCat}
        cats={[{ key: "photo", icon: "i:photo", label: t("รูป", "Photos"), body: photoCat }, { key: "word", icon: "i:typography", label: t("คำ", "Words"), body: wordCat }]}
        right={{ key: "job", title: t("ชื่องานและจังหวะ", "Name and timing"), body: job }}
        stage={<div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3" style={{ containerType: "size" }}><div className="mx-auto" style={{ width: "min(100%, max(300px, calc((100cqh - 150px) * 1.3)))" }}>
          <RevealPlayer keys={keys} words={d.words} set={d.set} selected={sel} onSelect={(i) => { choose(i); setCat("photo"); }} music={d.music} sfx={d.sfx} onMusic={(m) => set({ music: m })} onSfx={(v) => set({ sfx: v })} canEdit={canEdit} active={active && edit && pop !== "export"} />
        </div></div>}
        foot={<div className="flex flex-wrap items-center justify-end gap-2">
              {have < n && <span className="text-[12px] text-slate-500">{t(`ใส่รูปอีก ${n - have} ใบ แล้วทำไฟล์ได้`, `Add ${n - have} more to make the files`)}</span>}
              <button type="button" disabled={have < n || !!busy} onClick={() => setPop("export")} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon name="download" /> {t("ทำไฟล์", "Make the files")}</button>
        </div>} />
        : !scene && <MotionGallery canEdit={canEdit} active={active} fest={fest} currentId={sceneWork?.id ?? d.id}
          works={[...(hasWork ? [{ key: "reveal", title: title || t("ภาพขยับ", "Motion"), dirty, hint: t("เลือกแบบอื่นได้ รูปกับคำยังอยู่", "Pick another design and keep the photos and words"), onContinue: () => setEdit(true), onFresh: () => guard(() => open(fresh())) }] : []), ...(sceneWork ? [{ key: "scene", title: sceneWork.title, dirty: sceneWork.dirty, onContinue: () => openScene({ keep: true }), onFresh: () => openScene({}) }] : [])]}
          onPick={(key) => { if (key === SCENE_KEY) { openScene(ask ? { keep: true } : {}); return; } if (key !== cur.current.tpl) set({ tpl: key }); setCat("photo"); setEdit(true); }}
          onOpen={(p) => { if (p.template_key === SCENE_KEY) openScene({ project: p }); else guard(() => open(ofProject(p))); }} onRemoved={(id) => { setGone(id); if (cur.current.id === id) put({ id: null }); }} />}
      {ask && <SceneEditor ask={ask} show={scene} active={active} canEdit={canEdit} removed={gone} onShow={setScene} onWork={setSceneWork} />}

      {pop === "sku" && <SkuMultiPickerModal open onClose={() => setPop(null)} title={t("เลือกกระเป๋าจากรหัสสินค้า", "Pick bags by product")} onConfirm={(l) => {
        const ok = l.filter((s) => s.image_key); if (ok.length < l.length) toast.warning(t(`${l.length - ok.length} สินค้ายังไม่มีรูป`, `${l.length - ok.length} product(s) have no photo`));
        void addReady(ok.map((s) => ({ ...EMPTY_ITEM, sku_id: s.id, code: s.code, name: s.name, color: s.color ?? null, image_key: s.image_key ?? null })));
      }} />}
      {pop === "lib" && <AssetPicker open multiple typeFilter="image" title={t("เลือกรูปกระเป๋า", "Pick bag photos")} favoriteKey="studio-template" onClose={() => setPop(null)}
        onSelect={(a) => void addReady(a.flatMap((x) => (x.r2_key ? [{ ...EMPTY_ITEM, name: x.title ?? x.file_name ?? "", image_key: x.r2_key }] : [])))} />}
      {pop === "images" && item?.sku_id && sel !== null && <ERPModal open onClose={() => setPop(null)} size="lg" title={item.code || item.name}>
        <ItemImagePicker skuId={item.sku_id} code={item.code} current={item.image_key} canEdit={canEdit} onPick={(key) => { const at = sel; undoable(t("เปลี่ยนรูปแล้ว", "Photo changed"), { items: d.items.map((x, i) => (i === at ? { ...x, image_key: key, cutout_key: null } : x)) }); setPop(null); if (auto) void cut([key]).finally(() => setBusy(null)); }} />
      </ERPModal>}
      {pop === "export" && <RevealExport name={d.name.trim() || [d.words.w1, d.words.w2, d.words.big].filter(Boolean).join(" ")} keys={keys.slice(0, n).filter((k): k is string => !!k)} words={d.words} set={d.set} music={d.music} sfx={d.sfx} albumId={d.albumId} onAlbum={(id) => set({ albumId: id })} onClose={() => setPop(null)} />}
      <ConfirmDialog open={!!leave} onClose={() => setLeave(null)} title={t("งานนี้ยังไม่ได้บันทึก", "This work isn't saved")} message={t("ถ้าไปต่อ สิ่งที่แก้ไว้จะหาย", "If you continue, your changes will be lost")} confirmText={t("ไปต่อโดยไม่บันทึก", "Continue without saving")} onConfirm={() => { const f = leave; setLeave(null); f?.(); }} />
    </div>
  );
}
