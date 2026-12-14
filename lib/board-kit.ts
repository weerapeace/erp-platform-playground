/**
 * 🧰 ชุดกระดานแก้งาน (ส่วนคำนวณล้วน · ใช้กับ components/board-kit) — เจ้าของขอ 2026-11-26 เลือกแบบ A + ข้อ 1-4
 *   wheelAction = ล้อเมาส์บนกระดานควรทำอะไร (ไม่มีระบบล็อกแล้ว 2026-11-28: Ctrl/⌘ = ซูม · เฉย ๆ = ปล่อยให้เลื่อนตามปกติ)
 *   clampToolboxPos = กันกล่องเครื่องมือหลุดออกนอกกระดาน (ย่อจอ/ออกเต็มจอแล้วยังเห็น)
 *   hotkeyLetter = ปุ่มลัดตัวอักษร ใช้ตำแหน่งปุ่ม (KeyV) → แป้นไทยก็กดได้
 */

export type WheelAction = "zoom" | "pass";

/**
 * ลูกกลิ้งบนกระดาน: Ctrl/⌘ = ซูม · หมุนเฉย ๆ = "pass" ไม่ต้องทำอะไร (ห้าม preventDefault)
 *   → เบราว์เซอร์เลื่อนเอง: กรอบที่ซูมจนล้น = เลื่อนภาพในกรอบ · ไม่ล้น = เลื่อนหน้าเว็บ
 */
export function wheelAction(ctrl: boolean): WheelAction {
  return ctrl ? "zoom" : "pass";
}

export type ToolboxPos = { x: number; y: number; fold: boolean };
export const DEFAULT_TOOLBOX_POS: ToolboxPos = { x: 8, y: 8, fold: false };

export function parseToolboxPos(v: unknown): ToolboxPos | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const x = Number(o.x), y = Number(o.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y, fold: o.fold === true };
}

/** ให้กล่องขนาด box อยู่ในกระดานขนาด area เสมอ (เว้นขอบ 4px) */
export function clampToolboxPos(pos: { x: number; y: number }, box: { w: number; h: number }, area: { w: number; h: number }) {
  const m = 4;
  const x = Math.min(Math.max(m, pos.x), Math.max(m, area.w - box.w - m));
  const y = Math.min(Math.max(m, pos.y), Math.max(m, area.h - box.h - m));
  return { x: Math.round(x), y: Math.round(y) };
}

/** "V" → "KeyV" · ตัวเลข "1" → "Digit1" · อื่น ๆ = null */
export function hotkeyCode(letter: string): string | null {
  const k = letter.trim().toUpperCase();
  if (/^[A-Z]$/.test(k)) return `Key${k}`;
  if (/^[0-9]$/.test(k)) return `Digit${k}`;
  return null;
}

/** กำลังพิมพ์อยู่ในช่อง/อยู่ในกระดานวาด Excalidraw = ไม่รับปุ่มลัด */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean; closest?: (s: string) => unknown } | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
  return !!el.closest?.(".excalidraw");
}

/** หากล่องที่เลื่อนได้ "ชั้นนอก" ของ el (ไม่รวม el เอง) — ไม่มี = หน้าเว็บ · ใช้ส่งลูกกลิ้งต่อตอนกระดานล็อก */
export function scrollOuter(el: HTMLElement, dx: number, dy: number) {
  let p = el.parentElement;
  while (p && p !== document.body) {
    const cs = getComputedStyle(p);
    if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) { p.scrollBy({ left: dx, top: dy }); return; }
    p = p.parentElement;
  }
  (document.scrollingElement ?? document.documentElement).scrollBy({ left: dx, top: dy });
}

// ── แถบเครื่องมือแบบ Photoshop (เจ้าของเลือก 2026-12-14 ข้อ 1-4) ──
/** ค่าที่แต่ละคนจัดแถบเอง (จำต่อคน · key `<prefKey>_cfg`): hidden = เครื่องมือที่ซ่อน · order = ลำดับช่อง · torn = ช่องที่ลากออกมาเป็นแผงลอย */
export type ToolboxCfg = { hidden: string[]; order: string[]; torn: { id: string; x: number; y: number }[] };
export const EMPTY_TOOLBOX_CFG: ToolboxCfg = { hidden: [], order: [], torn: [] };
const SLOT_ID_RE = /^[\w:.-]{1,60}$/;
export function parseToolboxCfg(v: unknown): ToolboxCfg | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const ids = (a: unknown) => [...new Set((Array.isArray(a) ? a : []).filter((x): x is string => typeof x === "string" && SLOT_ID_RE.test(x)))].slice(0, 100);
  const torn: ToolboxCfg["torn"] = [];
  for (const t of Array.isArray(o.torn) ? o.torn : []) {
    if (!t || typeof t !== "object") continue;
    const r = t as Record<string, unknown>, x = Number(r.x), y = Number(r.y);
    if (typeof r.id !== "string" || !SLOT_ID_RE.test(r.id) || !Number.isFinite(x) || !Number.isFinite(y) || torn.some((z) => z.id === r.id)) continue;
    torn.push({ id: r.id, x: Math.round(Math.max(0, Math.min(5000, x))), y: Math.round(Math.max(0, Math.min(5000, y))) });
  }
  return { hidden: ids(o.hidden), order: ids(o.order), torn: torn.slice(0, 20) };
}
/** รหัสช่อง: เครื่องมือที่มี stack เดียวกัน = ช่องเดียว ("s:<stack>") · ไม่มี stack = key ของเครื่องมือเอง */
export const toolSlotId = (t: { key: string; stack?: string }) => (t.stack ? `s:${t.stack}` : t.key);
/**
 * รวมเครื่องมือเป็นช่อง (ปุ่มเดียวต่อกลุ่มย่อย แบบ Photoshop) — ตัดเครื่องมือที่ซ่อน (ช่องว่าง = ตัดทั้งช่อง)
 * เรียงช่องในแต่ละกลุ่มตาม cfg.order (ช่องที่ไม่อยู่ใน order = ตามลำดับเดิม ต่อท้าย) · includeHidden = เอาทั้งหมด (หน้าแก้แถบ)
 */
export function toolboxSlots<T extends { key: string; stack?: string }>(groups: { key: string; tools: T[] }[], cfg: ToolboxCfg, opts: { includeHidden?: boolean } = {}): { group: string; slots: { id: string; tools: T[] }[] }[] {
  const hidden = new Set(opts.includeHidden ? [] : cfg.hidden);
  const rank = (id: string) => { const i = cfg.order.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i; };
  return groups.map((g) => {
    const slots: { id: string; tools: T[] }[] = [];
    for (const t of g.tools) {
      if (hidden.has(t.key)) continue;
      const id = toolSlotId(t), s = slots.find((z) => z.id === id);
      if (s) s.tools.push(t); else slots.push({ id, tools: [t] });
    }
    const first = new Map(slots.map((s, i) => [s.id, i]));
    slots.sort((a, b) => rank(a.id) - rank(b.id) || first.get(a.id)! - first.get(b.id)!);
    return { group: g.key, slots };
  }).filter((g) => g.slots.length);
}
/** เลื่อนช่องขึ้น/ลงในกลุ่มเดียวกัน → order ใหม่ (ทุกช่องตามลำดับที่เห็น) */
export function moveToolSlot(layout: { slots: { id: string }[] }[], id: string, dir: -1 | 1): string[] {
  const all = layout.map((g) => g.slots.map((s) => s.id));
  for (const ids of all) {
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0) continue;
    if (j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
    break;
  }
  return all.flat();
}
