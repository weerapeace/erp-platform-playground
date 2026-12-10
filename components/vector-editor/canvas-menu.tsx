"use client";
/**
 * Vector Editor — เมนูคลิกขวาแบบ Illustrator (เจ้าของอนุมัติ 2026-12-10)
 *   ใช้กับ: ชิ้นบนผ้าใบ (คลิกขวา / แตะค้างบนมือถือ = แผ่นล่าง) · ที่ว่างบนผ้าใบ · แถวในแผงเลเยอร์
 *   วาดด้วยเมนูคลิกขวากลาง components/context-menu (useContextMenu) — ไฟล์นี้แค่ "ประกอบรายการ" (pure ไม่มี state)
 *   คำสั่งจริงวิ่งผ่านตัวสั่งงานกลางของ editor-view (run(id) = ตัวเดียวกับปุ่มลัด) → ย้อนกลับได้ทุกคำสั่ง (Ctrl+Z)
 *   รายการที่ใช้ไม่ได้กับสิ่งที่เลือก = ซ่อน (ปล่อย Compound / ปล่อย Clipping Mask / ยกเลิกกลุ่ม / Pathfinder)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import type { ReactNode } from "react";
import type { ContextMenuItem } from "@/components/context-menu";
import type { EditorShortcutId } from "@/lib/vector-editor/shortcuts";
import type { AlignMode } from "@/lib/vector-editor/scene-edit";
import type { BoolOp, KeepOp } from "@/lib/vector-editor/boolean";

export type CanvasMenuCtx = {
  canEdit: boolean;
  /** ตัวสั่งงานกลาง (ตัวเดียวกับปุ่มลัด) */
  run: (id: EditorShortcutId) => void;
  /** ป้ายปุ่มลัด เช่น "Ctrl+X" */
  key: (id: EditorShortcutId) => string;
  selCount: number;
  hasGroup: boolean;
  canReleaseCompound: boolean;
  canReleaseClip: boolean;
  allText: boolean;
  /** มีการแปลงล่าสุดให้ทำซ้ำได้ (Transform Again) */
  canAgain: boolean;
  hasClipboard: boolean;
  align: (m: AlignMode) => void;
  rotate: (deg: number) => void;
  flip: (axis: "h" | "v") => void;
  scalePct: (pct: number) => void;
  /** โฟกัสช่องในแผงคุณสมบัติ (กำหนดค่าเอง) */
  focusField: (f: "rotate" | "w") => void;
  again: () => void;
  pathfinder: (op: BoolOp | KeepOp) => void;
  outlineStroke: () => void;
  /** รายการสีพื้นหลังผ้าใบ (เมนูที่ว่าง) */
  bgItems: () => ContextMenuItem[];
};

const div = (key: string): ContextMenuItem => ({ type: "divider", key });
const it = (key: string, label: ReactNode, onSelect: () => void, o: { icon?: string; hint?: string; danger?: boolean; disabled?: boolean } = {}): ContextMenuItem => ({ key, label, onSelect, ...o });

