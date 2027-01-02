"use client";
/**
 * 💌 CardDesigner — ตัวออกแบบการ์ดแบบลากวาง (ของกลาง · เจ้าของขอ "ปรับได้เยอะ ใส่รูป PNG เหมือน Canva" 2026-11-24)
 *   ลาก/ย่อขยาย/หมุนชิ้น · ข้อความหลายกล่อง (ฟอนต์ไทย-อังกฤษ 20 แบบ + ฟอนต์แบรนด์ที่อัปโหลด) · รูป PNG พื้นโปร่ง (อัปโหลด/คลังรูปกลาง)
 *   รูปทรง (สติ๊กเกอร์ในตัวเลิกเพิ่มใหม่ 2026-12-14 · ของเดิมยังแสดง) · สีพื้น/รูปพื้น · ชั้น (แผงชั้นกลาง LayersPanel: ลากสลับ · เลือกหลายชิ้น · กลุ่ม · ซ่อน · ล็อก) · ดูดเข้ากึ่งกลาง/ขอบ · ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y)
 *   หน่วยจริง มม. (lib/gift-card-design) → พิมพ์ได้ขนาดเป๊ะ · วาดบนจอด้วยสูตรเดียวกับหน้าพิมพ์ (elBox / textCss)
 * ใช้: <CardDesigner value={doc} onChange={setDoc} uploadedFonts={fonts} />  ·  ดูอย่างเดียว: <CardPreview doc={doc} />
 * ตั้งค่าตัวอักษรใช้ TextStyleControl กลาง · เลือกสีใช้ ColorInput กลาง · รูปจากคลังใช้ AssetPicker กลาง
 * คู่มือ docs/order-gift-cards.md · ทะเบียน key card-designer
 */
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { ColorInput } from "@/components/color-picker";
import { TextStyleControl } from "@/components/text-style-control";
import { AssetPicker } from "@/components/asset-picker";
import { useFileUploadAccess } from "@/components/upload-permission";
import { useFileDrop } from "@/components/file-drop";
import { useToast } from "@/components/toast";
import { WorkStage, useFillHeight, useWorkStage } from "@/components/work-stage";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { shortcutKey } from "@/lib/shortcut-key";
import type { TextFontOption, TextStyle } from "@/lib/text-style";
import {
  CARD_FONTS, CARD_MAX_ELS, CARD_MAX_MM, CARD_MIN_MM, CARD_SIZES, FONT_SIZE_MAX, FONT_SIZE_MIN, PT_MM, STICKERS, elBox, fontStack, googleFontsHref,
  newElId, newImageEl, fitImageBox, newShapeEl, newTextEl, resizeDoc, resolveSrc, elSrc, textCss, uploadFontFaces,
  faceDoc, foldLine, isFolded, switchFold, withFace, CARD_SAMPLES, sampleView, type CardSampleLen,
  SKEW_MAX, cleanQuad, elCorners, toElLocalDelta,
  type CardDoc, type CardEl, type CardFace, type CardRole, type CardShape, type CardTextStyle,
  CARD_SIZE_LABEL_EN as SIZE_LABEL_EN, STICKER_LABEL_EN,
} from "@/lib/gift-card-design";

import { useBrandSwatches } from "@/lib/brand-swatches";
import { layoutToCard, type PsdLayout } from "@/lib/psd-layers";
import type { AssetRow } from "@/app/api/assets/shared";
import { listSvgColors, vectorUrl } from "@/lib/svg-recolor";
import { LayerDropModal, LAYER_DROP_ACCEPT, isLayerImage, uploadCardFile, uploadPng, type LayerDropResult } from "./layer-drop";
import { fitOriginal, resizeAndCap, useUploadResize, ORIGINAL_PROXY_MAX_BYTES, ImageDropBox, resizeResult, type ResizeResult } from "@/components/upload-resize";
import { formatKb, keepsOriginalOnDrive } from "@/lib/image-upload-rules";
import { queueOriginalsToDrive } from "@/lib/upload-original-drive";
import { PhotoFxPanel } from "@/components/photo-fx-panel";
import { EraseModal } from "@/components/photo-fx-panel/erase-modal";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { BoardShortcuts } from "@/components/board-kit";
import { MaskEditor } from "@/components/photo-fx-panel/mask-editor";
import { lookForCopy, newPieceId, PRESETS, PRESET_KEYS, type FxPiece, type FxPieceKind, type PhotoLook, type PresetKey } from "@/lib/photo-fx";
import { RecentCardImages } from "./recent-images";
import { RangeInput, useWheelNumber } from "@/components/range-input";
import { useUserPref } from "@/lib/use-user-pref";
import { alignBoxes, type AlignMode } from "@/lib/align-boxes";
import { LayersPanel, useLayerActions, type LayerFx, type LayerInfo, type LayerPatch } from "@/components/layers-panel";
import { groupKey, newLayerGroupId, type StepDir } from "@/lib/layer-tree";
import { CardLayers } from "./card-layers";
import { CardElView as ElView, CardPreview, InlineTextEditor, SafeAreaMarks, ScreenMarks, cardFontOptions, useCardFonts, type UploadedFont } from "./preview";
import { tr } from "@/lib/lang";
export { CardFitNote, askPrintOverflow, fitDoc, useFitTick } from "./fit";
export { CardPreview, CardQuickEdit, InlineTextEditor, cardFontOptions, useCardFonts, type UploadedFont } from "./preview";
const r2Url = (k: string) => r2ImageUrl(k);
/** รูปย่อในแผงชั้น — ขอรูปเล็ก (กว้าง 96px) ไม่โหลดรูปเต็ม */
const r2Thumb = (k: string) => r2ImageUrl(k, 96);
/** ชื่อ/ไอคอนชิ้นปรับในรายการ fx ของแผงชั้น (ตรงกับแผงแต่งรูป components/photo-fx-panel) */
const PIECE_LABEL: Record<FxPieceKind, [string, string, string]> = {
  hueSat: ["สี/ความสด", "Hue/Sat", "i:palette"], bc: ["สว่าง/ตัด", "Light/Contrast", "i:sun"], curve: ["เส้นโค้ง", "Curves", "i:chart-line"],
  levels: ["ระดับแสง", "Levels", "i:adjustments-horizontal"], temp: ["อุ่น/เย็น", "Warm/Cool", "i:temperature"], sharp: ["ความคม", "Sharpen", "i:diamond"],
  grain: ["เกรนฟิล์ม", "Film grain", "i:chart-dots"], vignette: ["ขอบมืด", "Vignette", "i:circle-dot"], blur: ["เบลอ", "Blur", "i:droplet"],
  overlay: ["ทับสี", "Color", "i:color-picker"], gradient: ["ไล่สี", "Gradient", "i:color-swatch"], stroke: ["เส้นขอบ", "Stroke", "i:square-rounded"],
  shadow: ["เงา", "Shadow", "i:moon"], glow: ["เรืองแสง", "Glow", "i:sparkles"], lut: ["โทนหนัง", "Film look", "i:movie"],
};
/** การแต่งหลัก (พรีเซ็ต/ปรับเอง) มีจริงไหม — กลับหัวอย่างเดียวไม่นับ */
const hasBaseFx = (l: PhotoLook | undefined) => !!l && (!!l.preset || Object.keys(l.adj ?? {}).some((k) => k !== "flipY"));
/** ล้าง look ว่าง → undefined */
const tidyLook = (l: PhotoLook): PhotoLook | undefined => {
  const n: PhotoLook = { ...l };
  if (!n.pieces?.length) delete n.pieces;
  if (n.adj && !Object.keys(n.adj).length) delete n.adj;
  return Object.keys(n).length ? n : undefined;
};
const ROLE_LABEL: Record<CardRole, string> = { message: "ข้อความจากลูกค้า", to: "ถึง", from: "จาก" };
const ROLE_LABEL_EN: Record<CardRole, string> = { message: "Customer message", to: "To", from: "From" };

// ─── ตัวออกแบบ ───

type Drag =
  | { mode: "move"; id: string; sx: number; sy: number; ox: number; oy: number; /** ชิ้นอื่นที่ย้ายไปด้วย (เลือกหลายชิ้น / ทั้งกลุ่ม) */ others: { id: string; ox: number; oy: number }[]; /** เริ่มด้วย Alt (ทำสำเนา) — ยังดูดเส้นได้ตามปกติ */ alt?: boolean }
  | { mode: "resize"; id: string; sx: number; sy: number; o: CardEl; hx: -1 | 0 | 1; hy: -1 | 0 | 1; keep: boolean }
  | { mode: "rotate"; id: string; cx: number; cy: number }
  | { mode: "quad"; id: string; i: number; sx: number; sy: number; o: CardEl }
  | { mode: "guide"; axis: "v" | "h"; idx: number };
const HANDLES: { hx: -1 | 0 | 1; hy: -1 | 0 | 1; cur: string }[] = [
  { hx: -1, hy: -1, cur: "nwse-resize" }, { hx: 1, hy: -1, cur: "nesw-resize" }, { hx: -1, hy: 1, cur: "nesw-resize" }, { hx: 1, hy: 1, cur: "nwse-resize" },
  { hx: 0, hy: -1, cur: "ns-resize" }, { hx: 0, hy: 1, cur: "ns-resize" }, { hx: -1, hy: 0, cur: "ew-resize" }, { hx: 1, hy: 0, cur: "ew-resize" },
];
const r2d = (n: number) => Math.round(n * 100) / 100;
const btn = (on = false) => `inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[12px] ${on ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"} disabled:opacity-40`;
/** โหมดข้อความตัวอย่างล่าสุด — คงไว้ตอนตัวออกแบบสลับด้าน (การ์ดพับ) */
let lastSample: { on: boolean; len: CardSampleLen } = { on: false, len: "short" };

/** ช่องเสริมในแท็บ "เพิ่ม" — ใส่ชิ้นผ่านตัวนี้ = ลงประวัติย้อนได้ (Ctrl+Z) */
export type CardDesignerAddApi = { doc: CardDoc; add: (els: CardEl[]) => void; commit: (next: CardDoc) => void };

