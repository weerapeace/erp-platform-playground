"use client";

/**
 * 🖼 ตัวแก้เทมเพลตแผ่นเดียว (หน้าใหญ่ · เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02)
 *   ซ้าย = รูป · คำ · ชิ้นส่วน · ธีม/สี · กลาง = ภาพ (กดชิ้นไหนเลือกชิ้นนั้น) · ขวา = ค่าของชิ้นที่เลือก หรือข้อมูลงาน · ล่าง = ทุกขนาด
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { AssetPicker } from "@/components/asset-picker";
import { SkuPicker } from "@/components/pickers";
import { WorkStage, useWorkStage } from "@/components/work-stage";
import { ImageDropBox, resizeAndCap, useUploadResize } from "@/components/upload-resize";
import { useMediaQuery } from "@/lib/use-media-query";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { StudioListRow } from "@/lib/creative-studio";
import { psdDownloadHref, type JobPhoto, type PsdJob, type PsdTemplate, startSizes } from "@/lib/studio-psd-templates";
import { fontRole, type StudioTheme } from "@/lib/studio-themes";
import { hasHead, isHeadText } from "@/lib/studio-lettering";
import { typeKey, typeOf } from "@/lib/studio-type-art";
import { ELEMENT_MAX, addElement, patchElement, copyElement, elementType, elementUrl, inSize, moveElement, posIn, type DraftElement } from "@/lib/studio-tpl-elements";
import type { Legibility } from "@/lib/studio-legibility";
import { studioWrite } from "../use-studio";
import { useFileDrop } from "@/components/file-drop";
import { blobRatio, cutOut, hasAlpha, pieceBlob, uploadPicture } from "./cut-photo";
import { usePieceCut } from "./album-pieces";
import { bakeElements, bakePhotos, useFxArt } from "./fx-art";
import { FxSection } from "./fx-section";
import { LOOK_RANGE, hideText, inkOf, lookIn, patchText, type DraftLook, type TextRole } from "@/lib/studio-tpl-look";
import { useBrandFonts } from "../use-type";
import { BTN, ColorPick, DetailHead, JobFields, WORD_LINES, WordLine, adjustFor, newDraft, useDraftTheme, type Draft } from "./detail-parts";
import { LetteringSection } from "./lettering-section";
import { EditorShell } from "./editor-shell";
import { ElementPanel, ElementSettings } from "./element-parts";
import { PieceList, PieceSettings } from "./piece-panel";
import { PIECE_SIZE, copyPiece, dropPiece, movedPiece, patchPiece, pieceIn, pieceRows, piecesOf, resetPiece, type PieceLook } from "@/lib/studio-tpl-pieces";
import { matchSlots, setSwatch, swatchGroups } from "@/lib/studio-tpl-swatches";
import { SwatchList, SwatchSettings } from "./swatch-panel";
import { fileColor, urlRatio } from "./photo-color";
import type { ContextMenuItem } from "@/components/context-menu";
import { missingSizes } from "@/lib/studio-size-requests";
import { SizeStrip } from "./send-sizes";
import { PartColorsPick, ThemeCards, TonePick } from "./look-panel";
import type { TextBoxAt } from "./preview-render";
import { docTexts, elementArt, letteringFor, lookFor, rectFor, renderLook, useLook, wordsFor } from "./size-look";
import { StageOverlay, type Sel } from "./stage-overlay";
import { TextSettings, type TextClip } from "./text-settings";
import { useEditorDraft, useEditorKeys } from "./use-editor-draft";
import { TemplatePreview } from "./template-preview";
import { settleTypes, useTypeArt } from "./type-art";
import { TypePanel, type TypeArt } from "./type-panel";
import { WordBank } from "./word-bank";
import type { SizeRequests } from "./use-size-requests";
import type { TplCan } from "./use-ps-templates";

export function TemplateDetail({ tpl, draft, onDraft, bar, can, asks, projects, themes, onBack, onSent, onLesson, onEdit, onApprove, onUnpublish, onDelete }: {
  tpl: PsdTemplate; draft: Draft; onDraft: (d: Draft) => void; /** เมนูดราฟต์ย่อย */ bar: ReactNode; can: TplCan; /** คำขอขนาดเพิ่ม */ asks?: SizeRequests; projects: StudioListRow[]; themes: StudioTheme[];
  onBack: () => void; onSent: () => void; onLesson: () => void; onEdit: () => void; onApprove: () => void; onUnpublish: () => void; onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  const rz = useUploadResize("gift_card", { initial: 2400 });
  const size = tpl.sizes.find((s) => s.key === draft.size_key) ?? tpl.sizes[0];
  // คลังคำลงทุกช่องของทุกขนาด (บางขนาดมีช่องที่ขนาดอื่นไม่มี)
  const allTexts = [...size.texts, ...tpl.sizes.flatMap((z) => z.texts).filter((x, i, a) => !size.texts.some((y) => y.id === x.id) && a.findIndex((y) => y.id === x.id) === i)];
  const [slot, setSlot] = useState("1");
  const [lib, setLib] = useState<true | { piece: string } | false>(false);
  const [busy, setBusy] = useState<string | null>(null), [step, setStep] = useState("");
  const [cat, setCat] = useState("photo"), [sel, setSel] = useState<Sel>(null);
  const project = projects.find((p) => p.id === draft.project_id) ?? null;
  const { cur, set, hist } = useEditorDraft(draft, onDraft, (d) => { const z = tpl.sizes.find((s) => s.key === d.size_key); return z ? { ...d, words: wordsFor(z, d.words) } : d; });
  // ช่องไดคัต (ต้องใช้รูปพื้นใส) + สีฉากแนะนำ มากับไฟล์ตัวอย่างของแบบ
  const { doc, canLetter, dl, lettering } = useLook(tpl.id, size, draft);
  const typeArt = useTypeArt(draft);
  const [look, setLook] = useState<Legibility | null>(null);
  const picked = draft.jobId ? [size.key] : (draft.send ?? startSizes(tpl.sizes)).filter((k) => tpl.sizes.some((s) => s.key === k)), sending = tpl.sizes.filter((s) => picked.includes(s.key));
  const cutSlots = useMemo(() => new Set((doc?.layers ?? []).flatMap((l) => (l.t === "photo" && l.cut != null ? [l.slot] : []))), [doc]);
  const th = useDraftTheme(themes, draft), { brandTheme, festival, theme, themeWords } = th;

  const putPhotos = (add: Record<string, JobPhoto>) => {
    const photos = { ...cur.current.photos, ...add };
    set({ photos });
    const empty = size.slots.find((s) => !photos[s.n]);
    if (empty) setSlot(empty.n);
  };
  const cutNow = async (ns: string[]) => {
    let fail = 0;
    for (const [i, n] of ns.entries()) {
      setStep(ns.length > 1 ? ` ${i + 1}/${ns.length}` : "");
      const p = cur.current.photos[n];
      if (!p || p.raw || !cutSlots.has(n)) continue;
      setBusy("cut");
      try {
        const key = await cutOut(p.key, p.label, t("บันทึกรูปที่ตัดไม่สำเร็จ", "Couldn't save the cut-out")), now = cur.current.photos[n];
        if (now?.key === p.key) set({ photos: { ...cur.current.photos, [n]: { ...now, key, raw: p.key } } });
      } catch { fail++; }
    }
    setBusy(null); setStep("");
    if (fail) toast.error(t(`ตัดพื้นหลังไม่สำเร็จ ${fail} รูป ใช้รูปเดิมไปก่อน กด "ตัดพื้นหลัง" ลองใหม่ได้`, `${fail} photo(s) couldn't be cut out. The original is used for now; press "Cut out" to try again`));
  };
  /** รูปจากคลัง/รหัสสินค้า: ใส่ช่อง แล้วตัดพื้นให้ถ้าเป็นช่องไดคัต */
  const pick = (p: JobPhoto) => { const n = slot; putPhotos({ [n]: p }); void cutNow([n]); };
  const upload = async (files: File[]) => {
    const d = await rz.resolve();
    if (!d) return;
    // รูปแรกลงช่องที่เลือก รูปถัดไปลงช่องว่างที่เหลือ
    let order: (string | null)[] = [slot, ...size.slots.map((s) => s.n).filter((n) => n !== slot && !draft.photos[n])];
    const add: Record<string, JobPhoto> = {}, toCut: string[] = [], before = draft.photos;
    setBusy("upload");
    // แบบที่แต่ละช่องมีสีประจำ: โยนหลายรูป → เทียบสีรูปกับสีของช่อง แล้ววางให้ตรงช่อง (ว่างก่อน · เต็มแล้ว = ใส่ใหม่ทั้งชุด)
    const byColor = size.slots.filter((s) => s.match), free = byColor.filter((s) => !draft.photos[s.n]), smart = files.length > 1 && byColor.length > 1;
    if (smart) order = matchSlots(await Promise.all(files.map(fileColor)), (free.length ? free : byColor).map((s) => ({ n: s.n, color: draft.look.swatches?.[s.match as string] ?? size.swatches?.find((x) => x.id === s.match)?.color ?? "#808080" })));
    const jobs = files.flatMap((f, i) => { const n = order[i]; return n ? [{ f, n }] : []; });
    try {
      let at = 0, done = 0;
      const work = async () => { while (at < jobs.length) {
        const { f, n } = jobs[at++];
        const isCut = cutSlots.has(n), clear = isCut && await hasAlpha(f), fd = new FormData();
        fd.append("file", clear && f.size < 4e6 ? f : (await resizeAndCap(f, d, "long")).file); fd.append("title", f.name); fd.append("tags", "Creative Studio");
        const res = await apiFetch("/api/assets", { method: "POST", body: fd }), j = await res.json().catch(() => ({}));
        if (!res.ok || j.error || !j.data?.r2_key) throw new Error(j.error || t("อัปโหลดไม่สำเร็จ", "Upload failed"));
        add[n] = { key: j.data.r2_key as string, label: f.name };
        if (isCut && !clear) toCut.push(n);
        setStep(jobs.length > 1 ? ` ${++done}/${jobs.length}` : "");
      } };
      const all = await Promise.allSettled([work(), work(), work()]), bad = all.find((x) => x.status === "rejected"); if (bad) throw (bad as PromiseRejectedResult).reason;
      if (files.length > jobs.length) toast.info(t(`แบบนี้ใช้ ${size.slots.length} รูป ที่เกินมาไม่ได้ใช้`, `This design uses ${size.slots.length} photo(s); the extra ones were not used`));
    } catch (e) { toast.error((e as Error).message); }
    finally { if (Object.keys(add).length) putPhotos(add); setBusy(null); setStep(""); }
    if (smart && Object.keys(add).length) toast.undo(t("วางรูปตามสีของแต่ละช่องแล้ว ลากรูปทับกันบนภาพเพื่อสลับ", "Photos placed by colour. Drag one onto another to swap them"), () => set({ photos: before }));
    await cutNow(toCut);
  };

  // รูปที่แต่งไว้ (แผงแต่งรูปกลาง) อบสดเป็นรูปเล็กให้ตัวอย่างใช้ · กด "ต้นฉบับ" ค้าง = ชิ้นนั้นโชว์รูปเดิม
  const [plain, setPlain] = useState<string | null>(null);
  const baked = useFxArt([...draft.elements.map((e) => ({ id: `e:${e.id}`, key: e.key, look: typeArt.version >= 0 && elementUrl(e.key, 100) ? e.look : undefined, pad: true })), ...Object.entries(draft.photos).map(([n, p]) => ({ id: `p:${n}`, key: p.key, look: p.look, pad: cutSlots.has(n) }))]);
  const art = useMemo(() => (plain ? Object.fromEntries(Object.entries(baked).filter(([k]) => k !== plain)) : baked), [baked, plain]);
  const urls = useMemo(() => Object.fromEntries(Object.entries(draft.photos).map(([n, p]) => [n, art[`p:${n}`]?.url ?? r2ImageUrl(p.key, 1200) ?? ""])), [draft.photos, art]);
  const missing = size?.slots.filter((s) => !s.opt && !draft.photos[s.n]) ?? [];
  const openSize = (k: string) => { const z = tpl.sizes.find((s) => s.key === k); if (z) set({ size_key: k, words: wordsFor(z, draft.words) }); };
  const send = async () => {
    if (!sending.length) { toast.warning(t("ติ๊กขนาดที่จะส่งอย่างน้อย 1 ขนาด", "Tick at least one size to send")); return; }
    const lack = sending.find((z) => z.slots.some((s) => !s.opt && !draft.photos[s.n]));
    if (lack && !missing.length) { toast.warning(t(`ขนาด ${lack.label} ยังขาดรูป`, `${lack.label} still needs a photo`)); openSize(lack.key); return; }
    if (missing.length) { toast.warning(t(`ใส่รูปช่อง ${missing.map((s) => s.n).join(", ")} ก่อน`, `Add photo ${missing.map((s) => s.n).join(", ")} first`)); setSlot(missing[0].n); return; }
    setBusy("send");
    // ตัวหนังสือที่พิมพ์ในหน้านี้ เก็บเป็นไฟล์จริงก่อนส่ง
    let ready: Draft;
    try { ready = await settleTypes(draft); } catch (e) { setBusy(null); toast.error((e as Error).message); return; }
    const each = await Promise.all(sending.map(async (z) => ({ size_key: z.key, words: wordsFor(z, draft.words), lettering: await letteringFor(tpl.id, z, ready), elements: inSize(ready.elements, z.key), look: await lookFor(tpl.id, z, draft, theme) })));
    if (each.some((x) => x.look === false)) { setBusy(null); toast.error(t("โหลดข้อมูลสีและตัวหนังสือของแบบไม่ได้ ลองส่งใหม่", "Couldn't load the design's colours and text. Please send again")); return; }
    if (each.some((x) => x.lettering === false)) { setBusy(null); toast.error(t("หาตำแหน่งหัวเรื่องของแบบไม่ได้ ลองใหม่ หรือเอาตัวหนังสือแต่งออก", "Couldn't find the headline position. Try again, or remove the lettering")); return; }
    // อบค่าแต่งลงรูปเต็มขนาดก่อน Photoshop จึงได้รูปที่แต่งแล้วเลย
    const failed = t("เก็บรูปที่แต่งไม่สำเร็จ ลองส่งใหม่", "Couldn't save the styled pictures. Please send again");
    let photos = draft.photos;
    try { const [p, ...e] = await Promise.all([bakePhotos(draft.photos, (n) => cutSlots.has(n), failed), ...each.map((x) => bakeElements(x.elements, failed))] as const); photos = p; each.forEach((x, i) => { x.elements = e[i]; }); }
    catch (e) { setBusy(null); toast.error(e instanceof Error && e.message !== "image" ? e.message : failed); return; }
    const body = { template_id: tpl.id, title: draft.title, project_id: draft.project_id || null, photos, color: draft.color, brand_theme_id: brandTheme?.id ?? null, festival_id: festival?.id ?? null };
    try {
      if (draft.jobId) { await studioWrite(`/api/studio/psd-jobs/${draft.jobId}`, "PATCH", { action: "edit", ...body, ...each[0] }); toast.success(t("แก้งานแล้ว รออยู่ในคิว Photoshop", "Job updated and waiting for Photoshop")); }
      else {
        const j = await studioWrite<{ data: PsdJob[] }>("/api/studio/psd-jobs", "POST", { ...body, sizes: each }), n = j.data.length;
        toast.undo(phone ? t(`ส่งไปรอที่คอมแล้ว ${n} ขนาด เปิดแผง ISG Studio ใน Photoshop`, `${n} size(s) sent. Open the ISG Studio panel in Photoshop on your computer`) : t(`ส่งแล้ว ${n} ขนาด เปิดแผง ISG Studio ใน Photoshop แล้วกด "ใส่รูปให้"`, `${n} size(s) sent. Open the ISG Studio panel in Photoshop and press "ใส่รูปให้"`),
          async () => { const r = await Promise.allSettled(j.data.map((x) => studioWrite(`/api/studio/psd-jobs/${x.id}`, "PATCH", { action: "cancel" }))), left = r.filter((x) => x.status === "rejected").length; if (left) toast.error(t(`ยกเลิกไม่ได้ ${left} ขนาด ดูที่แท็บ "งานที่ส่งไป"`, `${left} size(s) couldn't be cancelled. See "Sent jobs"`)); onSent(); });
      }
      set({ jobId: null });
      onSent();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  // ─── ชิ้นส่วน ───
  const els = (f: (c: DraftElement[]) => DraftElement[]) => set({ elements: f(cur.current.elements) });
  const [wordTab, setWordTab] = useState("words"), [typeId, setTypeId] = useState<string | null>(null), wide = useMediaQuery("(min-width: 1024px)");
  const pickSel = (v: Sel) => {
    setSel(v); if (!v) return; if (v.t === "photo") setSlot(v.id);
    const e = v.t === "el" ? cur.current.elements.find((x) => x.id === v.id) : null, type = v.t === "letter" || !!(e && elementType(e));
    if (e && type) setTypeId(e.id); if (type || v.t === "text") setWordTab(type ? "type" : "words");
    setCat(v.t === "swatch" ? "look" : v.t === "photo" ? "photo" : v.t === "piece" || (v.t === "el" && !type) ? "element" : "word");
  };
  // ─── Typography: ทุกขนาดมีหัวเรื่อง = แทนหัวเรื่อง · ไม่มี = วางเป็นชิ้นใหม่ ลากย้ายได้ ───
  const asHead = tpl.sizes.length > 0 && tpl.sizes.every((z) => hasHead(z.texts)), typeEls = draft.elements.filter((e) => elementType(e) || e.id === typeId);
  const typeEl = (sel?.t === "el" ? typeEls.find((e) => e.id === sel.id) : undefined) ?? (asHead && draft.lettering ? null : typeEls.find((e) => e.id === typeId) ?? typeEls[typeEls.length - 1] ?? null), letter = typeEl ? null : asHead ? draft.lettering : null;
  // มือถือ: เลือกชิ้น = แผงตั้งค่าบังตัวเลือกสไตล์ → ไม่เลือกให้
  const putType = (x: TypeArt) => {
    const now = cur.current, type = x.from?.kind === "typed" ? typeKey(x.from) : undefined, ratio = x.width / Math.max(1, x.height), old = typeEl && now.elements.find((e) => e.id === typeEl.id);
    if (old) { set({ elements: now.elements.map((e) => { if (e.id !== old.id) return e; const { type: _was, ...rest } = e; return { ...rest, key: x.key, label: x.label.slice(0, 80), ratio, ...(type ? { type } : {}) }; }) }); return; }
    if (asHead) { set({ lettering: { id: x.from?.id ?? "", key: x.key, label: x.label, width: x.width, height: x.height, by: now.lettering?.by ?? {}, typed: x.from ? x.from.kind === "typed" : true, ...(type ? { type } : {}) } }); if (wide && !letter) setSel({ t: "letter", id: "letter" }); return; }
    if (now.elements.length >= ELEMENT_MAX) { toast.warning(t(`วางได้สูงสุด ${ELEMENT_MAX} ชิ้น`, `Up to ${ELEMENT_MAX} elements`)); return; }
    const r = addElement(now.elements, size.key, { key: x.key, label: x.label, ratio }), w = Math.min(0.62, 0.3 * ratio * (size.h / size.w));
    set({ elements: moveElement(r.list, r.id, size.key, { x: 0.5, y: 0.22, w }).map((e) => (e.id === r.id && type ? { ...e, type } : e)) }); setTypeId(r.id); if (wide) setSel({ t: "el", id: r.id });
  };
  const openType = () => { if (!wide) setSel(null); setCat("word"); setWordTab("type"); };
  const addEl = (x: { key: string; label: string; ratio: number }, at?: { x: number; y: number }) => { const r = addElement(cur.current.elements, size.key, x); set({ elements: at ? moveElement(r.list, r.id, size.key, at) : r.list }); pickSel({ t: "el", id: r.id }); };
  // โยนรูปลงบนภาพ = วางเป็นชิ้นส่วนตรงจุดที่ปล่อย
  const sheet = useRef<HTMLDivElement>(null), [cutDrop] = usePieceCut(), [placing, setPlacing] = useState(false);
  const drop = useFileDrop(async (files, _k, info) => {
    const d = await rz.resolve(); if (!d) return;
    const room = ELEMENT_MAX - cur.current.elements.length, b = sheet.current?.getBoundingClientRect(), pt = info?.point, at = b && pt && pt.x >= b.left && pt.x <= b.right && pt.y >= b.top && pt.y <= b.bottom ? { x: (pt.x - b.left) / b.width, y: (pt.y - b.top) / b.height } : { x: 0.5, y: 0.5 };
    if (room <= 0) { toast.warning(t(`วางได้สูงสุด ${ELEMENT_MAX} ชิ้น`, `Up to ${ELEMENT_MAX} elements`)); return; }
    setPlacing(true);
    let fail = 0;
    for (const [i, f] of files.slice(0, room).entries()) {
      try { const blob = await pieceBlob(f, cutDrop, d), ratio = await blobRatio(blob), label = f.name.replace(/\.\w{3,4}$/, ""), x = await uploadPicture(blob, label, ""); addEl({ key: x.key, label, ratio }, { x: at.x + i * 0.04, y: at.y + i * 0.04 }); } catch { fail++; }
    }
    setPlacing(false);
    if (fail) toast.error(t(`วางไม่สำเร็จ ${fail} รูป ลองใหม่อีกครั้ง`, `${fail} picture(s) couldn't be placed. Please try again`));
    if (files.length > room) toast.info(t(`วางได้สูงสุด ${ELEMENT_MAX} ชิ้น ที่เกินมาไม่ได้วาง`, `Up to ${ELEMENT_MAX} elements; the extra ones were not placed`));
  }, { accept: "image/", disabled: !can.edit || placing, folders: false, onReject: () => toast.error(t("โยนได้เฉพาะไฟล์รูป", "Pictures only")) });
  const copyEl = (id: string) => { const r = copyElement(cur.current.elements, id); if (r) { set({ elements: r.list }); pickSel({ t: "el", id: r.id }); } };
  const dropEl = (id: string) => { const before = cur.current.elements; set({ elements: before.filter((e) => e.id !== id) }); setSel((v) => (v?.t === "el" && v.id === id ? null : v)); toast.undo(t("ลบชิ้นส่วนแล้ว", "Element deleted"), () => set({ elements: before })); };
  const el = sel?.t === "el" ? draft.elements.find((e) => e.id === sel.id) ?? null : null;
  // ─── หน้าตาคำ สี โทน ───
  const putLook = (f: (c: DraftLook) => DraftLook) => set({ look: f(cur.current.look) });
  const [allSizes, setAllSizes] = useState(true), [clip, setClip] = useState<TextClip>(null), [boxes, setBoxes] = useState<Record<string, TextBoxAt>>({}), teamFonts = useBrandFonts().fonts;
  const moveText = (id: string, d: { dx: number; dy: number; k: number; rot: number }) => putLook((c) => {
    const l = lookIn(c, size.key, id), [lo, hi] = LOOK_RANGE.size, lim = (v: number) => Math.max(-1, Math.min(1, v)), rot = (((l.rot ?? 0) + d.rot + 540) % 360) - 180;
    return patchText(c, id, allSizes ? null : size.key, { ...(d.dx || d.dy ? { x: lim((l.x ?? 0) + d.dx), y: lim((l.y ?? 0) + d.dy) } : {}), ...(d.k !== 1 ? { size: Math.round(Math.max(lo, Math.min(hi, (l.size ?? 100) * d.k))) } : {}), ...(d.rot ? { rot } : {}) }, size.key);
  });
  const gone = useMemo(() => new Set((size?.texts ?? []).filter((x) => lookIn(draft.look, size.key, x.id).hide).map((x) => x.id)), [size, draft.look]);
  const undoLook = (msg: string, f: (c: DraftLook) => DraftLook) => { const before = cur.current.look; putLook(f); toast.undo(msg, () => putLook(() => before)); };
  const dropText = (id: string) => {
    const x = size.texts.find((y) => y.id === id); if (!x) return;
    const name = t(x.label, x.label_en || x.label), one = !allSizes && tpl.sizes.length > 1;
    setSel(null); undoLook(one ? t(`ลบ "${name}" เฉพาะ ${size.label} แล้ว`, `"${name}" deleted from ${size.label} only`) : t(`ลบ "${name}" แล้ว`, `"${name}" deleted`), (c) => hideText(c, id, one ? size.key : null, true, size.key));
  };
  const dropLetter = () => { const before = cur.current.lettering; if (!before) return; set({ lettering: null }); setSel(null); toast.undo(t("เอาตัวหนังสือแต่งออกแล้ว", "Lettering removed"), () => set({ lettering: before })); };
  // ─── ชิ้นตกแต่งของแบบ: ย้าย/ขนาดเฉพาะขนาดที่ดูอยู่ · ซ่อน/ลำดับ/สำเนา ทุกขนาด ───
  const pcs = useMemo(() => pieceRows(size?.pieces, piecesOf(draft.look.pieces, size?.key ?? "")), [size, draft.look.pieces]), piece = sel?.t === "piece" ? pcs.find((r) => r.id === sel.id) ?? null : null;
  const pieceName = (id: string) => { const r = pcs.find((x) => x.id === id); return r ? t(r.th, r.en) : ""; };
  const putPiece = (id: string, p: PieceLook) => putLook((c) => ({ ...c, pieces: patchPiece(c.pieces, size.key, id, p) }));
  const movePiece = (id: string, d: { dx: number; dy: number; k: number }) => { const l = pieceIn(cur.current.look.pieces, size.key, id), [lo, hi] = PIECE_SIZE; putPiece(id, d.k !== 1 ? { size: Math.round(Math.max(lo, Math.min(hi, (l.size ?? 100) * d.k))) } : { x: (l.x ?? 0) + d.dx, y: (l.y ?? 0) + d.dy }); };
  const hidePiece = (id: string, hide: boolean) => { if (!hide) { putPiece(id, { hide: undefined }); return; } undoLook(t(`ซ่อน "${pieceName(id)}" ทุกขนาดแล้ว`, `"${pieceName(id)}" hidden in every size`), (c) => ({ ...c, pieces: patchPiece(c.pieces, size.key, id, { hide: true }) })); };
  const dupPiece = (id: string) => { const r = copyPiece(cur.current.look.pieces, tpl.sizes.map((z) => z.key), id); if (!r) { toast.warning(t("ชิ้นนี้ทำสำเนาครบจำนวนแล้ว", "This piece has reached its copy limit")); return; } putLook((c) => ({ ...c, pieces: r.pieces })); pickSel({ t: "piece", id: r.id }); };
  const cutPiece = (id: string) => { setSel(null); undoLook(t(`ลบ "${pieceName(id)}" แล้ว`, `"${pieceName(id)}" deleted`), (c) => ({ ...c, pieces: dropPiece(c.pieces, id) })); };
  const homePiece = (id: string) => undoLook(t(`คืน "${pieceName(id)}" ไว้ที่เดิมแล้ว`, `"${pieceName(id)}" is back in place`), (c) => ({ ...c, pieces: resetPiece(c.pieces, size.key, id) }));
  /** เปลี่ยนรูปของชิ้น: ซ่อนชิ้นเดิม แล้ววางรูปใหม่เป็นชิ้นส่วนหลังรูปสินค้า ตรงที่เดิมของทุกขนาด (ย้อนครั้งเดียวได้ทั้งสองอย่าง) */
  const swapPiece = async (id: string, x: { key: string; label: string }) => {
    const before = { elements: cur.current.elements, look: cur.current.look };
    if (before.elements.length >= ELEMENT_MAX) { toast.warning(t(`วางได้สูงสุด ${ELEMENT_MAX} ชิ้น`, `Up to ${ELEMENT_MAX} elements`)); return; }
    let ratio = 1; try { ratio = await urlRatio(r2ImageUrl(x.key, 400) ?? ""); } catch { toast.error(t("โหลดรูปนี้ไม่ได้ เลือกรูปอื่น", "This picture couldn't be loaded. Pick another")); return; }
    const now = cur.current, r = addElement(now.elements, size.key, { ...x, ratio }); let list = patchElement(r.list, r.id, { back: true });
    for (const z of tpl.sizes) { const at = pieceRows(z.pieces, piecesOf(now.look.pieces, z.key)).find((p) => p.id === id)?.at; if (at) list = moveElement(list, r.id, z.key, { x: at[0] + at[2] / 2, y: at[1] + at[3] / 2, w: Math.min(at[2], (at[3] * z.h * ratio) / z.w), rot: 0 }); }
    set({ elements: list, look: { ...now.look, pieces: patchPiece(now.look.pieces, size.key, id, { hide: true }) } }); pickSel({ t: "el", id: r.id });
    toast.undo(t(`เปลี่ยนรูป "${pieceName(id)}" แล้ว`, `"${pieceName(id)}" replaced`), () => { set(before); setSel(null); });
  };
  const swapPhotos = (a: string, b: string) => { const { [a]: pa, [b]: pb, ...rest } = cur.current.photos; set({ photos: { ...rest, ...(pb ? { [a]: pb } : {}), ...(pa ? { [b]: pa } : {}) } }); pickSel({ t: "photo", id: b }); };
  // ─── เพชรสี (อินโฟกราฟิก) ───
  const gems = useMemo(() => swatchGroups(size?.swatches ?? []), [size]), gem = sel?.t === "swatch" ? size?.swatches?.find((s) => s.id === sel.id) ?? null : null, gemGroup = gem ? gems.find((g) => g.items.some((x) => x.id === gem.id)) ?? null : null;
  const resetGems = () => undoLook(t("คืนสีตามตำราทุกเม็ดแล้ว", "All colours reset"), (c) => ({ ...c, swatches: undefined }));
  const pieceMenu = (id: string): ContextMenuItem[] => { const l = pieceIn(cur.current.look.pieces, size.key, id), copy = id.includes("~"); return [
    { key: "hide", label: l.hide ? t("โชว์", "Show") : t("ซ่อน", "Hide"), icon: l.hide ? "i:eye" : "i:eye-off", onSelect: () => hidePiece(id, !l.hide) },
    { key: "swap", label: t("เปลี่ยนรูป", "Replace picture"), icon: "i:photo", onSelect: () => setLib({ piece: id }) },
    { key: "front", label: t("ขึ้นหน้า", "To front"), icon: "i:chevron-up", onSelect: () => putPiece(id, { z: 1 }) }, { key: "back", label: t("ไปหลัง", "To back"), icon: "i:chevron-down", onSelect: () => putPiece(id, { z: -1 }) },
    { key: "copy", label: t("ทำสำเนา", "Duplicate"), icon: "i:copy", onSelect: () => dupPiece(id) },
    copy ? { key: "drop", label: t("ลบสำเนา", "Delete copy"), icon: "i:trash", danger: true, onSelect: () => cutPiece(id) } : { key: "reset", label: t("คืนที่เดิม", "Put back"), icon: "i:arrow-back-up", disabled: !movedPiece(cur.current.look.pieces, size.key, id), onSelect: () => homePiece(id) },
  ]; };
  useEditorKeys(hist, (k, e) => {
    if (can.edit && piece) {
      if (k === "Delete" || k === "Backspace") { if (piece.look.copy) cutPiece(piece.id); else if (!piece.look.hide) hidePiece(piece.id, true); return true; }
      if (k === "ctrl+d") { dupPiece(piece.id); return true; }
      const d = e.shiftKey ? 0.02 : 0.004, m = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[k]; if (m) { movePiece(piece.id, { dx: m[0], dy: m[1], k: 1 }); return true; }
    }
    if (can.edit && (k === "Delete" || k === "Backspace")) { if (sel?.t === "text") { dropText(sel.id); return true; } if (sel?.t === "letter") { dropLetter(); return true; } }
    if (k === "Escape" && sel) { setSel(null); return true; }
    if (can.edit && sel?.t === "text") { const d = e.shiftKey ? 0.02 : 0.004, m = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[k]; if (m) { moveText(sel.id, { dx: m[0], dy: m[1], k: 1, rot: 0 }); return true; } }
    if (!can.edit || !el) return false;
    if (k === "Delete" || k === "Backspace") { dropEl(el.id); return true; }
    if (k === "ctrl+d") { copyEl(el.id); return true; }
    const d = (e.shiftKey ? 0.02 : 0.004), step = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[k];
    if (!step) return false;
    const p = posIn(el, size.key); els((c) => moveElement(c, el.id, size.key, { x: p.x + step[0], y: p.y + step[1] })); return true;
  });
  const ws = useWorkStage({ prefKey: "studio-template", content: { w: size?.w ?? 1, h: size?.h ?? 1 }, pad: phone ? 10 : 24 });
  const [draw, setDraw] = useState<{ s: string; bad: string[] }>({ s: "loading", bad: [] });
  const onState = useCallback((s: string, bad: string[]) => setDraw({ s, bad }), []);
  const here = useMemo(() => inSize(draft.elements, size?.key ?? ""), [draft.elements, size?.key]);
  // ชิ้นที่อยู่หน้ารูปวาดทับบนชั้นลากวาง (ลากลื่น) ผืนภาพจึงวาดเฉพาะชิ้นที่อยู่หลังรูป
  const shownLook = useMemo(() => renderLook(draft.look, size?.key ?? ""), [draft.look, size?.key]), pvTexts = useMemo(() => (doc ? docTexts(doc) : []), [doc]);
  const themed = !!theme || Object.keys(draft.look.colors).length > 0;
  const swatches = ([["main", t("หลัก", "Main")], ["second", t("รอง", "Supporting")], ["mid", t("เน้น", "Accent")]] as const).flatMap(([key, label]) => { const color = draft.look.colors[key] ?? theme?.colors[key]; return color ? [{ key, label, color }] : []; });
  const behind = useMemo(() => elementArt(draft.elements.filter((e) => e.back), size?.key ?? "", art), [draft.elements, size?.key, art, typeArt.version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!size) return <div className="p-4"><button type="button" className={BTN} onClick={onBack}><Icon name="arrow-left" /> {t("เทมเพลต", "Templates")}</button><p className="pt-3 text-sm text-slate-500">{t("เทมเพลตนี้ยังไม่มีไฟล์", "This template has no files yet")}</p></div>;
  const texts = size.texts.filter((x) => !(dl && isHeadText(x.id))), one = sel?.t === "text" && !gone.has(sel.id) ? size.texts.find((x) => x.id === sel.id) ?? null : null, pSlot = sel?.t === "photo" ? size.slots.find((s) => s.n === sel.id) ?? null : null, photo = pSlot && draft.photos[pSlot.n];
  const setWord = (x: (typeof size.texts)[number], val: string) => { const words = { ...cur.current.words }; if (!val.trim() || val === x.text) delete words[x.id]; else words[x.id] = val; set({ words }); };
  const field = (x: (typeof size.texts)[number]) => {
    const v = draft.words[x.id] ?? x.text;
    return <WordLine key={x.id} name={t(x.label, x.label_en || x.label)} value={v} multi={x.text.includes("\n")} on={one?.id === x.id} onChange={(val) => setWord(x, val)} onFocus={() => pickSel({ t: "text", id: x.id })} />;
  };
  const toggleCut = (n: string) => { const p = cur.current.photos[n]; if (p?.raw) set({ photos: { ...cur.current.photos, [n]: { key: p.raw, label: p.label, ...(p.look ? { look: p.look } : {}) } } }); else void cutNow([n]); };
  const dropPhoto = (n: string) => { const before = cur.current.photos, photos = { ...before }; delete photos[n]; set({ photos }); setSlot(n); toast.undo(t("เอารูปออกแล้ว", "Photo removed"), () => set({ photos: before })); };
  const dropBox = <ImageDropBox rz={rz} busy={busy === "upload" || busy === "cut"} onFiles={(f) => void upload(f)} title={busy === "cut" ? t("กำลังตัดพื้นหลัง…", "Removing the background…") + step : busy === "upload" ? t("กำลังอัปโหลด…", "Uploading…") + step : size.slots.some((s) => s.match) ? t("โยนรูปทีเดียวหลายรูป ระบบวางตามสีให้", "Drop several photos; they are placed by colour") : t(`โยนรูปลงช่อง ${slot}`, `Drop a photo for slot ${slot}`)}
            extra={<button type="button" className={BTN} onClick={() => setLib(true)}><Icon name="library" /> {t("จากคลังรูป", "From the library")}</button>} />;
  const photoCat = <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-700">{t("ช่องรูปของแบบนี้", "Photo slots")}</h3>
          {/* หลายช่อง: กล่องโยนรูปอยู่บนสุด ไม่ต้องเลื่อนหา */}
          {size.slots.length > 4 && dropBox}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
            {size.slots.map((s) => {
              const p = draft.photos[s.n];
              return (
                <div key={s.n} draggable={!!p && size.slots.length > 1} onDragStart={(e) => { e.dataTransfer.setData("text/slot", s.n); e.dataTransfer.effectAllowed = "move"; }} onDragOver={(e) => { if (e.dataTransfer.types.includes("text/slot")) e.preventDefault(); }} onDrop={(e) => { const from = e.dataTransfer.getData("text/slot"); if (!from) return; e.preventDefault(); if (from !== s.n && cutSlots.has(from) === cutSlots.has(s.n)) swapPhotos(from, s.n); }}
                  className={`flex items-center gap-2 rounded-lg border p-1.5 ${slot === s.n ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-pressed={slot === s.n} onClick={() => pickSel({ t: "photo", id: s.n })}>
                    {p // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r2ImageUrl(p.key, 160) ?? ""} alt="" className="h-14 w-11 shrink-0 rounded object-cover" />
                      : <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-slate-400">{s.n}</span>}
                    <span className="min-w-0 text-[13px] text-slate-700">{t(s.th, s.en)}{s.opt && !p && <span className="block text-[12px] text-slate-500">{t("ไม่ใส่ก็ได้ ใช้รูปของแบบ", "Optional. The sample is used")}</span>}</span>
                  </button>
                  {p && cutSlots.has(s.n) && <button type="button" disabled={!!busy} className="shrink-0 text-[12px] text-slate-500 hover:text-violet-700 disabled:opacity-40" onClick={() => toggleCut(s.n)}>{p.raw ? t("ใช้รูปเดิม", "Use original") : t("ตัดพื้นหลัง", "Cut out")}</button>}
                  {p && <button type="button" aria-label={t("เอารูปออก", "Remove photo")} title={t("เอารูปออก", "Remove photo")} className="p-1 text-slate-400 hover:text-rose-600" onClick={() => dropPhoto(s.n)}><Icon name="x" /></button>}
                </div>
              );
            })}
          </div>
          {size.slots.length <= 4 && dropBox}
          <SkuPicker value={null} placeholder={t("หรือใช้รูปสินค้า: ค้นรหัส SKU", "Or use a product photo: search SKU")} onChange={(v) => {
            if (!v) return;
            if (!v.image_key) { toast.error(t(`${v.code} ยังไม่มีรูป`, `${v.code} has no photo yet`)); return; }
            pick({ key: v.image_key, label: v.code });
          }} />
          {!!project?.products.some((p) => p.image_key) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">{t("รูปในโปรเจกต์นี้", "Photos in this project")}
              {project.products.filter((p) => p.image_key).map((p) => (
                <button key={p.id} type="button" title={`${p.code} ${p.name}`} onClick={() => pick({ key: p.image_key as string, label: p.code })} className="h-12 w-12 overflow-hidden rounded border border-slate-200 hover:border-violet-500">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r2ImageUrl(p.image_key, 120) ?? ""} alt={p.code} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </section>;
  const headWords = size.texts.filter((x) => /หัวเรื่อง/.test(x.id)).map((x) => (draft.words[x.id] ?? x.text).replace(/\s+/g, " ").trim()).filter(Boolean);
  const typeName = typeEl?.label || letter?.label || t("ตัวหนังสือ", "Lettering");
  const wordTabs = <Choice use="one" fill value={wordTab} onChange={setWordTab} options={[{ key: "words", label: "คำบนภาพ", label_en: "Words" }, { key: "type", label: "Typography" }]} />;
  const typeCat = <>{wordTabs}
    {typeArt.failed && <p className="rounded-lg bg-amber-50 p-2 text-[12px] text-amber-900">{t("วาดตัวหนังสือบางชุดไม่ได้ เช็กอินเทอร์เน็ต", "Some lettering couldn't be drawn. Check the connection")} <button type="button" className="underline" onClick={typeArt.retry}>{t("ลองใหม่", "Retry")}</button></p>}
    <TypePanel start={[headWords[0] ?? "New", headWords[1] ?? (headWords.length ? "" : "Season")]} current={typeEl ? elementType(typeEl) : letter ? typeOf(letter.key) ?? typeOf(letter.type) : null} placed={!!(typeEl || letter)} name={typeName} asHead={asHead}
      onPut={putType} onRemove={() => (typeEl ? dropEl(typeEl.id) : dropLetter())} onAdjust={() => pickSel(typeEl ? { t: "el", id: typeEl.id } : { t: "letter", id: "letter" })} /></>;
  const wordCat = wordTab === "type" ? typeCat : <section className="space-y-3">{wordTabs}
          <div className="flex items-center gap-2"><h3 className="text-sm font-semibold text-slate-700">{t("คำบนภาพ", "Words")}</h3>
            {Object.keys(draft.words).length > 0 && <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700" onClick={() => { const before = cur.current.words; set({ words: {} }); toast.undo(t("กลับไปใช้คำของแบบแล้ว", "Back to the original words"), () => set({ words: before })); }}>{t("ใช้คำของแบบ", "Use the original words")}</button>}</div>
          {/* กดช่องคำ = เลือกคำนั้น: กรอบขึ้นบนภาพ + หน้าตั้งค่าขึ้นทางขวา (มือถือ = สลับไปแผงปรับ) */}
          <div className={WORD_LINES}>{texts.map((x) => gone.has(x.id) ? (
            <div key={x.id} className="flex min-w-0 items-center gap-2 border-b border-slate-100 px-1.5 py-1.5 text-[12px] text-slate-400"><span className="min-w-0 flex-1 truncate line-through">{t(x.label, x.label_en || x.label)}</span>
              <button type="button" className="shrink-0 text-violet-700 hover:underline" onClick={() => { putLook((c) => hideText(c, x.id, allSizes ? null : size.key, false, size.key)); pickSel({ t: "text", id: x.id }); }}>{t("เอากลับมา", "Put back")}</button></div>
          ) : field(x))}</div>
          <WordBank texts={allTexts} canEdit={can.edit} themeWords={themeWords} themeName={theme ? t(theme.name, theme.name_en) : ""} ai onApply={(w, title) => { const words = { ...cur.current.words, ...w }; for (const x of allTexts) if (words[x.id] === x.text) delete words[x.id]; set({ words, title: cur.current.title || title }); }} />
        </section>;
  const fxOf = (id: string) => ({ hist: { undo: hist.undo, canUndo: hist.canUndo }, onCompare: (on: boolean) => setPlain(on ? id : null) });
  const patchPhoto = (n: string, p: Partial<JobPhoto>) => { const was = cur.current.photos[n]; if (was) set({ photos: { ...cur.current.photos, [n]: { ...was, ...p } } }); };
  const right = gem && gemGroup ? { key: `gem:${gemGroup.key}`, title: t(gemGroup.th, gemGroup.en), body: <SwatchSettings s={gem} group={gemGroup} colors={draft.look.swatches} onPick={(id) => pickSel({ t: "swatch", id })} onColor={(v) => putLook((c) => ({ ...c, swatches: setSwatch(c.swatches, gem, v) }))} onResetAll={resetGems} /> }
    : piece ? { key: `piece:${piece.id}`, title: t(piece.th, piece.en), body: <PieceSettings key={piece.id} row={piece} sizeLabel={size.label} many={tpl.sizes.length > 1} slots={piece.slots.map((n) => { const s = size.slots.find((x) => x.n === n); return s ? t(s.th, s.en) : n; })} moved={movedPiece(draft.look.pieces, size.key, piece.id)}
        onPatch={(p) => (p.hide ? hidePiece(piece.id, true) : putPiece(piece.id, p))} onReset={() => homePiece(piece.id)} onCopy={() => dupPiece(piece.id)} onDrop={piece.look.copy ? () => cutPiece(piece.id) : undefined} /> }
    : el ? { key: `el:${el.id}`, title: t("ปรับชิ้นส่วน", "Element"), body: <ElementSettings key={el.id} fx={fxOf(`e:${el.id}`)} swatches={swatches} e={el} size={size.key} list={draft.elements} onList={els} onMove={(p) => els((c) => moveElement(c, el.id, size.key, p))} onCopy={() => copyEl(el.id)} onDelete={() => dropEl(el.id)} onWords={elementType(el) ? openType : undefined} /> }
    : sel?.t === "letter" && (canLetter || draft.lettering) ? { key: "letter", title: t("ตัวหนังสือแต่ง", "Lettering"), body: <LetteringSection value={draft.lettering} usable={canLetter} size={size.key} look={look} onWords={asHead ? openType : undefined} onChange={(lettering) => set({ lettering })} /> }
    : one ? { key: `text:${one.id}`, title: t(one.label, one.label_en || one.label), body: <TextSettings key={one.id} id={one.id} name={t(one.label, one.label_en || one.label)} base={pvTexts.find((x) => x.id === one.id) ?? null} sheetW={doc?.w ?? size.w} size={size.key} sizeLabel={size.label} many={tpl.sizes.length > 1} all={allSizes} onAll={setAllSizes}
        look={draft.look} onLook={putLook} themed={themed} themeTrack={theme && fontRole(one.id, pvTexts.find((x) => x.id === one.id)?.font ?? "") === "head" ? theme.spacing : 0} fonts={teamFonts} clip={clip} onClip={setClip} word={draft.words[one.id] ?? one.text} onWord={(v) => setWord(one, v)} onDelete={() => dropText(one.id)}
        inkOfPart={(r?: TextRole | null) => { const b = pvTexts.find((x) => x.id === one.id); if (!b) return "#111827"; const l = lookIn(draft.look, size.key, one.id); return inkOf(b, r === undefined ? l : r ? { role: r } : {}, { theme, color: draft.color, defaultColor: size.color, colors: draft.look.colors }) ?? b.color; }}
        multi={one.text.includes("\n")} own={draft.words[one.id] != null} onLetter={isHeadText(one.id) && canLetter ? asHead ? openType : () => pickSel({ t: "letter", id: "letter" }) : undefined} /> }
    : pSlot ? { key: `photo:${pSlot.n}`, title: t(pSlot.th, pSlot.en), body: <div className="space-y-3">
        {photo // eslint-disable-next-line @next/next/no-img-element
          ? <img src={r2ImageUrl(photo.key, 600) ?? ""} alt={photo.label} className="max-h-60 w-full rounded-lg bg-slate-100 object-contain" /> : <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-[13px] text-slate-500">{t("ยังไม่มีรูป ภาพที่เห็นคือตัวอย่างของแบบ", "No photo yet. You're seeing the sample")}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN} disabled={!!busy} onClick={() => setLib(true)}><Icon name="library" /> {photo ? t("เปลี่ยนรูป", "Replace") : t("เลือกจากคลัง", "Pick from the library")}</button>
          {photo && cutSlots.has(pSlot.n) && <button type="button" className={BTN} disabled={!!busy} onClick={() => toggleCut(pSlot.n)}><Icon name="scissors" /> {busy === "cut" ? t("กำลังตัด…", "Cutting…") : photo.raw ? t("ใช้รูปก่อนตัด", "Use original") : t("ตัดพื้นหลัง", "Cut out")}</button>}
          {photo && <button type="button" className={`${BTN} text-rose-600`} onClick={() => dropPhoto(pSlot.n)}><Icon name="x" /> {t("เอารูปออก", "Remove")}</button>}
        </div>
        {photo && <FxSection id={`p${pSlot.n}`} src={photo.key} label={photo.label} look={photo.look} onLook={(look) => patchPhoto(pSlot.n, { look })} {...fxOf(`p:${pSlot.n}`)} allLabel={t("ใช้การแต่งนี้กับรูปทุกช่อง", "Use this look on every photo")} onEdited={(key) => patchPhoto(pSlot.n, { key })}
          onAll={Object.keys(draft.photos).length > 1 ? (look) => { const before = cur.current.photos; set({ photos: Object.fromEntries(Object.entries(before).map(([k, p]) => [k, { ...p, look }])) }); toast.undo(t("แต่งเหมือนกันทุกรูปแล้ว", "Same look on every photo"), () => set({ photos: before })); } : undefined} />}
        <p className="text-[12px] text-slate-500">{t("โยนรูปใหม่หรือค้นรหัสสินค้าได้ที่หมวด \"รูป\"", "Drop a new photo or search a SKU under \"Photos\"")}</p></div> }
    : null;
  // ปล่อยเมาส์ตรงไหนต้องอยู่ตรงนั้น: หัวเรื่องชิดซ้ายยึดขอบซ้ายตอนขยาย → คิดกรอบใหม่ก่อน แล้วเลื่อนชดเชยให้จุดกลางตรง
  const dragLetter = ({ dx, dy, k }: { dx: number; dy: number; k: number }) => {
    const l = cur.current.lettering, was = rectFor(doc, l, size.key); if (!l || !was) return;
    const a = adjustFor(l, size.key), lim = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)) * 10) / 10, put = (p: Partial<typeof a>) => ({ ...l, by: { ...l.by, [size.key]: { ...a, ...p } } });
    const big = Math.round(lim(a.size * k, 30, 400)), now = rectFor(doc, put({ size: big }), size.key) ?? was;
    set({ lettering: put({ size: big, x: lim(a.x + (was.x + was.w / 2 + dx - now.x - now.w / 2) * 100, -100, 100), y: lim(a.y + (was.y + was.h / 2 + dy - now.y - now.h / 2) * 100, -100, 100) }) });
  };
  const stage = (
    <WorkStage ws={ws} className="min-h-0 flex-1" viewportClassName="bg-slate-200/70" viewportProps={{ onPointerDown: (e) => { if (e.target === e.currentTarget || e.target === e.currentTarget.firstElementChild) setSel(null); } }}>
      <div ref={sheet} {...drop.zone("stage")} className="absolute inset-0">
      <div className="absolute inset-0 overflow-hidden shadow" style={{ background: "#fff" }}><TemplatePreview bare thumb templateId={tpl.id} size={size} photos={urls} words={draft.words} color={draft.color} theme={theme} lettering={lettering} elements={behind} look={shownLook} onTexts={setBoxes} onLook={setLook} onState={onState} /></div>
      <StageOverlay art={art} doc={doc} size={size} W={size.w * ws.scale} H={size.h * ws.scale} elements={here} lettering={lettering?.rect ?? null} sel={sel} onSel={pickSel} canEdit={can.edit} boxes={boxes} gone={gone} onText={moveText} looks={shownLook.pieces} onPiece={movePiece} pieceMenu={pieceMenu} photos={urls} onSwap={swapPhotos} canSwap={(a, b) => cutSlots.has(a) === cutSlots.has(b)}
        onElement={(id, p) => els((c) => moveElement(c, id, size.key, p))}
        onLetter={dragLetter} />
      {(drop.over === "stage" || placing) && <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-violet-600/15 outline outline-2 outline-violet-600"><span className="rounded-lg bg-white px-3 py-1.5 text-[13px] font-medium text-violet-700 shadow">{placing ? (cutDrop ? t("กำลังตัดพื้นหลังและวาง…", "Cutting out and placing…") : t("กำลังวาง…", "Placing…")) : t("ปล่อยเพื่อวางเป็นชิ้นส่วน", "Drop to place as an element")}</span></div>}
      </div>
      {draw.s !== "ok" || draw.bad.length ? <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] text-slate-600 shadow-sm">{draw.s === "loading" ? t("กำลังวาด…", "Drawing…") : draw.s === "error" ? t("วาดตัวอย่างไม่ได้ เห็นเป็นแบบต้นฉบับ", "Can't draw the preview. Showing the original") : t(`โหลดรูป ${draw.bad.join(", ")} ไม่ได้ เลือกรูปใหม่`, `Photo ${draw.bad.join(", ")} couldn't be loaded. Pick another`)}</span> : null}
    </WorkStage>
  );
  const jobBody = <>
    <DetailHead tpl={tpl} can={can} editing={!!draft.jobId} onNew={() => onDraft(newDraft(tpl))} onLesson={onLesson} onEdit={onEdit} onApprove={onApprove} onUnpublish={onUnpublish} onDelete={onDelete} />
    {can.edit && <JobFields tpl={tpl} draft={draft} set={set} projects={projects} />}
    <p className="text-[12px] text-slate-500">{t("กดรูป คำ หรือชิ้นส่วนบนภาพเพื่อปรับทีละชิ้น กด Delete เพื่อลบคำหรือชิ้นส่วน ตัวอย่างใกล้เคียง สีจริงดูใน Photoshop", "Click a photo, word or element on the picture to adjust it; press Delete to remove a word or element. This is a close preview; final colours are in Photoshop")}</p>
  </>;
  return (
    <>
      <EditorShell badge={bar} title={t(tpl.name, tpl.name_en || tpl.name)} onBack={onBack} hist={can.edit ? hist : null} cat={cat} onCat={setCat}
        cats={can.edit ? [
          { key: "photo", icon: "i:photo", label: t("รูป", "Photos"), body: photoCat }, { key: "word", icon: "i:typography", label: t("คำ", "Words"), body: wordCat },
          { key: "element", icon: "i:puzzle", label: t("ชิ้นส่วน", "Elements"), body: <><PieceList rows={pcs} doc={doc} size={size} active={piece?.id ?? null} onPick={(id) => pickSel({ t: "piece", id })} onHide={hidePiece} menuOf={pieceMenu} /><ElementPanel swatches={swatches} list={draft.elements} active={el?.id ?? null} onPick={(id) => pickSel({ t: "el", id })} onAdd={addEl} onList={(elements) => set({ elements })} onDelete={dropEl} /></> },
          { key: "look", icon: "i:palette", label: t("ธีม สี", "Theme"), body: <><SwatchList groups={gems} colors={draft.look.swatches} active={gem?.id ?? null} onPick={(id) => pickSel({ t: "swatch", id })} onResetAll={resetGems} /><ThemeCards th={th} draft={draft} set={set} /><PartColorsPick look={draft.look} onLook={(look) => set({ look })} theme={theme} size={size.key} texts={texts.map((x) => ({ id: x.id, name: t(x.label, x.label_en || x.label) }))} /><TonePick grade={draft.look} onGrade={(g) => putLook((c) => ({ ...c, lut: null, photoOnly: false, ...g }))} cover={size.cover_key} theme={theme} /><ColorPick draft={draft} set={set} theme={th.theme} base={size.color} scenes={doc?.scenes} /></> },
        ] : [{ key: "info", icon: "i:photo", label: t("แบบ", "Design"), body: <p className="text-sm text-slate-500">{t("คุณมีสิทธิ์ดูอย่างเดียว", "You have view-only access")}</p> }]}
        right={right && can.edit ? { ...right, onClear: () => setSel(null) } : { key: "job", title: t("งานนี้", "This job"), body: jobBody }}
        stage={stage}
        strip={tpl.sizes.length > 1 || (asks?.canEdit && missingSizes(tpl).length) ? <SizeStrip asks={asks} art={art} tpl={tpl} draft={draft} photos={urls} theme={theme} active={size.key} picked={picked} onPicked={can.edit && !draft.jobId && tpl.sizes.length > 1 ? (send) => set({ send }) : undefined} onOpen={openSize} /> : undefined}
        foot={
        <div className="flex flex-wrap items-center gap-2">
          <a className={BTN} href={psdDownloadHref(size.psd_file_id, `${tpl.code} ${size.key}`)} title={t("โหลดจาก Google Drive มีรูปนางแบบใส่มาให้ดูเป็นตัวอย่าง", "Downloads from Google Drive, with the model photo already in place")}><Icon name="download" /> {t("โหลด PSD", "Download PSD")}{size.psd_bytes ? <span className="text-[11px] text-slate-400">{Math.round(size.psd_bytes / 1048576)} MB</span> : null}</a>
          {can.edit && <button type="button" disabled={!!busy} onClick={() => void send()} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">
            <Icon name="send" /> {busy === "send" ? t("กำลังส่ง…", "Sending…") : draft.jobId ? t("บันทึกงานที่แก้", "Save changes") : sending.length > 1 ? (phone ? t(`ส่ง ${sending.length} ขนาดไปรอที่คอม`, `Send ${sending.length} sizes to my computer`) : t(`ส่ง ${sending.length} ขนาดเข้า Photoshop`, `Send ${sending.length} sizes to Photoshop`)) : phone ? t("ส่งไปรอที่คอม", "Send to my computer") : t("ส่งไป Photoshop", "Send to Photoshop")}
          </button>}
        </div>
        } />
      {lib && <AssetPicker open typeFilter="image" title={t("เลือกรูปใส่เทมเพลต", "Pick a photo for the template")} favoriteKey="studio-template" onClose={() => setLib(false)}
        onSelect={(a) => { setLib(false); const x = a[0]; if (!x?.r2_key) return; const v = { key: x.r2_key, label: x.title ?? x.file_name }; if (lib !== true) void swapPiece(lib.piece, v); else pick(v); }} />}
    </>
  );
}
