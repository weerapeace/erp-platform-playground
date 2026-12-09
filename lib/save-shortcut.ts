// ============================================================
// save-shortcut — Ctrl+S (Mac: ⌘S) = บันทึก ทั้งระบบ (แกนกลาง · ส่วนตัดสินใจเป็น pure เทสต์ได้)
//
// กดแล้วระบบหา "ตัวบันทึก" ให้เอง ตามลำดับนี้:
//   1. ตัวที่ลงทะเบียนไว้ (useSaveShortcut) ซึ่งอยู่ชั้นบนสุดของจอ → บันทึกตัวนั้น
//      ของกลางที่ลงทะเบียนให้แล้ว: SaveButton · SaveBar · SaveAllBar · FooterSaveButton · ERPForm · ลิ้นชัก MasterCRUD
//   2. มีป๊อปกลาง (ERPModal / Drawer / BottomSheet · มี data-tm-pop) เปิดทับอยู่ และป๊อปนั้นไม่ได้ลงทะเบียน
//      → หาปุ่ม "บันทึก" ในป๊อปบนสุดแล้วกดให้ (โหมดอัตโนมัติ — ป๊อปเก่าไม่ต้องแก้โค้ดก็ได้ Ctrl+S)
//      · เจอปุ่มบันทึกมากกว่า 1 ปุ่ม → ไม่กดอะไร กันกดผิด + แจ้งให้กดเอง
//      · ปุ่มไหนไม่อยากให้ Ctrl+S กด → ใส่ data-no-save-shortcut (ที่ปุ่ม หรือกล่องที่ครอบ)
//   3. มีตัวบันทึกแต่ยังไม่มีอะไรให้บันทึก (ปุ่มกดไม่ได้) → แจ้ง "ยังไม่มีอะไรให้บันทึก" (ไม่เงียบ)
//   4. หน้านี้ไม่มีอะไรบันทึกเลย → ปล่อยให้เบราว์เซอร์ทำตามปกติ
//
// ฟอร์มซ้อนกัน → ตัวบนสุดได้บันทึกตัวเดียว · แป้นไทยกด Ctrl+S ได้ "ห" → อ่านปุ่มด้วย shortcutKey เสมอ
//
// Ctrl+Enter (⌘Enter) = บันทึกได้อีกคีย์ — เปิดใช้เฉพาะตัวที่ขอ (ctrlEnter: true · หน้านับสต๊อก 2026-12-09)
//   · ใช้ได้เฉพาะตัวบันทึกที่อยู่ชั้นป๊อปบนสุด (ป๊อปที่ไม่ได้เปิดใช้ทับอยู่ = ไม่ทำอะไร ปล่อยช่องพิมพ์ทำงานปกติ)
//   · ไม่มีโหมดหาปุ่มในป๊อปอัตโนมัติ (Ctrl+Enter ในช่องคอมเมนต์ของป๊อปอื่นต้องไม่ไปกดบันทึก)
// hook ฝั่งหน้า: useSaveShortcut (components/save-bar/use-save-shortcut.ts) · ปุ่ม: SaveButton (components/save-button)
// คู่มือ: docs/save-shortcut.md
// ============================================================
import { shortcutKey } from "@/lib/shortcut-key";

type Entry = { id: number; save: () => void; enabled: () => boolean; depth: number; ctrlEnter: boolean };
const entries: Entry[] = [];
let seq = 0;

/** กดปุ่มนี้ = บันทึกไหม (Ctrl/⌘ + S · ไม่นับ Shift/Alt เพื่อไม่ชนคีย์อื่น) */
export function isSaveShortcut(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && shortcutKey(e) === "s";
}

/** Ctrl/⌘ + Enter (ไม่นับ Shift/Alt) — ใช้กับตัวบันทึกที่เปิด ctrlEnter เท่านั้น */
export function isSaveEnterShortcut(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === "Enter";
}

/** ป้ายคีย์ลัดบนปุ่ม (Mac = ⌘) */
export function saveShortcutLabels(ctrlEnter: boolean, mac: boolean = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)): string[] {
  const mod = mac ? "⌘" : "Ctrl+";
  return ctrlEnter ? [`${mod}S`, `${mod}Enter`] : [`${mod}S`];
}

