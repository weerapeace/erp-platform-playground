"use client";

/**
 * WebsiteBuilder — ตัวจัดหน้าเว็บแบบ 3 แผง (ของกลาง ใช้ทั้งแท็บ "หน้าแรก" และ "หน้าเว็บ")
 *
 *   แถบบน  = สถานะ · จุดที่ควรแก้ · ย้อน/ทำซ้ำ · สลับจอ/ซูม/โหลดใหม่ · ประวัติ · บันทึกร่าง · เผยแพร่ (ข้อมูล/ปุ่มมาจาก prop toolbar)
 *   ซ้าย   = โครงหน้า: Section → Block ย่อย (กะทัดรัด · ลากเรียง · คลิกขวา · ปุ่มโผล่ตอนชี้) + คลัง Section แบบเลื่อนออก + ให้ AI ช่วย
 *   กลาง   = พรีวิวเว็บจริงใน iframe (คลิก/ลากวาง/หูจับ · โหลดใหม่เองเมื่อ previewVersion เปลี่ยน)
 *   ขวา    = คุณสมบัติของสิ่งที่เลือก แบ่งแท็บ เนื้อหา / รูปลักษณ์ / ลูกเล่น
 *   จอแคบ (< lg) = สลับแท็บ โครง / พรีวิว / ตั้งค่า
 *
 * ลากวาง = Pointer Events ของเราเอง (ไม่ใช้ HTML5 drag&drop ที่เอาแน่ไม่ได้กับ iframe/ปุ่ม/มือถือ):
 *   กดค้างที่แถว/การ์ดแล้วลาก → ป้ายลอยตามเมาส์ → ปล่อยในต้นไม้ (เส้นฟ้าบอกตำแหน่ง) หรือปล่อยบนพรีวิว
 *   ตอนลากจะมีแผ่นใสทับพรีวิว (iframe กินเหตุการณ์เมาส์ไม่ได้) แล้วส่งพิกัดให้ PreviewBridge วาดเส้น/หาตำแหน่ง
 *
 * คีย์ลัด: Delete ลบที่เลือก · Ctrl+D ทำสำเนา · ↑/↓ เลือก Section ก่อน/ถัดไป (เมื่อไม่ได้พิมพ์ในช่อง) · Esc ปิดคลัง/เมนู/เต็มจอ
 * ไฟล์นี้ "ไม่รู้" ว่าชนิดบล็อกมีอะไรบ้าง — ทุกอย่างอ่านจาก lib/website-schema.ts
 * ข้อมูล/บันทึก/เผยแพร่ เป็นหน้าที่ของตัวที่เรียกใช้ (layout panel / pages panel) — ส่ง blocks + onChange + toolbar มา
 *
 * คุยกับพรีวิว (เว็บร้านต้องมี PreviewBridge):
 *   เว็บ → ERP : storefront-block-click {blockId, childId?} · storefront-drop {data, beforeId} · storefront-preview-loaded · storefront-scroll {y}
 *   ERP → เว็บ : storefront-select-block {blockId, childId?} · storefront-restore-scroll {y}
 *                storefront-drag-at {x,y} · storefront-drag-leave · storefront-drag-drop {data}   (ลากด้วย pointer)
 *   ผืนผ้าใบอิสระ (canvas) คุยสดอีกชุด — ดู components/website-canvas-tools.tsx
 */
import { shortcutKey } from "@/lib/shortcut-key";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { SECTION_SCHEMAS, SECTION_GROUP_ORDER, SECTION_PRESETS, childPlacePatch, matchShowIf, newChildId, newChildValues, sectionHasHeading, type ChildAddOption, type ChildSpec, type SectionPreset } from "@/lib/website-schema";
import { blockDisplayName, blockSummary, cleanBlockName, normalizeBlocks, BLOCK_NAME_MAX, DEFAULT_BLOCK_STYLE, DEFAULT_MOTION, patchDecorPlace, type BlockStyle, type BlockType, type DecorScreen, type ValidationIssue } from "@/lib/website-blocks";
import { buildAiPrompt } from "@/lib/website-ai-prompt";
import { ERPModal } from "@/components/modal";
import { InlineEdit } from "@/components/inline-edit";
import { askConfirm } from "@/components/modal/ask-dialog";
import { keyFromUrl } from "@/components/website-canvas-media";
import { loadStorefrontProducts } from "@/lib/website-data";
import { galleryFoldersToCanvas, isGalleryFolders, type FolderProduct } from "@/lib/website-folder-convert";
import { useToast } from "@/components/toast";
import { SchemaForm, type SchemaFormContext } from "@/components/website-schema-form";
import { useShopTheme } from "@/components/website-text-pickers";
import { SaveSectionTemplateDialog, SectionTemplateGroup } from "@/components/website-section-templates";
import { StylePanel, makeBlock, visibilityLabel, ALL_VISIBLE, type Block, type ChildBlock, type BlockTypeInfo, type Visibility } from "@/components/website-block-editor";
import { useCanvasBridge, reorderLayer, CanvasAddBar, CanvasItemTools } from "@/components/website-canvas-tools";
import { previewReloadSig } from "@/lib/website-live-preview";
import { cleanExpId } from "@/lib/website-web-stats";
import { CanvasEditor, type CanvasEditorTarget } from "@/components/website-canvas-editor";
import { SectionStudio, STUDIO_SUGGEST_FIELDS } from "@/components/website-section-studio";
import { ScenePngBoard } from "@/components/website-scene-png-board";
import { ContentLangProvider, TranslationBar } from "@/components/bilingual-field";
import { DropInsertsField } from "@/components/website-drop-inserts-field";
import { coverageOf, hasText, type ContentLang } from "@/lib/content-i18n";
import { translateContent } from "@/lib/content-translate";
import { applySlotTranslations, collectTextSlots, previewInEnglish, slotSourceTexts, slotValueFrom, type TextSlot } from "@/lib/website-i18n";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { labelEn, messageEn } from "@/lib/website-schema-en";

/** URL พรีวิวฉบับภาษาอังกฤษ — ของกลางย้ายไป lib/website-i18n (หน้าดีไซน์ใช้ด้วย) · ส่งต่อชื่อเดิมไว้ */
export { previewInEnglish };

export interface Selection {
  blockId: string;
  childId?: string | null;
}

export type Device = "desktop" | "tablet" | "mobile";
type Zoom = "fit" | 0.5 | 0.75 | 1;

/** เว็บร้านต้องตอบ "โหลดเสร็จ" (storefront-preview-loaded) ภายในเวลานี้ ไม่งั้นถือว่าค้าง
 *  (วัดจริง 2026-10-21: เว็บตอบ 1–2.5 วิ แต่สคริปต์หน้าร้านพร้อม 5–12 วิในตัวจัดหน้า → ตั้งเผื่อ ไม่โหลดซ้ำตอนแค่ช้า) */
const PREVIEW_TIMEOUT_MS = 20_000;
/** โหลดนานเกินนี้ → ป้ายบอกว่า "ช้ากว่าปกติ" */
const PREVIEW_SLOW_MS = 8_000;

export const DEVICES: { k: Device; w: number; h: number; icon: string; label: string }[] = [
  { k: "desktop", w: 1440, h: 900, icon: "🖥️", get label() { return tr("คอมพิวเตอร์", "Desktop"); } },
  { k: "tablet", w: 768, h: 1024, icon: "📱", get label() { return tr("แท็บเล็ต", "Tablet"); } },
  { k: "mobile", w: 390, h: 844, icon: "📲", get label() { return tr("มือถือ", "Phone"); } },
];

/** สรุปว่าร่างต่างจากที่เผยแพร่ตรงไหน (เป็นชื่อ Section ที่อ่านออก — ตัวที่เรียกใช้คำนวณให้) */
export interface ChangeSummary {
  added: string[];
  removed: string[];
  changed: string[];
}

/** แถบเครื่องมือด้านบน — ข้อมูล/ปุ่มมาจากตัวที่เรียกใช้ (layout panel / pages panel) */
export interface BuilderToolbar {
  /** true = มีการแก้ที่ยังไม่เผยแพร่ */
  dirty: boolean;
  statusNote?: string;
  savedText?: string;
  saving?: boolean;
  issues: ValidationIssue[];
  changes?: ChangeSummary;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  autoSave?: boolean;
  onAutoSave?: (v: boolean) => void;
  onHistory?: () => void;
  onDiscard?: () => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  publishLabel?: string;
  busy?: boolean;
  /** ของเพิ่มด้านซ้ายสุด เช่น ปุ่มกลับ/ชื่อหน้า (แท็บหน้าเว็บ) */
  leading?: ReactNode;
}

const uidCopy = (type: string) => `${type}-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000)}`;
const deepCopy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** 🧪 ค่าทดสอบ A/B ของ Section (Block ในตัวแก้เป็นแบบหลวม) */
const abOf = (b: Block): { exp: string; variant: "A" | "B" } | null => {
  const a = b.ab as { exp?: unknown; variant?: unknown } | undefined;
  return a && typeof a.exp === "string" && (a.variant === "A" || a.variant === "B") ? { exp: a.exp, variant: a.variant } : null;
};

/** สำเนา Section ที่ได้ id ใหม่ทั้งตัวและชิ้นย่อย (ทำสำเนา · ใส่จากแม่แบบ) — ไม่ชนกับของเดิมบนหน้า · ไม่ติดค่าทดสอบ A/B ไปด้วย */
const freshCopy = (b: Block): Block => {
  const copy = deepCopy(b);
  copy.id = uidCopy(String(copy.type));
  delete copy.ab;
  const c = childrenOf(copy);
  if (c) copy[c.spec.key] = c.list.map((it) => ({ ...it, id: newChildId(c.spec.key) }));
  return copy;
};
const childrenOf = (b: Block): { spec: ChildSpec; list: ChildBlock[] } | null => {
  const spec = SECTION_SCHEMAS[b.type]?.children;
  if (!spec) return null;
  const list = Array.isArray(b[spec.key]) ? (b[spec.key] as ChildBlock[]) : [];
  return { spec, list };
};
const inInput = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
};
const DEVICE_OPTS = [
  { k: "desktop" as const, get l() { return tr("🖥️ คอม", "🖥️ Desktop"); } },
  { k: "tablet" as const, get l() { return tr("📱 แท็บเล็ต", "📱 Tablet"); } },
  { k: "mobile" as const, get l() { return tr("📲 มือถือ", "📲 Phone"); } },
];

type Drag =
  | { kind: "move"; id: string; label: string; icon: string }
  | { kind: "new"; type: BlockType; label: string; icon: string }
  | { kind: "child"; blockId: string; childId: string; label: string; icon: string };
/** เป้าหมายที่เมาส์อยู่ตอนลาก */
type DropTarget = { tree?: number; child?: { blockId: string; idx: number }; preview?: boolean };
type Pane = "tree" | "preview" | "props";
type PropTab = "content" | "style" | "motion";

const iconBtn = "inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-400 disabled:opacity-40 text-sm";
const miniBtn = "w-6 h-6 rounded text-[12px] text-slate-400 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-30";

