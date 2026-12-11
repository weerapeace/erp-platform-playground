"use client";
/**
 * Vector Editor — แผงขวาแบบ Illustrator (แบบที่เจ้าของเลือก 2026-12-09)
 *   ตัวแผงย้ายไปเป็นของกลาง components/side-dock (2026-12-11) — ไฟล์นี้เหลือแค่ผูกทะเบียนแผงของหน้าเวกเตอร์เข้ากับของกลาง (หน้าตา/การทำงานเหมือนเดิม)
 *   แผงอ่านจากทะเบียนกลาง lib/vector-editor/registry (EDITOR_PANELS)
 *   แต่ละแผง: พับ/กาง (▾/▸) · ลากที่ ⋮⋮ เพื่อสลับลำดับ · × ซ่อน (เปิดกลับที่เมนู "หน้าต่าง")
 *   ย่อทั้งแถบเหลือแถบไอคอน 44px (») · « = ขยายกลับ · + = เปิดแผงที่ซ่อน
 *   ลำดับ/เปิด/โชว์/โหมดไอคอน จำต่อผู้ใช้ (หน้าเป็นคนเก็บด้วย useUserPref — ไฟล์นี้รับ layout + setLayout)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { SideDock, SideDockMenu, dockDefaults, parseSideDock, openDockPanel, SIDE_DOCK_W, type SideDockDef, type SideDockLayout, type SideDockPanel } from "@/components/side-dock";
import type { SplitWidth } from "@/components/split-handle";
import { useT } from "@/components/i18n";
import { EDITOR_PANELS, type EditorPanel, type EditorPanelId } from "@/lib/vector-editor/registry";

export type PanelId = EditorPanelId;
export const PANEL_IDS: PanelId[] = EDITOR_PANELS.map((p) => p.id);
export type DockLayout = SideDockLayout<PanelId>;
export const PANEL_META = Object.fromEntries(EDITOR_PANELS.map((p) => [p.id, p])) as Record<PanelId, EditorPanel>;
const DEFS: SideDockDef<PanelId>[] = EDITOR_PANELS.map((p) => ({ id: p.id, title: p.title, icon: p.icon, key: p.key, enabled: p.enabled, defaultShown: p.defaultShown, defaultOpen: p.defaultOpen }));
export const DEFAULT_DOCK: DockLayout = dockDefaults(DEFS);

/** อ่านค่าที่จำไว้แบบปลอดภัย (ค่าเสีย/ของรุ่นเก่า = ใช้ค่าเริ่ม · แผงใหม่ที่ยังไม่อยู่ในลำดับ = ต่อท้าย) */
export const parseDockLayout = (raw: unknown): DockLayout => parseSideDock(DEFS, raw, DEFAULT_DOCK);
/** เปิดแผง (แบบ Illustrator) = ติดแถบขวา + กางออก · ถ้ายังไม่เปิดอยู่ ย้ายไปต่อท้ายแผงที่เปิดอยู่ (ซ้อนลงล่าง) */
export const openPanel = (layout: DockLayout, id: PanelId): DockLayout => openDockPanel(DEFS, layout, id);

export type DockPanel = SideDockPanel;
export const DOCK_W = SIDE_DOCK_W;

export function EditorDock({ layout, setLayout, panels, split }: {
  layout: DockLayout; setLayout: (next: DockLayout) => void;
  /** เนื้อหาของแผงที่ใช้ได้แล้ว (แผงที่ไม่มีเนื้อหา = ไม่โชว์) */
  panels: Partial<Record<PanelId, DockPanel>>;
  /** ลากขอบซ้ายปรับความกว้าง 240–480 px (จำต่อคน) — หน้าเป็นคนถือ useSplitWidth */
  split?: SplitWidth;
}) {
  const t = useT();
  return <SideDock defs={DEFS} layout={layout} setLayout={setLayout} panels={panels} split={split} frame="aside" defaultLayout={DEFAULT_DOCK}
    emptyText={t("ซ่อนทุกแผงอยู่ · เปิดได้ที่เมนู \"หน้าต่าง\"", "All panels are hidden · open one from the \"Window\" menu")} />;
}

/** รายการในเมนู "หน้าต่าง ▾" — ติ๊กแผงที่จะโชว์ + คืนค่าเริ่มต้น (วางใน Popover กลาง) */
export function WindowMenuItems({ layout, setLayout, close }: { layout: DockLayout; setLayout: (l: DockLayout) => void; close: () => void }) {
  return <SideDockMenu defs={DEFS} layout={layout} setLayout={setLayout} close={close} defaultLayout={DEFAULT_DOCK} />;
}
