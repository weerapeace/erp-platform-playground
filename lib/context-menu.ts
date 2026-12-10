/**
 * สูตรล้วนของเมนูคลิกขวากลาง (components/context-menu) — แยกไว้ให้เทสต์ได้ ไม่ผูก React
 *
 * - clampMenuPosition: วางเมนูตรงจุดที่คลิก แต่ไม่ให้ล้นขอบจอ (ชิดขวา/ล่าง = พลิกไปอีกฝั่งของเมาส์)
 * - findShortcutItem: หาคำสั่งจากปุ่มลัด (ตัวอักษรเดียว เทียบแบบไม่สนพิมพ์เล็ก/ใหญ่ · ใช้คู่ shortcutKey(e) ที่รองรับแป้นไทย)
 * - sortDangerLast: ย้ายคำสั่งอันตราย (ลบ/ถังขยะ) ไปท้ายเมนู มีเส้นคั่นก่อน — กันกดพลาด
 */

export type CtxItemLike = {
  type?: string;
  key: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
};

const MARGIN = 8;

/** ตำแหน่งมุมซ้ายบนของเมนู (px ในจอ) — x,y = จุดที่คลิก · w,h = ขนาดเมนู · vw,vh = ขนาดจอ */
export function clampMenuPosition(x: number, y: number, w: number, h: number, vw: number, vh: number): { left: number; top: number } {
  let left = x;
  let top = y;
  if (left + w > vw - MARGIN) left = Math.max(MARGIN, x - w);      // ล้นขวา → เปิดไปทางซ้ายของเมาส์
  if (top + h > vh - MARGIN) top = Math.max(MARGIN, vh - MARGIN - h); // ล้นล่าง → ดันขึ้นให้พอดีจอ
  left = Math.max(MARGIN, Math.min(left, vw - MARGIN - w));
  top = Math.max(MARGIN, top);
  return { left: Math.round(left), top: Math.round(top) };
}

/** คำสั่งที่ปุ่มลัดตรงกับคีย์ที่กด (เฉพาะชั้นบนสุด · ข้ามที่ปิดใช้) */
export function findShortcutItem<T extends CtxItemLike>(items: readonly T[], key: string): T | null {
  const k = key.trim().toLowerCase();
  if (!k) return null;
  for (const it of items) {
    if (it.type === "divider" || it.type === "section" || it.disabled) continue;
    if (it.shortcut && it.shortcut.toLowerCase() === k) return it;
  }
  return null;
}

/** คำสั่งอันตรายไปอยู่ท้าย (มีเส้นคั่น) · ตัดเส้นคั่นซ้ำ/หัวท้าย */
export function sortDangerLast<T extends CtxItemLike>(items: readonly T[], makeDivider: (key: string) => T): T[] {
  const safe = items.filter((i) => !i.danger);
  const danger = items.filter((i) => i.danger);
  const out: T[] = [...safe];
  if (danger.length) out.push(makeDivider("__danger_divider"), ...danger);
  const clean: T[] = [];
  for (const it of out) {
    const isDiv = it.type === "divider";
    if (isDiv && (clean.length === 0 || clean[clean.length - 1].type === "divider")) continue;
    clean.push(it);
  }
  while (clean.length && clean[clean.length - 1].type === "divider") clean.pop();
  return clean;
}