export function WebsiteBuilder({
  blocks,
  onChange,
  types,
  ctx,
  previewSrc,
  iframeRef: iframeRefProp,
  selection,
  onSelect,
  previewHeight = "calc(100vh - 170px)",
  previewVersion = 0,
  toolbar,
}: {
  blocks: Block[];
  onChange: (next: Block[]) => void;
  types: BlockTypeInfo[];
  ctx: SchemaFormContext;
  /** URL พรีวิว (เว็บจริง + ?preview=1) — null = ยังไม่ผูกโดเมน */
  previewSrc: string | null;
  iframeRef?: RefObject<HTMLIFrameElement | null>;
  selection: Selection | null;
  onSelect: (s: Selection | null) => void;
  previewHeight?: string;
  /** ตัวที่เรียกใช้บวกเลขนี้เมื่อบันทึกร่าง/เผยแพร่แล้ว → พรีวิวโหลดใหม่เอง (แล้วเลื่อนกลับไปที่เดิม) */
  previewVersion?: number;
  toolbar?: BuilderToolbar;
}) {
  const localIframe = useRef<HTMLIFrameElement>(null);
  const iframeRef = iframeRefProp ?? localIframe;

  /* ── สถานะหน้าจอ ── */
  const [device, setDevice] = useState<Device>("desktop");
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [fullscreen, setFullscreen] = useState(false);
  const [pane, setPane] = useState<Pane>("tree");
  const [propTab, setPropTab] = useState<PropTab>("content");
  // 🗖 แก้ Section แบบหน้าใหญ่ (components/website-section-studio) — iframe ของหน้าใหญ่แยกข้อความจากพรีวิวหลัก
  const [studio, setStudio] = useState(false);
  const studioRef = useRef(false);
  studioRef.current = studio;
  const studioFrameRef = useRef<HTMLIFrameElement>(null);
  // 🎀 ของตกแต่งของ Section: ชิ้นที่เลือก (กดในพรีวิว/รายการ) · เลขเพิ่ม = ให้แผงรูปลักษณ์สลับไปแท็บตกแต่ง
  const [decorSel, setDecorSel] = useState<string | null>(null);
  const [decorTabReq, setDecorTabReq] = useState(0);
  const [showLib, setShowLib] = useState(false);
  // ⭐ บันทึก Section ที่เลือกเป็นแม่แบบ (ป๊อปตั้งชื่อ)
  const [tplSave, setTplSave] = useState<Block | null>(null);
  const [libQuery, setLibQuery] = useState("");
  const [showAi, setShowAi] = useState(false);
  const [aiBrief, setAiBrief] = useState("");
  const [aiJson, setAiJson] = useState("");
  const [aiError, setAiError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  /* 🌐 2 ภาษา: ภาษาที่กำลังแก้ทั้งแผง + สถานะปุ่มแปล */
  const [contentLang, setContentLang] = useState<ContentLang>("th");
  const [showLang, setShowLang] = useState(false);
  const [txBusy, setTxBusy] = useState<string | null>(null);
  const [txError, setTxError] = useState<{ scope: string; msg: string } | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // 🏷 เมนู "ตั้งชื่อ" → เปิดช่องแก้ชื่อในแถวของ Section นั้น (n = เลขใหม่ทุกครั้งที่กด)
  const [renameReq, setRenameReq] = useState<{ id: string; n: number } | null>(null);
  /* ลากวาง */
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState({ x: 0, y: 0 });
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [childOver, setChildOver] = useState<{ blockId: string; idx: number } | null>(null);
  const [overPreview, setOverPreview] = useState(false);
  const targetRef = useRef<DropTarget>({});
  const didDragRef = useRef(false);
  const treeListRef = useRef<HTMLUListElement>(null);
  const scaleRef = useRef(1);

  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(600);
  /** โหลดพรีวิวใหม่ด้วยการเปลี่ยน src (iframe ต่างโดเมน สั่ง reload ตรง ๆ ไม่ได้) */
  const [nonce, setNonce] = useState(0);
  const lastScrollY = useRef(0);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  /** ป๊อปถามยืนยันเปิดอยู่ → พักคีย์ลัดของตัวจัดหน้า */
  const askingRef = useRef(false);
  const toast = useToast();
  const t = useT();

  // ⚡ พรีวิวสด: เว็บร้านตอบ storefront-live-ready → ส่งโครงหน้าล่าสุดไปวาดทันทีทุกครั้งที่แก้ (ไม่ต้องรอบันทึกร่าง/โหลดหน้าใหม่)
  // บันทึกร่างแล้ว → โหลดพรีวิวใหม่ "เฉพาะสิ่งที่พรีวิวทำเองไม่ได้" (lib/website-live-preview.ts)
  //   พรีวิวสด = เนื้อหา Section ที่ดึงข้อมูลสินค้า/หมวด · เว็บรุ่นเก่า = โครงหน้าเปลี่ยน (ยกเว้นเนื้อในผืนผ้าใบ)
  const liveRef = useRef(false);
  // ชนิด Section ที่พรีวิวรุ่นนี้ยังต้องโหลดใหม่ (เว็บร้านบอกมากับ storefront-live-ready · ไม่บอก = ชุดเดิมใน lib)
  const serverTypesRef = useRef<string[] | null>(null);
  const loadedBlocks = useRef<Block[] | null>(null);
  useEffect(() => {
    // ครั้งแรก (เพิ่งเปิดตัวจัดหน้า) = iframe กำลังโหลดร่างล่าสุดอยู่แล้ว → แค่จำไว้ ไม่สั่งโหลดซ้ำ (เดิมเปิดมาโหลด 2 รอบ)
    if (!loadedBlocks.current) { loadedBlocks.current = blocksRef.current; return; }
    const live = liveRef.current;
    const st = serverTypesRef.current;
    if (previewReloadSig(loadedBlocks.current, live, st) === previewReloadSig(blocksRef.current, live, st)) return;
    loadedBlocks.current = blocksRef.current;
    autoRetried.current = false;
    setNonce((n) => n + 1);
  }, [previewVersion]);
  const reloadPreview = () => {
    loadedBlocks.current = blocksRef.current;
    autoRetried.current = false;   // กดเอง = เริ่มนับใหม่ (ลองเองได้อีก 1 ครั้ง)
    setNonce((n) => n + 1);
  };
  // ⏳ ตัวเฝ้าพรีวิว — บางครั้ง iframe ค้างขาวทั้งจอ (เจ้าของเจอ 2026-10-21 · กด ↻ แล้วขึ้น)
  //   เว็บร้านตอบ storefront-preview-loaded ทุกครั้งที่โหลดเสร็จ → ไม่ตอบใน PREVIEW_TIMEOUT_MS = ค้าง → โหลดใหม่เอง 1 ครั้ง → ยังไม่ขึ้น = บอกผู้ใช้
  const [previewPhase, setPreviewPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [showLoading, setShowLoading] = useState(false);   // ป้าย "กำลังโหลด" (โชว์เมื่อเกิน 1.2 วิ — โหลดเร็วไม่กระพริบ)
  const [loadSlow, setLoadSlow] = useState(false);          // เกิน PREVIEW_SLOW_MS
  const autoRetried = useRef(false);
  const previewAnswered = useRef(false);   // รอบโหลดนี้เว็บร้านตอบ "โหลดเสร็จ" แล้ว (ตัวจับเวลาต้องเช็ก — ไม่งั้นโหลดซ้ำทั้งที่ขึ้นแล้ว)
  // โหลดพรีวิวใหม่ = ยังไม่รู้ว่ารับค่าสดได้ไหม (รอถามใหม่ตอนโหลดเสร็จ)
  useEffect(() => {
    liveRef.current = false;
    serverTypesRef.current = null;
  }, [nonce]);
  const postLive = useCallback(() => {
    if (liveRef.current) iframeRef.current?.contentWindow?.postMessage({ type: "storefront-blocks-live", blocks: blocksRef.current }, "*");
  }, [iframeRef]);
  // แก้อะไร → ส่งไปพรีวิว (รวบเป็นครั้งเดียวต่อเฟรม — ลากแถบเลื่อนรัว ๆ ไม่ท่วม)
  const liveFrame = useRef(0);
  useEffect(() => {
    if (!liveRef.current) return;
    cancelAnimationFrame(liveFrame.current);
    liveFrame.current = requestAnimationFrame(postLive);
  }, [blocks, postLive]);

  useEffect(() => {
    const el = previewBoxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, [fullscreen, pane]);

  /* ── แก้ไขโครง ── */
  const patchBlock = useCallback((id: string, p: Record<string, unknown>) => onChange(blocksRef.current.map((b) => (b.id === id ? { ...b, ...p } : b))), [onChange]);

  const patchChild = (blockId: string, childId: string, p: Record<string, unknown>) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c) return;
    patchBlock(blockId, { [c.spec.key]: c.list.map((it) => (it.id === childId ? { ...it, ...p } : it)) });
  };

  const addSection = useCallback(
    (type: BlockType, at?: number) => {
      const cur = blocksRef.current;
      const fresh = makeBlock(type, cur.length + 1);
      const next = [...cur];
      next.splice(at ?? cur.length, 0, fresh);
      onChange(next);
      onSelect({ blockId: fresh.id });
      setPropTab("content");
      setExpanded((s) => new Set(s).add(fresh.id));
      setShowLib(false);
      setLibQuery("");
    },
    [onChange, onSelect]
  );

  const insertTemplate = useCallback(
    (tpl: Record<string, unknown>) => {
      const cur = blocksRef.current;
      const fresh = freshCopy({ ...(tpl as Block), enabled: true });
      onChange([...cur, fresh]);
      onSelect({ blockId: fresh.id });
      setPropTab("content");
      setExpanded((s) => new Set(s).add(fresh.id));
      setShowLib(false);
      setLibQuery("");
    },
    [onChange, onSelect]
  );

  const moveSectionTo = useCallback(
    (id: string, idx: number) => {
      const cur = blocksRef.current;
      const from = cur.findIndex((b) => b.id === id);
      if (from < 0 || from === idx || from + 1 === idx) return;
      const next = [...cur];
      const [moved] = next.splice(from, 1);
      next.splice(idx > from ? idx - 1 : idx, 0, moved);
      onChange(next);
      onSelect({ blockId: id });
    },
    [onChange, onSelect]
  );

  const duplicateSection = useCallback(
    (id: string) => {
      const cur = blocksRef.current;
      const i = cur.findIndex((b) => b.id === id);
      if (i < 0) return;
      const copy = freshCopy(cur[i]);
      if (copy.name) copy.name = cleanBlockName(`${copy.name} (สำเนา)`);
      const next = [...cur];
      next.splice(i + 1, 0, copy);
      onChange(next);
      onSelect({ blockId: copy.id });
    },
    [onChange, onSelect]
  );
  /** 🏷 ตั้งชื่อ Section (ว่าง / ตรงกับชื่อชนิด = ลบชื่อ กลับไปใช้ชื่อชนิด) */
  const renameSection = useCallback(
    (id: string, raw: string) => {
      const b = blocksRef.current.find((x) => x.id === id);
      if (!b) return;
      const name = cleanBlockName(raw);
      const typeLabel = SECTION_SCHEMAS[b.type]?.meta.label ?? b.type;
      // ชื่อชนิดที่โชว์ในโหมด EN ก็นับเป็น "ชื่อชนิด" (กดบันทึกโดยไม่แก้ = ไม่เก็บชื่ออังกฤษเป็นชื่อเอง)
      if (!name || name === typeLabel || name === labelEn(typeLabel)) {
        if (!("name" in b)) return;
        onChange(blocksRef.current.map((x) => { if (x.id !== id) return x; const c = { ...x }; delete c.name; return c; }));
        return;
      }
      if (name !== b.name) patchBlock(id, { name });
    },
    [onChange, patchBlock]
  );

  // 🧪 ทดสอบ A/B: Section นี้เป็นแบบ A + ทำสำเนาเป็นแบบ B ต่อท้าย (ชื่อการทดสอบเดียวกัน) → แก้แบบ B ได้เลย
  const makeAbPair = useCallback(
    (id: string) => {
      const cur = blocksRef.current;
      const i = cur.findIndex((b) => b.id === id);
      if (i < 0) return;
      const exp = cleanExpId(`ab-${cur[i].id}`) || "ab-test";
      const copy = { ...freshCopy(cur[i]), ab: { exp, variant: "B" as const } };
      const next = [...cur];
      next[i] = { ...cur[i], ab: { exp, variant: "A" as const } };
      next.splice(i + 1, 0, copy);
      onChange(next);
      onSelect({ blockId: copy.id });
    },
    [onChange, onSelect]
  );
  // เปลี่ยนชื่อการทดสอบ = เปลี่ยนทุก Section ที่อยู่ในการทดสอบเดียวกัน (ไม่งั้นคู่ A/B หลุดจากกัน)
  const renameAb = useCallback(
    (from: string, to: string) => onChange(blocksRef.current.map((b) => (abOf(b)?.exp === from ? { ...b, ab: { ...abOf(b)!, exp: to } } : b))),
    [onChange]
  );

  const removeSection = useCallback(
    async (id: string) => {
      const b = blocksRef.current.find((x) => x.id === id);
      const label = labelEn(types.find((x) => x.type === b?.type)?.label) ?? tr("บล็อก", "Block");
      // ระหว่างถาม ปิดคีย์ลัดของตัวจัดหน้า (Esc ยกเลิกป๊อป ≠ ออกจากเต็มจอ · Delete ซ้ำไม่เปิดป๊อปซ้อน)
      // ปลดหลังจบการกดปุ่มนั้นทั้งหมด (setTimeout) — ป๊อปปิดก่อนที่ window จะได้ Esc ตัวเดียวกัน
      askingRef.current = true;
      const ok = await askConfirm({ title: tr(`ลบ "${label}" ออกจากหน้า?`, `Remove "${label}" from the page?`), variant: "danger", confirmText: tr("ลบ", "Delete") }).finally(() =>
        setTimeout(() => (askingRef.current = false), 0)
      );
      if (!ok) return;
      const cur = blocksRef.current;
      onChange(cur.filter((x) => x.id !== id));
      if (selectionRef.current?.blockId === id) onSelect(null);
    },
    [onChange, onSelect, types]
  );

  const moveSection = useCallback(
    (id: string, dir: -1 | 1) => {
      const cur = blocksRef.current;
      const i = cur.findIndex((b) => b.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= cur.length) return;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      onChange(next);
    },
    [onChange]
  );

  const setVis = (id: string, key: keyof Visibility, value: boolean) => {
    const b = blocksRef.current.find((x) => x.id === id);
    if (!b) return;
    patchBlock(id, { visibility: { ...ALL_VISIBLE, ...b.visibility, [key]: value } });
  };

  /** 🗂 ผืนแบบแฟ้มซ้อน: แฟ้มที่เปิดอยู่ในพรีวิว (เว็บร้านส่ง storefront-canvas-folder) → ชิ้นใหม่ลงแฟ้มนั้น */
  const canvasFolderRef = useRef(new Map<string, string>());
  const intoOpenFolder = (b: Block, item: ChildBlock): ChildBlock =>
    b.type === "canvas" && b.folderMode === true ? { ...item, folder: canvasFolderRef.current.get(b.id) ?? String(b.folderStart ?? "1") } : item;

  /** option = ปุ่มเพิ่มแบบอื่นของ schema (ChildSpec.addOptions เช่น ＋ เพิ่มกรอบ) · ไม่ส่ง = ชิ้นเปล่าแบบเดิม */
  const addChild = (blockId: string, option?: ChildAddOption) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c || c.list.length >= c.spec.max) return;
    const item: ChildBlock = intoOpenFolder(b, { id: newChildId(c.spec.key), enabled: true, ...newChildValues(c.spec, option) });
    patchBlock(blockId, { [c.spec.key]: [...c.list, item] });
    setExpanded((s) => new Set(s).add(blockId));
    onSelect({ blockId, childId: item.id });
    setPropTab("content");
  };

  const layerChild = (blockId: string, childId: string, to: "front" | "back" | "up" | "down") => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c) return;
    patchBlock(blockId, { [c.spec.key]: reorderLayer(c.list, childId, to) });
  };

  const duplicateChild = (blockId: string, childId: string) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c || c.list.length >= c.spec.max) return;
    const i = c.list.findIndex((it) => it.id === childId);
    const copy: ChildBlock = { ...deepCopy(c.list[i]), id: newChildId(c.spec.key) };
    // ผืนผ้าใบ: สำเนาเลื่อนเยื้องนิดหน่อย จะได้เห็นว่ามีสองชิ้น (ไม่ทับกันสนิท)
    if (b.type === "canvas") {
      copy.x = (Number(copy.x) || 0) + 24;
      copy.y = (Number(copy.y) || 0) + 24;
      if (b.mobileMode === "custom" && Number(copy.mw) > 0) {
        copy.mx = (Number(copy.mx) || 0) + 12;
        copy.my = (Number(copy.my) || 0) + 12;
      }
      // สำเนาชิ้นเดียว = ไม่อยู่ในกลุ่มเดิม (ไม่งั้นคลิกแล้วเลือกติดไปทั้งกลุ่ม)
      copy.group = "";
      copy.locked = false;
    }
    const next = [...c.list];
    next.splice(i + 1, 0, copy);
    patchBlock(blockId, { [c.spec.key]: next });
    onSelect({ blockId, childId: copy.id });
  };

  const removeChild = (blockId: string, childId: string) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c) return;
    patchBlock(blockId, { [c.spec.key]: c.list.filter((it) => it.id !== childId) });
    if (selectionRef.current?.childId === childId) onSelect({ blockId });
  };

  const moveChildTo = (blockId: string, childId: string, idx: number) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c) return;
    const from = c.list.findIndex((it) => it.id === childId);
    if (from < 0 || from === idx || from + 1 === idx) return;
    const next = [...c.list];
    const [moved] = next.splice(from, 1);
    next.splice(idx > from ? idx - 1 : idx, 0, moved);
    patchBlock(blockId, { [c.spec.key]: next });
  };

  /* ── ผืนผ้าใบอิสระ: ส่งข้อมูลเข้าพรีวิวสด + รับตำแหน่งที่ลากในพรีวิวกลับมา (components/website-canvas-tools.tsx) ── */
  const [canvasEditor, setCanvasEditor] = useState<CanvasEditorTarget | null>(null);
  const canvasEditorRef = useRef(canvasEditor);
  canvasEditorRef.current = canvasEditor;
  useCanvasBridge({
    blocks,
    blocksRef,
    iframeRef,
    patchBlock,
    removeChild,
    duplicateChild,
    onUndo: toolbar?.onUndo,
    onRedo: toolbar?.onRedo,
    // ดับเบิลคลิกผืนในพรีวิว = เปิดแก้เต็มจอ · ปุ่มเปลี่ยนรูป/ลิงก์บนแถบลอย = เปิดป๊อปอัปไปที่หน้าต่างนั้นเลย
    onOpen: (blockId) => setCanvasEditor({ blockId }),
    onAction: (blockId, childId, action) => {
      onSelect({ blockId, childId });
      setCanvasEditor({ blockId, childId, action });
    },
    // เลือกหลายชิ้นในพรีวิวเล็ก: แผงขวาโชว์ชิ้นหลัก (ตัวท้าย) · ทำสำเนาหลายชิ้นแล้วเลือกชุดสำเนา
    onMulti: (blockId, ids) => {
      if (ids.length > 1) onSelect({ blockId, childId: ids[ids.length - 1] });
    },
  });

  /** ใส่ชิ้นใหม่ลงผืน (ป๊อปอัปเต็มจอสร้างชิ้นเอง) แล้วเลือกให้ */
  const insertChild = (blockId: string, item: ChildBlock) => {
    const b = blocksRef.current.find((x) => x.id === blockId);
    const c = b && childrenOf(b);
    if (!b || !c || c.list.length >= c.spec.max) return;
    patchBlock(blockId, { [c.spec.key]: [...c.list, intoOpenFolder(b, item)] });
    setExpanded((x) => new Set(x).add(blockId));
    onSelect({ blockId, childId: item.id });
  };

  /** ctx ของฟอร์ม + รายชื่อ Section ในหน้านี้ (ช่อง "กดแล้วไปที่ → เลื่อนไปส่วนอื่นในหน้านี้") */
  const formCtx = useMemo<SchemaFormContext>(
    () => ({
      ...ctx,
      sections: blocks.map((b, i) => ({ id: b.id, label: `${i + 1}. ${blockDisplayName(b)} — ${blockSummary(b as unknown as Record<string, unknown>)}`.slice(0, 80) })),
    }),
    [ctx, blocks]
  );

  /* ── พรีวิว ↔ ตัวจัดหน้า ── */
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      // พรีวิวในหน้าใหญ่คุยกับ SectionStudio เอง (ไม่ให้ไปทับสถานะพรีวิวหลัก เช่น ตำแหน่งเลื่อน/สถานะโหลด)
      if (e.source && e.source === studioFrameRef.current?.contentWindow) return;
      const d = e.data as { type?: string; blockId?: string; childId?: string; y?: number; data?: string; beforeId?: string | null } | null;
      if (!d?.type) return;
      if (d.type === "storefront-block-click" && d.blockId) {
        onSelect({ blockId: d.blockId, childId: d.childId ?? null });
        setPropTab("content");
        if (d.childId) setExpanded((s) => new Set(s).add(d.blockId!));
        document.getElementById(`blk-${d.childId ?? d.blockId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      if ((d.type === "storefront-decor-select" || d.type === "storefront-decor-change") && d.blockId && typeof (d as { id?: unknown }).id === "string") {
        // 🎀 กด/ลาก/ย่อขยาย/หมุนของตกแต่งในพรีวิว → เลือก Section + เปิดแท็บตกแต่ง + แก้ค่าที่ส่งมา (x/y/w เป็น % ของ Section · size px · rotate องศา)
        const id = (d as { id: string }).id;
        const blk = blocksRef.current.find((b) => b.id === d.blockId);
        if (!blk) return;
        onSelect({ blockId: blk.id, childId: null });
        setPropTab("style");
        setDecorSel(id);
        setDecorTabReq((n) => n + 1);
        if (d.type === "storefront-decor-change") {
          const st = (blk.style ?? {}) as Partial<BlockStyle>;
          const p = d as { x?: unknown; y?: unknown; w?: unknown; size?: unknown; rotate?: unknown };
          const has = (v: unknown) => v != null && v !== "" && Number.isFinite(Number(v));
          const fit = (v: unknown, lo: number, hi: number, dp = 10) => Math.max(lo, Math.min(hi, Math.round(Number(v) * dp) / dp));
          const upd: Record<string, number> = {};
          if (has(p.x) && has(p.y)) Object.assign(upd, { x: fit(p.x, -20, 120), y: fit(p.y, -20, 120) });
          if (has(p.w)) upd.w = fit(p.w, 0.5, 100);
          if (has(p.size)) upd.size = fit(p.size, 10, 240, 1);
          if (has(p.rotate)) upd.rotate = fit(p.rotate, -180, 180, 1);
          // 📱 ลากบนจอไหน = แก้ของจอนั้น (เว็บร้านบอก device · แท็บเล็ต/มือถือแก้ครั้งแรก = เริ่มปรับแยกจากค่าคอม)
          const dev = (d as { device?: unknown }).device;
          const screen: DecorScreen = dev === "tablet" || dev === "mobile" ? dev : "desktop";
          if (Array.isArray(st.decor) && Object.keys(upd).length)
            patchBlock(blk.id, { style: { ...st, decor: st.decor.map((it) => (it.id === id ? patchDecorPlace(it, screen, upd) : it)) } });
        }
        return;
      }
      if (d.type === "storefront-canvas-folder" && d.blockId) {
        // 🗂 ผืนแบบแฟ้มซ้อน: เปิดแฟ้มไหนอยู่ในพรีวิว (ตัวจัดหน้า/ป๊อปแก้เต็มจอ) → ชิ้นใหม่ลงแฟ้มนั้น (intoOpenFolder)
        const fo = String((d as { folder?: unknown }).folder ?? "");
        if (/^[1-6]$/.test(fo)) canvasFolderRef.current.set(d.blockId, fo);
        return;
      }
      if (d.type === "storefront-child-place" && d.blockId && d.childId) {
        // ⬚ ลาก/ย่อขยายชิ้นในพรีวิว (เช่น กรอบล่องหนของ Section ข้อความใหญ่) → แก้ x/y/w/h (% ของ Section) ของชิ้นนั้น
        //    ของกลาง: ใช้ได้กับชิ้นย่อยทุกชนิดที่มีช่อง x/y/w/h · บีบค่าตามช่วงของช่องใน schema
        const blk = blocksRef.current.find((b) => b.id === d.blockId);
        const c = blk && childrenOf(blk);
        if (!blk || !c || !c.list.some((it) => it.id === d.childId)) return;
        const upd = childPlacePatch(c.spec, d as unknown as Record<string, unknown>);
        onSelect({ blockId: blk.id, childId: d.childId });
        setPropTab("content");
        setExpanded((s) => new Set(s).add(blk.id));
        if (Object.keys(upd).length) patchBlock(blk.id, { [c.spec.key]: c.list.map((it) => (it.id === d.childId ? { ...it, ...upd } : it)) });
        return;
      }
      if (d.type === "storefront-scroll") {
        lastScrollY.current = Number(d.y) || 0;
        return;
      }
      if (d.type === "storefront-preview-loaded") {
        previewAnswered.current = true;
        setPreviewPhase("ready");
        autoRetried.current = false;
        // พรีวิวโหลดใหม่ → ไฮไลต์+เลื่อนไปที่ที่เลือกอยู่ หรือคืนตำแหน่งเลื่อนเดิม
        const sel = selectionRef.current;
        const win = iframeRef.current?.contentWindow;
        // บอกพรีวิวว่าอยู่ในตัวจัดหน้า → คลิก Section = เลือก (ถ้าไม่บอก = พรีวิวธรรมดา คลิกสินค้าแล้วเปิดหน้าสินค้าได้)
        win?.postMessage({ type: "storefront-edit-mode", on: true }, "*");
        win?.postMessage({ type: "storefront-ui-scale", scale: scaleRef.current }, "*");
        if (sel) win?.postMessage({ type: "storefront-select-block", blockId: sel.blockId, childId: sel.childId ?? null }, "*");
        else if (lastScrollY.current > 0) win?.postMessage({ type: "storefront-restore-scroll", y: lastScrollY.current }, "*");
        // ถามว่ารับค่าสดได้ไหม (เว็บร้านรุ่นใหม่ตอบ storefront-live-ready)
        win?.postMessage({ type: "storefront-live-hello" }, "*");
        return;
      }
      if (d.type === "storefront-live-ready") {
        liveRef.current = true;
        const st = (d as { serverTypes?: unknown }).serverTypes;
        serverTypesRef.current = Array.isArray(st) ? st.filter((x): x is string => typeof x === "string") : null;
        // พรีวิวโหลดร่างที่บันทึกไว้ — ส่งของล่าสุด (ที่อาจแก้ต่อระหว่างโหลด) ไปทับทันที
        postLive();
        const sel = selectionRef.current;
        if (sel) window.setTimeout(() => iframeRef.current?.contentWindow?.postMessage({ type: "storefront-select-block", blockId: sel.blockId, childId: sel.childId ?? null }, "*"), 50);
        return;
      }
      if (d.type === "storefront-drop" && typeof d.data === "string") {
        // วางของที่ลากมาจากคลัง/ต้นไม้/หูจับในพรีวิว ลง "ก่อนหน้า" Section ที่ beforeId (null = ท้ายสุด)
        const cur = blocksRef.current;
        const at = d.beforeId ? cur.findIndex((b) => b.id === d.beforeId) : cur.length;
        const idx = at < 0 ? cur.length : at;
        if (d.data.startsWith("website-new:")) {
          const type = d.data.slice("website-new:".length) as BlockType;
          if (SECTION_SCHEMAS[type]) addSection(type, idx);
        } else if (d.data.startsWith("website-move:")) {
          moveSectionTo(d.data.slice("website-move:".length), idx);
        }
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [onSelect, iframeRef, addSection, moveSectionTo, postLive, patchBlock]);

  // 🎀 ชิ้นตกแต่งที่เลือก → พรีวิวตีกรอบให้เห็น (เฉพาะโหมดจัดหน้า)
  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: "storefront-decor-focus", blockId: selection?.blockId ?? null, id: decorSel }, "*");
  }, [decorSel, selection?.blockId, iframeRef]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: "storefront-select-block", blockId: selection?.blockId ?? null, childId: selection?.childId ?? null }, "*");
  }, [selection, iframeRef]);
  // Section ที่เพิ่ม/ย้ายสด ๆ ยังไม่มีกรอบเลือก → เลือกซ้ำหลังพรีวิววาดเสร็จ (เฉพาะตอนลำดับ/จำนวน Section เปลี่ยน)
  const idsSig = blocks.map((b) => b.id).join(",");
  useEffect(() => {
    if (!liveRef.current || !selection) return;
    const t = window.setTimeout(() => iframeRef.current?.contentWindow?.postMessage({ type: "storefront-select-block", blockId: selection.blockId, childId: selection.childId ?? null }, "*"), 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsSig]);

  /* ── คีย์ลัด ── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (askingRef.current || studioRef.current) return;
      if (e.key === "Escape") {
        if (fullscreen) setFullscreen(false);
        setMenu(null);
        setShowLib(false);
        setShowIssues(false);
        setShowChanges(false);
        return;
      }
      // e.defaultPrevented = ชิ้นในหน้าจัดการปุ่มนี้ไปแล้ว (เช่น แผงชั้นกลาง Delete/Ctrl+G) — ไม่ลบซ้ำ
      if (inInput(e.target) || showAi || e.defaultPrevented) return;
      // ป๊อปอัปแก้ผืนเปิดอยู่ → ลูกศรไม่ใช่ "เลือก Section ก่อน/ถัดไป" (ไม่งั้นกดแล้วหลุดจากชิ้นที่แก้)
      if (canvasEditorRef.current && e.key.startsWith("Arrow")) return;
      const sel = selectionRef.current;
      const cur = blocksRef.current;
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "d" && sel) {
        e.preventDefault();
        if (sel.childId) duplicateChild(sel.blockId, sel.childId);
        else duplicateSection(sel.blockId);
        return;
      }
      if (e.key === "Delete" && sel) {
        e.preventDefault();
        if (sel.childId) removeChild(sel.blockId, sel.childId);
        else removeSection(sel.blockId);
        return;
      }
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && cur.length && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const i = sel ? cur.findIndex((b) => b.id === sel.blockId) : -1;
        const j = e.key === "ArrowUp" ? Math.max(0, i - 1) : Math.min(cur.length - 1, i + 1);
        onSelect({ blockId: cur[j].id });
        document.getElementById(`blk-${cur[j].id}`)?.scrollIntoView({ block: "nearest" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, showAi, duplicateSection, removeSection, onSelect]);

  /* ── ลากวางด้วย pointer ── */
  const endDrag = () => {
    setDrag(null);
    setOverIdx(null);
    setChildOver(null);
    setOverPreview(false);
    targetRef.current = {};
  };

  /** เริ่มจับลาก (กดค้างแล้วขยับเกิน 5px ถึงถือว่าลาก — กดเฉย ๆ ยังเป็นคลิกปกติ) */
  const startDrag = (e: React.PointerEvent, d: Drag) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button,input,select,textarea,a")) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let active = false;
    let wasOverPreview = false;
    const post = (msg: Record<string, unknown>) => iframeRef.current?.contentWindow?.postMessage(msg, "*");
    const inRect = (x: number, y: number, r?: DOMRect) => !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    const indexAt = (rows: HTMLElement[], y: number) => {
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return i;
      }
      return rows.length;
    };

    const move = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        active = true;
        didDragRef.current = true;
        setDrag(d);
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";
      }
      ev.preventDefault();
      const x = ev.clientX;
      const y = ev.clientY;
      setGhost({ x, y });
      const t: DropTarget = {};
      const list = treeListRef.current;
      if (list && inRect(x, y, list.getBoundingClientRect())) {
        const r = list.getBoundingClientRect();
        if (y < r.top + 28) list.scrollTop -= 10;
        else if (y > r.bottom - 28) list.scrollTop += 10;
        if (d.kind === "child") {
          const rows = [...list.querySelectorAll<HTMLElement>(`[data-child-of="${d.blockId}"]`)];
          if (rows.length) t.child = { blockId: d.blockId, idx: indexAt(rows, y) };
        } else {
          t.tree = indexAt([...list.querySelectorAll<HTMLElement>("[data-row]")], y);
        }
      } else if (d.kind !== "child" && previewSrc && inRect(x, y, previewBoxRef.current?.getBoundingClientRect())) {
        const fr = iframeRef.current?.getBoundingClientRect();
        if (fr) {
          t.preview = true;
          post({ type: "storefront-drag-at", x: (x - fr.left) / scaleRef.current, y: (y - fr.top) / scaleRef.current });
        }
      }
      if (wasOverPreview && !t.preview) post({ type: "storefront-drag-leave" });
      wasOverPreview = !!t.preview;
      targetRef.current = t;
      setOverIdx(t.tree ?? null);
      setChildOver(t.child ?? null);
      setOverPreview(!!t.preview);
    };

    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      if (!active) return;
      const t = targetRef.current;
      if (d.kind === "child") {
        if (t.child) moveChildTo(d.blockId, d.childId, t.child.idx);
      } else if (t.tree != null) {
        if (d.kind === "new") addSection(d.type, t.tree);
        else moveSectionTo(d.id, t.tree);
      } else if (t.preview) {
        post({ type: "storefront-drag-drop", data: d.kind === "new" ? `website-new:${d.type}` : `website-move:${d.id}` });
        if (d.kind === "new") {
          setShowLib(false);
          setLibQuery("");
        }
      }
      endDrag();
      setTimeout(() => {
        didDragRef.current = false;
      }, 0);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** เส้นบอกตำแหน่งวางในต้นไม้ (เฉพาะตอนลาก Section) */
  const dropLine = (idx: number) => {
    if (!drag || drag.kind === "child") return null;
    const active = overIdx === idx;
    return (
      <li className={`rounded transition-all ${active ? "h-7 border-2 border-dashed border-blue-500 bg-blue-50 flex items-center justify-center" : "h-1.5"}`}>
        {active && <span className="text-[10px] font-medium text-blue-600">{t("วางตรงนี้", "Drop here")}</span>}
      </li>
    );
  };

  /* ── ให้ AI ช่วย ── */
  const aiPrompt = useMemo(() => buildAiPrompt({ shopName: ctx.shopName ?? ctx.shopSlug, categories: ctx.categories, brief: aiBrief.trim() || undefined }), [ctx, aiBrief]);
  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(aiPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ผู้ใช้เลือกข้อความเองได้ */
    }
  };
  const importAiJson = () => {
    setAiError(null);
    let raw = aiJson.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    if (start >= 0 && end > start) raw = raw.slice(start, end + 1);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setAiError(t("อ่าน JSON ไม่ออก — ให้ AI ตอบเป็น JSON array ล้วน ๆ (เริ่มด้วย [ จบด้วย ])", "Can't read the JSON — ask the AI to reply with a plain JSON array only (start with [ and end with ])"));
      return;
    }
    const list = Array.isArray(parsed) ? parsed : [parsed];
    const known = list.filter((b) => b && typeof b === "object" && SECTION_SCHEMAS[String((b as { type?: string }).type)]);
    if (!known.length) {
      setAiError(t("ไม่พบ Section ชนิดที่ระบบรู้จักใน JSON นี้ (ดูรายการชนิดในคำสั่ง)", "No known section types found in this JSON (see the type list in the prompt)"));
      return;
    }
    const fresh = normalizeBlocks(known).map((b) => {
      const copy = deepCopy(b as unknown as Block);
      copy.id = uidCopy(copy.type);
      const c = childrenOf(copy);
      if (c) copy[c.spec.key] = c.list.map((it) => ({ ...it, id: newChildId(c.spec.key) }));
      return copy;
    });
    onChange([...blocks, ...fresh]);
    onSelect({ blockId: fresh[0].id });
    setShowAi(false);
    setAiJson("");
    if (known.length < list.length) toast.warning(t(`เพิ่ม ${fresh.length} Section แล้ว · ข้าม ${list.length - known.length} ก้อนที่ระบบไม่รู้จัก`, `Added ${fresh.length} sections · skipped ${list.length - known.length} unknown items`));
  };

  /* ── คลัง Section ── */
  const allowedTypes = useMemo(() => new Set<string>(types.map((t) => t.type)), [types]);
  const grouped = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    const hit = types.filter((t) => !q || t.label.toLowerCase().includes(q) || t.hint.toLowerCase().includes(q) || t.type.includes(q) || labelEn(t.label).toLowerCase().includes(q) || labelEn(t.hint).toLowerCase().includes(q));
    const map = new Map<string, BlockTypeInfo[]>();
    for (const t of hit) {
      const g = t.group ?? "อื่น ๆ";
      map.set(g, [...(map.get(g) ?? []), t]);
    }
    const order = [...SECTION_GROUP_ORDER, ...[...map.keys()].filter((g) => !SECTION_GROUP_ORDER.includes(g))];
    return order.filter((g) => map.has(g)).map((g) => [g, map.get(g)!] as const);
  }, [types, libQuery]);
  /** ⭐ การ์ดสำเร็จรูป (SECTION_PRESETS) ต่อกลุ่ม — โชว์เมื่อร้านใช้ชนิดนั้นได้ */
  const presetsByGroup = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    const map = new Map<string, SectionPreset[]>();
    for (const pr of SECTION_PRESETS) {
      if (!allowedTypes.has(pr.type)) continue;
      if (q && !pr.label.toLowerCase().includes(q) && !pr.hint.toLowerCase().includes(q) && !pr.id.includes(q)) continue;
      map.set(pr.group, [...(map.get(pr.group) ?? []), pr]);
    }
    return map;
  }, [allowedTypes, libQuery]);
  /** กดการ์ดสำเร็จรูป = Section ชนิดนั้น + ค่าตั้งต้นของการ์ด (ผ่านตัวทำความสะอาด) ต่อท้ายหน้า */
  const addPreset = (pr: SectionPreset) => {
    const base = makeBlock(pr.type as BlockType, blocksRef.current.length + 1) as unknown as Record<string, unknown>;
    const [b] = normalizeBlocks([{ ...base, ...pr.values() }]);
    if (b) insertTemplate(b as unknown as Record<string, unknown>);
  };

  /**
   * 🗂 แกลเลอรีแบบแฟ้ม → แฟ้มวางอิสระ (lib/website-folder-convert) — วางแทนที่ Section เดิมตรงตำแหน่งเดิม (↶ ย้อนกลับได้)
   *   หัวข้อ Section เดิม → Section ข้อความด้านบน · รูปลักษณ์ (รวมของตกแต่ง Section) ติดไปด้วย
   */
  const convertToFolders = async (b: Block) => {
    const g = b as unknown as Record<string, unknown>;
    const ok = await askConfirm({
      title: t("แปลงเป็น 🗂 แฟ้มวางอิสระ?", "Convert to 🗂 Free folders?"),
      message: t(
        "รูป/คลิป หัวข้อ คำอธิบาย ลิงก์ ป้ายบนหู สีแฟ้ม และหน้าตาแฟ้มทั้งหมด ย้ายไปครบ — จากนั้นแต่ละแฟ้มเพิ่มข้อความ รูป วิดีโอ ปุ่ม ของตกแต่ง ได้อิสระ · Section แกลเลอรีเดิมถูกแทนที่ (กด ↶ ย้อนกลับได้ · ยังไม่ขึ้นเว็บจนกว่าจะเผยแพร่)",
        "Images/clips, titles, descriptions, links, tab labels, folder colors and the whole folder look all move over — then each folder can freely get text, images, video, buttons, decorations · the original gallery section is replaced (↶ to undo · not live until you publish)",
      ),
      confirmText: t("แปลงเลย", "Convert"),
    });
    if (!ok) return;
    // ช่องที่ใช้รูปจากสินค้า (ไม่ได้ใส่รูปเอง) → หารูปแรก/ชื่อ/ลิงก์ของสินค้า
    let products: FolderProduct[] = [];
    const items = Array.isArray(g.items) ? (g.items as Record<string, unknown>[]) : [];
    if (items.some((it) => Array.isArray(it.code) && it.code.length && !it.imageKey)) {
      try {
        // รูปแรกแบบเดียวกับหน้าเว็บ (เว็บร้าน gallery-items: รูปรุ่นก่อน แล้วค่อยรูปสินค้า)
        const j = await loadStorefrontProducts<{ code: string; name?: string; slug?: string; images?: string[]; parentImages?: string[] }>(ctx.shopSlug);
        products = (j.products ?? []).map((p) => ({ code: p.code, name: p.name, slug: p.slug, imageKey: [...(p.parentImages ?? []), ...(p.images ?? [])].map(keyFromUrl).find(Boolean) ?? null }));
      } catch {
        /* หาไม่ได้ = ช่องนั้นถูกข้ามพร้อมคำเตือน */
      }
    }
    const res = galleryFoldersToCanvas(g, products);
    const cur = blocksRef.current;
    const at = cur.findIndex((x) => x.id === b.id);
    if (at < 0) return;
    const seq = cur.length + 1;
    const [canvas] = normalizeBlocks([{ ...(makeBlock("canvas", seq) as unknown as Record<string, unknown>), ...res.canvas, style: g.style, visibility: g.visibility, enabled: g.enabled !== false }]);
    const heading = res.heading ? normalizeBlocks([{ ...(makeBlock("rich-text", seq + 1) as unknown as Record<string, unknown>), ...res.heading }])[0] : null;
    if (!canvas) return;
    const fresh = canvas as unknown as Block;
    onChange([...cur.slice(0, at), ...(heading ? [heading as unknown as Block] : []), fresh, ...cur.slice(at + 1)]);
    onSelect({ blockId: fresh.id });
    setPropTab("content");
    setExpanded((x) => new Set(x).add(fresh.id));
    toast.success(t(`แปลงเป็นแฟ้มวางอิสระแล้ว (${res.folders} แฟ้ม) — กด "✏️ แก้แบบเต็มจอ" แล้วเปิดแฟ้มไหน ของใหม่ลงแฟ้มนั้น`, `Converted to free folders (${res.folders} folders) — tap "✏️ Full-screen edit"; new items go into whichever folder is open`));
    for (const w of res.warnings) toast.warning(w);
  };

  /* ── สิ่งที่เลือก ── */
  const selBlock = selection ? blocks.find((b) => b.id === selection.blockId) ?? null : null;
  const selChild = selBlock && selection?.childId ? childrenOf(selBlock)?.list.find((it) => it.id === selection.childId) ?? null : null;
  const selSchema = selBlock ? SECTION_SCHEMAS[selBlock.type] : null;
  // สี/ฟอนต์ของธีมร้าน → จุดสี/ตัวอย่างฟอนต์ในแผง 🔤 ตัวอักษร
  const shopLook = useShopTheme(ctx.shopSlug);
  const errors = (toolbar?.issues ?? []).filter((i) => i.level === "error");
  const warnings = (toolbar?.issues ?? []).filter((i) => i.level === "warning");
  const hasChanges = !!toolbar?.changes && (toolbar.changes.added.length > 0 || toolbar.changes.removed.length > 0 || toolbar.changes.changed.length > 0);

  /* ── 🌐 2 ภาษา (ของกลาง lib/website-i18n + components/bilingual-field) ── */
  const pageSlots = useMemo(() => collectTextSlots(blocks), [blocks]);
  const pageCov = coverageOf(pageSlots);
  const selSlots = useMemo(
    () => (selBlock ? collectTextSlots(blocks, { blockId: selBlock.id, childId: selChild?.id }) : []),
    [blocks, selBlock, selChild],
  );
  /** ส่วนที่ยังขาดอังกฤษ แยกตาม Section (โชว์ในป๊อป 🌐 ของทั้งหน้า) */
  const missingBySection = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of pageSlots) if (s.status === "empty" || s.status === "stale") m.set(s.blockId, (m.get(s.blockId) ?? 0) + 1);
    return blocks.filter((b) => m.has(b.id)).map((b) => ({ id: b.id, label: blockDisplayName(b), icon: SECTION_SCHEMAS[b.type]?.meta.icon ?? "🧩", n: m.get(b.id)! }));
  }, [pageSlots, blocks]);

  /**
   * แปลช่องที่ยังไม่มีอังกฤษ + ช่องที่ไทยเปลี่ยนหลังแปล (ช่องที่แปล/แก้เองไว้แล้วไม่ถูกทับ)
   * ผลติดป้าย "AI แปล · รอตรวจ" · ใส่ลงโครงหน้าทีเดียว (undo ครั้งเดียวกลับได้หมด)
   * scope = ปุ่มไหนกด (โชว์ "กำลังแปล…" / ข้อผิดพลาด ถูกที่)
   */
  const translateMissing = async (slots: TextSlot[], scope: string) => {
    const todo = slots.filter((s) => s.status === "empty" || s.status === "stale");
    if (!todo.length) return;
    setTxBusy(scope);
    setTxError(null);
    try {
      const texts: string[] = [];
      const at = todo.map((s) => {
        const src = slotSourceTexts(s);
        texts.push(...src);
        return [texts.length - src.length, src.length] as const;
      });
      const out = await translateContent(texts, "en", { place: "website" });
      const results = todo.map((slot, k) => ({ slot, en: slotValueFrom(slot, out.slice(at[k][0], at[k][0] + at[k][1])) })).filter((r) => hasText(r.en));
      if (!results.length) throw new Error(t("แปลไม่สำเร็จ ลองใหม่อีกครั้ง", "Translation failed, please try again"));
      onChange(applySlotTranslations(blocksRef.current, results, true));
      if (results.length < todo.length) setTxError({ scope, msg: t(`แปลได้ ${results.length}/${todo.length} ช่อง — กดอีกครั้งเพื่อแปลส่วนที่เหลือ`, `Translated ${results.length}/${todo.length} fields — tap again to translate the rest`) });
    } catch (e) {
      setTxError({ scope, msg: e instanceof Error ? e.message : t("แปลไม่สำเร็จ", "Translation failed") });
    } finally {
      setTxBusy(null);
    }
  };
  const txBar = (slots: TextSlot[], scope: string, className = "") =>
    slots.length > 0 && (
      <TranslationBar
        className={className}
        coverage={coverageOf(slots)}
        busy={txBusy === scope}
        error={txError?.scope === scope ? txError.msg : null}
        onTranslateMissing={() => void translateMissing(slots, scope)}
      />
    );

  /** 🌐 แผงแก้ภาษาอังกฤษ → พรีวิวหน้า /en ของเว็บร้าน (สลับกลับไทย = กลับหน้าเดิม) */
  const shownSrc = previewSrc && contentLang === "en" ? previewInEnglish(previewSrc) : previewSrc;
  // src เปลี่ยน (โหลดใหม่/สลับภาษา) = เริ่มเฝ้าใหม่
  useEffect(() => {
    if (!shownSrc) return;
    previewAnswered.current = false;
    setPreviewPhase("loading");
    setShowLoading(false);
    setLoadSlow(false);
    const tShow = window.setTimeout(() => setShowLoading(true), 1200);
    const tSlow = window.setTimeout(() => setLoadSlow(true), PREVIEW_SLOW_MS);
    const tDead = window.setTimeout(() => {
      if (previewAnswered.current) return;   // ขึ้นแล้ว
      if (!autoRetried.current) { autoRetried.current = true; setNonce((n) => n + 1); }   // ค้าง → โหลดใหม่เอง 1 ครั้ง
      else setPreviewPhase((p) => (p === "loading" ? "failed" : p));
    }, PREVIEW_TIMEOUT_MS);
    return () => { window.clearTimeout(tShow); window.clearTimeout(tSlow); window.clearTimeout(tDead); };
  }, [nonce, shownSrc]);

  const dev = DEVICES.find((d) => d.k === device)!;
  const scale = zoom === "fit" ? Math.min(1, (boxW - 16) / dev.w) : zoom;
  scaleRef.current = scale;
  // พรีวิวย่ออยู่ → บอกเว็บร้านให้ขยายแถบเครื่องมือของผืนผ้าใบกลับ (ส่งซ้ำตอนพรีวิวโหลดใหม่ด้วย)
  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: "storefront-ui-scale", scale }, "*");
  }, [scale, nonce, iframeRef]);

  /* ── แถบเครื่องมือ ── */
  const topbar = (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2">
      {toolbar?.leading}
      {toolbar && (
        <div className="relative">
          <button
            onClick={() => setShowChanges((v) => !v)}
            className={`text-xs px-2.5 py-1 rounded-full font-medium border ${toolbar.dirty ? "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}
            title={toolbar.dirty ? t("กดดูว่าเปลี่ยนอะไรไปบ้าง", "See what changed") : t("ตรงกับเว็บจริงแล้ว", "Matches the live site")}
          >
            {toolbar.dirty ? t("● ยังไม่เผยแพร่", "● Not published") : t("✓ เผยแพร่แล้ว", "✓ Published")}
          </button>
          {showChanges && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowChanges(false)} />
              <div className="absolute left-0 top-8 z-20 w-72 rounded-xl border border-slate-200 bg-white shadow-lg p-3 text-xs space-y-1.5">
                <p className="font-medium text-slate-800">{toolbar.dirty ? t("สิ่งที่ต่างจากเว็บจริง", "Differences from the live site") : t("ตรงกับเว็บจริงแล้ว", "Matches the live site")}</p>
                {hasChanges ? (
                  <>
                    {toolbar.changes!.added.length > 0 && <p className="text-emerald-700">{t("+ เพิ่ม:", "+ Added:")} {toolbar.changes!.added.map((x) => labelEn(x)).join(", ")}</p>}
                    {toolbar.changes!.removed.length > 0 && <p className="text-red-600">{t("− ลบ:", "− Removed:")} {toolbar.changes!.removed.map((x) => labelEn(x)).join(", ")}</p>}
                    {toolbar.changes!.changed.length > 0 && <p className="text-blue-700">{t("✎ แก้:", "✎ Edited:")} {toolbar.changes!.changed.map((x) => labelEn(x)).join(", ")}</p>}
                  </>
                ) : (
                  <p className="text-slate-500">{toolbar.dirty ? t("มีร่างที่บันทึกไว้ (เนื้อหาเหมือนที่เผยแพร่)", "A saved draft exists (content same as published)") : t("ไม่มีการเปลี่ยนแปลงค้างอยู่", "No pending changes")}</p>
                )}
                {toolbar.dirty && <p className="text-slate-400 pt-1">{t('กด "เผยแพร่" เพื่อให้ขึ้นเว็บจริง', 'Tap "Publish" to put it on the live site')}</p>}
              </div>
            </>
          )}
        </div>
      )}
      {toolbar?.statusNote && <span className="hidden md:inline text-[11px] text-slate-400">{toolbar.statusNote}</span>}
      {toolbar && <span className="text-[11px] text-slate-400">{toolbar.saving ? t("กำลังบันทึก…", "Saving…") : toolbar.savedText ?? ""}</span>}
      {toolbar && (errors.length > 0 || warnings.length > 0) && (
        <div className="relative">
          <button onClick={() => setShowIssues((v) => !v)} className={`text-[11px] px-2 py-1 rounded-full border ${errors.length ? "bg-red-50 text-red-700 border-red-200 hover:bg-red-100" : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"}`} title={t("กดดูรายละเอียด", "See details")}>
            {errors.length ? t(`⚠️ ควรแก้ ${errors.length} จุด`, `⚠️ ${errors.length} to fix`) : t(`💡 แนะนำ ${warnings.length}`, `💡 ${warnings.length} tips`)}
            {errors.length > 0 && warnings.length > 0 && t(` · เตือน ${warnings.length}`, ` · ${warnings.length} warnings`)}
          </button>
          {showIssues && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowIssues(false)} />
              <ul className="absolute left-0 top-8 z-20 w-80 rounded-xl border border-slate-200 bg-white shadow-lg p-2 space-y-1 max-h-72 overflow-y-auto">
                {toolbar.issues.map((it, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs px-1 py-1">
                    <span className={it.level === "error" ? "text-red-600" : "text-amber-600"}>{it.level === "error" ? "✕" : "!"}</span>
                    <span className="flex-1 text-slate-700">{messageEn(it.message)}</span>
                    {it.fix && (
                      <a href={it.fix} target="_blank" rel="noopener" className="text-blue-600 hover:underline whitespace-nowrap">
                        {t("ไปแก้ ↗", "Fix ↗")}
                      </a>
                    )}
                    {it.blockId && (
                      <button
                        onClick={() => {
                          onSelect({ blockId: it.blockId! });
                          setShowIssues(false);
                          setPane("props");
                          document.getElementById(`blk-${it.blockId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                        className="text-blue-600 hover:underline whitespace-nowrap"
                      >
                        {t("ไปที่", "Go")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {/* 🌐 ภาษาอังกฤษของทั้งหน้า — ความครบ + แปลที่ยังขาดทีเดียว + ไปที่ Section ที่ขาด */}
      {pageCov.total > 0 && (
        <div className="relative">
          <button
            onClick={() => setShowLang((v) => !v)}
            className={`text-[11px] px-2 py-1 rounded-full border ${contentLang === "en" ? "bg-indigo-50 text-indigo-700 border-indigo-200" : pageCov.missing ? "bg-white text-slate-600 border-slate-200 hover:bg-slate-50" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}
            title={t("ภาษาอังกฤษของหน้านี้ — กดดูส่วนที่ยังขาด / แปลทีเดียวทั้งหน้า", "English for this page — see what's missing / translate the whole page at once")}
          >
            🌐 EN {pageCov.ready}/{pageCov.total}
            {pageCov.aiPending > 0 && <span className="text-violet-700"> · {t("รอตรวจ", "to review")} {pageCov.aiPending}</span>}
          </button>
          {showLang && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowLang(false)} />
              <div className="absolute left-0 top-8 z-20 w-80 rounded-xl border border-slate-200 bg-white shadow-lg p-3 space-y-2">
                <p className="text-xs font-medium text-slate-800">{t("ภาษาอังกฤษของหน้านี้", "English for this page")}</p>
                {txBar(pageSlots, "page")}
                {missingBySection.length > 0 ? (
                  <ul className="max-h-48 overflow-y-auto space-y-0.5">
                    {missingBySection.map((s) => (
                      <li key={s.id} className="flex items-center gap-2 text-xs px-1 py-0.5">
                        <span>{s.icon}</span>
                        <span className="flex-1 min-w-0 truncate text-slate-700">{labelEn(s.label)}</span>
                        <span className="text-amber-700 tabular-nums">{t("ขาด", "missing")} {s.n}</span>
                        <button
                          onClick={() => {
                            onSelect({ blockId: s.id });
                            setPropTab("content");
                            setContentLang("en");
                            setPane("props");
                            setShowLang(false);
                          }}
                          className="text-blue-600 hover:underline whitespace-nowrap"
                        >
                          {t("ไปที่", "Go")}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-emerald-700">{t("ทุกข้อความในหน้านี้มีภาษาอังกฤษแล้ว", "All text on this page has English")}</p>
                )}
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {t(
                    'คำแปลจาก AI ติดป้าย "รอตรวจ" — อ่านแล้วกด ✓ ตรวจแล้ว หรือแก้เองได้ · ขึ้นเว็บเมื่อกด "เผยแพร่" · พรีวิวโชว์หน้า /en เมื่อสลับแผงเป็น EN · ลูกค้าเห็นเมื่อเปิด "🌐 เปิดภาษาอังกฤษบนเว็บ" ในแท็บข้อมูลร้าน',
                    'AI translations are tagged "to review" — read and tap ✓ Reviewed, or edit them yourself · goes live when you tap "Publish" · preview shows the /en page when the panel is switched to EN · customers see it once "🌐 English on website" is on in the Shop info tab',
                  )}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      <span className="flex-1" />

      {toolbar && (
        <>
          <button onClick={toolbar.onUndo} disabled={!toolbar.canUndo} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} className={iconBtn}>↶</button>
          <button onClick={toolbar.onRedo} disabled={!toolbar.canRedo} title={t("ทำซ้ำ (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")} className={iconBtn}>↷</button>
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
        </>
      )}
      {DEVICES.map((d) => (
        <button key={d.k} onClick={() => { setDevice(d.k); setPane("preview"); }} title={`${d.label} ${d.w}×${d.h}`} className={`${iconBtn} ${device === d.k ? "!bg-slate-900 !text-white !border-slate-900" : ""}`}>
          {d.icon}
        </button>
      ))}
      <select value={String(zoom)} onChange={(e) => setZoom(e.target.value === "fit" ? "fit" : (Number(e.target.value) as Zoom))} className="h-8 rounded-lg border border-slate-200 px-1.5 text-xs text-slate-700" title={t("ซูมพรีวิว", "Preview zoom")}>
        <option value="fit">{t("พอดี", "Fit")}</option>
        <option value="0.5">50%</option>
        <option value="0.75">75%</option>
        <option value="1">100%</option>
      </select>
      <button onClick={reloadPreview} title={t("โหลดพรีวิวใหม่", "Reload preview")} className={iconBtn}>↻</button>
      <button onClick={() => setFullscreen(true)} title={t("พรีวิวเต็มจอ (Esc ออก)", "Full-screen preview (Esc to exit)")} className={iconBtn}>⤢</button>
      {previewSrc && <a href={shownSrc ?? previewSrc} target="_blank" rel="noreferrer" title={t("เปิดพรีวิวในแท็บใหม่", "Open preview in new tab")} className={iconBtn}>↗</a>}
      {toolbar && (
        <>
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          {toolbar.onHistory && <button onClick={toolbar.onHistory} title={t("ประวัติเวอร์ชันที่เผยแพร่", "Published version history")} className={iconBtn}>🕘</button>}
          {toolbar.onAutoSave && (
            <label className="hidden xl:flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer" title={t("บันทึกร่างอัตโนมัติหลังหยุดแก้ 1.5 วิ แล้วพรีวิวอัปเดตเอง", "Auto-save draft 1.5 s after you stop editing, and the preview updates itself")}>
              <input type="checkbox" className="w-3.5 h-3.5 accent-blue-600" checked={toolbar.autoSave} onChange={(e) => toolbar.onAutoSave?.(e.target.checked)} />
              {t("อัตโนมัติ", "Auto")}
            </label>
          )}
          {toolbar.onDiscard && toolbar.dirty && <button onClick={toolbar.onDiscard} className="px-2.5 h-8 rounded-lg text-xs text-slate-500 hover:text-slate-800" title={t("ละทิ้งการเปลี่ยนแปลงทั้งหมด กลับไปใช้ที่เผยแพร่อยู่", "Discard all changes, go back to the published version")}>{t("ละทิ้ง", "Discard")}</button>}
          <button onClick={toolbar.onSaveDraft} disabled={toolbar.saving || toolbar.busy} className="px-3 h-8 rounded-lg border border-slate-300 text-xs text-slate-700 hover:border-slate-500 disabled:opacity-50">{t("บันทึกร่าง", "Save draft")}</button>
          <button onClick={toolbar.onPublish} disabled={toolbar.busy} className="px-4 h-8 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50">
            {toolbar.busy ? t("กำลังเผยแพร่…", "Publishing…") : toolbar.publishLabel ?? t("เผยแพร่", "Publish")}
          </button>
        </>
      )}
    </div>
  );

  /* ── พรีวิว ── */
  const previewFrame = (heightCss: string) => (
    <div ref={previewBoxRef} className="relative rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" style={{ height: heightCss }}>
      {previewSrc ? (
        <div className="w-full h-full overflow-auto py-2">
          <div style={{ width: dev.w * scale, height: dev.h * scale, margin: "0 auto", overflow: "hidden" }}>
            <iframe
              ref={iframeRef}
              src={`${shownSrc}&_r=${nonce}`}
              title={t("พรีวิวหน้าเว็บ", "Web page preview")}
              className="bg-white border-0 shadow-sm"
              style={{ width: dev.w, height: dev.h, transform: `scale(${scale})`, transformOrigin: "top left", flexShrink: 0, display: "block" }}
            />
          </div>
        </div>
      ) : (
        <div className="h-full flex flex-col items-center justify-center text-sm text-slate-400 px-6 text-center gap-1">
          <span>{t("ยังไม่ได้ผูกโดเมนเว็บกับร้านนี้", "No website domain linked to this shop yet")}</span>
          <span className="text-[11px]">{t("เมื่อเว็บร้านขึ้น Vercel แล้ว ใส่โดเมนในตาราง shop_domains พรีวิวจะขึ้นที่นี่", "Once the shop site is on Vercel, add its domain to the shop_domains table and the preview shows here")}</span>
        </div>
      )}
      {/* ⏳ กำลังโหลด (ไม่บังพรีวิว) · ❗ โหลดไม่ขึ้นหลังลองเองแล้ว → ปุ่มลองใหม่ / เปิดแท็บใหม่ */}
      {previewSrc && previewPhase === "loading" && showLoading && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full bg-slate-900/80 px-3 py-1 text-xs text-white shadow">
          <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400 align-middle" />
          {t("กำลังโหลดพรีวิว…", "Loading preview…")}{autoRetried.current ? t(" (ลองโหลดใหม่ให้แล้ว)", " (retried once)") : loadSlow ? t(" (เว็บร้านช้ากว่าปกติ)", " (shop site slower than usual)") : ""}
        </div>
      )}
      {previewSrc && previewPhase === "failed" && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/70 p-4">
          <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-4 text-center shadow-lg">
            <p className="text-sm font-medium text-slate-800">{t("พรีวิวโหลดไม่ขึ้น", "Preview failed to load")}</p>
            <p className="mt-1 text-xs text-slate-500">{t("เว็บร้านตอบช้าหรือค้าง (ลองโหลดใหม่ให้แล้ว 1 ครั้ง) — กดลองใหม่ หรือเปิดดูในแท็บใหม่", "The shop site is slow or stuck (already retried once) — tap retry or open in a new tab")}</p>
            <div className="mt-3 flex justify-center gap-2">
              <button onClick={reloadPreview} className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700">{t("↻ ลองใหม่", "↻ Retry")}</button>
              <a href={shownSrc ?? previewSrc} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50">{t("↗ เปิดในแท็บใหม่", "↗ Open in new tab")}</a>
              <button onClick={() => setPreviewPhase("ready")} className="h-8 rounded-lg px-2 text-xs text-slate-400 hover:text-slate-700" title={t("ซ่อนข้อความนี้", "Hide this message")}>{t("ปิด", "Close")}</button>
            </div>
          </div>
        </div>
      )}
      {/* แผ่นใสทับพรีวิวตอนลาก — iframe รับเหตุการณ์เมาส์เองไม่ได้ ต้องให้แผ่นนี้รับแทนแล้วส่งพิกัดเข้าไป */}
      {drag && drag.kind !== "child" && previewSrc && (
        <div className={`absolute inset-0 z-10 ${overPreview ? "ring-4 ring-inset ring-blue-500/70 bg-blue-500/5" : ""}`}>
          {overPreview && <span className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-blue-600 text-white text-xs shadow">{t(`ปล่อยเพื่อวาง ${drag.label} ตรงเส้นฟ้า`, `Release to drop ${drag.label} at the blue line`)}</span>}
        </div>
      )}
    </div>
  );

  /* ── แผงซ้าย: ต้นไม้ ── */
  const childRow = (b: Block, c: { spec: ChildSpec; list: ChildBlock[] }, it: ChildBlock, idx: number) => {
    const isSel = selection?.blockId === b.id && selection?.childId === it.id;
    const dragging = drag?.kind === "child" && drag.childId === it.id;
    const over = drag?.kind === "child" && drag.blockId === b.id && childOver?.blockId === b.id && childOver.idx === idx;
    const label = labelEn(c.spec.summary(it) || c.spec.itemLabel);
    return (
      <Fragment key={it.id}>
        {over && <li className="h-1 rounded bg-blue-500 ml-7 mr-1" />}
        <li
          id={`blk-${it.id}`}
          data-child-of={b.id}
          onPointerDown={(e) => startDrag(e, { kind: "child", blockId: b.id, childId: it.id, label, icon: c.spec.icon })}
          onClick={() => { if (didDragRef.current) return; onSelect({ blockId: b.id, childId: it.id }); setPropTab("content"); setPane("props"); }}
          className={`group ml-7 mr-1 flex items-center gap-1.5 rounded-md px-1.5 py-1 cursor-pointer text-[11px] ${dragging ? "opacity-40" : ""} ${isSel ? "bg-orange-50 text-orange-800 ring-1 ring-orange-200" : "text-slate-600 hover:bg-slate-50"}`}
        >
          <span className="cursor-grab text-slate-300 select-none" style={{ touchAction: "none" }} title={t("ลากเพื่อเรียง", "Drag to reorder")}>⠿</span>
          <span className={`flex-1 truncate ${it.enabled === false ? "line-through text-slate-400" : ""}`}>{label}</span>
          <span className="hidden group-hover:flex items-center">
            <button onClick={(e) => { e.stopPropagation(); patchChild(b.id, it.id, { enabled: it.enabled === false }); }} title={it.enabled === false ? t("แสดง", "Show") : t("ซ่อน", "Hide")} className="w-5 h-5 text-[10px] text-slate-400 hover:text-slate-800">{it.enabled === false ? "🚫" : "👁️"}</button>
            <button onClick={(e) => { e.stopPropagation(); duplicateChild(b.id, it.id); }} disabled={c.list.length >= c.spec.max} title={t("ทำสำเนา", "Duplicate")} className="w-5 h-5 text-[10px] text-slate-400 hover:text-slate-800 disabled:opacity-30">📑</button>
            <button onClick={(e) => { e.stopPropagation(); removeChild(b.id, it.id); }} title={t("ลบ", "Delete")} className="w-5 h-5 text-[10px] text-slate-400 hover:text-red-500">🗑️</button>
          </span>
        </li>
      </Fragment>
    );
  };

  const tree = (
    <div className="relative h-full flex flex-col">
      <div className="flex items-center gap-1 mb-2">
        <button onClick={() => setShowLib(true)} className="flex-1 h-8 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">{t("+ เพิ่ม Section", "+ Add section")}</button>
        <button onClick={() => setShowAi(true)} title={t("ให้ AI ช่วยออกแบบ แล้ววาง JSON กลับมา", "Let AI design it, then paste the JSON back")} className={`${iconBtn} !border-violet-200 !bg-violet-50 !text-violet-700 hover:!bg-violet-100`}>🤖</button>
      </div>

      <ul ref={treeListRef} className={`flex-1 overflow-y-auto pr-0.5 ${drag && drag.kind !== "child" ? "space-y-0" : "space-y-0.5"}`}>
        {blocks.map((b, i) => {
          const info = types.find((t) => t.type === b.type);
          const schema = SECTION_SCHEMAS[b.type];
          const c = childrenOf(b);
          const isSel = selection?.blockId === b.id && !selection.childId;
          const isOpen = expanded.has(b.id);
          const hasIssue = errors.some((x) => x.blockId === b.id);
          const label = labelEn(info?.label ?? b.type);
          const own = cleanBlockName(b.name);
          const icon = info?.icon ?? "🧩";
          return (
            <Fragment key={b.id}>
              {dropLine(i)}
              <li
                id={`blk-${b.id}`}
                onContextMenu={(e) => { e.preventDefault(); onSelect({ blockId: b.id }); setMenu({ id: b.id, x: e.clientX, y: e.clientY }); }}
                className={`rounded-lg transition ${drag?.kind === "move" && drag.id === b.id ? "opacity-40" : ""}`}
              >
                <div
                  data-row={i}
                  onPointerDown={(e) => startDrag(e, { kind: "move", id: b.id, label, icon })}
                  onClick={() => { if (didDragRef.current) return; onSelect({ blockId: b.id }); setPropTab("content"); setPane("props"); }}
                  className={`group flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 cursor-pointer ${isSel ? "bg-blue-50 ring-1 ring-blue-200" : selection?.blockId === b.id ? "bg-blue-50/40" : "hover:bg-slate-50"}`}
                >
                  <span className="cursor-grab text-slate-300 select-none text-xs" style={{ touchAction: "none" }} title={t("ลากเพื่อย้าย", "Drag to move")}>⠿</span>
                  {c ? (
                    <button
                      onClick={(e) => { e.stopPropagation(); setExpanded((s) => { const n = new Set(s); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n; }); }}
                      className="w-3.5 text-[9px] text-slate-400 hover:text-slate-800"
                      title={isOpen ? t("พับ", "Collapse") : t(`ดู${c.spec.label}`, `View ${labelEn(c.spec.label)}`)}
                    >
                      {isOpen ? "▾" : "▸"}
                    </button>
                  ) : (
                    <span className="w-3.5" />
                  )}
                  <span className="text-sm leading-none">{icon}</span>
                  <span className="flex-1 min-w-0">
                    {schema ? (
                      <span data-sec-name className="flex min-w-0 text-xs">
                        <InlineEdit
                          dense
                          compact
                          trigger="dblclick"
                          value={own || label}
                          maxLength={BLOCK_NAME_MAX}
                          editKey={renameReq?.id === b.id ? renameReq.n : 0}
                          onSave={(v) => renameSection(b.id, v)}
                          className={`${b.enabled ? "text-slate-800" : "text-slate-400 line-through"} ${isSel || own ? "font-medium" : ""}`}
                        />
                      </span>
                    ) : (
                      <span className={`block text-xs truncate ${b.enabled ? "text-slate-800" : "text-slate-400 line-through"} ${isSel ? "font-medium" : ""}`}>{label}</span>
                    )}
                    <span className="block text-[10px] text-slate-400 truncate">
                      {own && `${label} · `}
                      {schema ? labelEn(blockSummary(b)) : t("บล็อกของระบบเดิม", "Legacy block")}
                      {c && !isOpen && ` · ${labelEn(c.spec.itemLabel)} ${c.list.length}`}
                      {visibilityLabel(b.visibility) && ` · ${visibilityLabel(b.visibility)}`}
                      {abOf(b) && ` · 🧪 ${abOf(b)!.exp} ${t("แบบ", "variant")} ${abOf(b)!.variant}`}
                    </span>
                  </span>
                  {hasIssue && <span className="text-[10px] text-red-500" title={t("มีจุดที่ควรแก้", "Has issues to fix")}>●</span>}
                  <span className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button onClick={(e) => { e.stopPropagation(); patchBlock(b.id, { enabled: !b.enabled }); }} title={b.enabled ? t("ซ่อน", "Hide") : t("แสดง", "Show")} className={miniBtn}>{b.enabled ? "👁️" : "🚫"}</button>
                    <button onClick={(e) => { e.stopPropagation(); duplicateSection(b.id); }} title={t("ทำสำเนา (Ctrl+D)", "Duplicate (Ctrl+D)")} className={miniBtn}>📑</button>
                    <button onClick={(e) => { e.stopPropagation(); onSelect({ blockId: b.id }); setMenu({ id: b.id, x: e.clientX, y: e.clientY }); }} title={t("เพิ่มเติม", "More")} className={miniBtn}>⋯</button>
                  </span>
                  <span className={`group-hover:hidden w-1.5 h-1.5 rounded-full shrink-0 ${b.enabled ? "bg-emerald-500" : "bg-slate-300"}`} title={b.enabled ? t("แสดงอยู่", "Shown") : t("ซ่อนอยู่", "Hidden")} />
                </div>

                {c && isOpen && (
                  <ul className="pb-1 space-y-0.5">
                    {c.list.map((it, idx) => childRow(b, c, it, idx))}
                    {drag?.kind === "child" && drag.blockId === b.id && childOver?.blockId === b.id && childOver.idx === c.list.length && <li className="h-1 rounded bg-blue-500 ml-7 mr-1" />}
                    <li className="ml-7 flex flex-wrap gap-x-3">
                      <button onClick={() => addChild(b.id)} disabled={c.list.length >= c.spec.max} className="text-[10px] text-blue-600 hover:underline disabled:opacity-40 disabled:no-underline">
                        {t(`+ เพิ่ม${c.spec.itemLabel}`, `+ Add ${labelEn(c.spec.itemLabel)}`)} ({c.list.length}/{c.spec.max})
                      </button>
                      {c.spec.addOptions?.map((o) => (
                        <button key={o.label} onClick={() => addChild(b.id, o)} disabled={c.list.length >= c.spec.max} className="text-[10px] text-blue-600 hover:underline disabled:opacity-40 disabled:no-underline">
                          + {o.icon ? `${o.icon} ` : ""}{t(`เพิ่ม${o.label}`, `Add ${labelEn(o.label)}`)}
                        </button>
                      ))}
                    </li>
                  </ul>
                )}
              </li>
            </Fragment>
          );
        })}
        {dropLine(blocks.length)}
        {!blocks.length && (
          <li className={`rounded-xl border-2 border-dashed py-10 text-center text-xs transition ${drag && overIdx === 0 ? "border-blue-500 bg-blue-50 text-blue-600" : "border-slate-300 text-slate-400"}`}>
            {drag ? t("วางตรงนี้เพื่อเริ่มจัดหน้า", "Drop here to start building the page") : t('ยังไม่มี Section — กด "+ เพิ่ม Section"', 'No sections yet — tap "+ Add section"')}
          </li>
        )}
      </ul>
      <p className="mt-1 text-[10px] text-slate-400 leading-snug">{t("กดค้างแล้วลากเพื่อเรียง · คลิกขวาเปิดเมนู · Delete ลบ · Ctrl+D สำเนา", "Press and drag to reorder · right-click for menu · Delete to remove · Ctrl+D to duplicate")}</p>

      {/* คลัง Section — เลื่อนออกมาทับแผงซ้าย */}
      {showLib && (
        <div className="absolute inset-0 z-20 rounded-xl border border-blue-200 bg-white shadow-xl flex flex-col p-2.5">
          <div className="flex items-center gap-1.5 mb-2">
            <input className="flex-1 min-w-0 h-8 rounded-lg border border-slate-200 px-2.5 text-xs" value={libQuery} onChange={(e) => setLibQuery(e.target.value)} placeholder={t("ค้นหา เช่น รูป สินค้า คำถาม", "Search, e.g. image, product, question")} autoFocus />
            <button onClick={() => { setShowLib(false); setLibQuery(""); }} className={iconBtn} title={t("ปิด (Esc)", "Close (Esc)")}>✕</button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
            <SectionTemplateGroup shopId={ctx.shopId} query={libQuery} allowedTypes={allowedTypes} onUse={(b) => insertTemplate(b)} />
            {grouped.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">{t("ไม่พบ Section ที่ค้นหา", "No matching sections")}</p>
            ) : (
              grouped.map(([group, list]) => (
                <div key={group}>
                  <p className="text-[10px] font-medium text-slate-500 mb-1">{group === "อื่น ๆ" ? t("อื่น ๆ", "Other") : labelEn(group)}</p>
                  <div className="grid gap-1">
                    {list.map((t) => (
                      <div
                        key={t.type}
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => startDrag(e, { kind: "new", type: t.type, label: labelEn(t.label), icon: t.icon })}
                        onClick={() => { if (!didDragRef.current) addSection(t.type); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); addSection(t.type); } }}
                        title={`${labelEn(t.label)} — ${labelEn(t.hint)}\n${tr("กดเพื่อเพิ่มต่อท้าย หรือกดค้างแล้วลากไปวางในโครง/พรีวิว", "Tap to add at the end, or press and drag into the outline/preview")}`}
                        className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left cursor-grab active:cursor-grabbing select-none hover:border-blue-400 hover:bg-blue-50/40 ${drag?.kind === "new" && drag.type === t.type ? "border-blue-500 opacity-50" : "border-slate-200"}`}
                        style={{ touchAction: "none" }}
                      >
                        <span className="text-base leading-none">{t.icon}</span>
                        <span className="min-w-0">
                          <span className="block text-xs text-slate-800">{labelEn(t.label)}</span>
                          <span className="block text-[10px] text-slate-400 truncate">{labelEn(t.hint)}</span>
                        </span>
                      </div>
                    ))}
                    {presetsByGroup.get(group)?.map((pr) => (
                      <button
                        key={`preset-${pr.id}`}
                        type="button"
                        onClick={() => addPreset(pr)}
                        title={`${labelEn(pr.label)} — ${labelEn(pr.hint)}\n${t("กดเพื่อเพิ่มต่อท้าย (มีตัวอย่างให้แก้)", "Tap to add at the end (comes with sample content to edit)")}`}
                        className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 text-left hover:border-blue-400 hover:bg-blue-50/40"
                      >
                        <span className="text-base leading-none">{pr.icon}</span>
                        <span className="min-w-0">
                          <span className="block text-xs text-slate-800">
                            {labelEn(pr.label)} <span className="ml-1 rounded bg-amber-100 px-1 text-[9px] text-amber-700">{t("มีตัวอย่าง", "Sample")}</span>
                          </span>
                          <span className="block text-[10px] text-slate-400 truncate">{labelEn(pr.hint)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
          <p className="mt-2 text-[10px] text-slate-400 leading-snug">{t("กด = เพิ่มต่อท้าย · กดค้างแล้วลากไปวางในพรีวิวได้", "Tap = add at the end · press and drag to drop into the preview")}</p>
        </div>
      )}
    </div>
  );

  /* ── เมนูคลิกขวา ── */
  const menuBlock = menu ? blocks.find((x) => x.id === menu.id) ?? null : null;
  const menuIdx = menuBlock ? blocks.findIndex((x) => x.id === menuBlock.id) : -1;
  const menuItem = "w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-30 flex items-center gap-2";
  const contextMenu = menu && menuBlock && (
    <>
      <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
      <div className="fixed z-50 w-52 rounded-xl border border-slate-200 bg-white shadow-lg py-1" style={{ left: Math.max(4, Math.min(menu.x, window.innerWidth - 220)), top: Math.max(4, Math.min(menu.y, window.innerHeight - 330)) }}>
        {SECTION_SCHEMAS[menuBlock.type] && (
          <button className={menuItem} onClick={() => { setRenameReq({ id: menuBlock.id, n: Date.now() }); setMenu(null); }}>{t("🏷 ตั้งชื่อ", "🏷 Rename")} <span className="ml-auto text-slate-400">{t("ดับเบิลคลิก", "Double-click")}</span></button>
        )}
        <button className={menuItem} onClick={() => { duplicateSection(menuBlock.id); setMenu(null); }}>{t("📑 ทำสำเนา", "📑 Duplicate")} <span className="ml-auto text-slate-400">Ctrl+D</span></button>
        <button className={menuItem} onClick={() => { patchBlock(menuBlock.id, { enabled: !menuBlock.enabled }); setMenu(null); }}>{menuBlock.enabled ? t("🚫 ซ่อน Section", "🚫 Hide section") : t("👁️ แสดง Section", "👁️ Show section")}</button>
        <button className={menuItem} disabled={menuIdx <= 0} onClick={() => { moveSection(menuBlock.id, -1); setMenu(null); }}>{t("▲ เลื่อนขึ้น", "▲ Move up")}</button>
        <button className={menuItem} disabled={menuIdx >= blocks.length - 1} onClick={() => { moveSection(menuBlock.id, 1); setMenu(null); }}>{t("▼ เลื่อนลง", "▼ Move down")}</button>
        <div className="border-t border-slate-100 my-1" />
        <p className="px-3 py-0.5 text-[10px] text-slate-400">{t("แสดงบนอุปกรณ์", "Show on devices")}</p>
        {DEVICE_OPTS.map((d) => (
          <label key={d.k} className="flex items-center gap-2 px-3 py-1 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer">
            <input type="checkbox" className="w-3.5 h-3.5 accent-blue-600" checked={{ ...ALL_VISIBLE, ...menuBlock.visibility }[d.k]} onChange={(e) => setVis(menuBlock.id, d.k, e.target.checked)} />
            {d.l}
          </label>
        ))}
        <div className="border-t border-slate-100 my-1" />
        <button className={`${menuItem} !text-red-600 hover:!bg-red-50`} onClick={() => { setMenu(null); removeSection(menuBlock.id); }}>{t("🗑️ ลบ Section", "🗑️ Delete section")} <span className="ml-auto text-red-300">Delete</span></button>
      </div>
    </>
  );

  /* ── แผงขวา: คุณสมบัติ ── */
  const styleOf = (b: Block): BlockStyle => ({ ...DEFAULT_BLOCK_STYLE, ...((b.style as Partial<BlockStyle>) ?? {}) });
  const styleTouched = (st: BlockStyle) => JSON.stringify({ ...st, motion: undefined }) !== JSON.stringify({ ...DEFAULT_BLOCK_STYLE, motion: undefined });
  const motionTouched = (st: BlockStyle) => JSON.stringify({ ...DEFAULT_MOTION, ...(st.motion ?? {}) }) !== JSON.stringify(DEFAULT_MOTION);
  const tabBtn = (k: PropTab, l: string, dot?: boolean) => (
    <button onClick={() => setPropTab(k)} className={`flex-1 py-2 text-xs border-b-2 -mb-px ${propTab === k ? "border-blue-600 text-blue-700 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
      {l}
      {dot && <span className="ml-1 text-[8px] text-blue-500 align-middle" title={t("ปรับแล้ว", "Changed")}>●</span>}
    </button>
  );
  const visibilityRow = (v: Visibility | undefined, onChangeVis: (k: keyof Visibility, val: boolean) => void) => (
    <div className="pt-3 border-t border-slate-200">
      <p className="text-[11px] font-medium text-slate-500 mb-1.5">{t("แสดงบนอุปกรณ์", "Show on devices")}</p>
      <div className="flex flex-wrap gap-3">
        {DEVICE_OPTS.map((d) => (
          <label key={d.k} className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-blue-600" checked={{ ...ALL_VISIBLE, ...v }[d.k]} onChange={(e) => onChangeVis(d.k, e.target.checked)} />
            {d.l}
          </label>
        ))}
      </div>
    </div>
  );

  const abRow = (b: Block) => {
    const ab = abOf(b);
    const seg = (v: "A" | "B") => (
      <button key={v} onClick={() => ab && patchBlock(b.id, { ab: { ...ab, variant: v } })} className={`px-3 py-1 text-xs rounded-md ${ab?.variant === v ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
        {t("แบบ", "Variant")} {v}
      </button>
    );
    return (
      <div className="pt-3 border-t border-slate-200 space-y-2" data-ab-settings>
        <p className="text-[11px] font-medium text-slate-500">{t("🧪 ทดสอบ A/B", "🧪 A/B test")}</p>
        {!ab ? (
          <>
            <p className="text-[11px] text-slate-500 leading-relaxed">{t("ลองแบบใหม่โดยไม่เสี่ยง — ลูกค้าครึ่งหนึ่งเห็น Section นี้ (แบบ A) อีกครึ่งเห็นสำเนาที่แก้แล้ว (แบบ B) · ดูว่าแบบไหนขายดีกว่าที่แท็บ 📈 สถิติ", "Try a new version risk-free — half of customers see this section (variant A), the other half see an edited copy (variant B) · see which sells better in the 📈 Stats tab")}</p>
            <button onClick={() => makeAbPair(b.id)} className="w-full rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100">
              {t("🧪 สร้างแบบ B จาก Section นี้", "🧪 Create variant B from this section")}
            </button>
          </>
        ) : (
          <>
            <label className="block">
              <span className="block text-[11px] text-slate-500 mb-1">{t("ชื่อการทดสอบ (อังกฤษ/ตัวเลข · ชื่อนี้ขึ้นในแท็บสถิติ)", "Test name (English/numbers · shown in the Stats tab)")}</span>
              <input
                value={ab.exp}
                onChange={(e) => renameAb(ab.exp, e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 30))}
                className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs font-mono"
              />
            </label>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5">{seg("A")}{seg("B")}</div>
            <p className="text-[11px] text-slate-500 leading-relaxed">{t('จบการทดสอบ: ลบ Section แบบที่แพ้ แล้วกด "เลิกทดสอบ" ที่แบบที่ชนะ (ทุกคนจะเห็นแบบนั้น)', 'To end the test: delete the losing variant, then tap "Stop test" on the winner (everyone will see it)')}</p>
            <button onClick={() => patchBlock(b.id, { ab: undefined })} className="text-xs text-rose-600 hover:underline">{t("เลิกทดสอบ Section นี้", "Stop test for this section")}</button>
          </>
        )}
      </div>
    );
  };

  /* ชิ้นส่วนของแผงขวา (ใช้ร่วม: แท็บแผงขวา + หน้าใหญ่ SectionStudio) */
  const contentTopOf = (b: Block) => (
    <>
      {txBar(selSlots, b.id)}
      {b.type === "canvas" && (
        <CanvasAddBar
          onOpen={(action) => setCanvasEditor({ blockId: b.id, action })}
          count={childrenOf(b)?.list.length ?? 0}
          max={SECTION_SCHEMAS[b.type]?.children?.max ?? 60}
          mobileCustom={b.mobileMode === "custom"}
        />
      )}
      {/* 🗂 แกลเลอรีแบบแฟ้ม → แฟ้มวางอิสระ (ใส่ข้อความ/รูป/วิดีโอรายแฟ้ม) */}
      {isGalleryFolders(b as unknown as Record<string, unknown>) && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
          <p className="text-xs leading-relaxed text-slate-700">
            <b>{t("🗂 อยากใส่ข้อความ / รูป / วิดีโอ เพิ่มในแต่ละแฟ้ม?", "🗂 Want to add text / images / video to each folder?")}</b>{" "}
            {t('แปลงเป็น "แฟ้มวางอิสระ" — ของเดิมย้ายไปครบ แล้วของที่เพิ่มอยู่ในแฟ้มของมัน (ปิดแฟ้ม = ซ่อนไปด้วย)', 'Convert to "Free folders" — everything moves over, and new items live in their folder (closed folder = hidden too)')}
          </p>
          <button
            type="button"
            disabled={!allowedTypes.has("canvas")}
            onClick={() => void convertToFolders(b)}
            className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {t("🗂 แปลงเป็นแฟ้มวางอิสระ", "🗂 Convert to free folders")}
          </button>
          {!allowedTypes.has("canvas") && <p className="text-[11px] text-amber-700">{t('ร้านนี้ยังไม่ได้เปิดใช้ "ผืนผ้าใบอิสระ" (ต้องเปิดก่อนถึงแปลงได้)', 'This shop has not enabled "Free canvas" (enable it first to convert)')}</p>}
        </div>
      )}
      {/* 🎞️ การ์ดบนฉาก: ช่องใหญ่ใส่ PNG รายสินค้าของแต่ละแท็บ (ไม่มี PNG = ไม่โชว์) */}
      {b.type === "scene" && <ScenePngBoard block={b as unknown as Record<string, unknown>} shopSlug={ctx.shopSlug} onSaved={reloadPreview} />}
    </>
  );
  const contentBottomOf = (b: Block) => {
    const sch = SECTION_SCHEMAS[b.type];
    return (
      <>
        {/* 🆕 ชุดมาใหม่: รูปแทรกของชุด (ข้อมูลของชุด ไม่ใช่ของ Section — บันทึกแล้วโหลดพรีวิวใหม่) */}
        {b.type === "drop" && <DropInsertsField ctx={formCtx} which={String((b as Record<string, unknown>).which ?? "this")} onSaved={reloadPreview} />}
        {sch?.meta.manage && (
          <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] text-indigo-900">
            <span className="min-w-0 flex-1">{labelEn(sch.meta.manage.hint) ?? t("ข้อมูลของ Section นี้ตั้งค่าที่หน้าหลังบ้านแยก", "This section's data is set on a separate admin page")}</span>
            <a href={sch.meta.manage.href} target="_blank" rel="noreferrer" className="shrink-0 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700">{labelEn(sch.meta.manage.label)}</a>
          </div>
        )}
      </>
    );
  };
  const styleBodyOf = (b: Block) => (
    <div className="space-y-4">
      <StylePanel
        value={styleOf(b)}
        onChange={(style) => patchBlock(b.id, { style })}
        mode="style"
        hasHeading={sectionHasHeading(b.type)}
        theme={shopLook.theme}
        fontNames={shopLook.fontNames}
        shopId={ctx.shopId}
        decorSel={decorSel}
        onDecorSel={setDecorSel}
        decorTabReq={decorTabReq}
        screen={device}
        onScreen={setDevice}
      />
      {visibilityRow(b.visibility, (k, val) => setVis(b.id, k, val))}
      {abRow(b)}
    </div>
  );
  const motionBodyOf = (b: Block) => (
    <StylePanel
      value={styleOf(b)}
      onChange={(style) => patchBlock(b.id, { style })}
      mode="motion"
      onPlay={() => iframeRef.current?.contentWindow?.postMessage({ type: "storefront-motion-play", blockId: b.id }, "*")}
    />
  );
  /** ช่องที่โชว์อยู่ของ Section — เยอะ = ปุ่มหน้าใหญ่เด่นขึ้น */
  const selFieldCount = selBlock && selSchema ? selSchema.fields.filter((fd) => !fd.hidden && matchShowIf(fd, selBlock as unknown as Record<string, unknown>)).length : 0;

  const props = !selBlock ? (
    <div className="h-full flex flex-col items-center justify-center text-center text-sm text-slate-400 px-6 gap-1">
      <span className="text-3xl">👆</span>
      <p>{t("เลือก Section ทางซ้าย หรือคลิกในพรีวิว", "Pick a section on the left, or click in the preview")}</p>
      <p className="text-[11px]">{t("ค่าต่าง ๆ ของสิ่งที่เลือกจะมาอยู่ตรงนี้", "Settings of what you pick will show here")}</p>
    </div>
  ) : !selSchema ? (
    <div className="m-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-800">
      {t("บล็อกชนิด", "Block type")} <code>{selBlock.type}</code> {t("เป็นของระบบเดิม แก้ในตัวจัดหน้านี้ไม่ได้ (ยังอยู่บนเว็บตามเดิม)", "is from the legacy system and can't be edited in this page builder (it stays on the site as before)")}
    </div>
  ) : selChild ? (
    <div className="flex flex-col h-full">
      <div className="px-3 py-2.5 border-b border-slate-200">
        <button onClick={() => onSelect({ blockId: selBlock.id })} className="text-[11px] text-slate-500 hover:text-blue-600">← {selSchema.meta.icon} {labelEn(selSchema.meta.label)}</button>
        <div className="flex items-center gap-1 mt-0.5">
          <span className="text-base">{selSchema.children!.icon}</span>
          <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 truncate">{labelEn(selSchema.children!.itemLabelOf?.(selChild) ?? selSchema.children!.itemLabel)}: {labelEn(selSchema.children!.summary(selChild)) || "—"}</span>
          <button onClick={() => patchChild(selBlock.id, selChild.id, { enabled: selChild.enabled === false })} title={selChild.enabled === false ? t("แสดง", "Show") : t("ซ่อน", "Hide")} className={iconBtn}>{selChild.enabled === false ? "🚫" : "👁️"}</button>
          <button onClick={() => duplicateChild(selBlock.id, selChild.id)} title={t("ทำสำเนา (Ctrl+D)", "Duplicate (Ctrl+D)")} className={iconBtn}>📑</button>
          <button onClick={() => removeChild(selBlock.id, selChild.id)} title={t("ลบ (Delete)", "Delete (Delete)")} className={`${iconBtn} hover:!border-red-300 hover:!text-red-600`}>🗑️</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {txBar(selSlots, selChild.id)}
        {selBlock.type === "canvas" && (
          <CanvasItemTools
            item={selChild}
            index={childrenOf(selBlock)?.list.findIndex((it) => it.id === selChild.id) ?? 0}
            count={childrenOf(selBlock)?.list.length ?? 1}
            onLayer={(to) => layerChild(selBlock.id, selChild.id, to)}
            onPatch={(p) => patchChild(selBlock.id, selChild.id, p)}
          />
        )}
        <SchemaForm fields={selSchema.children!.fields} value={selChild} onChange={(p) => patchChild(selBlock.id, selChild.id, p)} ctx={formCtx} parent={selBlock as unknown as Record<string, unknown>} />
        {visibilityRow(selChild.visibility, (k, val) => patchChild(selBlock.id, selChild.id, { visibility: { ...ALL_VISIBLE, ...selChild.visibility, [k]: val } }))}
      </div>
    </div>
  ) : (
    <div className="flex flex-col h-full">
      <div className="px-3 pt-2.5 border-b border-slate-200">
        <div className="flex items-center gap-1">
          <span className="text-base">{selSchema.meta.icon}</span>
          <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 truncate" title={labelEn(selSchema.meta.hint)}>{labelEn(selSchema.meta.label)}</span>
          <button
            onClick={() => setStudio(true)}
            title={t(`แก้แบบหน้าใหญ่ — เห็นทุกช่องเรียงเป็นหมวด + ค้นหา + พรีวิวสด (${selFieldCount} ช่อง)`, `Edit in large view — all fields by group + search + live preview (${selFieldCount} fields)`)}
            className={`${iconBtn} ${selFieldCount >= STUDIO_SUGGEST_FIELDS ? "!border-blue-300 !bg-blue-50 !text-blue-700" : ""}`}
          >
            ⤢
          </button>
          <button onClick={() => patchBlock(selBlock.id, { enabled: !selBlock.enabled })} title={selBlock.enabled ? t("ซ่อน Section", "Hide section") : t("แสดง Section", "Show section")} className={iconBtn}>{selBlock.enabled ? "👁️" : "🚫"}</button>
          <button onClick={() => duplicateSection(selBlock.id)} title={t("ทำสำเนา (Ctrl+D)", "Duplicate (Ctrl+D)")} className={iconBtn}>📑</button>
          <button onClick={() => setTplSave(selBlock)} title={t("บันทึกเป็นแม่แบบ (ใช้ซ้ำกับหน้าอื่น/ร้านอื่น)", "Save as template (reuse on other pages/shops)")} className={iconBtn}>💾</button>
          <button onClick={() => removeSection(selBlock.id)} title={t("ลบ (Delete)", "Delete (Delete)")} className={`${iconBtn} hover:!border-red-300 hover:!text-red-600`}>🗑️</button>
        </div>
        <div data-sec-name-field className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
          <span className="shrink-0">{t("🏷 ชื่อ", "🏷 Name")}</span>
          <span className="flex-1 min-w-0 flex text-xs">
            <InlineEdit
              dense
              value={cleanBlockName(selBlock.name)}
              maxLength={BLOCK_NAME_MAX}
              placeholder={t("ตั้งชื่อไว้หาเอง (ลูกค้าไม่เห็น)", "Name it for yourself (customers don't see it)")}
              onSave={(v) => renameSection(selBlock.id, v)}
              className="text-slate-700 font-medium"
            />
          </span>
        </div>
        {!selBlock.enabled && <p className="mt-1 text-[11px] text-amber-600">{t("Section นี้ซ่อนอยู่ — ไม่แสดงบนเว็บ", "This section is hidden — not shown on the site")}</p>}
        <div className="flex mt-1.5">
          {tabBtn("content", t("เนื้อหา", "Content"))}
          {tabBtn("style", t("รูปลักษณ์", "Style"), styleTouched(styleOf(selBlock)))}
          {tabBtn("motion", t("ลูกเล่น", "Motion"), motionTouched(styleOf(selBlock)))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {propTab === "content" && (
          <div className="space-y-4">
            {contentTopOf(selBlock)}
            <SchemaForm fields={selSchema.fields} value={selBlock} onChange={(p) => patchBlock(selBlock.id, p)} ctx={formCtx} />
            {contentBottomOf(selBlock)}
            {selSchema.children && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-500">
                {selSchema.children.icon} {labelEn(selSchema.children.label)}: {childrenOf(selBlock)?.list.length ?? 0} {t("รายการ — แก้ทีละชิ้นจากต้นไม้ทางซ้าย (กด ▸)", "items — edit each one from the tree on the left (tap ▸)")}
                <button onClick={() => addChild(selBlock.id)} className="ml-2 text-blue-600 hover:underline">{t(`+ เพิ่ม${selSchema.children.itemLabel}`, `+ Add ${labelEn(selSchema.children.itemLabel)}`)}</button>
                {selSchema.children.addOptions?.map((o) => (
                  <button key={o.label} onClick={() => addChild(selBlock.id, o)} className="ml-2 text-blue-600 hover:underline">
                    + {o.icon ? `${o.icon} ` : ""}{t(`เพิ่ม${o.label}`, `Add ${labelEn(o.label)}`)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {propTab === "style" && styleBodyOf(selBlock)}
        {propTab === "motion" && motionBodyOf(selBlock)}
      </div>
    </div>
  );

  const paneBtn = (k: Pane, l: string) => (
    <button onClick={() => setPane(k)} className={`flex-1 py-1.5 text-xs rounded-lg ${pane === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{l}</button>
  );

  return (
    <ContentLangProvider lang={contentLang} onLangChange={setContentLang}>
      <div className="space-y-2">
        {topbar}
        {/* จอแคบ: สลับแผง */}
        <div className="lg:hidden flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {paneBtn("tree", t("โครง", "Outline"))}
          {paneBtn("preview", t("พรีวิว", "Preview"))}
          {paneBtn("props", t("ตั้งค่า", "Settings"))}
        </div>
        <div className="grid gap-2 lg:grid-cols-[230px_minmax(0,1fr)_330px] items-stretch">
          <aside className={`${pane === "tree" ? "" : "hidden"} lg:block min-w-0 rounded-xl border border-slate-200 bg-white p-2`} style={{ height: previewHeight }}>{tree}</aside>
          <div className={`${pane === "preview" ? "" : "hidden"} lg:block min-w-0`}>{previewFrame(previewHeight)}</div>
          <aside className={`${pane === "props" ? "" : "hidden"} lg:block min-w-0 rounded-xl border border-slate-200 bg-white overflow-hidden`} style={{ height: previewHeight }}>{props}</aside>
        </div>
      </div>

      {/* 🗖 หน้าใหญ่ของ Section ที่เลือก (ปิดเองเมื่อไปเลือกชิ้นย่อย/ไม่ได้เลือก) */}
      {selBlock && selSchema && !selChild && studio && (
        <SectionStudio
          open
          onClose={() => setStudio(false)}
          schema={selSchema}
          block={selBlock as unknown as Record<string, unknown> & { id: string }}
          blocks={blocks}
          onPatch={(p) => patchBlock(selBlock.id, p)}
          ctx={formCtx}
          previewSrc={shownSrc}
          frameRef={studioFrameRef}
          reloadKey={nonce}
          devices={DEVICES.filter((d) => d.k !== "tablet")}
          contentTop={contentTopOf(selBlock)}
          contentBottom={contentBottomOf(selBlock)}
          styleBody={styleBodyOf(selBlock)}
          motionBody={motionBodyOf(selBlock)}
          styleChanged={styleTouched(styleOf(selBlock))}
          motionChanged={motionTouched(styleOf(selBlock))}
          items={
            selSchema.children
              ? {
                  label: labelEn(selSchema.children.label),
                  icon: selSchema.children.icon,
                  list: (childrenOf(selBlock)?.list ?? []).map((it) => ({ id: it.id, label: labelEn(selSchema.children!.summary(it) || selSchema.children!.itemLabel) })),
                }
              : undefined
          }
          onPickItem={(id) => {
            setStudio(false);
            setExpanded((x) => new Set(x).add(selBlock.id));
            onSelect({ blockId: selBlock.id, childId: id });
          }}
        />
      )}

      {/* ป้ายลอยตามเมาส์ตอนลาก */}
      {drag && (
        <div className="fixed z-[70] pointer-events-none flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs shadow-xl" style={{ left: ghost.x + 14, top: ghost.y + 10 }}>
          <span>{drag.icon}</span>
          <span>{drag.label}</span>
        </div>
      )}

      {contextMenu}

      <ERPModal open={showAi} onClose={() => setShowAi(false)} title={t("🤖 ให้ AI ช่วยออกแบบ Section", "🤖 Let AI design sections")} size="lg">
        <div className="space-y-4 text-sm">
          <ol className="list-decimal pl-5 text-slate-600 space-y-1 text-xs">
            <li>{t('บอกโจทย์สั้น ๆ (ไม่บังคับ) แล้วกด "คัดลอกคำสั่ง"', 'Write a short brief (optional) and tap "Copy prompt"')}</li>
            <li>{t("ไปวางใน ChatGPT / Claude / Gemini แล้วรอคำตอบ", "Paste it into ChatGPT / Claude / Gemini and wait for the answer")}</li>
            <li>{t('ก๊อปคำตอบ (JSON) มาวางในช่องล่าง กด "เพิ่มลงหน้า" — ทุกช่องแก้ต่อได้ในแผงขวา', 'Copy the answer (JSON) into the box below and tap "Add to page" — every field can be edited in the right panel')}</li>
          </ol>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">{t("โจทย์ที่อยากได้ (ไม่บังคับ)", "Brief (optional)")}</label>
            <input className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" value={aiBrief} onChange={(e) => setAiBrief(e.target.value)} placeholder={t("เช่น หน้าแรกร้านกระเป๋าหนัง เน้นงานไทย โทนหรู มี FAQ และรีวิว", "e.g. Home page for a leather bag shop, Thai craft, luxury tone, with FAQ and reviews")} />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-slate-500">{t("คำสั่งสำหรับ AI (สร้างจากรายการ Section ที่ระบบรู้จัก)", "Prompt for AI (built from the known section types)")}</span>
              <button onClick={() => void copyPrompt()} className="px-3 py-1 rounded-lg bg-violet-600 text-white text-xs font-medium hover:bg-violet-700">{copied ? t("✓ คัดลอกแล้ว", "✓ Copied") : t("คัดลอกคำสั่ง", "Copy prompt")}</button>
            </div>
            <textarea readOnly className="w-full h-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-600" value={aiPrompt} onFocus={(e) => e.currentTarget.select()} />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">{t("วาง JSON ที่ AI ตอบกลับมา", "Paste the JSON the AI returned")}</label>
            <textarea className="w-full h-36 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs" value={aiJson} onChange={(e) => setAiJson(e.target.value)} placeholder='[ { "type": "hero", ... } ]' spellCheck={false} />
            {aiError && <p className="mt-1 text-xs text-red-600">{aiError}</p>}
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setShowAi(false)} className="px-3 py-1.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">{t("ปิด", "Close")}</button>
            <button onClick={importAiJson} disabled={!aiJson.trim()} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-40">{t("เพิ่มลงหน้า", "Add to page")}</button>
          </div>
        </div>
      </ERPModal>

      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm p-4 flex flex-col gap-3">
          <div className="bg-white rounded-xl px-4 py-2 flex items-center gap-1.5">
            {DEVICES.map((d) => (
              <button key={d.k} onClick={() => setDevice(d.k)} className={`${iconBtn} ${device === d.k ? "!bg-slate-900 !text-white !border-slate-900" : ""}`}>{d.icon}</button>
            ))}
            <button onClick={reloadPreview} className={iconBtn} title={t("โหลดใหม่", "Reload")}>↻</button>
            <span className="flex-1" />
            <button onClick={() => setFullscreen(false)} className={iconBtn} title={t("ออกจากเต็มจอ (Esc)", "Exit full screen (Esc)")}>✕</button>
          </div>
          <div className="flex-1 min-h-0">{previewFrame("100%")}</div>
        </div>
      )}

      {/* ผืนผ้าใบอิสระ: แก้แบบเต็มจอ (components/website-canvas-editor.tsx) */}
      {canvasEditor && previewSrc && (
        <CanvasEditor
          key={canvasEditor.blockId}
          target={canvasEditor}
          onClose={() => setCanvasEditor(null)}
          blocks={blocks}
          blocksRef={blocksRef}
          previewOrigin={new URL(previewSrc).origin}
          previewKey={new URL(previewSrc).searchParams.get("pk")}
          ctx={formCtx}
          selection={selection}
          onSelect={onSelect}
          patchBlock={patchBlock}
          patchChild={patchChild}
          insertChild={insertChild}
          removeChild={removeChild}
          duplicateChild={duplicateChild}
          onUndo={toolbar?.onUndo}
          onRedo={toolbar?.onRedo}
          canUndo={toolbar?.canUndo}
          canRedo={toolbar?.canRedo}
        />
      )}
      <SaveSectionTemplateDialog open={!!tplSave} onClose={() => setTplSave(null)} shopId={ctx.shopId} block={tplSave as Record<string, unknown> | null} />
    </ContentLangProvider>
  );
}
