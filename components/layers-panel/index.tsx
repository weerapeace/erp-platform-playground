"use client";

/**
 * 🗂️ LayersPanel — แผงชั้นของกลาง (เจ้าของเลือก widget 2026-12-14 ข้อ 1-5)
 *   ทุกตัวแก้ไขที่มี "ชั้น" ของชิ้นบนผืน ใช้แผงนี้ตัวเดียว: ตัวออกแบบการ์ด · ตัวจัดผืนหน้าเว็บ
 *
 *   const layers = useLayerActions({ items, info, patch, onChange, selected, onSelect });
 *   <LayersPanel {...props} actions={layers} />          // ไม่ส่ง actions = แผงสร้างเอง
 *   ปุ่มลัดบนผืน: if (layers.hotkey(e)) e.preventDefault();   // Ctrl+G / Ctrl+Shift+G
 *
 * - items เรียงแบบที่วาด (ตัวแรก = ล่างสุด) · แผงแสดงบนสุดไว้บน
 * - ลากแถวสลับชั้น (เมาส์ลากทั้งแถวได้ · นิ้วกดค้างแถว หรือจับ ⠿) · วางกลางหัวกลุ่ม = เข้ากลุ่ม · ช่องล่างสุด = ออกนอกกลุ่ม
 *   ⠿ แตะเฉย ๆ = เมนู (ขึ้น/ลง/บนสุด/ล่างสุด · เลือก · จัดกลุ่ม · เปลี่ยนชื่อ · ลบ) — มือถือไม่ต้องลาก · คลิกขวาแถว = เมนูเดียวกัน
 * - เลือกหลายชั้น: Ctrl/⌘+คลิก · Shift+คลิก = ทั้งช่วง (กฎกลาง lib/range-select) · วงกลมหน้าแถว (มือถือเห็นตลอด)
 *   เลือก ≥ 2 = แถบคำสั่งกลาง BulkActionBar (จัดกลุ่ม · แยกกลุ่ม · ซ่อน · ล็อก · ลบ)
 * - กลุ่ม (ชั้นเดียว ไม่ซ้อน): พับ/กาง · 👁/🔒 หัวกลุ่ม = ทั้งกลุ่ม · ดับเบิลคลิกชื่อ = เปลี่ยนชื่อ (ชิ้นก็ได้)
 * - ทุกคำสั่ง = onChange ครั้งเดียว → หน้าเจ้าของเก็บประวัติ (Ctrl+Z ย้อนได้ทีละขั้น) · ลบ = แจ้งผลมีปุ่มย้อนกลับ (คืนที่ชั้นเดิม)
 * - ไม่บันทึกอะไรเอง — ข้อมูลเป็นของหน้าเจ้าของ (บันทึก/ลงประวัติตามปกติของหน้านั้น)
 * ตรรกะ pure: lib/layer-tree (เทสต์ lib/__tests__/layer-tree.test.ts) · คู่มือ docs/layers-panel.md · ตัวอย่าง app/_demos/layers-panel-preview
 */
