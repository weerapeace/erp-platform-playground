"use client";

/**
 * 🎨 Creative Studio รอบ 2 — กระดานรูปตัวอย่าง (เจ้าของเลือก 2026-12-04: รูปใหญ่ + แผงปรับข้าง + ข้อเสนอ 1,2,3,4,7,8)
 *   PC: แถบรูปย่อซ้าย (ลากเรียงได้) · รูปใหญ่กลาง (ซูม/พอดีจอ · ลากกล่องจัดวางได้) · แผงผลอ่าน/ปรับขวา (ซ่อนได้)
 *   มือถือ: รูปพอดีจอ + ปุ่ม "ดูผลอ่าน / ปรับ" (แผ่นล่าง) · ถ่ายรูป/เลือกรูปเพิ่มได้
 *   เพิ่มรูป: ลากวาง · Ctrl+V · ลิงก์รูป · คลังกลาง · กล้อง (ไม่อัปซ้ำ — คลังกลางเช็กไฟล์ซ้ำให้)
 *   ทุกการแก้/ลบ/เรียง/อ่านใหม่ ย้อนได้จากแจ้งผลมุมจอ · ลบ = ถังขยะ
 *   รอบ 8: "+ กล่อง" เลือกชนิดก่อน · กด Delete ลบกล่องที่เลือก (ย้อนได้) · ใส่ของจริงลงกล่อง (zone-fill.tsx)
 *   รอบ 9: ตั้งค่ากล่องละเอียด · ที่แก้จากผล AI · เทียบโมเดล · สรุปการแก้ (read-extras.tsx)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icon";
import { BottomSheet, ConfirmDialog, ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { AssetPicker } from "@/components/asset-picker";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { usePhotoCapture } from "@/components/photo-capture";
import { UploadProgress } from "@/components/upload-progress";
import { apiFetch } from "@/lib/api";
import { THEME_FONTS } from "@/lib/erp-theme-fonts";
import {
  EMPTY_RESULT, ZONE_TYPES, cleanSourceUrl, normHex, zoneInfo,
  type RefAiResult, type RefZone, type StudioRef,
} from "@/lib/creative-studio-refs";
import { studioWrite } from "./use-studio";
import { useReferences } from "./use-references";
import { ZoneFillPanel, ZoneTypeMenu } from "./zone-fill";
import { CompareModal, ReadEdits, ReadStatsModal, ZoneDetails, useRefReads } from "./read-extras";
import { ElementPieces, ReadModeBar } from "./read-paste";
import type { ZoneType } from "@/lib/creative-studio-refs";

const img = (key: string | null, w = 1600) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : "");
const FONT_NAMES = THEME_FONTS.map((f) => f.google ?? f.label);
const PANEL_KEY = "studio.refPanelOpen";
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type ReadInfo = { configured: boolean; cached: boolean; can_see_cost: boolean; est_thb?: number; model?: string; quota: { remaining: number | null; on: boolean } };

export function ReferenceBoard({ projectId, phone }: { projectId: string; phone: boolean }) {
  const toast = useToast();
  const t = useT();
  const api = useReferences(projectId);
  const { refs, can } = api;
  const editable = can.edit;

  const [selId, setSelId] = useState<string | null>(null);
  const sel = refs.find((r) => r.id === selId) ?? refs[0] ?? null;
  useEffect(() => { if (!selId && refs[0]) setSelId(refs[0].id); }, [refs, selId]);

  // ── ร่างที่กำลังแก้ของรูปที่เลือก ──
  const baseResult = sel?.ai_result ?? EMPTY_RESULT;
  const [draft, setDraft] = useState<RefAiResult>(EMPTY_RESULT);
  const [srcDraft, setSrcDraft] = useState("");
  useEffect(() => { setDraft(sel?.ai_result ?? EMPTY_RESULT); setSrcDraft(sel?.source_url ?? ""); setSelZone(null); }, [sel?.id, sel?.ai_result, sel?.source_url]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!sel && (!same(draft, baseResult) || srcDraft.trim() !== (sel.source_url ?? ""));
  const [pendingSel, setPendingSel] = useState<string | null>(null);
  const choose = (id: string) => { if (id === sel?.id) return; if (dirty) setPendingSel(id); else setSelId(id); };

  const [selZone, setSelZone] = useState<number | null>(null);
  const [editBoxes, setEditBoxes] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  useEffect(() => { try { setPanelOpen(localStorage.getItem(PANEL_KEY) !== "0"); } catch { /* */ } }, []);
  const togglePanel = () => setPanelOpen((v) => { try { localStorage.setItem(PANEL_KEY, v ? "0" : "1"); } catch { /* */ } return !v; });
  const [sheetOpen, setSheetOpen] = useState(false);

  // ── ลบกล่อง (ปุ่ม X / กด Delete) — ย้อนได้ ──
  const removeZone = useCallback((i: number) => {
    let removed: RefZone | null = null;
    setDraft((d) => { removed = d.zones[i] ?? null; return { ...d, zones: d.zones.filter((_, k) => k !== i) }; });
    setSelZone(null);
    toast.undo(t("ลบกล่องแล้ว (กดบันทึกเพื่อเก็บ)", "Box removed (press Save to keep)"), () => {
      if (!removed) return;
      const z = removed;
      setDraft((d) => { const zones = [...d.zones]; zones.splice(Math.min(i, zones.length), 0, z); return { ...d, zones }; });
      setSelZone(i);
    });
  }, [toast, t]);
  const addZoneOf = useCallback((zt: ZoneType) => {
    let idx = 0;
    setDraft((d) => { idx = d.zones.length; return { ...d, zones: [...d.zones, { t: zt, x: 0.35, y: 0.4, w: 0.3, h: 0.15, c: "" }] }; });
    setTimeout(() => setSelZone(idx), 0);
    setEditBoxes(true);
  }, []);
  useEffect(() => {
    if (!editable || selZone == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      removeZone(selZone);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, selZone, removeZone]);

  // ── เพิ่มรูป ──
  const [pickOpen, setPickOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const report = (r: { added: StudioRef[]; failed: string[] }) => {
    if (r.added.length) { setSelId(r.added[r.added.length - 1].id); toast.success(t(`เพิ่มรูปตัวอย่าง ${r.added.length} รูปแล้ว`, `Added ${r.added.length} reference images`)); }
    if (r.failed.length) toast.error(r.failed.join(" · "));
  };
  const onFiles = useCallback(async (files: File[]) => {
    if (!editable) return;
    if (!files.some((f) => f.type.startsWith("image/"))) { toast.error(t("รับเฉพาะไฟล์รูป", "Only image files are accepted")); return; }
    report(await api.addFiles(files));
  }, [editable, api.addFiles, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const drop = useFileDrop((files) => void onFiles(files), { accept: "image/", disabled: !editable || !!api.progress, paste: editable });
  const capture = usePhotoCapture({ onFiles: (files) => onFiles(files), maxSide: 2400 });

  async function pickAssets(assets: { id: string; asset_type?: string }[]) {
    setPickOpen(false);
    let n = 0, dupe = 0;
    for (const a of assets) {
      try { const r = await api.attachAsset(a.id); if (r.duplicate) dupe++; else n++; setSelId(r.ref.id); }
      catch (e) { toast.error((e as Error).message); }
    }
    if (n) toast.success(t(`เพิ่มรูปจากคลัง ${n} รูปแล้ว`, `Added ${n} images from the library`));
    if (dupe) toast.info(t(`${dupe} รูปมีในโปรเจกต์นี้อยู่แล้ว`, `${dupe} images are already in this project`));
  }

  // ── บันทึก / ลบ / เรียง ──
  async function save() {
    if (!sel) return;
    const src = cleanSourceUrl(srcDraft);
    if (!src.ok) { toast.error(src.error); return; }
    const prev = { ai_result: sel.ai_result, source_url: sel.source_url };
    try {
      const { data } = await studioWrite<{ data: StudioRef }>(`/api/studio/references/${sel.id}`, "PATCH", { ai_result: draft, source_url: src.url });
      api.upsert(data);
      toast.undo(t("บันทึกผลอ่านแล้ว", "Reading saved"), async () => {
        const { data: back } = await studioWrite<{ data: StudioRef }>(`/api/studio/references/${sel.id}`, "PATCH", prev);
        api.upsert(back);
      });
    } catch (e) { toast.error((e as Error).message); }
  }

  async function trashRef(r: StudioRef) {
    const idx = refs.findIndex((x) => x.id === r.id);
    try {
      await studioWrite(`/api/studio/references/${r.id}`, "DELETE");
      api.drop(r.id);
      setSelId(refs[idx + 1]?.id ?? refs[idx - 1]?.id ?? null);
      toast.undo(t("ย้ายรูปตัวอย่างไปถังขยะแล้ว", "Reference image moved to trash"), async () => {
        const { data } = await studioWrite<{ data: StudioRef }>(`/api/studio/references/${r.id}`, "PATCH", { restore: true });
        api.upsert(data);
        api.setRefs((list) => [...list].sort((a, b) => a.sort_order - b.sort_order));
        setSelId(data.id);
      });
    } catch (e) { toast.error((e as Error).message); }
  }

  const dragId = useRef<string | null>(null);
  async function reorder(toId: string) {
    const from = dragId.current; dragId.current = null;
    if (!from || from === toId) return;
    const before = refs.map((r) => r.id);
    const ids = before.filter((x) => x !== from);
    ids.splice(ids.indexOf(toId) + (before.indexOf(from) < before.indexOf(toId) ? 1 : 0), 0, from);
    const put = async (order: string[]) => {
      const { data } = await studioWrite<{ data: StudioRef[] }>(`/api/studio/${projectId}/references`, "PUT", { ids: order });
      api.setRefs(data);
    };
    api.setRefs(ids.map((id) => refs.find((r) => r.id === id)!).filter(Boolean));
    try { await put(ids); toast.undo(t("เรียงรูปใหม่แล้ว", "Images reordered"), () => put(before)); }
    catch (e) { toast.error((e as Error).message); void api.reload(); }
  }

  // ── AI อ่านรูป ──
  const [readInfo, setReadInfo] = useState<ReadInfo | null>(null);
  const [reading, setReading] = useState(false);
  async function askRead() {
    if (!sel) return;
    try {
      const res = await apiFetch(`/api/studio/references/${sel.id}/read`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || t("เช็กโควตาไม่สำเร็จ", "Could not check the quota"));
      setReadInfo(j.data as ReadInfo);
    } catch (e) { toast.error((e as Error).message); }
  }
  async function doRead() {
    if (!sel || !readInfo) return;
    const prev = sel.ai_result;
    const force = !readInfo.cached || !!sel.ai_read_at;
    setReading(true);
    try {
      const j = await studioWrite<{ data: StudioRef; reused: boolean }>(`/api/studio/references/${sel.id}/read`, "POST", { force });
      api.upsert(j.data);
      setReadInfo(null);
      toast.undo(j.reused ? t("ใช้ผลอ่านเดิมของรูปนี้แล้ว (ฟรี)", "Reused this image's earlier reading (free)") : t("AI อ่านรูปเสร็จแล้ว — ตรวจ/แก้ได้ที่แผงขวา", "AI finished reading — check/edit in the right panel"), async () => {
        const { data } = await studioWrite<{ data: StudioRef }>(`/api/studio/references/${sel.id}`, "PATCH", { ai_result: prev });
        api.upsert(data);
      }, { label: t("ย้อนผลเดิม", "Restore previous") });
    } catch (e) { toast.error((e as Error).message); }
    finally { setReading(false); }
  }

  if (api.loading) return <LoadingState variant="cards" rows={3} />;
  if (api.error) return <ErrorState title={t("โหลดรูปตัวอย่างไม่ได้", "Could not load reference images")} hint={api.error} onRetry={() => void api.reload()} />;

  const addButtons = editable && (
    <div className={phone ? "flex gap-2" : "flex flex-col gap-1.5"}>
      {phone ? (
        <>
          <button type="button" onClick={capture.openCamera} className={ADD_BTN}><Icon name="camera" /> {t("ถ่ายรูป", "Take photo")}</button>
          <button type="button" onClick={capture.openLibrary} className={ADD_BTN}><Icon name="photo" /> {t("เลือกรูป", "Choose photo")}</button>
          <button type="button" onClick={() => setPickOpen(true)} className={ADD_BTN}><Icon name="library" /> {t("คลัง", "Library")}</button>
        </>
      ) : (
        <>
          <label className={ADD_BTN}><Icon name="upload" /> {t("อัปโหลด", "Upload")}
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void onFiles(f); }} />
          </label>
          <button type="button" onClick={() => setPickOpen(true)} className={ADD_BTN}><Icon name="library" /> {t("จากคลัง", "From library")}</button>
          <button type="button" onClick={() => setLinkOpen(true)} className={ADD_BTN}><Icon name="link" /> {t("ลิงก์รูป", "Image link")}</button>
          {capture.hasWebcam && <button type="button" onClick={capture.openPhoneRelay} className={ADD_BTN}><Icon name="camera" /> {t("ถ่ายจากมือถือ", "Shoot from phone")}</button>}
        </>
      )}
    </div>
  );

  const panel = sel && (
    <RefPanel ref_={sel} draft={draft} setDraft={setDraft} srcDraft={srcDraft} setSrcDraft={setSrcDraft}
      editable={editable} phone={phone} selZone={selZone} setSelZone={setSelZone}
      dirty={dirty} onSave={save} onReset={() => { setDraft(baseResult); setSrcDraft(sel.source_url ?? ""); }}
      onRead={askRead} reading={reading} onTrash={() => void trashRef(sel)}
      projectId={projectId} onAddZone={addZoneOf} onRemoveZone={removeZone} canManage={can.manage} onRefUpdated={api.upsert} />
  );

  return (
    <div {...drop.zone("board")} className="relative">
      <FileDropHint show={drop.over === "board"} label={t("วางรูปตัวอย่างที่นี่", "Drop reference images here")} />
      {capture.ui}
      {api.progress && <UploadProgress {...api.progress} className="mb-2" />}

      {!refs.length ? (
        <div className="space-y-3">
          <EmptyState icon={<Icon name="photo" />} title={t("ยังไม่มีรูปตัวอย่าง", "No reference images yet")}
            hint={editable ? (phone ? t("ถ่ายรูป หรือเลือกรูปจากเครื่อง/คลัง", "Take a photo, or choose one from your device/library") : t("ลากรูปมาวาง · กด Ctrl+V วางรูปที่คัดลอกไว้ · หรือเลือกจากคลัง / ลิงก์รูป", "Drag images here · press Ctrl+V to paste a copied image · or pick from the library / an image link")) : t("ทีมยังไม่ได้เพิ่มรูปตัวอย่าง", "The team hasn't added reference images yet")} />
          {addButtons && <div className="flex justify-center">{addButtons}</div>}
        </div>
      ) : phone ? (
        // ── มือถือ ──
        <div className="space-y-2">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {refs.map((r) => <Thumb key={r.id} r={r} active={r.id === sel?.id} onClick={() => choose(r.id)} />)}
          </div>
          {sel && <BigImage ref_={sel} result={draft} zoom={null} editBoxes={false} selZone={selZone} setSelZone={setSelZone} setDraft={setDraft} phone />}
          <button type="button" onClick={() => setSheetOpen(true)} className="w-full rounded-lg bg-violet-600 py-2.5 text-sm font-medium text-white">
            <Icon name="sliders" /> {t("ดูผลอ่าน / ปรับ", "View reading / adjust")} {dirty && "•"}
          </button>
          {addButtons}
          <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={t("ผลอ่าน / ปรับ", "Reading / adjust")} subtitle={sel?.title ?? undefined}>
            <div className="p-3">{panel}</div>
          </BottomSheet>
        </div>
      ) : (
        // ── PC ──
        <div className={`grid gap-3 ${panelOpen ? "grid-cols-[96px_minmax(0,1fr)_320px]" : "grid-cols-[96px_minmax(0,1fr)]"}`} style={{ minHeight: 520 }}>
          <div className="space-y-2">
            <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
              {refs.map((r) => (
                <div key={r.id} draggable={editable}
                  onDragStart={(e) => { dragId.current = r.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.id); }}
                  onDragOver={(e) => { if (dragId.current) e.preventDefault(); }}
                  onDrop={(e) => { if (dragId.current) { e.preventDefault(); e.stopPropagation(); void reorder(r.id); } }}>
                  <Thumb r={r} active={r.id === sel?.id} onClick={() => choose(r.id)} />
                </div>
              ))}
            </div>
            {addButtons}
          </div>
          <BoardCenter sel={sel} draft={draft} setDraft={setDraft} editable={editable} editBoxes={editBoxes} setEditBoxes={setEditBoxes}
            selZone={selZone} setSelZone={setSelZone} panelOpen={panelOpen} togglePanel={togglePanel} onAddZone={addZoneOf} />
          {panelOpen && <div className="max-h-[78vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3">{panel}</div>}
        </div>
      )}

      {pickOpen && (
        <AssetPicker open multiple typeFilter="image" title={t("เลือกรูปตัวอย่างจากคลัง", "Pick reference images from the library")} favoriteKey="studio-reference"
          onClose={() => setPickOpen(false)} onSelect={(a) => void pickAssets(a)} />
      )}
      {linkOpen && <LinkModal onClose={() => setLinkOpen(false)} onAdd={async (u, page) => {
        try { const r = await api.addFromLink(u, page); setSelId(r.id); setLinkOpen(false); toast.success(t("เพิ่มรูปจากลิงก์แล้ว", "Image added from link")); }
        catch (e) { toast.error((e as Error).message); }
      }} />}
      <ConfirmDialog open={!!pendingSel} onClose={() => setPendingSel(null)}
        onConfirm={() => { setSelId(pendingSel); setPendingSel(null); }}
        title={t("ยังไม่ได้บันทึก", "Not saved yet")} message={t("คุณมีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกโดยไม่บันทึกหรือไม่?", "You have unsaved changes. Leave without saving?")}
        confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} variant="danger" />
      <ConfirmDialog open={!!readInfo} onClose={() => setReadInfo(null)} onConfirm={() => void doRead()} loading={reading}
        title={sel?.ai_read_at ? t("ให้ AI อ่านรูปนี้ใหม่?", "Have AI read this image again?") : t("ให้ AI อ่านรูปนี้?", "Have AI read this image?")}
        confirmText={readInfo?.cached && !sel?.ai_read_at ? t("ใช้ผลเดิม (ฟรี)", "Use previous result (free)") : t("อ่านรูป", "Read image")}
        message={readInfo && <ReadMessage info={readInfo} again={!!sel?.ai_read_at} edited={!!sel?.ai_edited_at || dirty} />} />
    </div>
  );
}

