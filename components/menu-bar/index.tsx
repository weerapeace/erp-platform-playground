"use client";

/**
 * ☰ MenuBar — แถบเมนูแบบ "ชี้แล้วเมนูย่อยโผล่" (ของกลาง) · เจ้าของขอ 2026-11-07 (แถบเครื่องมือ Design Dashboard ปุ่มเยอะ รก)
 *
 *   • ชี้เมนู (จอคอม) = เปิด · เลื่อนออก = ปิดเอง (หน่วง 0.2 วิ ให้เลื่อนเข้าแผงทัน) · จอสัมผัส = กดเปิด/ปิด
 *   • เปิดได้ทีละเมนู · กด Esc / กดที่อื่น = ปิด · เลือกรายการแล้วปิดเอง (ยกเว้น check/toggle/keepOpen)
 *   • ชนิดรายการ: item (ปุ่ม) · radio (เลือก 1) · check (ติ๊ก) · toggle (สวิตช์) · section (หัวข้อ) · divider (เส้น)
 *     · submenu (เมนูย่อยซ้อน — รายการ หรือ render แผงเอง เช่น ตัวเลือกช่องที่จะโชว์) — ชิดขอบจอขวาแล้วพลิกไปซ้ายเอง
 *   • เมนูที่ "กำลังใช้งาน" (active เช่น ตัวกรองที่เลือกอยู่) = ปุ่มสีฟ้า + ปุ่ม × ล้าง (onClear)
 *   • ไอคอนเส้นจากชุดไอคอนกลาง (<Icon value="i:filter" />) — ไม่ใช้อีโมจิสี
 *   • placement="up" = เมนูเด้งขึ้นด้านบน (แถบปุ่มล่างของป๊อปอัป) · align="end" = แผงชิดขวาของหัวเมนู
 *
 * ต่างจาก Popover (components/popover): Popover = กดเปิด มีฉากบังเต็มจอ (ชี้ข้ามเมนูไม่ได้) ไม่มีเมนูย่อยซ้อน
 * ใช้:
 *   <MenuBar menus={[
 *     { key: "filter", label: "ตัวกรอง", icon: "i:filter", active: f !== "all", onClear: () => setF("all"), items: [
 *       { type: "radio", key: "all", label: "ทั้งหมด", checked: f === "all", onSelect: () => setF("all"), hint: 58 },
 *     ] },
 *     { key: "view", label: "มุมมอง", icon: "i:layout-dashboard", items: [
 *       { type: "toggle", key: "strip", label: "แถบสีแบรนด์", on: strip, onSelect: toggleStrip },
 *       { type: "submenu", key: "cols", label: "คอลัมน์ที่โชว์", render: (close) => <ColumnPicker /> },
 *     ] },
 *   ]} />
 *   • floating = แผงลอยทับทุกอย่าง (portal ผ่าน FloatingDropdown กลาง) — ใช้เมื่อเมนูอยู่ในตาราง/กล่องที่ตัดขอบ (overflow)
 *     เช่น ปุ่ม ⋮ ในแถวตาราง (2026-11-26: ศูนย์ออเดอร์มีแถวเดียว เมนูโดนกรอบตารางตัดจนกดไม่ได้)
 * คู่มือ: docs/menu-bar.md · ตัวอย่าง: app/_demos/menu-bar-preview
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Icon } from "@/components/icon";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { useT } from "@/components/i18n";

type Base = { key: string; label: ReactNode; icon?: string; hint?: ReactNode; disabled?: boolean; title?: string;
  /** ปุ่มลัด (ตัวอักษรเดียว / "Enter") โชว์ท้ายรายการ — เมนูคลิกขวากลาง (components/context-menu): กดปุ่มนี้ตอนเมนูเปิด = เลือกรายการ */
  shortcut?: string };
export type MenuItem =
  | (Base & { type?: "item"; onSelect?: () => void; keepOpen?: boolean; /** ตัวอักษรแดง (คำสั่งลบ) */ danger?: boolean })
  | (Base & { type: "radio"; checked: boolean; onSelect: () => void; keepOpen?: boolean })
  | (Base & { type: "check"; checked: boolean; onSelect: () => void; keepOpen?: boolean })
  | (Base & { type: "toggle"; on: boolean; onSelect: () => void; keepOpen?: boolean })
  | { type: "section"; key: string; label: ReactNode }
  | { type: "divider"; key: string }
  | (Base & { type: "submenu"; items?: MenuItem[]; render?: (close: () => void) => ReactNode; width?: number; /** แผงที่ render มีกรอบ/เงาเองแล้ว = ไม่ครอบกรอบซ้ำ */ bare?: boolean });

