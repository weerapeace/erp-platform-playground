"use client";

/**
 * หมวดพับได้ + ลากสลับลำดับ (ของกลาง · แดชบอร์ดผลิตใช้ก่อน 2026-12-11 · แดชบอร์ดแอปอื่นใช้ได้)
 *   const layout = useSectionLayout("production_home", ["shortcuts", "cal", …], { collapsed: ["calm"] });
 *   <CollapsibleSections layout={layout} sections={[{ id, title, icon, summary, actions, children }]} />
 *   - กดหัวหมวด (ลูกศร + ไอคอน + ชื่อ) = พับ/กาง · พับแล้วโชว์ summary (ตัวเลขสรุปที่หน้ามีอยู่แล้ว)
 *   - จำว่าพับหมวดไหน + ลำดับหมวด แยกรายคน (useUserPref `sections:<key>` → user_ui_prefs)
 *   - มุมขวาบน: พับทั้งหมด / กางทั้งหมด · คืนลำดับเดิม (ขึ้นเมื่อจัดลำดับเอง)
 *   - ลากที่จับ ⋮⋮ (ไม่ใช่ทั้งหัว — มือถือเลื่อนจอไม่พลาด) · ตัวลากของกลาง @dnd-kit เหมือน ShortcutBar
 *   - หมวดที่พับแล้วยังมีเนื้อหาย่อ (เช่น ปฏิทินพับ = แถบสัปดาห์) → keepWhenCollapsed + children เป็นฟังก์ชัน (collapsed) => …
 *   ใช้เมื่อ: หน้าแดชบอร์ดหลายหมวดที่แต่ละคนอยากจัดเอง · ห้ามใช้เมื่อ: ฟอร์มยาว (SectionJumpNav) · กล่องตัวกรอง (FilterPanel)
 */
import { useCallback, useMemo, type ReactNode } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useUserPref } from "@/lib/use-user-pref";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";

type Pref = { order: string[]; collapsed: string[] | null };
const parsePref = (v: unknown): Pref | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const arr = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : null);
  return { order: arr(o.order) ?? [], collapsed: arr(o.collapsed) };
};

export type SectionLayout = ReturnType<typeof useSectionLayout>;