const ADD_BTN = "inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50";

function ReadMessage({ info, again, edited }: { info: ReadInfo; again: boolean; edited: boolean }) {
  const t = useT();
  if (!info.configured) return <>{t("ยังไม่ได้ตั้งค่า AI — แจ้งผู้ดูแลระบบ", "AI is not set up yet — contact your admin")}</>;
  if (!info.quota.on) return <>{t("ผู้ดูแลปิดฟีเจอร์นี้ไว้ — ใส่สี / วาดกล่อง / เลือกฟอนต์เองได้ตามปกติ", "An admin turned this feature off — you can still add colors / draw boxes / pick fonts yourself")}</>;
  return (
    <div className="space-y-1.5 text-sm">
      {info.cached && !again
        ? <p>{t("รูปนี้เคยอ่านแล้วในโปรเจกต์อื่น — ", "This image was already read in another project — ")}<b>{t("ใช้ผลเดิมได้ฟรี", "reuse the result for free")}</b></p>
        : <p>{t("AI จะดูรูปนี้ แล้วบอกสีหลัก · กล่องจัดวาง · ฟอนต์ใกล้เคียง · อารมณ์ภาพ", "AI will look at this image and report main colors · layout boxes · similar fonts · mood")}</p>}
      {info.quota.remaining != null && <p className="text-slate-500">{t(`ใช้ได้อีก ${info.quota.remaining} ครั้ง`, `${info.quota.remaining} uses left`)}</p>}
      {info.can_see_cost && info.est_thb != null && <p className="text-slate-500">{t(`ประมาณ ฿${info.est_thb.toFixed(2)} / ครั้ง (${info.model})`, `About ฿${info.est_thb.toFixed(2)} / run (${info.model})`)}</p>}
      {again && edited && <p className="text-amber-700">{t("ผลอ่านใหม่จะทับที่แก้ไว้ (ย้อนกลับได้จากแจ้งผลมุมจอ)", "The new reading will overwrite your edits (undo from the corner notice)")}</p>}
    </div>
  );
}

