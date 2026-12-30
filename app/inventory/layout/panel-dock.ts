/**
 * แผงข้างหน้าจัดผังคลัง 3D แบบพับได้ (2026-12-11 เจ้าของเลือก "เหมือนหน้าเวกเตอร์") — ใช้ของกลาง components/side-dock
 *   รายชื่อแผง + ชุดแผงสำเร็จรูป (จัดผัง / นับสต็อก / แสงไฟ) · ค่าที่จำไว้ต่อผู้ใช้ = useUserPref("warehouse3d_dock")
 *   โหมดจัดผัง = ทุกแผงยกเว้น "ข้อมูลชั้น" · โหมดดูของ = ข้อมูลชั้น + นับสต็อก + แสง
 */
import { dockDefaults, parseSideDock, type SideDockDef, type SideDockLayout, type SideDockPreset } from "@/components/side-dock";

export type WhDockId = "sel" | "info" | "layers" | "where" | "people" | "count" | "light" | "speed" | "lib" | "tpl" | "add" | "help" | "ver" | "color" | "size" | "trash";
type T = (th: string, en: string) => string;
// [id, ไทย, อังกฤษ, ไอคอน, กางไว้ตอนเริ่ม]
const RAW: [WhDockId, string, string, string, boolean][] = [
  ["sel", "แก้ชิ้นที่เลือก", "Selected piece", "adjustments-horizontal", true],
  ["info", "ข้อมูลชั้น", "Floor info", "info-circle", true],
  ["layers", "ชั้นข้อมูล (ซ่อน/ล็อก)", "Layers (hide/lock)", "stack-3", false],
  ["where", "ของอยู่ไหน", "Where is it?", "search", false],
  ["people", "พนักงาน", "People", "users", false],
  ["count", "นับสต็อก", "Stock count", "clipboard-check", true],
  ["light", "แสงไฟ", "Lighting", "bulb", true],
  ["speed", "ความเร็วขาย", "Sales speed", "chart-bar", true],
  ["lib", "คลังวัตถุ", "Object library", "box", true],
  ["tpl", "เทมเพลตชั้นวาง", "Rack templates", "layout-grid", false],
  ["add", "เพิ่มโครง/โซน", "Add racks & zones", "plus", true],
  ["help", "ตัวช่วยจัดผัง", "Layout helpers", "list-check", false],
  ["ver", "เวอร์ชัน", "Versions", "history", false],
  ["color", "สีโซนสต็อก", "Stock zone colours", "palette", false],
  ["size", "ขนาดพื้น", "Floor size", "ruler", false],
  ["trash", "ถังขยะ", "Trash", "trash", false],
];
const VIEW_IDS: WhDockId[] = ["info", "layers", "where", "people", "count", "light", "speed"];

/** แผงทั้งหมด (ไว้อ่าน/จำค่า) */
export function whDockAll(t: T): SideDockDef<WhDockId>[] {
  return RAW.map(([id, th, en, icon, open]) => ({ id, title: t(th, en), icon, defaultShown: true, defaultOpen: open }));
}
/** แผงที่ใช้ได้ในโหมดนั้น */
export function whDockDefs(t: T, mode: "edit" | "view"): SideDockDef<WhDockId>[] {
  return whDockAll(t).filter((d) => (mode === "view" ? VIEW_IDS.includes(d.id) : d.id !== "info"));
}
const ids0 = whDockAll((th) => th);
export const WH_DOCK_DEFAULT: SideDockLayout<WhDockId> = dockDefaults(ids0);
export const parseWhDock = (raw: unknown): SideDockLayout<WhDockId> => parseSideDock(ids0, raw, WH_DOCK_DEFAULT);

/** ชุดแผงสำเร็จรูป (ข้อเสนอ 4) */
export function whDockPresets(t: T): SideDockPreset<WhDockId>[] {
  return [
    { key: "layout", label: t("จัดผัง", "Layout"), icon: "layout-grid", shown: ["sel", "layers", "lib", "add", "tpl", "help", "ver", "trash"], open: ["sel", "lib", "add"] },
    { key: "people", label: t("จัดที่นั่ง", "Seating"), icon: "users", shown: ["sel", "people", "lib", "trash"], open: ["people"] },
    { key: "count", label: t("นับสต็อก", "Stock count"), icon: "clipboard-check", shown: ["sel", "info", "layers", "count", "color"], open: ["sel", "info", "count"] },
    { key: "light", label: t("แสงไฟ", "Lighting"), icon: "bulb", shown: ["sel", "layers", "light", "lib"], open: ["sel", "light"] },
  ];
}
