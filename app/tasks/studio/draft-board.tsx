"use client";

/**
 * 🎨 Creative Studio รอบ 3 — แท็บ "แบบร่าง" (เจ้าของเลือก 2026-12-04: แบบ A ผืนผ้าใบเต็ม + ข้อเสนอ 1,2,3,4,5,7)
 *   PC: ซ้าย = รายการเวอร์ชัน (รูปย่อ) · กลาง = ผืนผ้าใบ (ตัวออกแบบการ์ดโหมดพิกเซล) · ขวา = แผงชิ้นงาน/ชั้น (ของตัวออกแบบ)
 *   มือถือ: ดูงาน · แก้ข้อความ · เปลี่ยนรูป · ส่งตรวจ/อนุมัติ · บันทึกรูป (จัดวางละเอียดทำบนคอม)
 *   ข้อ 1 เริ่มจากผังรูปตัวอย่าง · ข้อ 2 หลายขนาด + สร้างขนาดอื่นจากขนาดนี้ · ข้อ 3 เวอร์ชัน + เทียบ · ข้อ 4 รูปสินค้า/รูปตัวอย่าง/คลังกลาง
 *   ข้อ 5 แม่แบบ + คู่มือสั้น · ข้อ 7 บันทึก PNG/JPG ทุกขนาด
 *   รอบ 4: ปุ่ม "Photoshop" → ps-jobs.tsx (ส่งเข้าคิวแผง ISG Studio · ไฟล์ PSD/PNG ของเวอร์ชัน)
 *   งานที่ยังไม่บันทึกเก็บไว้ต่อเวอร์ชัน (สลับเวอร์ชัน/ขนาดไม่หาย) · บันทึก/ลบ/สถานะ ย้อนได้จากแจ้งผลมุมจอ · ลบ = ถังขยะ
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { BottomSheet, ConfirmDialog, ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { AssetPicker } from "@/components/asset-picker";
import { CardPreview, useCardFonts } from "@/components/card-designer/preview";
import type { CardDesignerAddApi } from "@/components/card-designer";
import { downloadBlob } from "@/lib/image-clipboard";
import { newImageEl, newTextEl, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import type { DraftInsert } from "@/lib/creative-studio-type";
import { studioSizeLabel, studioLessonHref, type StudioListRow, type StudioSize } from "@/lib/creative-studio";
import {
  adaptDoc, draftStatusInfo, studioScale, type DraftStatus, type StudioDraft,
} from "@/lib/creative-studio-drafts";
import { checkSummary, runChecks, withLogo, withPrice, type CheckItem } from "@/lib/creative-studio-check";
import { apiFetch } from "@/lib/api";
import { CheckGate, CheckStrip, ResizeModal, useChecks, type ExportAction } from "./check-panel";
import { TEMPLATE_SORTS, fillFromProject, fillSummary, ratioLabel, ratioOptions, sortTemplates, type FillData, type TemplateSort } from "@/lib/creative-studio-presets";
import { studioWrite } from "./use-studio";
import { useDrafts, useTemplates } from "./use-drafts";
import { useReferences } from "./use-references";
import { PsModal } from "./ps-jobs";
import { CopySetsModal } from "./copy-sets";
import { ToneModal } from "./tone-modal";
import { FreepikPsModal } from "./freepik-ps";
import { ExportMenu, type ExportItem } from "./export-menu";
import { Popover } from "@/components/popover";
import type { PaletteColor } from "@/lib/creative-studio-palette";
import { uploadedOf, useBrandFonts } from "./use-type";
import { resizeWord, type WordSpec } from "@/lib/letter-set";
import { drawWord, storeWord, storedSet, type DrawnWord } from "./word-render";
import type { NamedSet } from "./letter-ui";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

const CardDesigner = dynamic(() => import("@/components/card-designer").then((m) => m.CardDesigner), {
  ssr: false, loading: () => <LoadingState label={tr("กำลังเปิดผืนผ้าใบ…", "Opening canvas…")} />,
});

const WordModal = dynamic(() => import("./letter-ui").then((m) => m.WordModal), { ssr: false });

/** ชื่อสถานะ/การเรียงภาษาอังกฤษ (ข้อมูลกลางมีแต่ภาษาไทย) */
const STATUS_EN: Record<string, string> = { draft: "Draft", review: "In review", approved: "Approved", changes: "Needs edits" };
const SORT_EN: Record<string, string> = { uses: "Most used", recent: "Recent", name: "Name" };

