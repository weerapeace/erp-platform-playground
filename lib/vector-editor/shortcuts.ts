/**
 * Vector Editor — ทะเบียนคีย์ลัดกลางของตัวแก้ไข (เซสชัน 2 · สเปก 22.5 · 23.6) — เซสชันถัดไปเพิ่มคีย์ที่นี่ที่เดียว
 *   ใช้ตำแหน่งปุ่มผ่าน shortcutKey(e) → แป้นพิมพ์ไทยก็กดได้ (Ctrl+Z ไม่กลายเป็น "ผ")
 *   matchShortcut(e) → id ของคำสั่ง (หรือ null) · ไม่รับตอนพิมพ์ในช่อง (isTypingTarget ของ board-kit)
 *   ป๊อป "?" อ่านรายการจาก EDITOR_SHORTCUTS (ไม่ต้องเขียนรายการซ้ำ)
 *   Space ค้าง = เลื่อนภาพชั่วคราว → จับแยกในผ้าใบ (ต้องรู้ทั้งตอนกดและปล่อย) แต่ลงทะเบียนไว้ให้โชว์ในป๊อป
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx · เทสต์ lib/__tests__/vector-editor-core.test.ts
 */
import { shortcutKey } from "@/lib/shortcut-key";

export type EditorShortcutId =
  | "tool.select" | "tool.direct" | "tool.hand" | "tool.zoom" | "tool.measure"
  | "tool.rect" | "tool.ellipse" | "tool.line" | "tool.text" | "tool.eyedropper" | "tool.pen" | "tool.anchor" | "tool.scissors" | "tool.shapeBuilder" | "tool.artboard"
  | "edit.copyPng" | "edit.exportSel" | "text.outline" | "path.join" | "path.compound" | "path.releaseCompound" | "path.clip" | "path.releaseClip"
  | "edit.copy" | "edit.cut" | "edit.paste" | "edit.pasteInPlace" | "edit.duplicate" | "edit.delete"
  | "obj.group" | "obj.ungroup" | "arrange.front" | "arrange.forward" | "arrange.backward" | "arrange.back"
  | "edit.undo" | "edit.redo" | "edit.selectAll" | "edit.deselect"
  | "obj.lock" | "obj.unlockAll" | "obj.hide" | "obj.showAll"
  | "view.fit" | "view.actual" | "view.zoomIn" | "view.zoomOut" | "view.fitSelection" | "view.pan" | "view.snap" | "view.rulers"
  | "help.shortcuts";

export type ShortcutCombo = { key: string; ctrl?: boolean; shift?: boolean; alt?: boolean };
export type EditorShortcut = {
  id: EditorShortcutId;
  label: string;
  group: "tool" | "edit" | "view";
  combos: ShortcutCombo[];
  /** ข้อความปุ่มที่โชว์ (ไม่ใส่ = สร้างจาก combos[0]) */
  display?: string;
  /** จับเองในผ้าใบ (ไม่ผ่าน matchShortcut) — แค่โชว์ในป๊อป */
  manual?: boolean;
};

