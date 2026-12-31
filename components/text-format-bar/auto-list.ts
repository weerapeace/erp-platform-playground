/**
 * พิมพ์ "- " (หรือ "* ") ต้นบรรทัด = บุลเล็ต · "1. " / "1) " = รายการเลข ทันที (ของกลาง · เจ้าของสั่ง 2026-12-31)
 *   ใช้กับช่อง contentEditable ที่ยอมให้มีรายการ (ul/ol) · กด Ctrl+Z ทันทีหลังแปลง = กลับเป็นตัวอักษรที่พิมพ์
 *   ใช้:  onInput={(e) => autoListInput(e.currentTarget, e.nativeEvent)}   onKeyDown={(e) => { if (autoListUndo(el, e)) return; ... }}
 */
import { shortcutKey } from "@/lib/shortcut-key";

/** ข้อความต้นบรรทัดถึงเคอร์เซอร์ → ชนิดรายการ (null = ไม่ใช่) */
export function listPrefix(before: string): "ul" | "ol" | null {
  const s = before.replace(/\u00a0/g, " ");
  return /^[-*] $/.test(s) ? "ul" : /^1[.)] $/.test(s) ? "ol" : null;
}

const fresh = new WeakSet<HTMLElement>();   // เพิ่งแปลง ยังไม่ได้พิมพ์ต่อ
const BLOCK = "div,p,li";
const busy = new WeakSet<HTMLElement>();

export function autoListInput(el: HTMLElement, ev: Event): void {
  if (busy.has(el)) return;
  fresh.delete(el);
  const ie = ev as InputEvent;
  if (!/^insert(Text|CompositionText)$/.test(ie.inputType ?? "") || !/[ \u00a0]$/.test(ie.data ?? "")) return;
  const sel = window.getSelection();
  if (!sel?.isCollapsed || !sel.anchorNode || !el.contains(sel.anchorNode)) return;
  const host = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement;
  if (host?.closest("li") && el.contains(host.closest("li"))) return;   // อยู่ในรายการแล้ว
  const near = host?.closest(BLOCK);
  const r = document.createRange();
  r.selectNodeContents(near && el.contains(near) ? near : el);
  r.setEnd(sel.anchorNode, sel.anchorOffset);
  const frag = r.cloneContents();
  frag.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
  const before = (frag.textContent ?? "").split("\n").pop() ?? "";
  const kind = listPrefix(before);
  if (!kind) return;
  busy.add(el);
  try {
    for (let i = 0; i < before.length; i++) sel.modify("extend", "backward", "character");
    document.execCommand("delete");
    document.execCommand(kind === "ul" ? "insertUnorderedList" : "insertOrderedList");
    fresh.add(el);
  } catch { /* เบราว์เซอร์ไม่รองรับ = คงตัวอักษรไว้ */ } finally { busy.delete(el); }
}

/** Ctrl+Z ทันทีหลังแปลง = ย้อนทั้งการแปลงในครั้งเดียว (เบราว์เซอร์นับเป็น 2 ขั้น) */
export function autoListUndo(el: HTMLElement, e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "preventDefault">): boolean {
  if (!fresh.has(el) || e.shiftKey || !(e.ctrlKey || e.metaKey) || shortcutKey(e) !== "z") return false;
  e.preventDefault();
  fresh.delete(el);
  document.execCommand("undo");
  document.execCommand("undo");
  return true;
}