export function CardDesigner({ value, onChange, uploadedFonts = [], height = 460, fold = null, lockSize = false, faceNote, unit, sizeNote, plain = false, uploadFolder = "gift-cards", addSlot, elAction, safeArea = null, focus = null }: {
  value: CardDoc;
  onChange: (next: CardDoc) => void;
  uploadedFonts?: UploadedFont[];
  /** การ์ดพับ: เส้นรอยพับ (มม.) */
  fold?: { x?: number; y?: number } | null;
  /** ล็อกขนาด (การ์ดพับใช้ A5 ตายตัว) */
  lockSize?: boolean;
  /** ข้อความบอกด้านที่กำลังแก้ (การ์ดพับ) */
  faceNote?: string;
  /** ความสูงพื้นที่วางการ์ดบน PC (px) */
  height?: number;
  /** หน่วยที่โชว์ (ค่าในการ์ดยังเป็นหน่วยเดิม) — Creative Studio = { per: พิกเซลต่อหน่วย, label: "px" } */
  unit?: { per: number; label: string };
  /** ข้อความแทนตัวเลือกขนาด ตอน lockSize */
  sizeNote?: string;
  /** ซ่อนของเฉพาะการ์ดของขวัญ (ชิ้นข้อความจากลูกค้า/ถึง/จาก · ข้อความตัวอย่าง) */
  plain?: boolean;
  /** โฟลเดอร์ R2 ของรูปที่อัปโหลด */
  uploadFolder?: string;
  /** ช่องเสริมบนสุดของแท็บ "เพิ่ม" (เช่น รูปสินค้าของโปรเจกต์ · สีจากรูปตัวอย่าง) */
  addSlot?: (api: CardDesignerAddApi) => ReactNode;
  /** คำสั่งพิเศษของชิ้น (เช่น แก้คำจากชุดตัวอักษร) — ดับเบิลคลิก หรือบนสุดของเมนูคลิกขวา */
  elAction?: (e: CardEl) => { label: string; run: (api: CardDesignerAddApi) => void } | null;
  /** Creative Studio รอบ 6: เขตที่ปุ่มแอปบัง (สัดส่วน 0–1 ของแต่ละด้าน) → แถบแดงจางบนจอ (ไม่ติดตอนส่งออก) */
  safeArea?: { t: number; r: number; b: number; l: number } | null;
  /** Creative Studio รอบ 6: เลือกชิ้นนี้ให้ (ปุ่ม "ไปที่ชิ้นนั้น" ในผลตรวจ) · n เปลี่ยน = เลือกซ้ำ */
  focus?: { id: string; n: number } | null;
}) {
  const t = useT();
  const U = unit?.per ?? 1, UL = unit?.label ?? t("มม.", "mm");
  /** ขนาดตัวอักษร: หน่วยโชว์ = pt (การ์ด) หรือ หน่วยของ unit (เช่น px) */
  const ptScale = unit ? PT_MM * U : 1;
  const toast = useToast();
  useCardFonts(uploadedFonts);
  const doc = value;
  const [sel, setSelOne] = useState<string | null>(null);
  /** เลือกหลายชิ้น (≥ 2 · ตัว sel = ชิ้นหลักที่แผงแต่งโชว์) — ว่าง = เลือกชิ้นเดียว */
  const [multi, setMulti] = useState<string[]>([]);
  /** ดับเบิลคลิกชิ้นในกลุ่ม = "เข้าไปในกลุ่ม" กดทีละชิ้นได้ จนกว่าจะกดนอกกลุ่ม */
  const [enteredGroup, setEnteredGroup] = useState<string | null>(null);
  /** ชี้แถวในแผงชั้น = ไฮไลต์ชิ้นบนการ์ด (เจ้าของเลือกข้อ 5) */
  const [hoverIds, setHoverIds] = useState<string[]>([]);
  const setSel = useCallback((id: string | null) => { setSelOne(id); setMulti([]); if (!id) setEnteredGroup(null); }, []);
  const selIds = useMemo(() => (multi.length > 1 ? multi : sel ? [sel] : []), [multi, sel]);
  const selIdsRef = useRef(selIds); selIdsRef.current = selIds;
  /** เลือกชุดใหม่ (แผงชั้น / กดกลุ่มบนการ์ด) · primary = ชิ้นที่แผงแต่งโชว์ */
  const selectIds = useCallback((ids: string[], primary?: string) => {
    if (ids.length <= 1) { setSelOne(ids[0] ?? null); setMulti([]); return; }
    setMulti(ids);
    setSelOne(primary && ids.includes(primary) ? primary : ids[ids.length - 1]);
  }, []);
  /** กำลังพิมพ์บนการ์ด (ชิ้นข้อความ) — selectAll = เพิ่งเพิ่มข้อความใหม่ พิมพ์ทับได้เลย */
  const [editing, setEditing] = useState<{ id: string; selectAll: boolean } | null>(null);
  /** ดูแบบมีข้อความตัวอย่าง (บนจอเท่านั้น) — จำไว้ตอนสลับด้านนอก/ด้านใน */
  const [sample, setSampleState] = useState(lastSample);
  const setSample = (p: Partial<typeof lastSample>) => setSampleState((s) => (lastSample = { ...s, ...p }));
  /** หน้าตาการ์ดก่อนเริ่มพิมพ์ — จบการพิมพ์ = ย้อนกลับได้ 1 ขั้นต่อการพิมพ์ 1 ครั้ง (ข้อ 5) */
  const editStart = useRef<CardDoc | null>(null);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const [tab, setTab] = useState<"add" | "img" | "edit" | "layers">("add");
  useEffect(() => { if (focus && value.els.some((e) => e.id === focus.id)) { setSel(focus.id); setTab("edit"); } }, [focus]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [picker, setPicker] = useState<null | "el" | "bg">(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<"el" | "bg">("el");
  const { uploadDisabled, uploadDeniedMessage } = useFileUploadAccess();
  // 🗜 ย่อรูปที่เข้าการ์ดตามกฎกลางจุด "รูปในการ์ด" (ตั้งที่ /master/storage-rules?tab=image) + สวิตช์ ย่อ | ต้นฉบับ เฉพาะรอบนี้
  const rz = useUploadResize("gift_card");
  const fontOpts = useMemo(() => cardFontOptions(uploadedFonts, t), [uploadedFonts, t]);

  // ── ประวัติ (ย้อนกลับ/ทำซ้ำ) ──
  const past = useRef<CardDoc[]>([]);
  const future = useRef<CardDoc[]>([]);
  const docRef = useRef(doc); docRef.current = doc;
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const [, force] = useState(0);
  /** เปลี่ยนแล้วจำไว้ย้อนได้ · key เดียวกันติดกันภายใน 0.8 วิ = รวมเป็นขั้นเดียว (พิมพ์/ลากแถบเลื่อน) */
  const commit = useCallback((next: CardDoc, key?: string) => {
    const now = Date.now();
    if (!(key && lastKey.current?.key === key && now - lastKey.current.at < 800)) {
      past.current = [...past.current.slice(-79), docRef.current];
      future.current = [];
    }
    lastKey.current = key ? { key, at: now } : null;
    onChange(next);
    force((x) => x + 1);
  }, [onChange]);
  const undo = useCallback(() => {
    const p = past.current.pop(); if (!p) return;
    future.current.push(docRef.current); lastKey.current = null; onChange(p); force((x) => x + 1);
  }, [onChange]);
  const redo = useCallback(() => {
    const f = future.current.pop(); if (!f) return;
    past.current.push(docRef.current); lastKey.current = null; onChange(f); force((x) => x + 1);
  }, [onChange]);

  const selected = doc.els.find((e) => e.id === sel) ?? null;
  const patchEl = useCallback((id: string, p: Partial<CardEl>, key?: string) => {
    commit({ ...docRef.current, els: docRef.current.els.map((e) => (e.id === id ? { ...e, ...p } : e)) }, key ? `${key}:${id}` : undefined);
  }, [commit]);
  const patchStyle = (p: Partial<CardTextStyle>, key?: string) => { if (selected?.style) patchEl(selected.id, { style: { ...selected.style, ...p } }, key); };
  /** พิมพ์กว้าง/สูง — ล็อกสัดส่วนอยู่ = อีกด้านตามเอง (มม.) */
  const setSize = (e: CardEl, p: { w?: number; h?: number }) => {
    const ratio = e.h > 0 ? e.w / e.h : 1;
    let w = p.w ?? e.w, h = p.h ?? e.h;
    if (lockRatio && e.h > 0) { if (p.w != null) h = w / ratio; else if (p.h != null) w = h * ratio; }
    patchEl(e.id, { w: r2d(Math.max(1, w)), h: r2d(Math.max(0, h)) }, "nsize");
  };
  /** กลับบน-ล่าง (เก็บใน look.adj.flipY ที่ตัววาดจอ/ใบพิมพ์ใช้อยู่แล้ว) */
  const toggleFlipY = (e: CardEl) => {
    const adj = { ...(e.look?.adj ?? {}) };
    if (adj.flipY) delete adj.flipY; else adj.flipY = true;
    const look: PhotoLook = { ...(e.look ?? {}), adj };
    if (!Object.keys(adj).length) delete look.adj;
    patchEl(e.id, { look: Object.keys(look).length ? look : undefined });
  };
  /** จัดแนว/เว้นเท่ากัน ชิ้นที่เลือก (ข้ามชิ้นล็อก) · toCard = เทียบทั้งการ์ด · ย้อนได้ 1 ขั้น (Ctrl+Z) */
  const alignSel = (mode: AlignMode | "dist-h" | "dist-v", toCard: boolean) => {
    const ids = new Set(selIdsRef.current);
    const els = docRef.current.els.filter((e) => ids.has(e.id) && !e.locked && !e.hidden);
    if (!els.length) return;
    const offs = alignBoxes(els.map((e) => [e.x, e.y, e.x + e.w, e.y + e.h]), mode, toCard || els.length === 1 ? [0, 0, docRef.current.w, docRef.current.h] : undefined);
    const by = new Map(els.map((e, i) => [e.id, offs[i]]));
    commit({ ...docRef.current, els: docRef.current.els.map((e) => { const o = by.get(e.id); return o && (o[0] || o[1]) ? { ...e, x: r2d(e.x + o[0]), y: r2d(e.y + o[1]) } : e; }) });
  };
  const addEl = (e: CardEl) => {
    if (docRef.current.els.length >= CARD_MAX_ELS) { toast.error(t(`ใส่ได้สูงสุด ${CARD_MAX_ELS} ชิ้นต่อการ์ด`, `Up to ${CARD_MAX_ELS} elements per card`)); return; }
    commit({ ...docRef.current, els: [...docRef.current.els, e] }); setSel(e.id); setTab("edit");
  };
  // ── พิมพ์บนการ์ด (ข้อ 1-5) ──
  const startEdit = (id: string, selectAll = false) => {
    const e = docRef.current.els.find((x) => x.id === id);
    if (!e || e.kind !== "text" || e.locked) return;
    setSel(id); editStart.current = null; setEditing({ id, selectAll });
  };
  /** แก้ระหว่างพิมพ์ — ยังไม่ลงประวัติ (รวมเป็นขั้นเดียวตอนจบ) */
  const liveEl = (id: string, p: Partial<CardEl>) => {
    if (!editStart.current) editStart.current = docRef.current;
    onChange({ ...docRef.current, els: docRef.current.els.map((e) => (e.id === id ? { ...e, ...p } : e)) });
  };
  const finishEdit = () => {
    if (editStart.current && editStart.current !== docRef.current) {
      past.current = [...past.current.slice(-79), editStart.current]; future.current = []; lastKey.current = null; force((x) => x + 1);
    }
    editStart.current = null; setEditing(null);
  };
  /** ข้อความที่เพิ่งเพิ่ม (ยังไม่อยู่ใน docRef ตอนกด) → เข้าโหมดพิมพ์ เลือกข้อความตัวอย่างไว้ให้พิมพ์ทับ (ข้อ 4) */
  const startEditNew = (el: CardEl) => { setSel(el.id); editStart.current = null; setEditing({ id: el.id, selectAll: true }); };
  const removeEl = (id: string) => { commit({ ...docRef.current, els: docRef.current.els.filter((e) => e.id !== id) }); setSel(null); };
  /** ลบจากแถบปุ่มลอย — แจ้งผลพร้อมปุ่มย้อนกลับ (คืนชิ้นนั้นที่ชั้นเดิม ไม่ย้อนงานอื่น) */
  const removeWithUndo = (id: string) => {
    const i = docRef.current.els.findIndex((e) => e.id === id); if (i < 0) return;
    const el = docRef.current.els[i];
    removeEl(id);
    toast.undo(t("ลบชิ้นแล้ว", "Element deleted"), () => {
      if (docRef.current.els.some((e) => e.id === el.id)) return;
      const els = [...docRef.current.els]; els.splice(Math.min(i, els.length), 0, el);
      commit({ ...docRef.current, els }); setSel(el.id); setTab("edit");
    }, { label: t("ย้อนกลับ", "Undo") });
  };
  /** ปุ่ม "+ ช่องข้อความลูกค้า" — มีอยู่แล้วเลือกให้ · ยังไม่มีวางกลางการ์ด (ระบบเอาหมายเหตุออเดอร์มาใส่เอง) */
  const addMessageSlot = () => {
    const cur = docRef.current.els.find((e) => e.role === "message");
    if (cur) { setSel(cur.id); setTab("edit"); toast.info(t("การ์ดนี้มีช่องข้อความลูกค้าแล้ว — เลือกให้แล้ว", "This card already has a customer message box — selected it")); return; }
    const d = docRef.current, w = r2d(d.w * 0.8), h = r2d(Math.max(14, d.h * 0.4));
    addEl({ ...newTextEl(d, "", { font: "Charm", size: 18 }), role: "message", w, h, x: r2d((d.w - w) / 2), y: r2d((d.h - h) / 2) });
  };
  /** สำเนาชิ้นที่เลือก (หลายชิ้นได้) — สำเนาของทั้งกลุ่ม = กลุ่มใหม่ · สำเนาชิ้นเดียวในกลุ่ม = ไม่มีกลุ่ม */
  /** สร้างสำเนา (ยังไม่บันทึก) — off = เลื่อนจากตัวเดิม (มม.) · null = เกินจำนวนชิ้น */
  const makeCopies = (ids: string[], off: number): CardEl[] | null => {
    const d = docRef.current;
    const src = d.els.filter((x) => ids.includes(x.id));
    if (!src.length) return [];
    if (d.els.length + src.length > CARD_MAX_ELS) { toast.error(t(`ใส่ได้สูงสุด ${CARD_MAX_ELS} ชิ้นต่อการ์ด`, `Up to ${CARD_MAX_ELS} elements per card`)); return null; }
    const wholeGroups = new Set(src.filter((e) => e.group && d.els.filter((x) => x.group === e.group).every((x) => ids.includes(x.id))).map((e) => e.group!));
    const remap = new Map([...wholeGroups].map((g) => [g, newLayerGroupId()] as const));
    return src.map((e) => {
      const c: CardEl = { ...e, id: newElId(), x: r2d(e.x + off), y: r2d(e.y + off), role: null, locked: false };
      if (e.group && remap.has(e.group)) c.group = remap.get(e.group); else { delete c.group; delete c.groupName; }
      return c;
    });
  };
  const duplicateMany = (ids: string[]) => {
    const d = docRef.current;
    const copies = makeCopies(ids, 3);
    if (!copies?.length) return;
    commit({ ...d, els: [...d.els, ...copies] });
    selectIds(copies.map((c) => c.id), copies[copies.length - 1].id);
    if (copies.length === 1) setTab("edit");
  };
  const duplicate = (id: string) => duplicateMany([id]);

  // ── แผงชั้นกลาง (components/layers-panel) — ลากสลับ · เลือกหลายชิ้น · กลุ่ม ──
  const layerInfo = (e: CardEl): LayerInfo => {
    const stk = e.kind === "image" && e.src?.startsWith("sticker:") ? STICKERS.find((s) => `sticker:${s.key}` === e.src) : undefined;
    const pname = e.look?.preset ? t(PRESETS[e.look.preset].th, PRESETS[e.look.preset].en) : null;
    const autoName = e.kind === "adjust" ? (pname ? t(`ชั้นปรับ · ${pname}`, `Adjustment · ${pname}`) : t("ชั้นปรับ", "Adjustment layer"))
      : e.kind === "text" ? (e.text?.split("\n")[0].slice(0, 60) || t("(ข้อความว่าง)", "(empty text)"))
      : e.kind === "image" ? (stk ? t(`สติ๊กเกอร์ ${stk.label}`, `Sticker ${STICKER_LABEL_EN[stk.key] ?? stk.label}`) : t("รูป", "Image"))
      : e.shape === "line" ? t("เส้นตรง", "Line") : e.shape === "ellipse" ? t("วงกลม", "Circle") : t("สี่เหลี่ยม", "Rectangle");
    return {
      id: e.id, name: e.name ?? null, autoName,
      icon: e.kind === "adjust" ? "i:adjustments" : e.kind === "text" ? "i:typography" : e.kind === "image" ? "i:photo" : "i:square",
      thumb: e.kind === "image" ? elSrc(e, r2Thumb) : null,
      swatch: e.kind === "shape" ? (e.fill || e.stroke || null) : null,
      badge: e.role ? t(ROLE_LABEL[e.role], ROLE_LABEL_EN[e.role]) : null,
      hidden: !!e.hidden, locked: !!e.locked, groupId: e.group ?? null, groupName: e.groupName ?? null,
      clip: !!e.clip,
      maskThumb: resolveSrc(e.look?.pieces?.find((pc) => pc.mask && !pc.mask.off)?.mask?.src, r2Thumb),
      fx: fxListOf(e),
    };
  };
  /** รายการเอฟเฟกต์ใต้ชั้นในแผงชั้น: การแต่งหลัก 1 แถว + ชิ้นปรับซ้อนทีละแถว */
  const fxListOf = (e: CardEl): LayerFx[] => {
    const l = e.look;
    if (!l) return [];
    const out: LayerFx[] = [];
    if (hasBaseFx(l)) out.push({ key: "base", label: l.preset ? t(PRESETS[l.preset].th, PRESETS[l.preset].en) : t("การแต่งหลัก", "Main adjustments"), on: !e.fxOff, icon: "i:adjustments" });
    for (const pc of l.pieces ?? []) { const m = PIECE_LABEL[pc.kind]; out.push({ key: pc.id, label: pc.name || t(m[0], m[1]), on: !pc.hidden, icon: m[2] }); }
    return out;
  };
  /** ตาในรายการ fx: การแต่งหลัก = fxOff · ชิ้นปรับ = hidden */
  const toggleLayerFx = (id: string, key: string) => {
    const e = docRef.current.els.find((x) => x.id === id);
    if (!e?.look || e.locked) return;
    if (key === "base") { patchEl(id, { fxOff: e.fxOff ? undefined : true }); return; }
    patchEl(id, { look: { ...e.look, pieces: (e.look.pieces ?? []).map((pc) => (pc.id === key ? (pc.hidden ? (({ hidden: _h, ...r }) => r)(pc) : { ...pc, hidden: true as const }) : pc)) } });
  };
  /** ลากเอฟเฟกต์ไปชั้นอื่น (ข้อเสนอ 5) — ชิ้นปรับได้ id ใหม่ · มาสก์ไม่ตามไป (ขนาดคนละชิ้น) · การแต่งหลัก = รวมกับของปลายทาง (พรีเซ็ตแทนที่) */
  const moveLayerFx = (fromId: string, key: string, toId: string, copy: boolean) => {
    const d = docRef.current;
    const from = d.els.find((x) => x.id === fromId), to = d.els.find((x) => x.id === toId);
    if (!from?.look || !to || to.locked || (!copy && from.locked)) return;
    const fl = from.look, tl: PhotoLook = to.look ?? {};
    let srcLook: PhotoLook | undefined = fl, dstLook: PhotoLook;
    let label: string;
    if (key === "base") {
      if (!hasBaseFx(fl)) return;
      const { flipY: _f, ...adj } = fl.adj ?? {}; void _f;
      dstLook = { ...tl, preset: fl.preset, amt: fl.amt, adj: { ...tl.adj, ...adj } };   // รวมกับของเดิม (ค่าที่ซ้ำ = ใช้ของที่ลากมา)
      if (!fl.preset) delete dstLook.preset;
      if (fl.amt == null) delete dstLook.amt;
      if (!copy) { const { preset: _p, amt: _a, adj: a0, ...rest } = fl; void _p; void _a; srcLook = tidyLook(a0?.flipY ? { ...rest, adj: { flipY: a0.flipY } } : rest); }
      label = fl.preset ? t(PRESETS[fl.preset].th, PRESETS[fl.preset].en) : t("การแต่งหลัก", "Main adjustments");
    } else {
      const pc = fl.pieces?.find((p) => p.id === key);
      if (!pc) return;
      const { mask: _m, ...rest } = pc; void _m;
      dstLook = { ...tl, pieces: [...(tl.pieces ?? []), { ...rest, id: newPieceId() }] };
      if (!copy) srcLook = tidyLook({ ...fl, pieces: fl.pieces!.filter((p) => p.id !== key) });
      label = pc.name || t(PIECE_LABEL[pc.kind][0], PIECE_LABEL[pc.kind][1]);
    }
    const before = new Map([[from.id, from], [to.id, to]]);
    commit({ ...d, els: d.els.map((e) => (e.id === to.id ? { ...e, look: tidyLook(dstLook) } : e.id === from.id && !copy ? { ...e, look: srcLook } : e)) });
    const toName = to.name || layerInfo(to).autoName;
    toast.undo(copy ? t(`คัดลอก "${label}" ไปที่ ${toName}`, `Copied "${label}" to ${toName}`) : t(`ย้าย "${label}" ไปที่ ${toName}`, `Moved "${label}" to ${toName}`),
      () => commit({ ...docRef.current, els: docRef.current.els.map((e) => before.get(e.id) ?? e) }), { label: t("ย้อนกลับ", "Undo") });
  };
  /** ชั้นปรับใหม่ (ข้อเสนอ 3: เลือกพรีเซ็ตทันที) — วางเหนือชิ้นที่เลือก (อยู่ในกลุ่ม = เข้ากลุ่มนั้น · แต่งเฉพาะกลุ่ม ข้อเสนอ 4) */
  const addAdjustLayer = (preset: string | null) => {
    const d = docRef.current;
    if (d.els.length >= CARD_MAX_ELS) { toast.error(t(`ใส่ได้สูงสุด ${CARD_MAX_ELS} ชิ้นต่อการ์ด`, `Up to ${CARD_MAX_ELS} elements per card`)); return; }
    const anchor = selIdsRef.current.length ? d.els.filter((e) => selIdsRef.current.includes(e.id)).pop() : undefined;
    const el: CardEl = { id: newElId(), kind: "adjust", x: 0, y: 0, w: d.w, h: d.h, rot: 0, opacity: 1 };
    if (preset && (PRESET_KEYS as readonly string[]).includes(preset)) el.look = { preset: preset as PresetKey };
    if (anchor?.group) { el.group = anchor.group; if (anchor.groupName) el.groupName = anchor.groupName; }
    const i = anchor ? d.els.indexOf(anchor) + 1 : d.els.length;
    commit({ ...d, els: [...d.els.slice(0, i), el, ...d.els.slice(i)] });
    selectIds([el.id], el.id);
    setTab("edit");
  };
  const adjustPresets = PRESET_KEYS.map((k) => ({ key: k, label: t(PRESETS[k].th, PRESETS[k].en) }));
  const layerPatch = (e: CardEl, p: LayerPatch): CardEl => {
    const n: CardEl = { ...e };
    if ("hidden" in p) { if (p.hidden) n.hidden = true; else delete n.hidden; }
    if ("locked" in p) { if (p.locked) n.locked = true; else delete n.locked; }
    if ("name" in p) { if (p.name) n.name = p.name; else delete n.name; }
    if ("groupId" in p) { if (p.groupId) n.group = p.groupId; else { delete n.group; delete n.groupName; } }
    if ("groupName" in p) { if (p.groupName && n.group) n.groupName = p.groupName; else delete n.groupName; }
    if ("clip" in p) { if (p.clip) n.clip = true; else delete n.clip; }
    return n;
  };
  const layers = useLayerActions<CardEl>({
    items: doc.els, info: layerInfo, patch: layerPatch, clipLayers: true,
    onChange: (next) => commit({ ...docRef.current, els: next }),
    selected: selIds, onSelect: (ids) => selectIds(ids),
  });
  /** ขึ้น/ลงชั้น — ผ่านตรรกะแผงชั้นเสมอ (กลุ่มไม่ถูกผ่ากลาง · เลือกทั้งกลุ่ม = ย้ายทั้งกลุ่ม) */
  const move = (id: string, dir: StepDir) => {
    const e = docRef.current.els.find((x) => x.id === id);
    const whole = !!e?.group && selIdsRef.current.length > 1 && docRef.current.els.filter((x) => x.group === e.group).every((x) => selIdsRef.current.includes(x.id));
    layers.step(whole ? groupKey(e!.group!) : id, dir);
  };

  // ── ขนาดบนจอ ──
  // พื้นที่งานกลาง (WorkStage): การ์ดอยู่กับที่ · ซูม/เลื่อนได้ · จำซูมต่อคน · ทั้งชุดสูงพอดีจอ แผงขวาเลื่อนในตัวเอง
  const rootRef = useRef<HTMLDivElement>(null);
  /** ไม้บรรทัด + เส้นไกด์ (เปิด/ปิด จำต่อคน) · ล็อกสัดส่วนตอนลากมุม/พิมพ์กว้างสูง · จัดแนวเทียบกลุ่มที่เลือกหรือทั้งการ์ด · โหมดบิดมุม */
  const [showRulers, setShowRulers] = useUserPref<boolean>("card-designer-rulers", false, (v) => (typeof v === "boolean" ? v : null));
  const [lockRatio, setLockRatio] = useUserPref<boolean>("card-designer-lock-ratio", true, (v) => (typeof v === "boolean" ? v : null));
  const [alignRel, setAlignRel] = useState<"sel" | "card">("sel");
  const [distortId, setDistortId] = useState<string | null>(null);
  /** คีย์ลัดแบบ Photoshop (ข้อ 20): Tab = ซ่อนแผงข้าง · ? = หน้ารวมคีย์ลัด */
  const [panelHidden, setPanelHidden] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const ctx = useContextMenu();
  // เลิกโหมดบิดมุมเมื่อเลือกชิ้นอื่น
  useEffect(() => { if (distortId && distortId !== sel) setDistortId(null); }, [sel, distortId]);
  const ws = useWorkStage({ prefKey: plain ? "card-designer-studio" : "card-designer", content: { w: doc.w, h: doc.h }, pad: showRulers ? 30 : 16, minFit: 0.5, realScale: unit ? undefined : 96 / 25.4, scopeRef: rootRef });
  const k = ws.scale;
  const miniDoc = useDeferredValue(doc); // ภาพย่อในแผนที่ย่อ — วาดทีหลังงานหลัก ไม่หน่วงตอนลาก
  const fillH = useFillHeight(rootRef, { min: height + 48 });
  const split = useSplitWidth("card-designer-panel", { min: 260, max: 520, reserve: 420 });
  const stageRef = useRef<HTMLDivElement>(null);

  // ── ลาก / ย่อขยาย / หมุน ──
  const drag = useRef<Drag | null>(null);
  const startDoc = useRef<CardDoc | null>(null);
  const toMm = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / k, y: (clientY - r.top) / k };
  };
  const onElDown = (ev: RPointerEvent, e: CardEl) => {
    ev.stopPropagation();
    // คลิกขวา = เลือกชิ้นนั้น (ถ้ายังไม่ได้เลือก) แล้วให้เมนูคำสั่งเปิด — ไม่ลาก
    if (ev.button === 2) { if (!selIdsRef.current.includes(e.id)) { setSel(e.id); setTab("edit"); } return; }
    if (ev.button !== 0) return;
    const els = docRef.current.els;
    const cur = selIdsRef.current;
    // ชิ้นในกลุ่ม (ยังไม่ได้ดับเบิลคลิกเข้าไปในกลุ่ม) = ทั้งกลุ่ม (เจ้าของเลือกข้อ 3)
    const unit = e.group && enteredGroup !== e.group ? els.filter((x) => x.group === e.group).map((x) => x.id) : [e.id];
    if (e.group !== enteredGroup) setEnteredGroup(null);
    // Ctrl/⌘/Shift + กด = เพิ่ม/เอาออกจากชุดที่เลือก (ไม่ลาก)
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
      const on = unit.every((id) => cur.includes(id));
      const next = on ? cur.filter((id) => !unit.includes(id)) : [...cur, ...unit.filter((id) => !cur.includes(id))];
      selectIds(next, on ? undefined : e.id);
      return;
    }
    // กดชิ้นที่อยู่ในชุดที่เลือกหลายชิ้นอยู่แล้ว = ลากทั้งชุด · ไม่งั้น = เลือกใหม่
    const keep = cur.length > 1 && unit.every((id) => cur.includes(id));
    const ids = keep ? cur : unit;
    if (keep) setSelOne(e.id);
    else if (ids.length > 1) selectIds(ids, e.id);
    else { setSel(e.id); setTab("edit"); }   // กดชิ้นเดียว = เปิดแผงแต่งชิ้นนั้นเลย (เจ้าของขอ 2026-12-14)
    if (e.locked) return;
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    startDoc.current = docRef.current;
    // Alt + ลาก = ทำสำเนาตรงที่เดิมแล้วลากสำเนาไป (ย้อน 1 ขั้น = ลบสำเนา) — แบบ Photoshop
    if (ev.altKey) {
      const copies = makeCopies(ids.filter((id) => !els.find((x) => x.id === id)?.locked), 0);
      if (copies?.length) {
        const order = els.filter((x) => ids.includes(x.id) && !x.locked);   // makeCopies คืนตามลำดับชั้น
        const main = copies[order.findIndex((x) => x.id === e.id)] ?? copies[0];
        const next = { ...docRef.current, els: [...els, ...copies] };
        docRef.current = next; onChange(next);
        selectIds(copies.map((c) => c.id), main.id);
        drag.current = { mode: "move", id: main.id, sx: ev.clientX, sy: ev.clientY, ox: main.x, oy: main.y, others: copies.filter((c) => c.id !== main.id).map((c) => ({ id: c.id, ox: c.x, oy: c.y })), alt: true };
        return;
      }
    }
    const others = els.filter((x) => x.id !== e.id && ids.includes(x.id) && !x.locked).map((x) => ({ id: x.id, ox: x.x, oy: x.y }));
    drag.current = { mode: "move", id: e.id, sx: ev.clientX, sy: ev.clientY, ox: e.x, oy: e.y, others };
  };
  /** ดับเบิลคลิกชิ้นในกลุ่ม = เข้าไปในกลุ่ม เลือกชิ้นนั้นชิ้นเดียว */
  const enterGroupAt = (e: CardEl) => {
    if (!e.group) return false;
    setEnteredGroup(e.group); setSelOne(e.id); setMulti([]);
    return true;
  };
  const onHandleDown = (ev: RPointerEvent, e: CardEl, hx: -1 | 0 | 1, hy: -1 | 0 | 1) => {
    ev.stopPropagation(); ev.preventDefault();
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    startDoc.current = docRef.current;
    drag.current = { mode: "resize", id: e.id, sx: ev.clientX, sy: ev.clientY, o: e, hx, hy, keep: lockRatio };
  };
  const onRotateDown = (ev: RPointerEvent, e: CardEl) => {
    ev.stopPropagation(); ev.preventDefault();
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    startDoc.current = docRef.current;
    const r = stageRef.current!.getBoundingClientRect();
    drag.current = { mode: "rotate", id: e.id, cx: r.left + (e.x + e.w / 2) * k, cy: r.top + (e.y + e.h / 2) * k };
  };
  /** จับมุมบิด (โหมดบิดมุม) */
  const onQuadDown = (ev: RPointerEvent, e: CardEl, i: number) => {
    ev.stopPropagation(); ev.preventDefault();
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    startDoc.current = docRef.current;
    drag.current = { mode: "quad", id: e.id, i, sx: ev.clientX, sy: ev.clientY, o: e };
  };
  /** ลากจากไม้บรรทัด = เส้นไกด์ใหม่ · ลากเส้นเดิม = ย้าย · ลากกลับเข้าไม้บรรทัด/ดับเบิลคลิก = ลบ */
  const onGuideDown = (ev: RPointerEvent, axis: "v" | "h", idx: number) => {
    ev.stopPropagation(); ev.preventDefault();
    (ev.target as Element).setPointerCapture?.(ev.pointerId);
    startDoc.current = docRef.current;
    const g = docRef.current.rulerGuides ?? { v: [], h: [] };
    let i = idx;
    if (i < 0) {
      const p = toMm(ev.clientX, ev.clientY);
      const list = [...g[axis], r2d(axis === "v" ? Math.max(0, p.x) : Math.max(0, p.y))];
      onChange({ ...docRef.current, rulerGuides: { ...g, [axis]: list } });
      i = list.length - 1;
    }
    drag.current = { mode: "guide", axis, idx: i };
  };
  const removeGuide = (axis: "v" | "h", idx: number) => {
    const g = docRef.current.rulerGuides ?? { v: [], h: [] };
    const next = { ...g, [axis]: g[axis].filter((_, j) => j !== idx) };
    commit({ ...docRef.current, rulerGuides: next.v.length || next.h.length ? next : null });
  };
  const onMove = (ev: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const cur = docRef.current;
    if (d.mode === "guide") {
      const p = toMm(ev.clientX, ev.clientY);
      const g = cur.rulerGuides ?? { v: [], h: [] };
      let v = d.axis === "v" ? p.x : p.y;
      const size = d.axis === "v" ? cur.w : cur.h;
      if (!ev.altKey) for (const s of [0, size / 2, size]) if (Math.abs(v - s) < 6 / k) v = s;
      const list = g[d.axis].map((x, j) => (j === d.idx ? r2d(v) : x));
      onChange({ ...cur, rulerGuides: { ...g, [d.axis]: list } });
      return;
    }
    const e = cur.els.find((x) => x.id === d.id); if (!e) return;
    const set = (p: Partial<CardEl>) => onChange({ ...cur, els: cur.els.map((x) => (x.id === d.id ? { ...x, ...p } : x)) });
    if (d.mode === "move") {
      let x = d.ox + (ev.clientX - d.sx) / k, y = d.oy + (ev.clientY - d.sy) / k;
      const th = 6 / k;   // ดูดเข้าเส้นภายใน ~6px
      const moving = new Set([e.id, ...d.others.map((o) => o.id)]);
      const xs = [0, cur.w / 2, cur.w, ...(cur.rulerGuides?.v ?? []), ...cur.els.filter((o) => !moving.has(o.id) && !o.hidden).flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])];
      const ys = [0, cur.h / 2, cur.h, ...(cur.rulerGuides?.h ?? []), ...cur.els.filter((o) => !moving.has(o.id) && !o.hidden).flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
      const gv: number[] = [], gh: number[] = [];
      // Shift ค้างระหว่างลาก = ล็อกแนวนอน/ตั้ง (ตามทางที่ลากไปมากกว่า)
      const lockAxis = ev.shiftKey ? (Math.abs(ev.clientX - d.sx) >= Math.abs(ev.clientY - d.sy) ? "h" : "v") : null;
      if (lockAxis === "h") y = d.oy; else if (lockAxis === "v") x = d.ox;
      if (!ev.altKey || d.alt) {
        if (lockAxis !== "v") for (const [off, ref] of [[0, "l"], [e.w / 2, "c"], [e.w, "r"]] as const) { void ref; const hit = xs.find((v) => Math.abs(x + off - v) < th); if (hit !== undefined) { x = hit - off; gv.push(hit); break; } }
        if (lockAxis !== "h") for (const off of [0, e.h / 2, e.h]) { const hit = ys.find((v) => Math.abs(y + off - v) < th); if (hit !== undefined) { y = hit - off; gh.push(hit); break; } }
      }
      setGuides({ v: gv, h: gh });
      if (!d.others.length) set({ x: r2d(x), y: r2d(y) });
      else {
        // ย้ายทั้งชุด: ชิ้นอื่นขยับเท่าชิ้นที่จับ (ดูดเส้นตามชิ้นที่จับ)
        const dx = x - d.ox, dy = y - d.oy;
        const to = new Map<string, { x: number; y: number }>([[e.id, { x: r2d(x), y: r2d(y) }], ...d.others.map((o) => [o.id, { x: r2d(o.ox + dx), y: r2d(o.oy + dy) }] as const)]);
        onChange({ ...cur, els: cur.els.map((el) => { const p = to.get(el.id); return p ? { ...el, ...p } : el; }) });
      }
    } else if (d.mode === "resize") {
      const o = d.o;
      const rad = (o.rot * Math.PI) / 180;
      const dx0 = (ev.clientX - d.sx) / k, dy0 = (ev.clientY - d.sy) / k;
      const dx = dx0 * Math.cos(rad) + dy0 * Math.sin(rad), dy = -dx0 * Math.sin(rad) + dy0 * Math.cos(rad);
      const fromC = ev.altKey ? 2 : 1;   // Alt ค้าง = ย่อขยายจากกึ่งกลาง
      let w = o.w + d.hx * dx * fromC, h = o.h + d.hy * dy * fromC;
      const minH = o.kind === "shape" && o.shape === "line" ? 0 : 2;
      if (d.hx !== 0 && d.hy !== 0 && d.keep !== ev.shiftKey) {   // มุม: ล็อกสัดส่วนตามปุ่ม · Shift ค้าง = สลับ
        const s = Math.max(w / o.w, h / Math.max(o.h, 0.01));
        w = o.w * s; h = o.h * s;
      }
      w = Math.max(2, w); h = Math.max(minH, h);
      const p: Partial<CardEl> = ev.altKey
        ? { w: r2d(w), h: r2d(h), x: r2d(d.hx ? o.x + (o.w - w) / 2 : o.x), y: r2d(d.hy ? o.y + (o.h - h) / 2 : o.y) }
        : { w: r2d(w), h: r2d(h), x: r2d(d.hx === -1 ? o.x + (o.w - w) : o.x), y: r2d(d.hy === -1 ? o.y + (o.h - h) : o.y) };
      if (o.kind === "text" && o.style && d.hx !== 0 && d.hy !== 0) p.style = { ...o.style, size: r2d(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, o.style.size * (w / o.w)))) };
      set(p);
    } else if (d.mode === "quad") {
      const o = d.o;
      const loc = toElLocalDelta(o, (ev.clientX - d.sx) / k, (ev.clientY - d.sy) / k);
      const q = [...(o.quad ?? [0, 0, 0, 0, 0, 0, 0, 0])];
      q[d.i * 2] = r2d(q[d.i * 2] + loc.x); q[d.i * 2 + 1] = r2d(q[d.i * 2 + 1] + loc.y);
      set({ quad: cleanQuad(q) });
    } else {
      let a = (Math.atan2(ev.clientY - d.cy, ev.clientX - d.cx) * 180) / Math.PI + 90;
      if (a > 180) a -= 360;
      const step = ev.shiftKey ? 15 : 0;
      if (step) a = Math.round(a / step) * step;
      else for (const snapA of [-180, -90, 0, 90, 180]) if (Math.abs(a - snapA) < 4) a = snapA;
      set({ rot: Math.round(a) });
    }
  };
  const onUp = (ev?: RPointerEvent) => {
    const gd = drag.current?.mode === "guide" ? drag.current : null;
    if (gd && ev) {
      // ปล่อยเส้นไกด์บนไม้บรรทัด/นอกการ์ด = ลบเส้นนั้น
      const p = toMm(ev.clientX, ev.clientY);
      const cur = docRef.current;
      const out = gd.axis === "v" ? p.x < 0 || p.x > cur.w : p.y < 0 || p.y > cur.h;
      if (out) {
        const g = cur.rulerGuides ?? { v: [], h: [] };
        const next = { ...g, [gd.axis]: g[gd.axis].filter((_, j) => j !== gd.idx) };
        onChange({ ...cur, rulerGuides: next.v.length || next.h.length ? next : null });
      }
    }
    if (drag.current && startDoc.current && startDoc.current !== docRef.current) {
      past.current = [...past.current.slice(-79), startDoc.current]; future.current = []; lastKey.current = null; force((x) => x + 1);
    }
    drag.current = null; startDoc.current = null; setGuides({ v: [], h: [] });
  };

  // ── แป้นพิมพ์ (เฉพาะตอนโฟกัสอยู่ในตัวออกแบบ และไม่ได้พิมพ์ในช่อง) ──
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement;
      if (ev.defaultPrevented) return;   // แผงชั้นจัดการไปแล้ว (Delete / Ctrl+G ในแผง)
      if (!root.contains(target) || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
      const key = shortcutKey(ev);
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && key === "z") { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
      if (mod && key === "y") { ev.preventDefault(); redo(); return; }
      if (layers.hotkey(ev)) { ev.preventDefault(); return; }   // Ctrl+G จัดกลุ่ม · Ctrl+Shift+G แยกกลุ่ม (เจ้าของเลือกข้อ 4)
      // ── คีย์ลัดแบบ Photoshop (ข้อ 20 · เจ้าของเลือก 2026-12-14: Ctrl+D = ยกเลิกเลือก · สำเนา = Ctrl+J) ──
      if (ev.code === "Slash" && ev.shiftKey && !mod) { ev.preventDefault(); setHelpOpen((v) => !v); return; }
      if (ev.key === "Tab" && !mod && !ev.altKey && !/^(BUTTON|A)$/.test(target.tagName)) { ev.preventDefault(); setPanelHidden((v) => !v); return; }
      if (!mod && !ev.altKey && key === "v") { ws.setHand(false); setDistortId(null); return; }
      if (mod && key === "a") { ev.preventDefault(); const all = docRef.current.els.filter((e) => !e.hidden).map((e) => e.id); if (all.length) selectIds(all, all[all.length - 1]); return; }
      if (mod && key === "d") { ev.preventDefault(); setDistortId(null); setSel(null); return; }
      if (mod && key === "h") { ev.preventDefault(); setShowRulers(!showRulers); return; }
      const ids = selIdsRef.current;
      const els = docRef.current.els.filter((e) => ids.includes(e.id));
      if (!els.length) return;
      if (mod && key === "j") { ev.preventDefault(); duplicateMany(ids); return; }
      if (mod && (ev.code === "BracketRight" || ev.code === "BracketLeft") && sel) {
        ev.preventDefault();
        const up = ev.code === "BracketRight";
        move(sel, ev.shiftKey ? (up ? "top" : "bottom") : (up ? "up" : "down"));
        return;
      }
      if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); layers.remove(ids); return; }   // ลบหลายชิ้น = แจ้งผลมีปุ่มย้อนกลับ
      if (ev.key === "Escape") { if (distortId) setDistortId(null); else setSel(null); return; }
      const step = ev.shiftKey ? 5 : 0.5;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const free = els.filter((e) => !e.locked);
      if (arrows[ev.key] && free.length) {
        ev.preventDefault();
        const [dx, dy] = arrows[ev.key];
        if (free.length === 1) { patchEl(free[0].id, { x: r2d(free[0].x + dx), y: r2d(free[0].y + dy) }, "nudge"); return; }
        const set = new Set(free.map((e) => e.id));
        commit({ ...docRef.current, els: docRef.current.els.map((e) => (set.has(e.id) ? { ...e, x: r2d(e.x + dx), y: r2d(e.y + dy) } : e)) }, "nudge:many");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── รูป: อัปโหลด / คลังรูป ──
  const ratioOf = (url: string) => new Promise<number>((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth / Math.max(1, im.naturalHeight)); im.onerror = () => res(1); im.src = url; });
  /** at = จุดที่ปล่อยรูปบนการ์ด (มม.) → วางกลางรูปตรงจุดนั้น (ไม่ล้นการ์ด) */
  const placeImage = async (key: string, vec?: string | null, at?: { x: number; y: number }) => {
    if (uploadTarget.current === "bg") { commit({ ...docRef.current, bg: { ...docRef.current.bg, image: `r2:${key}` } }); return; }
    const ratio = await ratioOf(r2ImageUrl(key) ?? "");
    const d = docRef.current;
    let el = newImageEl(d, `r2:${key}`, ratio);
    if (at) el = { ...el, x: r2d(Math.min(Math.max(at.x - el.w / 2, 0), Math.max(0, d.w - el.w))), y: r2d(Math.min(Math.max(at.y - el.h / 2, 0), Math.max(0, d.h - el.h))) };
    addEl(vec ? { ...el, vec } : el);   // 🎨 ชิ้นเวกเตอร์ = เปลี่ยนสีบนการ์ดได้
  };
  /** 🖼 เลเยอร์จาก .psd → วางตามตำแหน่งเดิม (ย่อทั้งแผ่นให้พอดีการ์ด) + พื้นการ์ด · ย้อนได้ทีเดียวทั้งชุด */
  const placeLayout = (assets: AssetRow[], layout: PsdLayout) => {
    const d = docRef.current;
    const keyOf = new Map(assets.map((a) => [a.id, a.r2_key]));
    const room = Math.max(0, CARD_MAX_ELS - d.els.length);
    const pos = layoutToCard(layout, d.w, d.h).filter((p) => keyOf.get(p.assetId));
    const els: CardEl[] = pos.slice(0, room).map((p) => ({ ...newImageEl(d, `r2:${keyOf.get(p.assetId)}`), x: p.x, y: p.y, w: p.w, h: p.h }));
    const bgKey = layout.bgAssetId ? keyOf.get(layout.bgAssetId) : null;
    commit({ ...d, ...(bgKey ? { bg: { ...d.bg, image: `r2:${bgKey}`, fit: "cover" as const } } : {}), els: [...d.els, ...els] });
    if (els.length) setSel(els[els.length - 1].id);
    if (pos.length > room) toast.error(t(`การ์ดใส่ได้ ${CARD_MAX_ELS} ชิ้น — วางได้ ${room} จาก ${pos.length} ชิ้น (ที่เหลืออยู่ในคลังแล้ว)`, `A card holds up to ${CARD_MAX_ELS} elements — placed ${room} of ${pos.length} (the rest are already in the library)`));
    else toast.success(t(`วาง ${els.length} เลเยอร์ตามตำแหน่งเดิม${bgKey ? " + ตั้งพื้นการ์ด" : ""} · กดย้อนเพื่อเอาออกทั้งชุด`, `Placed ${els.length} layers in their original positions${bgKey ? " + set the card background" : ""} · press Undo to remove them all`));
  };
  /** กรอบรูปเท่าสัดส่วนรูปจริง ไม่เกินการ์ด ศูนย์กลางเดิม (ดันเข้าในการ์ด) — ย้อนได้ด้วย ย้อน/Ctrl+Z */
  const fitSelectedImage = async (e: CardEl) => {
    const url = resolveSrc(e.src, r2Url); if (!url) return;
    const d = docRef.current, { w, h } = fitImageBox(d, await ratioOf(url));
    const cx = Math.min(Math.max(e.x + e.w / 2, w / 2), d.w - w / 2), cy = Math.min(Math.max(e.y + e.h / 2, h / 2), d.h - h / 2);
    patchEl(e.id, { w, h, x: r2d(cx - w / 2), y: r2d(cy - h / 2) });
  };
  /** รูปพื้นการ์ด (อัปไฟล์เดียว) — รูปที่จะเป็นชิ้นไปทางหน้า "ตรวจก่อนวาง" (startLayerDrop) */
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { toast.error(t("ใช้รูป PNG / JPG / WEBP", "Use a PNG / JPG / WEBP image")); return; }
    const d = await rz.resolve();
    if (!d) { if (fileRef.current) fileRef.current.value = ""; return; }
    setUploading(true);
    try {
      // ย่อตามกฎ (ค่าเริ่ม ด้านยาว ≤1,800px + WebP ใส) · เลือก "ต้นฉบับ" = เก็บตัวเต็ม แต่ไม่เกินเพดานทางส่ง ~4 MB
      const out = d.kind === "original" ? (await fitOriginal(f)).file : (await resizeAndCap(f, d, "long")).file;
      if (out.size > ORIGINAL_PROXY_MAX_BYTES) throw new Error(t("รูปใหญ่เกิน 4 MB แม้ลดแล้ว — ลองรูปที่เล็กลง", "Image is still over 4 MB after reducing — try a smaller one"));
      const r = await uploadCardFile(out, uploadFolder);
      await placeImage(r.key);
      setDropResult(await resizeResult(f, out)); setDropResultCount(1);
      if (out !== f) toast.success(t(`ย่อรูป ${formatKb(f.size / 1024)} → ${formatKb(out.size / 1024)}`, `Image reduced ${formatKb(f.size / 1024)} → ${formatKb(out.size / 1024)}`));
      // ต้นฉบับไฟล์เต็มไปเก็บ Drive แบบเบื้องหลัง (เฉพาะเมื่อไฟล์ในระบบถูกย่อ) — ส่งไม่ผ่านก็ยังใช้รูปย่อได้ กดส่งใหม่ที่กล่องมุมจอ
      if (out !== f && r.assetId && keepsOriginalOnDrive(rz.rule)) queueOriginalsToDrive([{ spot: "gift_card", file: f, assetIds: [r.assetId] }], () => setRecentTick((x) => x + 1));
    } catch (e) { toast.error((e as Error).message || t("อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Image upload failed. Please try again.")); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  /** 📥 รูปที่ลาก/วาง (Ctrl+V)/เลือกไฟล์ → หน้า "ตรวจก่อนวาง" (ตัดขอบใส · แยกชิ้น · พื้นการ์ด · ตำแหน่งเดิม) — รอบ 2 (2026-12-14) */
  const [layerDrop, setLayerDrop] = useState<{ files: File[]; at: { x: number; y: number } | null } | null>(null);
  const [recentTick, setRecentTick] = useState(0);
  const [dropResult, setDropResult] = useState<ResizeResult | null>(null);   // ผลการย่อล่าสุด โชว์ใต้กล่องโยนรูป
  const [dropResultCount, setDropResultCount] = useState(1);
  const startLayerDrop = (files: File[], point?: { x: number; y: number }) => {
    if (uploadDisabled) { toast.error(uploadDeniedMessage ?? t("ไม่มีสิทธิ์อัปโหลดไฟล์", "You don't have permission to upload files")); return; }
    const imgs = files.filter(isLayerImage);
    if (!imgs.length) { toast.error(t("ใช้ได้เฉพาะไฟล์รูป PNG / JPG / WEBP", "Only PNG / JPG / WEBP image files")); return; }
    const MAX_DROP = 10;
    if (imgs.length > MAX_DROP) toast.warning(t(`ครั้งละไม่เกิน ${MAX_DROP} รูป — ใช้ ${MAX_DROP} รูปแรก`, `Up to ${MAX_DROP} images at a time — using the first ${MAX_DROP}`));
    let at: { x: number; y: number } | null = null;
    const r = stageRef.current?.getBoundingClientRect();
    if (point && r && point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom) at = toMm(point.x, point.y);
    setLayerDrop({ files: imgs.slice(0, MAX_DROP), at });
  };
  const drop = useFileDrop((files, key, info) => startLayerDrop(files, key === "card" ? info?.point : undefined), {
    accept: "image/", onReject: () => toast.error(t("ใช้ได้เฉพาะไฟล์รูป PNG / JPG / WEBP", "Only PNG / JPG / WEBP image files")),
  });
  const dropOver = drop.over === "card";
  /** วางผลจากหน้า "ตรวจก่อนวาง" — ทีเดียวทั้งชุด (Ctrl+Z ครั้งเดียว หรือปุ่มย้อนกลับในแจ้งผล = เอาออกทั้งชุด) */
  const placeDropped = (res: LayerDropResult) => {
    setLayerDrop(null);
    const d = docRef.current;
    const room = Math.max(0, CARD_MAX_ELS - d.els.length);
    const els: CardEl[] = res.items.slice(0, room).map((it) => ({ ...newImageEl(d, `r2:${it.key}`), x: it.x, y: it.y, w: it.w, h: it.h }));
    const bgSrc = res.bgKey ? `r2:${res.bgKey}` : null;
    const prevBg = d.bg;
    commit({ ...d, ...(bgSrc ? { bg: { ...d.bg, image: bgSrc, fit: "cover" as const } } : {}), els: [...d.els, ...els] });
    if (els.length) { setSel(els[els.length - 1].id); setTab("edit"); }
    setRecentTick((x) => x + 1);
    if (res.originals.length) queueOriginalsToDrive(res.originals, () => setRecentTick((x) => x + 1));
    const ids = new Set(els.map((e) => e.id));
    if (res.sizes?.name) { setDropResult({ name: res.sizes.name, fromPx: res.sizes.fromPx ?? null, toPx: res.sizes.toPx ?? null, fromBytes: res.sizes.before * 1024, toBytes: res.sizes.after * 1024 }); setDropResultCount(res.sizes.count ?? 1); }
    const sz = res.sizes && res.sizes.after < res.sizes.before ? res.sizes : null;
    const szTh = sz ? tr(` · ย่อ ${formatKb(sz.before)} → ${formatKb(sz.after)}`, ` · reduced ${formatKb(sz.before)} → ${formatKb(sz.after)}`) : "", szEn = sz ? ` · reduced ${formatKb(sz.before)} → ${formatKb(sz.after)}` : "";
    toast.undo(t(`วาง ${els.length} ชิ้น${bgSrc ? " + ตั้งพื้นการ์ด" : ""}แล้ว${szTh}`, `Placed ${els.length} piece${els.length === 1 ? "" : "s"}${bgSrc ? " + set the background" : ""}${szEn}`), () => {
      const cur = docRef.current;
      commit({ ...cur, bg: bgSrc && cur.bg.image === bgSrc ? prevBg : cur.bg, els: cur.els.filter((e) => !ids.has(e.id)) });
      setSel(null);
    }, { label: t("ย้อนกลับ", "Undo") });
  };
  /** 🎨 แผงแต่งรูป (ของกลาง components/photo-fx-panel) — ต้นฉบับกดค้าง · ทั้งชุด · ยางลบ */
  const [plainId, setPlainId] = useState<string | null>(null);
  const [erasing, setErasing] = useState<string | null>(null);
  /** มาสก์ชิ้นปรับที่กำลังแก้ (รอบ 4) */
  const [masking, setMasking] = useState<{ el: string; piece: string } | null>(null);
  const applyLookToAll = (from: CardEl, look: PhotoLook | undefined) => {
    const d = docRef.current;
    const targets = d.els.filter((e) => e.kind === from.kind && e.id !== from.id && !e.locked);
    if (!targets.length) { toast.info(t("ไม่มีชิ้นอื่นแบบเดียวกันบนการ์ด", "No other pieces of the same kind on the card")); return; }
    const ids = new Set(targets.map((e) => e.id));
    commit({ ...d, els: d.els.map((e) => (ids.has(e.id) ? { ...e, look: look || e.look?.erase ? { ...lookForCopy(look), ...(e.look?.erase ? { erase: e.look.erase } : {}) } : undefined } : e)) });
    toast.undo(t(`ใช้การแต่งกับอีก ${targets.length} ชิ้นแล้ว`, `Applied to ${targets.length} more piece${targets.length === 1 ? "" : "s"}`), () => {
      const prev = new Map(targets.map((e) => [e.id, e.look]));
      commit({ ...docRef.current, els: docRef.current.els.map((e) => (prev.has(e.id) ? { ...e, look: prev.get(e.id) } : e)) });
    }, { label: t("ย้อนกลับ", "Undo") });
  };
  const resetErase = (e: CardEl) => {
    const er = e.look?.erase; if (!er) return;
    const { erase: _x, ...rest } = e.look!; void _x;
    patchEl(e.id, { src: er.orig, look: Object.keys(rest).length ? rest : undefined });
    toast.undo(t("คืนรูปต้นฉบับแล้ว", "Original image restored"), () => patchEl(e.id, { src: e.src, look: e.look }), { label: t("ย้อนกลับ", "Undo") });
  };
  const erasingEl = erasing ? doc.els.find((e) => e.id === erasing && e.kind === "image") ?? null : null;
  const saveErase = async (el: CardEl, r: { image: Blob; mask: Blob }) => {
    const orig = el.look?.erase?.orig ?? el.src!;
    const [img, mask] = await Promise.all([uploadPng(r.image, "erased.png", uploadFolder), uploadPng(r.mask, "erase-mask.png", uploadFolder)]);
    patchEl(el.id, { src: `r2:${img}`, look: { ...el.look, erase: { orig, mask: `r2:${mask}` } } });
    setErasing(null);
    toast.success(t("ลบแล้ว — กด \"คืนรูปต้นฉบับ\" ได้ทุกเมื่อ", "Erased — press \"Restore original\" anytime"));
  };
  const maskingEl = masking ? doc.els.find((e) => e.id === masking.el && (e.kind === "image" || e.kind === "adjust")) ?? null : null;
  // ชั้นปรับ: รูปอ้างอิง = ภาพการ์ดส่วนที่อยู่ใต้ชั้นนี้ (ย่อเล็ก · ทำใหม่เมื่อการ์ดเปลี่ยน หน่วง 400ms) — ใช้ทั้งตัวอย่างพรีเซ็ตและวาดมาสก์
  const [adjSnap, setAdjSnap] = useState<{ id: string; url: string } | null>(null);
  const adjId = selected?.kind === "adjust" ? selected.id : maskingEl?.kind === "adjust" ? maskingEl.id : null;
  useEffect(() => {
    if (!adjId) return;
    const d = docRef.current;
    const i = d.els.findIndex((e) => e.id === adjId);
    if (i < 0) return;
    const under: CardDoc = { ...d, fold: null, inside: null, els: d.els.slice(0, i) };
    let off = false, url: string | null = null;
    const tm = setTimeout(() => {
      void import("@/lib/gift-card-png").then((m) => m.cardToPngBlob(under, 4)).then((b) => {
        if (off) return;
        url = URL.createObjectURL(b);
        setAdjSnap((p) => { if (p) URL.revokeObjectURL(p.url); return { id: adjId, url: url! }; });
      }, () => { /* ไม่มีรูปอ้างอิง = ตัวอย่างว่าง */ });
    }, 400);
    return () => { off = true; clearTimeout(tm); };
  }, [adjId, doc.els, doc.bg]);
  const adjSnapUrl = adjSnap && adjSnap.id === adjId ? adjSnap.url : null;
  const maskingPiece = maskingEl?.look?.pieces?.find((pc) => pc.id === masking!.piece) ?? null;
  const openPieceMask = (el: CardEl, pc: FxPiece) => {
    if (uploadDisabled) { toast.error(uploadDeniedMessage ?? t("ไม่มีสิทธิ์อัปโหลดไฟล์", "You don't have permission to upload files")); return; }
    setMasking({ el: el.id, piece: pc.id });
  };
  const savePieceMask = async (el: CardEl, pieceId: string, r: { mask: Blob }) => {
    const key = await uploadPng(r.mask, "fx-mask.png", uploadFolder);
    const cur = docRef.current.els.find((e) => e.id === el.id);
    if (!cur?.look?.pieces) return;
    patchEl(el.id, { look: { ...cur.look, pieces: cur.look.pieces.map((pc) => (pc.id === pieceId ? { ...pc, mask: { ...pc.mask, src: `r2:${key}` } } : pc)) } });
    setMasking(null);
    toast.success(t("ใส่มาสก์แล้ว — ชิ้นปรับนี้ทำงานเฉพาะส่วนสีขาว", "Mask saved — this layer now only affects the white areas"));
  };
  const pickUpload = (target: "el" | "bg") => {
    if (uploadDisabled) { toast.error(uploadDeniedMessage ?? t("ไม่มีสิทธิ์อัปโหลดไฟล์", "You don't have permission to upload files")); return; }
    uploadTarget.current = target; fileRef.current?.click();
  };

  // ── ส่วนหน้าจอ ──
  const sizeKey = CARD_SIZES.find((s) => s.w === doc.w && s.h === doc.h)?.key ?? "custom";
  /** ให้หน้าที่ใช้ตัวออกแบบใส่/แก้ชิ้นได้ (ปุ่มเพิ่ม · คำสั่งพิเศษของชิ้น) */
  const addApi = (): CardDesignerAddApi => ({ doc, add: (els) => {
    const room = CARD_MAX_ELS - docRef.current.els.length;
    if (room <= 0) { toast.error(t(`ใส่ได้สูงสุด ${CARD_MAX_ELS} ชิ้น`, `Up to ${CARD_MAX_ELS} elements`)); return; }
    const list = els.slice(0, room);
    commit({ ...docRef.current, els: [...docRef.current.els, ...list] });
    if (list.length) { setSel(list[list.length - 1].id); setTab("edit"); }
  }, commit: (next) => commit(next) });
  const addPanel = (
    <div className="space-y-3">
      {addSlot?.(addApi())}
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" className={btn()} onClick={() => { const el = newTextEl(docRef.current); addEl(el); setTimeout(() => startEditNew(el), 0); }}><Icon value="i:typography" /> {t("ข้อความ", "Text")}</button>
        <button type="button" className={btn()} disabled={uploading} onClick={() => pickUpload("el")}><Icon value="i:upload" /> {uploading ? t("กำลังอัป…", "Uploading…") : t("รูป PNG", "PNG image")}</button>
        <button type="button" className={btn()} onClick={() => { uploadTarget.current = "el"; setPicker("el"); }}><Icon value="i:photo" /> {t("คลังรูป", "Image library")}</button>
        <Popover panelClassName="w-48 p-1" trigger={(toggle, open) => <button type="button" className={btn(open)} onClick={toggle}><Icon value="i:square" /> {t("รูปทรง", "Shapes")}</button>}>
          {(close) => <div className="flex flex-col">{([["rect", t("สี่เหลี่ยม", "Rectangle"), "i:square"], ["ellipse", t("วงกลม/วงรี", "Circle/ellipse"), "i:circle"], ["line", t("เส้นตรง", "Line"), "i:line"]] as [CardShape, string, string][]).map(([s, l, ic]) => (
            <button key={s} type="button" onClick={() => { addEl(newShapeEl(docRef.current, s)); close(); }} className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-slate-50"><Icon value={ic} /> {l}</button>))}</div>}
        </Popover>
      </div>
      {/* สติ๊กเกอร์ในตัวเอาออกจากแผงเพิ่ม (เจ้าของสั่ง 2026-12-14 "ไม่ได้ใช้") — ชิ้นสติ๊กเกอร์เดิมบนการ์ดยังแสดง/พิมพ์ได้ตามเดิม */}
      {!plain && <button type="button" onClick={addMessageSlot} title={t("วางช่องที่ระบบจะเอาหมายเหตุออเดอร์ของลูกค้ามาใส่ให้เอง (การ์ดละ 1 ช่อง)", "Place the box the system fills with the customer's order note (1 per card)")}
        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-amber-400 bg-amber-50 text-[12px] font-medium text-amber-800 hover:bg-amber-100">
        <Icon value="i:message-circle" /> {t("+ ช่องข้อความลูกค้า", "+ Customer message box")}
      </button>}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-slate-500">{t("พื้นการ์ด", "Card background")}</div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ColorInput value={doc.bg.color} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && commit({ ...docRef.current, bg: { ...docRef.current.bg, color: v.toLowerCase() } }, "bg")} allowText={false} />
          {["#fffdf8", "#ffffff", "#fff4f1", "#fdecef", "#eef6ee", "#1f2a44", "#2c2c2a"].map((c) => (
            <button key={c} type="button" aria-label={c} onClick={() => commit({ ...docRef.current, bg: { ...docRef.current.bg, color: c } })} className={`h-6 w-6 rounded-full border ${doc.bg.color === c ? "ring-2 ring-violet-400 ring-offset-1" : "border-slate-200"}`} style={{ background: c }} />))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn()} disabled={uploading} onClick={() => pickUpload("bg")}><Icon value="i:upload" /> {uploading ? t("กำลังอัป…", "Uploading…") : t("รูปพื้น", "Background image")}</button>
          <button type="button" className={btn()} onClick={() => { uploadTarget.current = "bg"; setPicker("bg"); }}><Icon value="i:photo" /> {t("จากคลัง", "From library")}</button>
          {doc.bg.image && <>
            <button type="button" className={btn()} onClick={() => commit({ ...docRef.current, bg: { ...docRef.current.bg, fit: docRef.current.bg.fit === "cover" ? "contain" : "cover" } })}>{doc.bg.fit === "cover" ? t("เต็มการ์ด", "Fill card") : t("พอดีรูป", "Fit image")}</button>
            <button type="button" className={btn()} onClick={() => commit({ ...docRef.current, bg: { ...docRef.current.bg, image: null } })}><Icon value="i:x" /> {t("เอารูปพื้นออก", "Remove background image")}</button>
          </>}
        </div>
      </div>
      {lockSize ? <p className="text-[11px] text-slate-500">{sizeNote ?? t(`ขนาด: กระดาษ A5 พับครึ่ง (${doc.w} × ${doc.h} มม.) · เปลี่ยนแนวพับได้ที่แถบด้านบน`, `Size: A5 paper folded in half (${doc.w} × ${doc.h} mm) · change the fold direction in the bar above`)}</p> : <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-slate-500">{t("ขนาดการ์ด", "Card size")}</div>
        <select value={sizeKey} onChange={(e) => { const s = CARD_SIZES.find((x) => x.key === e.target.value); if (s) commit(resizeDoc(docRef.current, s.w, s.h)); }} className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12px]">
          {CARD_SIZES.map((s) => <option key={s.key} value={s.key}>{t(s.label, SIZE_LABEL_EN[s.key] ?? s.label)}</option>)}
          <option value="custom">{t(`กำหนดเอง (${doc.w} × ${doc.h} มม.)`, `Custom (${doc.w} × ${doc.h} mm)`)}</option>
        </select>
        <div className="flex items-center gap-1.5 text-[12px] text-slate-600">
          <NumField label={t("กว้าง", "Width")} value={doc.w} min={CARD_MIN_MM} max={CARD_MAX_MM} onChange={(v) => commit(resizeDoc(docRef.current, v, docRef.current.h))} /> ×
          <NumField label={t("สูง", "Height")} value={doc.h} min={CARD_MIN_MM} max={CARD_MAX_MM} onChange={(v) => commit(resizeDoc(docRef.current, docRef.current.w, v))} /> {t("มม.", "mm")}
        </div>
      </div>}
    </div>
  );

  const imgPanel = (
    <div className="space-y-3">
      {/* กล่องโยนรูปกลาง (ImageDropBox) — ปุ่มขนาดรูปรอบนี้อยู่ในกล่อง · ผลการย่อขึ้นใต้กล่อง */}
      <ImageDropBox rz={rz} busy={uploading} disabled={uploadDisabled} onFiles={(files) => startLayerDrop(files)}
        title={t("ลากรูป PNG มาวาง · หลายไฟล์ได้", "Drag PNG images here · several at once")}
        hint={t("หรือชี้ที่นี่แล้วกด Ctrl+V · เลเยอร์จาก AI วางตามตำแหน่งเดิม · แผ่นรวมชิ้นแยกให้ได้", "or point here and press Ctrl+V · AI layers keep their positions · sheets of pieces can be split")}
        onReject={() => toast.error(t("ใช้ได้เฉพาะไฟล์รูป PNG / JPG / WEBP", "Only PNG / JPG / WEBP image files"))}
        result={dropResult} resultCount={dropResultCount} />
      <div>
        <div className="mb-1 text-[11px] font-medium text-slate-500">{t("รูปที่เคยโยน · กดเพื่อใส่การ์ด", "Images added before · click to add to the card")}</div>
        <RecentCardImages folder={uploadFolder} reload={recentTick} onPick={(key) => { uploadTarget.current = "el"; void placeImage(key); }} />
      </div>
      <p className="text-[11px] text-slate-400">{uploadFolder === "gift-cards" ? t("เก็บที่คลังรูป › รูปตกแต่งเว็บ › รูปการ์ด", "Saved in the image library › Website decor › Card images") : t("เก็บที่คลังรูปกลาง", "Saved in the central image library")}</p>
    </div>
  );

  const editPanel = !selected ? (
    <p className="rounded-lg bg-slate-50 p-3 text-[12px] text-slate-500">{t("กดชิ้นบนการ์ดเพื่อแก้ · ดับเบิลคลิกข้อความเพื่อพิมพ์บนการ์ด · ลากเพื่อย้าย · ลากจุดมุมเพื่อย่อ/ขยาย · ลากจุดกลมด้านบนเพื่อหมุน", "Click an element on the card to edit it · double-click text to type on the card · drag to move · drag a corner handle to resize · drag the round handle on top to rotate")}</p>
  ) : (
    <div className="space-y-3">
      {selIds.length > 1 && (
        <div className="space-y-1.5 rounded-lg border border-violet-200 bg-violet-50 p-2 text-[12px]">
          <div className="flex items-center gap-1.5 text-violet-800">
            <Icon value="i:stack-2" />
            <span className="font-medium">{t(`เลือกอยู่ ${selIds.length} ชิ้น`, `${selIds.length} pieces selected`)}</span>
            <button type="button" className="ml-auto text-[11px] text-violet-600 underline" onClick={() => setSel(selected.id)}>{t("เลือกชิ้นนี้ชิ้นเดียว", "Select only this one")}</button>
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btn()} onClick={() => layers.group(selIds)} title={t("จัดกลุ่ม (Ctrl+G)", "Group (Ctrl+G)")}><Icon value="i:folder-plus" /> {t("จัดกลุ่ม", "Group")}</button>
            {doc.els.some((e) => selIds.includes(e.id) && e.group) && <button type="button" className={btn()} onClick={() => layers.ungroup(selIds)} title={t("แยกกลุ่ม (Ctrl+Shift+G)", "Ungroup (Ctrl+Shift+G)")}><Icon value="i:folder-open" /> {t("แยกกลุ่ม", "Ungroup")}</button>}
            <button type="button" className={btn()} onClick={() => duplicateMany(selIds)}><Icon value="i:copy" /> {t("สำเนาทั้งหมด", "Duplicate all")}</button>
            <button type="button" className={`${btn()} text-rose-600`} onClick={() => layers.remove(selIds)}><Icon value="i:trash" /> {t("ลบทั้งหมด", "Delete all")}</button>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            <span className="text-violet-700">{t("จัดแนวเทียบ", "Align to")}</span>
            <button type="button" className={btn(alignRel === "sel")} aria-pressed={alignRel === "sel"} onClick={() => setAlignRel("sel")}>{t("กลุ่มที่เลือก", "Selection")}</button>
            <button type="button" className={btn(alignRel === "card")} aria-pressed={alignRel === "card"} onClick={() => setAlignRel("card")}>{t("ทั้งการ์ด", "Card")}</button>
          </div>
          <AlignBar count={selIds.length} onAlign={(m) => alignSel(m, alignRel === "card")} t={t} />
          <p className="text-[11px] text-violet-700">{t("ลากชิ้นใดก็ได้บนการ์ด = ย้ายไปด้วยกัน · ลูกศร = ขยับทั้งชุด · ช่องด้านล่างแต่งเฉพาะชิ้นที่กดล่าสุด", "Drag any piece on the card to move them together · arrow keys move the set · the fields below edit only the last piece you clicked")}</p>
        </div>
      )}
      {selected.kind === "text" && selected.style && <>
        <textarea value={selected.text ?? ""} rows={3} maxLength={600} onChange={(e) => patchEl(selected.id, { text: e.target.value }, "text")} placeholder={t("พิมพ์ข้อความ…", "Type text…")}
          className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm" style={{ fontFamily: fontStack(selected.style.font) }} />
        {!plain && <div className="space-y-1 text-[12px]">
          <span className="text-slate-500">{t("ชิ้นข้อความนี้คือ", "This text element is")}</span>
          <div className="flex flex-wrap gap-1">
            {([null, "message", "to", "from"] as (CardRole | null)[]).map((role) => {
              const on = (selected.role ?? null) === role;
              return (
                <button key={role ?? "fixed"} type="button" onClick={() => {
                  // role ละ 1 ชิ้น — ชิ้นเดิมที่มี role นี้ถูกปลดออก
                  commit({ ...docRef.current, els: docRef.current.els.map((x) => (x.id === selected.id ? { ...x, role } : role && x.role === role ? { ...x, role: null } : x)) });
                }} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 ${on ? (role === "message" ? "border-amber-400 bg-amber-50 font-medium text-amber-800" : "border-violet-300 bg-violet-50 text-violet-800") : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                  {role === "message" && <Icon value="i:message" />}{role ? t(ROLE_LABEL[role], ROLE_LABEL_EN[role]) : t("ข้อความตายตัว", "Fixed text")}
                </button>
              );
            })}
          </div>
          {selected.role === "message" && <p className="text-[11px] text-amber-700">{t("ระบบเอาหมายเหตุออเดอร์มาใส่ช่องนี้ให้เอง · กรอบเส้นปะสีเหลืองเห็นแค่บนจอ ไม่ติดตอนพิมพ์", "The order note is filled in here automatically · the yellow dashed frame shows on screen only and is not printed")}</p>}
        </div>}
        <TextStyleControl
          value={{ font: selected.style.font, color: selected.style.color, bold: selected.style.bold, italic: selected.style.italic, underline: selected.style.underline, align: selected.style.align }}
          onChange={(v: TextStyle) => patchStyle({ font: v.font ?? selected.style!.font, color: v.color ?? selected.style!.color, bold: !!v.bold, italic: !!v.italic, underline: !!v.underline, align: v.align ?? "center" }, "style")}
          fonts={fontOpts}
          hide={{ size: true, strike: true, highlight: true, list: true }}
        />
        <Slider label={t("ขนาดตัวอักษร", "Font size")} unit={unit ? UL : "pt"} scale={ptScale} def={16} value={selected.style.size} min={FONT_SIZE_MIN} max={FONT_SIZE_MAX} step={0.5} onChange={(v) => patchStyle({ size: v }, "size")} />
        <Slider label={t("ระยะบรรทัด", "Line spacing")} def={1.4} value={selected.style.lineHeight} min={0.8} max={3} step={0.05} onChange={(v) => patchStyle({ lineHeight: v }, "lh")} />
        <Slider label={t("ระยะตัวอักษร", "Letter spacing")} unit={UL} scale={U} def={0} value={selected.style.letterSpacing} min={-2} max={10} step={0.1} onChange={(v) => patchStyle({ letterSpacing: v }, "ls")} />
        <div className="flex items-center gap-1 text-[12px]">
          <span className="mr-1 text-slate-500">{t("แนวตั้ง", "Vertical")}</span>
          {([["top", t("บน", "Top")], ["middle", t("กลาง", "Middle")], ["bottom", t("ล่าง", "Bottom")]] as const).map(([v, l]) => <button key={v} type="button" className={btn(selected.style!.valign === v)} onClick={() => patchStyle({ valign: v })}>{l}</button>)}
        </div>
      </>}
      {selected.kind === "image" && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn()} onClick={() => patchEl(selected.id, { fit: selected.fit === "cover" ? "contain" : "cover" })}>{selected.fit === "cover" ? t("ตัดให้เต็มกรอบ", "Crop to fill frame") : t("พอดีกรอบ", "Fit to frame")}</button>
          <button type="button" className={btn()} title={t("กรอบเท่าสัดส่วนรูปจริง ขนาดไม่เกินการ์ด วางกลางที่เดิม — ใช้ตอนกรอบล้นการ์ดหรือมุมจับย่อหลุดจอ", "Match the frame to the image's real proportions, no bigger than the card, centered where it was — use when the frame overflows the card or the resize handles are off screen")} onClick={() => void fitSelectedImage(selected)}>
            <Icon value="i:maximize" /> {t("พอดีการ์ด", "Fit to card")}
          </button>
          {selected.vec && <VectorColors vec={selected.vec} recolor={selected.recolor} onChange={(rc, key) => patchEl(selected.id, { recolor: rc }, key)} />}
        </div>
      )}
      {selected.kind === "image" && (
        <div className="rounded-lg border border-slate-200 p-2">
          <PhotoFxPanel targetId={selected.id} value={selected.look} onChange={(look, key) => patchEl(selected.id, { look }, key)}
            preview={{ src: resolveSrc(selected.src, r2Url), wMm: selected.w, hMm: selected.h }}
            opacity={selected.opacity} onOpacity={(v, key) => patchEl(selected.id, { opacity: v }, key)}
            flipX={!!selected.flipX} onFlipX={(v) => patchEl(selected.id, { flipX: v })}
            onUndo={undo} canUndo={past.current.length > 0}
            onCompare={(on) => setPlainId(on ? selected.id : null)}
            onApplyAll={(look) => applyLookToAll(selected, look)} applyAllLabel={t("ใช้การแต่งนี้กับรูปทุกชิ้นบนการ์ด", "Apply these effects to every image on the card")}
            erase={selected.vec ? undefined : { erased: !!selected.look?.erase, onOpen: () => (uploadDisabled ? toast.error(uploadDeniedMessage ?? t("ไม่มีสิทธิ์อัปโหลดไฟล์", "You don't have permission to upload files")) : setErasing(selected.id)), onReset: () => resetErase(selected) }}
            pieceMask={selected.vec ? undefined : { thumb: (src) => resolveSrc(src, r2Url), onEdit: (pc) => openPieceMask(selected, pc) }} />
        </div>
      )}
      {selected.kind === "adjust" && (
        <div className="space-y-2 rounded-lg border border-violet-200 p-2">
          <div className="flex items-start gap-1.5 rounded-md bg-violet-50 p-2 text-[11px] leading-snug text-violet-800">
            <Icon value="i:adjustments" className="mt-0.5 shrink-0" />
            <span>{selected.clip ? t("ชั้นปรับนี้แต่งเฉพาะชั้นที่อยู่ติดใต้ (ตัดตามชั้นล่าง)", "This adjustment only affects the layer directly below (clipped)")
              : selected.group ? t("ชั้นปรับนี้แต่งเฉพาะชิ้นในกลุ่มเดียวกันที่อยู่ใต้มัน", "This adjustment only affects pieces below it in the same group")
              : t("ชั้นปรับนี้แต่งทุกอย่างที่อยู่ใต้มัน รวมพื้นการ์ด · ลากในแผงชั้นเพื่อเลือกว่าจะให้โดนชิ้นไหน", "This adjustment affects everything below it, including the card background · drag it in the Layers panel to choose what it covers")}</span>
          </div>
          <button type="button" className={btn(!!selected.clip)} aria-pressed={!!selected.clip} onClick={() => layers.toggleClip([selected.id])} title="Ctrl+Alt+G">
            <Icon value="i:corner-down-right" /> {t("ตัดตามชั้นล่าง", "Clip to layer below")}
          </button>
          <PhotoFxPanel targetId={selected.id} value={selected.look} onChange={(look, key) => patchEl(selected.id, { look }, key)} prefScope="card-adjust"
            preview={{ src: adjSnapUrl, wMm: doc.w, hMm: doc.h }}
            onUndo={undo} canUndo={past.current.length > 0}
            onCompare={(on) => setPlainId(on ? selected.id : null)}
            pieceMask={{ thumb: (src) => resolveSrc(src, r2Url), onEdit: (pc) => openPieceMask(selected, pc) }} />
        </div>
      )}
      {selected.kind === "text" && selected.style && (
        <div className="rounded-lg border border-slate-200 p-2">
          {/* รอบ 4: ข้อความ + ช่องข้อความลูกค้า ใช้แผงเดียวกัน (ตัวอย่าง "Aa" ตามฟอนต์/สีของช่อง) · ไม่มียางลบ */}
          <PhotoFxPanel targetId={selected.id} value={selected.look} onChange={(look, key) => patchEl(selected.id, { look }, key)} prefScope="card-text"
            preview={{ text: { font: fontStack(selected.style.font), color: selected.style.color }, wMm: selected.w, hMm: selected.h }}
            opacity={selected.opacity} onOpacity={(v, key) => patchEl(selected.id, { opacity: v }, key)}
            onUndo={undo} canUndo={past.current.length > 0}
            onCompare={(on) => setPlainId(on ? selected.id : null)}
            onApplyAll={(look) => applyLookToAll(selected, look)} applyAllLabel={t("ใช้การแต่งนี้กับข้อความทุกช่องบนการ์ด", "Apply these effects to every text box on the card")} />
        </div>
      )}
      {selected.kind === "shape" && (
        <div className="space-y-2 text-[12px]">
          {selected.shape !== "line" && <div className="flex items-center gap-2"><span className="w-16 text-slate-500">{t("สีพื้น", "Fill")}</span><ColorInput value={selected.fill || "#ffffff"} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && patchEl(selected.id, { fill: v.toLowerCase() }, "fill")} allowText={false} />
            {selected.fill && <button type="button" className={btn()} onClick={() => patchEl(selected.id, { fill: "" })}>{t("ไม่มีสี", "No fill")}</button>}</div>}
          <div className="flex items-center gap-2"><span className="w-16 text-slate-500">{t("สีเส้น", "Stroke")}</span><ColorInput value={selected.stroke || "#000000"} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && patchEl(selected.id, { stroke: v.toLowerCase() }, "stroke")} allowText={false} />
            {selected.stroke && selected.shape !== "line" && <button type="button" className={btn()} onClick={() => patchEl(selected.id, { stroke: "" })}>{t("ไม่มีเส้น", "No stroke")}</button>}</div>
          <Slider label={t("ความหนาเส้น", "Stroke width")} unit={UL} scale={U} def={0.5} value={selected.strokeW ?? 0.5} min={0} max={10} step={0.1} onChange={(v) => patchEl(selected.id, { strokeW: v }, "sw")} />
          {selected.shape === "rect" && <Slider label={t("มุมมน", "Corner radius")} unit={UL} scale={U} def={0} value={selected.radius ?? 0} min={0} max={50} step={0.5} onChange={(v) => patchEl(selected.id, { radius: v }, "rad")} />}
        </div>
      )}
      {selected.kind !== "adjust" && <>
      <Slider label={t("ความทึบ", "Opacity")} unit="%" def={100} value={Math.round(selected.opacity * 100)} min={5} max={100} step={1} onChange={(v) => patchEl(selected.id, { opacity: v / 100 }, "op")} />
      {/* ตำแหน่ง / ขนาด แบบ Photoshop (รอบ 1 ข้อ 16) — คลิกช่องแล้วหมุนลูกกลิ้งได้ · Shift = ×10 */}
      <div className="space-y-1.5 rounded-lg border border-slate-200 p-2">
        <div className="grid grid-cols-[repeat(2,minmax(0,1fr))_auto_repeat(2,minmax(0,1fr))] items-end gap-1 text-[11px] text-slate-500 max-sm:grid-cols-[repeat(2,minmax(0,1fr))_auto]">
          <NumField label={`X (${UL})`} value={r2d(selected.x * U)} step={0.5 * U} min={-1000 * U} max={1000 * U} onChange={(v) => patchEl(selected.id, { x: r2d(v / U) }, "nx")} />
          <NumField label={`Y (${UL})`} value={r2d(selected.y * U)} step={0.5 * U} min={-1000 * U} max={1000 * U} onChange={(v) => patchEl(selected.id, { y: r2d(v / U) }, "ny")} />
          <span className="max-sm:hidden" />
          <NumField label={t(`กว้าง (${UL})`, `Width (${UL})`)} value={r2d(selected.w * U)} step={0.5 * U} min={U} max={1000 * U} onChange={(v) => setSize(selected, { w: v / U })} />
          <button type="button" onClick={() => setLockRatio(!lockRatio)} aria-pressed={lockRatio}
            title={lockRatio ? t("ล็อกสัดส่วนอยู่ — แก้กว้างแล้วสูงตามเอง · ลากมุม + Shift = ไม่ล็อกชั่วคราว", "Proportions locked — width and height change together · drag a corner + Shift = unlock for now") : t("ไม่ล็อกสัดส่วน · ลากมุม + Shift = ล็อกชั่วคราว", "Proportions unlocked · drag a corner + Shift = lock for now")}
            className={`mb-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md border ${lockRatio ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-400"}`}>
            <Icon value={"i:link"} />
          </button>
          <NumField label={t(`สูง (${UL})`, `Height (${UL})`)} value={r2d(selected.h * U)} step={0.5 * U} min={0} max={1000 * U} onChange={(v) => setSize(selected, { h: v / U })} />
        </div>
        <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-500">
          <NumField label={t("มุม (°)", "Angle (°)")} value={selected.rot} step={1} min={-180} max={180} def={0} onChange={(v) => patchEl(selected.id, { rot: Math.round(v * 10) / 10 }, "nrot")} />
          <NumField label={t("เอียงนอน (°)", "Skew H (°)")} value={selected.skewX ?? 0} step={1} min={-SKEW_MAX} max={SKEW_MAX} def={0} onChange={(v) => patchEl(selected.id, { skewX: v || undefined }, "skx")} />
          <NumField label={t("เอียงตั้ง (°)", "Skew V (°)")} value={selected.skewY ?? 0} step={1} min={-SKEW_MAX} max={SKEW_MAX} def={0} onChange={(v) => patchEl(selected.id, { skewY: v || undefined }, "sky")} />
        </div>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn(!!selected.flipX)} aria-pressed={!!selected.flipX} onClick={() => patchEl(selected.id, { flipX: !selected.flipX })}><Icon value="i:arrows-horizontal" /> {t("กลับซ้าย-ขวา", "Flip horizontal")}</button>
          <button type="button" className={btn(!!selected.look?.adj?.flipY)} aria-pressed={!!selected.look?.adj?.flipY} onClick={() => toggleFlipY(selected)}><Icon value="i:arrows-vertical" /> {t("กลับบน-ล่าง", "Flip vertical")}</button>
          <button type="button" className={btn(distortId === selected.id)} aria-pressed={distortId === selected.id} disabled={!!selected.locked}
            title={t("ลากจุดมุมทั้ง 4 บนการ์ดเพื่อบิดมุม (มุมมอง) · กดอีกครั้ง = เลิกโหมดบิด", "Drag the 4 corner dots on the card to distort the perspective · click again to leave distort mode")}
            onClick={() => setDistortId(distortId === selected.id ? null : selected.id)}><Icon value="i:perspective" /> {t("บิดมุม", "Distort")}</button>
          {(selected.quad || selected.skewX || selected.skewY) && <button type="button" className={btn()} onClick={() => patchEl(selected.id, { quad: undefined, skewX: undefined, skewY: undefined })}><Icon value="i:refresh" /> {t("ล้างเอียง/บิด", "Clear skew/distort")}</button>}
        </div>
        <AlignBar single onAlign={(m) => alignSel(m, true)} t={t} />
      </div>
      </>}
      <div className="flex flex-wrap gap-1">
        <button type="button" className={btn()} title={t("ขึ้นบนสุด", "Bring to front")} onClick={() => move(selected.id, "top")}><Icon value="i:stack-2" /> {t("หน้าสุด", "To front")}</button>
        <button type="button" className={btn()} title={t("ลงล่างสุด", "Send to back")} onClick={() => move(selected.id, "bottom")}>{t("หลังสุด", "To back")}</button>
        <button type="button" className={btn()} onClick={() => duplicate(selected.id)}><Icon value="i:copy" /> {t("สำเนา", "Duplicate")}</button>
        <button type="button" className={btn(!!selected.locked)} onClick={() => patchEl(selected.id, { locked: !selected.locked })}><Icon value={selected.locked ? "i:lock" : "i:lock-open"} /> {selected.locked ? t("ล็อกอยู่", "Locked") : t("ล็อก", "Lock")}</button>
        <button type="button" className={`${btn()} text-rose-600`} onClick={() => removeEl(selected.id)}><Icon value="i:trash" /> {t("ลบ", "Delete")}</button>
      </div>
    </div>
  );

  const layersPanel = (
    <LayersPanel<CardEl> items={doc.els} info={layerInfo} patch={layerPatch} actions={layers} clipLayers
      onFxToggle={toggleLayerFx} onFxMove={moveLayerFx} addAdjust={{ presets: adjustPresets, onAdd: addAdjustLayer }}
      onChange={(next) => commit({ ...docRef.current, els: next })}
      selected={selIds} onSelect={(ids) => selectIds(ids)} onHover={(ids) => setHoverIds(ids ?? [])}
      emptyText={t("ยังไม่มีชิ้นบนการ์ด", "No elements on the card yet")} />
  );

  /** เมนูคลิกขวา (PC) / กดค้าง (มือถือ) บนชิ้น — คำสั่งเดียวกับแผงชั้น/แถบลอย (ข้อ 20 ข้อเสนอ 1) */
  const elMenuItems = (e: CardEl): ContextMenuItem[] => {
    const cur = selIdsRef.current;
    const target = cur.includes(e.id) ? cur : [e.id];
    const all = docRef.current.els.filter((x) => target.includes(x.id));
    const hidden = all.every((x) => x.hidden), locked = all.every((x) => x.locked), grouped = all.some((x) => x.group);
    const items: ContextMenuItem[] = [
      { key: "dup", label: t("ทำสำเนา", "Duplicate"), icon: "i:copy", shortcut: "J", onSelect: () => duplicateMany(target) },
      { type: "divider", key: "d1" },
      { key: "up", label: t("ขึ้น 1 ชั้น", "Up one layer"), icon: "i:chevron-up", onSelect: () => move(e.id, "up") },
      { key: "down", label: t("ลง 1 ชั้น", "Down one layer"), icon: "i:chevron-down", onSelect: () => move(e.id, "down") },
      { key: "top", label: t("ไปบนสุด", "Bring to front"), icon: "i:chevron-up", onSelect: () => move(e.id, "top") },
      { key: "bottom", label: t("ไปล่างสุด", "Send to back"), icon: "i:chevron-down", onSelect: () => move(e.id, "bottom") },
      { type: "divider", key: "d2" },
    ];
    const special = target.length === 1 && !e.locked ? elAction?.(e) : null;
    if (special) items.unshift({ key: "special", label: special.label, icon: "i:edit", onSelect: () => special.run(addApi()) }, { type: "divider", key: "d0" });
    if (target.length >= 2) items.push({ key: "group", label: t("จัดกลุ่ม", "Group"), icon: "i:folder-plus", shortcut: "G", onSelect: () => layers.group(target) });
    if (grouped) items.push({ key: "ungroup", label: t("แยกกลุ่ม", "Ungroup"), icon: "i:folder-open", shortcut: "U", onSelect: () => layers.ungroup(target) });
    items.push({ key: "hide", label: hidden ? t("แสดง", "Show") : t("ซ่อน", "Hide"), icon: hidden ? "i:eye" : "i:eye-off", shortcut: "H", onSelect: () => layers.toggleFlag(target, "hidden") });
    items.push({ key: "lock", label: locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock"), icon: locked ? "i:lock-open" : "i:lock", shortcut: "L", onSelect: () => layers.toggleFlag(target, "locked") });
    items.push({ key: "del", label: target.length > 1 ? t(`ลบ ${target.length} ชิ้น`, `Delete ${target.length} pieces`) : t("ลบ", "Delete"), icon: "i:trash", danger: true, onSelect: () => layers.remove(target) });
    return items;
  };
  const elMenu = (e: CardEl) => ctx.bind(() => elMenuItems(e), { title: layerInfo(e).name || layerInfo(e).autoName });
  const shortcutRows = [
    ["V", t("เลือก/ย้าย (ออกจากมือจับ/โหมดบิด)", "Select / move (leave hand or distort)")],
    ["Ctrl + Z · Ctrl + Shift + Z · Ctrl + Y", t("ย้อน / ทำซ้ำ", "Undo / redo")],
    [t("ลูกศร (Shift = 5 มม.)", "Arrows (Shift = 5 mm)"), t("ขยับชิ้น", "Nudge")],
    ["Delete", t("ลบ (มีปุ่มย้อนกลับ)", "Delete (with undo)")],
    ["Ctrl + J", t("ทำสำเนา", "Duplicate")],
    ["Ctrl + A", t("เลือกทุกชิ้น", "Select all")],
    ["Ctrl + D · Esc", t("ยกเลิกเลือก", "Deselect")],
    ["Ctrl + G · Ctrl + Shift + G", t("จัดกลุ่ม / แยกกลุ่ม", "Group / ungroup")],
    ["Ctrl + ] · Ctrl + [", t("ขึ้น / ลง 1 ชั้น (+ Shift = บนสุด / ล่างสุด)", "Up / down a layer (+ Shift = front / back)")],
    ["Ctrl + H", t("ซ่อน/แสดง ไม้บรรทัด + เส้นไกด์", "Hide / show rulers + guides")],
    ["Tab", t("ซ่อน/แสดง แผงเครื่องมือ", "Hide / show the tool panel")],
    ["Ctrl + 0 · Ctrl + 1 · Ctrl + + · Ctrl + -", t("พอดีจอ · ขนาดจริง · ซูมเข้า/ออก", "Fit · actual size · zoom in / out")],
    [t("Space ค้าง + ลาก · ปุ่มกลางเมาส์ลาก", "Hold Space + drag · middle-button drag"), t("เลื่อนภาพ", "Pan")],
    [t("Ctrl + ลูกกลิ้ง", "Ctrl + wheel"), t("ซูมตรงเมาส์", "Zoom at the pointer")],
    [t("Alt + ลากชิ้น", "Alt + drag a piece"), t("ทำสำเนาแล้วลาก", "Duplicate and drag")],
    [t("Shift + ลาก", "Shift + drag"), t("ล็อกแนวนอน/ตั้ง", "Lock to horizontal / vertical")],
    [t("Shift + ลากมุม", "Shift + drag a corner"), t("สลับล็อกสัดส่วนชั่วคราว", "Toggle the ratio lock for now")],
    [t("Alt + ลากมุม", "Alt + drag a corner"), t("ย่อขยายจากกึ่งกลาง", "Resize from the center")],
    [t("Shift + หมุน", "Shift + rotate"), t("หมุนทีละ 15°", "Rotate in 15° steps")],
    [t("Alt ค้างตอนลาก", "Hold Alt while dragging"), t("ไม่ดูดเส้น", "No snapping")],
    [t("Shift/Ctrl + คลิก", "Shift/Ctrl + click"), t("เพิ่ม/เอาออกจากที่เลือก", "Add to / remove from selection")],
    [t("ดับเบิลคลิก", "Double-click"), t("พิมพ์ข้อความ · เข้าไปในกลุ่ม", "Type text · enter a group")],
    [t("คลิกขวา (มือถือ: กดค้าง)", "Right-click (phone: long-press)"), t("เมนูคำสั่งของชิ้น", "Piece command menu")],
    ["?", t("เปิด/ปิดหน้านี้", "Open / close this page")],
  ].map(([keys, label]) => ({ keys, label }));
  const rg = doc.rulerGuides ?? { v: [], h: [] };
  const distortEl = distortId ? doc.els.find((e) => e.id === distortId && !e.hidden && !e.locked) ?? null : null;
  return (
    <div ref={(el) => { rootRef.current = el; split.containerRef.current = el; }} tabIndex={-1}
      className={`flex flex-col gap-3 outline-none lg:grid lg:gap-0 ${panelHidden ? "lg:grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_14px_var(--pv-w)]"}`}
      style={{ ...split.style("300px"), height: fillH ?? undefined }}>
      {/* พื้นที่การ์ด (อยู่กับที่ · มือถือ = ครึ่งบน) */}
      <div className="flex min-h-0 min-w-0 shrink-0 basis-[48%] flex-col lg:basis-auto">
        <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1.5">
          <button type="button" className={btn()} disabled={!past.current.length} onClick={undo} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")}><Icon value="i:arrow-back-up" /> {t("ย้อน", "Undo")}</button>
          <button type="button" className={btn()} disabled={!future.current.length} onClick={redo} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")}><Icon value="i:arrow-forward-up" /> {t("ทำซ้ำ", "Redo")}</button>
          {!plain && <><button type="button" className={btn(sample.on)} onClick={() => setSample({ on: !sample.on })} aria-pressed={sample.on}
            title={t("เติมข้อความตัวอย่างในช่อง ถึง / ข้อความจากลูกค้า / จาก ให้เห็นการ์ดเสร็จทั้งใบ — บนจอเท่านั้น ไม่ติดตอนพิมพ์ ไม่แก้ข้อความจริง", "Fill the To / Customer message / From fields with sample text to see the finished card — on screen only, not printed, real text is not changed")}>
            <Icon value={sample.on ? "i:eye-off" : "i:eye"} /> {sample.on ? t("ปิดข้อความตัวอย่าง", "Hide sample text") : t("ดูแบบมีข้อความตัวอย่าง", "Preview with sample text")}
          </button>
          <select value={sample.len} onChange={(ev) => setSample({ len: ev.target.value as CardSampleLen })} title={t("ความยาวข้อความตัวอย่าง — ยาว = ลองว่าข้อความลูกค้ายาว ๆ ล้นกรอบไหม", "Sample text length — long = check whether a long customer message overflows the frame")} aria-label={t("ความยาวข้อความตัวอย่าง", "Sample text length")}
            className="h-8 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] text-slate-700">
            <option value="short">{t("ตัวอย่างสั้น", "Short sample")}</option>
            <option value="long">{t("ตัวอย่างยาว", "Long sample")}</option>
          </select></>}
          <button type="button" className={btn(showRulers)} aria-pressed={showRulers} onClick={() => setShowRulers(!showRulers)}
            title={t("ไม้บรรทัด + เส้นไกด์ — ลากจากไม้บรรทัดลงการ์ด = เส้นไกด์ (ชิ้นดูดเข้าเส้น) · ลากเส้นกลับไม้บรรทัด/ดับเบิลคลิก = ลบ · ไม่ติดตอนพิมพ์", "Rulers + guides — drag from a ruler onto the card to add a guide (pieces snap to it) · drag it back or double-click to remove · not printed")}>
            <Icon value="i:ruler" /> {t("ไม้บรรทัด", "Rulers")}
          </button>
          <button type="button" className={btn()} onClick={() => setHelpOpen(true)} title={t("คีย์ลัดทั้งหมด (?)", "All shortcuts (?)")}><Icon value="i:keyboard" /> {t("คีย์ลัด", "Shortcuts")}</button>
          {panelHidden && <button type="button" className={btn(true)} onClick={() => setPanelHidden(false)} title={t("แสดงแผงเครื่องมือ (Tab)", "Show the tool panel (Tab)")}><Icon value="i:layout-sidebar-right" /> {t("แสดงแผง", "Show panel")}</button>}
          {faceNote && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">{faceNote}</span>}
          <span className="text-[11px] text-slate-400">{unit
            ? t(`${Math.round(doc.w * U)} × ${Math.round(doc.h * U)} ${UL} · ลูกศร = ขยับ ${Math.round(0.5 * U)} ${UL} (Shift = ${Math.round(5 * U)})`, `${Math.round(doc.w * U)} × ${Math.round(doc.h * U)} ${UL} · arrow keys = move ${Math.round(0.5 * U)} ${UL} (Shift = ${Math.round(5 * U)})`)
            : t(`${doc.w} × ${doc.h} มม. · ลูกศร = ขยับ 0.5 มม. (Shift = 5)`, `${doc.w} × ${doc.h} mm · arrow keys = move 0.5 mm (Shift = 5)`)}{t(" · Alt ค้าง = ไม่ดูดเส้น", " · hold Alt = no snapping")}</span>
        </div>
        <WorkStage ws={ws} className="min-h-[200px] flex-1 rounded-xl" viewportClassName={dropOver ? "bg-violet-100 ring-2 ring-inset ring-violet-400" : "bg-slate-100"}
          viewportProps={{ ...drop.zone("card"), onPointerDown: () => setSel(null) }}
          minimap={<CardPreview doc={miniDoc} className="h-full w-full" />}>
          <div ref={stageRef} className="relative shadow-md ring-1 ring-black/10" style={{ width: doc.w * k, height: doc.h * k, background: doc.bg.color, overflow: "visible", touchAction: "none", isolation: "isolate" }}
            onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <div className="absolute inset-0 overflow-hidden">
              <CardLayers doc={doc} k={k} bgPointer={false} plainId={plainId} renderEl={(e) => editing?.id !== e.id && (
                <div key={e.id} {...elMenu(e)} onPointerDown={(ev) => { elMenu(e).onPointerDown(ev); onElDown(ev, e); }}
                  onDoubleClick={() => { if (e.group && enteredGroup !== e.group) { enterGroupAt(e); setTab("edit"); } else if (!e.locked && elAction?.(e)) elAction(e)!.run(addApi()); else if (e.kind === "text" && !e.locked) startEdit(e.id); else setTab("edit"); }}
                  title={e.group && enteredGroup !== e.group ? t("ชิ้นในกลุ่ม — ลากย้ายทั้งกลุ่ม · ดับเบิลคลิกเพื่อแก้ทีละชิ้น", "Grouped — drag moves the whole group · double-click to edit one piece") : e.kind === "text" && !e.locked ? t("ดับเบิลคลิกเพื่อพิมพ์บนการ์ด", "Double-click to type on the card") : undefined} style={{ cursor: e.locked ? "default" : "move" }}>
                  <ElView e={e} k={k} sample={sampleView(e, sample)} plainLook={plainId === e.id} />
                </div>
              )} />
            </div>
            <ScreenMarks doc={doc} k={k} fold={fold} sampleOn={sample.on} />
            {safeArea && <SafeAreaMarks safe={safeArea} />}
            {/* การ์ดว่าง → บอกวิธีเริ่ม · ลากไฟล์มาอยู่เหนือการ์ด → บอกให้ปล่อย (บนจอเท่านั้น) */}
            {(dropOver || (doc.els.length === 0 && !doc.bg.image)) && (
              <div className="pointer-events-none absolute inset-3 flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-violet-300 bg-white/70 p-2 text-center text-[12px] text-slate-600">
                <Icon value="i:upload" className="text-xl text-violet-500" />
                <span className="font-medium text-slate-700">{dropOver ? t(`ปล่อยเพื่อวางรูป${drop.count > 1 ? ` ${drop.count} รูป` : "ตรงนี้"}`, drop.count > 1 ? `Drop to place ${drop.count} images` : "Drop to place the image here") : t("ลากรูปจากเครื่องมาวางบนการ์ดได้เลย · หลายไฟล์ได้", "Drag images from your computer onto the card · several at once")}</span>
                {!dropOver && <span className="text-[11px] text-slate-500">{t("หรือชี้การ์ดแล้วกด Ctrl+V · หรือใช้แท็บ \"เพิ่ม\" / \"รูป\" ด้านข้าง", "or point at the card and press Ctrl+V · or use the \"Add\" / \"Images\" tabs")}</span>}
              </div>
            )}
            {editing && (() => {
              const e = doc.els.find((x) => x.id === editing.id);
              if (!e) return null;
              return (
                <InlineTextEditor key={e.id} e={e} k={k} value={e.text ?? ""} selectAll={editing.selectAll} fontOpts={fontOpts} placeholder={e.role ? CARD_SAMPLES[sample.len][e.role] : undefined}
                  onText={(v) => liveEl(e.id, { text: v })}
                  onGrow={(h) => liveEl(e.id, { h: r2d(Math.min(doc.h - e.y, h)) })}
                  onStyle={(p) => e.style && liveEl(e.id, { style: { ...e.style, ...p } })}
                  onDone={finishEdit} />
              );
            })()}
            {showRulers && <>
              {/* ไม้บรรทัดบน = ลากลงได้เส้นนอน · ไม้บรรทัดซ้าย = ลากออกได้เส้นตั้ง (บนจอเท่านั้น) */}
              <RulerStrip axis="h" len={doc.w} k={k} U={U} onDown={(ev) => onGuideDown(ev, "h", -1)} title={t("ลากลงการ์ด = เส้นไกด์แนวนอน", "Drag onto the card for a horizontal guide")} />
              <RulerStrip axis="v" len={doc.h} k={k} U={U} onDown={(ev) => onGuideDown(ev, "v", -1)} title={t("ลากเข้าการ์ด = เส้นไกด์แนวตั้ง", "Drag onto the card for a vertical guide")} />
            </>}
            {(showRulers || drag.current?.mode === "guide") && <>
              {rg.v.map((x, i) => <div key={`gv${i}`} onPointerDown={(ev) => onGuideDown(ev, "v", i)} onDoubleClick={() => removeGuide("v", i)} title={t("ลากย้าย · ลากออกนอกการ์ด/ดับเบิลคลิก = ลบ", "Drag to move · drag off the card or double-click to remove")}
                className="absolute top-0 z-[5] h-full w-[7px] -translate-x-[3px] cursor-col-resize" style={{ left: x * k, touchAction: "none" }}><div className="mx-auto h-full w-px bg-cyan-500" /></div>)}
              {rg.h.map((y, i) => <div key={`gh${i}`} onPointerDown={(ev) => onGuideDown(ev, "h", i)} onDoubleClick={() => removeGuide("h", i)} title={t("ลากย้าย · ลากออกนอกการ์ด/ดับเบิลคลิก = ลบ", "Drag to move · drag off the card or double-click to remove")}
                className="absolute left-0 z-[5] flex h-[7px] w-full -translate-y-[3px] cursor-row-resize items-center" style={{ top: y * k, touchAction: "none" }}><div className="h-px w-full bg-cyan-500" /></div>)}
            </>}
            {distortEl && !editing && elCorners(distortEl).map((p, i) => (
              <div key={`q${i}`} onPointerDown={(ev) => onQuadDown(ev, distortEl, i)} title={t("ลากเพื่อบิดมุม", "Drag to distort")}
                className="absolute z-[6] h-3.5 w-3.5 rounded-full border-2 border-white bg-violet-600 shadow" style={{ left: p.x * k - 7, top: p.y * k - 7, cursor: "move", touchAction: "none" }} />
            ))}
            {guides.v.map((x, i) => <div key={`v${i}`} className="pointer-events-none absolute top-0 h-full w-px bg-fuchsia-500" style={{ left: x * k }} />)}
            {guides.h.map((y, i) => <div key={`h${i}`} className="pointer-events-none absolute left-0 h-px w-full bg-fuchsia-500" style={{ top: y * k }} />)}
            {/* ชี้แถวในแผงชั้น = กรอบฟ้าบนชิ้น (เจ้าของเลือกข้อ 5) · เลือกหลายชิ้น = กรอบม่วงทุกชิ้น · กลุ่มที่เข้าไปแก้ = กรอบเส้นปะรอบกลุ่ม */}
            {!editing && (() => {
              const boxOf = (e: CardEl, cls: string, key: string) => {
                const b = elBox(e, k);
                return <div key={key} className={`pointer-events-none absolute ${cls}`} style={{ left: b.left, top: b.top, width: b.width, height: Math.max(2, b.height), transform: e.rot ? `rotate(${e.rot}deg)` : undefined }} />;
              };
              const multiOn = selIds.length > 1;
              const out: ReactNode[] = [];
              if (enteredGroup) {
                const mem = doc.els.filter((e) => e.group === enteredGroup && !e.hidden);
                if (mem.length) {
                  const x0 = Math.min(...mem.map((e) => e.x)), y0 = Math.min(...mem.map((e) => e.y));
                  const x1 = Math.max(...mem.map((e) => e.x + e.w)), y1 = Math.max(...mem.map((e) => e.y + e.h));
                  out.push(<div key="grp" className="pointer-events-none absolute outline-dashed outline-1 outline-violet-400" style={{ left: x0 * k - 3, top: y0 * k - 3, width: (x1 - x0) * k + 6, height: (y1 - y0) * k + 6 }} />);
                }
              }
              if (multiOn) for (const e of doc.els) if (selIds.includes(e.id) && !e.hidden) out.push(boxOf(e, e.locked ? "outline-dashed outline-1 outline-slate-400" : "outline outline-2 outline-violet-500", `m${e.id}`));
              for (const e of doc.els) if (hoverIds.includes(e.id) && !e.hidden && !(multiOn ? selIds.includes(e.id) : e.id === sel)) out.push(boxOf(e, "outline outline-2 outline-sky-400 bg-sky-400/10", `h${e.id}`));
              return out;
            })()}
            {selected && !selected.hidden && selected.kind !== "adjust" && !editing && selIds.length <= 1 && (() => {
              const b = elBox(selected, k);
              const lineH = selected.kind === "shape" && selected.shape === "line";
              return (
                <div className="pointer-events-none absolute" style={{ left: b.left, top: b.top - (lineH ? 4 : 0), width: b.width, height: lineH ? 8 : b.height, transform: selected.rot ? `rotate(${selected.rot}deg)` : undefined }}>
                  <div className={`absolute inset-0 ${selected.locked ? "outline-dashed outline-1 outline-slate-400" : "outline outline-2 outline-violet-500"}`} />
                  {!selected.locked && <>
                    {HANDLES.filter((h) => !(lineH && h.hy !== 0)).map((h) => (
                      <div key={`${h.hx}${h.hy}`} onPointerDown={(ev) => onHandleDown(ev, selected, h.hx, h.hy)}
                        className="pointer-events-auto absolute h-3 w-3 rounded-sm border border-violet-500 bg-white" style={{ left: `calc(${(h.hx + 1) * 50}% - 6px)`, top: `calc(${(h.hy + 1) * 50}% - 6px)`, cursor: h.cur, touchAction: "none" }} />
                    ))}
                    <div onPointerDown={(ev) => onRotateDown(ev, selected)} title={t("ลากเพื่อหมุน (Shift = ทีละ 15°)", "Drag to rotate (Shift = 15° steps)")}
                      className="pointer-events-auto absolute left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border border-violet-500 bg-white" style={{ top: -26, cursor: "grab", touchAction: "none" }} />
                  </>}
                </div>
              );
            })()}
            {selIds.length > 1 && !editing && !drag.current && (() => {
              // แถบปุ่มลอยตอนเลือกหลายชิ้น / ทั้งกลุ่ม — ใต้กรอบรวม (จัดกลุ่ม · แยกกลุ่ม · สำเนา · ล็อก · ลบ)
              const els = doc.els.filter((e) => selIds.includes(e.id) && !e.hidden);
              if (!els.length) return null;
              const cw = doc.w * k, ch = doc.h * k;
              const y0 = Math.min(...els.map((e) => e.y)) * k, y1 = Math.max(...els.map((e) => e.y + e.h)) * k;
              const cx = ((Math.min(...els.map((e) => e.x)) + Math.max(...els.map((e) => e.x + e.w))) / 2) * k;
              const groups = new Set(doc.els.filter((e) => selIds.includes(e.id)).map((e) => e.group ?? ""));
              const oneGroup = groups.size === 1 && !groups.has("") && doc.els.filter((e) => e.group === [...groups][0]).length === selIds.length;
              const anyGrouped = [...groups].some(Boolean);
              const allLocked = els.every((e) => e.locked);
              const TW = 196, TH = 32;
              let top = y1 + 10;
              if (top + TH > ch + 8) { top = y0 - TH - 10; if (top < -8) top = Math.min(ch, y1) - TH - 6; }
              const left = Math.min(Math.max(cx - TW / 2, 0), Math.max(0, cw - TW));
              const tb = "inline-flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-md px-1 text-[11px] text-slate-600 hover:bg-slate-100";
              return (
                <div onPointerDown={(ev) => ev.stopPropagation()} className="absolute z-10 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-md" style={{ left, top, width: TW, height: TH }}>
                  <span className="px-1 text-[11px] font-medium tabular-nums text-violet-700">{selIds.length}</span>
                  {!oneGroup && <button type="button" className={tb} title={t("จัดกลุ่ม (Ctrl+G)", "Group (Ctrl+G)")} onClick={() => layers.group(selIds)}><Icon value="i:folder-plus" />{t("กลุ่ม", "Group")}</button>}
                  {anyGrouped && <button type="button" className={tb} title={t("แยกกลุ่ม (Ctrl+Shift+G)", "Ungroup (Ctrl+Shift+G)")} aria-label={t("แยกกลุ่ม", "Ungroup")} onClick={() => layers.ungroup(selIds)}><Icon value="i:folder-open" />{oneGroup ? t("แยก", "Ungroup") : null}</button>}
                  <button type="button" className={tb} title={t("สำเนา (Ctrl+J · Alt+ลาก)", "Duplicate (Ctrl+J · Alt+drag)")} aria-label={t("สำเนา", "Duplicate")} onClick={() => duplicateMany(selIds)}><Icon value="i:copy" /></button>
                  <button type="button" className={`${tb} ${allLocked ? "bg-amber-50 text-amber-700" : ""}`} title={allLocked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")} aria-label={allLocked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")} onClick={() => layers.toggleFlag(selIds, "locked")}><Icon value={allLocked ? "i:lock" : "i:lock-open"} /></button>
                  <span className="mx-0.5 h-5 w-px bg-slate-200" />
                  <button type="button" className={`${tb} text-rose-600 hover:bg-rose-50`} title={t("ลบ (ย้อนกลับได้)", "Delete (can undo)")} aria-label={t("ลบ", "Delete")} onClick={() => layers.remove(selIds)}><Icon value="i:trash" /></button>
                </div>
              );
            })()}
            {selected && !selected.hidden && selected.kind !== "adjust" && !editing && !drag.current && selIds.length <= 1 && (() => {
              // แถบปุ่มลอยติดชิ้นที่เลือก (ขึ้น/ลงชั้น · สำเนา · ล็อก · ลบ) — ใต้ชิ้น · ชิดขอบล่างการ์ด = ขึ้นไปเหนือชิ้น · ชิ้นเต็มการ์ด = อยู่ในการ์ด
              const rad = (selected.rot * Math.PI) / 180, cw = doc.w * k, ch = doc.h * k;
              const bw = (Math.abs(selected.w * Math.cos(rad)) + Math.abs(selected.h * Math.sin(rad))) * k;
              const bh = (Math.abs(selected.w * Math.sin(rad)) + Math.abs(selected.h * Math.cos(rad))) * k;
              const cx = (selected.x + selected.w / 2) * k, cy = (selected.y + selected.h / 2) * k;
              const TW = 156, TH = 32;
              let top = cy + bh / 2 + 10;
              if (top + TH > ch + 8) { top = cy - bh / 2 - TH - 34; if (top < -8) top = Math.min(ch, cy + bh / 2) - TH - 6; }
              const left = Math.min(Math.max(cx - TW / 2, 0), Math.max(0, cw - TW));
              const tb = "inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30";
              const i = doc.els.findIndex((x) => x.id === selected.id);
              return (
                <div onPointerDown={(ev) => ev.stopPropagation()} className="absolute z-10 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-md" style={{ left, top, width: TW, height: TH }}>
                  <button type="button" className={tb} disabled={i >= doc.els.length - 1} title={t("ขึ้นหนึ่งชั้น", "Bring forward")} aria-label={t("ขึ้นหนึ่งชั้น", "Bring forward")} onClick={() => move(selected.id, "up")}><Icon value="i:chevron-up" /></button>
                  <button type="button" className={tb} disabled={i <= 0} title={t("ลงหนึ่งชั้น", "Send backward")} aria-label={t("ลงหนึ่งชั้น", "Send backward")} onClick={() => move(selected.id, "down")}><Icon value="i:chevron-down" /></button>
                  <button type="button" className={tb} title={t("สำเนา (Ctrl+J · Alt+ลาก)", "Duplicate (Ctrl+J · Alt+drag)")} aria-label={t("สำเนา", "Duplicate")} onClick={() => duplicate(selected.id)}><Icon value="i:copy" /></button>
                  <button type="button" className={`${tb} ${selected.locked ? "bg-amber-50 text-amber-700" : ""}`} title={selected.locked ? t("ปลดล็อก", "Unlock") : t("ล็อก (กันลากโดนเผลอ)", "Lock (prevent accidental moves)")} aria-label={selected.locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")} onClick={() => patchEl(selected.id, { locked: !selected.locked })}><Icon value={selected.locked ? "i:lock" : "i:lock-open"} /></button>
                  <span className="mx-0.5 h-5 w-px bg-slate-200" />
                  <button type="button" className={`${tb} text-rose-600 hover:bg-rose-50`} disabled={!!selected.locked} title={selected.locked ? t("ปลดล็อกก่อนจึงลบได้", "Unlock first to delete") : t("ลบ (ย้อนกลับได้)", "Delete (can undo)")} aria-label={t("ลบ", "Delete")} onClick={() => removeWithUndo(selected.id)}><Icon value="i:trash" /></button>
                </div>
              );
            })()}
          </div>
        </WorkStage>
      </div>

      {!panelHidden && <SplitHandle split={split} label={t("ปรับความกว้างแผงเครื่องมือ", "Resize the tool panel")} title={t("ลากเพื่อปรับความกว้างแผงเครื่องมือ · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize the tool panel · double-click = default")} />}

      {/* แผงเครื่องมือ (PC ด้านขวา · มือถือ ครึ่งล่าง) — เลื่อนในตัวเอง การ์ดไม่เลื่อนตาม · Tab = ซ่อน/แสดง */}
      <div className={`flex min-h-0 w-full flex-1 flex-col ${panelHidden ? "hidden" : ""}`}>
        <div className="mb-2 flex shrink-0 gap-1 rounded-lg bg-slate-100 p-1 text-[12px]">
          {([["add", "i:plus", t("เพิ่ม", "Add"), t("เพิ่มข้อความ รูป รูปทรง · ตั้งพื้นและขนาดการ์ด", "Add text, images, shapes · set card background and size")],
            ["img", "i:photo", t("รูป", "Images"), t("โยน/วางรูป PNG (หลายไฟล์ · แยกชิ้นได้) · รูปที่เคยใช้", "Drop/paste PNG images (several · can split) · images used before")],
            ["edit", "i:wand", t("แต่งชิ้นนี้", "Edit piece"), t("แต่งชิ้นที่เลือกอยู่ (กดชิ้นบนการ์ดก็เปิดแท็บนี้)", "Edit the selected piece (clicking a piece on the card opens this tab)")],
            ["layers", "i:stack-2", t(`ชั้น (${doc.els.length})`, `Layers (${doc.els.length})`), t("ลำดับชิ้นบนการ์ด · ลากสลับ · เลือกหลายชิ้น · จัดกลุ่ม · ซ่อน/ล็อก", "Piece order on the card · drag to reorder · multi-select · group · hide/lock")]] as const).map(([v, ic, l, tip]) => (
            <button key={v} type="button" title={tip} onClick={() => setTab(v)} className={`inline-flex flex-1 items-center justify-center gap-0.5 whitespace-nowrap rounded-md px-1 py-1.5 ${tab === v ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600"}`}><Icon value={ic} />{l}</button>))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-3">
          {tab === "add" ? addPanel : tab === "img" ? imgPanel : tab === "edit" ? editPanel : layersPanel}
        </div>
      </div>

      {ctx.element}
      <BoardShortcuts open={helpOpen} onClose={() => setHelpOpen(false)} groups={[]} zoom={false} fullscreen={false} title={t("คีย์ลัดตัวออกแบบการ์ด", "Card designer shortcuts")} extra={shortcutRows} />
      <input ref={fileRef} type="file" multiple accept={LAYER_DROP_ACCEPT} className="hidden" onChange={(e) => {
        const files = Array.from(e.target.files ?? []); e.target.value = "";
        if (uploadTarget.current === "bg") void onFile(files[0]); else if (files.length) startLayerDrop(files);
      }} />
      {layerDrop && <LayerDropModal files={layerDrop.files} at={layerDrop.at} cardW={doc.w} cardH={doc.h} room={Math.max(0, CARD_MAX_ELS - doc.els.length)} uploadFolder={uploadFolder} resize={rz}
        onPlace={placeDropped} onClose={() => setLayerDrop(null)} />}
      {erasingEl && (() => {
        const url = resolveSrc(erasingEl.look?.erase?.orig ?? erasingEl.src, r2Url);
        return url ? <EraseModal imageUrl={url} maskUrl={resolveSrc(erasingEl.look?.erase?.mask, r2Url)} onSave={(r) => saveErase(erasingEl, r)} onClose={() => setErasing(null)} /> : null;
      })()}
      {maskingEl && maskingPiece && (() => {
        const url = maskingEl.kind === "adjust" ? adjSnapUrl : resolveSrc(maskingEl.src, r2Url);
        return url ? <MaskEditor mode="mask" imageUrl={url} maskUrl={resolveSrc(maskingPiece.mask?.src, r2Url)} frame={maskingEl.kind === "adjust" ? { w: doc.w, h: doc.h, fit: "contain" } : { w: maskingEl.w, h: maskingEl.h, fit: maskingEl.fit ?? "contain" }}
          title={t("มาสก์ชิ้นปรับ", "Layer mask")} onSave={(r) => savePieceMask(maskingEl, maskingPiece.id, r)} onClose={() => setMasking(null)} /> : null;
      })()}
      <AssetPicker open={picker !== null} onClose={() => setPicker(null)} typeFilter="image" title={picker === "bg" ? t("เลือกรูปพื้นการ์ด", "Choose card background image") : t("เลือกรูปใส่การ์ด", "Choose image for the card")}
        onSelect={(assets) => { setPicker(null); for (const a of assets.slice(0, 5)) if (a.r2_key) void placeImage(a.r2_key, picker === "bg" ? null : a.vector_key); }}
        onPlaceLayout={picker === "el" ? (assets, layout) => { setPicker(null); placeLayout(assets, layout); } : undefined} />
    </div>
  );
}

/** 🎨 สีในชิ้นเวกเตอร์บนการ์ด — เปลี่ยนทีละสี (ไม่สร้างสำเนาในคลัง · เก็บแผนที่สีในการ์ด · ย้อนด้วย Ctrl+Z ได้) */
function VectorColors({ vec, recolor, onChange }: { vec: string; recolor?: Record<string, string>; onChange: (rc: Record<string, string> | undefined, key: string) => void }) {
  const t = useT();
  const swatches = useBrandSwatches();
  const [colors, setColors] = useState<string[] | null>(null);
  useEffect(() => {
    let off = false;
    fetch(vectorUrl(vec)).then((r) => (r.ok ? r.text() : "")).then((s) => { if (!off) setColors(listSvgColors(s).slice(0, 12).map((c) => c.color)); }).catch(() => { if (!off) setColors([]); });
    return () => { off = true; };
  }, [vec]);
  if (!colors?.length) return null;
  const set = (from: string, to: string | null) => {
    const n = { ...(recolor ?? {}) };
    if (!to || to === from) delete n[from]; else n[from] = to.toLowerCase();
    onChange(Object.keys(n).length ? n : undefined, `rc:${from}`);
  };
  return (
    <div className="w-full space-y-1 rounded-lg border border-slate-200 p-2 text-[12px]">
      <div className="flex items-center justify-between text-slate-500"><span>{t("สีในรูป (เปลี่ยนได้)", "Image colors (editable)")}</span>
        {recolor && <button type="button" className="text-violet-600 hover:underline" onClick={() => onChange(undefined, "rc:all")}>{t("สีเดิมทั้งหมด", "Reset all colors")}</button>}</div>
      {colors.map((c) => (
        <div key={c} className="flex items-center gap-1.5">
          <span className="h-5 w-5 shrink-0 rounded border border-slate-200" style={{ background: c }} title={c} />
          <span className="text-slate-400">→</span>
          <ColorInput value={recolor?.[c] ?? c} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && set(c, v)} allowText={false} swatches={swatches} />
          {recolor?.[c] && <button type="button" title={t("สีเดิม", "Original color")} className="text-slate-400 hover:text-violet-600" onClick={() => set(c, null)}>↺</button>}
        </div>
      ))}
    </div>
  );
}

/**
 * แถบเลื่อนในแผงการ์ด = ของกลาง RangeInput (คลิกช่องตัวเลขแล้วหมุนลูกกลิ้ง · ดับเบิลคลิกแถบ = กลับค่า def)
 *   scale = ตัวคูณหน่วยที่โชว์ (เช่น Creative Studio โชว์เป็น px) — ค่าที่เก็บยังเป็นหน่วยเดิม
 */
function Slider({ label, value, min, max, step, unit, scale = 1, def, onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; scale?: number; def?: number; onChange: (v: number) => void }) {
  const sc = (v: number) => Math.round(v * scale * 100) / 100;
  return (
    <RangeInput label={<span className="text-[12px] text-slate-500">{label}</span>} unit={unit} value={sc(value)} min={sc(min)} max={sc(max)} step={Math.max(0.01, Math.round(step * scale * 100) / 100)}
      defaultValue={def != null ? sc(def) : undefined} onChange={(v) => onChange(v / scale)} />
  );
}

/** ช่องตัวเลข (X Y กว้าง สูง มุม) — Enter/คลิกออก = ใช้ค่า · ↑↓ หรือคลิกแล้วหมุนลูกกลิ้ง = ทีละ step (Shift ×10) · ดับเบิลคลิกป้าย = กลับค่า def */
function NumField({ label, value, onChange, min = -1000, max = 1000, step = 1, def }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; def?: number }) {
  const [txt, setTxt] = useState(String(value));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setTxt(String(Math.round(value * 100) / 100)), [value]);
  const put = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n * 100) / 100)));
  useWheelNumber(ref, { value, step, onChange: put });
  const done = () => { const n = Number(txt.replace(",", ".")); if (txt.trim() !== "" && Number.isFinite(n)) put(n); else setTxt(String(Math.round(value * 100) / 100)); };
  return (
    <label className="flex min-w-0 flex-col">
      <span className="truncate text-[10px] text-slate-400" onDoubleClick={def != null ? () => put(def) : undefined}>{label}</span>
      <input ref={ref} value={txt} inputMode="decimal" onChange={(e) => setTxt(e.target.value)} onBlur={done} onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); put(value + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1)); }
        }}
        className="h-7 w-full min-w-0 rounded-md border border-slate-200 px-1.5 text-[12px] tabular-nums text-slate-800" />
    </label>
  );
}