export const EDITOR_SHORTCUTS: EditorShortcut[] = [
  { id: "tool.select", label: "เลือก (ทั้งกลุ่ม)", group: "tool", combos: [{ key: "v" }] },
  { id: "tool.direct", label: "เลือกชิ้นในกลุ่ม", group: "tool", combos: [{ key: "a" }] },
  { id: "tool.hand", label: "เลื่อนภาพ (มือ)", group: "tool", combos: [{ key: "h" }] },
  { id: "tool.zoom", label: "ซูม (คลิก = เข้า · Alt+คลิก = ออก · ลากกรอบ = ซูมตรงนั้น)", group: "tool", combos: [{ key: "z" }] },
  { id: "tool.measure", label: "วัดระยะ", group: "tool", combos: [{ key: "i", shift: true }] },
  { id: "tool.eyedropper", label: "ดูดสี (คลิกชิ้น = เอาสี/เส้นใส่ชิ้นที่เลือก)", group: "tool", combos: [{ key: "i" }] },
  { id: "tool.text", label: "ข้อความ (คลิกที่ว่าง = พิมพ์ใหม่ · คลิกข้อความ = แก้)", group: "tool", combos: [{ key: "t" }] },
  // เซสชัน 3a
  { id: "tool.rect", label: "สี่เหลี่ยม (Shift = จัตุรัส · Alt = วาดจากกลาง)", group: "tool", combos: [{ key: "m" }] },
  { id: "tool.ellipse", label: "วงรี (Shift = วงกลม)", group: "tool", combos: [{ key: "l" }] },
  { id: "tool.line", label: "เส้นตรง (Shift = 45°)", group: "tool", combos: [{ key: "\\" }] },
  { id: "tool.pen", label: "ปากกา (คลิก = จุดมุม · ลาก = จุดโค้ง · Enter = จบ · คลิกจุดแรก = ปิดเส้น)", group: "tool", combos: [{ key: "p" }] },
  { id: "tool.anchor", label: "แก้จุดโหนด (คลิกเส้น = เพิ่มจุด · คลิกจุด = ลบ · Alt+คลิก = มุม/โค้ง)", group: "tool", combos: [{ key: "+" }, { key: "=" }] },
  { id: "tool.scissors", label: "กรรไกร (คลิกบนเส้น = ตัด)", group: "tool", combos: [{ key: "c" }] },
  { id: "tool.artboard", label: "อาร์ตบอร์ด (ปรับขนาดหน้า)", group: "tool", combos: [{ key: "o", shift: true }] },
  { id: "tool.shapeBuilder", label: "Shape Builder (ลากผ่านส่วนทับ = รวม · Alt = ลบ)", group: "tool", combos: [{ key: "m", shift: true }] },
  { id: "path.join", label: "ต่อเส้น / ปิดเส้น", group: "edit", combos: [{ key: "j", ctrl: true }] },
  { id: "path.compound", label: "รวมเป็น Compound (เจาะช่อง)", group: "edit", combos: [{ key: "8", ctrl: true }] },
  { id: "path.releaseCompound", label: "แยก Compound", group: "edit", combos: [{ key: "8", ctrl: true, alt: true, shift: true }] },
  { id: "path.clip", label: "ตัดกรอบ (Clipping mask)", group: "edit", combos: [{ key: "7", ctrl: true }] },
  { id: "path.releaseClip", label: "เลิกตัดกรอบ", group: "edit", combos: [{ key: "7", ctrl: true, alt: true }] },
  { id: "view.pan", label: "เลื่อนภาพชั่วคราว (กดค้างแล้วลาก)", group: "view", combos: [{ key: " " }], display: "Space", manual: true },
  { id: "edit.undo", label: "ย้อนกลับ", group: "edit", combos: [{ key: "z", ctrl: true }] },
  { id: "edit.redo", label: "ทำซ้ำ", group: "edit", combos: [{ key: "z", ctrl: true, shift: true }, { key: "y", ctrl: true }] },
  { id: "edit.selectAll", label: "เลือกทั้งหมด", group: "edit", combos: [{ key: "a", ctrl: true }] },
  { id: "edit.deselect", label: "เลิกเลือก / ออกจากโหมดแก้ในกลุ่ม", group: "edit", combos: [{ key: "escape" }, { key: "a", ctrl: true, shift: true }] },
  { id: "edit.copy", label: "คัดลอกชิ้น (ในตัวแก้ไข)", group: "edit", combos: [{ key: "c", ctrl: true }] },
  { id: "text.outline", label: "แปลงข้อความเป็นเส้น (ฟอนต์ต้องอยู่ในคลังฟอนต์บริษัท)", group: "edit", combos: [{ key: "o", ctrl: true, shift: true }] },
  { id: "edit.copyPng", label: "คัดลอกชิ้นที่เลือกเป็นรูป PNG (วางใน Photoshop/แชตได้)", group: "edit", combos: [{ key: "c", ctrl: true, shift: true }] },
  { id: "edit.exportSel", label: "ส่งออกชิ้นที่เลือก (PNG · JPG · SVG · PDF)", group: "edit", combos: [{ key: "e", ctrl: true, alt: true }] },
  { id: "edit.cut", label: "ตัด", group: "edit", combos: [{ key: "x", ctrl: true }] },
  { id: "edit.paste", label: "วาง (เลื่อนจากที่เดิม 5 มม.)", group: "edit", combos: [{ key: "v", ctrl: true }] },
  { id: "edit.pasteInPlace", label: "วางที่ตำแหน่งเดิม", group: "edit", combos: [{ key: "v", ctrl: true, shift: true }] },
  { id: "edit.duplicate", label: "ทำสำเนา (เลื่อน 5 มม.)", group: "edit", combos: [{ key: "d", ctrl: true }] },
  { id: "edit.delete", label: "ลบชิ้นที่เลือก (ย้อนได้)", group: "edit", combos: [{ key: "delete" }, { key: "backspace" }], display: "Delete" },
  { id: "obj.group", label: "จัดกลุ่ม", group: "edit", combos: [{ key: "g", ctrl: true }] },
  { id: "obj.ungroup", label: "แยกกลุ่ม", group: "edit", combos: [{ key: "g", ctrl: true, shift: true }] },
  { id: "arrange.front", label: "ไว้หน้าสุด", group: "edit", combos: [{ key: "]", ctrl: true, shift: true }, { key: "}", ctrl: true, shift: true }] },
  { id: "arrange.forward", label: "เลื่อนขึ้น 1 ชั้น", group: "edit", combos: [{ key: "]", ctrl: true }] },
  { id: "arrange.backward", label: "เลื่อนลง 1 ชั้น", group: "edit", combos: [{ key: "[", ctrl: true }] },
  { id: "arrange.back", label: "ไว้หลังสุด", group: "edit", combos: [{ key: "[", ctrl: true, shift: true }, { key: "{", ctrl: true, shift: true }] },
  { id: "obj.lock", label: "ล็อกชิ้นที่เลือก", group: "edit", combos: [{ key: "2", ctrl: true }] },
  { id: "obj.unlockAll", label: "ปลดล็อกทั้งหมด", group: "edit", combos: [{ key: "2", ctrl: true, alt: true }] },
  { id: "obj.hide", label: "ซ่อนชิ้นที่เลือก", group: "edit", combos: [{ key: "3", ctrl: true }] },
  { id: "obj.showAll", label: "แสดงทั้งหมด", group: "edit", combos: [{ key: "3", ctrl: true, alt: true }] },
  { id: "view.fit", label: "พอดีจอ", group: "view", combos: [{ key: "0", ctrl: true }] },
  { id: "view.actual", label: "ขนาด 100%", group: "view", combos: [{ key: "1", ctrl: true }] },
  { id: "view.zoomIn", label: "ซูมเข้า", group: "view", combos: [{ key: "=", ctrl: true }, { key: "+", ctrl: true }] },
  { id: "view.zoomOut", label: "ซูมออก", group: "view", combos: [{ key: "-", ctrl: true }] },
  { id: "view.fitSelection", label: "ซูมไปที่ชิ้นที่เลือก", group: "view", combos: [{ key: "0", ctrl: true, alt: true }] },
  { id: "view.rulers", label: "เปิด/ปิด ไม้บรรทัด + เส้นไกด์ (ลากจากไม้บรรทัด = ไกด์ใหม่ · ลากกลับ = ลบ)", group: "view", combos: [{ key: "r", ctrl: true }] },
  { id: "view.snap", label: "เปิด/ปิด ดูดติด (Smart Guides) · ลากอยู่กด Ctrl ค้าง = ปิดชั่วคราว", group: "view", combos: [{ key: "u", ctrl: true }] },
  { id: "help.shortcuts", label: "เปิดหน้ารวมปุ่มลัด", group: "view", combos: [{ key: "?" }, { key: "/", shift: true }], display: "?" },
];

