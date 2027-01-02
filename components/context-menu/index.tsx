"use client";

/**
 * 🖱️ ContextMenu — เมนูคลิกขวาของกลาง (เจ้าของเลือก widget 2026-12-10 · ใช้แรก: การ์ดงาน Design Dashboard)
 *
 *   const ctx = useContextMenu();
 *   <div {...ctx.bind(() => itemsFor(row), { title: row.code })}> … </div>
 *   {ctx.element}
 *   // หรือเปิดเองจากที่อื่น: ctx.open(e, items, { title }) · ctx.open(null, items, { sheet: true }) = แผ่นล่างเสมอ
 *
 * - คอม: คลิกขวา = เมนูขึ้นตรงจุดที่คลิก ไม่ล้นจอ (ชิดขวา/ล่างแล้วพลิก) · Esc / คลิกที่อื่น / เลื่อนจอ = ปิด
 * - Shift + คลิกขวา = เมนูปกติของเบราว์เซอร์ (ไม่ดัก)
 * - มือถือ/แท็บเล็ต: กดค้าง ~0.45 วิ = แผ่นเลื่อนขึ้นจากล่าง (BottomSheet กลาง) · เมนูย่อย = กดแล้วเข้าไปข้างใน มี "‹ กลับ"
 * - รายการ = ชนิดเดียวกับ MenuBar (MenuItem: item/radio/check/toggle/section/divider/submenu) วาดด้วย MenuPanel ตัวเดียวกัน
 * - คำสั่งอันตราย (danger) ย้ายไปท้ายเมนูเองพร้อมเส้นคั่น (lib/context-menu sortDangerLast)
 * - ปุ่มลัด: ใส่ shortcut: "S" ที่รายการ → โชว์ท้ายรายการ + กดตอนเมนูเปิด = เลือกเลย (shortcutKey รองรับแป้นไทย · พิมพ์ในช่องกรอก = ไม่ดัก)
 *   ปุ่มลัดของเมนูย่อย = เปิดเมนูย่อยนั้นขึ้นมาแทนที่
 * - ไม่บันทึกอะไรเอง — คำสั่งจริงเป็นของหน้าเจ้าของ (เปลี่ยนข้อมูล = หน้าเจ้าของทำ toast ย้อนกลับ + audit log เอง)
 *
 * ต่างจาก MenuBar: MenuBar = แถบหัวเมนูที่มองเห็นตลอด · ContextMenu = ไม่มีปุ่ม เปิดจากคลิกขวา/กดค้างบนสิ่งของ
 * คู่มือ: docs/context-menu.md · ตัวอย่าง: app/_demos/context-menu-preview
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MenuPanel, type MenuItem } from "@/components/menu-bar";
import { BottomSheet } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useEscLayer } from "@/components/modal/esc-layer";
import { clampMenuPosition, findShortcutItem, sortDangerLast } from "@/lib/context-menu";
import { shortcutKey } from "@/lib/shortcut-key";
import { isTypingTarget } from "@/lib/record-nav-keys";

export type { MenuItem as ContextMenuItem } from "@/components/menu-bar";

export type ContextMenuOpts = {
  /** หัวเมนู เช่น รหัส + ชื่อรายการที่คลิก */
  title?: ReactNode;
  subtitle?: ReactNode;
  /** true = แผ่นล่างเสมอ · false = เมนูลอยเสมอ · ไม่ใส่ = เลือกเอง (จอแคบ/นิ้ว = แผ่นล่าง) */
  sheet?: boolean;
  width?: number;
};
type At = { clientX: number; clientY: number } | null;
type State = { x: number; y: number; items: MenuItem[]; opts: ContextMenuOpts; sheet: boolean };

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 10;
const TOUCH_RECENT_MS = 1200;
const divider = (key: string): MenuItem => ({ type: "divider", key });
/** รายการติ๊ก/สวิตช์ที่เมนูยังเปิดค้าง → สลับเครื่องหมายให้เห็นทันที */
const flipItem = (items: MenuItem[], key: string): MenuItem[] => items.map((i) => (i.type === "check" && i.key === key ? { ...i, checked: !i.checked } : i.type === "toggle" && i.key === key ? { ...i, on: !i.on } : i.type === "submenu" && i.items ? { ...i, items: flipItem(i.items, key) } : i));
const hasAction = (items: MenuItem[]) => items.some((i) => i.type !== "divider" && i.type !== "section");