/** ปุ่มจัดแนว 6 แบบ + เว้นเท่ากัน 2 แบบ (เลือกตั้งแต่ 3 ชิ้น) · single = ชิ้นเดียว จัดเทียบการ์ด */
function AlignBar({ onAlign, single, count = 1, t }: { onAlign: (m: AlignMode | "dist-h" | "dist-v") => void; single?: boolean; count?: number; t: (th: string, en: string) => string }) {
  const b = "inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-30";
  const items: [AlignMode | "dist-h" | "dist-v", string, string, string][] = [
    ["left", "i:ve-align-left", "ชิดซ้าย", "Align left"], ["hcenter", "i:ve-align-hcenter", "กึ่งกลางซ้าย-ขวา", "Align center"], ["right", "i:ve-align-right", "ชิดขวา", "Align right"],
    ["top", "i:ve-align-top", "ชิดบน", "Align top"], ["vcenter", "i:ve-align-vcenter", "กึ่งกลางบน-ล่าง", "Align middle"], ["bottom", "i:ve-align-bottom", "ชิดล่าง", "Align bottom"],
  ];
  if (!single) items.push(["dist-h", "i:ve-distribute-h", "เว้นระยะเท่ากัน ซ้าย-ขวา (3 ชิ้นขึ้นไป)", "Distribute horizontally (3+ pieces)"], ["dist-v", "i:ve-distribute-v", "เว้นระยะเท่ากัน บน-ล่าง (3 ชิ้นขึ้นไป)", "Distribute vertically (3+ pieces)"]);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {single && <span className="mr-0.5 text-[11px] text-slate-500">{t("จัดในการ์ด", "Align on card")}</span>}
      {items.map(([m, icon, th, en]) => (
        <button key={m} type="button" className={b} title={t(th, en)} aria-label={t(th, en)} disabled={m.startsWith("dist") && count < 3} onClick={() => onAlign(m)}><Icon value={icon} /></button>
      ))}
    </div>
  );
}