function Thumb({ r, active, onClick }: { r: StudioRef; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={r.title ?? undefined}
      className={`relative block h-20 w-20 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-100 md:h-[88px] md:w-[88px] ${active ? "border-violet-500" : "border-transparent hover:border-slate-300"}`}>
      {r.r2_key && <img src={img(r.r2_key, 200)} alt="" className="h-full w-full object-cover" loading="lazy" />}
      {r.ai_result && <span className="absolute right-1 top-1 rounded bg-white/90 px-1 text-[10px] text-violet-700"><Icon name="sparkles" /></span>}
    </button>
  );
}

// ─── กลาง: แถบเครื่องมือ + รูปใหญ่ ───────────────────────────────────────────
function BoardCenter({ sel, draft, setDraft, editable, editBoxes, setEditBoxes, selZone, setSelZone, panelOpen, togglePanel, onAddZone }: {
  sel: StudioRef | null; draft: RefAiResult; setDraft: (f: (d: RefAiResult) => RefAiResult) => void;
  editable: boolean; editBoxes: boolean; setEditBoxes: (v: boolean) => void;
  selZone: number | null; setSelZone: (i: number | null) => void; panelOpen: boolean; togglePanel: () => void; onAddZone: (t: ZoneType) => void;
}) {
  const t = useT();
  const [zoom, setZoom] = useState<number | null>(null);   // null = พอดีจอ
  useEffect(() => setZoom(null), [sel?.id]);
  const step = (d: number) => setZoom((z) => Math.min(4, Math.max(0.1, Math.round(((z ?? 1) + d) * 10) / 10)));
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-slate-50">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-2 py-1.5 text-sm">
        <button type="button" onClick={() => step(-0.25)} className={TOOL} title={t("ซูมออก", "Zoom out")} aria-label={t("ซูมออก", "Zoom out")}><Icon name="zoom-out" /></button>
        <button type="button" onClick={() => setZoom(null)} className={`${TOOL} ${zoom === null ? "bg-violet-100 text-violet-700" : ""}`}>{t("พอดีจอ", "Fit")}</button>
        <button type="button" onClick={() => setZoom(1)} className={`${TOOL} ${zoom === 1 ? "bg-violet-100 text-violet-700" : ""}`}>100%</button>
        <button type="button" onClick={() => step(0.25)} className={TOOL} title={t("ซูมเข้า", "Zoom in")} aria-label={t("ซูมเข้า", "Zoom in")}><Icon name="zoom-in" /></button>
        <span className="mx-1 h-4 w-px bg-slate-300" />
        {editable && (
          <>
            <button type="button" onClick={() => setEditBoxes(!editBoxes)} className={`${TOOL} ${editBoxes ? "bg-violet-600 text-white" : ""}`}><Icon name="square" /> {t("แก้กล่อง", "Edit boxes")}</button>
            <ZoneTypeMenu onPick={onAddZone} className={TOOL} />
            {selZone != null && <span className="text-[11px] text-slate-400">{t("กด Delete ลบกล่องที่เลือก", "Press Delete to remove the selected box")}</span>}
          </>
        )}
        {sel?.source_url && (
          <a href={sel.source_url} target="_blank" rel="noopener noreferrer" className={`${TOOL} text-blue-700`}><Icon name="external-link" /> {t("เปิดหน้าต้นทาง", "Open source page")}</a>
        )}
        <span className="flex-1" />
        <button type="button" onClick={togglePanel} className={TOOL} title={panelOpen ? t("ซ่อนแผงข้าง", "Hide side panel") : t("โชว์แผงข้าง", "Show side panel")}>
          <Icon name="layout-sidebar-right" /> {panelOpen ? t("ซ่อนแผง", "Hide panel") : t("โชว์แผง", "Show panel")}
        </button>
      </div>
      {sel && <BigImage ref_={sel} result={draft} zoom={zoom} editBoxes={editable && editBoxes} selZone={selZone} setSelZone={setSelZone} setDraft={setDraft} />}
    </div>
  );
}
const TOOL = "inline-flex items-center gap-1 rounded-md px-2 py-1 text-slate-600 hover:bg-white";