export function useContextMenu() {
  const [state, setState] = useState<State | null>(null);
  const lastTouch = useRef(0);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const openedAt = useRef(0);

  // จำว่าเพิ่งใช้นิ้วไหม — Android ส่ง contextmenu ตอนกดค้าง → ให้เปิดเป็นแผ่นล่าง
  useEffect(() => {
    const f = (e: PointerEvent) => { if (e.pointerType && e.pointerType !== "mouse") lastTouch.current = Date.now(); };
    window.addEventListener("pointerdown", f, true);
    return () => window.removeEventListener("pointerdown", f, true);
  }, []);

  const close = useCallback(() => setState(null), []);
  const open = useCallback((at: At, rawItems: MenuItem[], opts: ContextMenuOpts = {}) => {
    const live = (l: MenuItem[]): MenuItem[] => l.map((i) => (i.type === "check" || i.type === "toggle" ? { ...i, onSelect: () => { i.onSelect(); setState((s) => (s ? { ...s, items: flipItem(s.items, i.key) } : s)); } } : i.type === "submenu" && i.items ? { ...i, items: live(i.items) } : i));
    const items = live(sortDangerLast(rawItems.filter(Boolean), divider));
    if (!hasAction(items)) return;
    const narrow = typeof window !== "undefined" && window.matchMedia?.("(max-width: 639px)").matches;
    const touch = Date.now() - lastTouch.current < TOUCH_RECENT_MS;
    const sheet = opts.sheet ?? (!at || narrow || touch);
    openedAt.current = Date.now();
    setState({ x: at?.clientX ?? 0, y: at?.clientY ?? 0, items, opts, sheet });
  }, []);

  const cancelPress = () => { if (press.current) { clearTimeout(press.current.timer); press.current = null; } };
  useEffect(() => cancelPress, []);

  /** ผูกกับกล่อง/การ์ด: คลิกขวา (Shift = เมนูเบราว์เซอร์) + กดค้างบนจอสัมผัส (longPress: false = หน้ามีกดค้างของตัวเองแล้ว) */
  const bind = useCallback((getItems: () => MenuItem[] | null | undefined, opts?: ContextMenuOpts & { longPress?: boolean }) => {
    const fire = (at: At, forceSheet?: boolean) => {
      const items = getItems();
      if (!items?.length) return false;
      open(at, items, forceSheet ? { ...opts, sheet: true } : opts);
      return true;
    };
    return {
      onContextMenu: (e: ReactMouseEvent) => {
        if (e.shiftKey) return;
        if (Date.now() - openedAt.current < 600) { e.preventDefault(); return; }   // กดค้างเปิดไปแล้ว (iOS/Android ส่งซ้ำ)
        if (fire({ clientX: e.clientX, clientY: e.clientY })) { e.preventDefault(); e.stopPropagation(); cancelPress(); }
      },
      onPointerDown: (e: ReactPointerEvent) => {
        suppressClick.current = false;   // กดค้างรอบก่อนแล้วเครื่องไม่ส่ง click มา → อย่ากลืนการแตะครั้งใหม่
        if (opts?.longPress === false || e.pointerType === "mouse" || e.button > 0) return;
        cancelPress();
        const x = e.clientX, y = e.clientY;
        press.current = {
          x, y, timer: setTimeout(() => {
            press.current = null;
            if (fire(null, true)) { suppressClick.current = true; try { navigator.vibrate?.(15); } catch { /* บางเครื่องไม่มี */ } }
          }, LONG_PRESS_MS),
        };
      },
      onPointerMove: (e: ReactPointerEvent) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) cancelPress();
      },
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onClickCapture: (e: ReactMouseEvent) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        e.preventDefault(); e.stopPropagation();
      },
    };
  }, [open]);

  const element = state ? <ContextMenuView state={state} onClose={close} onReplace={(items, title) => setState((s) => (s ? { ...s, items, opts: { ...s.opts, title: title ?? s.opts.title } } : s))} /> : null;
  return { open, close, bind, element, isOpen: !!state };
}

function ContextMenuView({ state, onClose, onReplace }: { state: State; onClose: () => void; onReplace: (items: MenuItem[], title?: ReactNode) => void }) {
  // ปุ่มลัด — ทั้งเมนูลอยและแผ่นล่าง (คีย์บอร์ดต่อแท็บเล็ตได้)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      const k = e.key === "Enter" ? "enter" : shortcutKey(e);
      const hit = findShortcutItem(state.items, k);
      if (!hit) return;
      e.preventDefault(); e.stopPropagation();
      if (hit.type === "submenu") { if (hit.items?.length) onReplace(hit.items, hit.label); return; }
      if ("onSelect" in hit && hit.onSelect) hit.onSelect();
      const stay = hit.type === "check" || hit.type === "toggle" ? hit.keepOpen !== false : "keepOpen" in hit && !!hit.keepOpen;
      if (!stay) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [state.items, onClose, onReplace]);

  return state.sheet ? <SheetMenu state={state} onClose={onClose} /> : <FloatMenu state={state} onClose={onClose} />;
}