/** ลำดับ + หมวดที่พับ (จำรายคน) */
export function useSectionLayout(prefKey: string, ids: string[], defaults?: { collapsed?: string[] }) {
  const [pref, setPref] = useUserPref<Pref>(`sections:${prefKey}`, { order: [], collapsed: null }, parsePref);
  const idsKey = ids.join(",");
  // ลำดับที่จำไว้ (ตัดหมวดที่ไม่มีแล้ว) + หมวดใหม่ต่อท้ายตามลำดับตั้งต้น
  const order = useMemo(() => {
    const known = pref.order.filter((id) => ids.includes(id));
    return [...known, ...ids.filter((id) => !known.includes(id))];
  }, [pref.order, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const collapsed = useMemo(() => new Set(pref.collapsed ?? defaults?.collapsed ?? []), [pref.collapsed, defaults?.collapsed]);
  const save = useCallback((p: Partial<Pref>) => setPref({ order: pref.order, collapsed: pref.collapsed ?? defaults?.collapsed ?? [], ...p }), [pref, setPref, defaults?.collapsed]);
  const setCollapsed = useCallback((id: string, v: boolean) => {
    const n = new Set(collapsed); if (v) n.add(id); else n.delete(id);
    if (n.size !== collapsed.size) save({ collapsed: [...n] });
  }, [collapsed, save]);
  return {
    order, collapsed,
    isCollapsed: (id: string) => collapsed.has(id),
    setCollapsed,
    toggle: (id: string) => setCollapsed(id, !collapsed.has(id)),
    collapseAll: () => save({ collapsed: [...ids] }),
    expandAll: () => save({ collapsed: [] }),
    move: (from: string, to: string) => { const a = order.indexOf(from), b = order.indexOf(to); if (a >= 0 && b >= 0 && a !== b) save({ order: arrayMove(order, a, b) }); },
    customOrder: pref.order.length > 0 && order.join(",") !== idsKey,
    resetOrder: () => save({ order: [] }),
  };
}

export type CollapsibleSection = {
  id: string;
  title: string;
  /** ค่าไอคอนกลาง เช่น "i:calendar" */
  icon?: string;
  /** โชว์ข้างชื่อตอนพับ (ตัวเลขสรุป) */
  summary?: ReactNode;
  /** ปุ่มฝั่งขวาของหัว (โชว์ตอนกาง) */
  actions?: ReactNode;
  /** พับแล้วยังวาดเนื้อหา (children เป็นฟังก์ชันรับ collapsed) */
  keepWhenCollapsed?: boolean;
  /** ไม่มีกรอบ (เนื้อหามีกรอบของตัวเองอยู่แล้ว) */
  bare?: boolean;
  children: ReactNode | ((collapsed: boolean) => ReactNode);
};

export function CollapsibleSections({ layout, sections, className = "" }: { layout: SectionLayout; sections: CollapsibleSection[]; className?: string }) {
  const t = useT();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byId = new Map(sections.map((s) => [s.id, s]));
  const list = layout.order.map((id) => byId.get(id)).filter((s): s is CollapsibleSection => !!s);
  const allCollapsed = list.every((s) => layout.isCollapsed(s.id));
  const onDragEnd = (e: DragEndEvent) => { if (e.over && e.active.id !== e.over.id) layout.move(String(e.active.id), String(e.over.id)); };
  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex justify-end gap-1.5 -mb-1">
        {layout.customOrder && (
          <button type="button" onClick={layout.resetOrder} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
            <Icon value="i:refresh" />{t("คืนลำดับเดิม", "Reset order")}
          </button>
        )}
        <button type="button" onClick={allCollapsed ? layout.expandAll : layout.collapseAll} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
          <Icon value={allCollapsed ? "i:chevron-down" : "i:chevron-up"} />{allCollapsed ? t("กางทั้งหมด", "Expand all") : t("พับทั้งหมด", "Collapse all")}
        </button>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={list.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          {list.map((s) => <SectionItem key={s.id} s={s} collapsed={layout.isCollapsed(s.id)} onToggle={() => layout.toggle(s.id)} />)}
        </SortableContext>
      </DndContext>
    </div>
  );
}

function SectionItem({ s, collapsed, onToggle }: { s: CollapsibleSection; collapsed: boolean; onToggle: () => void }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: s.id });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 20 : undefined, position: "relative" as const };
  const body = typeof s.children === "function" ? s.children(collapsed) : s.children;
  return (
    <section ref={setNodeRef} style={style} className={`${s.bare ? "" : "rounded-xl border bg-white"} ${isDragging ? "shadow-lg opacity-90" : ""}`}>
      <div className={`flex min-h-11 flex-wrap items-center gap-2 ${s.bare ? "" : "px-2"} ${!collapsed || s.keepWhenCollapsed ? "" : ""}`}>
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
          aria-label={t(`ลากเพื่อย้าย ${s.title}`, `Drag to move ${s.title}`)} title={t("ลากเพื่อสลับลำดับ", "Drag to reorder")}
          className="flex h-9 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded text-slate-300 hover:bg-slate-50 hover:text-slate-500 active:cursor-grabbing">
          <Icon value="i:grip-vertical" />
        </button>
        <button type="button" onClick={onToggle} aria-expanded={!collapsed}
          className="flex min-h-9 min-w-0 items-center gap-1.5 text-left text-sm font-semibold text-slate-800">
          <Icon name={collapsed ? "chevron-right" : "chevron-down"} />
          {s.icon && <Icon value={s.icon} />}
          <span>{s.title}</span>
          {collapsed && s.summary != null && <span className="truncate text-xs font-normal text-slate-500">· {s.summary}</span>}
        </button>
        {!collapsed && s.actions && <div className="ml-auto flex flex-wrap items-center gap-2">{s.actions}</div>}
      </div>
      {(!collapsed || s.keepWhenCollapsed) && <div className={s.bare ? "" : "px-3 pb-3"}>{body}</div>}
    </section>
  );
}