export type MenuDef = {
  key: string;
  label: ReactNode;
  icon?: string;
  /** กำลังใช้งาน (เช่น กรองอยู่) → ปุ่มสีฟ้า */
  active?: boolean;
  /** มีค่า + active = โชว์ × ล้างบนปุ่ม */
  onClear?: () => void;
  clearLabel?: string;
  title?: string;
  /** ความกว้างแผง (px) ตั้งต้น 240 */
  width?: number;
  /** แผงชิดขวาของหัวเมนู (เมนูท้ายแถบที่ชิดขอบขวา) */
  align?: "start" | "end";
  /** ปุ่มหัวเมนูแบบไอคอนอย่างเดียว (เช่น ⋯) — ใส่ label ไว้เป็นคำอธิบายตอนชี้ */
  iconOnly?: boolean;
  /** สีแดง (เมนูที่มีแต่คำสั่งอันตราย เช่น ลบ) */
  danger?: boolean;
  items: MenuItem[];
};

const HOVER_CLOSE_MS = 200;
const canHover = () => typeof window !== "undefined" && window.matchMedia?.("(hover: hover)").matches;
const iconValue = (v?: string) => (v ? (v.includes(":") ? v : `i:${v}`) : undefined);
const isDanger = (item: MenuItem) => (item.type === undefined || item.type === "item") && !!item.danger;

function Mark({ item }: { item: MenuItem }) {
  if (item.type === "radio") return <span className={`h-3.5 w-3.5 shrink-0 rounded-full border-[1.5px] ${item.checked ? "border-[4px] border-slate-800" : "border-slate-300"}`} aria-hidden />;
  if (item.type === "check") return (
    <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] text-[9px] leading-none ${item.checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300"}`} aria-hidden>{item.checked ? "✓" : ""}</span>
  );
  return null;
}

function Panel({ items, width, close, nested = false, up = false }: { items: MenuItem[]; width?: number; close: () => void; nested?: boolean; up?: boolean }) {
  const [sub, setSub] = useState<string | null>(null);
  const subTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (subTimer.current) clearTimeout(subTimer.current); }, []);
  return (
    <div role="menu" className={`rounded-xl border border-slate-200 bg-white p-1 shadow-xl ${nested ? "" : ""}`} style={{ minWidth: width ?? 240 }}>
      {items.map((item) => {
        if (item.type === "section") return <div key={item.key} className="px-2.5 pb-0.5 pt-2 text-[11px] font-medium text-slate-400">{item.label}</div>;
        if (item.type === "divider") return <div key={item.key} className="my-1 h-px bg-slate-100" />;
        const isSub = item.type === "submenu";
        const subOpen = isSub && sub === item.key;
        const select = () => {
          if (item.disabled) return;
          if (isSub) { setSub((s) => (s === item.key ? null : item.key)); return; }
          item.onSelect?.();
          const stay = item.type === "check" || item.type === "toggle" ? item.keepOpen !== false : !!item.keepOpen;
          if (!stay) close();
        };
        return (
          <div key={item.key} className="relative"
            onMouseEnter={() => { if (!canHover()) return; if (subTimer.current) clearTimeout(subTimer.current); setSub(isSub ? item.key : null); }}
            onMouseLeave={(e) => {
              if (!canHover() || !isSub) return;
              const rowEl = e.currentTarget;
              // แผงย่อยที่มีช่องกรอก (render) กำลังพิมพ์อยู่ = ไม่หุบตอนเมาส์ออก (กันข้อความที่พิมพ์หาย)
              subTimer.current = setTimeout(() => { if ("render" in item && item.render && rowEl.contains(document.activeElement)) return; setSub((s) => (s === item.key ? null : s)); }, HOVER_CLOSE_MS);
            }}>
            <button type="button" role={item.type === "radio" ? "menuitemradio" : item.type === "check" || item.type === "toggle" ? "menuitemcheckbox" : "menuitem"}
              aria-checked={item.type === "radio" || item.type === "check" ? item.checked : item.type === "toggle" ? item.on : undefined}
              aria-haspopup={isSub ? "menu" : undefined} aria-expanded={isSub ? subOpen : undefined}
              disabled={item.disabled} title={item.title} onClick={select}
              className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-40 ${isDanger(item) ? "text-rose-600 hover:bg-rose-50" : `text-slate-700 ${subOpen ? "bg-slate-100" : "hover:bg-slate-100"}`}`}>
              <Mark item={item} />
              {item.icon && <Icon value={iconValue(item.icon)} className={`shrink-0 text-[15px] ${isDanger(item) ? "text-rose-500" : "text-slate-400"}`} />}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.hint != null && item.hint !== "" && <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{item.hint}</span>}
              {item.shortcut && (item.hint == null || item.hint === "") && <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1 font-sans text-[10px] leading-4 text-slate-500">{item.shortcut}</kbd>}
              {item.type === "toggle" && (
                <span className={`relative h-4 w-7 shrink-0 rounded-full transition ${item.on ? "bg-blue-600" : "bg-slate-300"}`} aria-hidden>
                  <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${item.on ? "left-3.5" : "left-0.5"}`} />
                </span>
              )}
              {isSub && <Icon value="i:chevron-down" className="shrink-0 -rotate-90 text-[13px] text-slate-400" />}
            </button>
            {subOpen && <SubPanel item={item} close={close} up={up} />}
          </div>
        );
      })}
    </div>
  );
}

