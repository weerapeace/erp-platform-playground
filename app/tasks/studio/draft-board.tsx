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
import { studioLessonHref, type StudioListRow, type StudioSize } from "@/lib/creative-studio";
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
import { uploadedOf, useBrandFonts } from "./use-type";

const CardDesigner = dynamic(() => import("@/components/card-designer").then((m) => m.CardDesigner), {
  ssr: false, loading: () => <LoadingState label="กำลังเปิดผืนผ้าใบ…" />,
});

const img = (key: string | null, w = 400) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : "");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sizeLabel = (s: StudioSize) => `${s.label} ${s.w}×${s.h}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const ratioOf = (url: string) => new Promise<number>((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth / Math.max(1, im.naturalHeight)); im.onerror = () => res(1); im.src = url; });

type Work = Record<string, { docs: Record<string, CardDoc>; base: string }>;

export function DraftBoard({ project, phone, defaultSizes, insert = null, onInserted }: {
  project: StudioListRow; phone: boolean; defaultSizes: StudioSize[];
  /** รอบ 5: ชิ้นจากแท็บตัวหนังสือที่รอใส่ลงแบบร่างที่เปิดอยู่ */
  insert?: DraftInsert | null; onInserted?: () => void;
}) {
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
  const [busy, setBusy] = useState<string | null>(null);
  /** รอบ 5: ฟอนต์แบรนด์ (ทะเบียนฟอนต์) — ใช้บนผืนผ้าใบ + เช็กสิทธิ์ก่อนส่งออก */
  const fontsApi = useBrandFonts();
  const uploadedFonts = useMemo(() => uploadedOf(fontsApi.fonts), [fontsApi.fonts]);
  useCardFonts(uploadedFonts);
  /** รอบ 6: ป๊อปตรวจก่อนส่งออก · จัดขนาดอื่น · ชิ้นที่ผลตรวจชี้ */
  const [gate, setGate] = useState<{ action: ExportAction; go: () => void } | null>(null);
  const [resizeOpen, setResizeOpen] = useState(false);
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);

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
    if (!can.edit) { toast.error("คุณไม่มีสิทธิ์แก้แบบร่างของโปรเจกต์นี้"); onInserted?.(); return; }
    if (!doc) { toast.info("ยังไม่มีแบบร่าง — สร้างแบบร่างก่อน แล้วกลับไปกดใส่อีกครั้ง"); onInserted?.(); return; }
    const before = doc;
    const el: CardEl = insert.kind === "text" ? newTextEl(doc, insert.text, { font: insert.font }) : newImageEl(doc, `r2:${insert.r2Key}`, insert.ratio);
    setDoc({ ...doc, els: [...doc.els, el] });
    toast.undo(`ใส่${insert.kind === "text" ? "ข้อความ" : "ตัวหนังสือศิลป์"}ลง ${draftRef.current?.name ?? "แบบร่าง"}${size ? ` (${size.label})` : ""} แล้ว — ยังไม่บันทึก`, () => setDoc(before), { ms: 8000 });
    onInserted?.();
  }, [insert, api.loading, drafts.length, doc, can.edit, setDoc, size, toast, onInserted]);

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
    if (!checkCtx) { toast.warning(checksApi.error ? `ตรวจไม่ได้: ${checksApi.error}` : "กำลังเตรียมตัวตรวจ ลองอีกครั้ง"); if (checksApi.error) void checksApi.reload(); return; }
    const s = checkSummary(checkItems);
    if (!s.block.length && !s.warn.length) go(); else setGate({ action, go });
  };
  /** ปุ่ม "แก้ให้" — แก้งานในหน้า (ยังไม่บันทึก) · ย้อนได้จากแจ้งผล */
  const applyFix = async (item: CheckItem) => {
    const d = draftRef.current; const fix = item.fix; if (!d || !fix) return;
    if (fix.kind === "focus") { setSizeKey(fix.spot.sizeKey); setFocus({ id: fix.spot.elId, n: Date.now() }); if (phone) setPhoneEdit(true); return; }
    if (!can.edit) { toast.error("คุณไม่มีสิทธิ์แก้แบบร่างนี้"); return; }
    const cur = docsOf(d);
    let next = cur;
    if (fix.kind === "logo") {
      const key = checkCtx?.logoKey; if (!key) return;
      const ratio = await ratioOf(img(key, 400));
      next = { ...cur };
      for (const s of d.sizes) if (fix.sizeKeys.includes(s.key) && cur[s.key]) next[s.key] = withLogo(cur[s.key], s, key, ratio);
    } else if (fix.kind === "price") next = withPrice(cur, fix.from, fix.to);
    setWork((w) => ({ ...w, [d.id]: { docs: next, base: w[d.id]?.base ?? d.updated_at } }));
    toast.undo(`${item.fixLabel} แล้ว — ยังไม่บันทึก`, () => setWork((w) => ({ ...w, [d.id]: { docs: cur, base: w[d.id]?.base ?? d.updated_at } })), { ms: 8000 });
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
      toast.undo(`บันทึก ${d.name} แล้ว`, async () => {
        try { await patch(saved, { docs: before, expected_updated_at: saved.updated_at }); toast.success("ย้อนการบันทึกแล้ว"); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("โหลดใหม่")) toast.action(msg, "โหลดใหม่", () => { setWork((w) => { const n = { ...w }; delete n[d.id]; return n; }); void api.reload(); });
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
      toast.undo(`สร้าง ${nd.name} จาก ${d.name} แล้ว${pending ? " (งานที่ยังไม่บันทึกอยู่ในเวอร์ชันใหม่)" : ""}`, async () => {
        try { await studioWrite(`/api/studio/drafts/${nd.id}`, "DELETE"); api.drop(nd.id); setSelId(d.id); if (pending) setWork((w) => ({ ...w, [d.id]: { docs: pending, base: d.updated_at } })); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const setStatus = async (to: DraftStatus) => {
    const d = draftRef.current; if (!d) return;
    if (isDirty(d) && to === "review") { toast.warning("บันทึกงานก่อนส่งตรวจ"); return; }
    if (to === "review") { guardChecks("review", () => void (checksApi.data?.task ? submitReview(d) : doSetStatus(d, to))); return; }
    await doSetStatus(d, to);
  };
  const doSetStatus = async (d: StudioDraft, to: DraftStatus) => {
    const from = d.status;
    try {
      await patch(d, { status: to });
      void checksApi.reload();
      toast.undo(`เปลี่ยนเป็น "${draftStatusInfo(to).th}" แล้ว${checksApi.data?.subtask ? " (งานย่อยในใบงานเปลี่ยนตาม)" : ""}`, async () => {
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
        if (!up.r2_key) throw new Error(up.error || `อัปรูป ${s.label} ไม่สำเร็จ`);
        images.push({ r2_key: up.r2_key, file_name: name, label: s.label });
      }
      const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${d.id}/review`, "POST", { images });
      api.upsert(j.data); void checksApi.reload();
      const t = checksApi.data?.task;
      toast.undo(`ส่งตรวจแล้ว — งานย่อยรออนุมัติในใบงาน ${t?.task_no ?? ""} ${t?.title ?? ""}`.trim(), async () => {
        try { await patch(j.data, { status: "draft" }); void checksApi.reload(); toast.success("ถอนการส่งตรวจแล้ว"); } catch (e) { toast.error((e as Error).message); }
      }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message || "ส่งตรวจไม่สำเร็จ"); }
    finally { setBusy(null); }
  };
  const remove = async () => {
    const d = draftRef.current; if (!d) return;
    setBusy("del");
    try {
      await studioWrite(`/api/studio/drafts/${d.id}`, "DELETE");
      api.drop(d.id); setDelOpen(false);
      toast.undo(`ย้าย ${d.name} ไปถังขยะแล้ว`, async () => {
        try { const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${d.id}`, "PATCH", { restore: true }); api.upsert(j.data); setSelId(d.id); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  // ── ข้อ 2 + รอบ 6 ข้อ 4–6: สร้างขนาดอื่นจากขนาดที่เปิดอยู่ — เลือกแบบจัดต่อขนาดในป๊อป (ทับขนาดอื่นในหน้า ยังไม่บันทึก · ย้อนได้) ──
  const applyResize = (fresh: Record<string, CardDoc>) => {
    const d = draftRef.current; if (!d || !size) return;
    const cur = docsOf(d);
    setWork((w) => ({ ...w, [d.id]: { docs: { ...cur, ...fresh }, base: w[d.id]?.base ?? d.updated_at } }));
    setResizeOpen(false);
    toast.undo(`จัด ${Object.keys(fresh).length} ขนาดตาม "${size.label}" แล้ว — เปิดดูแต่ละขนาดแล้วเกลี่ยต่อ (ยังไม่บันทึก)`, () => {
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
      toast.success(`บันทึกรูป ${d.sizes.length} ขนาดแล้ว — ดูในโฟลเดอร์ดาวน์โหลด`);
    } catch (e) { toast.error((e as Error).message || "สร้างรูปไม่สำเร็จ (ลองใช้ Chrome/Edge)"); }
    finally { setBusy(null); }
  };

  // ── ข้อ 4: ช่องเสริมในแท็บ "เพิ่ม" ──
  const readOf = refsApi.refs.find((r) => r.id === draft?.from_ref_id)?.ai_result ?? null;
  const addSlot = (a: CardDesignerAddApi) => (
    <AddSlot api={a} products={project.products} refs={refsApi.refs.map((r) => ({ id: r.id, key: r.r2_key, title: r.title }))} palette={readOf?.palette ?? []} />
  );

  if (api.loading) return <LoadingState variant="cards" rows={3} />;
  if (api.error) return <ErrorState title="โหลดแบบร่างไม่ได้" hint={api.error} onRetry={() => void api.reload()} />;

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
            toast.undo(`สร้าง ${d.name} จากแม่แบบ · ${fillSummary(r.changes)} — ตรวจแล้วกดบันทึก`, () => setWork((w) => { const n = { ...w }; delete n[d.id]; return n; }), { ms: 10000 });
            return;
          }
        }
        toast.success(`สร้าง ${d.name} แล้ว`);
      }} />
  );

  if (!drafts.length) {
    return (
      <div className="space-y-3">
        <EmptyState icon={<Icon name="palette" />} title="ยังไม่มีแบบร่าง" hint="เริ่มจากผืนผ้าใบเปล่า จากผังรูปตัวอย่างที่ AI อ่านแล้ว หรือจากแม่แบบของแบรนด์"
          action={can.edit ? { label: "แบบร่างใหม่", onClick: () => setNewOpen(true) } : undefined} />
        <div className="text-center"><button type="button" className="text-sm text-violet-600 hover:underline" onClick={() => setHelpOpen(true)}>วิธีใช้แบบร่าง</button> · <a href={studioLessonHref(2)} target="_blank" rel="noreferrer" className="text-sm text-violet-600 hover:underline">บทเรียน Studio ทีละขั้น</a></div>
        {newModal}
        <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>
    );
  }

  const st = draft ? draftStatusInfo(draft.status) : null;
  const dirty = draft ? isDirty(draft) : false;
  const statusButtons = draft && (
    <>
      {can.edit && (draft.status === "draft" || draft.status === "changes") && <button type="button" className={btn} onClick={() => void setStatus("review")}><Icon name="send" /> ส่งตรวจ</button>}
      {can.approve && draft.status === "review" && <>
        <button type="button" className={btn} onClick={() => void setStatus("changes")}>ส่งกลับแก้</button>
        <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[13px] font-medium text-white hover:bg-emerald-700" onClick={() => void setStatus("approved")}><Icon name="check" /> อนุมัติ</button>
      </>}
      {can.edit && draft.status === "review" && !can.approve && <button type="button" className={btn} onClick={() => void setStatus("draft")}>ถอนกลับเป็นร่าง</button>}
    </>
  );
  // รอบ 7 ข้อ 6: บทเรียนตรงขั้นที่เกี่ยวกับตอนนี้ (อนุมัติแล้ว → 8 · รอตรวจ → 7 · มีข้อต้องแก้ → 5 · ปกติ → 3)
  const lessonStep = !draft ? 2 : draft.status === "approved" ? 8 : draft.status === "review" ? 7 : checkSummary(checkItems).block.length ? 5 : 3;
  const lessonLink = <a href={studioLessonHref(lessonStep)} target="_blank" rel="noreferrer" className="text-violet-600 hover:underline" title="เปิดบทเรียนในศูนย์เรียนรู้ ตรงขั้นที่กำลังทำ">บทเรียน</a>;
  // รอบ 6: แถบผลตรวจ + ชิปใบงานที่ผูก (ส่งตรวจ = งานย่อยในใบงานนี้)
  const linkedTask = checksApi.data?.task ?? null;
  const linkedSub = checksApi.data?.subtask ?? null;
  const SUB_TH: Record<string, string> = { todo: "ยังไม่ส่ง", in_progress: "กำลังทำ", submitted: "รออนุมัติ", approved: "อนุมัติแล้ว", revision_requested: "ส่งกลับแก้", canceled: "ยกเลิก" };
  const checkBar = draft && (
    <div className="space-y-1">
      {/* รอบ 7 ข้อ 1: อนุมัติแล้ว + ยังไม่เก็บเป็นแม่แบบ → ชวนเก็บไว้ใช้ซ้ำ (ไม่เก็บเอง กันแม่แบบรก) */}
      {draft.status === "approved" && can.edit && checksApi.data && !checksApi.data.template_id ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
          <Icon name="circle-check" /> <span className="min-w-0 flex-1">อนุมัติแล้ว — เก็บเป็นแม่แบบ ครั้งหน้าทำงานแบบนี้ได้เลยโดยไม่ใช้ AI</span>
          <button type="button" className={btn} onClick={() => setTplOpen(true)}><Icon name="bookmark" /> เก็บเป็นแม่แบบ</button>
        </div>
      ) : <CheckStrip items={checkItems} onFix={(i) => void applyFix(i)} phone={phone} loading={checksApi.loading} error={checksApi.error} canFix={can.edit} />}
      {linkedTask && (
        <a href={`/tasks?task=${linkedTask.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-violet-700">
          <Icon name="link" /> ส่งตรวจเข้าใบงาน {linkedTask.task_no ?? ""} {linkedTask.title ?? ""}{linkedSub ? ` · งานย่อย: ${SUB_TH[linkedSub.status] ?? linkedSub.status}` : ""}
        </a>
      )}
    </div>
  );
  const checkModals = draft && <>
    {gate && <CheckGate open action={gate.action} items={checkItems} draftId={draft.id} canFix={can.edit}
      onFix={(i) => void applyFix(i)} onClose={() => setGate(null)} onProceed={() => { const g = gate.go; setGate(null); g(); }} />}
    <TemplateSaveModal open={tplOpen} onClose={() => setTplOpen(false)} draft={draft} dirty={dirty} defaultName={`${project.name} ${draft.name}`}
      onSaved={(t) => {
        setTplOpen(false); void checksApi.reload();
        toast.undo(`บันทึกแม่แบบ "${t.name}" แล้ว — ใช้ได้ที่ "แบบร่างใหม่ › จากแม่แบบ"`, async () => { await studioWrite(`/api/studio/drafts/${t.id}`, "DELETE"); void checksApi.reload(); });
      }} />
    {resizeOpen && size && doc && <ResizeModal open onClose={() => setResizeOpen(false)} src={doc} from={size} targets={resizeTargets} onApply={(docs) => applyResize(docs)} />}
  </>;

  const sizeChips = draft && (
    <div className="flex flex-wrap items-center gap-1">
      {draft.sizes.map((s) => (
        <button key={s.key} type="button" onClick={() => setSizeKey(s.key)}
          className={`rounded-full border px-2.5 py-0.5 text-[12px] ${size?.key === s.key ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          {sizeLabel(s)}
        </button>
      ))}
      {can.edit && !phone && <button type="button" className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[12px] text-slate-500 hover:bg-slate-50" onClick={() => setSizesOpen(true)}><Icon name="plus" /> ขนาด</button>}
    </div>
  );

  // ── มือถือ ──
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
          {can.edit && <button type="button" className="shrink-0 rounded-full border border-dashed border-slate-300 px-3 py-1 text-[13px] text-slate-500" onClick={() => setNewOpen(true)}>+ ใหม่</button>}
        </div>
        {draft && st && <div className="flex items-center gap-2 text-[13px] text-slate-500"><ToneChip tone={st.tone}>{st.th}</ToneChip>{draft.updated_by_name ? `แก้ล่าสุด ${draft.updated_by_name}` : ""}<span className="ml-auto">{lessonLink}</span></div>}
        {sizeChips}
        {checkBar}
        {doc && <div className="rounded-xl bg-slate-100 p-2"><CardPreview doc={doc} className="mx-auto" maxHeight={420} safeArea={size?.safe ?? null} /></div>}
        <div className="grid grid-cols-2 gap-2">
          {can.edit && <button type="button" className={btn} onClick={() => setPhoneEdit(true)}><Icon name="pencil" /> แก้ข้อความ / รูป</button>}
          <button type="button" className={btn} disabled={busy === "png"} onClick={() => guardChecks("jpg", () => void exportAll("jpg"))}><Icon name="download" /> {busy === "png" ? "กำลังสร้าง…" : "บันทึกรูป"}</button>
          <button type="button" className={btn} onClick={() => guardChecks("photoshop", () => setPsOpen(true))}><Icon name="design" /> ส่งไป Photoshop</button>
          {statusButtons}
        </div>
        {dirty && <div className="flex gap-2"><SaveButton onSave={save} block label="บันทึกงาน" /><button type="button" className={btn} onClick={discard}>ทิ้งที่แก้</button></div>}
        {newModal}
        {draft && doc && (
          <PhoneQuickEdit open={phoneEdit} onClose={() => setPhoneEdit(false)} doc={doc} onChange={setDoc} />
        )}
        {draft && psOpen && <PsModal open onClose={() => setPsOpen(false)} draft={draft} dirty={dirty} canEdit={can.edit} canManage={can.manage} phone />}
        {checkModals}
      </div>
    );
  }

  // ── PC (แบบ A) ──
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "150px minmax(0,1fr)" }}>
      <aside className="space-y-2">
        <div className="flex items-center justify-between text-[12px] font-medium text-slate-500">แบบร่าง <span className="flex gap-2"><button type="button" className="text-violet-600 hover:underline" onClick={() => setHelpOpen(true)}>วิธีใช้</button>{lessonLink}</span></div>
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
                  <ToneChip tone={s.tone}>{s.th}</ToneChip>
                </div>
                <div className="text-[11px] text-slate-400">{d.sizes.length} ขนาด</div>
              </button>
            );
          })}
        </div>
        {can.edit && <button type="button" className={`${btn} w-full justify-center`} onClick={() => setNewOpen(true)}><Icon name="plus" /> แบบร่างใหม่</button>}
        {drafts.length > 1 && <button type="button" className={`${btn} w-full justify-center`} onClick={() => setCompareOpen(true)}><Icon name="columns" /> เทียบเวอร์ชัน</button>}
      </aside>

      <section className="min-w-0 space-y-2">
        {draft && st && (
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-800">{draft.name}</h3>
            <ToneChip tone={st.tone}>{st.th}</ToneChip>
            {can.edit && <button type="button" className="text-slate-400 hover:text-violet-600" title="เปลี่ยนชื่อ" onClick={() => setRenameOpen(true)}><Icon name="pencil" /></button>}
            <span className="text-[12px] text-slate-400">{draft.updated_by_name ? `แก้ล่าสุด ${draft.updated_by_name}` : ""}</span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {can.edit && <>
                {dirty && <button type="button" className={btn} onClick={discard} title="กลับไปเป็นแบบที่บันทึกล่าสุด">ทิ้งที่แก้</button>}
                <SaveButton onSave={save} disabled={!dirty} size="sm" label={dirty ? "บันทึก" : "บันทึกแล้ว"} />
                <button type="button" className={btn} disabled={busy === "copy"} onClick={() => void saveAsNew()} title="ก๊อปเป็นเวอร์ชันใหม่ เวอร์ชันนี้ไม่เปลี่ยน"><Icon name="copy" /> เวอร์ชันใหม่</button>
              </>}
              <button type="button" className={btn} disabled={busy === "png"} onClick={() => guardChecks("png", () => void exportAll("png"))}><Icon name="download" /> {busy === "png" ? "กำลังสร้าง…" : "PNG"}</button>
              <button type="button" className={btn} disabled={busy === "png"} onClick={() => guardChecks("jpg", () => void exportAll("jpg"))}>JPG</button>
              <button type="button" className={btn} onClick={() => guardChecks("photoshop", () => setPsOpen(true))} title="ส่งไปทำต่อใน Photoshop เป็น PSD แก้ได้ทีละชั้น"><Icon name="design" /> Photoshop</button>
              {can.edit && <button type="button" className={btn} onClick={() => setTplOpen(true)} title="บันทึกแบบร่างนี้เป็นแม่แบบของแบรนด์"><Icon name="bookmark" /> เป็นแม่แบบ</button>}
              {statusButtons}
              {can.edit && <button type="button" className={`${btn} text-rose-600`} onClick={() => setDelOpen(true)}><Icon name="trash" /></button>}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {sizeChips}
          {can.edit && draft && draft.sizes.length > 1 && <button type="button" className="text-[12px] text-violet-600 hover:underline" onClick={() => setResizeOpen(true)} title="เลือกแบบจัดของแต่ละขนาด ดูตัวอย่างก่อนใช้ (ย้อนได้)">สร้างขนาดอื่นจากขนาดนี้</button>}
        </div>
        {checkBar}
        {draft && size && doc && (
          can.edit
            ? <CardDesigner key={`${draft.id}:${size.key}`} value={doc} onChange={setDoc} height={560} lockSize plain uploadFolder="studio" uploadedFonts={uploadedFonts}
                unit={{ per: studioScale(size), label: "px" }} sizeNote={`ขนาด ${sizeLabel(size)} px · เพิ่ม/ลดขนาดที่ปุ่ม "+ ขนาด"`} addSlot={addSlot} safeArea={size.safe ?? null} focus={focus} />
            : <div className="rounded-xl bg-slate-100 p-3"><CardPreview doc={doc} className="mx-auto" maxHeight={560} safeArea={size.safe ?? null} /></div>
        )}
      </section>

      {newModal}
      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      {compareOpen && <CompareModal open onClose={() => setCompareOpen(false)} drafts={drafts} docsOf={docsOf} initialB={draft?.id ?? null} />}
      {draft && psOpen && <PsModal open onClose={() => setPsOpen(false)} draft={draft} dirty={dirty} canEdit={can.edit} canManage={can.manage} phone={false} />}
      {checkModals}
      {draft && <>
        <RenameModal open={renameOpen} onClose={() => setRenameOpen(false)} title="เปลี่ยนชื่อแบบร่าง" value={draft.name}
          onSave={async (name) => { const before = draft.name; await patch(draft, { name }); setRenameOpen(false); toast.undo("เปลี่ยนชื่อแล้ว", async () => { const cur = draftRef.current; if (cur) await patch(cur, { name: before }); }); }} />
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
            toast.undo("เปลี่ยนขนาดในแบบร่างแล้ว", async () => { await patch(saved, { sizes: before, docs: cur }); });
          }} />
        <ConfirmDialog open={delOpen} onClose={() => setDelOpen(false)} onConfirm={() => void remove()} loading={busy === "del"} variant="danger"
          title={`ลบ ${draft.name}?`} message={`ย้ายไปถังขยะ กู้คืนได้${dirty ? " · งานที่ยังไม่บันทึกในเวอร์ชันนี้จะหาย" : ""}`} confirmText="ย้ายไปถังขยะ" />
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
  return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("สร้าง JPG ไม่สำเร็จ"))), "image/jpeg", 0.92));
}

// ── ข้อ 4: รูปสินค้า · รูปตัวอย่าง · คลังกลาง · สีจากรูปตัวอย่าง ──
function AddSlot({ api, products, refs, palette }: {
  api: CardDesignerAddApi; products: StudioListRow["products"]; refs: { id: string; key: string | null; title: string | null }[]; palette: { hex: string; name: string }[];
}) {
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
        <div className="mb-1 text-[11px] font-medium text-slate-500">รูปสินค้าของโปรเจกต์ (กดเพื่อวาง)</div>
        <div className="flex flex-wrap gap-1">
          {prods.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <button key={p.id} type="button" title={`${p.code} ${p.name}`} onClick={() => void place(p.image_key!)} className="h-12 w-12 overflow-hidden rounded border border-slate-200 bg-white"><img src={img(p.image_key, 120)} alt={p.code} className="h-full w-full object-cover" /></button>
          ))}
        </div>
      </div>}
      {refImgs.length > 0 && <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">รูปตัวอย่าง</div>
        <div className="flex flex-wrap gap-1">
          {refImgs.slice(0, 12).map((r) => (
            // eslint-disable-next-line @next/next/no-img-element
            <button key={r.id} type="button" title={r.title ?? ""} onClick={() => void place(r.key!)} className="h-12 w-12 overflow-hidden rounded border border-slate-200 bg-white"><img src={img(r.key, 120)} alt="" className="h-full w-full object-cover" /></button>
          ))}
        </div>
      </div>}
      {palette.length > 0 && <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">สีจากรูปตัวอย่าง (กด = ตั้งเป็นสีพื้น)</div>
        <div className="flex flex-wrap gap-1">
          {palette.map((c) => <button key={c.hex} type="button" title={`${c.name} ${c.hex}`} onClick={() => api.commit({ ...api.doc, bg: { ...api.doc.bg, color: c.hex } })} className="h-6 w-6 rounded border border-slate-300" style={{ background: c.hex }} />)}
        </div>
      </div>}
      <button type="button" onClick={() => setPicker(true)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50"><Icon name="library" /> เลือกจากคลังรูปกลาง</button>
      <AssetPicker open={picker} onClose={() => setPicker(false)} typeFilter="image" multiple title="เลือกรูปใส่แบบร่าง" favoriteKey="studio-draft"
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
    if (mode !== "template" && !sizes.length) { toast.error("เลือกขนาดอย่างน้อย 1 แบบ"); return; }
    if (mode === "ref" && !refId) { toast.error("เลือกรูปตัวอย่าง"); return; }
    if (mode === "template" && !tplId) { toast.error("เลือกแม่แบบ"); return; }
    try {
      await onCreate(mode === "template" ? { mode, source_id: tplId, name: name || undefined, _fill: fillOn, _fillFrom: (tplId && tpl.meta[tplId]?.source?.fill) || null } :{ mode, sizes, ref_id: refId, name: name || undefined });
    } catch (e) { toast.error((e as Error).message); }
  };
  const removeTpl = async (t: StudioDraft) => {
    try {
      await studioWrite(`/api/studio/drafts/${t.id}`, "DELETE");
      tpl.setList((l) => l.filter((x) => x.id !== t.id));
      toast.undo(`ย้ายแม่แบบ "${t.name}" ไปถังขยะแล้ว`, async () => { await studioWrite(`/api/studio/drafts/${t.id}`, "PATCH", { restore: true }); void tpl.reload(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const [renaming, setRenaming] = useState<StudioDraft | null>(null);
  const card = (on: boolean) => `rounded-lg border p-2 text-left ${on ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`;
  return (
    <ERPModal open={open} onClose={onClose} title="แบบร่างใหม่" size="lg"
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>ยกเลิก</button><SaveButton onSave={submit} label="สร้างแบบร่าง" /></div>}>
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-3 gap-2">
          {([["ref", "จากผังรูปตัวอย่าง", "sparkles", "ใช้กล่อง สี ฟอนต์ ที่ AI อ่านไว้"], ["blank", "ผืนผ้าใบเปล่า", "square", "เริ่มวางเอง"], ["template", "จากแม่แบบ", "bookmark", "แม่แบบของแบรนด์"]] as const).map(([k, l, ic, sub]) => (
            <button key={k} type="button" className={card(mode === k)} onClick={() => setMode(k)}>
              <div className="flex items-center gap-1.5 font-medium text-slate-800"><Icon name={ic} /> {l}</div>
              <div className="text-[12px] text-slate-500">{sub}</div>
            </button>
          ))}
        </div>
        {mode === "ref" && (refs.length ? (
          <div>
            <div className="mb-1 text-[12px] text-slate-500">รูปตัวอย่างที่ AI อ่านแล้ว</div>
            <div className="flex flex-wrap gap-2">
              {refs.map((r) => (
                // eslint-disable-next-line @next/next/no-img-element
                <button key={r.id} type="button" onClick={() => setRefId(r.id)} className={`h-20 w-20 overflow-hidden rounded-lg border-2 ${refId === r.id ? "border-violet-500" : "border-transparent"}`}><img src={img(r.key, 200)} alt={r.title ?? ""} className="h-full w-full object-cover" /></button>
              ))}
            </div>
          </div>
        ) : <p className="rounded-lg bg-amber-50 p-2 text-[13px] text-amber-800">ยังไม่มีรูปตัวอย่างที่ AI อ่านแล้ว — ไปแท็บ "รูปตัวอย่าง" แล้วกด "AI อ่านรูป" ก่อน หรือเริ่มจากผืนผ้าใบเปล่า</p>)}
        {mode === "template" && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[12px] text-slate-500">
              <span>แม่แบบ{!tpl.all && project.brand_name ? `ของ ${project.brand_name}` : "ทุกแบรนด์"}</span>
              {project.brand_id && <button type="button" className="text-violet-600 hover:underline" onClick={() => tpl.setAll(!tpl.all)}>{tpl.all ? "เฉพาะแบรนด์นี้" : "ดูทุกแบรนด์"}</button>}
            </div>
            {tpl.loading ? <LoadingState label="กำลังโหลดแม่แบบ…" /> : tpl.error ? <ErrorState title="โหลดแม่แบบไม่ได้" hint={tpl.error} onRetry={() => void tpl.reload()} /> : !tpl.list.length
              ? <p className="rounded-lg bg-slate-50 p-2 text-[13px] text-slate-500">ยังไม่มีแม่แบบ — เปิดแบบร่างที่ชอบแล้วกด "เป็นแม่แบบ"</p>
              : <>
                <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px]">
                  <button type="button" onClick={() => setRatio(null)} className={`rounded-full border px-2.5 py-0.5 ${!ratio ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>ทุกสัดส่วน</button>
                  {ratios.map((r) => (
                    <button key={r} type="button" onClick={() => setRatio(r === ratio ? null : r)} className={`rounded-full border px-2.5 py-0.5 ${ratio === r ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>{r}</button>
                  ))}
                  <span className="ml-auto" />
                  <ERPSelect value={sortBy} onChange={(e) => setSortBy(e.target.value as TemplateSort)} className="h-7 w-auto text-[12px]" aria-label="เรียงแม่แบบ" options={TEMPLATE_SORTS.map((s) => ({ value: s.key, label: s.th }))} />
                </div>
                {!shown.length && <p className="rounded-lg bg-slate-50 p-2 text-[13px] text-slate-500">ไม่มีแม่แบบสัดส่วน {ratio} — กด "ทุกสัดส่วน"</p>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {shown.map((t) => {
                    const m = tpl.meta[t.id];
                    return (
                    <div key={t.id} className={card(tplId === t.id)}>
                      <button type="button" className="block w-full text-left" onClick={() => setTplId(t.id)}>
                        {t.sizes[0] && <CardPreview doc={t.docs[t.sizes[0].key]} width={150} />}
                        <div className="mt-1 truncate text-[12px] font-medium text-slate-700">{t.name}</div>
                        <div className="text-[11px] text-slate-400">{t.sizes.map((s) => ratioLabel(s)).join(" · ")}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {m?.source?.approved ? <ToneChip tone="success">อนุมัติแล้ว</ToneChip> : <ToneChip tone="neutral">บันทึกเอง</ToneChip>}
                          <ToneChip tone="neutral">ใช้ {m?.uses ?? 0} ครั้ง</ToneChip>
                        </div>
                        {m?.source && <div className="mt-0.5 truncate text-[11px] text-slate-400" title={`${m.source.project_name ?? ""} ${m.source.draft_name}`}>จาก: {m.source.project_name ?? "โปรเจกต์ที่ลบแล้ว"} {m.source.draft_name}</div>}
                      </button>
                      <div className="mt-1 flex gap-2 text-[11px]">
                        <button type="button" className="text-slate-500 hover:text-violet-600" onClick={() => setRenaming(t)}>เปลี่ยนชื่อ</button>
                        <button type="button" className="text-rose-500 hover:underline" onClick={() => void removeTpl(t)}>ลบ</button>
                      </div>
                    </div>
                    );
                  })}
                </div>
                <label className="mt-2 flex items-start gap-2 rounded-lg bg-violet-50 p-2 text-[12px] text-violet-800">
                  <input type="checkbox" className="mt-0.5 accent-violet-600" checked={fillOn} onChange={(e) => setFillOn(e.target.checked)} />
                  <span>เติมของโปรเจกต์นี้ให้ (ไม่ใช้ AI) — ชื่อ/รหัสสินค้า · ราคาขาย · รูปปกสินค้า · โลโก้แบรนด์ ลงช่องเดิมของแม่แบบ{project.products.length ? "" : " · โปรเจกต์นี้ยังไม่ได้ผูกสินค้า จะเติมได้แค่โลโก้"} · ย้อนได้</span>
                </label>
              </>}
          </div>
        )}
        {mode !== "template" && (
          <div>
            <div className="mb-1 text-[12px] text-slate-500">ขนาด (เลือกได้ไม่เกิน 6 · ทำขนาดแรกก่อน แล้วกด "สร้างขนาดอื่นจากขนาดนี้")</div>
            <div className="flex flex-wrap gap-1.5">
              {options.map((s) => (
                <label key={s.key} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] ${picked.includes(s.key) ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>
                  <input type="checkbox" className="accent-violet-600" checked={picked.includes(s.key)} onChange={() => toggle(s.key)} /> {sizeLabel(s)}
                </label>
              ))}
            </div>
          </div>
        )}
        <ERPFormField label="ชื่อ (ไม่บังคับ — ว่าง = v ตามเลขเวอร์ชัน)"><ERPInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></ERPFormField>
      </div>
      {renaming && <RenameModal open onClose={() => setRenaming(null)} title="เปลี่ยนชื่อแม่แบบ" value={renaming.name}
        onSave={async (n) => { const j = await studioWrite<{ data: StudioDraft }>(`/api/studio/drafts/${renaming.id}`, "PATCH", { name: n }); tpl.setList((l) => l.map((x) => (x.id === j.data.id ? j.data : x))); setRenaming(null); toast.success("เปลี่ยนชื่อแล้ว"); }} />}
    </ERPModal>
  );
}

function RenameModal({ open, onClose, title, value, onSave }: { open: boolean; onClose: () => void; title: string; value: string; onSave: (v: string) => Promise<void> }) {
  const toast = useToast();
  const [v, setV] = useState(value);
  useEffect(() => { if (open) setV(value); }, [open, value]);
  return (
    <ERPModal open={open} onClose={onClose} title={title} size="sm" hasUnsavedChanges={v !== value}
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>ยกเลิก</button>
        <SaveButton onSave={async () => { if (!v.trim()) { toast.error("ต้องมีชื่อ"); return; } try { await onSave(v.trim()); } catch (e) { toast.error((e as Error).message); } }} disabled={!v.trim() || v === value} /></div>}>
      <ERPFormField label="ชื่อ"><ERPInput value={v} onChange={(e) => setV(e.target.value)} maxLength={120} error={!v.trim()} /></ERPFormField>
    </ERPModal>
  );
}

function TemplateSaveModal({ open, onClose, draft, dirty, defaultName, onSaved }: { open: boolean; onClose: () => void; draft: StudioDraft; dirty: boolean; defaultName: string; onSaved: (t: StudioDraft) => void }) {
  const toast = useToast();
  const [name, setName] = useState(defaultName);
  useEffect(() => { if (open) setName(defaultName); }, [open, defaultName]);
  return (
    <ERPModal open={open} onClose={onClose} title="บันทึกเป็นแม่แบบ" size="sm"
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>ยกเลิก</button>
        <SaveButton label="บันทึกแม่แบบ" disabled={!name.trim()} onSave={async () => {
          try { const j = await studioWrite<{ data: StudioDraft }>("/api/studio/templates", "POST", { draft_id: draft.id, name: name.trim() }); onSaved(j.data); }
          catch (e) { toast.error((e as Error).message); }
        }} /></div>}>
      <div className="space-y-2 text-sm">
        <ERPFormField label="ชื่อแม่แบบ"><ERPInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} error={!name.trim()} /></ERPFormField>
        <p className="text-[12px] text-slate-500">ก๊อปทุกขนาดของ {draft.name} ไปเป็นแม่แบบของแบรนด์ · แบบร่างนี้ไม่เปลี่ยน</p>
        {dirty && <p className="rounded bg-amber-50 p-2 text-[12px] text-amber-800">มีงานที่ยังไม่บันทึก — แม่แบบจะใช้แบบที่บันทึกล่าสุด (บันทึกก่อนถ้าอยากได้งานล่าสุด)</p>}
      </div>
    </ERPModal>
  );
}

function SizesModal({ open, onClose, draft, options, dirty, onSave }: { open: boolean; onClose: () => void; draft: StudioDraft; options: StudioSize[]; dirty: boolean; onSave: (s: StudioSize[]) => Promise<void> }) {
  const toast = useToast();
  const all = useMemo(() => dedupeSizes([...draft.sizes, ...options]), [draft.sizes, options]);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { if (open) setPicked(draft.sizes.map((s) => s.key)); }, [open, draft.sizes]);
  const removed = draft.sizes.filter((s) => !picked.includes(s.key));
  return (
    <ERPModal open={open} onClose={onClose} title="ขนาดในแบบร่างนี้" size="md"
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>ยกเลิก</button>
        <SaveButton disabled={!picked.length} onSave={async () => { try { await onSave(all.filter((s) => picked.includes(s.key))); } catch (e) { toast.error((e as Error).message); } }} /></div>}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {all.map((s) => (
            <label key={s.key} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] ${picked.includes(s.key) ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600"}`}>
              <input type="checkbox" className="accent-violet-600" checked={picked.includes(s.key)} onChange={() => setPicked((p) => (p.includes(s.key) ? p.filter((x) => x !== s.key) : p.length >= 6 ? p : [...p, s.key]))} /> {sizeLabel(s)}
            </label>
          ))}
        </div>
        <p className="text-[12px] text-slate-500">ขนาดที่เพิ่มใหม่ ระบบจัดจากขนาดแรกให้ก่อน · ไม่เกิน 6 ขนาด</p>
        {removed.length > 0 && <p className="rounded bg-amber-50 p-2 text-[12px] text-amber-800">เอาออก: {removed.map((s) => s.label).join(", ")} — งานของขนาดนี้จะหาย (กดย้อนกลับได้ทันทีหลังบันทึก)</p>}
        {dirty && <p className="text-[12px] text-slate-500">งานที่ยังไม่บันทึกจะถูกบันทึกไปพร้อมกัน</p>}
      </div>
    </ERPModal>
  );
}

function CompareModal({ open, onClose, drafts, docsOf, initialB }: { open: boolean; onClose: () => void; drafts: StudioDraft[]; docsOf: (d: StudioDraft) => Record<string, CardDoc>; initialB: string | null }) {
  const [bId, setB] = useState(initialB ?? drafts[drafts.length - 1]?.id ?? "");
  const [aId, setA] = useState(() => { const i = drafts.findIndex((d) => d.id === (initialB ?? "")); return drafts[Math.max(0, (i < 0 ? drafts.length - 1 : i) - 1)]?.id ?? ""; });
  const a = drafts.find((d) => d.id === aId), b = drafts.find((d) => d.id === bId);
  const shared = (a?.sizes ?? []).filter((s) => b?.sizes.some((x) => x.w === s.w && x.h === s.h));
  const [sk, setSk] = useState<string | null>(null);
  const s = shared.find((x) => x.key === sk) ?? shared[0];
  const docFor = (d: StudioDraft | undefined) => (d && s ? docsOf(d)[d.sizes.find((x) => x.w === s.w && x.h === s.h)?.key ?? ""] : null);
  const opts = drafts.map((d) => ({ value: d.id, label: `${d.name} · ${draftStatusInfo(d.status).th}` }));
  return (
    <ERPModal open={open} onClose={onClose} title="เทียบเวอร์ชัน" size="xl">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48"><ERPFormField label="ซ้าย"><ERPSelect value={aId} onChange={(e) => setA(e.target.value)} options={opts} /></ERPFormField></div>
          <div className="w-48"><ERPFormField label="ขวา"><ERPSelect value={bId} onChange={(e) => setB(e.target.value)} options={opts} /></ERPFormField></div>
          {shared.length > 1 && <div className="w-56"><ERPFormField label="ขนาด"><ERPSelect value={s?.key ?? ""} onChange={(e) => setSk(e.target.value)} options={shared.map((x) => ({ value: x.key, label: sizeLabel(x) }))} /></ERPFormField></div>}
        </div>
        {!s ? <p className="text-sm text-slate-500">สองเวอร์ชันนี้ไม่มีขนาดที่ตรงกัน</p> : (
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
  const steps = [
    ["แบบร่างใหม่", "เลือก \"จากผังรูปตัวอย่าง\" (ต้องให้ AI อ่านรูปก่อน) · \"ผืนผ้าใบเปล่า\" · หรือ \"จากแม่แบบ\" แล้วเลือกขนาด"],
    ["จัดวาง", "ลากย้าย ลากมุมย่อ/ขยาย ลากจุดกลมหมุน · ดับเบิลคลิกข้อความเพื่อพิมพ์ · Ctrl+Z ย้อน · แท็บ \"เพิ่ม\" มีรูปสินค้า รูปตัวอย่าง สีจากรูปตัวอย่าง และคลังรูปกลาง"],
    ["หลายขนาด", "ทำขนาดแรกให้เสร็จ → กด \"สร้างขนาดอื่นจากขนาดนี้\" → เปิดแต่ละขนาดแล้วเกลี่ยต่อ · เพิ่ม/ลดขนาดที่ \"+ ขนาด\""],
    ["บันทึก / เวอร์ชัน", "\"บันทึก\" (Ctrl+S) ทับเวอร์ชันนี้ ย้อนได้จากแจ้งผลมุมจอ · \"เวอร์ชันใหม่\" ก๊อปไปเป็นเวอร์ชันถัดไป ของเดิมไม่เปลี่ยน · \"เทียบเวอร์ชัน\" ดูคู่กัน"],
    ["ส่งงาน", "\"ส่งตรวจ\" → หัวหน้ากด \"อนุมัติ\" หรือ \"ส่งกลับแก้\" · \"PNG/JPG\" บันทึกรูปทุกขนาด · \"เป็นแม่แบบ\" เก็บไว้ใช้กับงานถัดไป"],
  ];
  return (
    <ERPModal open={open} onClose={onClose} title="วิธีใช้แบบร่าง" size="md">
      <ol className="space-y-3 text-sm">
        {steps.map(([h, t], i) => (
          <li key={h} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[12px] font-medium text-violet-700">{i + 1}</span>
            <div><div className="font-medium text-slate-800">{h}</div><div className="text-slate-600">{t}</div></div></li>
        ))}
      </ol>
    </ERPModal>
  );
}

/** มือถือ: แก้ข้อความทุกกล่อง + เปลี่ยนรูป (ไม่จัดวาง) */
function PhoneQuickEdit({ open, onClose, doc, onChange }: { open: boolean; onClose: () => void; doc: CardDoc; onChange: (d: CardDoc) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const texts = doc.els.filter((e) => e.kind === "text" && !e.locked);
  const images = doc.els.filter((e) => e.kind === "image" && !e.locked && e.src?.startsWith("r2:"));
  const set = (id: string, p: Partial<CardEl>) => onChange({ ...doc, els: doc.els.map((e) => (e.id === id ? { ...e, ...p } : e)) });
  return (
    <BottomSheet open={open} onClose={onClose} title="แก้ข้อความ / รูป" subtitle="จัดวางละเอียดทำบนคอม">
      <div className="space-y-3 p-1">
        {texts.map((e, i) => <ERPFormField key={e.id} label={`ข้อความ ${i + 1}`}><ERPTextarea value={e.text ?? ""} rows={2} maxLength={600} onChange={(ev) => set(e.id, { text: ev.target.value })} /></ERPFormField>)}
        {images.length > 0 && <div>
          <div className="mb-1 text-[12px] text-slate-500">รูป (กดเพื่อเปลี่ยน)</div>
          <div className="flex flex-wrap gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {images.map((e) => <button key={e.id} type="button" onClick={() => setPick(e.id)} className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200"><img src={img(e.src!.slice(3), 160)} alt="" className="h-full w-full object-cover" /></button>)}
          </div>
        </div>}
        {!texts.length && !images.length && <p className="text-sm text-slate-500">ขนาดนี้ยังไม่มีข้อความหรือรูปให้แก้</p>}
        <button type="button" className={`${btn} w-full justify-center`} onClick={onClose}>เสร็จ (กดบันทึกงานด้านล่าง)</button>
      </div>
      <AssetPicker open={!!pick} onClose={() => setPick(null)} typeFilter="image" title="เปลี่ยนรูป" favoriteKey="studio-draft"
        onSelect={(assets) => { const a = assets[0]; if (pick && a?.r2_key) set(pick, { src: `r2:${a.r2_key}`, vec: undefined, recolor: undefined }); setPick(null); }} />
    </BottomSheet>
  );
}