/* ── ป๊อปกลางที่เปิดอยู่บนจอ ── */
const POPUP_SELECTOR = "[data-tm-pop]";

function isVisible(el: Element): boolean {
  return el.getClientRects().length > 0;
}

/** ป๊อปกลางที่มองเห็นอยู่ (เรียงตามลำดับเปิด — ตัวท้าย = บนสุด) */
function visiblePopups(): Element[] {
  if (typeof document === "undefined") return [];
  return Array.from(document.querySelectorAll(POPUP_SELECTOR)).filter(isVisible);
}

/** จำนวนชั้นป๊อปตอนนี้ — ใช้ตอนลงทะเบียน เพื่อรู้ว่าตัวบันทึกนี้อยู่ชั้นไหน */
export function currentPopupDepth(): number {
  return visiblePopups().length;
}

/**
 * ลงทะเบียนตัวบันทึก · depth = จำนวนป๊อปที่เปิดอยู่ตอนลงทะเบียน (ไม่ส่ง = นับจากจอให้เอง)
 * คืนฟังก์ชันถอนทะเบียน
 */
export function registerSaveHandler(save: () => void, enabled: () => boolean = () => true, depth: number = currentPopupDepth(), opts?: { ctrlEnter?: boolean }): () => void {
  const id = ++seq;
  entries.push({ id, save, enabled, depth, ctrlEnter: !!opts?.ctrlEnter });
  return () => {
    const i = entries.findIndex((x) => x.id === id);
    if (i >= 0) entries.splice(i, 1);
  };
}

export function saveHandlerCount(): number {
  return entries.length;
}

/* ── อ่านชื่อปุ่มว่าเป็นปุ่ม "บันทึก" ไหม (pure) ── */
const SAVE_LABELS = new Set([
  "บันทึก", "บันทึกการแก้ไข", "บันทึกการเปลี่ยนแปลง", "บันทึกข้อมูล", "บันทึกเลย",
  "save", "save changes",
]);

/** ตัดสัญลักษณ์/คีย์ลัดที่ห้อยท้ายออก ให้เหลือแต่ชื่อปุ่ม */
export function normalizeButtonLabel(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\((ctrl|⌘|cmd)[^)]*\)/gi, "")
    .replace(/💾|✓|↻|…|\.{3}/gu, "")
    .trim()
    .toLowerCase();
}

export type SaveButtonState = "save" | "busy" | null;

/** ชื่อปุ่มนี้คือปุ่มบันทึกไหม · "busy" = กำลังบันทึกอยู่ */
export function classifySaveLabel(text: string): SaveButtonState {
  const n = normalizeButtonLabel(text);
  if (!n) return null;
  if (n.startsWith("กำลังบันทึก") || n.startsWith("saving")) return "busy";
  return SAVE_LABELS.has(n) ? "save" : null;
}

/* ── ตัดสินใจว่าจะทำอะไร (pure — เทสต์ได้) ── */
export type HandlerLike = { enabled: () => boolean; depth: number };
export type PopupButtonLike = { label: string; disabled: boolean };
export type SaveDecision<H, B> =
  | { kind: "handler"; handler: H }
  | { kind: "button"; button: B }
  | { kind: "nothing" }      // มีตัวบันทึก แต่ยังไม่มีอะไรให้บันทึก
  | { kind: "busy" }         // กำลังบันทึกอยู่ — ไม่ต้องทำอะไร
  | { kind: "ambiguous" }    // ป๊อปมีปุ่มบันทึกหลายปุ่ม — ไม่กดเอง
  | { kind: "none" };        // หน้านี้ไม่มีอะไรบันทึกเลย → ปล่อยเบราว์เซอร์

