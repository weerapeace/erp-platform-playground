"use client";

/** 🎞 ใช้เทมเพลตอัลบั้ม: แถบยาวต่อแผ่น → โยนรูปทั้งชุด (ตัดพื้นให้เอง) → สลับ/ปรับเบลอ → คำ → สี → ส่งไป Photoshop */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { AssetPicker } from "@/components/asset-picker";
import { SkuPicker } from "@/components/pickers";
import { RangeInput } from "@/components/range-input";
import { ImageDropBox, resizeAndCap, useUploadResize } from "@/components/upload-resize";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { StudioListRow } from "@/lib/creative-studio";
import { addPage, changePage, copyPage, dropTargets, movePage, removePage, slotsOf, swapPhotos, type Album } from "@/lib/studio-album";
import { ALBUM_MAX, ALBUM_MIN, headPage as coverOf, isSharedText, photoId, psdDownloadHref, wordId, type JobPhoto, type PreviewDoc, type PsdJob, type PsdTemplate, type TplText } from "@/lib/studio-psd-templates";
import type { StudioTheme } from "@/lib/studio-themes";
import type { Legibility } from "@/lib/studio-legibility";
import { studioWrite } from "../use-studio";
import { AlbumStrip } from "./album-strip";
import { EditorShell } from "./editor-shell";
import { useEditorDraft, useEditorKeys } from "./use-editor-draft";
import { LetteringSection } from "./lettering-section";
import { lookOf, rectFor } from "./size-look";
import { adjustFor, BTN, ColorPick, DetailHead, JobFields, ThemePick, WORD_LINES, WordLine, newDraft, useDraftTheme, type Draft } from "./detail-parts";
import { cutOut, hasAlpha } from "./cut-photo";
import { bakePhotos, useFxArt } from "./fx-art";
import { FxSection } from "./fx-section";
import { loadDoc } from "./template-preview";
import type { SizeRequests } from "./use-size-requests";
import { SizeAskFrames } from "./size-ask";
import type { TplCan } from "./use-ps-templates";
import { WordBank } from "./word-bank";

const AlbumPost = dynamic(() => import("./album-post").then((m) => m.AlbumPost), { ssr: false });
const TOOL = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";

