"use client";
/**
 * Vector Editor — แผงขวาแบบ Illustrator (แบบที่เจ้าของเลือก 2026-12-09)
 *   แผงอ่านจากทะเบียนกลาง lib/vector-editor/registry (ตอนนี้ใช้ได้ 6: เลเยอร์ · คุณสมบัติ · ข้อมูลงาน · เวอร์ชัน · หน้า · รูปฝัง · ประวัติ = เซสชัน 5 · คอมเมนต์ = 10)
 *   แต่ละแผง: พับ/กาง (▾/▸) · ลากที่ ⋮⋮ เพื่อสลับลำดับ · × ซ่อน (เปิดกลับที่เมนู "หน้าต่าง")
 *   ย่อทั้งแถบเหลือแถบไอคอน 44px (») — กดไอคอน = แผงลอยออกมาข้าง ๆ · « = ขยายกลับ · + = เปิดแผงที่ซ่อน
 *   ลำดับ/เปิด/โชว์/โหมดไอคอน จำต่อผู้ใช้ (หน้าเป็นคนเก็บด้วย useUserPref — ไฟล์นี้รับ layout + setLayout)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { EDITOR_PANELS, soonLabel, type EditorPanel, type EditorPanelId } from "@/lib/vector-editor/registry";

/** แผงทั้งหมดมาจากทะเบียนกลาง lib/vector-editor/registry (EDITOR_PANELS) · แผงที่ยังไม่ถึงเซสชัน = โชว์สีเทาในเมนู "หน้าต่าง" */
export type PanelId = EditorPanelId;
export const PANEL_IDS: PanelId[] = EDITOR_PANELS.map((p) => p.id);
const ENABLED_IDS = new Set(EDITOR_PANELS.filter((p) => p.enabled).map((p) => p.id));
export type DockLayout = { order: PanelId[]; shown: Record<PanelId, boolean>; open: Record<PanelId, boolean>; icons: boolean };
export const PANEL_META = Object.fromEntries(EDITOR_PANELS.map((p) => [p.id, p])) as Record<PanelId, EditorPanel>;
const flags = (k: "defaultShown" | "defaultOpen") => Object.fromEntries(EDITOR_PANELS.map((p) => [p.id, p.enabled && p[k]])) as Record<PanelId, boolean>;
export const DEFAULT_DOCK: DockLayout = { order: [...PANEL_IDS], shown: flags("defaultShown"), open: flags("defaultOpen"), icons: false };

/** อ่านค่าที่จำไว้แบบปลอดภัย (ค่าเสีย/ของรุ่นเก่า = ใช้ค่าเริ่ม · แผงใหม่ที่ยังไม่อยู่ในลำดับ = ต่อท้าย) */
export function parseDockLayout(raw: unknown): DockLayout {
  if (!raw || typeof raw !== "object") return DEFAULT_DOCK;
  const r = raw as Partial<DockLayout>;
  const order = Array.isArray(r.order) ? r.order.filter((x): x is PanelId => PANEL_IDS.includes(x as PanelId)) : [];
  for (const id of PANEL_IDS) if (!order.includes(id)) order.push(id);
  const pick = (src: unknown, def: Record<PanelId, boolean>) => {
    const o = { ...def };
    if (src && typeof src === "object") for (const id of PANEL_IDS) { const v = (src as Record<string, unknown>)[id]; if (typeof v === "boolean") o[id] = v; }
    return o;
  };
  return { order: [...new Set(order)], shown: pick(r.shown, DEFAULT_DOCK.shown), open: pick(r.open, DEFAULT_DOCK.open), icons: r.icons === true };
}

export type DockPanel = { content: ReactNode; badge?: ReactNode; grow?: boolean; actions?: ReactNode };

type Props = {
  layout: DockLayout;
  setLayout: (next: DockLayout) => void;
  /** เนื้อหาของแผงที่ใช้ได้แล้ว (แผงที่ไม่มีเนื้อหา = ไม่โชว์) */
  panels: Partial<Record<PanelId, DockPanel>>;
};