/** ไม้บรรทัด (มม. · ตัวเลขตามหน่วยที่โชว์) — บน = แกนนอน · ซ้าย = แกนตั้ง · กดลาก = สร้างเส้นไกด์ */
function RulerStrip({ axis, len, k, U, onDown, title }: { axis: "h" | "v"; len: number; k: number; U: number; onDown: (ev: RPointerEvent) => void; title: string }) {
  const T = 16;
  const step = k >= 5 ? 1 : k >= 2.5 ? 2 : 5;   // ขีดย่อยทุก ~1-5 มม. ตามซูม
  const label = k >= 3 ? 10 : k >= 1.5 ? 20 : 50;
  const ticks: ReactNode[] = [];
  for (let m = 0; m <= len + 0.001; m += step) {
    const p = m * k, big = Math.abs(m % label) < 0.001 || Math.abs((m % label) - label) < 0.001, mid = !big && Math.abs(m % 5) < 0.001;
    const s = big ? T : mid ? T * 0.55 : T * 0.3;
    ticks.push(axis === "h"
      ? <line key={m} x1={p} x2={p} y1={T} y2={T - s} stroke="#94a3b8" strokeWidth={1} />
      : <line key={m} y1={p} y2={p} x1={T} x2={T - s} stroke="#94a3b8" strokeWidth={1} />);
    if (big && m > 0) ticks.push(axis === "h"
      ? <text key={`t${m}`} x={p + 2} y={9} fontSize={9} fill="#64748b">{Math.round(m * U)}</text>
      : <text key={`t${m}`} x={9} y={p - 2} fontSize={9} fill="#64748b" transform={`rotate(-90 9 ${p - 2})`}>{Math.round(m * U)}</text>);
  }
  const W = axis === "h" ? len * k : T, H = axis === "h" ? T : len * k;
  return (
    <svg onPointerDown={onDown} width={W} height={H} className="absolute z-[4] select-none bg-slate-50/95" aria-label={title}
      style={axis === "h" ? { left: 0, top: -T - 2, cursor: "row-resize", touchAction: "none" } : { left: -T - 2, top: 0, cursor: "col-resize", touchAction: "none" }}>
      <title>{title}</title>
      {ticks}
    </svg>
  );
}

