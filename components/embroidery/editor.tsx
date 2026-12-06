"use client";
/**
 * 🧵 ไฟล์ปัก — หน้าทำงาน (/master/embroidery/<id>)
 *   ซ้าย: ตัวอย่างฝีเข็ม + เล่นลำดับการปัก · ขวา: ขนาดจริง · ความแน่นตามผ้า · ชนิดฝีเข็ม/รหัสด้าย/ลำดับ ตามสี · คำเตือนส่วนที่บาง/เล็ก
 *   ทุกการแก้คำนวณฝีเข็มใหม่ทันทีในเบราว์เซอร์ (lib/embroidery) · ย้อนกลับได้ (ปุ่ม/Ctrl+Z) · ทำซ้ำ (Ctrl+Y) · บันทึกด้วย SaveBar กลาง
 *   กระดาน = ชุดกระดานกลาง (components/board-kit): ล็อก (ค่าเริ่มต้น · ลูกกลิ้ง = เลื่อนหน้า · ล็อกเข้ม = ห้ามแก้บนกระดาน) · กล่องเครื่องมือลอย · ปุ่มลัด ? · ขยายเต็มจอ (F)
 *   ดาวน์โหลด .DST = สร้างจากที่เห็นบนจอ · ใบสั่งปัก = /print/embroidery/<id> (ใช้ค่าที่บันทึกแล้ว)
 *   จอแคบ: ภาพอยู่บน แผงตั้งค่าเรียงลงมา
 *   เลือกหลายชิ้น (2026-12-04): Shift/Ctrl+คลิก · ลากกรอบ · ติ๊กในลำดับปัก · "เลือกชิ้นคล้ายกัน" → แผงชิ้นตั้งชนิดฝี/เก็บขอบพร้อมกัน · Esc = ยกเลิกเลือก
 *   เลือกชิ้นแล้ว แผงชิ้นขึ้นที่คอลัมน์ขวาแทนค่าตั้งทั้งงาน (ปิด × = กลับ) · คำเตือนส่วนที่ปักไม่สวย = ปุ่มเปิดป๊อป (ERPModal) · หน้ากว้างเกือบเต็มจอ (2026-12-04)
 *   เลื่อนภาพ = กดลูกกลิ้งค้างแล้วลาก · โหมด "ดูชนิดฝี" ระบายสีชิ้นตามชนิดฝี + เส้นประส้ม = ชิ้นที่เก็บขอบ
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { SaveBar } from "@/components/save-bar";
import { ScrollTabs, type TabItem } from "@/components/scroll-tabs";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { useUserPref } from "@/lib/use-user-pref";
import { BoardFullscreenButton, BoardToolbox, type BoardToolGroup } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { ART_ACCEPT } from "@/lib/block-print-ai";
import { skippedNote } from "@/components/block-print/shared";
import { opsToSvgPath, pieceShapes, type BlockPiece } from "@/lib/block-print";
import { AUTO_SATIN_MAX, FULL_FILL_SPACING, isProSettings, proSettings, PRO_GAP_MM, buildPlan, optimizeSequence, cleanSettings, colorsOf, designBox, FABRIC_KINDS, FABRICS, FILL_PATTERNS, isActive, UL_LAYERS, type UlLayer, LIMITS, startWidth, STITCH_TYPES, warningGroups, withSelection, type BoxMm, type EmbSettings, type PieceOpt, type StitchType } from "@/lib/embroidery";
import { applySplit, cutBaseId, mergeCut, moveHandle, pieceHandles, planFrame, reorderSequence, splitPiece, textPiece, type Handle } from "@/lib/embroidery-edit";
import { ProCard } from "./pro-card";
import type { DirLine } from "@/lib/embroidery-satin";
import { StitchPreview, type PreviewView } from "./stitch-preview";
import { GarmentView, saveFabricShot } from "./real-view";
import { assetHref, assetToFile, LibraryLogoPicker } from "./library-pick";
import type { AssetRow } from "@/app/api/assets/shared";
import { SequenceList } from "./sequence-list";
import { PiecePanel, type EditTool, type SimilarBy } from "./piece-panel";
import { TextPieceModal, type TextResult } from "./text-modal";
import { ThreadPalette } from "./thread-palette";
import { readLogoFile, SKIPPED_KEY } from "./list";
import { SelectStep, type PickResult } from "./select-step";
import { ShopFilePanel, useShopPlan } from "./shop-file";
import { OtherFormatsMenu } from "./other-formats";
import { BoardHelp, ExportMenu, Hint, ReadyBadge, StatsChip, ViewMenu } from "./editor-bars";
import { densityReport, readiness, type ReadyIssue } from "@/lib/embroidery-ready";
import { DENSITY_COLOR, DensityPanel } from "./density-panel";
import { API, api, downloadDst, downloadPes, fmtNum, LIST_HREF, planStats, sheetHref, type Design } from "./shared";

/** rev = นับการแก้ชิ้น (แก้จุด/เพิ่มตัวหนังสือ) ไว้รู้ว่ามีอะไรเปลี่ยนต้องบันทึก */
type Snap = { pieces: BlockPiece[]; settings: EmbSettings; rev?: number };
/** ชิ้นใหม่ทำให้กรอบงานเปลี่ยน → ปรับกว้างที่ปักให้ "ขนาดจริงของลายเดิม" เท่าเดิม */
/** หัวลูกศรที่ปลายเส้นทิศ (จุดบนจอ) */
const arrow = (x1: number, y1: number, x2: number, y2: number) => {
  const a = Math.atan2(y2 - y1, x2 - x1), L = 9, w = 0.45;
  return [[x2, y2], [x2 - L * Math.cos(a - w), y2 - L * Math.sin(a - w)], [x2 - L * Math.cos(a + w), y2 - L * Math.sin(a + w)]].map((p) => p.join(",")).join(" ");
};
const keepScale = (oldPieces: BlockPiece[], newPieces: BlockPiece[], st: EmbSettings): number => {
  const ob = designBox(oldPieces.filter(isActive)), nb = designBox(newPieces.filter(isActive));
  return ob.w > 0 && nb.w > 0 ? Math.min(LIMITS.width_max, Math.max(LIMITS.width_min, Math.round(nb.w * (st.width_mm / ob.w) * 10) / 10)) : st.width_mm;
};
type Meta = { name: string; note: string; parent: ParentSkuPickerValue | null };

/** โหมดดูชนิดฝี: สีระบายตามชนิดฝี */
const TYPE_TINT: Record<string, { c: string; th: string }> = {
  fill: { c: "#3b82f6", th: "ถมเต็ม" }, satin: { c: "#a855f7", th: "ซิกแซก" }, run: { c: "#16a34a", th: "เดินเส้น" }, run3: { c: "#0d9488", th: "เดินเส้น 3 ทบ" },
};
const inputCls = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus:border-indigo-400 focus:outline-none disabled:bg-slate-50";

