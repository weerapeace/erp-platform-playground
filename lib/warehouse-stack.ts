// ============================================================
// ชั้นซ้อน (2026-12-17 เจ้าของเลือก แบบ A) — ชั้นวางเล็กวางซ้อนบนชั้นวางใหญ่
//   ชั้นบน = ชั้นวางปกติ 1 ตัว (มีรหัส/ช่องของตัวเอง · นับสต๊อก/เลือกช่อง/ค้นของได้เหมือนเดิม)
//   erp_wh_racks.stack_on = id ชั้นล่าง · stack_align = ชิดด้านไหน
//   ตำแหน่งชั้นบน "คำนวณจากชั้นล่างเสมอ" (followStacks) → ย้าย/หมุน/ยืดชั้นล่าง ชั้นบนตามเอง
//   1 ชั้นล่าง = ชั้นบนได้ 1 ตัว · ซ้อนต่อบนชั้นบนไม่ได้ · ชั้นติดล้อ/อยู่ที่พัก เป็นชั้นล่างไม่ได้
// ============================================================

export type StackAlign = "center" | "front" | "back" | "left" | "right";
export const STACK_ALIGNS: { key: StackAlign; th: string; en: string }[] = [
  { key: "center", th: "กลาง", en: "Centre" },
  { key: "front", th: "ชิดหน้า", en: "Front" },
  { key: "back", th: "ชิดหลัง", en: "Back" },
  { key: "left", th: "ชิดซ้าย", en: "Left" },
  { key: "right", th: "ชิดขวา", en: "Right" },
];
export const isStackAlign = (v: unknown): v is StackAlign => STACK_ALIGNS.some((a) => a.key === v);
/** สูงรวม (พื้น→หลังคาชั้นบน) เกินนี้ = เตือนอาจชนเพดาน */
export const STACK_CEIL_WARN = 3;

type R = { id: string; floor_id: string; pos_x: number; pos_y: number; width: number; depth: number; parked?: boolean; wheels?: unknown; stack_on?: string | null; stack_align?: StackAlign | null };
const EPS = 1e-6;
const long = (r: { width: number; depth: number }) => Math.max(r.width, r.depth);
const short = (r: { width: number; depth: number }) => Math.min(r.width, r.depth);

/** ตัวนี้เป็นชั้นล่างได้ไหม (ไม่สนว่ามีชั้นบนแล้วหรือยัง) */
export const canBeBase = (b: R) => !b.stack_on && !b.parked && !b.wheels;

/** ชั้นบนของชั้นล่างนี้ (ถ้ามี) */
export const stackChild = <X extends R>(racks: X[], baseId: string, except?: string): X | undefined =>
  racks.find((r) => r.stack_on === baseId && r.id !== except);

/** ชั้นเล็กวางบนชั้นใหญ่ได้ไหม: ด้านยาว/ด้านสั้นไม่เกินชั้นล่าง · ชั้นล่างยังไม่มีชั้นบนตัวอื่น */
export function stackFits(base: R, child: R, racks: R[]): boolean {
  if (base.id === child.id || base.floor_id !== child.floor_id || !canBeBase(base) || child.parked || child.wheels) return false;
  if (racks.some((r) => r.stack_on === child.id)) return false;   // ตัวที่มีชั้นบนอยู่แล้ว ซ้อนไปบนตัวอื่นไม่ได้
  if (stackChild(racks, base.id, child.id)) return false;
  return long(child) <= long(base) + EPS && short(child) <= short(base) + EPS;
}