import { Fragment, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import {
  applyLayerPlan, groupIdOfKey, groupKey, isGroupKey, LAYER_END, layerHotkey, layerRows, newLayerGroupId, pickLayers,
  planGroup, planMove, planStep, planUngroup, rowSelected, type DropWhere, type LayerPlan, type LayerRow, type LayerTarget, type StepDir,
} from "@/lib/layer-tree";
import { shortcutKey } from "@/lib/shortcut-key";
import { isTypingTarget } from "@/lib/record-nav-keys";

/** ข้อมูลที่แผงต้องรู้ของชิ้น 1 ชิ้น (หน้าเจ้าของแปลงจากชิ้นของตัวเอง) */
export type LayerInfo = {
  id: string;
  /** ชื่อที่ผู้ใช้ตั้งเอง (ว่าง = ใช้ autoName) */
  name?: string | null;
  /** ชื่ออัตโนมัติตามชนิด/เนื้อหา (แปลภาษาแล้ว) */
  autoName: string;
  /** ไอคอนชนิด ("i:photo") — ไม่มีรูปย่อ/สี จะโชว์ตัวนี้ */
  icon?: string;
  /** url รูปย่อ (เจ้าของเลือกข้อ 1) */
  thumb?: string | null;
  /** สีพื้นรูปย่อ (รูปทรง) */
  swatch?: string | null;
  /** ป้ายเล็กท้ายแถว เช่น "ข้อความจากลูกค้า" */
  badge?: string | null;
  hidden?: boolean;
  locked?: boolean;
  groupId?: string | null;
  groupName?: string | null;
  /** ตัดตามชั้นล่าง (โชว์เฉพาะในรูปทรงชั้นใต้ · แผงที่เปิด clipLayers) */
  clip?: boolean;
  /** รูปย่อมาสก์ (มี = โชว์ชิปข้างรูปชั้น) */
  maskThumb?: string | null;
  /** รายการเอฟเฟกต์ของชั้น (พับไว้ก่อน กด "fx" กาง) */
  fx?: LayerFx[];
}
/** สิ่งที่แผงขอเปลี่ยนในชิ้น 1 ชิ้น */
export type LayerPatch = { hidden?: boolean; locked?: boolean; name?: string | null; groupId?: string | null; groupName?: string | null; clip?: boolean };
export type LayerChangeKind = "reorder" | "group" | "ungroup" | "hide" | "lock" | "rename" | "delete" | "restore" | "clip";
/** เอฟเฟกต์ 1 รายการใต้ชั้น (แผงที่ส่ง fx มา · รอบ 4 ข้อ 15) — on = เปิดอยู่ */
export type LayerFx = { key: string; label: string; on: boolean; icon?: string };

export type LayerSource<T> = {
  /** ชิ้นเรียงแบบที่วาด: ตัวแรก = ล่างสุด */
  items: readonly T[];
  info: (item: T) => LayerInfo;
  patch: (item: T, p: LayerPatch) => T;
  /** ทุกคำสั่งเรียกครั้งเดียว → หน้าเจ้าของเก็บเป็นประวัติ 1 ขั้น */
  onChange: (next: T[], kind: LayerChangeKind) => void;
  /** id ชิ้นที่เลือกอยู่ */
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  /** ลบชิ้นนี้ได้ไหม (ไม่ใส่ = ได้ทุกชิ้นที่ไม่ล็อก) */
  deletable?: (item: T) => boolean;
  newGroupId?: () => string;
  /** เปิดคำสั่ง "ตัดตามชั้นล่าง" (Alt+คลิกแถว · Ctrl+Alt+G · เมนู) — patch ต้องรับ clip */
  clipLayers?: boolean;
};

export type LayerActions = ReturnType<typeof useLayerActions>;

/** คำสั่งของแผงชั้น — ใช้ร่วมกันระหว่างแผงกับผืน (ปุ่มลัด / แถบปุ่มลอย) */
export function useLayerActions<T>(src: LayerSource<T>) {
  const t = useT();
  const toast = useToast();
  const live = useRef(src);
  live.current = src;
  const infos = useMemo(() => src.items.map(src.info), [src.items, src.info]);
  const liveInfos = () => live.current.items.map(live.current.info);
  const nodes = useMemo(() => infos.map((i) => ({ id: i.id, groupId: i.groupId ?? null })), [infos]);

  const groupNameOf = (gid: string) => liveInfos().find((i) => i.groupId === gid && i.groupName)?.groupName ?? null;
  const apply = (plan: LayerPlan | null, kind: LayerChangeKind, extra?: (item: T, info: LayerInfo) => LayerPatch | null) => {
    if (!plan) return false;
    const s = live.current;
    let next = applyLayerPlan(s.items, (it) => s.info(it).id, (it) => s.info(it).groupId, plan,
      (it, g) => s.patch(it, { groupId: g, groupName: g ? groupNameOf(g) : null }));
    if (extra) next = next.map((it) => { const p = extra(it, s.info(it)); return p ? s.patch(it, p) : it; });
    s.onChange(next, kind);
    return true;
  };
  const sel = () => live.current.selected;
  const nodesNow = () => liveInfos().map((i) => ({ id: i.id, groupId: i.groupId ?? null }));

  const group = (ids: readonly string[] = sel()) => {
    const gid = (live.current.newGroupId ?? newLayerGroupId)();
    const set = new Set(ids);
    return apply(planGroup(nodesNow(), ids, gid), "group", (_it, i) => (set.has(i.id) ? { groupName: null } : null));
  };
  const ungroup = (ids: readonly string[] = sel()) => apply(planUngroup(nodesNow(), ids), "ungroup");
  const move = (ids: readonly string[], target: LayerTarget) => apply(planMove(nodesNow(), ids, target), "reorder");
  const step = (key: string, dir: StepDir) => apply(planStep(nodesNow(), key, dir), "reorder");
  /** ซ่อน/ล็อก — ทุกตัวเป็นอยู่แล้ว = ปิด · ไม่งั้น = เปิดทุกตัว */
  const toggleFlag = (ids: readonly string[], flag: "hidden" | "locked") => {
    const s = live.current;
    const set = new Set(ids);
    const on = !liveInfos().filter((i) => set.has(i.id)).every((i) => !!i[flag]);
    s.onChange(s.items.map((it) => (set.has(s.info(it).id) ? s.patch(it, { [flag]: on }) : it)), flag === "hidden" ? "hide" : "lock");
  };
  const rename = (key: string, name: string) => {
    const s = live.current;
    const clean = name.trim().slice(0, 60) || null;
    const gid = groupIdOfKey(key);
    s.onChange(s.items.map((it) => {
      const i = s.info(it);
      if (gid ? i.groupId !== gid : i.id !== key) return it;
      return s.patch(it, gid ? { groupName: clean } : { name: clean });
    }), "rename");
  };
  /** ลบ (ข้ามชิ้นที่ล็อก/ลบไม่ได้) — แจ้งผลมีปุ่มย้อนกลับ คืนชิ้นที่ชั้นเดิม */
  const remove = (ids: readonly string[] = sel()) => {
    const s = live.current;
    const set = new Set(ids);
    const can = (it: T) => !s.info(it).locked && (s.deletable?.(it) ?? true);
    const gone = s.items.map((it, i) => ({ it, i })).filter(({ it }) => set.has(s.info(it).id) && can(it));
    const skipped = ids.length - gone.length;
    if (!gone.length) {
      if (skipped) toast.info(t("ชั้นที่เลือกล็อกอยู่ — ปลดล็อกก่อนลบ", "The selected layers are locked — unlock them first"));
      return false;
    }
    const goneIds = new Set(gone.map((g) => s.info(g.it).id));
    s.onChange(s.items.filter((it) => !goneIds.has(s.info(it).id)), "delete");
    s.onSelect(s.selected.filter((id) => !goneIds.has(id)));
    const msg = t(`ลบ ${gone.length} ชั้นแล้ว`, `Deleted ${gone.length} layer${gone.length > 1 ? "s" : ""}`) + (skipped ? t(` · ข้าม ${skipped} ชั้นที่ล็อก`, ` · skipped ${skipped} locked`) : "");
    toast.undo(msg, () => {
      const cur = live.current;
      const have = new Set(cur.items.map((it) => cur.info(it).id));
      const next = [...cur.items];
      for (const g of gone) if (!have.has(cur.info(g.it).id)) next.splice(Math.min(g.i, next.length), 0, g.it);
      cur.onChange(next, "restore");
      cur.onSelect([...goneIds]);
    }, { label: t("ย้อนกลับ", "Undo") });
    return true;
  };
  /** ปุ่มลัดกลุ่ม — คืน true = จัดการแล้ว (ให้หน้าเรียก preventDefault) */
  const hotkey = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; key: string; code: string }) => {
    const a = layerHotkey(e, shortcutKey(e));
    if (!a) return false;
    if (a === "clip") { if (!live.current.clipLayers) return false; toggleClip(); return true; }
    if (a === "group") { if (sel().length >= 2) group(); else toast.info(t("เลือกอย่างน้อย 2 ชั้นก่อนจัดกลุ่ม", "Select at least 2 layers to group")); }
    else ungroup();
    return true;
  };
  /** ตัดตามชั้นล่าง: ทุกตัวตัดอยู่แล้ว = ปลด · ไม่งั้น = ตัดทุกตัว (ชั้นล่างสุดตัดไม่ได้ — ไม่มีฐาน) */
  const toggleClip = (ids: readonly string[] = sel()) => {
    const s = live.current;
    if (!s.clipLayers) return false;
    const all = liveInfos();
    const set = new Set(ids.filter((id) => all.findIndex((i) => i.id === id) > 0));
    if (!set.size) { toast.info(t("ชั้นล่างสุดตัดไม่ได้ — ต้องมีชั้นอยู่ใต้", "The bottom layer can't be clipped — it needs a layer below")); return false; }
    const on = !all.filter((i) => set.has(i.id)).every((i) => !!i.clip);
    s.onChange(s.items.map((it) => (set.has(s.info(it).id) ? s.patch(it, { clip: on }) : it)), "clip");
    return true;
  };
  return { infos, nodes, group, ungroup, move, step, toggleFlag, rename, remove, hotkey, toggleClip };
}