export function EmbroideryEditor({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const canEdit = usePermission("embroidery.edit")
  const fileRef = useRef<HTMLInputElement>(null);
  const [design, setDesign] = useState<Design | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [meta, setMeta] = useState<Meta>({ name: "", note: "", parent: null });
  const [saved, setSaved] = useState<string>("");
  /** ค่าที่บันทึกไว้ล่าสุด — ใช้เทียบก่อน/หลังปรับ (ฝีเข็ม · เวลา) */
  const [base, setBase] = useState<Snap | null>(null);
  const [history, setHistory] = useState<Snap[]>([]);
  /** ทำซ้ำ (Ctrl+Y) — ล้างทุกครั้งที่แก้ใหม่ */
  const [future, setFuture] = useState<Snap[]>([]);
  const [saving, setSaving] = useState(false);
  const [upto, setUpto] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showJumps, setShowJumps] = useState(false);
  const [real, setReal] = useState(true);
  const [showShop, setShowShop] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [askTrash, setAskTrash] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  /** ชิ้นที่เลือก (หลายชิ้นได้) · ลากทิศ/แก้จุด ใช้ได้เมื่อเลือกชิ้นเดียว */
  const [selIds, setSelIds] = useState<string[]>([]);
  const selectedId = selIds.length === 1 ? selIds[0] : null;
  const setSelectedId = (id: string | null) => setSelIds(id ? [id] : []);
  const [typeView, setTypeView] = useState(false);
  /** มุมมองความแน่น: ระบายสีชิ้นแดง/เหลือง/เขียว + รายการชิ้นโปร่ง/รูโหว่ (ชุด T) */
  const [densityView, setDensityView] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  /** ชี้แถวในลำดับปัก → ไฮไลต์ชิ้นบนกระดาน (ชุด R) */
  const [hoverIds, setHoverIds] = useState<string[] | null>(null);
  /** แท็บฝีเข็ม: ค่าขั้นสูง (พับไว้ก่อน · ชุด R) */
  const [stitchAdv, setStitchAdv] = useState(false);
  const [focus, setFocus] = useState<{ key: string; box: BoxMm } | null>(null);
  const [tool, setTool] = useState<EditTool>("select");
  const [compare, setCompare] = useState(false);
  /** วางไฟล์ร้านซ้อนจาง ๆ บนกระดานตอนแก้ (ชุด S) */
  const [ghost, setGhost] = useState(false);
  const [grid, setGrid] = useState(true);
  /** มุมมองกระดาน: ฝีเข็ม (แก้งาน) · บนผ้า (ด้ายนูน + เนื้อผ้า) · บนเสื้อ (ขนาดจริงบนโปโล/เสื้อยืด/หมวก) */
  const [boardView, setBoardView] = useState<"stitch" | "fabric" | "relief" | "garment">("stitch");
  const [colorEdit, setColorEdit] = useState<string | null>(null);
  const [textOpen, setTextOpen] = useState(false);
  /** เส้นทิศที่กำลังลาก (พิกัดงาน) · จุดที่กำลังลากแก้ (ชิ้นตัวอย่างระหว่างลาก) */
  const [draft, setDraft] = useState<DirLine | null>(null);
  const [nodeDrag, setNodeDrag] = useState<{ h: Handle; start: [number, number]; orig: BlockPiece; piece: BlockPiece } | null>(null);
  /** ขั้นเลือกส่วน: pieces = ชิ้นที่จะให้เลือก (ของเดิม หรือจากไฟล์ใหม่) */
  const [picking, setPicking] = useState<{ pieces: BlockPiece[]; fileName?: string; initialOn?: string[]; asset?: { id: string; title: string } | null } | null>(null);
  /** ไฟล์ต้นฉบับในคลัง (B0b) · undefined = ไม่ได้เปลี่ยน · null = เปิดไฟล์จากเครื่อง (ล้างลิงก์) */
  const [assetPatch, setAssetPatch] = useState<{ id: string; title: string } | null | undefined>(undefined);
  const [libOpen, setLibOpen] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  // กระดาน: เต็มจอ (มือถือไม่บังคับ เพราะมีแผงตั้งค่า) · ไม่มีระบบล็อกกระดานแล้ว (เจ้าของสั่ง 2026-11-28)
  const fs = useFullscreenStage("embroidery_board_fullscreen", { phoneAlways: false });
  const [winH, setWinH] = useState(900);
  // ── หน้าเต็มจอ (2026-12-05 เจ้าของเลือกแบบ A): ภาพงานกลางอยู่กับที่ · แผงซ้าย/ขวาเลื่อนในตัว ลากปรับกว้าง พับได้ ([ ]) ──
  const [isLg, setIsLg] = useState(true);
  const [ready, setReady] = useState(false);   // หน้าโหลดเสร็จ (มีกล่องให้วัด)
  const rootRef = useRef<HTMLDivElement>(null);
  const [rootH, setRootH] = useState(0);
  useEffect(() => {
    const on = () => {
      setWinH(window.innerHeight); setIsLg(window.innerWidth >= 1024);
      const el = rootRef.current; if (el) setRootH(Math.max(420, Math.round(window.innerHeight - (el.getBoundingClientRect().top + window.scrollY))));
    };
    on(); window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [ready]);
  const [panels, setPanels] = useUserPref<{ l: boolean; r: boolean }>("embroidery_panels", { l: true, r: true },
    (v) => (v && typeof v === "object" ? { l: (v as { l?: unknown }).l !== false, r: (v as { r?: unknown }).r !== false } : null));
  const splitL = useSplitWidth("embroidery_left_w", { min: 180, reserve: 760, side: "left", cssVar: "--left-w" });
  const splitR = useSplitWidth("embroidery_right_w", { min: 300, reserve: 640 });
  const gridRef = useCallback((el: HTMLDivElement | null) => {
    (splitL.containerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
    (splitR.containerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const gridCols = `${panels.l ? "var(--left-w)" : "40px"} ${panels.l ? "14px" : "0px"} minmax(0,1fr) ${panels.r ? "14px" : "0px"} ${panels.r ? "var(--pv-w)" : "40px"}`;
  // ความสูงภาพงาน = เต็มกล่องกลาง (วัดจริง)
  const boardBoxRef = useRef<HTMLDivElement>(null);
  const [boardBoxH, setBoardBoxH] = useState(480);
  useEffect(() => {
    const el = boardBoxRef.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setBoardBoxH(Math.round(e.contentRect.height)));
    ro.observe(el); return () => ro.disconnect();
  }, [ready]);
  const [tab, setTab] = useState<PanelTab>("size");
  // [ ] = พับ/เปิดแผงซ้าย/ขวา (ใช้รหัสปุ่ม — แป้นไทยก็ได้) · ไม่ทำงานตอนพิมพ์
  const panelsRef = useRef(panels); panelsRef.current = panels;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || window.innerWidth < 1024) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      const p = panelsRef.current;
      if (e.code === "BracketLeft") { e.preventDefault(); panelsRef.current = { ...p, l: !p.l }; setPanels(panelsRef.current); }
      else if (e.code === "BracketRight") { e.preventDefault(); panelsRef.current = { ...p, r: !p.r }; setPanels(panelsRef.current); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [setPanels]);

  const keyOf = (s: Snap | null, m: Meta) => JSON.stringify([s?.settings, s?.rev ?? 0, s?.pieces.length, s?.pieces[0]?.d.length, s?.pieces.map((p) => (p.on === false ? 0 : 1)).join(""), m.name, m.note, m.parent?.id ?? null]);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const d = await api<Design>(`${API}/${id}`);
      const s: Snap = { pieces: d.pieces, settings: cleanSettings(d.settings, d.pieces) };
      const m: Meta = { name: d.name, note: d.note ?? "", parent: d.parent ? { id: d.parent.id, code: d.parent.code, name: d.parent.name } : null };
      setDesign(d); setSnap(s); setBase(s); setMeta(m); setHistory([]); setFuture([]); setSaved(keyOf(s, m));
      try {
        const raw = sessionStorage.getItem(SKIPPED_KEY(id));
        if (raw) { setSkipped(skippedNote(JSON.parse(raw)).filter((t) => !t.startsWith("พื้นหลัง"))); sessionStorage.removeItem(SKIPPED_KEY(id)); }
      } catch { /* ไม่มีที่จำ */ }
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const deferred = useDeferredValue(snap);
  const plan = useMemo(() => (deferred ? buildPlan(deferred.pieces, deferred.settings) : null), [deferred]);
  const box = useMemo(() => (snap ? designBox(snap.pieces) : null), [snap]);
  // ไฟล์จากร้าน: ดูภาพแทนฝีเข็มที่ระบบแปลง · งานที่มีแต่ไฟล์ร้าน (ไม่มีลาย) ดูไฟล์ร้านเสมอ
  const shopPlan = useShopPlan(design, plan?.colors.map((c) => c.color) ?? []);
  const shopOnly = !!snap && snap.pieces.length === 0;
  const viewing = !!shopPlan && (showShop || shopOnly);
  const vplan = viewing ? shopPlan : plan;
  const dirty = !!snap && keyOf(snap, meta) !== saved;
  /** ภาพฝีเข็มของค่าที่บันทึกไว้ (คำนวณเฉพาะตอนมีการแก้ที่ยังไม่บันทึก) */
  const basePlan = useMemo(() => (dirty && base && base.pieces.length ? buildPlan(base.pieces, base.settings) : null), [dirty, base]);

  /** แก้ค่าตั้ง (จดประวัติไว้ย้อนกลับ) */
  const edit = useCallback((fn: (s: EmbSettings) => EmbSettings) => {
    setSnap((cur) => {
      if (!cur) return cur;
      setHistory((h) => [...h.slice(-49), cur]);
      // ผ่านตัวตรวจทุกครั้ง (กันค่า 0/ติดลบทำให้คำนวณค้าง)
      return { ...cur, settings: cleanSettings(fn(cur.settings), cur.pieces) };
    });
    setFuture([]);
    setUpto(null);
  }, []);
  /** แก้ชิ้น (แก้จุด/เพิ่มตัวหนังสือ) + ค่าตั้งที่ต้องเปลี่ยนตาม · จดประวัติไว้ย้อนกลับ */
  const editPieces = useCallback((fn: (p: BlockPiece[]) => BlockPiece[], stFn?: (s: EmbSettings, oldP: BlockPiece[], newP: BlockPiece[]) => EmbSettings) => {
    setSnap((cur) => {
      if (!cur) return cur;
      setHistory((h) => [...h.slice(-49), cur]);
      const pieces = fn(cur.pieces);
      const settings = cleanSettings(stFn ? stFn(cur.settings, cur.pieces, pieces) : cur.settings, pieces);
      return { pieces, settings, rev: (cur.rev ?? 0) + 1 };
    });
    setFuture([]);
    setUpto(null);
  }, []);
  const snapRef = useRef(snap); snapRef.current = snap;
  const histRef = useRef(history); histRef.current = history;
  const futRef = useRef(future); futRef.current = future;
  const undo = useCallback(() => {
    const h = histRef.current, cur = snapRef.current;
    if (!h.length) return;
    setHistory(h.slice(0, -1));
    if (cur) setFuture((f) => [...f.slice(-49), cur]);
    setSnap(h[h.length - 1]);
    setUpto(null);
  }, []);
  const redo = useCallback(() => {
    const f = futRef.current, cur = snapRef.current;
    if (!f.length) return;
    setFuture(f.slice(0, -1));
    if (cur) setHistory((h) => [...h.slice(-49), cur]);
    setSnap(f[f.length - 1]);
    setUpto(null);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") { e.preventDefault(); redo(); }
      else if (e.key === "Escape") setSelIds([]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // เล่นลำดับการปัก
  useEffect(() => {
    if (!playing || !vplan) return;
    let raf = 0;
    const total = vplan.cmds.length;
    const step = Math.max(1, Math.round(total / 600));
    const tick = () => {
      setUpto((u) => {
        const n = (u ?? 0) + step;
        if (n >= total) { setPlaying(false); return null; }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, vplan]);

  const save = async (): Promise<boolean> => {
    if (!snap || !plan) return false;
    if (!meta.name.trim()) { toast.error("ต้องใส่ชื่องาน"); return false; }
    setSaving(true);
    try {
      const body: Record<string, unknown> = { name: meta.name, note: meta.note, parent_sku_id: meta.parent?.id ?? null, settings: snap.settings, ...planStats(shopOnly && shopPlan ? shopPlan : buildPlan(snap.pieces, snap.settings)) };
      if (design && snap.pieces !== design.pieces) { body.pieces = snap.pieces; body.source_file_name = design.source_file_name; }
      if (assetPatch !== undefined) body.source_asset_id = assetPatch?.id ?? null;
      const d = await api<Design>(`${API}/${id}`, { method: "PATCH", json: body });
      setDesign({ ...d, pieces: snap.pieces }); setAssetPatch(undefined);
      setSaved(keyOf(snap, meta)); setBase(snap);
      toast.success("บันทึกแล้ว");
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return false; }
    finally { setSaving(false); }
  };
  const discard = () => { void load(); };

  const replaceFile = async (file: File, asset: { id: string; title: string } | null = null) => {
    try {
      const r = await readLogoFile(file);
      setPicking({ pieces: r.pieces, fileName: file.name, asset });
      setSkipped(skippedNote(r.skipped).filter((t) => !t.startsWith("พื้นหลัง")));
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปิดไฟล์ไม่สำเร็จ"); }
  };
  const replaceFromAsset = async (a: AssetRow) => {
    try { const r = await assetToFile(a); await replaceFile(r.file, r.asset); }
    catch (e) { toast.error(e instanceof Error ? e.message : "เปิดไฟล์ไม่สำเร็จ"); }
  };
  /** ผลขั้นเลือกส่วน → ใช้กับงานนี้ (ย้อนกลับได้) · แยกหลายงาน: กลุ่มแรกอยู่งานนี้ กลุ่มอื่นสร้างงานใหม่ */
  const applyPick = async (r: PickResult) => {
    const pk = picking; if (!pk || !snap) return;
    setPicking(null);
    const sets = r.mode === "one" ? [{ ids: r.on, label: "" }] : r.sets;
    const mine = withSelection(pk.pieces, sets[0].ids);
    const isNewFile = !!pk.fileName;
    setHistory((h) => [...h.slice(-49), snap]);
    setSnap({ pieces: mine, settings: cleanSettings({ ...snap.settings, width_mm: r.mode === "one" && r.widthMm ? r.widthMm : isNewFile || r.mode === "split" || shopOnly ? startWidth(mine) : snap.settings.width_mm, piece_types: isNewFile ? {} : snap.settings.piece_types }, mine) });
    if (isNewFile && design) { setDesign({ ...design, source_file_name: pk.fileName ?? design.source_file_name }); setAssetPatch(pk.asset ?? null); }
    setSelectedId(null); setUpto(null);
    if (sets.length > 1) {
      try {
        for (const set of sets.slice(1)) {
          const pieces = withSelection(pk.pieces, set.ids);
          const settings = cleanSettings({ ...snap.settings, width_mm: startWidth(pieces), piece_types: {} }, pieces);
          await api<Design>(API, { json: { name: `${meta.name} – ${set.label}`, source_file_name: pk.fileName ?? design?.source_file_name ?? null, parent_sku_id: meta.parent?.id ?? null, pieces, settings, ...planStats(buildPlan(pieces, settings)), source_asset_id: pk.fileName ? pk.asset?.id ?? null : design?.source_asset?.id ?? null } });
        }
        toast.success(`สร้างงานใหม่อีก ${sets.length - 1} งานจากกลุ่มที่เหลือแล้ว (ดูที่หน้ารายการ) · งานนี้ใช้ ${sets[0].label} — กดบันทึก`);
      } catch (e) { toast.error(e instanceof Error ? e.message : "สร้างงานไม่สำเร็จ"); }
    } else toast.success("เปลี่ยนส่วนที่ปักแล้ว — กดบันทึกเพื่อใช้ (ย้อนกลับได้)");
  };

  const toTrash = async () => {
    try {
      await api(`${API}/${id}`, { method: "DELETE" });
      toast.success("ย้ายเข้าถังขยะแล้ว — กู้คืนได้ที่ถังขยะหน้ารายการ");
      router.push(LIST_HREF);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
  };

  const openSheet = async () => {
    if (dirty && !(await save())) return;
    window.open(sheetHref(id), "_blank");
  };

  // คลิกชิ้น → เด้งไปแท็บ "ชิ้น" (แผงขวาพับอยู่ = เปิดให้) — ต้องอยู่ก่อน return ด้านล่าง (ลำดับ hook)
  const hasSel = selIds.length > 0;
  const isReady = !!(design && snap && plan && vplan && box) && !err;
  useEffect(() => { setReady(isReady); }, [isReady]);
  useEffect(() => {
    if (hasSel && !viewing) { setTab("piece"); if (!panelsRef.current.r && window.innerWidth >= 1024) setPanels({ ...panelsRef.current, r: true }); }
  }, [hasSel, viewing]);   // eslint-disable-line react-hooks/exhaustive-deps
  /** ความแน่นรายชิ้น + รูโหว่ (ชุด T) — ใช้ทั้งมุมมองความแน่นและป้ายพร้อมปัก · ต้องอยู่ก่อน return (ลำดับ hook) */
  const dens = useMemo(() => (plan && !viewing && !shopOnly ? densityReport(plan) : null), [plan, viewing, shopOnly]);
  const densTint = useMemo(() => (densityView && dens ? { fill: Object.fromEntries(dens.pieces.map((d) => [d.id, DENSITY_COLOR[d.level]])), alpha: 0.85 } : null), [densityView, dens]);
  if (err) return <div className="mx-auto max-w-3xl p-6"><div className="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700">{err} <button className="ml-2 underline" onClick={() => void load()}>ลองใหม่</button></div></div>;
  if (!design || !snap || !plan || !vplan || !box) return <div className="mx-auto max-w-6xl p-6 text-sm text-slate-500">กำลังโหลด…</div>;

  const st = snap.settings;
  const ratio = box.w > 0 ? box.h / box.w : 1;
  const setWidth = (mm: number) => edit((s) => ({ ...s, width_mm: Math.min(LIMITS.width_max, Math.max(LIMITS.width_min, Math.round(mm * 10) / 10)) }));
  const fk = FABRIC_KINDS.find((f) => f.key === st.fabric_kind) ?? null;
  const fkTweaked = !!fk && (fk.fill_spacing !== st.fill_spacing || fk.satin_spacing !== st.satin_spacing || fk.pull_comp !== st.pull_comp || fk.satin_split !== st.satin_split || fk.ul_layers.join() !== st.ul_layers.join());
  const toggleLayer = (l: UlLayer) => edit((s) => ({ ...s, ul_layers: s.ul_layers.includes(l) ? s.ul_layers.filter((x) => x !== l) : [...s.ul_layers, l] }));
  const cmp = basePlan && !viewing ? basePlan : null;
  const wgroups = warningGroups(plan, st.width_mm);
  const sel = selectedId ? plan.pieces.find((p) => p.id === selectedId) ?? null : null;
  const selInfos = selIds.map((i) => plan.pieces.find((p) => p.id === i)).filter((p): p is NonNullable<typeof p> => !!p);
  /** คลิกชิ้น: additive = เพิ่ม/เอาออก · ไม่ใช่ = เลือกชิ้นเดียว (คลิกที่ว่าง = ยกเลิก) */
  const pickPiece = (id: string | null, additive: boolean) => {
    if (!additive) { setSelIds(id ? [id] : []); return; }
    if (!id) return;
    setSelIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setTool("select");
  };
  const boxSelect = (ids: string[], additive: boolean) => { setSelIds((cur) => (additive ? [...cur, ...ids.filter((i) => !cur.includes(i))] : ids)); setTool("select"); };
  const selectSimilar = (by: SimilarBy) => {
    const b = selInfos[0]; if (!b) return;
    const ids = plan.pieces.filter((p) => p.type !== "skip" && (by === "color" ? p.color === b.color : by === "type" ? p.type === b.type : Math.abs(p.width - b.width) <= Math.max(0.3, b.width * 0.3))).map((p) => p.id);
    setSelIds(ids); setTool("select");
    toast.success(`เลือก ${ids.length} ชิ้นที่${by === "color" ? "สีเดียวกัน" : by === "type" ? "ชนิดฝีเดียวกัน" : "กว้างพอ ๆ กัน"}แล้ว`);
  };
  const pieceMode = selInfos.length > 0 && !viewing;

  const thinFill = plan.pieces.filter((p) => p.type === "fill" && p.width < AUTO_SATIN_MAX);
  const tint = densTint ?? (typeView ? { fill: Object.fromEntries(plan.pieces.filter((p) => TYPE_TINT[p.type]).map((p) => [p.id, TYPE_TINT[p.type].c])), edged: true } : null);
  const activeColors = colorsOf(snap.pieces, true);
  /** ป้ายพร้อมปัก % (ชุด R) — ดูไฟล์จากร้านอยู่ = ไม่คิด (ไม่ใช่งานที่ระบบแปลง) */
  const readyInfo = !viewing && !shopOnly ? readiness(plan, st.width_mm, { satinSplit: st.satin_split, density: dens }) : null;
  /** ทำให้ชิ้นแน่นขึ้น (ชุด T): ชิ้นถมที่ปักรวมผืนกับชิ้นอื่น + ยังไม่เปิดถมแน่นแบบร้าน = เปิดให้ทั้งงาน (ตั้งรายชิ้นแล้วจะหลุดจากผืน) · ที่เหลือ = ลดระยะห่างแถวรายชิ้นลง 25% */
  const applyDense = (ids: string[]) => {
    const ps = ids.map((id) => plan.pieces.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p && (p.type === "fill" || p.type === "satin"));
    if (!ps.length) return;
    edit((s) => {
      const piece_opts = { ...s.piece_opts };
      let full = s.full_fill;
      for (const p of ps) {
        if (p.type === "fill" && (p.mergedInto || p.mergedCount) && !s.full_fill) { full = true; continue; }
        const cur = piece_opts[p.id]?.spacing ?? (p.type === "satin" ? s.satin_spacing : s.full_fill ? Math.min(s.fill_spacing, FULL_FILL_SPACING) : s.fill_spacing);
        piece_opts[p.id] = { ...(piece_opts[p.id] ?? {}), spacing: Math.max(LIMITS.spacing_min, Math.round(cur * 0.75 * 100) / 100) };
      }
      return { ...s, piece_opts, full_fill: full };
    });
    toast.undo(`เพิ่มความแน่น ${ps.length} ชิ้นแล้ว`, undo, { ms: 8000 });
  };
  const runOptimize = () => {
    setOptimizing(true);
    setTimeout(() => {
      try {
        const r = optimizeSequence(snap.pieces, snap.settings);
        if (r.after < r.before) { edit((s) => ({ ...s, sequence: r.sequence })); toast.undo(`ตัดด้าย ${r.before} → ${r.after} ครั้ง`, undo, { ms: 8000 }); }
        else toast.info(`ลำดับตอนนี้ตัดด้ายน้อยที่สุดแล้ว (${r.before} ครั้ง) — ชิ้นที่อยู่ห่างกันเกิน ${st.trim_at} มม. ต้องตัดด้ายเสมอ`);
      } finally { setOptimizing(false); }
    }, 30);
  };
  const showIssue = (i: ReadyIssue) => {
    if (i.ids.length) setSelIds(i.ids);
    if (i.box) setFocus({ key: `${i.key}:${Date.now()}`, box: i.box });
  };
  const fixIssue = (i: ReadyIssue) => {
    if (i.fix === "satin") { setTypeMany(i.ids, "satin"); toast.undo(`เปลี่ยน ${i.ids.length} ชิ้นเป็นซิกแซกแล้ว`, undo, { ms: 8000 }); }
    else if (i.fix === "split") { edit((s) => ({ ...s, satin_split: Math.max(LIMITS.split_min, Math.min(s.satin_split, 6)) })); toast.undo("แตกฝีซิกแซกที่ยาวเกิน 6 มม. แล้ว", undo, { ms: 8000 }); }
    else if (i.fix === "optimize") runOptimize();
    else if (i.fix === "dense") applyDense(i.ids);
    else if (i.fix === "run" || i.fix === "fill" || i.fix === "skip") { setTypeMany(i.ids, i.fix); toast.undo(i.fix === "skip" ? `ไม่ปัก ${i.ids.length} ชิ้นนี้แล้ว` : `เปลี่ยน ${i.ids.length} ชิ้นเป็น${i.fix === "run" ? "เดินเส้น" : "ถมเต็ม"}แล้ว`, undo, { ms: 8000 }); }
    else if (i.fix === "grow" && i.group?.fixWidthMm) { setWidth(i.group.fixWidthMm); toast.undo(`ขยายงานเป็น ${(i.group.fixWidthMm / 10).toFixed(1)} ซม. แล้ว`, undo, { ms: 8000 }); }
  };
  /** ตั้งชื่อชิ้น (ว่าง = กลับเป็นชื่อเดา) · ย้อนกลับได้ · บันทึกพร้อมงาน */
  const renamePiece = (pid: string, name: string) => {
    editPieces((ps) => ps.map((p, k) => (p.id === pid ? { ...p, name: name.slice(0, 60) || `ชิ้น ${k + 1}` } : p)));
    toast.undo(name ? `ตั้งชื่อ "${name.slice(0, 60)}" แล้ว` : "กลับเป็นชื่อที่ระบบเดาแล้ว", undo, { ms: 6000 });
  };
  const seqProps = {
    plan, custom: st.sequence.length > 0, selectedIds: selIds, canEdit, optimizing, onOptimize: runOptimize, onHover: setHoverIds, onRename: renamePiece,
    onSelect: (pid: string, add: boolean) => { pickPiece(pid, add); const p = plan.pieces.find((x) => x.id === pid); if (p && !add) setFocus({ key: `${pid}:${Date.now()}`, box: p.box }); },
    onSelectMany: (ids: string[]) => { setSelIds(ids); setTool("select"); const ps = plan.pieces.filter((p) => ids.includes(p.id)); if (ps.length) { const x0 = Math.min(...ps.map((p) => p.box.x)), y0 = Math.min(...ps.map((p) => p.box.y)); setFocus({ key: `g${ids[0]}:${Date.now()}`, box: { x: x0, y: y0, w: Math.max(...ps.map((p) => p.box.x + p.box.w)) - x0, h: Math.max(...ps.map((p) => p.box.y + p.box.h)) - y0 } }); } },
    onReorder: (from: number, to: number) => edit((s) => ({ ...s, sequence: reorderSequence(s.sequence, plan.pieces.map((p) => p.id), from, to) })),
    onAuto: () => edit((s) => ({ ...s, sequence: [] })),
  };
  /** ปุ่ม "ปักแบบช่างมืออาชีพ" (ชุด P) — ตั้งทุกชิ้น · ย้อนกลับได้จากแจ้งผล/Ctrl+Z */
  const applyPro = () => {
    edit((s) => proSettings(s));
    toast.undo("ตั้งแบบช่างมืออาชีพแล้ว — ซิกแซกส่วนแคบ · ถมตั้ง/นอน · ไม่เดินขอบ · กันช่องไฟ", undo, { ms: 8000 });
  };
  /** มีดตัดชิ้น: เส้นที่ลาก (พิกัดงาน) → ตัดชิ้นที่เลือกเป็น 2 ชิ้น แล้วเลือกชิ้นแรกไว้ */
  const cutWith = (x1: number, y1: number, x2: number, y2: number) => {
    const s0 = snapRef.current;
    if (!sel || !s0) return;
    const piece = s0.pieces.find((p) => p.id === sel.id);
    if (!piece) return;
    const a = frame.toFile(x1, y1), b = frame.toFile(x2, y2);
    const halves = splitPiece(piece, [a[0], a[1], b[0], b[1]], new Set(s0.pieces.map((p) => p.id)));
    if (!halves) { toast.error("เส้นไม่ได้ผ่านกลางชิ้นนี้ — ลากให้ข้ามชิ้นจากขอบหนึ่งไปอีกขอบ"); return; }
    const pid = piece.id;
    editPieces((ps) => applySplit(ps, s0.settings, pid, halves).pieces, (st0, oldP) => applySplit(oldP, st0, pid, halves).settings);
    setSelIds([halves[0].id]); setTool("select");
    toast.success("ตัดเป็น 2 ชิ้นแล้ว — ตั้งชนิดฝี/ทิศแยกกันได้ · ย้อนกลับได้ (Ctrl+Z)");
  };
  /** รวมชิ้นที่ตัดมากลับเป็นชิ้นเดิม */
  const mergeBack = (id: string) => {
    const s0 = snapRef.current;
    if (!s0) return;
    const r = mergeCut(s0.pieces, s0.settings, id);
    if (!r) { toast.error("ไม่พบชิ้นที่ตัดคู่กัน"); return; }
    editPieces(() => r.pieces, () => r.settings);
    setSelIds([r.id]);
    toast.success("รวมกลับเป็นชิ้นเดิมแล้ว — ย้อนกลับได้ (Ctrl+Z)");
  };
  const setTypeMany = (ids: string[], t: StitchType | null) => edit((s) => { const pt = { ...s.piece_types }; for (const i of ids) { if (t) pt[i] = t; else delete pt[i]; } return { ...s, piece_types: pt }; });
  const piecesOfColor = (c: string) => snap.pieces.filter((p) => (p.color ?? "#000000") === c).length;
  const moveColor = (c: string, dir: -1 | 1) => edit((s) => {
    const o = [...s.color_order];
    const vis = o.filter((x) => activeColors.includes(x));
    const other = vis[vis.indexOf(c) + dir];
    if (!other) return s;
    const i = o.indexOf(c), j = o.indexOf(other);
    [o[i], o[j]] = [o[j], o[i]];
    return { ...s, color_order: o };
  });
  const setColor = (c: string, patch: Partial<EmbSettings["colors"][string]>) => edit((s) => ({ ...s, colors: { ...s.colors, [c]: { ...s.colors[c], ...patch } } }));
  const setPieceType = (pid: string, t: StitchType | null) => edit((s) => {
    const pt = { ...s.piece_types };
    if (t) pt[pid] = t; else delete pt[pid];
    return { ...s, piece_types: pt };
  });
  // ───── หน้าจอแก้ลาย (รอบ 4) ─────
  const frame = planFrame(snap.pieces, st);
  const selPiece = sel ? snap.pieces.find((p) => p.id === sel.id) ?? null : null;
  const selOpt: PieceOpt = sel ? st.piece_opts[sel.id] ?? {} : {};
  const setPieceOpt = (pid: string, patch: Partial<Record<keyof PieceOpt, unknown>>) => edit((s) => {
    const po: Record<string, unknown> = { ...(s.piece_opts[pid] ?? {}) };
    for (const [k, v] of Object.entries(patch)) { if (v == null || (typeof v === "number" && !Number.isFinite(v))) delete po[k]; else po[k] = v; }
    return { ...s, piece_opts: { ...s.piece_opts, [pid]: po as PieceOpt } };
  });
  const resetPieces = (pids: string[]) => edit((s) => {
    const po = { ...s.piece_opts }, pt = { ...s.piece_types };
    for (const pid of pids) { delete po[pid]; delete pt[pid]; }
    return { ...s, piece_opts: po, piece_types: pt };
  });
  /** ตั้งค่ารายชิ้นหลายชิ้นพร้อมกัน (1 ครั้ง = ย้อนกลับได้ทีเดียว) */
  const setOptMany = (pids: string[], patch: Partial<Record<keyof PieceOpt, unknown>>) => edit((s) => {
    const all = { ...s.piece_opts };
    for (const pid of pids) {
      const po: Record<string, unknown> = { ...(all[pid] ?? {}) };
      for (const [k, v] of Object.entries(patch)) { if (v == null || (typeof v === "number" && !Number.isFinite(v))) delete po[k]; else po[k] = v; }
      all[pid] = po as PieceOpt;
    }
    return { ...s, piece_opts: all };
  });
  /**
   * เปลี่ยนสีด้ายของชิ้น (ids) → สีใหม่ · ค่าตั้งของสีเดิม (ชนิดฝี/มุม/ปัก) ตามไปด้วย · เลือกจากจานด้าย = ใส่รหัสด้ายให้
   *   ย้ายทั้งกลุ่ม = สีใหม่อยู่ลำดับเดิมของสีเก่า · ย้ายบางชิ้น = สีใหม่ต่อท้ายสีเก่า (ถ้ายังไม่มีสีนั้น)
   */
  const recolor = (ids: string[], hex: string, label: string | null) => {
    const to = hex.toLowerCase();
    const idSet = new Set(ids);
    editPieces((ps) => ps.map((p) => (idSet.has(p.id) ? { ...p, color: to } : p)), (s0, oldP) => {
      const from = oldP.find((p) => idSet.has(p.id))?.color ?? "#000000";
      if (from === to) return s0;
      const wholeGroup = !oldP.some((p) => !idSet.has(p.id) && (p.color ?? "#000000") === from);
      const colors = { ...s0.colors };
      const base = colors[from] ?? { type: "auto" as const, angle: 45, thread: "", on: true };
      const keepThread = (t: string) => (label && (!t || t.startsWith("Brother ")) ? label : t);
      if (!colors[to]) colors[to] = { ...base, thread: keepThread(wholeGroup ? base.thread : "") };
      else if (label) colors[to] = { ...colors[to], thread: keepThread(colors[to].thread) };
      let order = s0.color_order.filter((c) => c !== to);
      const at = order.indexOf(from);
      order = wholeGroup ? order.map((c) => (c === from ? to : c)) : [...order.slice(0, at + 1), to, ...order.slice(at + 1)];
      if (wholeGroup) delete colors[from];
      return { ...s0, colors, color_order: order };
    });
    toast.success(`เปลี่ยนสีด้าย ${ids.length} ชิ้นแล้ว${label ? ` (${label})` : ""} — ย้อนกลับได้`);
  };
  const pickTool = (t: EditTool) => { if (t !== "select" && !sel) { toast.error(selIds.length > 1 ? "ลากทิศ/แก้จุด/ตัด ทำได้ทีละชิ้น — คลิกเลือกชิ้นเดียวก่อน" : "คลิกเลือกชิ้นในภาพ หรือในรายการลำดับปักก่อน"); return; } setTool(t); setDraft(null); };
  /** ลากเส้นทิศฝีเข็มบนชิ้นที่เลือก (พิกัดงาน → เก็บเป็นพิกัดไฟล์) */
  const onDraw = (e: { phase: "down" | "move" | "up"; x: number; y: number }) => {
    if (!sel) return;
    if (e.phase === "down") setDraft([e.x, e.y, e.x, e.y]);
    else if (e.phase === "move") setDraft((d) => (d ? [d[0], d[1], e.x, e.y] : d));
    else {
      const d = draft;
      setDraft(null);
      if (!d || Math.hypot(e.x - d[0], e.y - d[1]) < 0.8) return;
      if (tool === "knife") { cutWith(d[0], d[1], e.x, e.y); return; }
      const a = frame.toFile(d[0], d[1]), b = frame.toFile(e.x, e.y);
      const lines = [...(selOpt.lines ?? []), [a[0], a[1], b[0], b[1]]];
      // ชิ้นถมเต็มที่แคบ (≤ 8 มม.) ลากเส้นทิศ = อยากให้ฝีโค้งตามตัวอักษร → เปลี่ยนเป็นซิกแซกให้เลย
      if (sel.type === "fill" && sel.width <= 8) {
        const pid = sel.id;
        edit((s) => ({ ...s, piece_types: { ...s.piece_types, [pid]: "satin" }, piece_opts: { ...s.piece_opts, [pid]: { ...(s.piece_opts[pid] ?? {}), lines: lines as DirLine[] } } }));
        toast.success("ชิ้นนี้แคบ — เปลี่ยนเป็นซิกแซกให้แล้ว ฝีจะโค้งตามเส้นที่ลาก (ย้อนกลับได้)");
      } else setPieceOpt(sel.id, { lines });
    }
  };
  const fileAt = (v: PreviewView, cx: number, cy: number) => { const [px, py] = v.toPlan(cx, cy); return frame.toFile(px, py); };
  const overlay = (v: PreviewView) => {
    const S = (fx: number, fy: number) => { const [px, py] = frame.toPlan(fx, fy); return v.toScreen(px, py); };
    const out: React.ReactNode[] = [];
    // ชุด S: ไฟล์ร้านซ้อนจาง ๆ (ย่อ/ขยายให้กว้างเท่างานเรา จุดกึ่งกลางตรงกัน) — ไว้ลากจุด/ทิศตามของร้าน
    if (ghost && shopPlan && !viewing && shopPlan.width > 0) {
      const f = plan.width > 0 ? plan.width / shopPlan.width : 1;
      let d = "", pen = false;
      for (const c of shopPlan.cmds) {
        if (c.t === "stitch") { const [sx, sy] = v.toScreen(c.x * f, c.y * f); d += `${pen ? "L" : "M"}${sx.toFixed(1)} ${sy.toFixed(1)}`; pen = true; }
        else if (c.t === "jump" || c.t === "trim" || c.t === "color") { pen = false; const [sx, sy] = v.toScreen(c.x * f, c.y * f); d += `M${sx.toFixed(1)} ${sy.toFixed(1)}`; }
      }
      if (d) out.push(<path key="ghost" d={d} fill="none" stroke="#e11d48" strokeOpacity={0.45} strokeWidth={1} style={{ pointerEvents: "none" }} />);
    }
    // ชุด T: รูโหว่ (กรอบประแดง) ตอนเปิดมุมมองความแน่น
    if (densityView && dens && !viewing) for (const h of dens.holes) {
      const [ax, ay] = v.toScreen(h.box.x, h.box.y), [bx, by] = v.toScreen(h.box.x + h.box.w, h.box.y + h.box.h);
      out.push(<rect key={`hole${h.key}`} x={ax - 2} y={ay - 2} width={bx - ax + 4} height={by - ay + 4} fill="rgba(226,75,74,0.12)" stroke="#A32D2D" strokeWidth={1.5} strokeDasharray="4 3" style={{ pointerEvents: "none" }} />);
    }
    // ชี้แถวในลำดับปัก → ไฮไลต์ชิ้นบนกระดาน (วาดเป็น SVG ทับ — ไม่วาดภาพฝีเข็มใหม่)
    if (hoverIds?.length && !viewing) {
      const hs = new Set(hoverIds);
      let d = "";
      for (const p of plan.pieces) if (hs.has(p.id)) for (const r of p.rings) {
        r.forEach(([x, y], i) => { const [sx, sy] = v.toScreen(x, y); d += `${i ? "L" : "M"}${sx.toFixed(1)} ${sy.toFixed(1)}`; });
        d += "Z";
      }
      if (d) out.push(<path key="hover" d={d} fill="rgba(250,204,21,0.28)" fillRule="evenodd" stroke="#ca8a04" strokeWidth={1.5} />);
    }
    // เส้นทิศของชิ้นที่เลือก
    if (sel && !viewing) (selOpt.lines ?? []).forEach((l, i) => {
      const [x1, y1] = S(l[0], l[1]), [x2, y2] = S(l[2], l[3]);
      out.push(<g key={`l${i}`}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ea580c" strokeWidth={2.5} /><circle cx={x1} cy={y1} r={3.5} fill="#ea580c" /><polygon points={arrow(x1, y1, x2, y2)} fill="#ea580c" /></g>);
    });
    if (draft) { const [x1, y1] = v.toScreen(draft[0], draft[1]), [x2, y2] = v.toScreen(draft[2], draft[3]); out.push(<line key="draft" x1={x1} y1={y1} x2={x2} y2={y2} stroke={tool === "knife" ? "#e11d48" : "#ea580c"} strokeWidth={2.5} strokeDasharray="6 4" />); }
    // แก้จุด: เส้นขอบ (ชิ้นตัวอย่างระหว่างลาก) + จุดลากได้
    if (tool === "node" && selPiece && !viewing) {
      const p = nodeDrag?.piece ?? selPiece;
      const a = frame.scale * v.k, [ox, oy] = S(p.ax, p.ay);
      out.push(<path key="outline" d={pieceShapes(p).map((sh) => opsToSvgPath(sh.d, a, a, ox, oy)).join(" ")} fill="rgba(79,70,229,0.08)" stroke="#4f46e5" strokeWidth={1.2} />);
      const hs = pieceHandles(p);
      hs.forEach((h, i) => {
        const [x, y] = S(h.x, h.y);
        out.push(<circle key={`h${i}`} cx={x} cy={y} r={nodeDrag?.h.i === h.i && nodeDrag.h.s === h.s ? 6 : 4.5} fill="#fff" stroke="#4f46e5" strokeWidth={1.5} style={{ pointerEvents: "auto", cursor: "move", touchAction: "none" }}
          onPointerDown={(e) => { e.stopPropagation(); (e.target as Element).setPointerCapture(e.pointerId); setNodeDrag({ h, start: fileAt(v, e.clientX, e.clientY), orig: p, piece: p }); }}
          onPointerMove={(e) => { if (!nodeDrag) return; const [fx, fy] = fileAt(v, e.clientX, e.clientY); setNodeDrag({ ...nodeDrag, piece: moveHandle(nodeDrag.orig, nodeDrag.h, fx - nodeDrag.start[0], fy - nodeDrag.start[1]) }); }}
          onPointerUp={() => {
            const nd = nodeDrag; setNodeDrag(null);
            if (!nd || nd.piece === nd.orig) return;
            editPieces((ps) => ps.map((q) => (q.id === nd.piece.id ? nd.piece : q)), (s0, oldP, newP) => ({ ...s0, width_mm: keepScale(oldP, newP, s0) }));
          }} />);
      });
      if (hs.length >= 600) out.push(<text key="many" x={8} y={v.h - 10} fontSize={11} fill="#b45309">ชิ้นนี้มีจุดเยอะ แสดงแค่ 600 จุดแรก</text>);
    }
    return out.length ? <>{out}</> : null;
  };
  /** พิมพ์ตัวหนังสือ → ชิ้นใหม่ วางใต้ลายเดิม (ขนาดจริงตามที่ตั้ง · ลายเดิมขนาดเท่าเดิม) */
  const addText = (r: TextResult) => {
    setTextOpen(false);
    const active = snap.pieces.filter(isActive);
    const b = designBox(active);
    const sc = active.length && b.w > 0 ? frame.scale : 1;
    const hf = r.heightMm / sc;
    const piece = textPiece(r.ops, { id: `t${Date.now().toString(36)}`, name: r.text.slice(0, 40), color: r.color, heightFile: hf, at: active.length ? [b.x, b.y + b.h + hf * 0.5] : [0, 0] });
    editPieces((ps) => [...ps, piece], (s0, oldP, newP) => ({ ...s0, width_mm: active.length ? keepScale(oldP, newP, s0) : Math.max(LIMITS.width_min, Math.round(piece.ow * sc * 10) / 10) }));
    setSelectedId(piece.id);
    toast.success("เพิ่มตัวหนังสือแล้ว — ลากทิศฝี/ตั้งค่าได้ที่แผงชิ้น · กดบันทึกเพื่อใช้");
  };
  const tabItems: TabItem[] = shopOnly ? [{ key: "file", label: "ไฟล์", icon: "file" }] : [
    ...(!isLg ? [{ key: "seq", label: "ลำดับปัก", icon: "list", count: plan.pieces.length }] : []),
    { key: "piece", label: "ชิ้น", icon: "pointer", count: selInfos.length || null, dirty: wgroups.length > 0 && !selInfos.length },
    { key: "size", label: "ขนาด/ผ้า", icon: "ruler" },
    { key: "stitch", label: "ฝีเข็ม", icon: "palette" },
    { key: "file", label: "ไฟล์", icon: "file" },
  ];
  const tabNow: PanelTab = tabItems.some((t) => t.key === tab) ? tab : (tabItems[0].key as PanelTab);
  const boardFit = fs.on ? Math.max(260, winH - (winH < 700 ? 150 : 110)) : Math.max(200, boardBoxH);
  /** กล่องเครื่องมือ (ของกลาง BoardToolbox) */
  const toolGroups: BoardToolGroup[] = [
    { key: "edit", label: "แก้งาน", tools: [
      { key: "select", icon: "i:pointer", label: "เลือกชิ้น", hotkey: "V", active: tool === "select", onClick: () => pickTool("select") },
      { key: "dir", icon: "i:line", label: "ลากทิศฝีเข็ม", hotkey: "D", active: tool === "dir", onClick: () => pickTool("dir") },
      { key: "node", icon: "i:vector-bezier", label: "แก้จุดรูปทรง", hotkey: "N", active: tool === "node", onClick: () => pickTool("node") },
      { key: "knife", icon: "i:scissors", label: "ตัดชิ้น", hotkey: "K", active: tool === "knife", onClick: () => pickTool("knife") },
      { key: "text", icon: "i:typography", label: "ตัวหนังสือ", hotkey: "T", onClick: () => setTextOpen(true) },
    ] },
    { key: "hist", label: "ประวัติ", tools: [
      { key: "undo", icon: "i:arrow-back-up", label: "ย้อนกลับ", hint: "Ctrl+Z", disabled: !history.length, onClick: undo },
      { key: "redo", icon: "i:arrow-forward-up", label: "ทำซ้ำ", hint: "Ctrl+Y", disabled: !future.length, onClick: redo },
    ] },
  ];

  return (
    <div ref={rootRef} className="flex flex-col overflow-hidden bg-slate-50" style={{ height: rootH ? `${rootH}px` : "100dvh" }}>
      {/* ───── แถบบน (แถวเดียว): ชื่อ · ตัวเลข · ดาวน์โหลด · บันทึก ───── */}
      <div className="flex flex-shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-200 bg-white px-3 py-2">
        <Link href={LIST_HREF} className="text-sm text-slate-500 hover:text-slate-800">←<span className="hidden sm:inline"> ไฟล์ปัก</span></Link>
        <span className="font-mono text-xs text-slate-400">{design.code}</span>
        <input aria-label="ชื่องานปัก" value={meta.name} disabled={!canEdit} onChange={(e) => setMeta((m) => ({ ...m, name: e.target.value }))}
          className="min-w-[8rem] flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:outline-none" />
        <span className="hidden 2xl:contents">{(() => { const sa = assetPatch !== undefined ? assetPatch : design.source_asset; return sa ? <a href={assetHref(sa.id)} target="_blank" rel="noopener" title="เปิดไฟล์ต้นฉบับในคลังไฟล์กลาง" className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-50"><Icon name="image" /> คลังไฟล์: {sa.title}</a> : null; })()}</span>
        {readyInfo && <ReadyBadge score={readyInfo.score} issues={readyInfo.issues} canEdit={canEdit} onShow={showIssue} onFix={fixIssue} onAll={wgroups.length ? () => setWarnOpen(true) : undefined} />}
        {!shopOnly && isLg && <StatsChip plan={vplan} cmp={cmp} shop={viewing ? null : shopPlan} compareOn={compare} onCompare={shopPlan ? () => { setCompare((c) => !c); setShowShop(false); } : undefined} />}
        {!shopOnly && isLg && <ExportMenu plan={plan} code={design.code} name={meta.name} onSheet={() => void openSheet()} />}
        {canEdit && isLg && <SaveBar variant="inline" dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}
      </div>

      {skipped.length > 0 && (
        <div className="flex-shrink-0 border-b border-amber-100 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          ตอนเปิดไฟล์ข้ามบางส่วน: {skipped.join(" · ")}
        </div>
      )}

      <FullscreenStage fs={fs} className="flex min-h-0 flex-1 flex-col">
      <div ref={gridRef} className="flex min-h-0 flex-1 flex-col lg:grid"
        style={{ ...splitL.style("260px"), ...splitR.style("400px"), ...(isLg ? { gridTemplateColumns: gridCols } : {}) }}>
        {/* ───── ซ้าย: ลำดับปัก (เลื่อนในตัว · ลากขอบปรับกว้าง · พับได้) ───── */}
        {isLg && !shopOnly && (panels.l ? (
          <aside className="min-h-0 overflow-hidden border-r border-slate-200 bg-white">
            <SequenceList fill headerExtra={<PanelToggle side="left" open onClick={() => setPanels({ ...panels, l: false })} />} {...seqProps} />
          </aside>
        ) : <PanelRail side="left" label="ลำดับปัก" onOpen={() => setPanels({ ...panels, l: true })} />)}
        {isLg && !shopOnly && (panels.l ? <SplitHandle split={splitL} label="ปรับความกว้างแผงลำดับปัก" /> : <span />)}
        {isLg && shopOnly && <><span /><span /></>}

        {/* ───── กลาง: ภาพงาน (อยู่กับที่ ใหญ่สุด) ───── */}
        <main className={`flex ${densityView && !viewing ? "h-[72dvh]" : "h-[46dvh]"} min-h-0 min-w-0 flex-none flex-col gap-1.5 p-2 lg:h-auto`}>
          {!shopOnly && shopPlan && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {shopPlan && (
                <button type="button" onClick={() => { setCompare((c) => !c); setShowShop(false); }}
                  className={`ml-auto h-8 rounded-lg border px-3 ${compare ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>เทียบ 2 ฝั่ง (ระบบ / ร้าน)</button>
              )}
              {!viewing && (
                <button type="button" onClick={() => { setGhost((g) => !g); setCompare(false); }} aria-pressed={ghost} title="วางฝีเข็มของไฟล์ร้านจาง ๆ ทับงานเรา — ลากจุด/ทิศให้ตรงของร้านได้"
                  className={`h-8 rounded-lg border px-3 ${ghost ? "border-rose-300 bg-rose-50 font-medium text-rose-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>ซ้อนไฟล์ร้าน</button>
              )}
            </div>
          )}
          {viewing && !shopOnly && (
            <div className="flex items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-800">
              กำลังดูไฟล์จากร้าน ({design.shop_file_name}) <button type="button" onClick={() => setShowShop(false)} className="ml-auto underline">กลับไปดูที่ระบบแปลง</button>
            </div>
          )}
          {!viewing && !shopOnly && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white">
                {([["stitch", "ฝีเข็ม", "ดูฝีเข็ม + แก้งาน"], ["fabric", "บนผ้า", `ด้ายนูน + เนื้อผ้า${FABRIC_KINDS.find((f) => f.key === (st.fabric_kind || "woven"))?.th ?? ""} · ซูมใกล้ ๆ จะเห็นชัด`], ["relief", "นูน 3D", "แสงจากซ้ายบน · ยิ่งฝีถี่/มีฝีรองพื้น ยิ่งนูน · ซูมใกล้จะเห็นผิวด้าย"], ["garment", "บนเสื้อ", "ขนาดจริงบนเสื้อ/หมวก"]] as const).map(([k, th, tip]) => (
                  <button key={k} type="button" onClick={() => setBoardView(k)} aria-pressed={boardView === k} title={tip}
                    className={`h-8 px-3 ${boardView === k ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}>{th}</button>
                ))}
              </span>
              {boardView === "fabric" && (<>
                <button type="button" onClick={() => saveFabricShot(plan, st.fabric, st.fabric_kind || "woven", `${design.code}_${meta.name}`)}
                  className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-slate-700 hover:bg-slate-50"><Icon name="download" /> บันทึกรูป</button>
              </>)}
            </div>
          )}
          <div ref={boardBoxRef} className="min-h-0 flex-1">
          {boardView === "garment" && !viewing && !shopOnly ? (
            <GarmentView plan={plan} fabric={st.fabric} kind={st.fabric_kind || "woven"} height={boardFit} name={`${design.code}_${meta.name}`} />
          ) : compare && shopPlan && !shopOnly ? (
            <div className="grid gap-2 md:grid-cols-2">
              <div><div className="mb-1 text-xs font-medium text-slate-500">ระบบแปลง · {fmtNum(plan.stitches)} ฝี · {(plan.width / 10).toFixed(1)} × {(plan.height / 10).toFixed(1)} ซม.</div>
                <StitchPreview plan={plan} showJumps={showJumps} real={real} grid={grid} fabric={st.fabric} height={Math.max(200, boardFit - 24)} /></div>
              <div><div className="mb-1 text-xs font-medium text-slate-500">ไฟล์จากร้าน · {fmtNum(shopPlan.stitches)} ฝี · {(shopPlan.width / 10).toFixed(1)} × {(shopPlan.height / 10).toFixed(1)} ซม.</div>
                <StitchPreview plan={shopPlan} showJumps={showJumps} real={real} grid={grid} fabric={st.fabric} height={Math.max(200, boardFit - 24)} /></div>
            </div>
          ) : (
            <StitchPreview plan={vplan} upto={upto ?? undefined} showJumps={showJumps} real={real || boardView === "fabric"} relief={boardView === "relief"} grid={grid && boardView === "stitch"} fabric={st.fabric}
              texture={(boardView === "fabric" || boardView === "relief") && !viewing ? st.fabric_kind || "woven" : null} selectedIds={viewing ? [] : selIds} focus={viewing ? null : focus} tint={viewing ? null : tint}
              onPick={canEdit && !viewing ? pickPiece : undefined} onBoxSelect={canEdit && !viewing && tool === "select" ? boxSelect : undefined} height={boardFit}
              drawMode={(tool === "dir" || tool === "knife") && !!sel && !viewing} onDraw={onDraw} overlay={overlay}
              controls={<BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />} hint={false}>
              {canEdit && !shopOnly && !viewing && <BoardToolbox prefKey="embroidery_toolbox" groups={toolGroups} layout="rail" phone="hide" />}
            </StitchPreview>
          )}
          </div>
          {/* มือถือ: เครื่องมืออยู่ใต้กระดาน ไม่บังลาย (ชุด R) */}
          {canEdit && !shopOnly && !viewing && boardView !== "garment" && !compare && (
            <div className="flex-shrink-0 md:hidden"><BoardToolbox prefKey="embroidery_toolbox" groups={toolGroups} layout="bar" hotkeys={false} /></div>
          )}
          {/* แถบล่างกระดาน แถวเดียว: เล่น · เลื่อนดูทีละฝี · เมนูแสดง · วิธีใช้ (ชุด R) */}
          <div className={`${boardView === "garment" && !viewing && !shopOnly ? "hidden" : "flex"} flex-shrink-0 items-center gap-2 text-xs text-slate-600`}>
            <button type="button" onClick={() => { if (playing) setPlaying(false); else { setUpto(0); setPlaying(true); } }} title={playing ? "หยุด" : "เล่นลำดับการปัก"} aria-label={playing ? "หยุด" : "เล่นลำดับการปัก"}
              className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border ${playing ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <Icon value={playing ? "i:player-pause" : "i:player-play"} size={15} />
            </button>
            <input type="range" min={0} max={vplan.cmds.length} value={upto ?? vplan.cmds.length} onChange={(e) => { setPlaying(false); const v = Number(e.target.value); setUpto(v >= vplan.cmds.length ? null : v); }} className="min-w-0 flex-1" aria-label="ปักถึงฝีที่" />
            <span className="hidden w-24 flex-shrink-0 text-right tabular-nums text-slate-400 sm:inline">{upto == null ? "ทั้งงาน" : `${fmtNum(upto)} / ${fmtNum(vplan.cmds.length)}`}</span>
            <ViewMenu opts={[
              { key: "real", label: "เหมือนด้ายจริง", on: real, set: setReal },
              { key: "grid", label: "ตาราง มม.", on: grid, set: setGrid },
              { key: "jumps", label: "เส้นกระโดด", on: showJumps, set: setShowJumps },
              { key: "type", label: "ระบายสีตามชนิดฝี", on: typeView, set: (v: boolean) => { setTypeView(v); if (v) setDensityView(false); }, hidden: viewing },
              { key: "dense", label: "ความแน่น (หาจุดถมโปร่ง)", on: densityView, set: (v: boolean) => { setDensityView(v); if (v) setTypeView(false); }, hidden: viewing },
              { key: "ghost", label: "ซ้อนไฟล์ร้าน (จาง)", on: ghost, set: setGhost, hidden: viewing || !shopPlan },
            ]} />
            <BoardHelp lines={[
              ["Ctrl + ลูกกลิ้ง", "ซูม"], ["กดลูกกลิ้งค้าง + ลาก", "เลื่อนภาพ"], ["คลิก", "เลือกชิ้น"], ["Shift + คลิก / ลากกรอบ", "เลือกหลายชิ้น"],
              ["Esc", "ยกเลิกที่เลือก"], ["Ctrl + Z / Y", "ย้อนกลับ / ทำซ้ำ"], ["[  ]", "พับแผงซ้าย / ขวา"], ["F", "กระดานเต็มจอ"], ["?", "ปุ่มลัดเครื่องมือทั้งหมด"],
            ]} />
          </div>
          {densityView && dens && !viewing && (
            <DensityPanel plan={plan} report={dens} canEdit={canEdit}
              onShow={(ids, box) => { setSelIds(ids); setFocus({ key: `d${ids[0]}:${Date.now()}`, box }); }}
              onDense={canEdit ? applyDense : undefined} />
          )}
          {typeView && !densityView && !viewing && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              {Object.entries(TYPE_TINT).map(([k, v]) => (
                <span key={k} className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ background: v.c, opacity: 0.6 }} />{v.th} ({plan.pieces.filter((p) => p.type === k).length})</span>
              ))}
              <span className="inline-flex items-center gap-1"><span className="h-0 w-4 border-t-2 border-dashed border-orange-600" />เก็บขอบ ({plan.pieces.filter((p) => p.edged).length})</span>
            </div>
          )}
        </main>

        {isLg && (panels.r ? <SplitHandle split={splitR} label="ปรับความกว้างแผงตั้งค่า" /> : <span />)}
        {/* ───── ขวา: แผงตั้งค่าแบบแท็บ (มือถือ = แท็บใต้ภาพ รวมลำดับปัก) ───── */}
        {isLg && !panels.r ? <PanelRail side="right" label="ตั้งค่า" onOpen={() => setPanels({ ...panels, r: true })} /> : (
        <aside className="flex min-h-0 flex-1 flex-col border-t border-slate-200 bg-white lg:border-l lg:border-t-0">
          <div className="flex flex-shrink-0 items-center gap-1 border-b border-slate-100 px-2 py-1.5">
            <div className="min-w-0 flex-1"><ScrollTabs items={tabItems} activeKey={tabNow} onChange={(k) => setTab(k as PanelTab)} ariaLabel="แผงตั้งค่า" /></div>
            {isLg && <PanelToggle side="right" open onClick={() => setPanels({ ...panels, r: false })} />}
          </div>
          <div className={tabNow === "seq" ? "min-h-0 flex-1" : "min-h-0 flex-1 space-y-4 overflow-y-auto p-3"}>
          {tabNow === "seq" && !shopOnly && (<>
            <SequenceList fill {...seqProps} />
          </>)}
          {tabNow === "piece" && !shopOnly && (<>
            {selInfos.length > 0 && !viewing && (() => {
              const ids = selInfos.map((p) => p.id), first = selInfos[0];
              return (
                <PiecePanel infos={selInfos} opts={ids.map((i) => st.piece_opts[i] ?? {})} typeSets={ids.map((i) => st.piece_types[i])} canEdit={canEdit} tool={tool} setTool={pickTool}
                  sameCount={snap.pieces.filter((p) => isActive(p) && (p.color ?? "#000000") === first.color).length}
                  onColor={(h, label, all) => recolor(all ? snap.pieces.filter((p) => (p.color ?? "#000000") === first.color).map((p) => p.id) : ids, h, label)}
                  onType={(t) => setTypeMany(ids, t)} onOpt={(patch) => setOptMany(ids, patch)} onReset={() => resetPieces(ids)} onSimilar={selectSimilar}
                  onMerge={ids.length === 1 && cutBaseId(ids[0]) && snap.pieces.filter((p) => cutBaseId(p.id) === cutBaseId(ids[0])).length > 1 ? () => mergeBack(ids[0]) : undefined}
                  onClose={() => { setSelIds([]); setTool("select"); }} />
              );
            })()}
            {!pieceMode && (<>
          {!selInfos.length && !viewing && <ProCard compact active={isProSettings(st)} canEdit={canEdit} onApply={applyPro} />}
          {!selInfos.length && canEdit && !shopOnly && <p className="text-[11px] text-slate-400">คลิกชิ้นในภาพหรือในลำดับปัก เพื่อตั้งชนิดฝี/เก็บขอบ · ปุ่ม ? ใต้ภาพ = วิธีใช้ทั้งหมด</p>}
          {canEdit && !viewing && thinFill.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <Icon name="warning" /> {thinFill.length} ชิ้นแคบ (ต่ำกว่า {AUTO_SATIN_MAX} มม.) แต่เป็นถมเต็ม — ขอบมักหยัก ซิกแซกจะเนียนกว่า
              <button type="button" onClick={() => setSelIds(thinFill.map((p) => p.id))} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">เลือกชิ้นเหล่านี้</button>
              <button type="button" onClick={() => { setTypeMany(thinFill.map((p) => p.id), "satin"); toast.success(`เปลี่ยน ${thinFill.length} ชิ้นเป็นซิกแซกแล้ว — ย้อนกลับได้ (Ctrl+Z)`); }} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">เปลี่ยนเป็นซิกแซกทั้งหมด</button>
            </div>
          )}
          {wgroups.length > 0 && (
            <button type="button" onClick={() => setWarnOpen(true)} className="flex w-full items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 hover:bg-amber-100">
              <Icon name="warning" /> ส่วนที่อาจปักไม่สวย ({wgroups.length} จุด · {wgroups.reduce((n, g) => n + g.ids.length, 0)} ชิ้น)
              <span className="ml-auto text-xs underline">ดูรายการ</span>
            </button>
          )}
          {Object.keys(st.piece_types).length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
              <div className="mb-1.5 flex items-center font-medium text-slate-700">ชิ้นที่ตั้งฝีเข็มเอง ({Object.keys(st.piece_types).length})
                {canEdit && <button type="button" onClick={() => edit((s) => ({ ...s, piece_types: {} }))} className="ml-auto font-normal text-slate-500 underline">ล้างทั้งหมด</button>}
              </div>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-auto">
                {Object.entries(st.piece_types).map(([pid, t]) => (
                  <span key={pid} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5">
                    <button type="button" onClick={() => setSelectedId(pid)} className="hover:underline">{snap.pieces.find((p) => p.id === pid)?.name ?? pid}</button>: {STITCH_TYPES.find((x) => x.key === t)?.th}
                    {canEdit && <button type="button" onClick={() => setPieceType(pid, null)} className="text-slate-400 hover:text-red-600" aria-label="ใช้ตามสี">×</button>}
                  </span>
                ))}
              </div>
            </div>
          )}
            </>)}
          </>)}
          {tabNow === "size" && !shopOnly && (<>
          <section className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 text-xs font-medium text-slate-500">ขนาดจริงที่ปัก (ซม.)</div>
            <div className="flex items-center gap-2">
              <input type="number" step={0.1} min={LIMITS.width_min / 10} max={LIMITS.width_max / 10} disabled={!canEdit} className={inputCls}
                value={Math.round(st.width_mm) / 10} onChange={(e) => { const v = Number(e.target.value); if (v > 0) setWidth(v * 10); }} aria-label="กว้าง ซม." />
              <span className="text-slate-400">×</span>
              <input type="number" step={0.1} disabled={!canEdit} className={inputCls}
                value={Math.round(st.width_mm * ratio) / 10} onChange={(e) => { const v = Number(e.target.value); if (v > 0 && ratio > 0) setWidth((v * 10) / ratio); }} aria-label="สูง ซม." />
              <Icon name="lock" title="ล็อกสัดส่วน" className="shrink-0 text-slate-400" />
            </div>
            <div className="mt-3 mb-1.5 text-xs font-medium text-slate-500">ชนิดผ้าที่จะปัก <span className="font-normal text-slate-400">(ตั้งความแน่น · ชดเชยผ้าหด · ฝีรองพื้น · แตกซิกแซก ให้เอง แก้ต่อได้)</span></div>
            <div className="flex flex-wrap gap-1.5">
              {FABRIC_KINDS.map((f) => (
                <button key={f.key} type="button" disabled={!canEdit} title={f.hint}
                  onClick={() => edit((s) => ({ ...s, fabric_kind: f.key, fill_spacing: f.fill_spacing, satin_spacing: f.satin_spacing, pull_comp: f.pull_comp, ul_layers: [...f.ul_layers], satin_split: f.satin_split, underlay: f.ul_layers.length ? true : s.underlay }))}
                  className={`rounded-lg border px-2.5 py-1 text-xs ${st.fabric_kind === f.key ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{f.th}</button>
              ))}
              <button type="button" onClick={() => setAdvanced((a) => !a)} className="ml-auto text-xs text-slate-500 underline">{advanced ? "ซ่อนค่าละเอียด" : "ค่าละเอียด"}</button>
            </div>
            {fk && <p className="mt-1 text-[11px] text-slate-400">{fk.th} · {fk.hint}{fkTweaked ? " · ปรับค่าเองแล้ว (กดชนิดผ้าอีกครั้ง = กลับค่าตั้งต้น)" : ""}</p>}
            {advanced && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600">
                <NumField label="ระยะแถวถมเต็ม (มม.)" value={st.fill_spacing} step={0.05} disabled={!canEdit} onChange={(v) => edit((s) => ({ ...s, fill_spacing: v }))} />
                <NumField label="ระยะฝีซิกแซก (มม.)" value={st.satin_spacing} step={0.05} disabled={!canEdit} onChange={(v) => edit((s) => ({ ...s, satin_spacing: v }))} />
                <NumField label="ความยาวฝีถม (มม.)" value={st.fill_len} step={0.5} disabled={!canEdit} onChange={(v) => edit((s) => ({ ...s, fill_len: v }))} />
                <NumField label="ความยาวฝีเดินเส้น (มม.)" value={st.run_len} step={0.5} disabled={!canEdit} onChange={(v) => edit((s) => ({ ...s, run_len: v }))} />
                <NumField label="ชดเชยผ้าหด (มม.)" value={st.pull_comp} step={0.05} disabled={!canEdit} onChange={(v) => edit((s) => ({ ...s, pull_comp: v }))} />
                <NumField label="ตัดด้ายเมื่อย้ายไกลเกิน (มม.)" value={st.trim_at} step={0.5} disabled={!canEdit} onChange={(v) => edit((s) => ({ ...s, trim_at: v }))} />
              </div>
            )}
            <div className="mt-3 mb-1.5 text-xs font-medium text-slate-500">สีพื้นผ้า (ภาพตัวอย่าง + ใบสั่งปัก)</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {FABRICS.map((fb) => (
                <button key={fb.hex} type="button" disabled={!canEdit} title={fb.th} aria-label={`ผ้าสี${fb.th}`} onClick={() => edit((s) => ({ ...s, fabric: fb.hex }))}
                  className={`h-7 w-7 rounded-full border ${st.fabric === fb.hex ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: fb.hex }} />
              ))}
              <input type="color" disabled={!canEdit} value={st.fabric} onChange={(e) => edit((s) => ({ ...s, fabric: e.target.value }))} className="h-7 w-9 cursor-pointer rounded border border-slate-200" aria-label="สีผ้าอื่น" />
            </div>
          </section>
          </>)}
          {tabNow === "stitch" && !shopOnly && (<>
          <ProCard active={isProSettings(st)} canEdit={canEdit} onApply={applyPro} />
          {/* ชั้นกลาง: 4 ค่าที่ใช้บ่อย (ชุด R) — คำอธิบายยาวอยู่ในปุ่ม (i) */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
            <div className="text-xs font-medium text-slate-500">ตั้งค่าหลัก</div>
            <div>
              <div className="mb-1 flex items-center gap-1 font-medium text-slate-700">ความแน่นของถม
                <Hint>ระยะห่างระหว่างแถวฝีถม — ยิ่งชิด ยิ่งแน่น นูน ปิดผ้ามิด แต่ฝีเข็มและเวลาปักเพิ่ม · ตอนนี้ {st.fill_spacing.toFixed(2)} มม. (ปรับตัวเลขละเอียดได้ที่ขั้นสูง / แท็บขนาด-ผ้า)</Hint>
                <span className="ml-auto font-normal tabular-nums text-slate-400">{st.fill_spacing.toFixed(2)} มม.</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([[0.5, "โปร่ง"], [0.42, "ปกติ"], [0.36, "แน่น"], [0.3, "แน่นมาก"]] as const).map(([v, th]) => (
                  <button key={v} type="button" disabled={!canEdit} onClick={() => edit((s) => ({ ...s, fill_spacing: v }))}
                    className={`rounded-full border px-2.5 py-0.5 ${Math.abs(st.fill_spacing - v) < 0.015 ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white"}`}>{th}</button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1 font-medium text-slate-700">ทิศฝีถม
                <Hint>ใช้กับถมเต็มที่ไม่ได้ตั้งมุม/ลากทิศเอง · ตั้ง/นอนตามรูปชิ้น = ผิวสะท้อนแสงเท่ากันทั้งงาน แบบงานช่าง · เฉียง = เอียงตามรูปทรง</Hint>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([["along", "ตั้ง/นอนตามรูปชิ้น (แบบช่าง)"], ["diag", "เฉียงตามรูปทรง"]] as const).map(([k, th]) => (
                  <button key={k} type="button" disabled={!canEdit} onClick={() => edit((s) => ({ ...s, fill_dir: k }))}
                    className={`rounded-full border px-2.5 py-0.5 ${st.fill_dir === k ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white"}`}>{th}</button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!canEdit} checked={st.underlay} onChange={(e) => edit((s) => ({ ...s, underlay: e.target.checked }))} />
              <span className="font-medium text-slate-700">ฝีรองพื้น</span>
              <Hint>ปักเส้นรองก่อนปักจริง — ผ้าเรียบขึ้น ตัวหนังสือนูนชัด ไม่จม (เพิ่มฝีเข็มนิดหน่อย) · เลือกชั้นรองพื้นเองได้ที่ขั้นสูง</Hint>
              {st.underlay && <span className="ml-auto text-[11px] text-slate-400">{st.ul_layers.length ? `${st.ul_layers.length} ชั้น` : "อัตโนมัติ"}</span>}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!canEdit} checked={st.merge_touch} onChange={(e) => edit((s) => ({ ...s, merge_touch: e.target.checked }))} />
              <span className="font-medium text-slate-700">รวมชิ้นสีเดียวกันที่ติดกัน</span>
              <Hint>ลายที่แตกเป็นท่อน ๆ ปักเป็นก้อนเดียว ทิศเดียว ไม่มีรอยต่อ · ไม่แก้ชิ้นในงาน · ชิ้นที่ตั้งค่ารายชิ้น/ตัดด้วยมีดไม่ถูกรวม</Hint>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" disabled={!canEdit} checked={st.full_fill} onChange={(e) => edit((s) => ({ ...s, full_fill: e.target.checked }))} />
              <span className="font-medium text-slate-700">ถมแน่นแบบร้าน</span>
              <Hint>พื้นถมถี่ขึ้นเกือบเท่าตัว (แถวห่าง 0.25 มม. แบบไฟล์ร้าน) ดูเต็มสวย · ชิ้นถมที่อยู่ใกล้กันใช้ทิศเดียวกันเหมือนเป็นก้อนเดียว · ฝีเข็ม/ด้ายเพิ่มขึ้น ผ้าบางมากอาจย่น</Hint>
            </label>
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 text-xs font-medium text-slate-500">สีด้าย → ชนิดฝีเข็ม (เรียงตามลำดับที่ปัก)</div>
            <ul className="divide-y divide-slate-100">
              {st.color_order.filter((c) => activeColors.includes(c)).map((c, i, vis) => {
                const cs = st.colors[c];
                if (!cs) return null;
                const cb = plan.colors.find((x) => x.color === c);
                return (
                  <li key={c} className={`space-y-1.5 py-2 ${cs.on ? "" : "opacity-50"}`}>
                    <div className="flex items-center gap-2">
                      <span className="w-4 text-center text-xs text-slate-400">{i + 1}</span>
                      <button type="button" disabled={!canEdit} onClick={() => setColorEdit((x) => (x === c ? null : c))} title="เปลี่ยนสีด้ายทั้งกลุ่มนี้"
                        className={`h-6 w-6 shrink-0 rounded border ${colorEdit === c ? "ring-2 ring-indigo-500 ring-offset-1" : "border-black/10"}`} style={{ background: c }} aria-label={`เปลี่ยนสี ${c}`} />
                      <select disabled={!canEdit || !cs.on} value={cs.type} onChange={(e) => setColor(c, { type: e.target.value as StitchType })} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-1.5 text-sm">
                        {STITCH_TYPES.filter((t) => t.key !== "skip").map((t) => <option key={t.key} value={t.key}>{t.th}</option>)}
                      </select>
                      {canEdit && (
                        <span className="flex shrink-0">
                          <button type="button" disabled={i === 0} onClick={() => moveColor(c, -1)} className="px-1 text-slate-400 hover:text-slate-800 disabled:opacity-30" aria-label="ปักก่อน">▲</button>
                          <button type="button" disabled={i === vis.length - 1} onClick={() => moveColor(c, 1)} className="px-1 text-slate-400 hover:text-slate-800 disabled:opacity-30" aria-label="ปักทีหลัง">▼</button>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pl-6 text-xs text-slate-500">
                      <input disabled={!canEdit} value={cs.thread} placeholder="รหัสด้าย เช่น Madeira 1000" onChange={(e) => setColor(c, { thread: e.target.value })}
                        className="h-7 min-w-0 flex-1 rounded border border-slate-200 px-1.5 text-xs" />
                      {(cs.type === "fill" || cs.type === "auto") && (
                        <label className="inline-flex items-center gap-1" title="มุมแถวถมเต็ม">มุม
                          <input type="number" disabled={!canEdit} value={cs.angle} step={15} onChange={(e) => setColor(c, { angle: ((Math.round(Number(e.target.value) || 0) % 180) + 180) % 180 })}
                            className="h-7 w-14 rounded border border-slate-200 px-1 text-xs" />°</label>
                      )}
                      <label className="inline-flex items-center gap-1"><input type="checkbox" disabled={!canEdit} checked={cs.on} onChange={(e) => setColor(c, { on: e.target.checked })} /> ปัก</label>
                    </div>
                    {colorEdit === c && canEdit && (
                      <div className="ml-6 rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <ThreadPalette value={c} onPick={(h, label) => { recolor(snap.pieces.filter((p) => (p.color ?? "#000000") === c).map((p) => p.id), h, label); setColorEdit(null); }} />
                      </div>
                    )}
                    <div className="pl-6 text-[11px] text-slate-400">{piecesOfColor(c)} ชิ้น · {fmtNum(cb?.stitches ?? 0)} ฝี</div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-1 text-[11px] text-slate-400">อัตโนมัติ = ส่วนแคบ (≤ 6 มม.) ใช้ซิกแซก ส่วนกว้างถมเต็ม · สีที่ปักทีหลังจะทับสีก่อน</p>
          </section>
          {/* ชั้นล่าง: ขั้นสูง (พับไว้ก่อน · ชุด R) */}
          <section className="rounded-xl border border-slate-200 bg-white text-xs text-slate-600">
            <button type="button" onClick={() => setStitchAdv((v) => !v)} aria-expanded={stitchAdv}
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-slate-50">
              <Icon value={stitchAdv ? "i:chevron-down" : "i:chevron-right"} size={14} /> ขั้นสูง
              <span className="font-normal text-slate-400">ช่องไฟ · ชั้นรองพื้น · ซิกแซก · ลายถม · ขอบ</span>
            </button>
            {stitchAdv && (
              <div className="space-y-2.5 border-t border-slate-100 p-3">
                <label className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" disabled={!canEdit} checked={st.gap_mm > 0} onChange={(e) => edit((s) => ({ ...s, gap_mm: e.target.checked ? PRO_GAP_MM : 0 }))} />
                  กันช่องไฟระหว่างชิ้นสีเดียวกัน
                  {st.gap_mm > 0 && (<>
                    <input type="number" min={0.2} max={LIMITS.gap_max} step={0.1} disabled={!canEdit} value={st.gap_mm}
                      onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) edit((s) => ({ ...s, gap_mm: Math.min(LIMITS.gap_max, Math.max(0.2, v)) })); }}
                      className="h-7 w-16 rounded border border-slate-200 px-1.5 tabular-nums" /> มม.
                  </>)}
                  <Hint>วงซ้อน/ตัวหนังสือที่ห่างกันนิดเดียว ไม่ติดกันเพราะผ้าดึง · ชิ้นที่ชิดสนิท (เช่น ก้าน+ตัว d) และชิ้นต่างสีไม่ถูกกัน</Hint>
                </label>
                {st.underlay && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    ชั้นรองพื้น:
                    <button type="button" disabled={!canEdit} onClick={() => edit((s) => ({ ...s, ul_layers: [] }))} title="ระบบเลือกตามความกว้างของชิ้น"
                      className={`rounded-full border px-2 py-0.5 ${st.ul_layers.length === 0 ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white"}`}>อัตโนมัติ</button>
                    {UL_LAYERS.map((l) => (
                      <label key={l.key} title={l.hint} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${st.ul_layers.includes(l.key) ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white"}`}>
                        <input type="checkbox" className="h-3 w-3" disabled={!canEdit} checked={st.ul_layers.includes(l.key)} onChange={() => toggleLayer(l.key)} />{l.th}
                      </label>
                    ))}
                    <Hint>ติ๊กได้หลายชั้น ปักจากล่างขึ้นบน · ชิ้นแคบระบบข้ามชั้นที่ใส่ไม่ได้ให้เอง</Hint>
                  </div>
                )}
                <label className="flex items-center gap-2">
                  <input type="checkbox" disabled={!canEdit} checked={st.satin_follow} onChange={(e) => edit((s) => ({ ...s, satin_follow: e.target.checked }))} />
                  ซิกแซกเลี้ยวตามเส้น <Hint>ตัวหนังสือ/เส้นโค้งเนียนขึ้น · ปิด = ทิศเดียวทั้งชิ้น</Hint>
                </label>
                <label className="flex flex-wrap items-center gap-2">
                  แตกซิกแซกที่ยาวเกิน
                  <input type="number" min={LIMITS.split_min} max={LIMITS.split_max} step={0.5} disabled={!canEdit} value={st.satin_split}
                    onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) edit((s) => ({ ...s, satin_split: v })); }}
                    className="h-7 w-16 rounded border border-slate-200 px-1.5 tabular-nums" /> มม.
                  <Hint>ฝียาวเกินจะหลวม เกี่ยวง่าย · ระบบแบ่งเป็นฝีสั้นสลับกันให้เอง ({LIMITS.split_min}-{LIMITS.split_max} มม.)</Hint>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" disabled={!canEdit} checked={st.cut_overlap} onChange={(e) => edit((s) => ({ ...s, cut_overlap: e.target.checked }))} />
                  ไม่ปักซ้อนใต้สีที่ทับ <Hint>พื้นถมที่ถูกสีอื่นปักทับ เว้นช่องไว้ · ฝีน้อยลง งานไม่แข็ง · ปิดรายชิ้นได้</Hint>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" disabled={!canEdit} checked={st.hide_travel} onChange={(e) => edit((s) => ({ ...s, hide_travel: e.target.checked }))} />
                  เดินด้ายซ่อนใต้ชิ้นที่จะปักทับ <Hint>แทนการตัดด้าย เมื่อทางเดินอยู่ใต้ชิ้นสีเดียวกันที่ยังไม่ได้ปัก</Hint>
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  ลายถมเต็ม:
                  {FILL_PATTERNS.map((p) => (
                    <button key={p.key} type="button" disabled={!canEdit} title={p.hint} onClick={() => edit((s) => ({ ...s, fill_pattern: p.key }))}
                      className={`rounded-full border px-2 py-0.5 ${st.fill_pattern === p.key ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white"}`}>{p.th}</button>
                  ))}
                  <Hint>รอยแทงเข็มเรียงเป็นลายบนผิวงาน · ตั้งรายชิ้นได้ (คลิกชิ้น) · ไม่ใช้กับชิ้นที่ลากเส้นทิศ</Hint>
                </div>
                <label className="flex items-center gap-2">
                  <input type="checkbox" disabled={!canEdit} checked={st.fill_auto_angle} onChange={(e) => edit((s) => ({ ...s, fill_auto_angle: e.target.checked }))} />
                  มุมถมเต็มตามรูปทรง <Hint>ชิ้นยาวเอียงแถวตามชิ้นเอง · ปิด = ใช้มุมของสี</Hint>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" disabled={!canEdit} checked={st.border_mm > 0} onChange={(e) => edit((s) => ({ ...s, border_mm: e.target.checked ? 1.2 : 0 }))} />
                    ขอบซิกแซกรอบพื้นถม
                  </label>
                  {st.border_mm > 0 && (
                    <span className="flex items-center gap-1">
                      กว้าง
                      <input type="number" min={0.5} max={LIMITS.border_max} step={0.1} disabled={!canEdit} value={st.border_mm}
                        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) edit((s) => ({ ...s, border_mm: Math.min(LIMITS.border_max, Math.max(0.5, v)) })); }}
                        className="h-7 w-16 rounded border border-slate-200 px-1.5 tabular-nums" /> มม.
                    </span>
                  )}
                  <Hint>ขอบคมแบบอาร์มติดเสื้อ · ใส่เฉพาะชิ้นถมเต็มที่กว้างพอ</Hint>
                </div>
              </div>
            )}
          </section>
          </>)}
          <div className={tabNow === "file" ? "space-y-4" : "hidden"}>
          <ShopFilePanel design={design} canEdit={canEdit} ours={plan} showing={viewing} onShow={setShowShop} onChange={(d) => { setDesign(d); setUpto(null); }}
            ghost={ghost} onGhost={(g) => { setGhost(g); if (g) { setShowShop(false); setCompare(false); } }} fullFill={st.full_fill}
            onFix={canEdit ? (fix) => {
              if (fix === "full_fill") { edit((s) => ({ ...s, full_fill: true })); toast.undo("เปิดถมแน่นแบบร้านแล้ว", undo, { ms: 8000 }); }
              else if (fix === "optimize") runOptimize();
              else if (fix === "width" && shopPlan) { const w = Math.max(LIMITS.width_min, Math.min(LIMITS.width_max, Math.round(shopPlan.width * 10) / 10)); edit((s) => ({ ...s, width_mm: w })); toast.undo(`ตั้งกว้าง ${(w / 10).toFixed(1)} ซม. เท่าไฟล์ร้านแล้ว`, undo, { ms: 8000 }); }
            } : undefined} />
          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-xs font-medium text-slate-500">ผูกกับสินค้า (Parent SKU)</div>
            <ParentSkuPicker value={meta.parent} onChange={(v) => setMeta((m) => ({ ...m, parent: v }))} disabled={!canEdit} disableCreate />
            <div className="text-xs font-medium text-slate-500">หมายเหตุถึงร้านปัก</div>
            <textarea disabled={!canEdit} rows={2} value={meta.note} onChange={(e) => setMeta((m) => ({ ...m, note: e.target.value }))} placeholder="เช่น ปักบนผ้าแคนวาส ตำแหน่งหน้ากระเป๋า"
              className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm focus:border-indigo-400 focus:outline-none" />
          </section>
          <section className="flex flex-wrap gap-2">
            {!shopOnly && (<>
            <button type="button" onClick={() => downloadDst(plan, design.code, meta.name)}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">
              <Icon name="download" /> ดาวน์โหลด .DST
            </button>
            <button type="button" onClick={() => downloadPes(plan, design.code, meta.name)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50" title="Brother">
              <Icon name="download" /> .PES
            </button>
            <OtherFormatsMenu plan={plan} code={design.code} name={meta.name} />
            <button type="button" onClick={() => void openSheet()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
              <Icon name="printer" /> ใบสั่งปัก
            </button>
            </>)}
            {canEdit && (
              <>
                {!shopOnly && <button type="button" disabled={!history.length} onClick={undo} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40" title="Ctrl+Z">
                  <Icon name="history" /> ย้อนกลับ
                </button>}
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
                  <Icon name="refresh" /> {shopOnly ? "เพิ่มลายโลโก้ (ให้ระบบแปลง)" : "เปิดไฟล์ใหม่"}
                </button>
                <button type="button" onClick={() => setLibOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
                  <Icon name="image" /> จากคลังไฟล์
                </button>
                {!shopOnly && <button type="button" onClick={() => setPicking({ pieces: snap.pieces, initialOn: snap.pieces.filter(isActive).map((p) => p.id) })} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
                  <Icon name="link" /> เลือกส่วนที่ปัก
                </button>}
                <button type="button" onClick={() => setAskTrash(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-sm text-red-600 hover:bg-red-50">
                  <Icon name="trash" /> ลบ
                </button>
              </>
            )}
            <input ref={fileRef} type="file" accept={ART_ACCEPT} className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void replaceFile(f); }} />
            <LibraryLogoPicker open={libOpen} onClose={() => setLibOpen(false)} onPick={(a) => void replaceFromAsset(a)} contextLabel={`เปลี่ยนลายของ ${design.code}`} />
          </section>
          <p className="text-[11px] leading-relaxed text-slate-400">
            ไฟล์ .DST ไม่มีข้อมูลสี — ร้านดูลำดับสีจากใบสั่งปัก · ไฟล์ที่ระบบแปลงอัตโนมัติควรให้ร้านปักทดสอบ 1 ชิ้นก่อนสั่งจริง · งานที่ต้องสวยแน่นอน ให้ร้านตีบล็อกแล้วเก็บไฟล์ไว้ที่ "ไฟล์จากร้าน"
          </p>
          </div>
          </div>
        </aside>
        )}
      </div>
      <ERPModal open={warnOpen && wgroups.length > 0} onClose={() => setWarnOpen(false)} size="md" title={`ส่วนที่อาจปักไม่สวย (${wgroups.length} จุด · ${wgroups.reduce((n, g) => n + g.ids.length, 0)} ชิ้น)`}
        description="ทางแก้ที่ดีที่สุด = ขยายขนาดงาน หรือทำเส้น/ตัวหนังสือให้หนาขึ้นในไฟล์ต้นฉบับ · กด &quot;ดูในภาพ&quot; = ซูมไปและเลือกชิ้นกลุ่มนั้น">
        <div className="rounded-lg bg-amber-50 p-2">
              <ul className="space-y-2">
                {wgroups.slice(0, 50).map((g) => (
                  <li key={g.key} className="rounded-md bg-white/70 p-2 text-xs">
                    <div className={g.level === "danger" ? "text-red-700" : "text-amber-800"}>{g.text}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <button type="button" onClick={() => { setWarnOpen(false); setSelIds(g.ids); setFocus({ key: `${g.key}:${Date.now()}`, box: g.box }); }} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">ดูในภาพ</button>
                      {canEdit && g.kind !== "wide" && <button type="button" onClick={() => setTypeMany(g.ids, "run")} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">เดินเส้นทั้งกลุ่ม</button>}
                      {canEdit && g.kind === "wide" && <button type="button" onClick={() => setTypeMany(g.ids, "fill")} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">ถมเต็มทั้งกลุ่ม</button>}
                      {canEdit && <button type="button" onClick={() => setTypeMany(g.ids, "skip")} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">ไม่ปักทั้งกลุ่ม</button>}
                      {canEdit && g.fixWidthMm && g.fixWidthMm > st.width_mm && (
                        <button type="button" onClick={() => setWidth(g.fixWidthMm!)} className="rounded border border-amber-300 bg-white px-1.5 py-0.5 hover:bg-amber-100">ขยายงานเป็น {(g.fixWidthMm / 10).toFixed(1)} ซม.</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
        </div>
      </ERPModal>
      </FullscreenStage>

      {/* มือถือ/แท็บเล็ต: แถบล่างติดจอ — ตัวเลข · ส่งออก · บันทึก (ชุด R) */}
      {!isLg && !fs.on && (
        <div className="flex flex-shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-2 py-1.5 shadow-[0_-2px_8px_rgba(15,23,42,0.06)]" style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-semibold tabular-nums text-slate-800">{fmtNum(vplan.stitches)} ฝี</div>
            <div className="truncate text-[11px] text-slate-500">~{Math.max(1, Math.round(vplan.minutes))} นาที · {vplan.colors.length} สี · ตัดด้าย {fmtNum(vplan.trims)}</div>
          </div>
          {!shopOnly && <ExportMenu plan={plan} code={design.code} name={meta.name} onSheet={() => void openSheet()} compact />}
          {canEdit && <SaveBar variant="inline" dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}
        </div>
      )}

      {picking && <SelectStep key={(picking.fileName ?? "") + picking.pieces.length} open pieces={picking.pieces} initialOn={picking.initialOn ?? null}
        onCancel={() => setPicking(null)} onDone={(r) => void applyPick(r)} title={picking.fileName ? `เลือกส่วนที่จะปัก — ${picking.fileName}` : "เลือกส่วนที่จะปัก"} />}
      {textOpen && <TextPieceModal open onClose={() => setTextOpen(false)} onAdd={addText} colors={activeColors} />}
      <ConfirmDialog open={askTrash} onClose={() => setAskTrash(false)} onConfirm={() => void toTrash()} variant="danger"
        title="ย้ายงานนี้เข้าถังขยะ?" message={<>ย้าย <b>{design.code} {meta.name}</b> เข้าถังขยะ — กู้คืนได้ที่ถังขยะหน้ารายการ</>} confirmText="ย้ายเข้าถังขยะ" />
    </div>
  );
}

type PanelTab = "seq" | "piece" | "size" | "stitch" | "file";

/** ปุ่มพับแผง (หัวแผง) */
function PanelToggle({ side, onClick }: { side: "left" | "right"; open: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={`พับแผง${side === "left" ? "ซ้าย" : "ขวา"} (ปุ่ม ${side === "left" ? "[" : "]"})`} aria-label="พับแผง"
      className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md font-normal text-slate-400 hover:bg-slate-100 hover:text-slate-700">
      <Icon value={side === "left" ? "i:layout-sidebar-left-collapse" : "i:layout-sidebar-right-collapse"} />
    </button>
  );
}

/** แผงที่พับแล้ว = แถบแคบ กดเพื่อเปิด */
function PanelRail({ side, label, onOpen }: { side: "left" | "right"; label: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} title={`เปิดแผง${label} (ปุ่ม ${side === "left" ? "[" : "]"})`}
      className={`flex min-h-0 flex-col items-center gap-2 bg-white py-3 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-800 ${side === "left" ? "border-r" : "border-l"} border-slate-200`}>
      <Icon value={side === "left" ? "i:layout-sidebar-left-expand" : "i:layout-sidebar-right-expand"} />
      <span style={{ writingMode: "vertical-rl" }}>{label}</span>
    </button>
  );
}

function NumField({ label, value, step, disabled, onChange }: { label: string; value: number; step: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="space-y-0.5">
      <span className="block">{label}</span>
      <input type="number" step={step} value={value} disabled={disabled} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0) onChange(v); }}
        className="h-8 w-full rounded border border-slate-200 px-1.5 text-sm" />
    </label>
  );
}