export function AlbumDetail({ tpl, draft, onDraft, bar, can, asks, projects, themes, onBack, onSent, onLesson, onEdit, onApprove, onUnpublish, onDelete }: {
  tpl: PsdTemplate; draft: Draft; onDraft: (d: Draft) => void; /** เมนูดราฟต์ย่อย */ bar: ReactNode; can: TplCan; /** คำขอขนาดเพิ่ม */ asks?: SizeRequests; projects: StudioListRow[]; themes: StudioTheme[];
  onBack: () => void; onSent: () => void; onLesson: () => void; onEdit: () => void; onApprove: () => void; onUnpublish: () => void; onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  const rz = useUploadResize("gift_card", { initial: 2400 });
  const strip = useRef<HTMLCanvasElement>(null);
  // แถบอัลบั้มสูงเท่าที่ช่องกลางมี (เหลือที่ให้แถวเลือกขนาดกับข้อความใต้ภาพ)
  const [area, setArea] = useState<HTMLDivElement | null>(null), [tall, setTall] = useState(260);
  useEffect(() => { const e = area; if (!e) return; const ro = new ResizeObserver(() => setTall(Math.round(Math.max(140, Math.min(640, e.clientHeight - 130)) / 20) * 20)); ro.observe(e); return () => ro.disconnect(); }, [area]);
  const size = tpl.sizes.find((s) => s.key === draft.size_key) ?? tpl.sizes[0], types = useMemo(() => size?.pages ?? [], [size]);
  const pages = draft.pages;
  const [activeUid, setActive] = useState(pages[0]?.uid ?? "");
  const [slot, setSlot] = useState<string | null>(null), [tapped, setTapped] = useState(false), [cat, setCat] = useState("photo");
  const [swap, setSwap] = useState(false);
  const [pick, setPick] = useState<"add" | "change" | null>(null);
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [lib, setLib] = useState(false);
  const [post, setPost] = useState(false);
  const [blurs, setBlurs] = useState<Record<string, number>>({});
  const drag = useRef<string | null>(null);

  const { cur, set, hist } = useEditorDraft(draft, onDraft);
  useEditorKeys(hist, (k) => { if (k !== "Escape" || !slot) return false; setSlot(null); setTapped(false); return true; });
  const album = (): Album => ({ pages: cur.current.pages, photos: cur.current.photos, words: cur.current.words });
  const th = useDraftTheme(themes, draft), { theme, themeWords } = th;
  const active = pages.find((p) => p.uid === activeUid) ?? pages[0], at = pages.findIndex((p) => p.uid === active?.uid), type = types.find((x) => x.key === active?.page);
  const slots = slotsOf(pages, types), empty = slots.filter((s) => !draft.photos[s.id]), sel = slot && slots.some((s) => s.id === slot) ? slot : null, photo = sel ? draft.photos[sel] : undefined;
  const slotName = (id: string) => { const [u, n] = id.split(":"), i = pages.findIndex((p) => p.uid === u), sl = types.find((x) => x.key === pages[i]?.page)?.slots.find((s) => s.n === n); return t(`แผ่น ${i + 1} ${sl?.th ?? ""}`, `Page ${i + 1} ${sl?.en ?? ""}`); };
  const baseBlur = (id: string) => { const [u, n] = id.split(":"); return blurs[`${pages.find((p) => p.uid === u)?.page}:${n}`] ?? 0; };

  // รูปที่แต่งไว้ (แผงแต่งรูปกลาง) อบสดให้แถบตัวอย่างใช้ · ช่องไดคัตเผื่อขอบให้เงา/เส้นขอบ
  const padded = (id: string) => { const [u, n] = id.split(":"); return `${pages.find((p) => p.uid === u)?.page}:${n}` in blurs; }, [plain, setPlain] = useState<string | null>(null);
  const baked = useFxArt(Object.entries(draft.photos).map(([id, p]) => ({ id, key: p.key, look: p.look, pad: padded(id) })));
  const artUrls = useMemo(() => Object.fromEntries(Object.entries(baked).flatMap(([id, a]) => (id === plain ? [] : [[id, a.url]]))), [baked, plain]);

  // ค่าเบลอตั้งต้นของแต่ละช่อง (มากับไฟล์ตัวอย่าง) → ให้แถบเลื่อนเริ่มตรงกับภาพที่เห็น
  useEffect(() => {
    let on = true;
    if (!size) return;
    void Promise.all(types.filter((x) => x.preview_key).map(async (x) => { const d: PreviewDoc | null = await loadDoc(tpl.id, { key: size.key, preview_key: x.preview_key }, x.key).catch(() => null); return (d?.layers ?? []).flatMap((l) => (l.t === "photo" && l.cut != null ? [[`${x.key}:${l.slot}`, l.cut] as const] : [])); }))
      .then((r) => { if (on) setBlurs(Object.fromEntries(r.flat())); });
    return () => { on = false; };
  }, [tpl.id, size, types]);

  // ตัวหนังสือแต่งแทนหัวเรื่องหน้าปก (แผ่นแรกที่มีหัวเรื่อง) · แผ่นอื่นใช้คำเดิม
  const coverUid = coverOf(pages, types), coverType = types.find((x) => x.key === pages.find((p) => p.uid === coverUid)?.page);
  const [coverDoc, setCoverDoc] = useState<PreviewDoc | null>(null), [look, setLook] = useState<Legibility | null>(null);
  const coverOn = !!draft.lettering;
  useEffect(() => {
    let on = true; setCoverDoc(null);
    if (coverOn && size && coverType?.preview_key) loadDoc(tpl.id, { key: size.key, preview_key: coverType.preview_key }, coverType.key).then((d) => { if (on) setCoverDoc(d); }, () => {});
    return () => { on = false; };
  }, [tpl.id, size, coverType, coverOn]);
  const coverRect = size ? rectFor(coverDoc, draft.lettering, size.key) : null;
  const cover = coverUid && coverRect && draft.lettering && size ? { uid: coverUid, src: lookOf(draft.lettering, coverRect, size.key).src, rect: coverRect, edge: adjustFor(draft.lettering, size.key).edge } : null;

  const choose = (id: string) => { setSlot(id); setActive(id.split(":")[0]); };
  const pickPage = (uid: string) => { setActive(uid); setPick(null); if (!sel?.startsWith(`${uid}:`)) setSlot(slots.find((s) => s.uid === uid && !draft.photos[s.id])?.id ?? slots.find((s) => s.uid === uid)?.id ?? null); };
  const undoable = (msg: string, next: Album, focus?: string) => { const before = album(); set(next); if (focus) setActive(focus); toast.undo(msg, () => set(before)); };
  const patchPhoto = (id: string, p: Partial<JobPhoto>) => { const old = cur.current.photos[id]; if (old) set({ photos: { ...cur.current.photos, [id]: { ...old, ...p } } }); };
  const put = (add: Record<string, JobPhoto>) => {
    const photos = { ...cur.current.photos };
    for (const [id, p] of Object.entries(add)) photos[id] = { ...(photos[id]?.blur !== undefined ? { blur: photos[id].blur } : {}), ...p };
    set({ photos });
    const nx = slotsOf(cur.current.pages, types).find((s) => !photos[s.id]);
    if (nx) choose(nx.id);
  };
  const cutMany = async (ids: string[]) => {
    let fail = 0;
    for (let i = 0; i < ids.length; i++) {
      const p = cur.current.photos[ids[i]];
      if (!p || p.raw) continue;
      setBusy(t(`กำลังตัดพื้นหลังรูปที่ ${i + 1} จาก ${ids.length}`, `Removing the background, photo ${i + 1} of ${ids.length}`));
      try {
        const key = await cutOut(p.key, p.label, t("บันทึกรูปที่ตัดไม่สำเร็จ", "Couldn't save the cut-out"));
        // ระหว่างรอผู้ใช้อาจสลับช่อง → หารูปเดิมจากคีย์ ไม่ใช่จากเลขช่อง
        for (const [id, x] of Object.entries(cur.current.photos)) if (x.key === p.key && !x.raw) patchPhoto(id, { key, raw: p.key });
      } catch { fail++; }
    }
    if (fail) toast.error(t(`ตัดพื้นหลังไม่สำเร็จ ${fail} รูป ใช้รูปเดิมไปก่อน กดตัดใหม่ได้`, `${fail} photo(s) couldn't be cut out. The original is used for now; you can try again`));
  };
  const addKeys = async (list: { key: string; label: string; clear?: boolean }[]) => {
    const to = dropTargets(slotsOf(cur.current.pages, types), cur.current.photos, sel, list.length), add: Record<string, JobPhoto> = {};
    to.forEach((id, i) => { add[id] = { key: list[i].key, label: list[i].label }; });
    if (!to.length) { toast.info(t("ทุกช่องมีรูปแล้ว เลือกช่องที่จะเปลี่ยน แล้วโยนทีละรูป", "Every slot has a photo. Select the one to replace and drop a single photo")); return; }
    put(add);
    if (list.length > to.length) toast.info(t(`รูปเกินมา ${list.length - to.length} รูป ยังไม่ได้ใช้ เพิ่มแผ่นแล้วโยนใหม่ได้`, `${list.length - to.length} extra photo(s) were not used. Add a page and drop them again`));
    if (auto) await cutMany(to.filter((_, i) => !list[i].clear));
  };
  const upload = async (files: File[]) => {
    const d = await rz.resolve();
    if (!d) return;
    const room = dropTargets(slots, draft.photos, sel, files.length).length, list: { key: string; label: string; clear: boolean }[] = [];
    try {
      for (let i = 0; i < Math.min(files.length, Math.max(1, room)); i++) {
        setBusy(t(`กำลังอัปโหลดรูปที่ ${i + 1} จาก ${files.length}`, `Uploading photo ${i + 1} of ${files.length}`));
        const clear = await hasAlpha(files[i]), file = clear && files[i].size < 4e6 ? files[i] : (await resizeAndCap(files[i], d, "long")).file, fd = new FormData();
        fd.append("file", file); fd.append("title", files[i].name); fd.append("tags", "Creative Studio");
        const res = await apiFetch("/api/assets", { method: "POST", body: fd }), j = await res.json().catch(() => ({}));
        if (!res.ok || j.error || !j.data?.r2_key) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
        list.push({ key: j.data.r2_key as string, label: files[i].name, clear });
      }
    } catch (e) { toast.error((e as Error).message); }
    try { if (list.length) await addKeys(list); } finally { setBusy(null); }
  };
  const fromLibrary = async (list: { key: string; label: string }[]) => { try { await addKeys(list); } finally { setBusy(null); } };
  const tapSlot = (id: string) => {
    if (swap && sel && sel !== id) { undoable(t("สลับรูปแล้ว", "Photos swapped"), { ...album(), photos: swapPhotos(cur.current.photos, sel, id) }); setSwap(false); choose(id); return; }
    choose(id); setTapped(true); setCat("photo");
  };

  const send = async () => {
    if (empty.length) { toast.warning(t(`ยังขาดรูป ${empty.length} ช่อง: ${empty.slice(0, 3).map((s) => slotName(s.id)).join(", ")}`, `${empty.length} photo(s) missing: ${empty.slice(0, 3).map((s) => slotName(s.id)).join(", ")}`)); choose(empty[0].id); return; }
    const dl = coverUid ? draft.lettering : null;
    if (dl && !coverRect) { toast.error(t("หาตำแหน่งหัวเรื่องหน้าปกไม่ได้ ลองใหม่ หรือเอาตัวหนังสือแต่งออก", "Couldn't find the cover headline position. Try again, or remove the lettering")); return; }
    setBusy("send");
    const failed = t("เก็บรูปที่แต่งไม่สำเร็จ ลองส่งใหม่", "Couldn't save the styled pictures. Please send again");
    let photos: Record<string, JobPhoto>;
    try { photos = await bakePhotos(draft.photos, padded, failed); } catch (e) { setBusy(null); toast.error(e instanceof Error && e.message !== "image" ? e.message : failed); return; }
    const body = { lettering: dl && coverRect ? { id: dl.id, adjust: adjustFor(dl, size.key), rect: coverRect } : null, template_id: tpl.id, size_key: size.key, title: draft.title, project_id: draft.project_id || null, pages, photos, words: draft.words, color: draft.color, brand_theme_id: th.brandTheme?.id ?? null, festival_id: th.festival?.id ?? null };
    try {
      if (draft.jobId) { await studioWrite(`/api/studio/psd-jobs/${draft.jobId}`, "PATCH", { action: "edit", ...body }); toast.success(t("แก้งานแล้ว รออยู่ในคิว Photoshop", "Job updated and waiting for Photoshop")); }
      else {
        const j = await studioWrite<{ data: PsdJob }>("/api/studio/psd-jobs", "POST", body);
        toast.undo(t("ส่งแล้ว เปิดแผง ISG Studio ใน Photoshop แล้วกด \"ใส่รูปให้\"", "Sent. Open the ISG Studio panel in Photoshop and press \"ใส่รูปให้\""), async () => { await studioWrite(`/api/studio/psd-jobs/${j.data.id}`, "PATCH", { action: "cancel" }); onSent(); });
      }
      set({ jobId: null }); onSent();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  if (!size || !types.length || !active || !type) return <div className="p-4"><button type="button" className={BTN} onClick={onBack}><Icon name="arrow-left" /> {t("เทมเพลต", "Templates")}</button><p className="pt-3 text-sm text-slate-500">{t("อัลบั้มนี้ยังไม่มีแบบแผ่น", "This album has no page designs yet")}</p></div>;
  const texts = type.texts, own = texts.filter((x) => !isSharedText(x.id)), shared = [...new Map(pages.flatMap((p) => types.find((x) => x.key === p.page)?.texts ?? []).filter((x) => isSharedText(x.id)).map((x) => [x.id, x])).values()];
  const setWords = (uid: string, list: TplText[], vals: Record<string, string>) => { const words = { ...cur.current.words }; for (const x of list) { const v = vals[x.id]; if (v === undefined) continue; const k = wordId(uid, x.id); if (!v.trim() || v === x.text) delete words[k]; else words[k] = v; } return words; };
  const field = (x: TplText) => {
    const v = draft.words[wordId(active.uid, x.id)] ?? x.text, on = (val: string) => set({ words: setWords(active.uid, [x], { [x.id]: val }) });
    return <WordLine key={wordId(active.uid, x.id)} name={t(x.label.replace(" (ทุกแผ่น)", ""), x.label_en || x.label)} value={v} multi={x.text.includes("\n")} onChange={on} />;
  };
  const headPage = pages.find((p) => types.find((x) => x.key === p.page)?.texts.some((x) => /หัวเรื่อง/.test(x.id))), headTexts = types.find((x) => x.key === headPage?.page)?.texts ?? [];
  // คลังคำลงหน้าปก + ช่องที่ใช้ร่วมกันทุกแผ่น (มุมบน แถบล่าง)
  const bankTexts = [...headTexts, ...types.flatMap((x) => x.texts).filter((x, i, a) => isSharedText(x.id) && !headTexts.some((h) => h.id === x.id) && a.findIndex((y) => y.id === x.id) === i)];

  const slotBody = sel && <div className="space-y-2 ">
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
              {photo && <>
                <button type="button" className={TOOL} disabled={!!busy} onClick={() => { if (photo.raw) { const { raw, ...rest } = photo; set({ photos: { ...cur.current.photos, [sel]: { ...rest, key: raw } } }); } else void cutMany([sel]).finally(() => setBusy(null)); }}><Icon name="scissors" /> {photo.raw ? t("ใช้รูปก่อนตัดพื้น", "Use the uncut photo") : t("ตัดพื้นหลัง", "Remove background")}</button>
                <button type="button" aria-pressed={swap} className={`${TOOL} ${swap ? "border-violet-500 bg-violet-50 text-violet-700" : ""}`} onClick={() => setSwap((v) => !v)}>{swap ? t("กดช่องที่จะสลับด้วย", "Now tap the other slot") : t("สลับกับช่องอื่น", "Swap with another slot")}</button>
                <button type="button" className={`${TOOL} text-rose-600`} onClick={() => { const photos = { ...cur.current.photos }; delete photos[sel]; undoable(t("เอารูปออกแล้ว", "Photo removed"), { ...album(), photos }); }}><Icon name="x" /> {t("เอารูปออก", "Remove photo")}</button>
              </>}
            </div>
            {photo ? <div className="grid grid-cols-1 gap-3">
              <RangeInput label={t("เบลอเคลื่อนไหว", "Motion blur")} ariaLabel={t("เบลอเคลื่อนไหว", "Motion blur")} value={photo.blur ?? baseBlur(sel)} defaultValue={baseBlur(sel)} min={0} max={100} hardMin={0} hardMax={100} unit="%" onChange={(v) => patchPhoto(sel, { blur: v })} />
              <RangeInput label={t("ขนาดคน", "Person size")} ariaLabel={t("ขนาดคน", "Person size")} value={photo.zoom ?? 100} defaultValue={100} min={50} max={120} hardMin={50} hardMax={120} unit="%" onChange={(v) => patchPhoto(sel, { zoom: v })} />
              <FxSection id={sel} src={photo.key} label={photo.label} look={photo.look} onLook={(look) => patchPhoto(sel, { look })} hist={{ undo: hist.undo, canUndo: hist.canUndo }} onCompare={(on) => setPlain(on ? sel : null)} allLabel={t("ใช้การแต่งนี้กับทุกรูปในอัลบั้ม", "Use this look on every photo in the album")} onEdited={(key) => patchPhoto(sel, { key })}
                onAll={Object.keys(draft.photos).length > 1 ? (look) => undoable(t("แต่งเหมือนกันทุกรูปแล้ว", "Same look on every photo"), { ...album(), photos: Object.fromEntries(Object.entries(cur.current.photos).map(([k, p]) => [k, { ...p, look }])) }) : undefined} />
            </div> : <SkuPicker value={null} placeholder={t("หรือใช้รูปสินค้า: ค้นรหัส SKU", "Or use a product photo: search SKU")} onChange={(v) => { if (!v) return; if (!v.image_key) { toast.error(t(`${v.code} ยังไม่มีรูป`, `${v.code} has no photo yet`)); return; } void fromLibrary([{ key: v.image_key, label: v.code }]); }} />}
          </div>;
  return (
    <>
      <EditorShell badge={bar} title={t(tpl.name, tpl.name_en || tpl.name)} onBack={onBack} hist={can.edit ? hist : null} cat={cat} onCat={setCat}
        cats={can.edit ? [
          { key: "photo", icon: "i:photo", label: t("รูป", "Photos"), body: <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("ใส่รูปทั้งชุด", "Add all the photos")}</h3>
            <span className="text-[12px] text-slate-500">{empty.length ? t(`ใส่แล้ว ${slots.length - empty.length} จาก ${slots.length} รูป`, `${slots.length - empty.length} of ${slots.length} added`) : t("ครบทุกช่องแล้ว", "Every slot is filled")}</span>
            <label className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-slate-600"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {t("ตัดพื้นหลังให้อัตโนมัติ", "Remove backgrounds automatically")}</label></div>
          <ImageDropBox rz={rz} busy={!!busy} onFiles={(f) => void upload(f)} title={busy && busy !== "send" ? busy : t("โยนรูปทั้งชุดมาทีเดียว ระบบเรียงลงช่องว่างให้", "Drop all the photos at once. They fill the empty slots in order")}
            extra={<button type="button" className={BTN} disabled={!!busy} onClick={() => setLib(true)}><Icon name="library" /> {t("จากคลังรูป", "From the library")}</button>} />
          <div className="flex flex-wrap gap-3 pb-1">
            {pages.map((p, i) => (
              <div key={p.uid} className="shrink-0">
                <div className={`pb-0.5 text-[11px] ${p.uid === active.uid ? "font-medium text-violet-700" : "text-slate-500"}`}>{t(`แผ่น ${i + 1}`, `Page ${i + 1}`)}</div>
                <div className="flex gap-1">
                  {slots.filter((s) => s.uid === p.uid).map((s) => {
                    const ph = draft.photos[s.id];
                    return (
                      <button key={s.id} type="button" draggable={!!ph} aria-pressed={sel === s.id} title={slotName(s.id)} aria-label={`${slotName(s.id)}${ph ? "" : t(" ยังไม่มีรูป", " empty")}`} onClick={() => tapSlot(s.id)}
                        onDragStart={(e) => { drag.current = s.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.id); }} onDragOver={(e) => { if (drag.current) e.preventDefault(); }} onDragEnd={() => { drag.current = null; }}
                        onDrop={(e) => { const from = drag.current; drag.current = null; if (!from || from === s.id) return; e.preventDefault(); e.stopPropagation(); undoable(t("สลับรูปแล้ว", "Photos swapped"), { ...album(), photos: swapPhotos(cur.current.photos, from, s.id) }); choose(s.id); }}
                        className={`flex h-16 w-12 items-center justify-center overflow-hidden rounded border text-[12px] ${sel === s.id ? "border-violet-600 ring-1 ring-violet-600" : swap ? "border-dashed border-violet-400" : ph ? "border-slate-200" : "border-dashed border-slate-300 text-slate-400"} ${ph ? "bg-slate-100" : "bg-white"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {ph ? <img src={r2ImageUrl(ph.key, 160) ?? ""} alt="" draggable={false} className="h-full w-full object-contain" /> : s.n}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-slate-500">{t("รูปที่เห็นทั้งหัวและไม่โดนตัดขอบบน จะออกมาสวยที่สุด", "Photos that show the whole head, not cropped at the top, look best")}</p>
        </section> },
          { key: "page", icon: "i:layout-cards", label: t("แผ่น", "Pages"), body: <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[13px] font-medium text-slate-700">{t(`แผ่น ${at + 1}: ${type.label}`, `Page ${at + 1}: ${type.label_en || type.label}`)}</span>
            <button type="button" className={TOOL} disabled={at === 0} aria-label={t("เลื่อนแผ่นไปซ้าย", "Move page left")} title={t("เลื่อนแผ่นไปซ้าย", "Move page left")} onClick={() => set(movePage(album(), active.uid, -1))}><Icon name="chevron-left" /></button>
            <button type="button" className={TOOL} disabled={at === pages.length - 1} aria-label={t("เลื่อนแผ่นไปขวา", "Move page right")} title={t("เลื่อนแผ่นไปขวา", "Move page right")} onClick={() => set(movePage(album(), active.uid, 1))}><Icon name="chevron-right" /></button>
            <button type="button" className={TOOL} aria-expanded={pick === "change"} onClick={() => setPick((v) => (v === "change" ? null : "change"))}>{t("เปลี่ยนแบบ", "Change design")}</button>
            <button type="button" className={TOOL} disabled={pages.length >= ALBUM_MAX} onClick={() => { const n = copyPage(album(), active.uid); undoable(t("ทำซ้ำแผ่นแล้ว", "Page duplicated"), { pages: n.pages, photos: n.photos, words: n.words }, n.uid); }}>{t("ทำซ้ำ", "Duplicate")}</button>
            <button type="button" className={`${TOOL} text-rose-600`} disabled={pages.length <= ALBUM_MIN} title={pages.length <= ALBUM_MIN ? t(`อัลบั้มต้องมีอย่างน้อย ${ALBUM_MIN} แผ่น`, `An album needs at least ${ALBUM_MIN} pages`) : undefined} onClick={() => undoable(t("ลบแผ่นแล้ว", "Page removed"), removePage(album(), active.uid), pages[at === 0 ? 1 : at - 1].uid)}><Icon name="trash" /> {t("ลบแผ่น", "Remove")}</button>
            <button type="button" className={`${TOOL} ml-auto border-violet-300 text-violet-700`} disabled={pages.length >= ALBUM_MAX} aria-expanded={pick === "add"} onClick={() => setPick((v) => (v === "add" ? null : "add"))}><Icon name="plus" /> {t(`เพิ่มแผ่น (${pages.length}/${ALBUM_MAX})`, `Add page (${pages.length}/${ALBUM_MAX})`)}</button>
          </div>
          {pick && <div className="flex gap-2 overflow-x-auto rounded-lg border border-violet-200 bg-violet-50/50 p-2">
            {types.map((x) => (
              <button key={x.key} type="button" className="w-24 shrink-0 rounded-lg border border-slate-200 bg-white p-1 text-left hover:border-violet-500" onClick={() => {
                if (pick === "add") { const n = addPage(album(), x.key, active.uid); undoable(t("เพิ่มแผ่นแล้ว", "Page added"), { pages: n.pages, photos: n.photos, words: n.words }, n.uid); setSlot(photoId(n.uid, "1")); }
                else undoable(t("เปลี่ยนแบบแผ่นแล้ว", "Page design changed"), changePage(album(), active.uid, x));
                setPick(null);
              }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r2ImageUrl(x.cover_key, 240) ?? ""} alt="" className="w-full rounded" />
                <span className="block pt-1 text-[12px] text-slate-700">{t(x.label, x.label_en || x.label)}</span><span className="block text-[11px] text-slate-500">{t(`${x.slots.length} รูป`, `${x.slots.length} photo(s)`)}</span>
              </button>
            ))}
          </div>}
        </section> },
          { key: "word", icon: "i:typography", label: t("คำ", "Words"), body: <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("คำบนภาพ", "Words")}</h3>
            {Object.keys(draft.words).length > 0 && <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700" onClick={() => undoable(t("กลับไปใช้คำของแบบแล้ว", "Back to the original words"), { ...album(), words: {} })}>{t("ใช้คำของแบบ", "Use the original words")}</button>}</div>
          {own.length > 0 && <><div className="text-[12px] font-medium text-slate-600">{t(`คำในแผ่น ${at + 1}`, `Words on page ${at + 1}`)}</div><div className={WORD_LINES}>{own.map(field)}</div></>}
          {shared.length > 0 && <><div className="text-[12px] font-medium text-slate-600">{t("คำที่ใช้ทุกแผ่น", "Words on every page")}</div><div className={WORD_LINES}>{shared.map(field)}</div></>}
          {headPage && <WordBank texts={bankTexts} canEdit={can.edit} themeWords={themeWords} themeName={theme ? t(theme.name, theme.name_en) : ""} onApply={(w, title) => { const before = { words: draft.words, title: draft.title }; set({ words: setWords(headPage.uid, bankTexts, w), title: draft.title || title }); setActive(headPage.uid); toast.undo(t("ใส่คำลงอัลบั้มแล้ว", "Words added to the album"), () => set(before)); }} />}
          {(coverUid || draft.lettering) && <LetteringSection album value={draft.lettering} usable={!!coverUid} size={size.key} look={look} onChange={(lettering) => { set({ lettering }); if (coverUid) setActive(coverUid); }} />}
        </section> },
          { key: "look", icon: "i:palette", label: t("ธีม สี", "Theme"), body: <>{themes.length > 0 && <ThemePick th={th} draft={draft} set={set} />}<ColorPick draft={draft} set={set} theme={theme} base={types.find((x) => x.color)?.color ?? null} /></> },
        ] : [{ key: "info", icon: "i:photo", label: t("แบบ", "Design"), body: <p className="text-sm text-slate-500">{t("คุณมีสิทธิ์ดูอย่างเดียว", "You have view-only access")}</p> }]}
        right={slotBody && sel && can.edit ? { key: tapped ? `slot:${sel}` : "job", title: slotName(sel), body: slotBody, onClear: () => { setSlot(null); setTapped(false); } } : { key: "job", title: t("งานนี้", "This job"), body: <>
        <DetailHead tpl={tpl} can={can} editing={!!draft.jobId} onNew={() => { const d = newDraft(tpl); onDraft(d); setActive(d.pages[0]?.uid ?? ""); setSlot(null); }} onLesson={onLesson} onEdit={onEdit} onApprove={onApprove} onUnpublish={onUnpublish} onDelete={onDelete} />
        {can.edit && <JobFields tpl={tpl} draft={draft} set={set} projects={projects} />}</> }}
        stage={<div ref={setArea} className="flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto bg-slate-50 p-3">
        <AlbumStrip templateId={tpl.id} size={size} pages={pages} photos={draft.photos} words={draft.words} color={draft.color} theme={theme} activeUid={active.uid} onActive={pickPage} art={artUrls} canvasRef={strip} height={tall} cover={cover} onLook={setLook} />

        <div className="flex flex-wrap items-center gap-2">
          <Choice use="one" value={size.key} onChange={(k) => set({ size_key: k })} options={tpl.sizes.map((s) => ({ key: s.key, label: s.label, hint: `${s.w}×${s.h}` }))} />
          {asks && <SizeAskFrames small tpl={tpl} asks={asks} />}
          <button type="button" className={`${BTN} ml-auto`} onClick={() => setPost(true)}><Icon name="eye" /> {t("ดูแบบโพสต์จริง", "See it as a post")}</button>
        </div>
        </div>}
        foot={
        <div className="flex flex-wrap items-center gap-2">
          <a className={BTN} href={psdDownloadHref(size.psd_file_id, `${tpl.code} ${size.key}`)} title={t("ไฟล์ตัวอย่างทั้งชุดต่อกันเป็นผืนยาว จาก Google Drive", "The whole sample album as one long file, from Google Drive")}><Icon name="download" /> {t("โหลด PSD ตัวอย่างทั้งชุด", "Download the sample PSD")}{size.psd_bytes ? <span className="text-[11px] text-slate-400">{Math.round(size.psd_bytes / 1048576)} MB</span> : null}</a>
          {can.edit && <button type="button" disabled={!!busy} onClick={() => void send()} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">
            <Icon name="send" /> {busy === "send" ? t("กำลังส่ง…", "Sending…") : draft.jobId ? t("บันทึกงานที่แก้", "Save changes") : phone ? t("ส่งไปรอที่คอม", "Send to my computer") : t("ส่งไป Photoshop", "Send to Photoshop")}
          </button>}
        </div>
        } />
      {lib && <AssetPicker open multiple typeFilter="image" title={t("เลือกรูปใส่อัลบั้ม", "Pick photos for the album")} favoriteKey="studio-template" onClose={() => setLib(false)}
        onSelect={(a) => { setLib(false); const list = a.flatMap((x) => (x.r2_key ? [{ key: x.r2_key, label: x.title ?? x.file_name ?? "" }] : [])); if (list.length) void fromLibrary(list); }} />}
      {post && <AlbumPost source={strip.current} count={pages.length} onClose={() => setPost(false)} />}
    </>
  );
}
