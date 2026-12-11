"use client";

/**
 * หมวดพับได้ + จัดลำดับ/ซ่อนในปุ่ม "จัดหน้า" (ของกลาง · แดชบอร์ดผลิตใช้ก่อน 2026-12-11 · แดชบอร์ดแอปอื่นใช้ได้)
 *   const layout = useSectionLayout("production_home", ["shortcuts", "cal", …], { collapsed: ["calm"] });
 *   <CollapsibleSections layout={layout} sections={[{ id, title, icon, summary, actions, children }]} />
 *   - กดหัวหมวด (ลูกศร + ไอคอน + ชื่อ) = พับ/กาง · พับแล้วโชว์ summary (ตัวเลขสรุปที่หน้ามีอยู่แล้ว)
 *   - จำว่าพับหมวดไหน + ลำดับ + หมวดที่ซ่อน แยกรายคน (useUserPref `sections:<key>` → user_ui_prefs)
 *   - มุมขวาบน: พับทั้งหมด / กางทั้งหมด · ปุ่ม "จัดหน้า" = ป๊อปเลื่อนขึ้น/ลง + ติ๊กแสดง/ซ่อน + คืนค่าเดิม
 *     (เจ้าของ 2026-12-11: ที่จับลากบนหัวหมวดดูไม่สวย → ย้ายการจัดลำดับเข้าปุ่มตั้งค่า)
 *   - หมวดใหม่ที่หน้าเพิ่มทีหลัง → แทรกตามตำแหน่งตั้งต้น (ไม่ไปต่อท้ายลำดับที่คนจัดไว้)
 *   - หมวดที่พับแล้วยังมีเนื้อหาย่อ (เช่น ปฏิทินพับ = แถบสัปดาห์) → keepWhenCollapsed + children เป็นฟังก์ชัน (collapsed) => …
 *   ใช้เมื่อ: หน้าแดชบอร์ดหลายหมวดที่แต่ละคนอยากจัดเอง · ห้ามใช้เมื่อ: ฟอร์มยาว (SectionJumpNav) · กล่องตัวกรอง (FilterPanel)
 */
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useUserPref } from "@/lib/use-user-pref";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { mergeSectionOrder } from "@/lib/section-order";
export { mergeSectionOrder };

type Pref = { order: string[]; collapsed: string[] | null; hidden: string[] };
const parsePref = (v: unknown): Pref | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const arr = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : null);
  return { order: arr(o.order) ?? [], collapsed: arr(o.collapsed), hidden: arr(o.hidden) ?? [] };
};

const swap = (a: string[], i: number, j: number) => { const n = [...a]; [n[i], n[j]] = [n[j], n[i]]; return n; };

export type SectionLayout = ReturnType<typeof useSectionLayout>;