const img = (key: string | null, w = 400) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : "");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sizeLabel = (s: StudioSize) => `${studioSizeLabel(s)} ${s.w}×${s.h}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const ratioOf = (url: string) => new Promise<number>((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth / Math.max(1, im.naturalHeight)); im.onerror = () => res(1); im.src = url; });

type Work = Record<string, { docs: Record<string, CardDoc>; base: string }>;

export function DraftBoard({ project, phone, defaultSizes, insert = null, onInserted }: {
  project: StudioListRow; phone: boolean; defaultSizes: StudioSize[];
  /** รอบ 5: ชิ้นจากแท็บตัวหนังสือที่รอใส่ลงแบบร่างที่เปิดอยู่ */
  insert?: DraftInsert | null; onInserted?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const api = useDrafts(project.id);
  const refsApi = useReferences(project.id);
  const { drafts, can } = api;
  const [selId, setSelId] = useState<string | null>(null);
  const [sizeKey, setSizeKey] = useState<string | null>(null);
  /** งานที่ยังไม่บันทึก ต่อเวอร์ชัน (base = updated_at ตอนเริ่มแก้ · ใช้กันบันทึกทับคนอื่น) */
  const [work, setWork] = useState<Work>({});
  const [newOpen, setNewOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [psOpen, setPsOpen] = useState(false);
  const [sizesOpen, setSizesOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [phoneEdit, setPhoneEdit] = useState(false);
  /** คำจากชุดตัวอักษร A–Z (el = แก้คำเดิม · ไม่มี = วางคำใหม่) */
  const [wordBox, setWordBox] = useState<{ api: CardDesignerAddApi; el?: CardEl } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** รอบ 5: ฟอนต์แบรนด์ (ทะเบียนฟอนต์) — ใช้บนผืนผ้าใบ + เช็กสิทธิ์ก่อนส่งออก */
  const fontsApi = useBrandFonts();
  const uploadedFonts = useMemo(() => uploadedOf(fontsApi.fonts), [fontsApi.fonts]);
  useCardFonts(uploadedFonts);
  /** รอบ 6: ป๊อปตรวจก่อนส่งออก · จัดขนาดอื่น · ชิ้นที่ผลตรวจชี้ */
  const [gate, setGate] = useState<{ action: ExportAction; go: () => void } | null>(null);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  /** รอบ 10: AI เขียนข้อความทั้งแบนเนอร์ */
  const [copyOpen, setCopyOpen] = useState(false);
  /** รอบ 12: โทนสี · ชุดสีที่ส่งต่อให้ป๊อป Photoshop */
  const [toneOpen, setToneOpen] = useState(false);
  const [psPalette, setPsPalette] = useState<PaletteColor[] | null>(null);
  /** รอบ 13: Freepik → Photoshop */
  const [fpOpen, setFpOpen] = useState(false);

  const draft = drafts.find((d) => d.id === selId) ?? null;
  useEffect(() => {
    if (!api.loading && (!selId || !drafts.some((d) => d.id === selId))) setSelId(drafts[drafts.length - 1]?.id ?? null);
  }, [api.loading, drafts, selId]);
  const size = draft ? (draft.sizes.find((s) => s.key === sizeKey) ?? draft.sizes[0] ?? null) : null;

  const docsOf = useCallback((d: StudioDraft) => work[d.id]?.docs ?? d.docs, [work]);
  const isDirty = useCallback((d: StudioDraft) => !!work[d.id] && !same(work[d.id].docs, d.docs), [work]);
  const anyDirty = drafts.some(isDirty);
  useEffect(() => {
    if (!anyDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [anyDirty]);

  const doc = draft && size ? docsOf(draft)[size.key] ?? null : null;
  const draftRef = useRef(draft); draftRef.current = draft;
  const setDoc = useCallback((next: CardDoc) => {
    const d = draftRef.current; if (!d || !size) return;
    setWork((w) => ({ ...w, [d.id]: { docs: { ...(w[d.id]?.docs ?? d.docs), [size.key]: next }, base: w[d.id]?.base ?? d.updated_at } }));
  }, [size]);

  // ── รอบ 5: ใส่ชิ้นจากแท็บตัวหนังสือลงแบบร่างที่เปิดอยู่ (ยังไม่บันทึก · ย้อนได้) ──
  const handledInsert = useRef<DraftInsert | null>(null);
  useEffect(() => {
    if (!insert || handledInsert.current === insert || api.loading) return;
    if (drafts.length && !doc) return;   // รอเลือกเวอร์ชันล่าสุดก่อน
    handledInsert.current = insert;
    if (!can.edit) { toast.error(t("คุณไม่มีสิทธิ์แก้แบบร่างของโปรเจกต์นี้", "You don't have permission to edit drafts in this project")); onInserted?.(); return; }
    if (!doc) { toast.info(t("ยังไม่มีแบบร่าง — สร้างแบบร่างก่อน แล้วกลับไปกดใส่อีกครั้ง", "No draft yet — create a draft first, then insert again")); onInserted?.(); return; }
    const before = doc;
    const el: CardEl = insert.kind === "text" ? newTextEl(doc, insert.text, { font: insert.font }) : newImageEl(doc, `r2:${insert.r2Key}`, insert.ratio);
    setDoc({ ...doc, els: [...doc.els, el] });
    toast.undo(t(
      `ใส่${insert.kind === "text" ? "ข้อความ" : "ตัวหนังสือศิลป์"}ลง ${draftRef.current?.name ?? "แบบร่าง"}${size ? ` (${size.label})` : ""} แล้ว — ยังไม่บันทึก`,
      `Added ${insert.kind === "text" ? "text" : "lettering"} to ${draftRef.current?.name ?? "draft"}${size ? ` (${studioSizeLabel(size)})` : ""} — not saved yet`,
    ), () => setDoc(before), { ms: 8000 });
    onInserted?.();
  }, [insert, api.loading, drafts.length, doc, can.edit, setDoc, size, toast, onInserted, t]);

  // ── รอบ 6: ตรวจก่อนส่ง (ตรวจสดทุกครั้งที่แก้ · ข้อมูลตั้งต้นโหลดครั้งเดียว) ──
  const checksApi = useChecks(project.id, draft?.id ?? null);
  const checkCtx = checksApi.data?.ctx ?? null;
  const checkItems: CheckItem[] = useMemo(() => {
    if (!draft || !checkCtx) return [];
    // ฟอนต์ล่าสุดจากทะเบียน (แก้สิทธิ์ในแท็บตัวหนังสือแล้วเห็นทันที)
    const fonts = fontsApi.fonts.length ? fontsApi.fonts.map((f) => ({ id: f.id, name: f.name, license: f.license })) : checkCtx.fonts;
    return runChecks(docsOf(draft), draft.sizes, { ...checkCtx, fonts });
  }, [draft, checkCtx, docsOf, fontsApi.fonts]);
  const resizeTargets = useMemo(() => (draft && size ? draft.sizes.filter((s) => s.key !== size.key) : []), [draft, size]);
  /** ก่อนส่งออก/ส่งตรวจ: ผ่าน = ไปต่อ · ไม่ผ่าน = ป๊อปตรวจ (ข้อต้องแก้ไปต่อไม่ได้ · ข้อเตือนข้ามได้พร้อมเหตุผล) */
  const guardChecks = (action: ExportAction, go: () => void) => {
    if (!checkCtx) { toast.warning(checksApi.error ? t(`ตรวจไม่ได้: ${checksApi.error}`, `Can't check: ${checksApi.error}`) : t("กำลังเตรียมตัวตรวจ ลองอีกครั้ง", "Preparing checks — try again")); if (checksApi.error) void checksApi.reload(); return; }
    const s = checkSummary(checkItems);
    if (!s.block.length && !s.warn.length) go(); else setGate({ action, go });
  };
  /** ปุ่ม "แก้ให้" — แก้งานในหน้า (ยังไม่บันทึก) · ย้อนได้จากแจ้งผล */
  const applyFix = async (item: CheckItem) => {
    const d = draftRef.current; const fix = item.fix; if (!d || !fix) return;
    if (fix.kind === "focus") { setSizeKey(fix.spot.sizeKey); setFocus({ id: fix.spot.elId, n: Date.now() }); if (phone) setPhoneEdit(true); return; }
    if (!can.edit) { toast.error(t("คุณไม่มีสิทธิ์แก้แบบร่างนี้", "You don't have permission to edit this draft")); return; }
    const cur = docsOf(d);
    let next = cur;
    if (fix.kind === "logo") {
      const key = checkCtx?.logoKey; if (!key) return;
      const ratio = await ratioOf(img(key, 400));
      next = { ...cur };
      for (const s of d.sizes) if (fix.sizeKeys.includes(s.key) && cur[s.key]) next[s.key] = withLogo(cur[s.key], s, key, ratio);
    } else if (fix.kind === "price") next = withPrice(cur, fix.from, fix.to);
    setWork((w) => ({ ...w, [d.id]: { docs: next, base: w[d.id]?.base ?? d.updated_at } }));
    toast.undo(t(`${item.fixLabel} แล้ว — ยังไม่บันทึก`, `${item.fixLabel} — done, not saved yet`), () => setWork((w) => ({ ...w, [d.id]: { docs: cur, base: w[d.id]?.base ?? d.updated_at } })), { ms: 8000 });
  };

  // ── บันทึก (ย้อนได้) ──
  const patch = async (d: StudioDraft, body: Record<string, unknown>) => {
    const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${d.id}`, "PATCH", body);
    api.upsert(j.data);
    return j.data;
  };
  const save = async () => {
    const d = draftRef.current; if (!d || !work[d.id]) return;
    const before = d.docs, docs = work[d.id].docs;
    try {
      const saved = await patch(d, { docs, expected_updated_at: work[d.id].base });
      setWork((w) => { const n = { ...w }; delete n[d.id]; return n; });
      toast.undo(t(`บันทึก ${d.name} แล้ว`, `Saved ${d.name}`), async () => {
        try { await patch(saved, { docs: before, expected_updated_at: saved.updated_at }); toast.success(t("ย้อนการบันทึกแล้ว", "Save undone")); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) {
      const msg = (e as Error).message;
      if (/โหลดใหม่|reload first/i.test(msg)) toast.action(msg, t("โหลดใหม่", "Reload"), () => { setWork((w) => { const n = { ...w }; delete n[d.id]; return n; }); void api.reload(); });
      else toast.error(msg);
    }
  };
  const discard = () => { const d = draftRef.current; if (d) setWork((w) => { const n = { ...w }; delete n[d.id]; return n; }); };

  const create = async (body: Record<string, unknown>) => {
    const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/${project.id}/drafts`, "POST", body);
    api.upsert(j.data); setSelId(j.data.id); setSizeKey(null);
    return j.data;
  };
  /** ข้อ 3: บันทึกเป็นเวอร์ชันใหม่ — งานที่ยังไม่บันทึกไปอยู่เวอร์ชันใหม่ เวอร์ชันเดิมไม่เปลี่ยน */
  const saveAsNew = async () => {
    const d = draftRef.current; if (!d) return;
    setBusy("copy");
    try {
      const pending = work[d.id]?.docs;
      const nd = await create({ mode: "copy", source_id: d.id });
      if (pending) {
        const withWork = await patch(nd, { docs: pending });
        setWork((w) => { const n = { ...w }; delete n[d.id]; return n; });
        void withWork;
      }
      toast.undo(t(
        `สร้าง ${nd.name} จาก ${d.name} แล้ว${pending ? " (งานที่ยังไม่บันทึกอยู่ในเวอร์ชันใหม่)" : ""}`,
        `Created ${nd.name} from ${d.name}${pending ? " (unsaved work moved to the new version)" : ""}`,
      ), async () => {
        try { await studioWrite(`/api/studio/drafts/${nd.id}`, "DELETE"); api.drop(nd.id); setSelId(d.id); if (pending) setWork((w) => ({ ...w, [d.id]: { docs: pending, base: d.updated_at } })); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const setStatus = async (to: DraftStatus) => {
    const d = draftRef.current; if (!d) return;
    if (isDirty(d) && to === "review") { toast.warning(t("บันทึกงานก่อนส่งตรวจ", "Save your work before sending for review")); return; }
    if (to === "review") { guardChecks("review", () => void (checksApi.data?.task ? submitReview(d) : doSetStatus(d, to))); return; }
    await doSetStatus(d, to);
  };
  const doSetStatus = async (d: StudioDraft, to: DraftStatus) => {
    const from = d.status;
    try {
      await patch(d, { status: to });
      void checksApi.reload();
      toast.undo(t(
        `เปลี่ยนเป็น "${draftStatusInfo(to).th}" แล้ว${checksApi.data?.subtask ? " (งานย่อยในใบงานเปลี่ยนตาม)" : ""}`,
        `Changed to "${STATUS_EN[to] ?? draftStatusInfo(to).th}"${checksApi.data?.subtask ? " (task subtask updated too)" : ""}`,
      ), async () => {
        try { const cur = drafts.find((x) => x.id === d.id) ?? d; await patch(cur, { status: from }); void checksApi.reload(); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  /** รอบ 6 ข้อ 3: ส่งตรวจในคิวใบงาน Creative — รูป JPG ทุกขนาด → งานย่อย "รออนุมัติ" (ย้อน = ถอนกลับเป็นร่าง → ยกเลิกงานย่อย) */
  const submitReview = async (d: StudioDraft) => {
    setBusy("review");
    try {
      const { cardToPngBlob } = await import("@/lib/gift-card-png");
      const images: { r2_key: string; file_name: string; label: string }[] = [];
      for (const s of d.sizes) {
        const jpg = await toJpg(await cardToPngBlob(d.docs[s.key], studioScale(s)), d.docs[s.key].bg.color);
        const name = `${project.name} ${d.name} ${s.label} ${s.w}x${s.h}.jpg`.replace(/[\\/:*?"<>|]/g, "-");
        const fd = new FormData(); fd.append("file", new File([jpg], name, { type: "image/jpeg" })); fd.append("folder", "studio-review"); fd.append("no_library", "1");
        const up = await (await apiFetch("/api/admin/upload", { method: "POST", body: fd })).json().catch(() => ({}));
        if (!up.r2_key) throw new Error(up.error || t(`อัปรูป ${s.label} ไม่สำเร็จ`, `Failed to upload ${studioSizeLabel(s)} image`));
        images.push({ r2_key: up.r2_key, file_name: name, label: s.label });
      }
      const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${d.id}/review`, "POST", { images });
      api.upsert(j.data); void checksApi.reload();
      const tk = checksApi.data?.task;
      toast.undo(t(
        `ส่งตรวจแล้ว — งานย่อยรออนุมัติในใบงาน ${tk?.task_no ?? ""} ${tk?.title ?? ""}`,
        `Sent for review — subtask awaiting approval in task ${tk?.task_no ?? ""} ${tk?.title ?? ""}`,
      ).trim(), async () => {
        try { await patch(j.data, { status: "draft" }); void checksApi.reload(); toast.success(t("ถอนการส่งตรวจแล้ว", "Review submission withdrawn")); } catch (e) { toast.error((e as Error).message); }
      }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message || t("ส่งตรวจไม่สำเร็จ", "Failed to send for review")); }
    finally { setBusy(null); }
  };
  const remove = async () => {
    const d = draftRef.current; if (!d) return;
    setBusy("del");
    try {
      await studioWrite(`/api/studio/drafts/${d.id}`, "DELETE");
      api.drop(d.id); setDelOpen(false);
      toast.undo(t(`ย้าย ${d.name} ไปถังขยะแล้ว`, `Moved ${d.name} to trash`), async () => {
        try { const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${d.id}`, "PATCH", { restore: true }); api.upsert(j.data); setSelId(d.id); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  // ── ข้อ 2 + รอบ 6 ข้อ 4–6: สร้างขนาดอื่นจากขนาดที่เปิดอยู่ — เลือกแบบจัดต่อขนาดในป๊อป (ทับขนาดอื่นในหน้า ยังไม่บันทึก · ย้อนได้) ──
  // รอบ 10: ใส่ชุดข้อความ (ทุกขนาดที่เลือก) — ยังไม่บันทึก · ย้อนได้
  const applyCopy = (next: Record<string, CardDoc>, label: string) => {
    const d = draftRef.current; if (!d) return;
    const cur = docsOf(d);
    setWork((w) => ({ ...w, [d.id]: { docs: next, base: w[d.id]?.base ?? d.updated_at } }));
    toast.undo(t(`${label} — ยังไม่บันทึก`, `${label} — not saved yet`), () => {
      setWork((w) => ({ ...w, [d.id]: { docs: cur, base: w[d.id]?.base ?? d.updated_at } }));
    }, { ms: 10000 });
  };
  const copyModal = draft && size && copyOpen && (
    <CopySetsModal open onClose={() => setCopyOpen(false)} draftId={draft.id} sizes={draft.sizes} docs={docsOf(draft)} sizeKey={size.key}
      brandId={project.brand_id} projectId={project.id} phone={phone} onApply={applyCopy} />
  );
  const toneModal = draft && size && toneOpen && (
    <ToneModal open onClose={() => setToneOpen(false)} sizes={draft.sizes} docs={docsOf(draft)} sizeKey={size.key} brandId={project.brand_id}
      refs={refsApi.refs} fromRefId={draft.from_ref_id} products={project.products} phone={phone} onApply={applyCopy}
      onSendPs={(colors) => { setPsPalette(colors); guardChecks("photoshop", () => setPsOpen(true)); }} />
  );
  const applyResize = (fresh: Record<string, CardDoc>) => {
    const d = draftRef.current; if (!d || !size) return;
    const cur = docsOf(d);
    setWork((w) => ({ ...w, [d.id]: { docs: { ...cur, ...fresh }, base: w[d.id]?.base ?? d.updated_at } }));
    setResizeOpen(false);
    toast.undo(t(
      `จัด ${Object.keys(fresh).length} ขนาดตาม "${size.label}" แล้ว — เปิดดูแต่ละขนาดแล้วเกลี่ยต่อ (ยังไม่บันทึก)`,
      `Laid out ${Object.keys(fresh).length} sizes from "${studioSizeLabel(size)}" — open each size to fine-tune (not saved yet)`,
    ), () => {
      setWork((w) => ({ ...w, [d.id]: { docs: cur, base: w[d.id]?.base ?? d.updated_at } }));
    }, { ms: 10000 });
  };

  // ── ข้อ 7: PNG / JPG ทุกขนาด ──
  const exportAll = async (fmt: "png" | "jpg") => {
    const d = draftRef.current; if (!d) return;
    setBusy("png");
    try {
      const { cardToPngBlob } = await import("@/lib/gift-card-png");
      const docs = docsOf(d);
      for (const s of d.sizes) {
        let blob = await cardToPngBlob(docs[s.key], studioScale(s));
        if (fmt === "jpg") blob = await toJpg(blob, docs[s.key].bg.color);
        downloadBlob(blob, `${project.name} ${d.name} ${s.label} ${s.w}x${s.h}.${fmt}`.replace(/[\\/:*?"<>|]/g, "-"));
      }
      toast.success(t(`บันทึกรูป ${d.sizes.length} ขนาดแล้ว — ดูในโฟลเดอร์ดาวน์โหลด`, `Saved images in ${d.sizes.length} sizes — check your Downloads folder`));
    } catch (e) { toast.error((e as Error).message || t("สร้างรูปไม่สำเร็จ (ลองใช้ Chrome/Edge)", "Failed to create image (try Chrome/Edge)")); }
    finally { setBusy(null); }
  };

  // ── ข้อ 4: ช่องเสริมในแท็บ "เพิ่ม" ──
  const readOf = refsApi.refs.find((r) => r.id === draft?.from_ref_id)?.ai_result ?? null;
  const wordSets = (): NamedSet[] => {
    const out: NamedSet[] = [], add = (key: string, name: string, set: NamedSet["set"] | null | undefined) => { if (set && !out.some((x) => x.set.src === set.src)) out.push({ key, name, set }); };
    add("el", t("ชุดของคำนี้", "This word's set"), wordBox?.el?.word);
    if (draft) for (const d of Object.values(docsOf(draft))) for (const e of d.els) if (e.word) add(e.word.src, t(`ชุดของคำ "${e.word.text}"`, `Set of "${e.word.text}"`), e.word);
    return out;
  };
  const placeWord = async (spec: WordSpec, drawn: DrawnWord, scale: number) => {
    if (!wordBox) return;
    const { api: a, el } = wordBox, word = await storedSet(spec), src = await storeWord(drawn), name = t("คำ: ", "Word: ") + spec.text.replace(/\s+/g, " ").trim();
    if (el?.word) {
      const old = await drawWord(el.word), k = old ? Math.min(el.w / old.w, el.h / old.h) : 1;
      const box = resizeWord(el, old && k > 0 ? el.w / k : drawn.w, drawn, scale, a.doc);
      a.commit({ ...a.doc, els: a.doc.els.map((x) => (x.id === el.id ? { ...x, ...box, src, word, name } : x)) });
    } else {
      const n = newImageEl(a.doc, src, drawn.w / drawn.h);
      a.add([{ ...n, ...resizeWord(n, n.w, { w: n.w, h: n.h }, scale * 2, a.doc), word, name }]);   // คำ = หัวข้อ ใหญ่กว่ารูปทั่วไป (~70% ของผืนงาน)
    }
    setWordBox(null);
  };
  const wordModal = wordBox && <WordModal sets={wordSets()} initial={wordBox.el?.word} brandId={project.brand_id} sizable onSave={placeWord} onClose={() => setWordBox(null)}
    refImages={refsApi.refs.filter((r) => r.r2_key).slice(0, 8).map((r) => img(r.r2_key, 800))} />;
  const addSlot = (a: CardDesignerAddApi) => (
    <AddSlot api={a} onWord={() => setWordBox({ api: a })} products={project.products} refs={refsApi.refs.map((r) => ({ id: r.id, key: r.r2_key, title: r.title }))} palette={readOf?.palette ?? []} />
  );

  if (api.loading) return <LoadingState variant="cards" rows={3} />;
  if (api.error) return <ErrorState title={t("โหลดแบบร่างไม่ได้", "Couldn't load drafts")} hint={api.error} onRetry={() => void api.reload()} />;

  const newModal = (
    <NewDraftModal open={newOpen} onClose={() => setNewOpen(false)} project={project} defaultSizes={defaultSizes}
      refs={refsApi.refs.filter((r) => r.ai_result).map((r) => ({ id: r.id, key: r.r2_key, title: r.title }))}
      onCreate={async ({ _fill, _fillFrom, ...body }) => {
        const d = await create(body); setNewOpen(false);
        // รอบ 7 ข้อ 2: เติมของโปรเจกต์นี้ลงแม่แบบ (ไม่ใช้ AI · ยังไม่บันทึก · ย้อนได้)
        if (body.mode === "template" && _fill) {
          const r = fillFromProject(d.docs, d.sizes, (_fillFrom as FillData | null) ?? null, {
            products: project.products, prices: checkCtx?.prices ?? [], logoKey: checkCtx?.logoKey ?? null,
          });
          if (r.changes.length) {
            setWork((w) => ({ ...w, [d.id]: { docs: r.docs, base: d.updated_at } }));
            toast.undo(t(`สร้าง ${d.name} จากแม่แบบ · ${fillSummary(r.changes)} — ตรวจแล้วกดบันทึก`, `Created ${d.name} from template · ${fillSummary(r.changes)} — review, then save`), () => setWork((w) => { const n = { ...w }; delete n[d.id]; return n; }), { ms: 10000 });
            return;
          }
        }
        toast.success(t(`สร้าง ${d.name} แล้ว`, `Created ${d.name}`));
      }} />
  );

  if (!drafts.length) {
    return (
      <div className="space-y-3">
        <EmptyState icon={<Icon name="palette" />} title={t("ยังไม่มีแบบร่าง", "No drafts yet")} hint={t("เริ่มจากผืนผ้าใบเปล่า จากผังรูปตัวอย่างที่ AI อ่านแล้ว หรือจากแม่แบบของแบรนด์", "Start from a blank canvas, an AI-read reference layout, or a brand template")}
          action={can.edit ? { label: t("แบบร่างใหม่", "New draft"), onClick: () => setNewOpen(true) } : undefined} />
        <div className="text-center"><button type="button" className="text-sm text-violet-600 hover:underline" onClick={() => setHelpOpen(true)}>{t("วิธีใช้แบบร่าง", "How to use drafts")}</button> · <a href={studioLessonHref(2)} target="_blank" rel="noreferrer" className="text-sm text-violet-600 hover:underline">{t("บทเรียน Studio ทีละขั้น", "Step-by-step Studio lesson")}</a></div>
        {newModal}
        <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    );
  }

  const st = draft ? draftStatusInfo(draft.status) : null;
  const stLabel = (s: { key: string; th: string }) => t(s.th, STATUS_EN[s.key] ?? s.th);
  const dirty = draft ? isDirty(draft) : false;
  const statusButtons = draft && (
    <>
      {can.edit && (draft.status === "draft" || draft.status === "changes") && <button type="button" className={phone ? "inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-violet-600 px-3 text-[14px] font-medium text-white hover:bg-violet-700" : "inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700"} onClick={() => void setStatus("review")}><Icon name="send" /> {t("ส่งตรวจ", "Send for review")}</button>}
      {can.approve && draft.status === "review" && <>
        <button type="button" className={btn} onClick={() => void setStatus("changes")}>{t("ส่งกลับแก้", "Request changes")}</button>
        <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[13px] font-medium text-white hover:bg-emerald-700" onClick={() => void setStatus("approved")}><Icon name="check" /> {t("อนุมัติ", "Approve")}</button>
      </>}
      {can.edit && draft.status === "review" && !can.approve && <button type="button" className={btn} onClick={() => void setStatus("draft")}>{t("ถอนกลับเป็นร่าง", "Withdraw to draft")}</button>}
    </>
  );
  // รอบ 7 ข้อ 6: บทเรียนตรงขั้นที่เกี่ยวกับตอนนี้ (อนุมัติแล้ว → 8 · รอตรวจ → 7 · มีข้อต้องแก้ → 5 · ปกติ → 3)
  const lessonStep = !draft ? 2 : draft.status === "approved" ? 8 : draft.status === "review" ? 7 : checkSummary(checkItems).block.length ? 5 : 3;
  const lessonLink = <a href={studioLessonHref(lessonStep)} target="_blank" rel="noreferrer" className="text-violet-600 hover:underline" title={t("เปิดบทเรียนในศูนย์เรียนรู้ ตรงขั้นที่กำลังทำ", "Open the lesson in the Learning Center at the current step")}>{t("บทเรียน", "Lesson")}</a>;
  // รอบ 6: แถบผลตรวจ + ชิปใบงานที่ผูก (ส่งตรวจ = งานย่อยในใบงานนี้)
  const linkedTask = checksApi.data?.task ?? null;
  const linkedSub = checksApi.data?.subtask ?? null;
  const SUB_TH: Record<string, string> = {
    todo: t("ยังไม่ส่ง", "Not submitted"), in_progress: t("กำลังทำ", "In progress"), submitted: t("รออนุมัติ", "Awaiting approval"),
    approved: t("อนุมัติแล้ว", "Approved"), revision_requested: t("ส่งกลับแก้", "Needs edits"), canceled: t("ยกเลิก", "Canceled"),
  };
  const checkBar = draft && (
    <div className="space-y-1">
      {/* รอบ 7 ข้อ 1: อนุมัติแล้ว + ยังไม่เก็บเป็นแม่แบบ → ชวนเก็บไว้ใช้ซ้ำ (ไม่เก็บเอง กันแม่แบบรก) */}
      {draft.status === "approved" && can.edit && checksApi.data && !checksApi.data.template_id ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
          <Icon name="circle-check" /> <span className="min-w-0 flex-1">{t("อนุมัติแล้ว — เก็บเป็นแม่แบบ ครั้งหน้าทำงานแบบนี้ได้เลยโดยไม่ใช้ AI", "Approved — save it as a template to reuse next time without AI")}</span>
          <button type="button" className={btn} onClick={() => setTplOpen(true)}><Icon name="bookmark" /> {t("เก็บเป็นแม่แบบ", "Save as template")}</button>
        </div>
      ) : <CheckStrip items={checkItems} onFix={(i) => void applyFix(i)} phone={phone} loading={checksApi.loading} error={checksApi.error} canFix={can.edit} soft={draft.status === "draft"} />}
      {linkedTask && (
        <a href={`/tasks?task=${linkedTask.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-violet-700">
          <Icon name="link" /> {t("ส่งตรวจเข้าใบงาน", "Reviews go to task")} {linkedTask.task_no ?? ""} {linkedTask.title ?? ""}{linkedSub ? t(` · งานย่อย: ${SUB_TH[linkedSub.status] ?? linkedSub.status}`, ` · Subtask: ${SUB_TH[linkedSub.status] ?? linkedSub.status}`) : ""}
        </a>
      )}
    </div>
  );
  const checkModals = draft && <>
    {gate && <CheckGate open action={gate.action} items={checkItems} draftId={draft.id} canFix={can.edit}
      onFix={(i) => void applyFix(i)} onClose={() => setGate(null)} onProceed={() => { const g = gate.go; setGate(null); g(); }} />}
    <TemplateSaveModal open={tplOpen} onClose={() => setTplOpen(false)} draft={draft} dirty={dirty} defaultName={`${project.name} ${draft.name}`}
      onSaved={(tp) => {
        setTplOpen(false); void checksApi.reload();
        toast.undo(t(`บันทึกแม่แบบ "${tp.name}" แล้ว — ใช้ได้ที่ "แบบร่างใหม่ › จากแม่แบบ"`, `Saved template "${tp.name}" — use it via "New draft › From template"`), async () => { await studioWrite(`/api/studio/drafts/${tp.id}`, "DELETE"); void checksApi.reload(); });
      }} />
    {resizeOpen && size && doc && <ResizeModal open onClose={() => setResizeOpen(false)} src={doc} from={size} targets={resizeTargets} onApply={(docs) => applyResize(docs)} />}
  </>;

  // ติชม UX 2026-12-05 ข้อ 1: รวม PNG · JPG · Photoshop · Freepik เป็นปุ่มเดียว "ส่งออก" (จำทางล่าสุด — ข้อเสนอ B)
  const exportItems: ExportItem[] = [
    { key: "png", short: "PNG", label: t("รูป PNG ทุกขนาด", "PNG, all sizes"), icon: "photo", disabled: busy === "png", onClick: () => guardChecks("png", () => void exportAll("png")) },
    { key: "jpg", short: "JPG", label: t("รูป JPG ทุกขนาด", "JPG, all sizes"), icon: "photo", disabled: busy === "png", onClick: () => guardChecks("jpg", () => void exportAll("jpg")) },
    { key: "ps", short: "PSD", label: t("ส่งไป Photoshop (PSD แก้ทีละชั้น)", "Send to Photoshop (layered PSD)"), icon: "design", title: t("ส่งไปทำต่อใน Photoshop เป็น PSD แก้ได้ทีละชั้น", "Continue in Photoshop as a layered, editable PSD"), onClick: () => guardChecks("photoshop", () => setPsOpen(true)) },
    ...(can.edit ? [{ key: "fp", short: "Freepik", label: t("Freepik → Photoshop", "Freepik → Photoshop"), icon: "search", title: t("ค้นชิ้นตกแต่งจาก Freepik แล้วส่งเข้า Photoshop ตรง (ไม่เก็บไฟล์ในระบบ)", "Find Freepik decorations and send them straight into Photoshop (not stored in the ERP)"), onClick: () => setFpOpen(true) }] : []),
  ];
  // เมนู ⋯ — ของที่ใช้ไม่บ่อย + ลบ (ย้ายออกจากข้างปุ่มส่งตรวจ กันกดพลาด)
  const moreMenu = draft && can.edit && (
    <Popover align="right" panelClassName="w-56 p-1"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("เมนูเพิ่ม", "More")} title={t("เมนูเพิ่ม", "More")}
          className={`inline-flex ${phone ? "h-10 w-10" : "h-8 w-8"} shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50`}><Icon value="i:dots-vertical" /></button>
      )}>
      {(close) => (
        <div>
          <button type="button" onClick={() => { close(); setTplOpen(true); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"><Icon name="bookmark" /> {t("บันทึกเป็นแม่แบบของแบรนด์", "Save as brand template")}</button>
          <button type="button" onClick={() => { close(); setRenameOpen(true); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"><Icon name="pencil" /> {t("เปลี่ยนชื่อ", "Rename")}</button>
          <button type="button" onClick={() => { close(); setDelOpen(true); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"><Icon name="trash" /> {t("ลบแบบร่างนี้", "Delete this draft")}</button>
        </div>
      )}
    </Popover>
  );

  const sizeChips = draft && (
    <div className="flex flex-wrap items-center gap-1">
      {draft.sizes.map((s) => (
        <button key={s.key} type="button" onClick={() => setSizeKey(s.key)}
          className={`rounded-full border px-2.5 py-0.5 text-[12px] ${size?.key === s.key ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          {sizeLabel(s)}
        </button>
      ))}
      {can.edit && !phone && <button type="button" className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[12px] text-slate-500 hover:bg-slate-50" onClick={() => setSizesOpen(true)}><Icon name="plus" /> {t("ขนาด", "Size")}</button>}
    </div>
  );

  // ── มือถือ ──
  const phoneApi = (d: CardDoc): CardDesignerAddApi => ({ doc: d, add: (els) => setDoc({ ...d, els: [...d.els, ...els] }), commit: setDoc });
  if (phone) {
    return (
      <div className="space-y-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {drafts.map((d) => (
            <button key={d.id} type="button" onClick={() => { setSelId(d.id); setSizeKey(null); }}
              className={`shrink-0 rounded-full border px-3 py-1 text-[13px] ${d.id === draft?.id ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600"}`}>
              {d.name}{isDirty(d) ? " •" : ""}
            </button>
          ))}
          {can.edit && <button type="button" className="shrink-0 rounded-full border border-dashed border-slate-300 px-3 py-1 text-[13px] text-slate-500" onClick={() => setNewOpen(true)}>{t("+ ใหม่", "+ New")}</button>}
        </div>
        {draft && st && <div className="flex items-center gap-2 text-[13px] text-slate-500"><ToneChip tone={st.tone}>{stLabel(st)}</ToneChip>{draft.updated_by_name ? t(`แก้ล่าสุด ${draft.updated_by_name}`, `Last edited by ${draft.updated_by_name}`) : ""}<span className="ml-auto">{lessonLink}</span></div>}
        {sizeChips}
        {checkBar}
        {doc && <div className="rounded-xl bg-slate-100 p-2"><CardPreview doc={doc} className="mx-auto" maxHeight={420} safeArea={size?.safe ?? null} /></div>}
        <div className="grid grid-cols-2 gap-2">
          {can.edit && <button type="button" className={`${btn} h-10 justify-center`} onClick={() => setPhoneEdit(true)}><Icon name="pencil" /> {t("แก้ข้อความ / รูป", "Edit text / images")}</button>}
          {can.edit && <button type="button" className={`${btn} h-10 justify-center`} onClick={() => setCopyOpen(true)}><Icon name="sparkles" /> {t("AI เขียนข้อความ", "AI copy")}</button>}
          {can.edit && <button type="button" className={`${btn} h-10 justify-center`} onClick={() => setToneOpen(true)}><Icon name="palette" /> {t("โทนสี", "Colours")}</button>}
          {can.edit && doc && <button type="button" className={`${btn} h-10 justify-center`} onClick={() => setWordBox({ api: phoneApi(doc) })}><Icon name="typography" /> {t("พิมพ์คำ A–Z", "Type A–Z word")}</button>}
          <ExportMenu items={exportItems} block />
        </div>
        {can.edit && doc && doc.els.some((e) => e.word && !e.locked) && <div className="flex flex-wrap gap-1.5">{doc.els.filter((e) => e.word && !e.locked).map((e) => (
          <button key={e.id} type="button" className={`${btn} h-10 max-w-full`} onClick={() => setWordBox({ api: phoneApi(doc), el: e })}><Icon name="edit" /> <span className="truncate">{t("แก้คำ", "Edit")} “{e.word!.text.replace(/\s+/g, " ").trim()}”</span></button>))}</div>}
        {/* ข้อเสนอ A: ปุ่มหลักติดขอบล่างจอ กดด้วยนิ้วโป้งง่าย (บันทึก · ส่งตรวจ/อนุมัติ · เมนู ⋯) */}
        {draft && (dirty || statusButtons || moreMenu) && (
          <div className="sticky bottom-0 z-20 -mx-3 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white/95 px-3 pt-2 backdrop-blur" style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}>
            {dirty && <><SaveButton onSave={save} label={t("บันทึกงาน", "Save work")} /><button type="button" className={`${btn} h-10`} onClick={discard}>{t("ทิ้งที่แก้", "Discard")}</button></>}
            {moreMenu}
            {statusButtons}
          </div>
        )}
        {newModal}
        {wordModal}
        {draft && doc && (
          <PhoneQuickEdit open={phoneEdit} onClose={() => setPhoneEdit(false)} doc={doc} onChange={setDoc} />
        )}
        {draft && psOpen && <PsModal open onClose={() => { setPsOpen(false); setPsPalette(null); }} draft={draft} dirty={dirty} canEdit={can.edit} canManage={can.manage} phone palette={psPalette} />}
        {copyModal}
        {toneModal}
        {fpOpen && <FreepikPsModal open onClose={() => setFpOpen(false)} projectId={project.id} phone />}
        {checkModals}
      </div>
    );
  }

  // ── PC (แบบ A) ──
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "150px minmax(0,1fr)" }}>
      <aside className="space-y-2">
        <div className="flex items-center justify-between text-[12px] font-medium text-slate-500">{t("แบบร่าง", "Drafts")} <span className="flex gap-2"><button type="button" className="text-violet-600 hover:underline" onClick={() => setHelpOpen(true)}>{t("วิธีใช้", "Help")}</button>{lessonLink}</span></div>
        <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
          {[...drafts].reverse().map((d) => {
            const s = draftStatusInfo(d.status);
            const first = d.sizes[0];
            return (
              <button key={d.id} type="button" onClick={() => { setSelId(d.id); setSizeKey(null); }}
                className={`block w-full rounded-lg border bg-white p-1.5 text-left ${d.id === draft?.id ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`}>
                {first && <CardPreview doc={docsOf(d)[first.key]} width={130} />}
                <div className="mt-1 flex items-center justify-between gap-1 text-[12px]">
                  <span className="truncate font-medium text-slate-700">{d.name}{isDirty(d) ? " •" : ""}</span>
                  <ToneChip tone={s.tone}>{stLabel(s)}</ToneChip>
                </div>
                <div className="text-[11px] text-slate-400">{t(`${d.sizes.length} ขนาด`, `${d.sizes.length} sizes`)}</div>
              </button>
            );
          })}
        </div>
        {can.edit && <button type="button" className={`${btn} w-full justify-center`} onClick={() => setNewOpen(true)}><Icon name="plus" /> {t("แบบร่างใหม่", "New draft")}</button>}
        {drafts.length > 1 && <button type="button" className={`${btn} w-full justify-center`} onClick={() => setCompareOpen(true)}><Icon name="columns" /> {t("เทียบเวอร์ชัน", "Compare")}</button>}
      </aside>

      <section className="min-w-0 space-y-2">
        {draft && st && (
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-800">{draft.name}</h3>
            <ToneChip tone={st.tone}>{stLabel(st)}</ToneChip>
            {can.edit && <button type="button" className="text-slate-400 hover:text-violet-600" title={t("เปลี่ยนชื่อ", "Rename")} onClick={() => setRenameOpen(true)}><Icon name="pencil" /></button>}
            <span className="text-[12px] text-slate-400">{draft.updated_by_name ? t(`แก้ล่าสุด ${draft.updated_by_name}`, `Last edited by ${draft.updated_by_name}`) : ""}</span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {can.edit && <>
                {dirty && <button type="button" className={btn} onClick={discard} title={t("กลับไปเป็นแบบที่บันทึกล่าสุด", "Revert to the last saved version")}>{t("ทิ้งที่แก้", "Discard changes")}</button>}
                <SaveButton onSave={save} disabled={!dirty} size="sm" label={dirty ? t("บันทึก", "Save") : t("บันทึกแล้ว", "Saved")} />
                <button type="button" className={btn} disabled={busy === "copy"} onClick={() => void saveAsNew()} title={t("ก๊อปเป็นเวอร์ชันใหม่ เวอร์ชันนี้ไม่เปลี่ยน", "Copy to a new version; this version stays unchanged")}><Icon name="copy" /> {t("เวอร์ชันใหม่", "New version")}</button>
              </>}
              <ExportMenu items={exportItems} />
              {statusButtons}
              {moreMenu}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-slate-500">{t("ขนาด", "Sizes")}</span>
          {sizeChips}
          {can.edit && draft && draft.sizes.length > 1 && <button type="button" className="text-[12px] text-violet-600 hover:underline" onClick={() => setResizeOpen(true)} title={t("เลือกแบบจัดของแต่ละขนาด ดูตัวอย่างก่อนใช้ (ย้อนได้)", "Pick a layout for each size and preview before applying (undoable)")}>{t("สร้างขนาดอื่นจากขนาดนี้", "Make other sizes from this one")}</button>}
          {can.edit && draft && <span className="ml-auto text-[12px] text-slate-500">{t("เครื่องมือ", "Tools")}</span>}
          {can.edit && draft && <button type="button" className={btn} onClick={() => setCopyOpen(true)} title={t("AI เขียนข้อความทุกกล่องพร้อมกันหลายชุด ดูตัวอย่างก่อนใช้ (ย้อนได้)", "AI writes every text box in several sets — preview before applying (undoable)")}><Icon name="sparkles" /> {t("AI เขียนข้อความ", "AI copy")}</button>}
          {can.edit && draft && <button type="button" className={btn} onClick={() => setToneOpen(true)} title={t("เปลี่ยนโทนสีทั้งแบนเนอร์ ดูตัวอย่างก่อนใช้ (ย้อนได้)", "Change the whole banner's colours — preview first (undoable)")}><Icon name="palette" /> {t("โทนสี", "Colour tones")}</button>}
        </div>
        {checkBar}
        {draft && size && doc && (
          can.edit
            ? <CardDesigner key={`${draft.id}:${size.key}`} value={doc} onChange={setDoc} height={560} lockSize plain uploadFolder="studio" uploadedFonts={uploadedFonts}
                unit={{ per: studioScale(size), label: "px" }} sizeNote={t(`ขนาด ${sizeLabel(size)} px · เพิ่ม/ลดขนาดที่ปุ่ม "+ ขนาด"`, `Size ${sizeLabel(size)} px · add/remove sizes with "+ Size"`)} addSlot={addSlot} elAction={(e) => (e.word ? { label: t("แก้คำ", "Edit the word"), run: (a) => setWordBox({ api: a, el: e }) } : null)} safeArea={size.safe ?? null} focus={focus} />
            : <div className="rounded-xl bg-slate-100 p-3"><CardPreview doc={doc} className="mx-auto" maxHeight={560} safeArea={size.safe ?? null} /></div>
        )}
      </section>

      {newModal}
      {wordModal}
      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      {compareOpen && <CompareModal open onClose={() => setCompareOpen(false)} drafts={drafts} docsOf={docsOf} initialB={draft?.id ?? null} />}
      {draft && psOpen && <PsModal open onClose={() => { setPsOpen(false); setPsPalette(null); }} draft={draft} dirty={dirty} canEdit={can.edit} canManage={can.manage} phone={false} palette={psPalette} />}
      {toneModal}
      {fpOpen && <FreepikPsModal open onClose={() => setFpOpen(false)} projectId={project.id} phone={false} />}
      {copyModal}
      {checkModals}
      {draft && <>
        <RenameModal open={renameOpen} onClose={() => setRenameOpen(false)} title={t("เปลี่ยนชื่อแบบร่าง", "Rename draft")} value={draft.name}
          onSave={async (name) => { const before = draft.name; await patch(draft, { name }); setRenameOpen(false); toast.undo(t("เปลี่ยนชื่อแล้ว", "Renamed"), async () => { const cur = draftRef.current; if (cur) await patch(cur, { name: before }); }); }} />
        <SizesModal open={sizesOpen} onClose={() => setSizesOpen(false)} draft={draft} options={dedupeSizes([...project.sizes, ...defaultSizes])} dirty={dirty}
          onSave={async (sizes) => {
            const before = draft.sizes;
            // ขนาดใหม่ = จัดจากขนาดแรกที่มีอยู่ให้เลย (ไม่ใช่ผืนผ้าใบเปล่า)
            const cur = docsOf(draft); const src = draft.sizes[0] ? cur[draft.sizes[0].key] : null;
            const docs: Record<string, CardDoc> = {};
            for (const s of sizes) docs[s.key] = cur[s.key] ?? (src ? adaptDoc(src, s) : undefined as unknown as CardDoc);
            const saved = await patch(draft, { sizes, docs });
            setWork((w) => { const n = { ...w }; delete n[draft.id]; return n; });
            setSizesOpen(false);
            toast.undo(t("เปลี่ยนขนาดในแบบร่างแล้ว", "Draft sizes updated"), async () => { await patch(saved, { sizes: before, docs: cur }); });
          }} />
        <ConfirmDialog open={delOpen} onClose={() => setDelOpen(false)} onConfirm={() => void remove()} loading={busy === "del"} variant="danger"
          title={t(`ลบ ${draft.name}?`, `Delete ${draft.name}?`)} message={t(`ย้ายไปถังขยะ กู้คืนได้${dirty ? " · งานที่ยังไม่บันทึกในเวอร์ชันนี้จะหาย" : ""}`, `Moves to trash, can be restored${dirty ? " · unsaved work in this version will be lost" : ""}`)} confirmText={t("ย้ายไปถังขยะ", "Move to trash")} />
      </>}
    </div>
  );
}

function dedupeSizes(list: StudioSize[]): StudioSize[] {
  const seen = new Set<string>();
  return list.filter((s) => { const k = `${s.w}x${s.h}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

async function toJpg(png: Blob, bg: string): Promise<Blob> {
  const bmp = await createImageBitmap(png);
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext("2d")!; ctx.fillStyle = bg || "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0);
  return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error(tr("สร้าง JPG ไม่สำเร็จ", "Failed to create JPG")))), "image/jpeg", 0.92));
}

// ── ข้อ 4: รูปสินค้า · รูปตัวอย่าง · คลังกลาง · สีจากรูปตัวอย่าง ──
function AddSlot({ api, onWord, products, refs, palette }: {
  api: CardDesignerAddApi; /** พิมพ์คำจากชุดตัวอักษร */ onWord: () => void; products: StudioListRow["products"]; refs: { id: string; key: string | null; title: string | null }[]; palette: { hex: string; name: string }[];
}) {
  const t = useT();
  const [picker, setPicker] = useState(false);
  const place = async (key: string) => {
    const ratio = await ratioOf(img(key, 800));
    const el: CardEl = newImageEl(api.doc, `r2:${key}`, ratio);
    api.add([el]);
  };
  const prods = products.filter((p) => p.image_key);
  const refImgs = refs.filter((r) => r.key);
  return (
    <div className="space-y-2 rounded-lg border border-violet-100 bg-violet-50/40 p-2">
      {prods.length > 0 && <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{t("รูปสินค้าของโปรเจกต์ (กดเพื่อวาง)", "Project product images (click to place)")}</div>
        <div className="flex flex-wrap gap-1">
          {prods.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <button key={p.id} type="button" title={`${p.code} ${p.name}`} onClick={() => void place(p.image_key!)} className="h-12 w-12 overflow-hidden rounded border border-slate-200 bg-white"><img src={img(p.image_key, 120)} alt={p.code} className="h-full w-full object-cover" /></button>
          ))}
        </div>
      </div>}
      {refImgs.length > 0 && <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{t("รูปตัวอย่าง", "Reference images")}</div>
        <div className="flex flex-wrap gap-1">
          {refImgs.slice(0, 12).map((r) => (
            // eslint-disable-next-line @next/next/no-img-element
            <button key={r.id} type="button" title={r.title ?? ""} onClick={() => void place(r.key!)} className="h-12 w-12 overflow-hidden rounded border border-slate-200 bg-white"><img src={img(r.key, 120)} alt="" className="h-full w-full object-cover" /></button>
          ))}
        </div>
      </div>}
      {palette.length > 0 && <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{t("สีจากรูปตัวอย่าง (กด = ตั้งเป็นสีพื้น)", "Colors from references (click = set as background)")}</div>
        <div className="flex flex-wrap gap-1">
          {palette.map((c) => <button key={c.hex} type="button" title={`${c.name} ${c.hex}`} onClick={() => api.commit({ ...api.doc, bg: { ...api.doc.bg, color: c.hex } })} className="h-6 w-6 rounded border border-slate-300" style={{ background: c.hex }} />)}
        </div>
      </div>}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setPicker(true)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50"><Icon name="library" /> {t("เลือกจากคลังรูปกลาง", "Choose from image library")}</button>
        <button type="button" onClick={onWord} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50"><Icon name="typography" /> {t("พิมพ์คำจากชุดตัวอักษร", "Type with a letter set")}</button>
      </div>
      <AssetPicker open={picker} onClose={() => setPicker(false)} typeFilter="image" multiple title={t("เลือกรูปใส่แบบร่าง", "Choose images for the draft")} favoriteKey="studio-draft"
        onSelect={(assets) => { setPicker(false); for (const a of assets.slice(0, 6)) if (a.r2_key) void place(a.r2_key); }} />
    </div>
  );
}

// ── แบบร่างใหม่ (ข้อ 1 · 5) ──
function NewDraftModal({ open, onClose, project, defaultSizes, refs, onCreate }: {
  open: boolean; onClose: () => void; project: StudioListRow; defaultSizes: StudioSize[];
  refs: { id: string; key: string | null; title: string | null }[];
  onCreate: (body: Record<string, unknown>) => Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const [mode, setMode] = useState<"blank" | "ref" | "template">("blank");
  const [refId, setRefId] = useState<string | null>(null);
  const [tplId, setTplId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const options = useMemo(() => dedupeSizes([...project.sizes, ...defaultSizes]), [project.sizes, defaultSizes]);
  const [picked, setPicked] = useState<string[]>([]);
  const tpl = useTemplates(project.brand_id, open && mode === "template");
  // รอบ 7: กรองสัดส่วน · เรียง · เติมของโปรเจกต์นี้ให้ (ไม่ใช้ AI)
  const [ratio, setRatio] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<TemplateSort>("uses");
  const [fillOn, setFillOn] = useState(true);
  const ratios = useMemo(() => ratioOptions(tpl.list), [tpl.list]);
  const shown = useMemo(() => sortTemplates(tpl.list, tpl.meta, sortBy, ratio), [tpl.list, tpl.meta, sortBy, ratio]);
  useEffect(() => {
    if (!open) return;
    setMode(refs.length ? "ref" : "blank"); setRefId(refs[0]?.id ?? null); setTplId(null); setName("");
    setPicked((project.sizes.length ? project.sizes : options.slice(0, 1)).slice(0, 6).map((s) => s.key));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length >= 6 ? p : [...p, k]));
  const submit = async () => {
    const sizes = options.filter((s) => picked.includes(s.key));
    if (mode !== "template" && !sizes.length) { toast.error(t("เลือกขนาดอย่างน้อย 1 แบบ", "Choose at least 1 size")); return; }
    if (mode === "ref" && !refId) { toast.error(t("เลือกรูปตัวอย่าง", "Choose a reference image")); return; }
    if (mode === "template" && !tplId) { toast.error(t("เลือกแม่แบบ", "Choose a template")); return; }
    try {
      await onCreate(mode === "template" ? { mode, source_id: tplId, name: name || undefined, _fill: fillOn, _fillFrom: (tplId && tpl.meta[tplId]?.source?.fill) || null } :{ mode, sizes, ref_id: refId, name: name || undefined });
    } catch (e) { toast.error((e as Error).message); }
  };
  const removeTpl = async (tp: StudioDraft) => {
    try {
      await studioWrite(`/api/studio/drafts/${tp.id}`, "DELETE");
      tpl.setList((l) => l.filter((x) => x.id !== tp.id));
      toast.undo(t(`ย้ายแม่แบบ "${tp.name}" ไปถังขยะแล้ว`, `Moved template "${tp.name}" to trash`), async () => { await studioWrite(`/api/studio/drafts/${tp.id}`, "PATCH", { restore: true }); void tpl.reload(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const [renaming, setRenaming] = useState<StudioDraft | null>(null);
  const card = (on: boolean) => `rounded-lg border p-2 text-left ${on ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`;
  return (
    <ERPModal open={open} onClose={onClose} title={t("แบบร่างใหม่", "New draft")} size="lg"
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={submit} label={t("สร้างแบบร่าง", "Create draft")} /></div>}>
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-3 gap-2">
          {([
            ["ref", t("จากผังรูปตัวอย่าง", "From reference layout"), "sparkles", t("ใช้กล่อง สี ฟอนต์ ที่ AI อ่านไว้", "Uses boxes, colors and fonts read by AI")],
            ["blank", t("ผืนผ้าใบเปล่า", "Blank canvas"), "square", t("เริ่มวางเอง", "Lay it out yourself")],
            ["template", t("จากแม่แบบ", "From template"), "bookmark", t("แม่แบบของแบรนด์", "Brand templates")],
          ] as const).map(([k, l, ic, sub]) => (
            <button key={k} type="button" className={card(mode === k)} onClick={() => setMode(k)}>
              <div className="flex items-center gap-1.5 font-medium text-slate-800"><Icon name={ic} /> {l}</div>
              <div className="text-[12px] text-slate-500">{sub}</div>
            </button>
          ))}
        </div>
        {mode === "ref" && (refs.length ? (
          <div>
            <div className="mb-1 text-[12px] text-slate-500">{t("รูปตัวอย่างที่ AI อ่านแล้ว", "Reference images read by AI")}</div>
            <div className="flex flex-wrap gap-2">
              {refs.map((r) => (
                // eslint-disable-next-line @next/next/no-img-element
                <button key={r.id} type="button" onClick={() => setRefId(r.id)} className={`h-20 w-20 overflow-hidden rounded-lg border-2 ${refId === r.id ? "border-violet-500" : "border-transparent"}`}><img src={img(r.key, 200)} alt={r.title ?? ""} className="h-full w-full object-cover" /></button>
              ))}
            </div>
          </div>
        ) : <p className="rounded-lg bg-amber-50 p-2 text-[13px] text-amber-800">{t("ยังไม่มีรูปตัวอย่างที่ AI อ่านแล้ว — ไปแท็บ \"รูปตัวอย่าง\" แล้วกด \"AI อ่านรูป\" ก่อน หรือเริ่มจากผืนผ้าใบเปล่า", "No AI-read reference images yet — go to the \"References\" tab and click \"AI read image\" first, or start from a blank canvas")}</p>)}
        {mode === "template" && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[12px] text-slate-500">
              <span>{t(
                `แม่แบบ${!tpl.all && project.brand_name ? `ของ ${project.brand_name}` : "ทุกแบรนด์"}`,
                `Templates${!tpl.all && project.brand_name ? ` of ${project.brand_name}` : " from all brands"}`,
              )}</span>
              {project.brand_id && <button type="button" className="text-violet-600 hover:underline" onClick={() => tpl.setAll(!tpl.all)}>{tpl.all ? t("เฉพาะแบรนด์นี้", "This brand only") : t("ดูทุกแบรนด์", "All brands")}</button>}
            </div>
            {tpl.loading ? <LoadingState label={t("กำลังโหลดแม่แบบ…", "Loading templates…")} /> : tpl.error ? <ErrorState title={t("โหลดแม่แบบไม่ได้", "Couldn't load templates")} hint={tpl.error} onRetry={() => void tpl.reload()} /> : !tpl.list.length
              ? <p className="rounded-lg bg-slate-50 p-2 text-[13px] text-slate-500">{t("ยังไม่มีแม่แบบ — เปิดแบบร่างที่ชอบแล้วกด \"เป็นแม่แบบ\"", "No templates yet — open a draft you like and click \"As template\"")}</p>
              : <>
                <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px]">
                  <button type="button" onClick={() => setRatio(null)} className={`rounded-full border px-2.5 py-0.5 ${!ratio ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>{t("ทุกสัดส่วน", "All ratios")}</button>
                  {ratios.map((r) => (
                    <button key={r} type="button" onClick={() => setRatio(r === ratio ? null : r)} className={`rounded-full border px-2.5 py-0.5 ${ratio === r ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>{r}</button>
                  ))}
                  <span className="ml-auto" />
                  <ERPSelect value={sortBy} onChange={(e) => setSortBy(e.target.value as TemplateSort)} className="h-7 w-auto text-[12px]" aria-label={t("เรียงแม่แบบ", "Sort templates")} options={TEMPLATE_SORTS.map((s) => ({ value: s.key, label: t(s.th, SORT_EN[s.key] ?? s.th) }))} />
                </div>
                {!shown.length && <p className="rounded-lg bg-slate-50 p-2 text-[13px] text-slate-500">{t(`ไม่มีแม่แบบสัดส่วน ${ratio} — กด "ทุกสัดส่วน"`, `No ${ratio} templates — click "All ratios"`)}</p>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {shown.map((tp) => {
                    const m = tpl.meta[tp.id];
                    return (
                    <div key={tp.id} className={card(tplId === tp.id)}>
                      <button type="button" className="block w-full text-left" onClick={() => setTplId(tp.id)}>
                        {tp.sizes[0] && <CardPreview doc={tp.docs[tp.sizes[0].key]} width={150} />}
                        <div className="mt-1 truncate text-[12px] font-medium text-slate-700">{tp.name}</div>
                        <div className="text-[11px] text-slate-400">{tp.sizes.map((s) => ratioLabel(s)).join(" · ")}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {m?.source?.approved ? <ToneChip tone="success">{t("อนุมัติแล้ว", "Approved")}</ToneChip> : <ToneChip tone="neutral">{t("บันทึกเอง", "Saved manually")}</ToneChip>}
                          <ToneChip tone="neutral">{t(`ใช้ ${m?.uses ?? 0} ครั้ง`, `Used ${m?.uses ?? 0}×`)}</ToneChip>
                        </div>
                        {m?.source && <div className="mt-0.5 truncate text-[11px] text-slate-400" title={`${m.source.project_name ?? ""} ${m.source.draft_name}`}>{t("จาก:", "From:")} {m.source.project_name ?? t("โปรเจกต์ที่ลบแล้ว", "Deleted project")} {m.source.draft_name}</div>}
                      </button>
                      <div className="mt-1 flex gap-2 text-[11px]">
                        <button type="button" className="text-slate-500 hover:text-violet-600" onClick={() => setRenaming(tp)}>{t("เปลี่ยนชื่อ", "Rename")}</button>
                        <button type="button" className="text-rose-500 hover:underline" onClick={() => void removeTpl(tp)}>{t("ลบ", "Delete")}</button>
                      </div>
                    </div>
                    );
                  })}
                </div>
                <label className="mt-2 flex items-start gap-2 rounded-lg bg-violet-50 p-2 text-[12px] text-violet-800">
                  <input type="checkbox" className="mt-0.5 accent-violet-600" checked={fillOn} onChange={(e) => setFillOn(e.target.checked)} />
                  <span>{t(
                    `เติมของโปรเจกต์นี้ให้ (ไม่ใช้ AI) — ชื่อ/รหัสสินค้า · ราคาขาย · รูปปกสินค้า · โลโก้แบรนด์ ลงช่องเดิมของแม่แบบ${project.products.length ? "" : " · โปรเจกต์นี้ยังไม่ได้ผูกสินค้า จะเติมได้แค่โลโก้"} · ย้อนได้`,
                    `Fill in this project's content (no AI) — product name/code · price · product cover image · brand logo into the template's slots${project.products.length ? "" : " · no products linked yet, only the logo can be filled"} · undoable`,
                  )}</span>
                </label>
              </>}
          </div>
        )}
        {mode !== "template" && (
          <div>
            <div className="mb-1 text-[12px] text-slate-500">{t("ขนาด (เลือกได้ไม่เกิน 6 · ทำขนาดแรกก่อน แล้วกด \"สร้างขนาดอื่นจากขนาดนี้\")", "Sizes (up to 6 · finish the first size, then click \"Make other sizes from this one\")")}</div>
            <div className="flex flex-wrap gap-1.5">
              {options.map((s) => (
                <label key={s.key} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] ${picked.includes(s.key) ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>
                  <input type="checkbox" className="accent-violet-600" checked={picked.includes(s.key)} onChange={() => toggle(s.key)} /> {sizeLabel(s)}
                </label>
              ))}
            </div>
          </div>
        )}
        <ERPFormField label={t("ชื่อ (ไม่บังคับ — ว่าง = v ตามเลขเวอร์ชัน)", "Name (optional — blank = v + version number)")}><ERPInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></ERPFormField>
      </div>
      {renaming && <RenameModal open onClose={() => setRenaming(null)} title={t("เปลี่ยนชื่อแม่แบบ", "Rename template")} value={renaming.name}
        onSave={async (n) => { const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${renaming.id}`, "PATCH", { name: n }); tpl.setList((l) => l.map((x) => (x.id === j.data.id ? j.data : x))); setRenaming(null); toast.success(t("เปลี่ยนชื่อแล้ว", "Renamed")); }} />}
    </ERPModal>
  );
}

function RenameModal({ open, onClose, title, value, onSave }: { open: boolean; onClose: () => void; title: string; value: string; onSave: (v: string) => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const [v, setV] = useState(value);
  useEffect(() => { if (open) setV(value); }, [open, value]);
  return (
    <ERPModal open={open} onClose={onClose} title={title} size="sm" hasUnsavedChanges={v !== value}
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <SaveButton onSave={async () => { if (!v.trim()) { toast.error(t("ต้องมีชื่อ", "Name is required")); return; } try { await onSave(v.trim()); } catch (e) { toast.error((e as Error).message); } }} disabled={!v.trim() || v === value} /></div>}>
      <ERPFormField label={t("ชื่อ", "Name")}><ERPInput value={v} onChange={(e) => setV(e.target.value)} maxLength={120} error={!v.trim()} /></ERPFormField>
    </ERPModal>
  );
}

function TemplateSaveModal({ open, onClose, draft, dirty, defaultName, onSaved }: { open: boolean; onClose: () => void; draft: StudioDraft; dirty: boolean; defaultName: string; onSaved: (t: StudioDraft) => void }) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState(defaultName);
  useEffect(() => { if (open) setName(defaultName); }, [open, defaultName]);
  return (
    <ERPModal open={open} onClose={onClose} title={t("บันทึกเป็นแม่แบบ", "Save as template")} size="sm"
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <SaveButton label={t("บันทึกแม่แบบ", "Save template")} disabled={!name.trim()} onSave={async () => {
          try { const j = await studioWrite<{ data: StudioDraft }>("/api/studio/templates", "POST", { draft_id: draft.id, name: name.trim() }); onSaved(j.data); }
          catch (e) { toast.error((e as Error).message); }
        }} /></div>}>
      <div className="space-y-2 text-sm">
        <ERPFormField label={t("ชื่อแม่แบบ", "Template name")}><ERPInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} error={!name.trim()} /></ERPFormField>
        <p className="text-[12px] text-slate-500">{t(`ก๊อปทุกขนาดของ ${draft.name} ไปเป็นแม่แบบของแบรนด์ · แบบร่างนี้ไม่เปลี่ยน`, `Copies every size of ${draft.name} into a brand template · this draft stays unchanged`)}</p>
        {dirty && <p className="rounded bg-amber-50 p-2 text-[12px] text-amber-800">{t("มีงานที่ยังไม่บันทึก — แม่แบบจะใช้แบบที่บันทึกล่าสุด (บันทึกก่อนถ้าอยากได้งานล่าสุด)", "You have unsaved work — the template uses the last saved version (save first to include your latest work)")}</p>}
      </div>
    </ERPModal>
  );
}

function SizesModal({ open, onClose, draft, options, dirty, onSave }: { open: boolean; onClose: () => void; draft: StudioDraft; options: StudioSize[]; dirty: boolean; onSave: (s: StudioSize[]) => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const all = useMemo(() => dedupeSizes([...draft.sizes, ...options]), [draft.sizes, options]);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { if (open) setPicked(draft.sizes.map((s) => s.key)); }, [open, draft.sizes]);
  const removed = draft.sizes.filter((s) => !picked.includes(s.key));
  return (
    <ERPModal open={open} onClose={onClose} title={t("ขนาดในแบบร่างนี้", "Sizes in this draft")} size="md"
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <SaveButton disabled={!picked.length} onSave={async () => { try { await onSave(all.filter((s) => picked.includes(s.key))); } catch (e) { toast.error((e as Error).message); } }} /></div>}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {all.map((s) => (
            <label key={s.key} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] ${picked.includes(s.key) ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>
              <input type="checkbox" className="accent-violet-600" checked={picked.includes(s.key)} onChange={() => setPicked((p) => (p.includes(s.key) ? p.filter((x) => x !== s.key) : p.length >= 6 ? p : [...p, s.key]))} /> {sizeLabel(s)}
            </label>
          ))}
        </div>
        <p className="text-[12px] text-slate-500">{t("ขนาดที่เพิ่มใหม่ ระบบจัดจากขนาดแรกให้ก่อน · ไม่เกิน 6 ขนาด", "New sizes are laid out from the first size · up to 6 sizes")}</p>
        {removed.length > 0 && <p className="rounded bg-amber-50 p-2 text-[12px] text-amber-800">{t(
          `เอาออก: ${removed.map((s) => s.label).join(", ")} — งานของขนาดนี้จะหาย (กดย้อนกลับได้ทันทีหลังบันทึก)`,
          `Removing: ${removed.map((s) => studioSizeLabel(s)).join(", ")} — work in these sizes will be lost (you can undo right after saving)`,
        )}</p>}
        {dirty && <p className="text-[12px] text-slate-500">{t("งานที่ยังไม่บันทึกจะถูกบันทึกไปพร้อมกัน", "Unsaved work will be saved at the same time")}</p>}
      </div>
    </ERPModal>
  );
}

function CompareModal({ open, onClose, drafts, docsOf, initialB }: { open: boolean; onClose: () => void; drafts: StudioDraft[]; docsOf: (d: StudioDraft) => Record<string, CardDoc>; initialB: string | null }) {
  const t = useT();
  const [bId, setB] = useState(initialB ?? drafts[drafts.length - 1]?.id ?? "");
  const [aId, setA] = useState(() => { const i = drafts.findIndex((d) => d.id === (initialB ?? "")); return drafts[Math.max(0, (i < 0 ? drafts.length - 1 : i) - 1)]?.id ?? ""; });
  const a = drafts.find((d) => d.id === aId), b = drafts.find((d) => d.id === bId);
  const shared = (a?.sizes ?? []).filter((s) => b?.sizes.some((x) => x.w === s.w && x.h === s.h));
  const [sk, setSk] = useState<string | null>(null);
  const s = shared.find((x) => x.key === sk) ?? shared[0];
  const docFor = (d: StudioDraft | undefined) => (d && s ? docsOf(d)[d.sizes.find((x) => x.w === s.w && x.h === s.h)?.key ?? ""] : null);
  const opts = drafts.map((d) => ({ value: d.id, label: `${d.name} · ${t(draftStatusInfo(d.status).th, STATUS_EN[draftStatusInfo(d.status).key] ?? draftStatusInfo(d.status).th)}` }));
  return (
    <ERPModal open={open} onClose={onClose} title={t("เทียบเวอร์ชัน", "Compare")} size="xl">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48"><ERPFormField label={t("ซ้าย", "Left")}><ERPSelect value={aId} onChange={(e) => setA(e.target.value)} options={opts} /></ERPFormField></div>
          <div className="w-48"><ERPFormField label={t("ขวา", "Right")}><ERPSelect value={bId} onChange={(e) => setB(e.target.value)} options={opts} /></ERPFormField></div>
          {shared.length > 1 && <div className="w-56"><ERPFormField label={t("ขนาด", "Size")}><ERPSelect value={s?.key ?? ""} onChange={(e) => setSk(e.target.value)} options={shared.map((x) => ({ value: x.key, label: sizeLabel(x) }))} /></ERPFormField></div>}
        </div>
        {!s ? <p className="text-sm text-slate-500">{t("สองเวอร์ชันนี้ไม่มีขนาดที่ตรงกัน", "These two versions have no matching size")}</p> : (
          <div className="grid grid-cols-2 gap-3">
            {[a, b].map((d, i) => (
              <div key={i} className="rounded-xl bg-slate-100 p-2">
                <div className="mb-1 text-[13px] font-medium text-slate-700">{d?.name}</div>
                {docFor(d) && <CardPreview doc={docFor(d)!} className="mx-auto" maxHeight={520} />}
              </div>
            ))}
          </div>
        )}
      </div>
    </ERPModal>
  );
}

function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const steps = [
    [t("แบบร่างใหม่", "New draft"), t("เลือก \"จากผังรูปตัวอย่าง\" (ต้องให้ AI อ่านรูปก่อน) · \"ผืนผ้าใบเปล่า\" · หรือ \"จากแม่แบบ\" แล้วเลือกขนาด", "Choose \"From reference layout\" (AI must read the image first) · \"Blank canvas\" · or \"From template\", then pick sizes")],
    [t("จัดวาง", "Layout"), t("ลากย้าย ลากมุมย่อ/ขยาย ลากจุดกลมหมุน · ดับเบิลคลิกข้อความเพื่อพิมพ์ · Ctrl+Z ย้อน · แท็บ \"เพิ่ม\" มีรูปสินค้า รูปตัวอย่าง สีจากรูปตัวอย่าง และคลังรูปกลาง", "Drag to move, drag corners to resize, drag the round handle to rotate · double-click text to type · Ctrl+Z to undo · the \"Add\" tab has product images, references, reference colors and the image library")],
    [t("หลายขนาด", "Multiple sizes"), t("ทำขนาดแรกให้เสร็จ → กด \"สร้างขนาดอื่นจากขนาดนี้\" → เปิดแต่ละขนาดแล้วเกลี่ยต่อ · เพิ่ม/ลดขนาดที่ \"+ ขนาด\"", "Finish the first size → click \"Make other sizes from this one\" → open each size to fine-tune · add/remove sizes with \"+ Size\"")],
    [t("บันทึก / เวอร์ชัน", "Save / versions"), t("\"บันทึก\" (Ctrl+S) ทับเวอร์ชันนี้ ย้อนได้จากแจ้งผลมุมจอ · \"เวอร์ชันใหม่\" ก๊อปไปเป็นเวอร์ชันถัดไป ของเดิมไม่เปลี่ยน · \"เทียบเวอร์ชัน\" ดูคู่กัน", "\"Save\" (Ctrl+S) overwrites this version, undoable from the corner notice · \"New version\" copies to the next version, the original stays · \"Compare versions\" shows them side by side")],
    [t("ส่งงาน", "Submit"), t("\"ส่งตรวจ\" → หัวหน้ากด \"อนุมัติ\" หรือ \"ส่งกลับแก้\" · \"PNG/JPG\" บันทึกรูปทุกขนาด · \"เป็นแม่แบบ\" เก็บไว้ใช้กับงานถัดไป", "\"Send for review\" → a lead clicks \"Approve\" or \"Request changes\" · \"PNG/JPG\" saves images in every size · \"As template\" keeps it for the next job")],
  ];
  return (
    <ERPModal open={open} onClose={onClose} title={t("วิธีใช้แบบร่าง", "How to use drafts")} size="md">
      <ol className="space-y-3 text-sm">
        {steps.map(([h, body], i) => (
          <li key={h} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[12px] font-medium text-violet-700">{i + 1}</span>
            <div><div className="font-medium text-slate-800">{h}</div><div className="text-slate-600">{body}</div></div></li>
        ))}
      </ol>
    </ERPModal>
  );
}

/** มือถือ: แก้ข้อความทุกกล่อง + เปลี่ยนรูป (ไม่จัดวาง) */
function PhoneQuickEdit({ open, onClose, doc, onChange }: { open: boolean; onClose: () => void; doc: CardDoc; onChange: (d: CardDoc) => void }) {
  const t = useT();
  const [pick, setPick] = useState<string | null>(null);
  const texts = doc.els.filter((e) => e.kind === "text" && !e.locked);
  const images = doc.els.filter((e) => e.kind === "image" && !e.locked && e.src?.startsWith("r2:"));
  const set = (id: string, p: Partial<CardEl>) => onChange({ ...doc, els: doc.els.map((e) => (e.id === id ? { ...e, ...p } : e)) });
  return (
    <BottomSheet open={open} onClose={onClose} title={t("แก้ข้อความ / รูป", "Edit text / images")} subtitle={t("จัดวางละเอียดทำบนคอม", "Do detailed layout on a computer")}>
      <div className="space-y-3 p-1">
        {texts.map((e, i) => <ERPFormField key={e.id} label={t(`ข้อความ ${i + 1}`, `Text ${i + 1}`)}><ERPTextarea value={e.text ?? ""} rows={2} maxLength={600} onChange={(ev) => set(e.id, { text: ev.target.value })} /></ERPFormField>)}
        {images.length > 0 && <div>
          <div className="mb-1 text-[12px] text-slate-500">{t("รูป (กดเพื่อเปลี่ยน)", "Images (tap to change)")}</div>
          <div className="flex flex-wrap gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {images.map((e) => <button key={e.id} type="button" onClick={() => setPick(e.id)} className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200"><img src={img(e.src!.slice(3), 160)} alt="" className="h-full w-full object-cover" /></button>)}
          </div>
        </div>}
        {!texts.length && !images.length && <p className="text-sm text-slate-500">{t("ขนาดนี้ยังไม่มีข้อความหรือรูปให้แก้", "This size has no text or images to edit yet")}</p>}
        <button type="button" className={`${btn} w-full justify-center`} onClick={onClose}>{t("เสร็จ (กดบันทึกงานด้านล่าง)", "Done (tap Save work below)")}</button>
      </div>
      <AssetPicker open={!!pick} onClose={() => setPick(null)} typeFilter="image" title={t("เปลี่ยนรูป", "Change image")} favoriteKey="studio-draft"
        onSelect={(assets) => { const a = assets[0]; if (pick && a?.r2_key) set(pick, { src: `r2:${a.r2_key}`, vec: undefined, recolor: undefined }); setPick(null); }} />
    </BottomSheet>
  );
}