/** ตำแหน่ง/ขนาดของชั้นบน: หันด้านยาวตามชั้นล่าง แล้วชิดตาม align (ซ้าย/ขวา = ตามด้านยาว · หน้า/หลัง = ตามด้านลึก) */
export function stackPlace(base: Pick<R, "pos_x" | "pos_y" | "width" | "depth">, child: Pick<R, "width" | "depth">, align: StackAlign | null | undefined) {
  const along = base.width >= base.depth;
  const w = along ? long(child) : short(child), d = along ? short(child) : long(child);
  let x = base.pos_x + (base.width - w) / 2, y = base.pos_y + (base.depth - d) / 2;
  const a = align ?? "center";
  if (along) {
    if (a === "left") x = base.pos_x; else if (a === "right") x = base.pos_x + base.width - w;
    else if (a === "front") y = base.pos_y + base.depth - d; else if (a === "back") y = base.pos_y;
  } else {
    if (a === "left") y = base.pos_y; else if (a === "right") y = base.pos_y + base.depth - d;
    else if (a === "front") x = base.pos_x; else if (a === "back") x = base.pos_x + base.width - w;
  }
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { pos_x: r3(x), pos_y: r3(y), width: r3(w), depth: r3(d) };
}

/** ปรับชั้นบนทุกตัวให้ตามชั้นล่าง (เรียกหลังแก้ผังทุกครั้ง) · ชั้นล่างหาย/ไปที่พัก/ติดล้อ = ชั้นบนกลายเป็นชั้นวางบนพื้น */
export function followStacks<T extends { racks: X[] }, X extends R>(tree: T): T {
  if (!tree.racks.some((r) => r.stack_on)) return tree;
  const by = new Map(tree.racks.map((r) => [r.id, r]));
  let changed = false;
  const racks = tree.racks.map((r) => {
    if (!r.stack_on) return r;
    const b = by.get(r.stack_on);
    if (!b || b.floor_id !== r.floor_id || !canBeBase(b) || r.parked) { changed = true; return { ...r, stack_on: null, stack_align: null }; }
    const p = stackPlace(b, r, r.stack_align);
    if (Math.abs(p.pos_x - r.pos_x) < EPS && Math.abs(p.pos_y - r.pos_y) < EPS && Math.abs(p.width - r.width) < EPS && Math.abs(p.depth - r.depth) < EPS) return r;
    changed = true;
    return { ...r, ...p };
  });
  return changed ? { ...tree, racks } : tree;
}

/** ปล่อยชั้นวางที่มุมซ้ายบน (x, y): จุดกลางตกบนชั้นวางที่รับได้ = ชั้นล่างตัวนั้น */
export function stackBaseAt<X extends R>(child: X, x: number, y: number, racks: X[]): X | null {
  const cx = x + child.width / 2, cy = y + child.depth / 2;
  return racks.find((b) => b.floor_id === child.floor_id && cx >= b.pos_x && cx <= b.pos_x + b.width && cy >= b.pos_y && cy <= b.pos_y + b.depth && stackFits(b, child, racks)) ?? null;
}

/** รหัสแนะนำของชั้นบน: รหัสชั้นล่าง + "-TOP" (ซ้ำ = -TOP2, -TOP3 …) */
export function stackCode(baseCode: string, used: string[]): string {
  const set = new Set(used);
  for (let i = 1; i < 50; i++) { const c = `${baseCode}-TOP${i > 1 ? i : ""}`.slice(0, 16); if (!set.has(c)) return c; }
  return `${baseCode}-T`.slice(0, 16);
}

/** เตือนชนเพดาน/ไฟ (ข้อเสนอ 2.2): สูงรวมเกิน STACK_CEIL_WARN · ของติดเพดาน/โคมไฟที่อยู่เหนือชั้นบนและต่ำกว่าหลังคาชั้นบน */
export function stackClash(
  top: number,
  rect: { pos_x: number; pos_y: number; width: number; depth: number },
  overhead: { pos_x: number; pos_y: number; width: number; depth: number; elev: number; name: string }[],
): { top: number; tall: boolean; hits: string[] } {
  const over = (o: typeof overhead[number]) => o.pos_x < rect.pos_x + rect.width - EPS && o.pos_x + o.width > rect.pos_x + EPS && o.pos_y < rect.pos_y + rect.depth - EPS && o.pos_y + o.depth > rect.pos_y + EPS;
  const hits = overhead.filter((o) => over(o) && o.elev < top - EPS).map((o) => o.name);
  return { top: Math.round(top * 100) / 100, tall: top > STACK_CEIL_WARN + EPS, hits: [...new Set(hits)] };
}