/** ลำดับ + หมวดที่พับ + หมวดที่ซ่อน (จำรายคน) */
export function useSectionLayout(prefKey: string, ids: string[], defaults?: { collapsed?: string[] }) {
  const [pref, setPref] = useUserPref<Pref>(`sections:${prefKey}`, { order: [], collapsed: null, hidden: [] }, parsePref);
  const idsKey = ids.join(",");
  const order = useMemo(() => mergeSectionOrder(pref.order, ids), [pref.order, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const collapsed = useMemo(() => new Set(pref.collapsed ?? defaults?.collapsed ?? []), [pref.collapsed, defaults?.collapsed]);
  const hidden = useMemo(() => new Set(pref.hidden.filter((id) => ids.includes(id))), [pref.hidden, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useCallback((p: Partial<Pref>) => setPref({ order: pref.order, collapsed: pref.collapsed ?? defaults?.collapsed ?? [], hidden: pref.hidden, ...p }), [pref, setPref, defaults?.collapsed]);
  const setCollapsed = useCallback((id: string, v: boolean) => {
    const n = new Set(collapsed); if (v) n.add(id); else n.delete(id);
    if (n.size !== collapsed.size) save({ collapsed: [...n] });
  }, [collapsed, save]);
  return {
    order, collapsed, hidden,
    isCollapsed: (id: string) => collapsed.has(id),
    isHidden: (id: string) => hidden.has(id),
    setCollapsed,
    toggle: (id: string) => setCollapsed(id, !collapsed.has(id)),
    collapseAll: () => save({ collapsed: [...ids] }),
    expandAll: () => save({ collapsed: [] }),
    /** เลื่อนขึ้น (-1) / ลง (+1) หนึ่งช่อง */
    step: (id: string, dir: -1 | 1) => { const i = order.indexOf(id), j = i + dir; if (i >= 0 && j >= 0 && j < order.length) save({ order: swap(order, i, j) }); },
    setHidden: (id: string, v: boolean) => { const n = new Set(hidden); if (v) n.add(id); else n.delete(id); save({ hidden: [...n] }); },
    customized: (pref.order.length > 0 && order.join(",") !== idsKey) || hidden.size > 0,
    /** คืนลำดับเดิม + แสดงทุกหมวด */
    resetLayout: () => save({ order: [], hidden: [] }),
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

const BTN = "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-slate-600 hover:bg-slate-50";

export function CollapsibleSections({ layout, sections, className = "" }: { layout: SectionLayout; sections: CollapsibleSection[]; className?: string }) {
  const t = useT();
  const [setupOpen, setSetupOpen] = useState(false);
  const byId = new Map(sections.map((s) => [s.id, s]));
  const all = layout.order.map((id) => byId.get(id)).filter((s): s is CollapsibleSection => !!s);
  const list = all.filter((s) => !layout.isHidden(s.id));
  const allCollapsed = list.length > 0 && list.every((s) => layout.isCollapsed(s.id));
  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex justify-end gap-1.5 -mb-1">
        <button type="button" onClick={allCollapsed ? layout.expandAll : layout.collapseAll} className={BTN}>
          <Icon value={allCollapsed ? "i:chevron-down" : "i:chevron-up"} />{allCollapsed ? t("กางทั้งหมด", "Expand all") : t("พับทั้งหมด", "Collapse all")}
        </button>
        <button type="button" onClick={() => setSetupOpen(true)} className={BTN} title={t("จัดลำดับ / ซ่อนหมวด", "Reorder / hide sections")}>
          <Icon value="i:settings" />{t("จัดหน้า", "Arrange")}
          {layout.hidden.size > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">{t(`ซ่อน ${layout.hidden.size}`, `${layout.hidden.size} hidden`)}</span>}
        </button>
      </div>
      {list.map((s) => <SectionItem key={s.id} s={s} collapsed={layout.isCollapsed(s.id)} onToggle={() => layout.toggle(s.id)} />)}
      <ERPModal open={setupOpen} onClose={() => setSetupOpen(false)} title={t("จัดหน้า", "Arrange page")} size="sm"
        description={t("เลื่อนขึ้น/ลงเพื่อจัดลำดับ · เอาติ๊กออกเพื่อซ่อนหมวด (จำแยกรายคน)", "Move up/down to reorder · untick to hide a section (saved per person)")}
        footer={<div className="flex w-full items-center justify-between gap-2">
          <button type="button" onClick={layout.resetLayout} disabled={!layout.customized} className={`${BTN} disabled:opacity-40`}><Icon value="i:refresh" />{t("คืนค่าเดิม", "Reset")}</button>
          <button type="button" onClick={() => setSetupOpen(false)} className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700">{t("เสร็จ", "Done")}</button>
        </div>}>
        <ul className="space-y-1.5">
          {all.map((s, i) => {
            const off = layout.isHidden(s.id);
            return (
              <li key={s.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${off ? "bg-slate-50 text-slate-400" : "bg-white"}`}>
                <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={!off} onChange={(e) => layout.setHidden(s.id, !e.target.checked)} aria-label={t(`แสดง ${s.title}`, `Show ${s.title}`)} />
                  {s.icon && <Icon value={s.icon} />}
                  <span className="truncate">{s.title}</span>
                </label>
                <button type="button" onClick={() => layout.step(s.id, -1)} disabled={i === 0} aria-label={t(`เลื่อน ${s.title} ขึ้น`, `Move ${s.title} up`)}
                  className="flex h-9 w-9 items-center justify-center rounded-md border text-slate-600 hover:bg-slate-50 disabled:opacity-30"><Icon value="i:arrow-up" /></button>
                <button type="button" onClick={() => layout.step(s.id, 1)} disabled={i === all.length - 1} aria-label={t(`เลื่อน ${s.title} ลง`, `Move ${s.title} down`)}
                  className="flex h-9 w-9 items-center justify-center rounded-md border text-slate-600 hover:bg-slate-50 disabled:opacity-30"><Icon value="i:arrow-down" /></button>
              </li>
            );
          })}
        </ul>
      </ERPModal>
    </div>
  );
}

function SectionItem({ s, collapsed, onToggle }: { s: CollapsibleSection; collapsed: boolean; onToggle: () => void }) {
  const body = typeof s.children === "function" ? s.children(collapsed) : s.children;
  return (
    <section className={s.bare ? "" : "rounded-xl border bg-white"}>
      <div className={`flex min-h-11 flex-wrap items-center gap-2 ${s.bare ? "" : "px-3"}`}>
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