function FloatMenu({ state, onClose }: { state: State; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEscLayer(true, onClose);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos(clampMenuPosition(state.x, state.y, r.width, r.height, window.innerWidth, window.innerHeight));
  }, [state.x, state.y, state.items]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onScroll = (e: Event) => { if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return; onClose(); };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div ref={ref} data-context-menu="" onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[90]" style={{ left: pos?.left ?? state.x, top: pos?.top ?? state.y, visibility: pos ? "visible" : "hidden" }}>
      <div className="rounded-xl border border-slate-200 bg-white shadow-xl">
        {(state.opts.title || state.opts.subtitle) && (
          <div className="max-w-[280px] border-b border-slate-100 px-3 pb-1.5 pt-2">
            {state.opts.title && <div className="truncate text-[12px] font-medium text-slate-700">{state.opts.title}</div>}
            {state.opts.subtitle && <div className="truncate text-[11px] text-slate-400">{state.opts.subtitle}</div>}
          </div>
        )}
        <div className="[&>div[role=menu]]:border-0 [&>div[role=menu]]:shadow-none">
          <MenuPanel items={state.items} width={state.opts.width ?? 220} close={onClose} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** แผ่นล่าง (มือถือ) — แถวใหญ่กดง่าย · เมนูย่อย = เข้าไปข้างใน มีปุ่มกลับ */
function SheetMenu({ state, onClose }: { state: State; onClose: () => void }) {
  const t = useT();
  const [stack, setStack] = useState<{ items?: MenuItem[]; render?: (close: () => void) => ReactNode; label: ReactNode }[]>([]);
  const top = stack[stack.length - 1];
  const items = top ? top.items ?? [] : state.items;
  return (
    <BottomSheet open onClose={onClose} title={top ? top.label : state.opts.title} subtitle={top ? undefined : state.opts.subtitle} zIndex={90} backKey="context-menu">
      {top && (
        <button type="button" onClick={() => setStack((s) => s.slice(0, -1))}
          className="mb-1 flex h-10 items-center gap-1 rounded-lg px-2 text-[13px] text-slate-500 active:bg-slate-100">
          <Icon value="i:arrow-left" /> {t("กลับ", "Back")}
        </button>
      )}
      {top?.render ? top.render(onClose) : (
        <div role="menu" className="flex flex-col">
          {items.map((item) => {
            if (item.type === "section") return <div key={item.key} className="px-2 pb-1 pt-3 text-[11px] font-medium text-slate-400">{item.label}</div>;
            if (item.type === "divider") return <div key={item.key} className="my-1 h-px bg-slate-100" />;
            const danger = (item.type === undefined || item.type === "item") && !!item.danger;
            const sub = item.type === "submenu";
            const tick = item.type === "radio" || item.type === "check" ? item.checked : item.type === "toggle" ? item.on : false;
            return (
              <button key={item.key} type="button" disabled={item.disabled} role="menuitem"
                onClick={() => {
                  if (sub) { setStack((s) => [...s, { items: item.items, render: item.render, label: item.label }]); return; }
                  item.onSelect?.();
                  const stay = item.type === "check" || item.type === "toggle" ? item.keepOpen !== false : "keepOpen" in item && !!item.keepOpen;
                  if (!stay) onClose();
                }}
                className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-[15px] disabled:opacity-40 ${danger ? "text-rose-600 active:bg-rose-50" : "text-slate-800 active:bg-slate-100"}`}>
                {item.icon && <Icon value={item.icon.includes(":") ? item.icon : `i:${item.icon}`} className={`shrink-0 text-[18px] ${danger ? "text-rose-500" : "text-slate-400"}`} />}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint != null && item.hint !== "" && <span className="shrink-0 text-[12px] text-slate-400">{item.hint}</span>}
                {tick && <Icon value="i:check" className="shrink-0 text-blue-600" />}
                {sub && <Icon value="i:chevron-right" className="shrink-0 text-slate-400" />}
              </button>
            );
          })}
        </div>
      )}
    </BottomSheet>
  );
}