/** แผงรายการเมนู (ตัวเดียวกับใน MenuBar) — เมนูคลิกขวากลาง (components/context-menu) ใช้วาดรายการชุดเดียวกัน */
export { Panel as MenuPanel };

/** แผงเมนูย่อย — วางขวาของรายการ · ชิดขอบจอแล้วพลิกไปซ้าย */
function SubPanel({ item, close, up }: { item: Extract<MenuItem, { type: "submenu" }>; close: () => void; up?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) setLeft(true);
  }, []);
  return (
    <div ref={ref} className={`absolute z-[61] ${up ? "bottom-[-4px]" : "top-[-4px]"} ${left ? "right-full mr-1" : "left-full ml-1"}`}>
      {item.render && item.bare
        ? <div role="menu" style={{ minWidth: item.width ?? 240 }}>{item.render(close)}</div>
        : item.render
        ? <div role="menu" className="rounded-xl border border-slate-200 bg-white p-1 shadow-xl" style={{ minWidth: item.width ?? 240 }}>{item.render(close)}</div>
        : <Panel items={item.items ?? []} width={item.width} close={close} nested up={up} />}
    </div>
  );
}

export function MenuBar({ menus, className = "", placement = "down", floating = false }: {
  menus: MenuDef[]; className?: string; /** "up" = เมนูเด้งขึ้น (แถบปุ่มล่าง) */ placement?: "down" | "up";
  /** แผงลอยทับ (portal) — เมนูในตาราง/กล่องที่ตัดขอบ */ floating?: boolean;
}) {
  const up = placement === "up";
  const t = useT();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const anchors = useRef<Record<string, RefObject<HTMLDivElement | null>>>({});
  const anchorOf = (k: string) => (anchors.current[k] ??= { current: null });
  const close = useCallback(() => setOpenKey(null), []);
  const cancelClose = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  const scheduleClose = (k: string) => { cancelClose(); timer.current = setTimeout(() => setOpenKey((x) => (x === k ? null : x)), HOVER_CLOSE_MS); };
  useEffect(() => () => cancelClose(), []);

  // กดที่อื่น / Esc = ปิด (แผงลอยอยู่นอก rootRef → เช็กเครื่องหมาย data-menubar-float ด้วย)
  useEffect(() => {
    if (!openKey) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.("[data-menubar-float]")) return;
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenKey(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenKey(null); };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [openKey]);

  return (
    <div ref={rootRef} role="menubar" className={`flex flex-wrap items-center gap-0.5 ${className}`}>
      {menus.map((m) => {
        const open = openKey === m.key;
        return (
          <div key={m.key} ref={anchorOf(m.key)} className="relative"
            onMouseEnter={() => { if (!canHover()) return; cancelClose(); setOpenKey(m.key); }}
            onMouseLeave={() => { if (!canHover()) return; scheduleClose(m.key); }}>
            <button type="button" aria-haspopup="menu" aria-expanded={open} title={m.title ?? (m.iconOnly && typeof m.label === "string" ? m.label : undefined)}
              aria-label={m.iconOnly && typeof m.label === "string" ? m.label : undefined}
              onClick={() => setOpenKey((k) => (k === m.key ? null : m.key))}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] transition ${m.active
                ? "bg-blue-50 font-medium text-blue-700 hover:bg-blue-100"
                : m.danger ? (open ? "bg-rose-50 text-rose-700" : "text-rose-500 hover:bg-rose-50 hover:text-rose-700")
                : open ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
              {m.icon && <Icon value={iconValue(m.icon)} className="text-[15px]" />}
              {!m.iconOnly && <span className="whitespace-nowrap">{m.label}</span>}
              {m.iconOnly ? null : m.active && m.onClear ? (
                <span role="button" tabIndex={0} aria-label={m.clearLabel ?? t("ล้าง", "Clear")} title={m.clearLabel ?? t("ล้าง", "Clear")}
                  onClick={(e) => { e.stopPropagation(); m.onClear?.(); setOpenKey(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); m.onClear?.(); } }}
                  className="-mr-1 ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-[11px] leading-none hover:bg-blue-200">✕</span>
              ) : (
                <Icon value="i:chevron-down" className={`text-[12px] transition ${open !== up ? "rotate-180" : ""}`} />
              )}
            </button>
            {open && floating && (
              <FloatingDropdown anchorRef={anchorOf(m.key)} open onClose={close} minWidth={m.width ?? 200}>
                <div data-menubar-float onMouseEnter={() => { if (canHover()) cancelClose(); }} onMouseLeave={() => { if (canHover()) scheduleClose(m.key); }}>
                  <Panel items={m.items} width={m.width} close={close} up={false} />
                </div>
              </FloatingDropdown>
            )}
            {open && !floating && (
              <div className={`absolute z-[60] ${m.align === "end" ? "right-0" : "left-0"} ${up ? "bottom-full pb-1" : "top-full pt-1"}`}>
                <Panel items={m.items} width={m.width} close={close} up={up} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