function BigImage({ ref_, result, zoom, editBoxes, selZone, setSelZone, setDraft, phone }: {
  ref_: StudioRef; result: RefAiResult; zoom: number | null; editBoxes: boolean;
  selZone: number | null; setSelZone: (i: number | null) => void; setDraft: (f: (d: RefAiResult) => RefAiResult) => void; phone?: boolean;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [nat, setNat] = useState({ w: ref_.width ?? 0, h: ref_.height ?? 0 });
  useEffect(() => {
    const el = boxRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const fit = nat.w && nat.h && box.w && box.h ? Math.min((box.w - 24) / nat.w, (box.h - 24) / nat.h, phone ? 10 : 1.5) : 0;
  const scale = zoom ?? fit;
  const dw = Math.max(1, Math.round(nat.w * scale)), dh = Math.max(1, Math.round(nat.h * scale));

  // ลากกล่อง: ย้าย (ตัวกล่อง) · ปรับขนาด (มุมขวาล่าง)
  const drag = useRef<{ i: number; mode: "move" | "size"; sx: number; sy: number; z: RefZone } | null>(null);
  const down = (i: number, mode: "move" | "size") => (e: RPointerEvent) => {
    setSelZone(i);
    if (!editBoxes) return;
    e.preventDefault(); e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { i, mode, sx: e.clientX, sy: e.clientY, z: result.zones[i] };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.sx) / dw, dy = (e.clientY - d.sy) / dh;
    const r3 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
    setDraft((cur) => ({ ...cur, zones: cur.zones.map((z, i) => {
      if (i !== d.i) return z;
      if (d.mode === "move") return { ...z, x: r3(Math.min(d.z.x + dx, 1 - d.z.w)), y: r3(Math.min(d.z.y + dy, 1 - d.z.h)) };
      return { ...z, w: r3(Math.max(0.02, Math.min(d.z.w + dx, 1 - d.z.x))), h: r3(Math.max(0.02, Math.min(d.z.h + dy, 1 - d.z.y))) };
    }) }));
  };
  const up = () => { drag.current = null; };

  return (
    <div ref={boxRef} className={`relative overflow-auto ${phone ? "h-[58vh] rounded-xl bg-slate-100" : "h-[66vh]"}`}>
      <div className="flex min-h-full min-w-full items-center justify-center p-3" style={{ width: Math.max(dw + 24, box.w), height: Math.max(dh + 24, box.h) }}>
        <div className="relative shrink-0 shadow-sm" style={{ width: dw, height: dh }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onClick={() => setSelZone(null)}>
          {ref_.r2_key && (
            <img src={img(ref_.r2_key, 2000)} alt={ref_.title ?? ""} draggable={false} className="h-full w-full select-none object-contain"
              onLoad={(e) => { const im = e.currentTarget; if (im.naturalWidth) setNat({ w: im.naturalWidth, h: im.naturalHeight }); }} />
          )}
          {result.zones.map((z, i) => {
            const info = zoneInfo(z.t);
            const on = selZone === i;
            return (
              <div key={i} onPointerDown={down(i, "move")} onClick={(e) => { e.stopPropagation(); setSelZone(i); }}
                className={`absolute rounded-sm border-2 ${editBoxes ? "cursor-move" : "cursor-pointer"} ${on ? "" : "border-dashed"}`}
                style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%`, borderColor: info.color, background: on ? `${info.color}22` : "transparent", touchAction: editBoxes ? "none" : "auto" }}>
                <span className="absolute -top-5 left-0 whitespace-nowrap rounded px-1 text-[10px] font-medium text-white" style={{ background: info.color }}>{t(info.th, info.en)}</span>
                {z.f?.r2 && <img src={img(z.f.r2, 400)} alt="" draggable={false} className="pointer-events-none h-full w-full select-none object-contain" />}
                {!z.f?.r2 && z.f?.price != null && (
                  <span className="pointer-events-none flex h-full w-full flex-col items-center justify-center bg-white/70 text-center leading-tight">
                    {z.f.compare ? <span className="text-[10px] text-slate-500 line-through">฿{z.f.compare.toLocaleString()}</span> : null}
                    <span className="text-xs font-bold text-rose-600">฿{z.f.price.toLocaleString()}</span>
                  </span>
                )}
                {editBoxes && on && <span onPointerDown={down(i, "size")} className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border border-white" style={{ background: info.color }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── แผงผลอ่าน / ปรับ (PC ขวา · มือถือแผ่นล่าง) ────────────────────────────
function RefPanel({ ref_, draft, setDraft, srcDraft, setSrcDraft, editable, phone, selZone, setSelZone, dirty, onSave, onReset, onRead, reading, onTrash, projectId, onAddZone, onRemoveZone, canManage, onRefUpdated }: {
  ref_: StudioRef; draft: RefAiResult; setDraft: (f: (d: RefAiResult) => RefAiResult) => void;
  srcDraft: string; setSrcDraft: (v: string) => void; editable: boolean; phone: boolean;
  selZone: number | null; setSelZone: (i: number | null) => void;
  dirty: boolean; onSave: () => Promise<void>; onReset: () => void; onRead: () => void; reading: boolean; onTrash: () => void;
  projectId: string; onAddZone: (t: ZoneType) => void; onRemoveZone: (i: number) => void;
  canManage: boolean; onRefUpdated: (r: StudioRef) => void;
}) {
  const toast = useToast();
  const t = useT();
  const ro = !editable;
  const setP = (i: number, p: Partial<{ hex: string; name: string }>) => setDraft((d) => ({ ...d, palette: d.palette.map((c, k) => (k === i ? { ...c, ...p } : c)) }));
  const setZ = (i: number, p: Partial<RefZone>) => setDraft((d) => ({ ...d, zones: d.zones.map((z, k) => (k === i ? { ...z, ...p } : z)) }));
  const setF = (i: number, p: Partial<{ name: string; role: string }>) => setDraft((d) => ({ ...d, fonts: d.fonts.map((f, k) => (k === i ? { ...f, ...p } : f)) }));
  // รอบ 9: ผลอ่านทุกครั้ง + ที่คนแก้ + คลังฟอนต์ (รวมฟอนต์แบรนด์)
  const rr = useRefReads(ref_.id, `${ref_.ai_read_at ?? ""}|${ref_.ai_edited_at ?? ""}|${ref_.ai_model ?? ""}`);
  const libFonts = rr.data?.fonts?.length ? rr.data.fonts : FONT_NAMES;
  const [compareOpen, setCompareOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const fontOptions = useMemo(() => {
    const extra = draft.fonts.map((f) => f.name).filter((n) => !libFonts.includes(n));
    return [...libFonts, ...extra].map((n) => ({ value: n, label: t(n, n.replace("(ค่าเริ่ม)", "(default)")) }));
  }, [draft.fonts, libFonts, t]);
  const src = cleanSourceUrl(srcDraft);
  const copy = (hex: string) => { void navigator.clipboard?.writeText(hex).then(() => toast.success(t(`คัดลอก ${hex} แล้ว`, `Copied ${hex}`))).catch(() => {}); };

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-start gap-2">
        {editable && (
          <ReadModeBar ref_={ref_} fonts={libFonts} reads={rr.data?.reads ?? []} dirty={dirty} reading={reading}
            onRead={onRead} onRefUpdated={onRefUpdated} reloadReads={() => void rr.reload()} />
        )}
        {editable && (
          <button type="button" onClick={onTrash} title={t("ย้ายรูปนี้ไปถังขยะ", "Move this image to trash")} aria-label={t("ย้ายรูปนี้ไปถังขยะ", "Move this image to trash")} className="rounded-lg border border-slate-300 p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>
        )}
      </div>
      {ref_.ai_read_at && <p className="-mt-2 text-[11px] text-slate-400">{t("อ่านโดย ", "Read by ")}{ref_.ai_model ?? "AI"}{ref_.ai_edited_at ? t(" · คนแก้แล้ว", " · edited by a person") : ""}</p>}
      {ref_.ai_read_at && (
        <details className="-mt-2 rounded-lg border border-slate-200 px-2 py-1.5">
          <summary className="flex cursor-pointer items-center gap-1 text-xs text-slate-600">
            <Icon name="history" /> {t("ที่แก้จากผล AI", "Edited from the AI result")}
            {!!rr.data?.changes.length && <span className="rounded-full bg-violet-100 px-1.5 text-[10px] text-violet-700">{rr.data.changes.length}</span>}
          </summary>
          <div className="mt-1.5 space-y-2">
            {rr.error ? <p className="text-[11px] text-rose-600">{rr.error}</p> : <ReadEdits changes={rr.data?.changes ?? []} />}
            <div className="flex flex-wrap gap-2">
              {editable && canManage && (
                <button type="button" onClick={() => setCompareOpen(true)} className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] text-violet-700 hover:bg-violet-100"><Icon name="sparkles" /> {t("เทียบโมเดล", "Compare models")}</button>
              )}
              <button type="button" onClick={() => setStatsOpen(true)} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="chart-bar" /> {t("สรุปการแก้ทั้งหมด", "Edit summary (all)")}</button>
            </div>
          </div>
        </details>
      )}
      {compareOpen && <CompareModal open onClose={() => setCompareOpen(false)} ref_={ref_} reads={rr.data?.reads ?? []} dirty={dirty}
        onApplied={(r, reload) => { onRefUpdated(r); if (reload) void rr.reload(); }} />}
      {statsOpen && <ReadStatsModal open onClose={() => setStatsOpen(false)} />}
      <ElementPieces projectId={projectId} refR2={ref_.r2_key} result={draft} setZ={setZ} editable={editable} phone={phone} />

      <Section title={t("สีหลัก", "Main colors")}action={editable && draft.palette.length < 10 ? () => setDraft((d) => ({ ...d, palette: [...d.palette, { hex: "#888888", name: "" }] })) : undefined}>
        {!draft.palette.length ? <Hint>{t("ยังไม่มีสี — ให้ AI อ่าน หรือกด ＋ เพิ่มเอง", "No colors yet — have AI read the image, or press ＋ to add")}</Hint> : (
          <div className="space-y-1.5">
            {draft.palette.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="color" value={c.hex} disabled={ro} onChange={(e) => setP(i, { hex: normHex(e.target.value) ?? c.hex })} className="h-8 w-8 shrink-0 cursor-pointer rounded border border-slate-200 p-0" aria-label={t("เลือกสี", "Pick color")} />
                <button type="button" onClick={() => copy(c.hex)} className="w-[68px] shrink-0 text-left font-mono text-xs text-slate-600 hover:text-violet-700" title={t("คัดลอกรหัสสี", "Copy color code")}>{c.hex}</button>
                <input value={c.name} readOnly={ro} onChange={(e) => setP(i, { name: e.target.value })} placeholder={t("ชื่อสี", "Color name")} className="min-w-0 flex-1 rounded border border-slate-200 px-2 py-1 text-xs" />
                {editable && <button type="button" onClick={() => setDraft((d) => ({ ...d, palette: d.palette.filter((_, k) => k !== i) }))} className="text-slate-400 hover:text-rose-600" aria-label={t("เอาสีนี้ออก", "Remove this color")}><Icon name="x" /></button>}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title={t("กล่องจัดวาง", "Layout boxes")} extra={editable && !phone ? <ZoneTypeMenu onPick={onAddZone} className="inline-flex items-center gap-0.5 text-violet-600 hover:underline" label={<><Icon name="plus" /> {t("เพิ่ม", "Add")}</>} /> : undefined}>
        {!draft.zones.length ? <Hint>{phone ? t("ยังไม่มีกล่อง (วาดกล่องได้บนคอม)", "No boxes yet (draw boxes on a computer)") : t("ยังไม่มีกล่อง — ให้ AI อ่าน หรือกด ＋ แล้วลากบนรูป", "No boxes yet — have AI read the image, or press ＋ and drag on the image")}</Hint> : (
          <div className="space-y-1.5">
            {draft.zones.map((z, i) => (
              <div key={i} onClick={() => setSelZone(i)} className={`rounded-lg border p-1.5 ${selZone === i ? "border-violet-400 bg-violet-50" : "border-slate-200"}`}>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: zoneInfo(z.t).color }} />
                  <select value={z.t} disabled={ro} onChange={(e) => setZ(i, { t: e.target.value as RefZone["t"] })} className="rounded border border-slate-200 bg-white px-1 py-0.5 text-xs">
                    {ZONE_TYPES.map((zt) => <option key={zt.key} value={zt.key}>{t(zt.th, zt.en)}</option>)}
                  </select>
                  <span className="flex-1 text-[10px] text-slate-400">{Math.round(z.w * 100)}×{Math.round(z.h * 100)}%</span>
                  {editable && <button type="button" onClick={(e) => { e.stopPropagation(); onRemoveZone(i); }} className="text-slate-400 hover:text-rose-600" aria-label={t("ลบกล่อง", "Remove box")} title={t("ลบกล่อง (Delete)", "Remove box (Delete)")}><Icon name="x" /></button>}
                </div>
                <input value={z.c} readOnly={ro} onChange={(e) => setZ(i, { c: e.target.value })} placeholder={t("ข้อความ / คำอธิบายในกล่อง", "Text / description in the box")} className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-xs" />
                {selZone !== i && (z.layer || z.fx?.length || z.font || z.spans || z.mask) && (
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    {[z.layer === "back" ? t("หลังตัวแบบ", "behind") : z.layer === "front" ? t("หน้าตัวแบบ", "in front") : "", z.font ?? "", z.spans ? t(`${z.spans.length} ฟอนต์`, `${z.spans.length} fonts`) : "", z.fx?.length ? `fx: ${z.fx.join(", ")}` : "", z.mask ?? ""].filter(Boolean).join(" · ")}
                  </p>
                )}
                {selZone === i && <ZoneDetails z={z} setZ={(p) => setZ(i, p)} ro={ro} fonts={libFonts} />}
                {(selZone === i || z.f) && (
                  <ZoneFillPanel projectId={projectId} refId={ref_.id} refR2={ref_.r2_key} zone={z} setZ={(p) => setZ(i, p)} editable={editable} phone={phone}
                    colors={draft.palette.map((c) => c.hex)} mood={draft.mood} />
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title={t("ฟอนต์ใกล้เคียง (จากคลังฟอนต์เรา)", "Similar fonts (from our font library)")}action={editable && draft.fonts.length < 5 ? () => setDraft((d) => ({ ...d, fonts: [...d.fonts, { name: FONT_NAMES[0], role: t("หัวข้อ", "Headline") }] })) : undefined}>
        {!draft.fonts.length ? <Hint>{t("ยังไม่มีฟอนต์", "No fonts yet")}</Hint> : (
          <div className="space-y-1.5">
            {draft.fonts.map((f, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <div className="min-w-0 flex-1"><ERPSelect value={f.name} disabled={ro} onChange={(e) => setF(i, { name: e.target.value })} options={fontOptions} /></div>
                <input value={f.role} readOnly={ro} onChange={(e) => setF(i, { role: e.target.value })} placeholder={t("ใช้กับ", "Used for")}className="w-20 rounded border border-slate-200 px-2 py-1.5 text-xs" />
                {editable && <button type="button" onClick={() => setDraft((d) => ({ ...d, fonts: d.fonts.filter((_, k) => k !== i) }))} className="text-slate-400 hover:text-rose-600" aria-label={t("เอาฟอนต์ออก", "Remove font")}><Icon name="x" /></button>}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title={t("อารมณ์ภาพ", "Mood")}>
        <ERPTextarea rows={2} value={draft.mood} readOnly={ro} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, mood: v })); }} placeholder={t("เช่น หรูเรียบ โทนอุ่น", "e.g. elegant, minimal, warm tones")} />
      </Section>
      <Section title={t("เทคนิคที่น่าเอาไปใช้", "Techniques worth reusing")}>
        <ERPTextarea rows={3} value={draft.notes} readOnly={ro} onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, notes: v })); }} />
      </Section>

      <Section title={t("หน้าต้นทางของรูป", "Image source page")}>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1"><ERPInput value={srcDraft} readOnly={ro} onChange={(e) => setSrcDraft(e.target.value)} placeholder={t("https://… (หน้าเว็บ/โพสต์ที่เจอรูปนี้)", "https://… (web page/post where you found this image)")} error={!src.ok} /></div>
          {src.ok && src.url && (
            <a href={src.url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-2 text-xs text-blue-700 hover:bg-blue-100"><Icon name="external-link" /> {t("เปิด", "Open")}</a>
          )}
        </div>
        {!src.ok && <p className="mt-1 text-xs text-rose-600">{src.error}</p>}
      </Section>

      {editable && (
        <div className="sticky bottom-0 flex items-center gap-2 border-t border-slate-100 bg-white pt-2">
          <SaveButton onSave={onSave} disabled={!dirty} label={t("บันทึก", "Save")} block size="sm" />
          {dirty && <button type="button" onClick={onReset} className="shrink-0 text-xs text-slate-500 hover:underline">{t("ยกเลิกที่แก้", "Discard changes")}</button>}
        </div>
      )}
    </div>
  );
}

function Section({ title, action, extra, children }: { title: string; action?: () => void; extra?: React.ReactNode; children: React.ReactNode }) {
  const t = useT();
  return (
    <section>
      <div className="mb-1.5 flex items-center text-xs font-semibold text-slate-500">
        <span className="flex-1">{title}</span>
        {action && <button type="button" onClick={action} className="inline-flex items-center gap-0.5 text-violet-600 hover:underline"><Icon name="plus" /> {t("เพิ่ม", "Add")}</button>}
        {extra}
      </div>
      {children}
    </section>
  );
}
const Hint = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-slate-400">{children}</p>;

function LinkModal({ onClose, onAdd }: { onClose: () => void; onAdd: (imageUrl: string, pageUrl: string | null) => Promise<void> }) {
  const t = useT();
  const [u, setU] = useState("");
  const [page, setPage] = useState("");
  const [busy, setBusy] = useState(false);
  const okU = /^https:\/\//i.test(u.trim());
  const pg = cleanSourceUrl(page);
  return (
    <ERPModal open onClose={onClose} title={t("เพิ่มรูปจากลิงก์", "Add image from link")} size="md" hasUnsavedChanges={!!(u || page)}
      footer={<>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button>
        <SaveButton label={t("เพิ่มรูป", "Add image")}disabled={!okU || !pg.ok} saving={busy} shortcut={false}
          onSave={async () => { setBusy(true); try { await onAdd(u.trim(), pg.ok ? pg.url : null); } finally { setBusy(false); } }} />
      </>}>
      <div className="space-y-3">
        <ERPInput value={u} onChange={(e) => setU(e.target.value)} placeholder={t("ลิงก์รูป https://…/image.jpg", "Image link https://…/image.jpg")} autoFocus />
        <p className="-mt-2 text-xs text-slate-400">{t("คลิกขวาที่รูปบนเว็บ → คัดลอกที่อยู่รูป · บางเว็บไม่ให้ดึง ให้คัดลอกรูปแล้วกด Ctrl+V บนกระดานแทน", "Right-click the image on the web → Copy image address · some sites block fetching; copy the image and press Ctrl+V on the board instead")}</p>
        <ERPInput value={page} onChange={(e) => setPage(e.target.value)} placeholder={t("หน้าต้นทาง (ไม่ใส่ก็ได้) https://…", "Source page (optional) https://…")} error={!pg.ok} />
        {!pg.ok && <p className="-mt-2 text-xs text-rose-600">{pg.error}</p>}
      </div>
    </ERPModal>
  );
}