const DRAG_PX = 4;
/** ชนิดข้อมูลตอนลากเอฟเฟกต์ข้ามชั้น (ลากแบบเบราว์เซอร์ · ไม่ปนกับลากสลับชั้น) */
const FX_DT = "application/x-erp-layer-fx";
const HOLD_MS = 350;

export function LayersPanel<T>({ actions: given, onHover, emptyText, collapseKey, className = "", readOnly = false, onFxToggle, onFxMove, addAdjust, ...src }: LayerSource<T> & {
  /** ตาเปิด/ปิดเอฟเฟกต์ในรายการ fx ของชั้น (ส่งเมื่อ info ให้ fx มา) */
  onFxToggle?: (id: string, fxKey: string) => void;
  /** ลากเอฟเฟกต์ไปชั้นอื่น (กด Alt ค้าง = คัดลอก) · มือถือ = เมนูของรายการ */
  onFxMove?: (fromId: string, fxKey: string, toId: string, copy: boolean) => void;
  /** ปุ่ม "+ ชั้นปรับ" เลือกพรีเซ็ตทันที */
  addAdjust?: { presets: { key: string; label: string }[]; onAdd: (presetKey: string | null) => void };
  /** ส่งมาเมื่อหน้าใช้คำสั่งเดียวกันที่อื่น (ปุ่มลัดบนผืน) — ไม่ส่ง = แผงสร้างเอง */
  actions?: LayerActions;
  /** ชี้แถว = ไฮไลต์ชิ้นบนผืน (เจ้าของเลือกข้อ 5) · null = เลิกชี้ */
  onHover?: (ids: string[] | null) => void;
  emptyText?: ReactNode;
  /** จำกลุ่มที่พับไว้ (ต่อผืน) */
  collapseKey?: string;
  className?: string;
  /** ดูอย่างเดียว (ไม่มีสิทธิ์แก้) */
  readOnly?: boolean;
}) {
  const t = useT();
  const own = useLayerActions(src);
  const act = given ?? own;
  const ctx = useContextMenu();
  const infoById = useMemo(() => new Map(act.infos.map((i) => [i.id, i] as const)), [act.infos]);

  // ── กลุ่มที่พับ (จำในเครื่องต่อผืน) ──
  const storeKey = collapseKey ? `erp.layersPanel.collapsed.${collapseKey}` : null;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    if (!storeKey || typeof window === "undefined") return new Set();
    try { return new Set(JSON.parse(window.localStorage.getItem(storeKey) ?? "[]") as string[]); } catch { return new Set(); }
  });
  const toggleCollapse = (gid: string) => setCollapsed((p) => {
    const n = new Set(p);
    if (n.has(gid)) n.delete(gid); else n.add(gid);
    if (storeKey) try { window.localStorage.setItem(storeKey, JSON.stringify([...n].slice(-50))); } catch { /* เต็ม/ปิด = ไม่จำ */ }
    return n;
  });

  const rows = useMemo(() => layerRows(act.nodes, collapsed), [act.nodes, collapsed]);
  // ── รายการเอฟเฟกต์ใต้ชั้น (พับไว้ก่อน · ข้อเสนอ 2) + ลากเอฟเฟกต์ข้ามชั้น (ข้อเสนอ 5) ──
  const [fxOpen, setFxOpen] = useState<Set<string>>(() => new Set());
  const toggleFx = (id: string) => setFxOpen((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [fxDrop, setFxDrop] = useState<string | null>(null);
  const fxDragOver = (id: string, e: ReactDragEvent) => {
    if (!onFxMove || readOnly || !e.dataTransfer.types.includes(FX_DT)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.altKey ? "copy" : "move";
    if (fxDrop !== id) setFxDrop(id);
  };
  const fxDropOn = (id: string, e: ReactDragEvent) => {
    setFxDrop(null);
    if (!onFxMove || readOnly) return;
    try {
      const d = JSON.parse(e.dataTransfer.getData(FX_DT) || "null") as { from: string; key: string } | null;
      if (!d) return;
      e.preventDefault();
      if (d.from !== id) onFxMove(d.from, d.key, id, e.altKey);
    } catch { /* ข้อมูลลากไม่ใช่ของแผงนี้ */ }
  };
  const fxMenu = (fromId: string, fxKey: string): ContextMenuItem[] => {
    const others = act.infos.filter((i) => i.id !== fromId && !i.locked);
    const nm = (i: LayerInfo) => i.name || i.autoName || "";
    if (!others.length) return [{ key: "none", label: t("ไม่มีชั้นอื่นให้ย้ายไป", "No other layer to move to"), disabled: true }];
    const list = others.slice().reverse().slice(0, 12);
    return [
      { type: "section", key: "mv", label: t("ย้ายไปชั้น", "Move to layer") },
      ...list.map((i): ContextMenuItem => ({ key: `m${i.id}`, label: nm(i), icon: "i:stack-2", onSelect: () => onFxMove?.(fromId, fxKey, i.id, false) })),
      { type: "section", key: "cp", label: t("คัดลอกไปชั้น", "Copy to layer") },
      ...list.map((i): ContextMenuItem => ({ key: `c${i.id}`, label: nm(i), icon: "i:copy", onSelect: () => onFxMove?.(fromId, fxKey, i.id, true) })),
    ];
  };
  const sel = useMemo(() => new Set(src.selected), [src.selected]);
  const anchor = useRef<string | null>(null);
  const multi = sel.size >= 2;

  // ── เปลี่ยนชื่อ (ดับเบิลคลิก / F2 / เมนู) ──
  const [renaming, setRenamingState] = useState<string | null>(null);
  const renamingRef = useRef<string | null>(null);
  const setRenaming = (key: string | null) => { renamingRef.current = key; setRenamingState(key); };
  /** จบการเปลี่ยนชื่อครั้งเดียว (Enter แล้วช่องหาย = blur ตามมา ไม่บันทึกซ้ำ) · ชื่อเดิม = ไม่ลงประวัติ */
  const commitRename = (key: string, value: string, before: string) => {
    if (renamingRef.current !== key) return;
    setRenaming(null);
    if (value.trim() !== before.trim()) act.rename(key, value);
  };
  const groupLabel = (row: Extract<LayerRow, { kind: "group" }>) => row.ids.map((id) => infoById.get(id)?.groupName).find(Boolean) || t("กลุ่ม", "Group");
  const nameOf = (row: LayerRow) => (row.kind === "group" ? groupLabel(row) : (infoById.get(row.id)?.name || infoById.get(row.id)?.autoName || ""));
  const rowFlag = (row: LayerRow, flag: "hidden" | "locked") => row.ids.length > 0 && row.ids.every((id) => !!infoById.get(id)?.[flag]);

  const pick = (key: string, mods: { toggle?: boolean; shift?: boolean }) => {
    src.onSelect([...pickLayers(rows, sel, key, { ...mods, anchor: anchor.current })]);
    anchor.current = key;
  };

  // ── ลากสลับชั้น (Pointer Events แบบเดียวกับ SortableList — เชื่อได้ทั้งเมาส์และนิ้ว) ──
  const rootRef = useRef<HTMLDivElement>(null);
  const [dragKeys, setDragKeys] = useState<string[] | null>(null);
  const [drop, setDrop] = useState<LayerTarget | null>(null);
  const dropRef = useRef<LayerTarget | null>(null);
  const suppressClick = useRef(false);
  const startDrag = (row: LayerRow, e: ReactPointerEvent<HTMLElement>, mode: "move" | "hold") => {
    if (readOnly || e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY;
    let active = false, cancelled = false;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    const ids = rowSelected(row, sel) && sel.size > row.ids.length ? [...sel] : row.ids;
    const scroller = (() => {
      let el: HTMLElement | null = rootRef.current;
      while (el) { const o = getComputedStyle(el).overflowY; if ((o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight) return el; el = el.parentElement; }
      return null;
    })();
    const activate = () => {
      if (active || cancelled) return;
      active = true;
      setDragKeys(ids);
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
      if (mode === "hold") { try { navigator.vibrate?.(10); } catch { /* บางเครื่องไม่มี */ } }
    };
    const blockScroll = (ev: TouchEvent) => { if (active) ev.preventDefault(); };
    if (mode === "hold") { holdTimer = setTimeout(activate, HOLD_MS); window.addEventListener("touchmove", blockScroll, { passive: false }); }
    const setTarget = (tg: LayerTarget | null) => {
      const a = dropRef.current;
      if (a?.key === tg?.key && a?.where === tg?.where) return;
      dropRef.current = tg;
      setDrop(tg);
    };
    const moveH = (ev: PointerEvent) => {
      if (!active) {
        const d = Math.hypot(ev.clientX - sx, ev.clientY - sy);
        if (mode === "hold") { if (d > 8) { cancelled = true; up(); } return; }
        if (d < DRAG_PX) return;
        activate();
      }
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (ev.clientY < r.top + 28) scroller.scrollTop -= 10; else if (ev.clientY > r.bottom - 28) scroller.scrollTop += 10;
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      if (!el || !rootRef.current?.contains(el)) { setTarget(null); return; }
      if (el.closest("[data-layer-end]")) { setTarget({ key: LAYER_END, where: "below" }); return; }
      const rowEl = el.closest("[data-layer-row]") as HTMLElement | null;
      const key = rowEl?.getAttribute("data-layer-row");
      if (!rowEl || !key) { setTarget(null); return; }
      const rc = rowEl.getBoundingClientRect();
      const y = (ev.clientY - rc.top) / Math.max(1, rc.height);
      let where: DropWhere;
      if (isGroupKey(key)) {
        const isCollapsed = collapsed.has(key.slice(2));
        where = y < 0.3 ? "above" : isCollapsed && y > 0.7 ? "below" : "inside";
      } else where = y < 0.5 ? "above" : "below";
      setTarget({ key, where });
    };
    function up() {
      if (holdTimer) clearTimeout(holdTimer);
      window.removeEventListener("pointermove", moveH);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("touchmove", blockScroll);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      const tg = dropRef.current;
      if (active) {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
        if (tg) act.move(ids, tg);
      }
      cancelled = true;
      active = false;
      dropRef.current = null;
      setDrop(null);
      setDragKeys(null);
    }
    window.addEventListener("pointermove", moveH);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // ── เมนู (คลิกขวาแถว · แตะ ⠿) ──
  const menuFor = (row: LayerRow): ContextMenuItem[] => {
    const target = rowSelected(row, sel) && sel.size > row.ids.length ? [...sel] : row.ids;
    const inGroup = target.some((id) => !!infoById.get(id)?.groupId);
    const hidden = target.every((id) => !!infoById.get(id)?.hidden);
    const locked = target.every((id) => !!infoById.get(id)?.locked);
    const single = target.length === row.ids.length;
    const items: ContextMenuItem[] = [];
    if (!readOnly) {
      items.push({ key: "rename", label: t("เปลี่ยนชื่อ", "Rename"), icon: "i:pencil", shortcut: "R", onSelect: () => setRenaming(row.key) });
      if (single) {
        items.push({ type: "divider", key: "d1" });
        items.push({ key: "top", label: t("ไปบนสุด", "Bring to front"), icon: "i:chevron-up", onSelect: () => act.step(row.key, "top") });
        items.push({ key: "up", label: t("ขึ้น 1 ชั้น", "Up one layer"), icon: "i:chevron-up", onSelect: () => act.step(row.key, "up") });
        items.push({ key: "down", label: t("ลง 1 ชั้น", "Down one layer"), icon: "i:chevron-down", onSelect: () => act.step(row.key, "down") });
        items.push({ key: "bottom", label: t("ไปล่างสุด", "Send to back"), icon: "i:chevron-down", onSelect: () => act.step(row.key, "bottom") });
      }
      items.push({ type: "divider", key: "d2" });
      items.push({ key: "pick", label: rowSelected(row, sel) ? t("เลิกเลือกชั้นนี้", "Deselect this layer") : t("เลือกชั้นนี้เพิ่ม", "Add to selection"), icon: "i:square-check", onSelect: () => pick(row.key, { toggle: true }) });
      if (target.length >= 2) items.push({ key: "group", label: t("จัดกลุ่ม", "Group"), icon: "i:folder-plus", shortcut: "G", onSelect: () => act.group(target) });
      if (inGroup) items.push({ key: "ungroup", label: t("แยกกลุ่ม", "Ungroup"), icon: "i:folder-open", shortcut: "U", onSelect: () => act.ungroup(target) });
      if (src.clipLayers && row.kind === "item") {
        const clipped = target.every((id) => !!infoById.get(id)?.clip);
        items.push({ key: "clip", label: clipped ? t("เลิกตัดตามชั้นล่าง", "Release clipping mask") : t("ตัดตามชั้นล่าง", "Clip to layer below"), icon: "i:corner-down-right", shortcut: "Ctrl+Alt+G", onSelect: () => act.toggleClip(target) });
      }
      items.push({ key: "hide", label: hidden ? t("แสดง", "Show") : t("ซ่อน", "Hide"), icon: hidden ? "i:eye" : "i:eye-off", shortcut: "H", onSelect: () => act.toggleFlag(target, "hidden") });
      items.push({ key: "lock", label: locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock"), icon: locked ? "i:lock-open" : "i:lock", shortcut: "L", onSelect: () => act.toggleFlag(target, "locked") });
      items.push({ key: "del", label: target.length > 1 ? t(`ลบ ${target.length} ชั้น`, `Delete ${target.length} layers`) : t("ลบ", "Delete"), icon: "i:trash", danger: true, onSelect: () => act.remove(target) });
    }
    return items;
  };
  const openMenuAt = (row: LayerRow, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    ctx.open({ clientX: r.left, clientY: r.bottom + 2 }, menuFor(row), { title: nameOf(row) });
  };

  // ── คีย์ลัดเมื่อโฟกัสอยู่ในแผง ──
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (readOnly || isTypingTarget(e.target)) return;
    if (act.hotkey(e)) { e.preventDefault(); return; }
    const k = shortcutKey(e.nativeEvent);
    if ((e.ctrlKey || e.metaKey) && k === "a") { e.preventDefault(); src.onSelect(act.infos.map((i) => i.id)); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && sel.size) { e.preventDefault(); act.remove(); return; }
    if (e.key === "F2" && anchor.current) { e.preventDefault(); setRenaming(anchor.current); return; }
    if (e.key === "Escape" && sel.size) { e.preventDefault(); src.onSelect([]); }
  };

  const selIds = [...sel];
  const anyGrouped = selIds.some((id) => !!infoById.get(id)?.groupId);
  const oneWholeGroup = rows.some((r) => r.kind === "group" && r.ids.length === sel.size && rowSelected(r, sel));
  const allHidden = selIds.length > 0 && selIds.every((id) => !!infoById.get(id)?.hidden);
  const allLocked = selIds.length > 0 && selIds.every((id) => !!infoById.get(id)?.locked);
  const barBtn = "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-white hover:bg-white/10";
  const iconBtn = "grid h-7 w-6 shrink-0 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div ref={rootRef} className={`outline-none ${className}`} tabIndex={-1} onKeyDown={onKeyDown} onMouseLeave={() => onHover?.(null)} data-layers-panel="">
      {!rows.length && <p className="py-2 text-[12px] text-slate-400">{emptyText ?? t("ยังไม่มีชิ้นบนผืน", "Nothing on the canvas yet")}</p>}
      {rows.length > 0 && !readOnly && (
        <p className="mb-1.5 text-[11px] leading-snug text-slate-400">
          {t("ลากแถวสลับชั้น · Ctrl/Shift+คลิก หรือกดวงกลม = เลือกหลายชั้น · ลากไปวางบนกลุ่ม = เข้ากลุ่ม", "Drag rows to reorder · Ctrl/Shift+click or tap the circle to select several · drop on a group to add to it")}
          {src.clipLayers && t(" · Alt+คลิกแถว = ตัดตามชั้นล่าง", " · Alt+click a row = clip to the layer below")}
        </p>
      )}
      {addAdjust && !readOnly && (
        <button type="button" className="mb-1.5 inline-flex h-8 items-center gap-1 rounded-md border border-dashed border-violet-300 px-2 text-[12px] text-violet-700 hover:bg-violet-50"
          title={t("ชั้นปรับ = แต่งทุกชิ้นที่อยู่ใต้ชั้นนี้ (อยู่ในกลุ่ม = เฉพาะกลุ่มนั้น)", "Adjustment layer = adjusts everything below it (inside a group = that group only)")}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            ctx.open({ clientX: r.left, clientY: r.bottom + 2 }, [
              { type: "section", key: "s", label: t("เริ่มจากพรีเซ็ต · แก้ละเอียดทีหลังได้", "Start from a preset · fine-tune later") },
              ...addAdjust.presets.map((p) => ({ key: p.key, label: p.label, icon: "i:sparkles", onSelect: () => addAdjust.onAdd(p.key) })),
              { type: "divider", key: "d" },
              { key: "blank", label: t("ว่าง (ตั้งค่าเอง)", "Blank (set it up yourself)"), icon: "i:adjustments", onSelect: () => addAdjust.onAdd(null) },
            ], { title: t("เพิ่มชั้นปรับ", "Add adjustment layer") });
          }}>
          <Icon value="i:adjustments" /> {t("+ ชั้นปรับ", "+ Adjustment layer")}
        </button>
      )}
      <div className="space-y-1" role="tree" aria-label={t("ชั้น", "Layers")} aria-multiselectable>
        {rows.map((row) => {
          const isGroup = row.kind === "group";
          const info = isGroup ? null : infoById.get(row.id);
          const on = rowSelected(row, sel);
          const hidden = rowFlag(row, "hidden");
          const locked = rowFlag(row, "locked");
          const someHidden = !hidden && row.ids.some((id) => !!infoById.get(id)?.hidden);
          const someLocked = !locked && row.ids.some((id) => !!infoById.get(id)?.locked);
          const dragging = !!dragKeys && row.ids.every((id) => dragKeys.includes(id));
          const dt = drop?.key === row.key ? drop.where : null;
          const label = nameOf(row);
          const rawName = isGroup ? (row.ids.map((id) => infoById.get(id)?.groupName).find(Boolean) ?? "") : (info?.name ?? "");
          const fxList = info?.fx ?? [];
          const fxShown = !!info && fxOpen.has(info.id);
          return (
            <Fragment key={row.key}>
            <div data-layer-row={row.key} role="treeitem"
              onDragOver={info ? (e) => fxDragOver(info.id, e) : undefined}
              onDragLeave={info ? () => setFxDrop((p) => (p === info.id ? null : p)) : undefined}
              onDrop={info ? (e) => fxDropOn(info.id, e) : undefined} aria-selected={on} aria-expanded={isGroup ? !row.collapsed : undefined}
              {...ctx.bind(() => { if (!on) pick(row.key, {}); return menuFor(row); }, { title: label, longPress: false })}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest("button,input,[data-layer-handle]")) return;
                startDrag(row, e, e.pointerType === "mouse" ? "move" : "hold");
              }}
              onClick={(e) => {
                if (suppressClick.current || (e.target as HTMLElement).closest("button,input,[data-layer-handle]")) return;
                if (e.altKey && src.clipLayers && !readOnly && row.kind === "item") { act.toggleClip([row.id]); return; }
                const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
                pick(row.key, { toggle: e.ctrlKey || e.metaKey || (touch && multi), shift: e.shiftKey });
              }}
              onDoubleClick={(e) => { if (!readOnly && !(e.target as HTMLElement).closest("button,input")) setRenaming(row.key); }}
              onMouseEnter={() => onHover?.(row.ids)}
              style={{ WebkitTouchCallout: "none" }}
              className={`group/lr relative flex min-h-9 cursor-pointer select-none items-center gap-1 rounded-md border px-1 text-[12px] [@media(pointer:coarse)]:min-h-11 ${row.kind === "item" && row.inGroup ? "ml-4 border-l-2 border-l-violet-200" : ""} ${on ? "border-violet-300 bg-violet-50" : isGroup ? "border-slate-200 bg-slate-50 hover:bg-slate-100" : "border-slate-200 bg-white hover:bg-slate-50"} ${dragging ? "opacity-40" : ""} ${dt === "inside" || (info && fxDrop === info.id) ? "ring-2 ring-violet-400" : ""}`}>
              {dt === "above" && <span aria-hidden className="pointer-events-none absolute inset-x-0 -top-[3px] h-[2px] rounded bg-violet-500" />}
              {dt === "below" && <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-[3px] h-[2px] rounded bg-violet-500" />}
              {!readOnly && (
                <button type="button" onClick={() => pick(row.key, { toggle: true })} aria-pressed={on}
                  title={on ? t("เลิกเลือก", "Deselect") : t("เลือกเพิ่ม", "Add to selection")} aria-label={on ? t("เลิกเลือก", "Deselect") : t("เลือกเพิ่ม", "Add to selection")}
                  className={`grid h-7 w-5 shrink-0 place-items-center ${on || multi ? "" : "opacity-0 group-hover/lr:opacity-100 [@media(pointer:coarse)]:opacity-100"}`}>
                  <span className={`grid h-4 w-4 place-items-center rounded-full border text-[9px] ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300 bg-white"}`}>{on && <Icon value="i:check" />}</span>
                </button>
              )}
              {!readOnly && (
                <span data-layer-handle="" role="button" tabIndex={0} aria-label={t("ลากเพื่อสลับชั้น · แตะ = เมนู", "Drag to reorder · tap for menu")} title={t("ลากเพื่อสลับชั้น · แตะ = เมนู", "Drag to reorder · tap for menu")}
                  onPointerDown={(e) => { e.preventDefault(); startDrag(row, e, "move"); }}
                  onClick={(e) => { if (!suppressClick.current) openMenuAt(row, e.currentTarget); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openMenuAt(row, e.currentTarget); } }}
                  style={{ touchAction: "none" }}
                  className="grid h-7 w-4 shrink-0 cursor-grab place-items-center text-slate-300 hover:text-slate-500 active:cursor-grabbing"><Icon value="i:grip-vertical" /></span>
              )}
              {isGroup ? (
                <>
                  <button type="button" onClick={() => toggleCollapse(row.groupId)} aria-label={row.collapsed ? t("กางกลุ่ม", "Expand group") : t("พับกลุ่ม", "Collapse group")} title={row.collapsed ? t("กางกลุ่ม", "Expand group") : t("พับกลุ่ม", "Collapse group")}
                    className="grid h-7 w-5 shrink-0 place-items-center text-slate-500 hover:text-slate-800"><Icon value={row.collapsed ? "i:chevron-right" : "i:chevron-down"} /></button>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded bg-violet-100 text-violet-700"><Icon value={row.collapsed ? "i:folder" : "i:folder-open"} /></span>
                </>
              ) : <>
                {info?.clip && <span className="grid h-7 w-3 shrink-0 place-items-center text-violet-500" title={t("ตัดตามชั้นล่าง", "Clipped to the layer below")} aria-label={t("ตัดตามชั้นล่าง", "Clipped to the layer below")}><Icon value="i:corner-down-right" /></span>}
                <LayerThumb info={info} />
                {info?.maskThumb && <span className="grid h-7 w-6 shrink-0 place-items-center overflow-hidden rounded border border-slate-300 bg-black" title={t("มีมาสก์", "Has a mask")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={info.maskThumb} alt="" draggable={false} className="h-full w-full object-contain" />
                </span>}
              </>}
              {renaming === row.key ? (
                <input autoFocus defaultValue={rawName}
                  placeholder={isGroup ? t("ชื่อกลุ่ม", "Group name") : info?.autoName} maxLength={60} aria-label={t("ชื่อชั้น", "Layer name")}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") commitRename(row.key, e.currentTarget.value, rawName);
                    else if (e.key === "Escape") setRenaming(null);
                  }}
                  onBlur={(e) => commitRename(row.key, e.currentTarget.value, rawName)}
                  className="h-7 min-w-0 flex-1 rounded border border-violet-300 bg-white px-1.5 text-[12px] text-slate-800 outline-none focus:ring-2 focus:ring-violet-200" />
              ) : (
                <span className={`min-w-0 flex-1 truncate ${isGroup ? "font-medium text-slate-800" : ""} ${hidden ? "text-slate-300 line-through" : isGroup ? "" : "text-slate-700"}`} title={label}>
                  {label}{isGroup && <span className="ml-1 rounded bg-white px-1 text-[10px] font-normal text-slate-500 tabular-nums">{row.ids.length}</span>}
                </span>
              )}
              {fxList.length > 0 && renaming !== row.key && info && (
                <button type="button" onClick={() => toggleFx(info.id)} aria-expanded={fxShown}
                  title={fxShown ? t("พับรายการเอฟเฟกต์", "Collapse effects") : t("ดูเอฟเฟกต์ของชั้นนี้", "Show this layer's effects")}
                  className={`inline-flex h-6 shrink-0 items-center gap-0.5 rounded px-1 text-[10px] font-semibold italic ${fxList.some((f) => f.on) ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-400"}`}>
                  fx<Icon value={fxShown ? "i:chevron-down" : "i:chevron-right"} />
                </button>
              )}
              {info?.badge && renaming !== row.key && <span className="shrink-0 truncate rounded bg-amber-50 px-1 text-[10px] text-amber-700 max-w-[45%]">{info.badge}</span>}
              {!readOnly && (
                <span className="flex shrink-0 items-center [@media(pointer:coarse)]:hidden">
                  <button type="button" className={iconBtn} title={t("ขึ้น 1 ชั้น", "Up one layer")} aria-label={t("ขึ้น 1 ชั้น", "Up one layer")} onClick={() => act.step(row.key, "up")}><Icon value="i:chevron-up" /></button>
                  <button type="button" className={iconBtn} title={t("ลง 1 ชั้น", "Down one layer")} aria-label={t("ลง 1 ชั้น", "Down one layer")} onClick={() => act.step(row.key, "down")}><Icon value="i:chevron-down" /></button>
                </span>
              )}
              <button type="button" className={`${iconBtn} ${someHidden ? "text-violet-400" : ""}`} disabled={readOnly}
                title={hidden ? t("แสดง", "Show") : isGroup ? t("ซ่อนทั้งกลุ่ม", "Hide the whole group") : t("ซ่อน", "Hide")} aria-label={hidden ? t("แสดง", "Show") : t("ซ่อน", "Hide")}
                onClick={() => act.toggleFlag(row.ids, "hidden")}><Icon value={hidden ? "i:eye-off" : "i:eye"} /></button>
              <button type="button" className={`${iconBtn} ${someLocked ? "text-violet-400" : ""}`} disabled={readOnly}
                title={locked ? t("ปลดล็อก", "Unlock") : isGroup ? t("ล็อกทั้งกลุ่ม", "Lock the whole group") : t("ล็อก", "Lock")} aria-label={locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")}
                onClick={() => act.toggleFlag(row.ids, "locked")}><Icon value={locked ? "i:lock" : "i:lock-open"} /></button>
            </div>
            {fxShown && info && fxList.map((f) => (
              <div key={`${row.key}:fx:${f.key}`} role="group" aria-label={f.label}
                draggable={!!onFxMove && !readOnly && !info.locked}
                onDragStart={(e) => { e.dataTransfer.setData(FX_DT, JSON.stringify({ from: info.id, key: f.key })); e.dataTransfer.effectAllowed = "copyMove"; }}
                onDragEnd={() => setFxDrop(null)}
                title={onFxMove && !readOnly ? t("ลากไปวางบนชั้นอื่น = ย้าย · กด Alt ค้าง = คัดลอก", "Drag onto another layer to move · hold Alt to copy") : f.label}
                className={`flex min-h-7 items-center gap-1 rounded border border-dashed border-slate-200 bg-slate-50/70 px-1 text-[11px] [@media(pointer:coarse)]:min-h-9 ${row.kind === "item" && row.inGroup ? "ml-10" : "ml-6"} ${onFxMove && !readOnly ? "cursor-grab" : ""}`}>
                <Icon value={f.icon ?? "i:sparkles"} className={f.on ? "text-violet-500" : "text-slate-300"} />
                <span className={`min-w-0 flex-1 truncate ${f.on ? "text-slate-600" : "text-slate-400 line-through"}`}>{f.label}</span>
                {onFxMove && !readOnly && !info.locked && (
                  <button type="button" className={iconBtn} title={t("ย้าย/คัดลอกไปชั้นอื่น", "Move/copy to another layer")} aria-label={t("ย้าย/คัดลอกไปชั้นอื่น", "Move/copy to another layer")}
                    onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); ctx.open({ clientX: r.left, clientY: r.bottom + 2 }, fxMenu(info.id, f.key), { title: f.label }); }}><Icon value="i:dots-vertical" /></button>
                )}
                <button type="button" className={iconBtn} disabled={readOnly || !onFxToggle || info.locked}
                  title={f.on ? t("ปิดเอฟเฟกต์นี้", "Turn this effect off") : t("เปิดเอฟเฟกต์นี้", "Turn this effect on")} aria-label={f.on ? t("ปิดเอฟเฟกต์นี้", "Turn this effect off") : t("เปิดเอฟเฟกต์นี้", "Turn this effect on")}
                  onClick={() => onFxToggle?.(info.id, f.key)}><Icon value={f.on ? "i:eye" : "i:eye-off"} /></button>
              </div>
            ))}
            </Fragment>
          );
        })}
        {dragKeys && (
          <div data-layer-end="" className={`flex h-9 items-center justify-center rounded-md border border-dashed text-[11px] ${drop?.key === LAYER_END ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-400"}`}>
            {t("วางตรงนี้ = ล่างสุด (นอกกลุ่ม)", "Drop here = bottom (outside groups)")}
          </div>
        )}
      </div>
      {!readOnly && (
        <BulkActionBar placement="inline" count={multi || oneWholeGroup ? sel.size : 0} unit={t("ชั้น", "layers")} onClear={() => src.onSelect([])}>
          {sel.size >= 2 && !oneWholeGroup && <button type="button" className={barBtn} onClick={() => act.group()} title={t("จัดกลุ่ม (Ctrl+G)", "Group (Ctrl+G)")}><Icon value="i:folder-plus" /> {t("จัดกลุ่ม", "Group")}</button>}
          {anyGrouped && <button type="button" className={barBtn} onClick={() => act.ungroup()} title={t("แยกกลุ่ม (Ctrl+Shift+G)", "Ungroup (Ctrl+Shift+G)")}><Icon value="i:folder-open" /> {t("แยกกลุ่ม", "Ungroup")}</button>}
          <button type="button" className={barBtn} onClick={() => act.toggleFlag(selIds, "hidden")} title={allHidden ? t("แสดง", "Show") : t("ซ่อน", "Hide")} aria-label={allHidden ? t("แสดง", "Show") : t("ซ่อน", "Hide")}><Icon value={allHidden ? "i:eye" : "i:eye-off"} /></button>
          <button type="button" className={barBtn} onClick={() => act.toggleFlag(selIds, "locked")} title={allLocked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")} aria-label={allLocked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")}><Icon value={allLocked ? "i:lock-open" : "i:lock"} /></button>
          <button type="button" className={`${barBtn} text-rose-300 hover:text-rose-200`} onClick={() => act.remove()} title={t("ลบ (Delete)", "Delete (Delete)")} aria-label={t("ลบ", "Delete")}><Icon value="i:trash" /></button>
        </BulkActionBar>
      )}
      {ctx.element}
    </div>
  );
}

/** รูปย่อหน้าแถว (เจ้าของเลือกข้อ 1): รูปจริง · สีรูปทรง · ไอคอนชนิด */
function LayerThumb({ info }: { info: LayerInfo | null | undefined }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [info?.thumb]);
  const box = "grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded border border-slate-200";
  if (info?.thumb && !broken)
    return (
      <span className={`${box} bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:8px_8px]`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={info.thumb} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(true)} className="h-full w-full object-contain" />
      </span>
    );
  if (info?.swatch) return <span className={box} style={{ background: info.swatch }} />;
  return <span className={`${box} bg-slate-50 text-slate-500`}><Icon value={info?.icon ?? "i:square"} /></span>;
}

export { groupKey, LAYER_END };
