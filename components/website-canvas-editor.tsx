"use client";

/**
 * ป๊อปอัป "แก้ผืนผ้าใบ" แบบเต็มจอ (ของกลาง — เปิดจากตัวจัดหน้า: ปุ่ม ✏️ หรือดับเบิลคลิกผืนในพรีวิว)
 *
 *   ซ้าย  = เพิ่มชิ้น: รูป (อัปโหลด/คลัง/รูปสินค้า) · ข้อความสำเร็จรูป · ปุ่มสำเร็จรูป · คลังของตกแต่ง · ชั้น (Ctrl/Shift+คลิก = เลือกหลายชิ้น)
 *   กลาง  = ผืนใหญ่ของเว็บร้านจริง (iframe /canvas-edit?preview=1&block=<id>) — ลาก/ย่อ/หมุน + แถบเครื่องมือลอยเหนือชิ้น
 *           📲 มือถือ: ผืนจัดเอง = ลากบนจอมือถือได้ (แยกจากคอม) · เรียงอัตโนมัติ = ดูอย่างเดียว
 *   ขวา   = แผงตั้งค่าแบบภาพของชิ้นที่เลือก / หลายชิ้น / ทั้งผืน (components/website-canvas-inspector.tsx)
 *   📐 แม่แบบ = บันทึกผืนไว้ใช้ซ้ำ / เริ่มจากแบบสำเร็จ (components/website-canvas-templates.tsx)
 *
 * ข้อมูล/ย้อนกลับ/บันทึกร่างอัตโนมัติ ใช้ของตัวจัดหน้าเดิมทั้งหมด (ส่งฟังก์ชันมาทาง props) — ป๊อปอัปนี้ไม่เก็บข้อมูลเอง
 * เลือกหลายชิ้น: พรีวิวบอกมาทาง storefront-canvas-multi → เก็บใน multi (ตัวท้าย = ชิ้นหลัก = selection.childId)
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { ERPModal } from "@/components/modal";
import { LinkTargetPicker } from "@/components/website-link-picker";
import { CanvasInspector, type CanvasAlign, type CanvasMultiAction } from "@/components/website-canvas-inspector";
import { usePreviewFonts, useShopTheme } from "@/components/website-text-pickers";
import { ImageChooser, DecorLibrary, type PickedImage } from "@/components/website-canvas-media";
import { patternInsert } from "@/components/website-shop-pattern";
import dynamic from "next/dynamic";
import type { AssetRow } from "@/app/api/assets/shared";
import { CanvasTemplates } from "@/components/website-canvas-templates";
import { useCanvasBridge, reorderLayer, reorderLayerMany, duplicateItems, newGroupId } from "@/components/website-canvas-tools";
import { LayersPanel, useLayerActions, type LayerInfo, type LayerPatch } from "@/components/layers-panel";
import { r2ImageUrl } from "@/lib/r2-image";
import { SECTION_SCHEMAS, blankChild, newChildId } from "@/lib/website-schema";
import {
  CANVAS_BG_DEFAULT,
  CANVAS_BUTTON_PRESETS,
  CANVAS_TEXT_PRESETS,
  CANVAS_WIDTH,
  canvasItemPreset,
  canvasItemSummary,
  canvasMobilePreset,
  canvasStagger,
  fitImageBox,
  instantiateCanvasTemplate,
  type CanvasKind,
} from "@/lib/website-canvas";
import type { SchemaFormContext } from "@/components/website-schema-form";
import type { Block, ChildBlock } from "@/components/website-block-editor";
import type { Selection } from "@/components/website-builder";
import { withPreviewKey } from "@/lib/storefront-preview-link";
import { useT } from "@/components/i18n";
import { labelEn } from "@/lib/website-canvas-en";

/** เปิดป๊อปอัปพร้อมคำสั่งแรก (เช่น กด "รูป" ในแผงตัวจัดหน้า → เปิดมาที่หน้าต่างเลือกรูปเลย) */
export interface CanvasEditorTarget {
  blockId: string;
  action?: "add-image" | "add-text" | "add-button" | "add-shape" | "replace-image" | "link" | "templates" | string;
  childId?: string | null;
}


const DEVICE_W = { desktop: 1280, mobile: 390 } as const;
const WIDE_SHAPES = ["pearls", "scallop", "wave", "line"];

type Panel = null | "text" | "button" | "layers";