/**
 * ตัวออกแบบที่รองรับการ์ดพับ (เจ้าของเลือก 2026-11-25) — การ์ดแผ่นเดียว = CardDesigner ตามเดิม
 * การ์ดพับ = สลับแก้ "ด้านนอก" (หลัง + ปกหน้า) / "ด้านใน" (ช่องข้อความจากลูกค้า) · เส้นปะแดง = รอยพับ · ขนาด A5 ล็อก
 * ประวัติย้อน (Ctrl+Z) แยกต่อด้าน — สลับด้านแล้วเริ่มนับใหม่
 */
export function CardDesignerAny({ value, onChange, uploadedFonts = [], height = 460 }: { value: CardDoc; onChange: (next: CardDoc) => void; uploadedFonts?: UploadedFont[]; height?: number }) {
  const t = useT();
  const [face, setFace] = useState<CardFace>("out");
  const valueRef = useRef(value); valueRef.current = value;
  const onFace = useCallback((f: CardDoc) => onChange(withFace(valueRef.current, face, f)), [onChange, face]);
  if (!isFolded(value)) return <CardDesigner value={value} onChange={onChange} uploadedFonts={uploadedFonts} height={height} />;
  const side = value.fold === "side";
  const note = face === "out"
    ? (side ? t("ด้านนอก · ซ้าย = หลังการ์ด · ขวา = ปกหน้า", "Outside · left = back of card · right = front cover") : t("ด้านนอก · บน = หลังการ์ด (กลับหัวตอนพับ) · ล่าง = ปกหน้า", "Outside · top = back of card (upside down when folded) · bottom = front cover"))
    : (side ? t("ด้านใน · ซ้าย = ในซ้าย · ขวา = ในขวา", "Inside · left = inside left · right = inside right") : t("ด้านใน · บน = ในบน · ล่าง = ในล่าง", "Inside · top = inside top · bottom = inside bottom"));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white text-[13px]">
          {([["out", t("ด้านนอก (ปกหน้า + หลัง)", "Outside (front cover + back)")], ["in", t("ด้านใน", "Inside")]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFace(k)} className={`h-8 px-3 ${face === k ? "bg-violet-600 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{l}</button>
          ))}
        </div>
        <span className="text-[12px] text-slate-500">{t(`การ์ดพับ A6 (กระดาษ A5 พับครึ่ง · ${side ? "พับข้าง เปิดแบบหนังสือ" : "พับบน เปิดขึ้น"}) · เส้นปะแดง = รอยพับ ไม่ติดตอนพิมพ์`, `A6 folded card (A5 paper folded in half · ${side ? "side fold, opens like a book" : "top fold, opens upward"}) · red dashed line = fold, not printed`)}</span>
        {/* สลับทิศพับ (เจ้าของเลือก 2026-11-27 ข้อ 6) — ชิ้นย้ายตามให้เอง · กดอีกครั้ง = สลับกลับ */}
        <button type="button" onClick={() => onChange(switchFold(valueRef.current, side ? "top" : "side"))}
          title={side ? t("เปลี่ยนเป็นพับบน เปิดขึ้น — หน้าการ์ด A6 แนวนอน", "Switch to top fold, opens upward — A6 landscape card face") : t("เปลี่ยนเป็นพับข้าง เปิดแบบหนังสือ — หน้าการ์ด A6 แนวตั้ง", "Switch to side fold, opens like a book — A6 portrait card face")}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50">
          <Icon value="i:arrows-exchange" /> {side ? t("เปลี่ยนเป็นหน้าแนวนอน (พับบน)", "Switch to landscape face (top fold)") : t("เปลี่ยนเป็นหน้าแนวตั้ง (พับข้าง)", "Switch to portrait face (side fold)")}
        </button>
      </div>
      <CardDesigner key={face} value={faceDoc(value, face)} onChange={onFace} uploadedFonts={uploadedFonts} height={height} fold={foldLine(value)} lockSize faceNote={note} />
    </div>
  );
}
