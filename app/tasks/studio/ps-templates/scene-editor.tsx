"use client";

/**
 * 🏮 หน้าแก้เทมเพลตภาพขยับแบบฉากหลายชิ้น (เมฆเปิดฉาก แพะทอง 2027 · เจ้าของเลือกแบบ A + ข้อ 1–4 · 2027-01-02)
 *   ซ้าย: รายการชิ้น · เพิ่มชิ้นจากอัลบั้ม Element/สติกเกอร์ · รูปกระเป๋า · คำ — ขวา: ค่าของชิ้นที่เลือก หรือชื่องานและฉาก
 *   กติกา lib/studio-scene.ts · วาด scene-render.ts · งานที่บันทึกอยู่ตารางเดียวกับภาพขยับแบบอื่น (options.scene)
 */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import type { ContextMenuItem } from "@/components/context-menu";
import { useHistory } from "@/components/design-library/pin-shortcuts";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { RangeInput } from "@/components/range-input";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ImageDropBox, resizeAndCap, useUploadResize } from "@/components/upload-resize";
import { createPromoProject, updatePromoProject, uploadPromoFile } from "@/lib/promo-video/client";
import { loadPromoImage } from "@/lib/promo-video/media";
import type { PromoItem, PromoMusic, PromoProject } from "@/lib/promo-video/types";
import { r2ImageUrl } from "@/lib/r2-image";
import { motionTemplate } from "@/lib/studio-motion";
import type { TplText } from "@/lib/studio-psd-templates";
import { EMPTY_ITEM, itemKey } from "@/lib/studio-reveal";
import { SCENE_KEY, SCENE_MAX, SCENE_PHOTOS, SCENE_SECONDS, SCENE_SIZES, TEXT_LOW, TEXT_TOP, addPiece, cleanScene, copyPiece, freshScene, movePiece, orderPiece, patchPiece, photoCount, sceneStill, type SceneDoc, type ScenePiece, type ScenePos, type SceneSize } from "@/lib/studio-scene";
import { AlbumPieces } from "./album-pieces";
import { BTN, IN, WordLine } from "./detail-parts";
import { EditorShell } from "./editor-shell";
import type { Sfx } from "./reveal-player";
import { SceneList, ScenePieceSettings, usePieceName } from "./scene-pieces";
import { PlayBar, SceneStage, SoundRow, newClock } from "./scene-stage";
import { StickerPanel } from "./sticker-panel";
import { useEditorKeys } from "./use-editor-draft";
import { WordBank } from "./word-bank";

const SkuMultiPickerModal = dynamic(() => import("@/components/sku-multi-picker").then((m) => m.SkuMultiPickerModal), { ssr: false });
const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const ItemImagePicker = dynamic(() => import("@/app/marketing/promo-video/item-images").then((m) => m.ItemImagePicker), { ssr: false });
const SceneExport = dynamic(() => import("./scene-export").then((m) => m.SceneExport), { ssr: false });

type Draft = { id: string | null; name: string; doc: SceneDoc; music: PromoMusic | null; sfx: Sfx; albumId: string | null };
const fresh = (): Draft => ({ id: null, name: "", doc: freshScene(), music: null, sfx: { on: false, volume: 0.5 }, albumId: null });
const ofProject = (p: PromoProject): Draft => ({ id: p.id, name: p.name, doc: cleanScene(p.options.scene), music: p.options.music ?? null, sfx: p.options.sfx ?? { on: false, volume: 0.5 }, albumId: p.album_id });
/** ช่องคำ → คลังคำ (ดู partOf ใน lib/studio-tpl-words) */
const BANK: TplText[] = [{ id: TEXT_TOP, label: "หัวเรื่องบน", label_en: "Top line", text: "" }, { id: TEXT_LOW, label: "หัวเรื่องล่าง", label_en: "Bottom line", text: "" }];
type Pop = { t: "sku" | "lib"; /** เปลี่ยนรูปของชิ้นนี้ (ไม่มี = เพิ่มชิ้นใหม่) */ to?: string } | { t: "images"; to: string } | { t: "export" } | null;
/** งานที่หน้าเลือกแบบสั่งเปิด · n เปลี่ยน = คำสั่งใหม่ · keep = ทำของเดิมที่ค้างอยู่ต่อ */
export type SceneAsk = { n: number; project?: PromoProject; keep?: boolean };