export function CanvasEditor({
  target,
  onClose,
  blocks,
  blocksRef,
  previewOrigin,
  previewKey,
  ctx,
  selection,
  onSelect,
  patchBlock,
  patchChild,
  insertChild,
  removeChild,
  duplicateChild,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: {
  target: CanvasEditorTarget;
  onClose: () => void;
  blocks: Block[];
  blocksRef: MutableRefObject<Block[]>;
  /** origin ของเว็บร้าน (เช่น https://pixiedustie-store.vercel.app) */
  previewOrigin: string;
  /** 🔑 รหัสพรีวิว (pk) — ผ่านหน้าปิดเว็บ */
  previewKey?: string | null;
  ctx: SchemaFormContext;
  selection: Selection | null;
  onSelect: (s: Selection | null) => void;
  patchBlock: (id: string, p: Record<string, unknown>) => void;
  patchChild: (blockId: string, childId: string, p: Record<string, unknown>) => void;
  insertChild: (blockId: string, item: ChildBlock) => void;
  removeChild: (blockId: string, childId: string) => void;
  duplicateChild: (blockId: string, childId: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
}) {
  const blockId = target.blockId;
  const block = blocks.find((b) => b.id === blockId && b.type === "canvas") ?? null;
  const items = useMemo(() => ((block?.items as ChildBlock[] | undefined) ?? []), [block]);
  const selItem = selection?.blockId === blockId && selection.childId ? items.find((it) => it.id === selection.childId) ?? null : null;
  /** เลือกหลายชิ้น (ตัวท้าย = ชิ้นหลัก) — ใช้ได้เมื่อชิ้นหลักตรงกับ selection (ไม่งั้นถือว่าเลือกชิ้นเดียวไปแล้ว) */
  const [multi, setMulti] = useState<string[]>([]);
  const t = useT();
  const multiOk = multi.length > 1 && !!selItem && multi.includes(selItem.id);
  const multiItems = multiOk ? items.filter((it) => multi.includes(it.id)) : [];
  /** ชุดที่พรีวิวบอกมาล่าสุด — ไม่ส่งซ้ำกลับไป (กันวนเลือก) */
  const lastFromFrame = useRef("");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  /** เลือกกรอบจากรูปของร้านให้รูปชิ้นนี้ */
  const [frameFor, setFrameFor] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 900, h: 600 });
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [panel, setPanel] = useState<Panel>(null);
  const [chooser, setChooser] = useState<null | { mode: "add" | "replace" | "bg"; childId?: string }>(null);
  // 🎬 เลือกคลิปจากคลังวิดีโอ (อัปโหลดใหม่ได้ในป๊อปเดียวกัน) — เพิ่มชิ้นวิดีโอ / เปลี่ยนคลิปของชิ้นเดิม
  const [videoPick, setVideoPick] = useState<null | { mode: "add" | "replace"; childId?: string }>(null);
  const [decorOpen, setDecorOpen] = useState(false);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  // สีธีม/ฟอนต์ของร้าน (ของกลาง — ใช้วาดจุดสี/ตัวอย่างฟอนต์ให้ตรงเว็บจริง)
  const { theme, fontNames } = useShopTheme(ctx.shopSlug);

  usePreviewFonts();

  // ขนาดกล่องกลาง → ย่อพรีวิวให้พอดี
  useEffect(() => {
    const el = centerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const post = (msg: Record<string, unknown>) => iframeRef.current?.contentWindow?.postMessage(msg, "*");

  // 🌀 ลองเลื่อนดู: พรีวิวขยับตามการเลื่อนจริง (ลากชิ้นไม่ได้ระหว่างนั้น) · พรีวิวโหลดใหม่ = ส่งสถานะซ้ำ
  const [scrollPreview, setScrollPreview] = useState(false);
  const scrollPreviewRef = useRef(scrollPreview);
  scrollPreviewRef.current = scrollPreview;
  useEffect(() => {
    post({ type: "storefront-canvas-scrollfx", blockId, on: scrollPreview });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollPreview, blockId]);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow || (e.data as { type?: string } | null)?.type !== "storefront-preview-loaded" || !scrollPreviewRef.current) return;
      window.setTimeout(() => post({ type: "storefront-canvas-scrollfx", blockId, on: true }), 300);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockId]);
  /** 🔍 เล่นท่า "กดแล้วขยาย" ของชิ้นนี้ในพรีวิว (ไม่เปลี่ยนหน้า) */
  const expandDemo = (childId: string) => post({ type: "storefront-canvas-expand-demo", blockId, childId });

  // แผงชั้นกลาง (components/layers-panel) — ลากสลับ · เลือกหลายชิ้น · กลุ่ม (ใช้ช่อง group เดิมของผืน)
  //   ซ่อน = enabled:false (เว็บร้านไม่วาดชิ้นนั้น — src/lib/canvas.ts parseItem) · ชื่อชั้น/ชื่อกลุ่ม = layerName/groupName
  const layerInfo = (it: ChildBlock): LayerInfo => {
    const kind = String(it.kind ?? "text");
    const key = typeof it.imageKey === "string" ? it.imageKey : "";
    return {
      id: it.id,
      name: typeof it.layerName === "string" ? it.layerName : null,
      autoName: canvasItemSummary({ ...it, locked: false }).replace(/^\S+\s/, ""),
      icon: kind === "image" ? "i:photo" : kind === "video" ? "i:player-play" : kind === "button" ? "i:square-rounded" : kind === "shape" ? "i:square" : "i:typography",
      thumb: kind === "image" && key ? r2ImageUrl(key, 96) : null,
      badge: it.hideMobile ? t("ซ่อนบนมือถือ", "Hidden on mobile") : null,
      hidden: it.enabled === false,
      locked: !!it.locked,
      groupId: typeof it.group === "string" && it.group ? it.group : null,
      groupName: typeof it.groupName === "string" && it.groupName ? it.groupName : null,
    };
  };
  const layerPatch = (it: ChildBlock, p: LayerPatch): ChildBlock => {
    const n: ChildBlock = { ...it };
    if ("hidden" in p) n.enabled = !p.hidden;
    if ("locked" in p) n.locked = !!p.locked;
    if ("name" in p) n.layerName = p.name ?? "";
    if ("groupId" in p) { n.group = p.groupId ?? ""; if (!p.groupId) n.groupName = ""; }
    if ("groupName" in p) n.groupName = n.group ? (p.groupName ?? "") : "";
    return n;
  };
  const layerSelected = useMemo(() => (multiOk ? multi : selItem ? [selItem.id] : []), [multiOk, multi, selItem]);
  const layers = useLayerActions<ChildBlock>({
    items, info: layerInfo, patch: layerPatch,
    onChange: (next) => patchBlock(blockId, { items: next }),
    selected: layerSelected, onSelect: (ids) => selectMany(ids),
    newGroupId,
  });
  /** ชี้แถวในแผงชั้น = พรีวิวขึ้นกรอบฟ้าบนชิ้นนั้น (เว็บร้าน CanvasSection รับ storefront-canvas-hover · ว่าง = ล้าง) */
  const hoverLayers = (ids: string[] | null) => post({ type: "storefront-canvas-hover", blockId, childIds: ids ?? [] });
  // ปิดแผงชั้นตอนเมาส์ยังชี้แถวอยู่ (แถวหายไปก่อน mouseleave) → ล้างกรอบในพรีวิว
  const layersOpen = panel === "layers";
  useEffect(() => {
    if (!layersOpen) post({ type: "storefront-canvas-hover", blockId, childIds: [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layersOpen, blockId]);

  /* ── คุยกับพรีวิวในป๊อปอัป ── */
  useCanvasBridge({
    blocks,
    blocksRef,
    iframeRef,
    patchBlock,
    removeChild,
    duplicateChild,
    onUndo,
    onRedo,
    onAction: (bid, childId, action) => {
      if (bid !== blockId) return;
      onSelect({ blockId: bid, childId });
      if (action === "replace-image") setChooser({ mode: "replace", childId });
      else if (action === "replace-video") setVideoPick({ mode: "replace", childId });
      else if (action === "link") setLinkFor(childId);
      else if (action === "pick-frame") setFrameFor(childId);
    },
    onMulti: (bid, ids) => {
      if (bid !== blockId) return;
      lastFromFrame.current = ids.join(",");
      setMulti(ids);
      if (ids.length > 1) onSelect({ blockId: bid, childId: ids[ids.length - 1] });
    },
  });

  // พรีวิวย่ออยู่เท่าไร → บอกเว็บร้านให้ขยายแถบเครื่องมือ/จุดจับกลับ (อ่านง่ายเท่าเดิม)
  const scaleRef = useRef(1);
  const selRef = useRef(selection);
  selRef.current = selection;
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      if ((e.data as { type?: string } | null)?.type !== "storefront-preview-loaded") return;
      post({ type: "storefront-edit-mode", on: true });
      post({ type: "storefront-ui-scale", scale: scaleRef.current });
      const s = selRef.current;
      post({ type: "storefront-select-block", blockId, childId: s?.blockId === blockId ? (s.childId ?? null) : null });
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockId]);

  useEffect(() => {
    const childId = selection?.blockId === blockId ? (selection.childId ?? null) : null;
    const ids = childId && multi.length > 1 && multi.includes(childId) ? multi : childId ? [childId] : [];
    // พรีวิวเพิ่งบอกชุดนี้มาเอง → ไม่ต้องส่งกลับ
    if (ids.join(",") === lastFromFrame.current) return;
    lastFromFrame.current = ids.join(",");
    post({ type: "storefront-select-block", blockId, childId, ...(ids.length > 1 ? { childIds: ids } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, blockId, multi]);

  /** เลือกหลายชิ้นจากฝั่ง ERP (แผงชั้น Ctrl/Shift+คลิก) */
  const selectMany = (ids: string[]) => {
    setMulti(ids);
    onSelect(ids.length ? { blockId, childId: ids[ids.length - 1] } : { blockId });
  };

  /* ── หลายชิ้น: คำสั่งจากแผงขวา ── */
  const multiAction = (a: CanvasMultiAction) => {
    const ids = multiItems.map((x) => x.id);
    if (ids.length < 2) return;
    if (a === "stagger") {
      patchBlock(blockId, { items: canvasStagger(items, ids) });
      window.setTimeout(() => replay(ids), 250);
    } else if (a === "group" || a === "ungroup") {
      const g = a === "group" ? newGroupId() : "";
      patchBlock(blockId, { items: items.map((it) => (ids.includes(it.id) ? { ...it, group: g } : it)) });
    } else if (a === "front" || a === "back") patchBlock(blockId, { items: reorderLayerMany(items, ids, a) });
    else if (a === "delete") {
      patchBlock(blockId, { items: items.filter((it) => !ids.includes(it.id)) });
      selectMany([]);
    } else if (a === "duplicate") {
      const r = duplicateItems(items, ids, block?.mobileMode === "custom", SECTION_SCHEMAS.canvas.children!.max);
      if (!r.copies.length) return;
      patchBlock(blockId, { items: r.list });
      selectMany(r.copies);
    } else {
      const p = a === "hideMobile" ? { hideMobile: true } : a === "showMobile" ? { hideMobile: false } : a === "lock" ? { locked: true } : { locked: false };
      patchBlock(blockId, { items: items.map((it) => (ids.includes(it.id) ? { ...it, ...p } : it)) });
    }
  };
  /** ▶ ดูตัวอย่าง: พรีวิวเล่น "โผล่ตอนเลื่อนมาเจอ" ใหม่ (ไม่ระบุ = ทั้งผืน) */
  const replay = (ids?: string[]) => post({ type: "storefront-canvas-play", blockId, ...(ids?.length ? { childIds: ids } : {}) });
  const alignTo = (to: CanvasAlign) => {
    const ids = multiItems.length > 1 ? multiItems.map((x) => x.id) : selItem ? [selItem.id] : [];
    if (ids.length) post({ type: "storefront-canvas-align", blockId, childIds: ids, to });
  };

  /* ── มือถือแบบจัดเอง ── */
  const freezeMobile = () => {
    // วัดจากหน้ามือถือแบบเรียงอัตโนมัติ → ต้องเป็นจอมือถือ + แบบอัตโนมัติก่อน แล้วค่อยสั่งพรีวิววัด
    setDevice("mobile");
    if (blocksRef.current.find((b) => b.id === blockId)?.mobileMode === "custom") patchBlock(blockId, { mobileMode: "auto" });
    window.setTimeout(() => post({ type: "storefront-canvas-mobile-freeze", blockId }), 450);
  };
  const mobileCtl = {
    device,
    onFreeze: freezeMobile,
    onUseSaved: () => {
      patchBlock(blockId, { mobileMode: "custom" });
      setDevice("mobile");
    },
    onAuto: () => patchBlock(blockId, { mobileMode: "auto" }),
  };

  /** ใช้แม่แบบ: ใส่เนื้อแม่แบบแทนผืนนี้ (id ชิ้นใหม่ทั้งหมด · ช่องที่ขาดเติมจาก schema) */
  const applyTemplate = (data: Record<string, unknown>) => {
    const spec = SECTION_SCHEMAS.canvas.children!;
    const inst = instantiateCanvasTemplate(data, (raw) => blankChild({ ...spec, blank: () => raw }));
    patchBlock(blockId, { mobileMode: "auto", bgImageKey: null, ...CANVAS_BG_DEFAULT, ...inst });
    selectMany([]);
  };

  /* ── เพิ่มชิ้น ── */
  const addItem = useCallback(
    (kind: CanvasKind, patch: Record<string, unknown>) => {
      const b = blocksRef.current.find((x) => x.id === blockId);
      const spec = SECTION_SCHEMAS.canvas.children!;
      if (!b) return;
      const list = (b.items as ChildBlock[] | undefined) ?? [];
      if (list.length >= spec.max) return;
      const base = { ...canvasItemPreset(kind, list.length), ...patch };
      const item: ChildBlock = { id: newChildId(spec.key), enabled: true, ...blankChild({ ...spec, blank: () => base }) };
      const w = Number(item.w) || 300;
      const h = Number(item.h) || 80;
      const height = Number(b.height) || 560;
      // วางกลางผืน เหลื่อมลงทีละนิดตามจำนวนชิ้น จะได้ไม่ทับกันสนิท
      item.x = Math.round((CANVAS_WIDTH - w) / 2);
      item.y = Math.max(0, Math.min(height - Math.min(h, height), 60 + (list.length % 6) * 36));
      // มือถือแบบจัดเอง: ชิ้นใหม่ได้ตำแหน่งบนผืนมือถือด้วย (กลางผืน ช่วงบน)
      if (b.mobileMode === "custom") Object.assign(item, canvasMobilePreset(item, list.length));
      insertChild(blockId, item);
    },
    [blockId, blocksRef, insertChild]
  );

  const addImage = (img: PickedImage, sticker = false) => {
    const { w, h } = sticker ? fitImageBox(img.w, img.h, 160, 160) : fitImageBox(img.w, img.h);
    addItem("image", {
      imageKey: img.key,
      alt: img.title?.slice(0, 200) ?? "",
      w,
      h,
      ...(sticker ? { fit: "contain", frame: "rect", border: "none", hideMobile: true } : {}),
    });
  };

  const onVideoPicked = async (assets: AssetRow[]) => {
    const a = assets[0];
    const pick = videoPick;
    setVideoPick(null);
    if (!a?.r2_key || !pick) return;
    const size = await videoSize(`/api/r2-image?key=${encodeURIComponent(a.r2_key)}`);
    if (pick.mode === "replace" && pick.childId) {
      const it = items.find((x) => x.id === pick.childId);
      const w = Number(it?.w) || 480;
      patchChild(blockId, pick.childId, { videoKey: a.r2_key, h: Math.max(40, Math.round((w * size.h) / Math.max(1, size.w))) });
    } else {
      const { w, h } = fitImageBox(size.w, size.h, 480, 480);
      addItem("video", { videoKey: a.r2_key, w, h });
    }
  };

  const onPicked = (img: PickedImage) => {
    if (!chooser) return;
    // รูปพื้นหลังใหม่ = เริ่มที่กลางรูป ไม่ซูม (ตำแหน่งเดิมเป็นของรูปเก่า)
    if (chooser.mode === "bg") patchBlock(blockId, { bgImageKey: img.key, ...CANVAS_BG_DEFAULT });
    else if (chooser.mode === "replace" && chooser.childId) {
      const it = items.find((x) => x.id === chooser.childId);
      const w = Number(it?.w) || 300;
      // เปลี่ยนรูป: คงความกว้างไว้ ปรับความสูงตามสัดส่วนรูปใหม่ (ไม่บีบ/ยืด)
      patchChild(blockId, chooser.childId, { imageKey: img.key, h: Math.max(40, Math.round((w * img.h) / Math.max(1, img.w))), ...(img.title && !it?.alt ? { alt: img.title.slice(0, 200) } : {}) });
    } else addImage(img);
  };

  useEffect(() => {
    const k = Math.max(0.2, Math.min(1, (box.w - 24) / DEVICE_W[device]));
    post({ type: "storefront-ui-scale", scale: k });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.w, device]);

  // คำสั่งแรกตอนเปิด (มาจากปุ่มในแผงตัวจัดหน้า หรือแถบเครื่องมือลอยในพรีวิวเล็ก)
  const ranAction = useRef(false);
  useEffect(() => {
    if (ranAction.current) return;
    ranAction.current = true;
    const a = target.action;
    if (a === "add-image") setChooser({ mode: "add" });
    else if (a === "add-text") setPanel("text");
    else if (a === "add-button") setPanel("button");
    else if (a === "add-shape") setDecorOpen(true);
    else if (a === "replace-image" && target.childId) setChooser({ mode: "replace", childId: target.childId });
    else if (a === "add-video") setVideoPick({ mode: "add" });
    else if (a === "replace-video" && target.childId) setVideoPick({ mode: "replace", childId: target.childId });
    else if (a === "link" && target.childId) setLinkFor(target.childId);
    else if (a === "templates") setTemplatesOpen(true);
    else if (a === "pick-frame" && target.childId) setFrameFor(target.childId);
  }, [target]);

  if (!block) return null;

  const base = DEVICE_W[device];
  const scale = Math.max(0.2, Math.min(1, (box.w - 24) / base));
  scaleRef.current = scale;
  const linkItem = linkFor ? items.find((x) => x.id === linkFor) ?? null : null;

  const railBtn = (icon: string, label: string, onClick: () => void, on = false) => (
    <button onClick={onClick} className={`w-full flex flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] border ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-transparent text-slate-600 hover:bg-slate-100"}`}>
      <span className="text-xl leading-none">{icon}</span>
      {label}
    </button>
  );

  return (
    <>
      <ERPModal open onClose={onClose} title={t("🎨 แก้ผืนผ้าใบ", "🎨 Edit canvas")} size="xl" defaultExpanded resizable={false}>
        <div className="-mx-5 -my-4 flex flex-col bg-slate-50" style={{ height: "calc(100% + 2rem)" }}>
          {/* แถบบน */}
          <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-200 bg-white">
            <button onClick={onUndo} disabled={!canUndo} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} className="w-8 h-8 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40">↶</button>
            <button onClick={onRedo} disabled={!canRedo} title={t("ทำซ้ำ (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")} className="w-8 h-8 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40">↷</button>
            <span className="w-px h-5 bg-slate-200 mx-1" />
            <button onClick={() => setDevice("desktop")} className={`h-8 px-3 rounded-lg border text-xs ${device === "desktop" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"}`}>{t("🖥️ คอม", "🖥️ Desktop")}</button>
            <button onClick={() => setDevice("mobile")} className={`h-8 px-3 rounded-lg border text-xs ${device === "mobile" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600"}`}>{t("📲 มือถือ", "📲 Mobile")}</button>
            <span className="w-px h-5 bg-slate-200 mx-1" />
            <button onClick={() => setTemplatesOpen(true)} className="h-8 px-3 rounded-lg border border-slate-200 text-xs text-slate-700 hover:border-blue-400">
              {t("📐 แม่แบบ", "📐 Templates")}
            </button>
            <button onClick={() => replay()} title={t("เล่น “โผล่ตอนเลื่อนมาเจอ” ของทุกชิ้นอีกครั้ง", "Replay “Reveal on scroll” for every item")} className="h-8 px-3 rounded-lg border border-slate-200 text-xs text-slate-700 hover:border-violet-400">
              {t("▶ ดูตัวอย่าง", "▶ Preview")}
            </button>
            <span className="hidden md:inline text-[11px] text-slate-400 ml-2 truncate">
              {device === "mobile"
                ? block?.mobileMode === "custom"
                  ? t("ผืนมือถือแยกจากคอม — ลาก/ย่อ/หมุนได้ ไม่กระทบหน้าคอม", "Mobile canvas is separate from desktop — drag/resize/rotate without affecting desktop")
                  : t("มือถือเรียงชิ้นลงมาให้อัตโนมัติ (ดูอย่างเดียว)", "Mobile auto-stacks items (view only)")
                : t("ลากย้าย · มุม = ย่อ-ขยาย · Shift+คลิก/ลากกรอบ = หลายชิ้น · ดับเบิลคลิกข้อความเพื่อพิมพ์ · บันทึกร่างอัตโนมัติ", "Drag to move · corners = resize · Shift+click/drag a box = multiple · double-click text to type · drafts save automatically")}
            </span>
            <span className="flex-1" />
            <button onClick={onClose} className="h-8 px-4 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700">{t("เสร็จ", "Done")}</button>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-[84px_minmax(0,1fr)_300px]">
            {/* ซ้าย: เพิ่มชิ้น */}
            <div className="relative border-r border-slate-200 bg-white p-1.5 space-y-1">
              {railBtn("🖼️", t("รูป", "Image"), () => setChooser({ mode: "add" }))}
              {railBtn("🎬", t("วิดีโอ", "Video"), () => setVideoPick({ mode: "add" }))}
              {railBtn("🔤", t("ข้อความ", "Text"), () => setPanel((p) => (p === "text" ? null : "text")), panel === "text")}
              {railBtn("🔘", t("ปุ่ม", "Button"), () => setPanel((p) => (p === "button" ? null : "button")), panel === "button")}
              {railBtn("🎀", t("ตกแต่ง", "Decor"), () => setDecorOpen(true))}
              <div className="h-px bg-slate-200 my-1" />
              {railBtn("🗂️", t("ชั้น", "Layers"), () => setPanel((p) => (p === "layers" ? null : "layers")), panel === "layers")}

              {panel && (
                <div className={`absolute left-full top-1.5 z-20 ml-1.5 ${panel === "layers" ? "w-80" : "w-64"} rounded-xl border border-slate-200 bg-white shadow-xl p-2.5`}>
                  <div className="flex items-center mb-2">
                    <p className="flex-1 text-xs font-semibold text-slate-700">{panel === "text" ? t("เพิ่มข้อความ", "Add text") : panel === "button" ? t("เพิ่มปุ่ม", "Add button") : t("ชั้น (บน = อยู่หน้าสุด)", "Layers (top = front)")}</p>
                    <button onClick={() => setPanel(null)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
                  </div>
                  {panel === "text" &&
                    CANVAS_TEXT_PRESETS.map((p) => (
                      <button
                        key={p.key}
                        onClick={() => {
                          addItem("text", p.patch);
                          setPanel(null);
                        }}
                        className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 mb-1.5 hover:border-blue-500"
                      >
                        <span
                          className="block truncate text-slate-800"
                          style={{
                            fontFamily: `"${p.patch.font === "display" ? fontNames.display : p.patch.font === "body" ? fontNames.body : String(p.patch.font)}", sans-serif`,
                            fontSize: Math.min(26, Number(p.patch.size) || 16),
                            textTransform: p.patch.uppercase ? "uppercase" : undefined,
                            letterSpacing: p.patch.spacing ? "0.2em" : undefined,
                          }}
                        >
                          {p.sample}
                        </span>
                        <span className="block text-[10px] text-slate-400 mt-0.5">{labelEn(p.label)}</span>
                      </button>
                    ))}
                  {panel === "button" &&
                    CANVAS_BUTTON_PRESETS.map((p) => (
                      <button
                        key={p.key}
                        onClick={() => {
                          addItem("button", p.patch);
                          setPanel(null);
                        }}
                        className="w-full flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 mb-1.5 hover:border-blue-500"
                      >
                        <span
                          className="text-xs px-3 py-1.5"
                          style={
                            p.patch.variant === "brand"
                              ? { background: theme.brand, color: "#fff", borderRadius: 99 }
                              : p.patch.variant === "outline"
                                ? { border: `1px solid ${theme.ink}`, color: theme.ink, borderRadius: 99 }
                                : { color: theme.brandDeep, textDecoration: "underline" }
                          }
                        >
                          {String(p.patch.label)}
                        </span>
                        <span className="text-[10px] text-slate-400">{labelEn(p.label)}</span>
                      </button>
                    ))}
                  {panel === "layers" && (
                    <div className="max-h-[60vh] overflow-y-auto">
                      <LayersPanel<ChildBlock> items={items} info={layerInfo} patch={layerPatch} actions={layers}
                        onChange={(next) => patchBlock(blockId, { items: next })}
                        selected={layerSelected} onSelect={(ids) => selectMany(ids)} newGroupId={newGroupId}
                        onHover={hoverLayers} collapseKey={`canvas.${blockId}`}
                        emptyText={t("ยังไม่มีชิ้นบนผืน", "No items on the canvas yet")} />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* กลาง: ผืนจริง */}
            <div ref={centerRef} className="relative min-w-0 overflow-hidden" onClick={() => setPanel(null)}>
              {device === "mobile" && block.mobileMode !== "custom" && (
                <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 shadow-sm">
                  <span className="text-[11px] text-amber-800">{t("มือถือเรียงอัตโนมัติ (ดูอย่างเดียว)", "Mobile auto-stacked (view only)")}</span>
                  <button onClick={() => (items.some((x) => Number(x.mw) > 0) ? mobileCtl.onUseSaved() : freezeMobile())} className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] text-white hover:bg-amber-600">
                    {t("✋ จัดเองบนมือถือ", "✋ Arrange on mobile")}
                  </button>
                </div>
              )}
              <div className="mx-auto mt-3" style={{ width: base * scale, height: box.h - 24, overflow: "hidden" }}>
                <iframe
                  ref={iframeRef}
                  title={t("แก้ผืนผ้าใบ", "Edit canvas")}
                  src={withPreviewKey(`${previewOrigin}/canvas-edit?preview=1&block=${encodeURIComponent(blockId)}`, previewKey)}
                  className="border-0 bg-white rounded-lg shadow-sm"
                  style={{ width: base, height: (box.h - 24) / scale, transform: `scale(${scale})`, transformOrigin: "top left", display: "block" }}
                />
              </div>
            </div>

            {/* ขวา: ตั้งค่า */}
            <div className="border-l border-slate-200 bg-white flex flex-col min-h-0">
              <div className="px-3 py-2.5 border-b border-slate-200 flex items-center gap-1">
                {multiOk ? (
                  <>
                    <button onClick={() => selectMany([])} className="text-[11px] text-slate-500 hover:text-blue-600">{t("← ทั้งผืน", "← Whole canvas")}</button>
                    <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 truncate ml-1">{t(`หลายชิ้น (${multiItems.length})`, `Multiple (${multiItems.length})`)}</span>
                  </>
                ) : selItem ? (
                  <>
                    <button onClick={() => selectMany([])} className="text-[11px] text-slate-500 hover:text-blue-600">{t("← ทั้งผืน", "← Whole canvas")}</button>
                    <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 truncate ml-1">{canvasItemSummary(selItem)}</span>
                    <button title={t("ทำสำเนา", "Duplicate")} onClick={() => duplicateChild(blockId, selItem.id)} className="w-7 h-7 rounded-md border border-slate-200 text-xs">⧉</button>
                    <button title={t("ลบ", "Delete")} onClick={() => removeChild(blockId, selItem.id)} className="w-7 h-7 rounded-md border border-slate-200 text-xs text-red-600">🗑</button>
                  </>
                ) : (
                  <span className="text-sm font-semibold text-slate-800">{t("ตั้งค่า", "Settings")}</span>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <CanvasInspector
                  block={block}
                  item={selItem}
                  theme={theme}
                  fontNames={fontNames}
                  ctx={ctx}
                  onPatchItem={(p) => selItem && patchChild(blockId, selItem.id, p)}
                  onPatchBlock={(p) => patchBlock(blockId, p)}
                  onReplaceImage={() => selItem && setChooser({ mode: "replace", childId: selItem.id })}
                  onReplaceVideo={() => selItem && setVideoPick({ mode: "replace", childId: selItem.id })}
                  onPickBgImage={() => setChooser({ mode: "bg" })}
                  onLayer={(to) => selItem && patchBlock(blockId, { items: reorderLayer(items, selItem.id, to) })}
                  onAlign={alignTo}
                  onCrop={() => selItem && post({ type: "storefront-canvas-crop", blockId, childId: selItem.id })}
                  multi={multiItems}
                  onMulti={multiAction}
                  mobile={mobileCtl}
                  onReplay={replay}
                  onPickFrame={() => selItem && setFrameFor(selItem.id)}
                  scrollPreview={scrollPreview}
                  onScrollPreview={setScrollPreview}
                  onExpandDemo={expandDemo}
                />
              </div>
            </div>
          </div>
        </div>
      </ERPModal>

      <CanvasTemplates
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        shopId={ctx.shopId}
        block={block as unknown as Record<string, unknown>}
        theme={theme}
        fontNames={fontNames}
        onApply={applyTemplate}
      />
      {videoPick && (
        <AssetPicker
          open
          onClose={() => setVideoPick(null)}
          typeFilter="video"
          title={videoPick.mode === "replace" ? t("เปลี่ยนคลิป", "Change clip") : t("เพิ่มวิดีโอบนผืน", "Add video to canvas")}
          onSelect={(assets) => void onVideoPicked(assets)}
        />
      )}
      <ImageChooser
        open={!!chooser}
        onClose={() => setChooser(null)}
        shopSlug={ctx.shopSlug}
        title={chooser?.mode === "replace" ? t("เปลี่ยนรูป", "Change image") : chooser?.mode === "bg" ? t("รูปพื้นหลังผืน", "Canvas background image") : t("เพิ่มรูป", "Add image")}
        onPick={onPicked}
      />
      <DecorLibrary
        open={decorOpen}
        onClose={() => setDecorOpen(false)}
        shopId={ctx.shopId}
        color={theme.brand}
        onPickShape={(shape) =>
          addItem("shape", {
            shape,
            color: "brand",
            hideMobile: true,
            ...(WIDE_SHAPES.includes(shape) ? { w: 320, h: shape === "scallop" ? 30 : 22 } : shape === "lace" ? { w: 300, h: 380, strokeWidth: 2 } : shape === "rect" || shape === "ellipse" ? { w: 220, h: 160, color: "brandSoft" } : {}),
          })
        }
        onPickSticker={(img) => addImage(img, true)}
        onPickPattern={(pattern) => {
          // 🎨 ลายของร้าน: ขนาดตามสัดส่วนของลาย (ด้านยาว 220) · สีเดิมของไฟล์ · ซ่อนบนมือถือเหมือนลายในตัว
          const { w, h } = fitImageBox(pattern.vb[2], pattern.vb[3], 220, 220);
          addItem("shape", { ...patternInsert(pattern, w), w, h, hideMobile: true });
        }}
      />
      <DecorLibrary
        kind="frame"
        open={!!frameFor}
        onClose={() => setFrameFor(null)}
        shopId={ctx.shopId}
        color={theme.brand}
        onPickSticker={(img) => {
          if (!frameFor) return;
          const cur = items.find((x) => x.id === frameFor);
          patchChild(blockId, frameFor, { overlayKey: img.key, overlayInset: Number(cur?.overlayInset) > 0 ? Number(cur?.overlayInset) : 12 });
        }}
      />
      <ERPModal open={!!linkItem} onClose={() => setLinkFor(null)} title={t("กดแล้วไปที่", "Link to")} size="md" defaultExpanded={false} resizable={false} footer={<button onClick={() => setLinkFor(null)} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-sm">{t("เสร็จ", "Done")}</button>}>
        {linkItem && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">{canvasItemSummary(linkItem)}</p>
            <LinkTargetPicker value={String(linkItem.href ?? "")} onChange={(href) => patchChild(blockId, linkItem.id, { href })} ctx={ctx} />
            {Boolean(linkItem.href) && (
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" className="accent-blue-600" checked={linkItem.newTab === true} onChange={(e) => patchChild(blockId, linkItem.id, { newTab: e.target.checked })} /> {t("เปิดในแท็บใหม่", "Open in new tab")}
              </label>
            )}
          </div>
        )}
      </ERPModal>
    </>
  );
}

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

/** ขนาดจริงของคลิป (อ่านแค่ส่วนหัวไฟล์) — อ่านไม่ได้/ช้าเกิน 6 วิ = 16:9 */
function videoSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const done = (w: number, h: number) => {
      clearTimeout(t);
      v.removeAttribute("src");
      resolve(w > 0 && h > 0 ? { w, h } : { w: 16, h: 9 });
    };
    const t = setTimeout(() => done(0, 0), 6000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight);
    v.onerror = () => done(0, 0);
    v.src = url;
  });
}