export function decideSave<H extends HandlerLike, B extends PopupButtonLike>(input: {
  handlers: readonly H[];
  popupDepth: number;
  /** ปุ่มทั้งหมดในป๊อปบนสุด (ใช้เฉพาะตอน popupDepth > 0) */
  popupButtons: readonly B[];
}): SaveDecision<H, B> {
  const { handlers, popupDepth, popupButtons } = input;
  const top = handlers[handlers.length - 1];
  // ป๊อปบนสุดเปิดทีหลังตัวบันทึกทุกตัว = ป๊อปนั้นไม่ได้ลงทะเบียน → โหมดอัตโนมัติ หาปุ่มบันทึกในป๊อป
  if (popupDepth > 0 && (!top || top.depth < popupDepth)) {
    const matches: { b: B; state: Exclude<SaveButtonState, null> }[] = [];
    for (const b of popupButtons) {
      const state = classifySaveLabel(b.label);
      if (state) matches.push({ b, state });
    }
    if (matches.some((m) => m.state === "busy")) return { kind: "busy" };
    if (matches.length > 1) return { kind: "ambiguous" };
    if (matches.length === 1) return matches[0].b.disabled ? { kind: "nothing" } : { kind: "button", button: matches[0].b };
    // ป๊อปไม่มีปุ่มบันทึก (เช่น ป๊อปดูรูป) → ใช้ตัวบันทึกของหน้าข้างล่างตามเดิม
  }
  if (handlers.length === 0) return { kind: "none" };
  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i].enabled()) return { kind: "handler", handler: handlers[i] };
  }
  return { kind: "nothing" };
}

/** Ctrl+Enter บันทึกอะไร (pure) — เฉพาะตัวที่เปิด ctrlEnter และอยู่ชั้นป๊อปบนสุด · ไม่มีใครรับ = "none" (ปล่อยคีย์ไปตามปกติ) */
export function decideSaveEnter<H extends HandlerLike & { ctrlEnter?: boolean }>(input: { handlers: readonly H[]; popupDepth: number }): { kind: "handler"; handler: H } | { kind: "nothing" } | { kind: "none" } {
  const eligible = input.handlers.filter((h) => h.ctrlEnter && h.depth >= input.popupDepth);
  if (!eligible.length) return { kind: "none" };
  for (let i = eligible.length - 1; i >= 0; i--) if (eligible[i].enabled()) return { kind: "handler", handler: eligible[i] };
  return { kind: "nothing" };
}

/* ── แจ้งผลมุมจอ (ToastProvider ตั้งให้ตอนเริ่มหน้า) ── */
export type SaveNoticeKind = "nothing" | "ambiguous";
let notice: ((kind: SaveNoticeKind) => void) | null = null;
export function setSaveShortcutNotice(fn: ((kind: SaveNoticeKind) => void) | null): void {
  notice = fn;
}

type DomButton = PopupButtonLike & { el: HTMLButtonElement };

function popupButtonsOf(popup: Element): DomButton[] {
  return Array.from(popup.querySelectorAll<HTMLButtonElement>("button"))
    .filter((el) => isVisible(el) && !el.closest("[data-no-save-shortcut]"))
    .map((el) => ({ el, label: el.textContent ?? "", disabled: el.disabled || el.getAttribute("aria-disabled") === "true" }));
}

/** กด Ctrl+S แล้วทำตามที่ตัดสินใจ · คืน true = จัดการแล้ว (ควรกันหน้าต่าง "บันทึกหน้าเว็บ" ของเบราว์เซอร์) */
export function runTopSave(): boolean {
  const popups = visiblePopups();
  const topPopup = popups[popups.length - 1];
  const d = decideSave({ handlers: entries, popupDepth: popups.length, popupButtons: topPopup ? popupButtonsOf(topPopup) : [] });
  switch (d.kind) {
    case "handler": d.handler.save(); return true;
    case "button": d.button.el.click(); return true;
    case "nothing": notice?.("nothing"); return true;
    case "ambiguous": notice?.("ambiguous"); return true;
    case "busy": return true;
    case "none": return false;
  }
}

/** กด Ctrl+Enter · คืน true = จัดการแล้ว */
export function runTopSaveEnter(): boolean {
  const d = decideSaveEnter({ handlers: entries, popupDepth: visiblePopups().length });
  if (d.kind === "handler") { d.handler.save(); return true; }
  if (d.kind === "nothing") { notice?.("nothing"); return true; }
  return false;
}

let listening = false;
/** ติดตัวฟังปุ่มครั้งเดียวทั้งหน้า (ToastProvider เรียกตอนเริ่มหน้า · hook เรียกซ้ำได้ ไม่ติดซ้ำ) */
export function ensureSaveShortcutListener(): void {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.repeat) return;
    if (isSaveShortcut(e)) { if (runTopSave()) e.preventDefault(); return; }
    if (isSaveEnterShortcut(e) && !e.isComposing && runTopSaveEnter()) e.preventDefault();
  });
}