const KEY_TH: Record<string, string> = { escape: "Esc", " ": "Space", "=": "+", delete: "Delete", backspace: "Backspace" };
export function comboLabel(c: ShortcutCombo, mac = false): string {
  const parts: string[] = [];
  if (c.ctrl) parts.push(mac ? "⌘" : "Ctrl");
  if (c.alt) parts.push(mac ? "⌥" : "Alt");
  if (c.shift) parts.push("Shift");
  parts.push(KEY_TH[c.key] ?? c.key.toUpperCase());
  return parts.join("+");
}
export function shortcutLabel(id: EditorShortcutId, mac = false): string {
  const s = EDITOR_SHORTCUTS.find((x) => x.id === id);
  if (!s) return "";
  return s.display ?? comboLabel(s.combos[0], mac);
}

type KeyLike = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** ปุ่มที่กด → id คำสั่ง (ไม่ตรง = null) · Ctrl หรือ ⌘ เท่ากัน · Esc ใช้ e.key */
export function matchShortcut(e: KeyLike): EditorShortcutId | null {
  // แถวตัวเลข: ใช้ตำแหน่งปุ่มเสมอ (แป้นไทยปุ่ม 2/3 ได้ "/" "-" ซึ่งเป็นตัวอังกฤษ shortcutKey จะเชื่อผิด · Ctrl+Alt บางแป้นได้ตัวอื่น)
  const digit = /^Digit([0-9])$/.exec(e.code ?? "");
  const k = e.key === "Escape" ? "escape" : digit && (e.ctrlKey || e.metaKey) ? digit[1] : shortcutKey(e);
  const ctrl = e.ctrlKey || e.metaKey;
  for (const s of EDITOR_SHORTCUTS) {
    if (s.manual) continue;
    for (const c of s.combos) {
      if (c.key !== k) continue;
      if (!!c.ctrl !== ctrl || !!c.alt !== e.altKey) continue;
      // "?" พิมพ์ด้วย Shift อยู่แล้ว → ไม่เช็ก Shift ของตัวอักษรเครื่องหมาย
      if (c.key !== "?" && c.key !== "+" && !!c.shift !== e.shiftKey) continue;
      return s.id;
    }
  }
  return null;
}