/** เมนูของชิ้นที่เลือก (ผ้าใบ/แผงเลเยอร์) */
export function objectMenuItems(c: CanvasMenuCtx, extra: ContextMenuItem[] = []): ContextMenuItem[] {
  const r = (id: EditorShortcutId) => () => c.run(id);
  if (!c.canEdit) return [
    it("copy", "คัดลอก", r("edit.copy"), { icon: "copy", hint: c.key("edit.copy") }),
    it("copyPng", "คัดลอกเป็น PNG", r("edit.copyPng"), { icon: "photo", hint: c.key("edit.copyPng") }),
    it("export", "ส่งออกชิ้นที่เลือก…", r("edit.exportSel"), { icon: "download", hint: c.key("edit.exportSel") }),
  ];
  const many = c.selCount >= 2;
  const items: ContextMenuItem[] = [
    it("cut", "ตัด", r("edit.cut"), { icon: "scissors", hint: c.key("edit.cut") }),
    it("copy", "คัดลอก", r("edit.copy"), { icon: "copy", hint: c.key("edit.copy") }),
    it("copyPng", "คัดลอกเป็น PNG", r("edit.copyPng"), { icon: "photo", hint: c.key("edit.copyPng") }),
    it("dup", "ทำซ้ำ", r("edit.duplicate"), { icon: "copy", hint: c.key("edit.duplicate") }),
    div("d1"),
    ...(many ? [it("group", "จัดกลุ่ม", r("obj.group"), { icon: "folders", hint: c.key("obj.group") })] : []),
    ...(c.hasGroup ? [it("ungroup", "ยกเลิกกลุ่ม", r("obj.ungroup"), { icon: "arrows-split-2", hint: c.key("obj.ungroup") })] : []),
    ...(c.canReleaseCompound ? [it("relCompound", "ปล่อย Compound Path", r("path.releaseCompound"), { icon: "circle-dashed", hint: c.key("path.releaseCompound") })] : []),
    ...(c.canReleaseClip ? [it("relClip", "ปล่อย Clipping Mask", r("path.releaseClip"), { icon: "circle-x", hint: c.key("path.releaseClip") })] : []),
    { type: "submenu", key: "arrange", label: "เรียงชั้น", icon: "stack-2", items: [
      it("front", "ไว้หน้าสุด", r("arrange.front"), { hint: c.key("arrange.front") }),
      it("forward", "ขึ้น 1 ชั้น", r("arrange.forward"), { hint: c.key("arrange.forward") }),
      it("backward", "ลง 1 ชั้น", r("arrange.backward"), { hint: c.key("arrange.backward") }),
      it("back", "ไว้หลังสุด", r("arrange.back"), { hint: c.key("arrange.back") }),
    ] },
    { type: "submenu", key: "align", label: "จัดชิด", icon: "ve-align-left", items: [
      it("alLeft", "ชิดซ้าย", () => c.align("left"), { icon: "ve-align-left" }),
      it("alHc", "กึ่งกลางแนวนอน", () => c.align("hcenter"), { icon: "ve-align-hcenter" }),
      it("alRight", "ชิดขวา", () => c.align("right"), { icon: "ve-align-right" }),
      div("a-d"),
      it("alTop", "ชิดบน", () => c.align("top"), { icon: "ve-align-top" }),
      it("alVc", "กึ่งกลางแนวตั้ง", () => c.align("vcenter"), { icon: "ve-align-vcenter" }),
      it("alBottom", "ชิดล่าง", () => c.align("bottom"), { icon: "ve-align-bottom" }),
    ] },
    { type: "submenu", key: "xf", label: "แปลง", icon: "ve-rotate-right", items: [
      it("again", "แปลงซ้ำ (Transform Again)", c.again, { disabled: !c.canAgain }),
      div("x-d0"),
      it("r90l", "หมุนซ้าย 90°", () => c.rotate(90), { icon: "ve-rotate-left" }),
      it("r90r", "หมุนขวา 90°", () => c.rotate(-90), { icon: "ve-rotate-right" }),
      it("r180", "หมุน 180°", () => c.rotate(180)),
      it("rdeg", "หมุนตามองศา…", () => c.focusField("rotate")),
      div("x-d1"),
      it("fh", "สะท้อนซ้าย-ขวา", () => c.flip("h"), { icon: "arrows-exchange" }),
      it("fv", "สะท้อนบน-ล่าง", () => c.flip("v"), { icon: "arrows-sort" }),
      div("x-d2"),
      it("s50", "ย่อเหลือ 50%", () => c.scalePct(50)),
      it("s200", "ขยาย 200%", () => c.scalePct(200)),
      it("sdeg", "ย่อขยายตามขนาด…", () => c.focusField("w")),
    ] },
  ];
  if (c.allText) items.push(it("outline", "แปลงข้อความเป็นเส้น", r("text.outline"), { icon: "vector-bezier", hint: c.key("text.outline") }));
  else items.push({ type: "submenu", key: "pf", label: "Pathfinder", icon: "layers-subtract", items: [
    ...(many ? [
      it("unite", "รวม", () => c.pathfinder("unite"), { icon: "square-plus" }),
      it("subtract", "ลบด้วยชิ้นบน", () => c.pathfinder("subtract"), { icon: "minus" }),
      it("intersect", "เหลือส่วนทับ", () => c.pathfinder("intersect"), { icon: "square-rounded" }),
      it("exclude", "ตัดส่วนทับออก", () => c.pathfinder("exclude"), { icon: "circle-dashed" }),
      div("pf-d"),
      it("divide", "แบ่งตามรอยทับ", () => c.pathfinder("divide"), { icon: "arrows-split-2" }),
      it("trim", "ตัดส่วนที่ถูกบัง (Trim)", () => c.pathfinder("trim"), { icon: "scissors" }),
      it("merge", "ตัด + รวมสีเดียวกัน (Merge)", () => c.pathfinder("merge")),
      it("minusBack", "ลบด้วยชิ้นล่าง", () => c.pathfinder("minusBack"), { icon: "layers-subtract" }),
      div("pf-d2"),
    ] : []),
    it("outlineStroke", "แปลงเส้นขอบเป็นรูปทรง", c.outlineStroke, { icon: "vector-bezier" }),
  ] });
  items.push(
    div("d2"),
    it("lock", "ล็อก", r("obj.lock"), { icon: "lock", hint: c.key("obj.lock") }),
    it("hide", "ซ่อน", r("obj.hide"), { icon: "eye-off", hint: c.key("obj.hide") }),
    ...extra,
    div("d3"),
    it("export", "ส่งออกชิ้นที่เลือก…", r("edit.exportSel"), { icon: "download", hint: c.key("edit.exportSel") }),
    it("delete", "ลบ", r("edit.delete"), { icon: "trash", hint: "Delete", danger: true }),
  );
  return items;
}

/** เมนูที่ว่างบนผ้าใบ */
export function emptyMenuItems(c: CanvasMenuCtx): ContextMenuItem[] {
  const r = (id: EditorShortcutId) => () => c.run(id);
  return [
    ...(c.canEdit ? [
      it("paste", "วาง", r("edit.paste"), { icon: "clipboard", hint: c.key("edit.paste"), disabled: !c.hasClipboard }),
      it("pasteInPlace", "วางที่ตำแหน่งเดิม", r("edit.pasteInPlace"), { hint: c.key("edit.pasteInPlace"), disabled: !c.hasClipboard }),
      div("e1"),
    ] : []),
    it("selectAll", "เลือกทั้งหมด", r("edit.selectAll"), { icon: "checks", hint: c.key("edit.selectAll") }),
    ...(c.canEdit ? [
      it("unlockAll", "ปลดล็อกทั้งหมด", r("obj.unlockAll"), { icon: "lock-open", hint: c.key("obj.unlockAll") }),
      it("showAll", "แสดงทั้งหมด", r("obj.showAll"), { icon: "eye", hint: c.key("obj.showAll") }),
    ] : []),
    div("e2"),
    ...c.bgItems(),
  ];
}
