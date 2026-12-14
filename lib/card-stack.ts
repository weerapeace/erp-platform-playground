/**
 * 🗂️ ลำดับวาดแบบ Photoshop (รอบ 4 ข้อ 15 · เจ้าของเลือก widget 2026-12-14 + ข้อเสนอ 1-5) — pure ใช้ได้ทั้งจอ/ใบพิมพ์/PNG
 *
 *   ชั้นปรับ (kind "adjust") = ไม่มีรูปของตัวเอง → แต่งทุกอย่างที่อยู่ "ใต้" มัน (รวมพื้นการ์ด)
 *     - อยู่ในกลุ่ม = แต่งเฉพาะชิ้นในกลุ่มเดียวกันที่อยู่ใต้มัน (ข้อเสนอ 4)
 *     - ตั้ง "ตัดตามชั้นล่าง" = แต่งเฉพาะชั้นที่อยู่ติดใต้ (แบบ Photoshop Alt+คลิก)
 *   มาสก์ตัด (clip) = ชั้นนี้โชว์เฉพาะในรูปทรงของชั้นฐาน (ชั้นแรกใต้ชุดที่ไม่ได้ตัด) · ชั้นฐานซ่อน = ทั้งชุดซ่อน
 *
 * buildStack(els) → ต้นไม้ที่ตัววาดทุกตัวเดินตามเดียวกัน (CardStack บนจอ · cardHtml ใบพิมพ์/PNG)
 * ข้อจำกัด: ชั้นที่ตั้งตัดต่อจาก "ชั้นปรับแบบตัด" = วาดแบบไม่ตัด (ให้ชั้นปรับแบบตัดอยู่บนสุดของชุด)
 * เทสต์: lib/__tests__/card-stack.test.ts
 */

export type StackEl = { id: string; kind: string; hidden?: boolean; clip?: boolean; group?: string };

export type StackNode<E extends StackEl> =
  | { t: "bg" }
  | { t: "el"; e: E }
  | { t: "adj"; e: E; kids: StackNode<E>[] }
  | { t: "clip"; base: E; kids: E[] };

export const isAdjustEl = (e: { kind: string }) => e.kind === "adjust";

const groupOf = <E extends StackEl>(n: StackNode<E>): string | undefined =>
  n.t === "el" || n.t === "adj" ? n.e.group : n.t === "clip" ? n.base.group : undefined;

/** ชิ้นเรียงแบบที่วาด (ตัวแรก = ล่างสุด) → ต้นไม้วาด · bg = ใส่ "พื้นการ์ด" เป็นโหนดล่างสุด (ชั้นปรับทั้งการ์ดแต่งพื้นด้วย) */
export function buildStack<E extends StackEl>(els: readonly E[], opts: { bg?: boolean } = {}): StackNode<E>[] {
  let out: StackNode<E>[] = opts.bg ? [{ t: "bg" }] : [];
  for (const e of els) {
    if (isAdjustEl(e)) {
      if (e.hidden) continue;
      if (e.clip) {
        const last = out[out.length - 1];
        if (last && last.t !== "bg") out[out.length - 1] = { t: "adj", e, kids: [last] };
        continue;
      }
      if (e.group) {
        let i = out.length;
        while (i > 0 && groupOf(out[i - 1]) === e.group) i--;
        if (i === out.length) continue;
        out = [...out.slice(0, i), { t: "adj", e, kids: out.slice(i) }];
        continue;
      }
      if (!out.length) continue;
      out = [{ t: "adj", e, kids: out }];
      continue;
    }
    if (e.clip) {
      const last = out[out.length - 1];
      if (last?.t === "clip") { last.kids.push(e); continue; }
      if (last?.t === "el") { out[out.length - 1] = { t: "clip", base: last.e, kids: [e] }; continue; }
    }
    out.push({ t: "el", e });
  }
  return out;
}

/** ชั้นฐานของมาสก์ตัดทั้งหมด (ต้องทำรูปมาสก์จากชั้นเหล่านี้) */
export function clipBases<E extends StackEl>(nodes: readonly StackNode<E>[]): E[] {
  const out: E[] = [];
  const walk = (ns: readonly StackNode<E>[]) => {
    for (const n of ns) {
      if (n.t === "clip") { if (!n.base.hidden && n.kids.some((k) => !k.hidden)) out.push(n.base); }
      else if (n.t === "adj") walk(n.kids);
    }
  };
  walk(nodes);
  return out;
}

/** ชั้นนี้ "ตัดตามชั้นล่าง" ได้จริงไหม (มีชั้นใต้ที่เป็นฐานได้) — ใช้บอกในแผงชั้น */
export function canClip<E extends StackEl>(els: readonly E[], id: string): boolean {
  const i = els.findIndex((e) => e.id === id);
  return i > 0;
}