export function SceneEditor({ ask, show, active, canEdit, removed, onShow, onWork }: { ask: SceneAsk; show: boolean; active: boolean; canEdit: boolean; /** งานที่เพิ่งลบ */ removed: string | null; onShow: (v: boolean) => void; onWork: (w: { title: string; dirty: boolean; id: string | null } | null) => void }) {
  const t = useT(), toast = useToast(), nameOf = usePieceName(), rz = useUploadResize("gift_card", { initial: 1600 }), h = useHistory<Draft>();
  const [d, setD] = useState<Draft>(fresh), [saved, setSaved] = useState<Draft>(d), [size, setSize] = useState<SceneSize>("3x4"), [sel, setSel] = useState<string | null>(null), [cat, setCat] = useState("list");
  const [clock] = useState(newClock), [pop, setPop] = useState<Pop>(null), [busy, setBusy] = useState<string | null>(null), [auto, setAuto] = useState(true), [from, setFrom] = useState<"album" | "sticker">("album"), [bad, setBad] = useState<ScenePiece[]>([]), [leave, setLeave] = useState<Draft | null>(null);
  // ตัดพื้น/อัปโหลดใช้เวลา ผู้ใช้อาจแก้อย่างอื่นไปแล้ว → เขียนทับจากค่าล่าสุดเสมอ
  const cur = useRef(d); cur.current = d;
  const put = (p: Partial<Draft>) => { const n = { ...cur.current, ...p }; cur.current = n; setD(n); };
  const set = (p: Partial<Draft>) => { h.record(cur.current); put(p); };
  const setDoc = (p: Partial<SceneDoc>, step = true) => (step ? set : put)({ doc: { ...cur.current.doc, ...p } });
  const pieces = (f: (l: ScenePiece[]) => ScenePiece[], step = true) => setDoc({ pieces: f(cur.current.doc.pieces) }, step);
  const back = (x: Draft | null) => { if (x) put({ ...x, id: cur.current.id }); };
  const hist = { undo: () => back(h.undo(cur.current)), redo: () => back(h.redo(cur.current)), canUndo: h.canUndo(), canRedo: h.canRedo() };
  const undoable = (msg: string, f: (l: ScenePiece[]) => ScenePiece[]) => { const before = cur.current.doc.pieces; pieces(f); toast.undo(msg, () => pieces(() => before)); };

  const dirty = d !== saved && JSON.stringify(d) !== JSON.stringify(saved), list = d.doc.pieces, one = list.find((p) => p.id === sel), i = one ? list.indexOf(one) : -1, full = list.length >= SCENE_MAX, S = SCENE_SIZES[size], sizeName = `${t(S.th, S.en)} ${size.replace("x", ":")}`, photos = list.filter((p) => p.kind === "photo");
  const tpl = motionTemplate(SCENE_KEY), title = d.name.trim() || t(tpl.th, tpl.en);
  useEffect(() => { if (!dirty && !busy) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [dirty, busy]);
  const load = (x: Draft) => { cur.current = x; setD(x); setSaved(x); setSel(null); setPop(null); setCat("list"); h.reset(); clock.set({ t: 0 }); onShow(true); };
  useEffect(() => { if (ask.keep) { onShow(true); return; } const x = ask.project ? ofProject(ask.project) : fresh(); if (dirty) setLeave(x); else load(x); }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onWork(dirty || d.id ? { title, dirty, id: d.id } : null); }, [title, dirty, d.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (removed && cur.current.id === removed) put({ id: null }); }, [removed]); // eslint-disable-line react-hooks/exhaustive-deps

  /** เลือกจากรายการ: ถ้าชิ้นยังไม่โผล่ในวินาทีนี้ ให้ดูตอนครบทุกชิ้น */
  const pick = (id: string) => { setSel(id); const p = cur.current.doc.pieces.find((x) => x.id === id), T = clock.t; if (p && (T < p.t + 0.9 || (cur.current.doc.clouds && (T < 2 || T > sceneStill(cur.current.doc) + 1)))) clock.set({ t: sceneStill(cur.current.doc), playing: false }); };
  const added = (r: { list: ScenePiece[]; id: string } | null) => { if (!r) { toast.info(t(`ใส่ได้สูงสุด ${SCENE_MAX} ชิ้น เป็นรูปกระเป๋าได้ ${SCENE_PHOTOS} รูป`, `Up to ${SCENE_MAX} pieces, ${SCENE_PHOTOS} of them bag photos`)); return null; } pieces(() => r.list); pick(r.id); return r.id; };
  const drop = (id: string) => { const p = cur.current.doc.pieces.find((x) => x.id === id); if (!p) return; if (sel === id) setSel(null); undoable(t(`ลบ "${nameOf(p)}" แล้ว`, `"${nameOf(p)}" deleted`), (l) => l.filter((x) => x.id !== id)); };
  const copy = (id: string) => void added(copyPiece(cur.current.doc.pieces, id));
  const move = (id: string, p: Partial<ScenePos>) => pieces((l) => movePiece(l, id, size, p));
  const menuOf = (id: string): ContextMenuItem[] => { const l = cur.current.doc.pieces, p = l.find((x) => x.id === id), n = l.findIndex((x) => x.id === id); if (!p) return []; return [
    { key: "hide", label: p.hide ? t("โชว์", "Show") : t("ซ่อน", "Hide"), icon: p.hide ? "i:eye" : "i:eye-off", onSelect: () => pieces((x) => patchPiece(x, id, { hide: !p.hide })) },
    { key: "up", label: t("ขึ้นหน้า", "Forward"), icon: "i:chevron-up", disabled: n === l.length - 1, onSelect: () => pieces((x) => orderPiece(x, id, 1)) }, { key: "down", label: t("ไปหลัง", "Backward"), icon: "i:chevron-down", disabled: !n, onSelect: () => pieces((x) => orderPiece(x, id, -1)) },
    { key: "copy", label: t("ทำซ้ำ", "Duplicate"), icon: "i:copy", disabled: l.length >= SCENE_MAX, onSelect: () => copy(id) }, { key: "drop", label: t("ลบ", "Delete"), icon: "i:trash", danger: true, onSelect: () => drop(id) }]; };
  useEditorKeys(hist, (k, e) => {
    if (!one) return false; if (k === "Escape") { setSel(null); return true; } if (!canEdit) return false;
    if (k === "Delete" || k === "Backspace") { drop(one.id); return true; } if (k === "ctrl+d") { copy(one.id); return true; }
    const q = e.shiftKey ? 20 : 4, m = ({ ArrowLeft: [-q, 0], ArrowRight: [q, 0], ArrowUp: [0, -q], ArrowDown: [0, q] } as Record<string, [number, number]>)[k], at = one.at[size]; if (m) { move(one.id, { x: at.x + m[0], y: at.y + m[1] }); return true; } return false;
  }, show && active);

  // ─── รูปกระเป๋า ───
  const cut = async (jobs: { id: string; src: string }[], force = false) => {
    let fail = 0;
    for (let n = 0; n < jobs.length; n++) {
      const { id, src } = jobs[n]; setBusy(t(`กำลังตัดพื้นหลังรูปที่ ${n + 1} จาก ${jobs.length}`, `Removing the background, photo ${n + 1} of ${jobs.length}`));
      try {
        if (!force && (await loadPromoImage(src, 900)).transparent) continue;   // พื้นใสอยู่แล้วไม่ต้องตัดซ้ำ
        const { cutBag } = await import("@/lib/studio-reveal-cut"), key = await uploadPromoFile(await cutBag(r2ImageUrl(src, 1600) ?? ""), "promo-video");
        pieces((l) => l.map((p) => (p.id === id && p.item?.image_key === src ? { ...p, key, item: { ...p.item, cutout_key: key } } : p)), false);
      } catch { fail++; }
    }
    if (fail) toast.error(t(`ตัดพื้นหลังไม่สำเร็จ ${fail} รูป ใช้รูปเดิมไปก่อน กดชิ้นนั้นแล้วกด "ตัดพื้นใหม่" ได้`, `${fail} photo(s) couldn't be cut out. The original is used for now; pick it and press "Cut out again"`));
  };
  const addPhotos = async (items: PromoItem[], to?: string) => {
    const jobs: { id: string; src: string }[] = []; let over = 0;
    if (to && items[0]) { const it = items[0], key = itemKey(it)!; pieces((l) => patchPiece(l, to, { key, item: it, th: it.code || it.name || "รูปกระเป๋า", en: it.code || it.name || "Bag photo" })); jobs.push({ id: to, src: it.image_key! }); }
    else {
      let l = cur.current.doc.pieces, last = "";
      for (const it of items) { const r = addPiece(l, { kind: "photo", key: itemKey(it)!, label: it.code || it.name, item: it }); if (!r) { over++; continue; } l = r.list; last = r.id; jobs.push({ id: r.id, src: it.image_key! }); }
      if (last) { pieces(() => l); pick(last); }
    }
    if (over) toast.info(t(`ใส่รูปได้สูงสุด ${SCENE_PHOTOS} รูป อีก ${over} รูปยังไม่ได้ใช้`, `Up to ${SCENE_PHOTOS} photos fit. ${over} were not used`));
    if (auto && jobs.length) await cut(jobs);
  };
  const addReady = async (items: PromoItem[], to?: string) => { setPop(null); try { await addPhotos(items.filter((x) => itemKey(x)), to); } finally { setBusy(null); } };
  const upload = async (all: File[]) => {
    const room = SCENE_PHOTOS - photoCount(cur.current.doc.pieces); if (room <= 0) { toast.info(t(`ใส่รูปได้สูงสุด ${SCENE_PHOTOS} รูป ลบรูปเดิมก่อน`, `Up to ${SCENE_PHOTOS} photos fit. Delete one first`)); return; }
    const px = await rz.resolve(); if (!px) return; const use = all.slice(0, room), items: PromoItem[] = [];
    try {
      for (let n = 0; n < use.length; n++) {
        setBusy(t(`กำลังอัปโหลดรูปที่ ${n + 1} จาก ${use.length}`, `Uploading photo ${n + 1} of ${use.length}`));
        const f = /png|webp/.test(use[n].type) && use[n].size < 4e6 ? use[n] : (await resizeAndCap(use[n], px, "long")).file;   // PNG/WebP อาจพื้นใสอยู่แล้ว
        items.push({ ...EMPTY_ITEM, name: use[n].name.replace(/\.[^.]+$/, "").slice(0, 120), image_key: await uploadPromoFile(f, "promo-video") });
      }
    } catch (e) { toast.error((e as Error).message); }
    if (all.length > use.length) toast.info(t(`ใช้ ${use.length} รูปแรก`, `Using the first ${use.length} photos`));
    await addReady(items);
  };
  const place = async (key: string, label: string) => { const x = await loadPromoImage(key, 900); if (!x.img) throw new Error("image"); added(addPiece(cur.current.doc.pieces, { kind: "art", key, label, ratio: x.img.naturalWidth / Math.max(1, x.img.naturalHeight) })); };

  const save = async () => {
    const x = cur.current, name = x.name.trim() || t(tpl.th, tpl.en), body: Partial<PromoProject> = { name, items: x.doc.pieces.flatMap((p) => (p.item ? [p.item] : [])), options: { scene: x.doc, music: x.music, sfx: x.sfx }, album_id: x.albumId };
    try {
      const r = x.id ? await updatePromoProject(x.id, body) : await createPromoProject({ ...body, template_key: SCENE_KEY, aspect: "9:16" });
      setSaved({ ...x, id: r.id, name }); put({ id: r.id, ...(cur.current.name === x.name ? { name } : {}) }); toast.success(t("บันทึกงานแล้ว", "Saved"));
    } catch (e) { toast.error((e as Error).message); }
  };
  const confirm = <ConfirmDialog open={!!leave} onClose={() => setLeave(null)} title={t("งานนี้ยังไม่ได้บันทึก", "This work isn't saved")} message={t("ถ้าไปต่อ สิ่งที่แก้ไว้จะหาย", "If you continue, your changes will be lost")} confirmText={t("ไปต่อโดยไม่บันทึก", "Continue without saving")} onConfirm={() => { const x = leave; setLeave(null); if (x) load(x); }} />;
  if (!show) return confirm;

  const H = "text-sm font-semibold text-slate-700", texts = list.filter((p) => p.kind === "text"), shown = active && pop?.t !== "export";
  const cats = [
    { key: "list", icon: "i:stack-2", label: t("ชิ้น", "Pieces"), body: <><SceneList list={list} sel={sel} canEdit={canEdit} onSel={pick} onHide={(id, hide) => pieces((l) => patchPiece(l, id, { hide }))} menuOf={menuOf} />
      {canEdit && <button type="button" className={BTN} onClick={() => undoable(t("กลับเป็นฉากตั้งต้นแล้ว", "Back to the original scene"), () => freshScene().pieces)}><Icon value="i:arrow-back-up" /> {t("กลับเป็นฉากตั้งต้น", "Reset the scene")}</button>}</> },
    ...(canEdit ? [
      { key: "add", icon: "i:plus", label: t("เพิ่มชิ้น", "Add"), body: <><Choice use="one" fill value={from} onChange={setFrom} options={[{ key: "album", label: "Element", label_en: "Elements" }, { key: "sticker", label: "สติกเกอร์", label_en: "Stickers" }]} />{from === "album" ? <AlbumPieces disabled={full} onAdd={place} /> : <StickerPanel swatches={[]} disabled={full} onAdd={place} />}</> },
      { key: "photo", icon: "i:photo", label: t("กระเป๋า", "Bags"), body: <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2"><h3 className={H}>{t("รูปกระเป๋า", "Bags")}</h3><span className="text-[12px] text-slate-500">{t(`${photos.length} จาก ${SCENE_PHOTOS} รูป`, `${photos.length} of ${SCENE_PHOTOS}`)}</span></div>
        <label className="flex items-center gap-1.5 text-[13px] text-slate-600"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {t("ตัดพื้นหลังให้อัตโนมัติ", "Remove backgrounds automatically")}</label>
        <ImageDropBox rz={rz} busy={!!busy} onFiles={(f) => void upload(f)} title={busy ?? t("โยนรูปกระเป๋ามาได้เลย ระบบตัดพื้นและวางหน้าแพะให้", "Drop bag photos here. They are cut out and placed in front of the goat")}
          extra={<><button type="button" className={BTN} disabled={!!busy} onClick={() => setPop({ t: "sku" })}><Icon name="package" /> {t("เลือกจากรหัสสินค้า", "Pick products")}</button><button type="button" className={BTN} disabled={!!busy} onClick={() => setPop({ t: "lib" })}><Icon name="photo" /> {t("จากคลังรูป", "From the library")}</button></>} />
        {photos.length > 0 && <div className="grid grid-cols-3 gap-2">{photos.map((p) => <button key={p.id} type="button" aria-pressed={sel === p.id} onClick={() => pick(p.id)} className={`overflow-hidden rounded-lg border text-[12px] ${sel === p.id ? "border-violet-600 ring-1 ring-violet-600" : "border-slate-200"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r2ImageUrl(p.key, 240) ?? ""} alt="" className="h-20 w-full bg-slate-50 object-contain" /><span className="block truncate px-1 py-0.5 text-slate-600">{nameOf(p)}</span></button>)}</div>}
      </section> },
      { key: "word", icon: "i:typography", label: t("คำ", "Words"), body: <section className="space-y-2">
        <h3 className={H}>{t("คำบนภาพ", "Words")}</h3>
        <div>{texts.map((p) => <WordLine key={p.id} name={t(p.th, p.en)} value={p.text ?? ""} multi={false} on={sel === p.id} onFocus={() => { if (sel !== p.id) pick(p.id); }} onChange={(text) => pieces((l) => patchPiece(l, p.id, { text }))} />)}</div>
        <button type="button" className={BTN} disabled={full} onClick={() => added(addPiece(cur.current.doc.pieces, { kind: "text", text: t("คำใหม่", "New words") }))}><Icon value="i:plus" /> {t("เพิ่มคำ", "Add words")}</button>
        {texts.some((p) => p.id === TEXT_TOP || p.id === TEXT_LOW) && <WordBank texts={BANK.filter((b) => texts.some((p) => p.id === b.id))} canEdit={canEdit} onApply={(w, name) => undoable(t(`ใส่คำ "${name}" แล้ว`, `"${name}" applied`), (l) => l.map((p) => (p.id in w ? { ...p, text: (w[p.id] ?? "").replace(/\s*\n\s*/g, " ").slice(0, 80) } : p)))} />}
      </section> }] : []),
  ];
  const shot = one?.item;
  const right = one && canEdit ? { key: one.id, title: nameOf(one), onClear: () => setSel(null), body: <ScenePieceSettings key={one.id} p={one} at={one.at[size]} size={sizeName} doc={d.doc} first={i === 0} last={i === list.length - 1} full={full} busy={!!busy} onPatch={(p) => pieces((l) => patchPiece(l, one.id, p))} onMove={(p) => move(one.id, p)} onOrder={(k) => pieces((l) => orderPiece(l, one.id, k))} onCopy={() => copy(one.id)} onDelete={() => drop(one.id)}
      photo={{ onSku: () => setPop({ t: "sku", to: one.id }), onLib: () => setPop({ t: "lib", to: one.id }), ...(shot?.sku_id ? { onImages: () => setPop({ t: "images", to: one.id }) } : {}), ...(shot?.cutout_key && shot.image_key ? { onOriginal: () => undoable(t("กลับไปใช้รูปเดิมแล้ว", "Using the original photo"), (l) => patchPiece(l, one.id, { key: shot.image_key!, item: { ...shot, cutout_key: null } })) } : shot?.image_key ? { onCut: () => void cut([{ id: one.id, src: shot.image_key! }], true).finally(() => setBusy(null)) } : {}) }} /> }
    : { key: "job", title: t("ชื่องานและฉาก", "Name and scene"), body: <>
      <label className="block text-[13px] text-slate-600">{t("ชื่องาน", "Name")}<input value={d.name} disabled={!canEdit} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder={t("ตั้งชื่องาน", "Name this work")} className={`${IN} mt-1`} /></label>
      {canEdit && <section className="space-y-3 text-[13px] text-slate-600"><h3 className={H}>{t("ฉาก", "Scene")}</h3>
        <ToggleSwitch on={d.doc.clouds} onChange={(clouds) => setDoc({ clouds })} label={t("เมฆแหวกเปิดฉาก", "Clouds part at the start")} />
        {d.doc.clouds && <ToggleSwitch on={d.doc.close} onChange={(close) => set({ doc: cleanScene({ ...cur.current.doc, close }) })} label={t("เมฆปิดตอนจบ เล่นวนไม่สะดุด", "Clouds close at the end for a smooth loop")} />}
        <ToggleSwitch on={d.doc.petals} onChange={(petals) => setDoc({ petals })} label={t("กลีบดอกไม้ร่วง", "Falling petals")} />
        <RangeInput label={t("ความยาว", "Length")} ariaLabel={t("ความยาว", "Length")} unit={t("วิ", "s")} min={SCENE_SECONDS[0]} max={SCENE_SECONDS[1]} hardMin={SCENE_SECONDS[0]} hardMax={SCENE_SECONDS[1]} step={0.5} value={d.doc.seconds} defaultValue={7} onChange={(seconds) => set({ doc: cleanScene({ ...cur.current.doc, seconds }) })} />
      </section>}</> };
  return (
    <div>
      <EditorShell title={t(tpl.th, tpl.en)} onBack={() => onShow(false)} hist={canEdit ? hist : null} cats={cats} cat={cat} onCat={setCat} right={right}
        badge={canEdit && active ? <SaveButton onSave={save} disabled={!!busy || (!dirty && !!d.id)} variant="subtle" /> : undefined}
        stage={<><SceneStage doc={d.doc} size={size} sel={sel} onSel={setSel} onMove={(id, p) => move(id, p)} canEdit={canEdit} active={shown} clock={clock} onBad={setBad} />
          {bad.length > 0 && <p className="bg-rose-50 px-3 py-1 text-[12px] text-rose-700">{t(`โหลดรูปไม่ได้: ${bad.map(nameOf).join(", ")}`, `Couldn't load: ${bad.map(nameOf).join(", ")}`)}</p>}<PlayBar clock={clock} doc={d.doc} /></>}
        strip={<div className="space-y-2 border-t border-slate-200 px-3 py-2"><Choice use="one" value={size} onChange={setSize} options={(Object.keys(SCENE_SIZES) as SceneSize[]).map((k) => ({ key: k, label: `${SCENE_SIZES[k].th} ${k.replace("x", ":")}`, label_en: `${SCENE_SIZES[k].en} ${k.replace("x", ":")}` }))} />
          <SoundRow clock={clock} doc={d.doc} music={d.music} sfx={d.sfx} onMusic={(music) => set({ music })} onSfx={(sfx) => set({ sfx })} canEdit={canEdit} active={shown} /></div>}
        foot={<div className="flex justify-end"><button type="button" disabled={!!busy} onClick={() => setPop({ t: "export" })} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon name="download" /> {t("ทำไฟล์", "Make the files")}</button></div>} />
      {pop?.t === "sku" && <SkuMultiPickerModal open onClose={() => setPop(null)} title={t("เลือกกระเป๋าจากรหัสสินค้า", "Pick bags by product")} onConfirm={(l) => { const ok = l.filter((s) => s.image_key); if (ok.length < l.length) toast.warning(t(`${l.length - ok.length} สินค้ายังไม่มีรูป`, `${l.length - ok.length} product(s) have no photo`)); void addReady(ok.map((s) => ({ ...EMPTY_ITEM, sku_id: s.id, code: s.code, name: s.name, color: s.color ?? null, image_key: s.image_key ?? null })), pop.to); }} />}
      {pop?.t === "lib" && <AssetPicker open multiple={!pop.to} typeFilter="image" title={t("เลือกรูปกระเป๋า", "Pick bag photos")} favoriteKey="studio-template" onClose={() => setPop(null)} onSelect={(a) => void addReady(a.flatMap((x) => (x.r2_key ? [{ ...EMPTY_ITEM, name: x.title ?? x.file_name ?? "", image_key: x.r2_key }] : [])), pop.to)} />}
      {pop?.t === "images" && one?.item && <ERPModal open onClose={() => setPop(null)} size="lg" title={one.item.code || one.item.name}><ItemImagePicker skuId={one.item.sku_id} code={one.item.code} current={one.item.image_key} canEdit={canEdit} onPick={(key) => void addReady([{ ...one.item!, image_key: key, cutout_key: null }], one.id)} /></ERPModal>}
      {pop?.t === "export" && <SceneExport name={title} doc={d.doc} music={d.music} sfx={d.sfx} albumId={d.albumId} onAlbum={(albumId) => set({ albumId })} onClose={() => setPop(null)} />}
      {confirm}
    </div>
  );
}