export function EditorDock({ layout, setLayout, panels }: Props) {
  const addMenu = (btn: (toggle: () => void) => ReactNode) => (
    <Popover align="right" panelClassName="w-60 py-1" trigger={(toggle) => btn(toggle)}>
      {(close) => <WindowMenuItems layout={layout} setLayout={setLayout} close={close} />}
    </Popover>
  );
  const [fly, setFly] = useState<PanelId | null>(null);
  const [dropAt, setDropAt] = useState<{ id: PanelId; after: boolean } | null>(null);
  const dragId = useRef<PanelId | null>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const visible = layout.order.filter((id) => layout.shown[id] && ENABLED_IDS.has(id) && panels[id]);

  useEffect(() => {
    if (!fly) return;
    const close = (e: PointerEvent) => { if (flyRef.current && !flyRef.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-dock-icon]")) setFly(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFly(null); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", esc); };
  }, [fly]);
  useEffect(() => { if (fly && (!layout.icons || !layout.shown[fly])) setFly(null); }, [fly, layout]);

  const hide = (id: PanelId) => setLayout({ ...layout, shown: { ...layout.shown, [id]: false } });
  const toggle = (id: PanelId) => setLayout({ ...layout, open: { ...layout.open, [id]: !layout.open[id] } });
  const reorder = (from: PanelId, to: PanelId, after: boolean) => {
    if (from === to) return;
    const o = layout.order.filter((x) => x !== from);
    o.splice(o.indexOf(to) + (after ? 1 : 0), 0, from);
    setLayout({ ...layout, order: o });
  };

  if (layout.icons) {
    return (
      <div className="relative flex w-11 shrink-0 flex-col items-center gap-1 border-l border-[#E6E5E1] bg-white py-2">
        <button type="button" className="mb-1 flex h-7 w-7 items-center justify-center rounded-md text-[13px] text-[#6B6B66] hover:bg-[#F6F6F4]" title="ขยายแผง" aria-label="ขยายแผง"
          onClick={() => setLayout({ ...layout, icons: false })}>«</button>
        {visible.map((id) => (
          <button key={id} type="button" data-dock-icon title={PANEL_META[id].title} aria-label={PANEL_META[id].title} aria-pressed={fly === id}
            onClick={() => setFly((f) => (f === id ? null : id))}
            className={`relative flex h-9 w-9 items-center justify-center rounded-md text-[17px] ${fly === id ? "bg-[#EEF2FD] text-[#1D3E9A]" : "text-[#4A4A46] hover:bg-[#F6F6F4]"}`}>
            <Icon name={PANEL_META[id].icon} />
            {panels[id]!.badge != null && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#2B55C8]" />}
          </button>
        ))}
        {addMenu((toggle) => (
          <button type="button" className="mt-1 flex h-8 w-8 items-center justify-center rounded-md border border-dashed border-[#CFCEC8] text-[#8A8984] hover:bg-[#F6F6F4]" title="เปิดแผงอื่น" aria-label="เปิดแผงอื่น"
            onClick={toggle}><Icon name="plus" /></button>
        ))}
        {fly && (
          <div ref={flyRef} className="absolute right-[48px] top-2 z-30 flex max-h-[calc(100%-16px)] w-[280px] flex-col overflow-hidden rounded-lg border border-[#E6E5E1] bg-white shadow-xl">
            <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[#EEEDE9] px-3 text-[12px] font-semibold text-[#1C1C1B]">
              {PANEL_META[fly].title}{panels[fly]!.badge != null && <span className="font-normal text-[#8A8984]">{panels[fly]!.badge}</span>}
              <span className="ml-auto flex items-center gap-1">{panels[fly]!.actions}</span>
              <button type="button" className="text-[#8A8984] hover:text-[#1C1C1B]" onClick={() => setFly(null)} aria-label="ปิด"><Icon name="x" /></button>
            </div>
            <div className={`min-h-0 overflow-y-auto overscroll-contain ${panels[fly]!.grow ? "h-[60vh]" : ""}`}>{panels[fly]!.content}</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-l border-[#E6E5E1] bg-white" aria-label="แผงขวา">
      <div className="flex h-8 shrink-0 items-center justify-end gap-1 border-b border-[#EEEDE9] px-2">
        <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-[13px] text-[#6B6B66] hover:bg-[#F6F6F4]" title="ย่อเป็นแถบไอคอน" aria-label="ย่อเป็นแถบไอคอน"
          onClick={() => setLayout({ ...layout, icons: true })}>»</button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {visible.length === 0 && (
          <div className="p-4 text-center text-[12px] text-[#8A8984]">
            ซ่อนทุกแผงอยู่ · เปิดได้ที่เมนู "หน้าต่าง"
            <div className="mt-2">{addMenu((toggle) => <button type="button" className="text-[#2B55C8] hover:underline" onClick={toggle}>เปิดแผง</button>)}</div>
          </div>
        )}
        {visible.map((id) => {
          const meta = PANEL_META[id], pn = panels[id]!, open = layout.open[id];
          return (
            <section key={id} className={`flex flex-col border-b border-[#EEEDE9] ${open && pn.grow ? "min-h-[240px] flex-1" : "shrink-0"}`}
              onDragOver={(e) => {
                if (!dragId.current || dragId.current === id) return;
                e.preventDefault();
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const after = e.clientY > r.top + Math.min(r.height / 2, 40);
                if (dropAt?.id !== id || dropAt.after !== after) setDropAt({ id, after });
              }}
              onDrop={(e) => { e.preventDefault(); const from = dragId.current; if (from && dropAt) reorder(from, dropAt.id, dropAt.after); dragId.current = null; setDropAt(null); }}
              style={{ boxShadow: dropAt?.id === id ? (dropAt.after ? "inset 0 -2px 0 #2B55C8" : "inset 0 2px 0 #2B55C8") : undefined }}>
              <div className="group flex h-9 shrink-0 select-none items-center gap-1 px-1.5">
                <span draggable title="ลากเพื่อสลับลำดับแผง" aria-label="ลากเพื่อสลับลำดับแผง"
                  onDragStart={(e) => { dragId.current = id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); }}
                  onDragEnd={() => { dragId.current = null; setDropAt(null); }}
                  className="flex h-6 w-4 cursor-grab items-center justify-center text-[13px] text-[#BDBCB6] hover:text-[#6B6B66]"><Icon name="grip-vertical" /></span>
                <button type="button" onClick={() => toggle(id)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[12px] font-semibold text-[#1C1C1B]">
                  <span className="text-[11px] text-[#8A8984]"><Icon name={open ? "chevron-down" : "chevron-right"} /></span>
                  {meta.title}
                  {pn.badge != null && <span className="font-normal text-[#8A8984]">{pn.badge}</span>}
                </button>
                {pn.actions}
                <button type="button" onClick={() => hide(id)} title={`ซ่อนแผง${meta.title}`} aria-label={`ซ่อนแผง${meta.title}`}
                  className="flex h-6 w-6 items-center justify-center rounded text-[12px] text-transparent hover:bg-[#F6F6F4] group-hover:text-[#8A8984]"><Icon name="x" /></button>
              </div>
              {open && <div className={pn.grow ? "flex min-h-0 flex-1 flex-col" : "pb-2"}>{pn.content}</div>}
            </section>
          );
        })}
      </div>
    </aside>
  );
}

/** รายการในเมนู "หน้าต่าง ▾" — ติ๊กแผงที่จะโชว์ + คืนค่าเริ่มต้น (วางใน Popover กลาง) */
export function WindowMenuItems({ layout, setLayout, close }: { layout: DockLayout; setLayout: (l: DockLayout) => void; close: () => void }) {
  return (
    <div role="menu" className="text-[13px]">
      {PANEL_IDS.map((id) => (
        <button key={id} type="button" role="menuitemcheckbox" aria-checked={layout.shown[id]}
          onClick={() => setLayout({ ...layout, shown: { ...layout.shown, [id]: !layout.shown[id] }, open: layout.shown[id] ? layout.open : { ...layout.open, [id]: true } })}
          className="flex h-8 w-full items-center gap-2 px-3 text-left hover:bg-[#F6F6F4]">
          <span className="w-4 text-[#2B55C8]">{layout.shown[id] ? "✓" : ""}</span>
          <span className="text-[#6B6B66]"><Icon name={PANEL_META[id].icon} /></span>
          <span className="flex-1">{PANEL_META[id].title}</span>
          {PANEL_META[id].key && <span className="text-[11px] text-[#A8A7A1]">{PANEL_META[id].key}</span>}
        </button>
      ))}
      <div className="my-1 border-t border-[#EEEDE9]" />
      <button type="button" onClick={() => { setLayout({ ...DEFAULT_DOCK, order: [...DEFAULT_DOCK.order] }); close(); }} className="flex h-8 w-full items-center gap-2 px-3 text-left text-[#4A4A46] hover:bg-[#F6F6F4]">
        <span className="w-4" /><Icon name="refresh" /> คืนค่าแผงเริ่มต้น
      </button>
    </div>
  );
}
