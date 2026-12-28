"use client";

/**
 * 🧰 แถบเครื่องมือของภาพ 3D — ของกลาง (2026-12-28 · เจ้าของเลือกแบบ A "แถบเดียวกันทุกหน้า 3D ปุ่มอยู่ที่เดิม")
 *   wh3dBaseTools = 4 ตัวแรกที่ทุกหน้าต้องมี เรียงเหมือนกันเสมอ: เลือก (V) · มือ (H) · หมุนมุมมอง (O) · วัดระยะ (M)
 *   Wh3dToolbox   = กล่องเครื่องมือกลาง (board-kit) แถวนอนกลางบนของภาพ · มือถือ = แถบล่างของภาพ
 *   Wh3dBasicToolbox = หน้าที่ดูอย่างเดียว (ป๊อปเลือกช่อง · การ์ดโซนแผนก) ใช้ตัวนี้ตัวเดียวจบ
 *
 *   เครื่องมือเฉพาะหน้า ต่อท้าย 4 ตัวนี้ · ใช้ตอนนี้ไม่ได้ = ใส่ `why` (เป็นสีเทาแต่อยู่ที่เดิม) ห้ามถอดปุ่มออก
 *   ปุ่มย้อน/ทำซ้ำ + มุมมอง อยู่ที่ <Wh3dViewBar> มุมล่าง ไม่ใส่ในกล่องนี้
 *   docs/warehouse-layout-3d.md
 */
import type { ReactNode } from "react";
import { useT } from "@/components/i18n";
import { BoardToolbox, type BoardTool, type BoardToolGroup } from "@/components/board-kit";
import type { StageTool } from "./engine";

export type Wh3dBaseTool = "select" | "hand" | "orbit" | "measure";
type T = (th: string, en: string) => string;

export function wh3dBaseTools(t: T, tool: string, setTool: (k: Wh3dBaseTool) => void, canMove = false): BoardTool[] {
  const one = (key: Wh3dBaseTool, icon: string, label: string, hotkey: string, hint?: string): BoardTool => ({ key, icon, label, hotkey, hint, active: tool === key, onClick: () => setTool(key) });
  return [
    one("select", "i:pointer", canMove ? t("เลือก / ย้าย", "Select / move") : t("เลือก", "Select"), "V"),
    one("hand", "i:hand-stop", t("มือ เลื่อนภาพ", "Hand, pan view"), "H", t("Space ค้าง", "Hold Space")),
    one("orbit", "i:cube", t("หมุนมุมมอง", "Orbit view"), "O"),
    one("measure", "i:ruler-measure", t("วัดระยะ", "Measure"), "M"),
  ];
}

export function Wh3dToolbox({ prefKey, groups, extraShortcuts = [], hotkeys = true }: { prefKey: string; groups: BoardToolGroup[]; extraShortcuts?: { keys: string; label: string }[]; hotkeys?: boolean }): ReactNode {
  const t = useT();
  return <BoardToolbox prefKey={prefKey} dir="row" center groups={groups} hotkeys={hotkeys} extraShortcuts={[{ keys: "Space", label: t("กดค้าง = มือชั่วคราว", "Hold = temporary hand") }, ...extraShortcuts]} />;
}

/** หน้าที่ดูอย่างเดียว: 4 เครื่องมือพื้นฐาน · hotkeys ปิดไว้ถ้ามีภาพ 3D อื่นหรือช่องพิมพ์อยู่ในหน้าเดียวกัน */
export function Wh3dBasicToolbox({ prefKey, tool, setTool, hotkeys = false }: { prefKey: string; tool: StageTool; setTool: (t: StageTool) => void; hotkeys?: boolean }): ReactNode {
  const t = useT();
  return <Wh3dToolbox prefKey={prefKey} hotkeys={hotkeys} groups={[{ key: "tool", label: t("เครื่องมือ", "Tools"), tools: wh3dBaseTools(t, tool, setTool) }]} />;
}
