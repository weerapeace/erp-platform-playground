// ============================================================
// layer-tree — ตรรกะ "แผงชั้น" ของกลาง (pure เทสต์ได้ · ใช้คู่กับ components/layers-panel)
// เจ้าของขอ 2026-12-14: ลากสลับชั้นได้เสมอ · เลือกหลายชั้น · กลุ่มชั้น (พับ / ซ่อน-ล็อกทั้งกลุ่ม)
//
// ข้อมูลเข้า = ชิ้นบนผืนเรียงแบบที่วาด: ตัวแรก (index 0) = ล่างสุด · ตัวท้าย = บนสุด (หน้าสุด)
//   ชิ้นที่ groupId เดียวกัน = กลุ่มเดียวกัน (กลุ่มชั้นเดียว ไม่ซ้อนกลุ่ม — เจ้าของไม่เลือกข้อ "กลุ่มซ้อนกลุ่ม")
// แผงแสดงกลับด้าน: บนสุดอยู่บน · สมาชิกกลุ่มเรียงติดกันใต้หัวกลุ่ม (ข้อมูลเก่าที่สมาชิกไม่ติดกัน = แสดงรวมที่ตัวบนสุด)
// คำสั่งย้าย/จัดกลุ่ม คืน "แผน" (ลำดับใหม่ + กลุ่มใหม่ของแต่ละชิ้น) → หน้าเจ้าของบันทึกครั้งเดียว = ย้อนกลับได้ 1 ขั้น
// ใช้ลำดับที่เห็นในแผงเป็นหลักเสมอ · กลุ่มที่เหลือสมาชิกตัวเดียว = ยุบกลุ่มอัตโนมัติ
// ============================================================

import { clickSelect } from "@/lib/range-select";

export type LayerNode = { id: string; groupId?: string | null };

export type LayerRow =
  | { kind: "group"; key: string; groupId: string; ids: string[]; collapsed: boolean }
  | { kind: "item"; key: string; id: string; ids: string[]; groupId: string | null; inGroup: boolean };

export type DropWhere = "above" | "below" | "inside";
/** ที่วาง: แถว (ชิ้น = id · กลุ่ม = groupKey) + ตำแหน่ง · END = ล่างสุดนอกกลุ่ม */
export type LayerTarget = { key: string; where: DropWhere };
/** ผลของคำสั่ง: order = id เรียงล่าง→บน (แบบเดียวกับข้อมูลเข้า) · groupOf = กลุ่มใหม่ของทุกชิ้น (null = ไม่มีกลุ่ม) */
export type LayerPlan = { order: string[]; groupOf: Record<string, string | null> };
export type StepDir = "up" | "down" | "top" | "bottom";

export const LAYER_END = "__end__";
export const groupKey = (groupId: string) => `g:${groupId}`;
export const isGroupKey = (key: string) => key.startsWith("g:");
export const groupIdOfKey = (key: string) => (isGroupKey(key) ? key.slice(2) : null);

type D = { id: string; g: string | null };

/** ลำดับที่เห็นในแผง (บน→ล่าง) — สมาชิกกลุ่มติดกันเสมอ อยู่ตรงตำแหน่งสมาชิกตัวบนสุด */
export function displayList(nodes: readonly LayerNode[]): D[] {
  const top = [...nodes].reverse();
  const members = new Map<string, string[]>();
  for (const n of top) if (n.groupId) members.set(n.groupId, [...(members.get(n.groupId) ?? []), n.id]);
  const out: D[] = [];
  const done = new Set<string>();
  for (const n of top) {
    const g = n.groupId || null;
    if (!g) { out.push({ id: n.id, g: null }); continue; }
    if (done.has(g)) continue;
    done.add(g);
    for (const id of members.get(g)!) out.push({ id, g });
  }
  return out;
}

/** แถวที่วาดในแผง (บน→ล่าง) · กลุ่มที่พับ = มีแต่หัวกลุ่ม */
export function layerRows(nodes: readonly LayerNode[], collapsed: ReadonlySet<string> = new Set()): LayerRow[] {
  const disp = displayList(nodes);
  const rows: LayerRow[] = [];
  for (let i = 0; i < disp.length; i++) {
    const d = disp[i];
    if (!d.g) { rows.push({ kind: "item", key: d.id, id: d.id, ids: [d.id], groupId: null, inGroup: false }); continue; }
    if (i > 0 && disp[i - 1].g === d.g) continue;   // หัวกลุ่มวาดไปแล้วพร้อมสมาชิก
    const ids: string[] = [];
    for (let j = i; j < disp.length && disp[j].g === d.g; j++) ids.push(disp[j].id);
    const isCollapsed = collapsed.has(d.g);
    rows.push({ kind: "group", key: groupKey(d.g), groupId: d.g, ids, collapsed: isCollapsed });
    if (!isCollapsed) for (const id of ids) rows.push({ kind: "item", key: id, id, ids: [id], groupId: d.g, inGroup: true });
  }
  return rows;
}

/** แถวนี้ถูกเลือกทั้งแถวไหม (กลุ่ม = เลือกครบทุกสมาชิก) */
export const rowSelected = (row: LayerRow, sel: ReadonlySet<string>) => row.ids.length > 0 && row.ids.every((id) => sel.has(id));

/**
 * กดแถว → ชุดที่เลือกใหม่ (เก็บเป็น id ของชิ้นเสมอ · กดหัวกลุ่ม = เลือกทุกสมาชิก)
 *   กดเฉย ๆ = เลือกแถวนั้นแถวเดียว · toggle (Ctrl/⌘ หรือวงกลมติ๊ก) = เพิ่ม/เอาออก · shift = ทั้งช่วงจากแถวที่กดล่าสุด (กฎกลาง lib/range-select)
 */
export function pickLayers(rows: readonly LayerRow[], sel: ReadonlySet<string>, key: string, opts: { toggle?: boolean; shift?: boolean; anchor?: string | null } = {}): Set<string> {
  const row = rows.find((r) => r.key === key);
  if (!row) return new Set(sel);
  if (!opts.toggle && !opts.shift) return new Set(row.ids);
  const keys = rows.map((r) => r.key);
  const rowSel = new Set(rows.filter((r) => rowSelected(r, sel)).map((r) => r.key));
  const nextRows = clickSelect(keys, rowSel, key, { shift: !!opts.shift, anchor: opts.anchor ?? null });
  const next = new Set(sel);
  for (const r of rows) {
    const was = rowSel.has(r.key), now = nextRows.has(r.key);
    if (was === now) continue;
    for (const id of r.ids) { if (now) next.add(id); else next.delete(id); }
  }
  return next;
}

/** ปิดท้ายทุกคำสั่ง: ยุบกลุ่มที่เหลือตัวเดียว · ไม่เปลี่ยนอะไร = null */
function finish(nodes: readonly LayerNode[], disp: D[]): LayerPlan | null {
  const count = new Map<string, number>();
  for (const d of disp) if (d.g) count.set(d.g, (count.get(d.g) ?? 0) + 1);
  const groupOf: Record<string, string | null> = {};
  for (const d of disp) groupOf[d.id] = d.g && (count.get(d.g) ?? 0) >= 2 ? d.g : null;
  const order = disp.map((d) => d.id).reverse();
  const same = order.length === nodes.length
    && order.every((id, i) => nodes[i].id === id)
    && nodes.every((n) => (n.groupId || null) === groupOf[n.id]);
  return same ? null : { order, groupOf };
}

/** ตำแหน่งแทรกที่ไม่ผ่ากลางกลุ่มอื่น (ผ่ากลาง = ขยับไปไว้เหนือกลุ่มนั้น) */
function safeAt(rest: D[], at: number, joining: string | null): number {
  let i = at;
  while (i > 0 && i < rest.length && rest[i - 1].g && rest[i - 1].g === rest[i].g && rest[i].g !== joining) i--;
  return i;
}

/**
 * ลากวาง: ย้ายชิ้น moving (id) ไปที่ target
 *   วางบนหัวกลุ่ม "inside" = เข้ากลุ่ม (ไว้บนสุดของกลุ่ม) · "above"/"below" หัวกลุ่ม = เหนือ/ใต้ทั้งกลุ่ม (ไม่เข้ากลุ่ม)
 *   วางข้างชิ้นที่อยู่ในกลุ่ม = เข้ากลุ่มนั้น · วางข้างชิ้นนอกกลุ่ม = ออกจากกลุ่ม
 *   ลากทั้งกลุ่ม (ทุกสมาชิกอยู่ใน moving) ไปนอกกลุ่ม = กลุ่มเดิมยังอยู่ · ลากเข้ากลุ่มอื่น = รวมเข้ากลุ่มนั้น (ไม่ซ้อนกลุ่ม)
 */
export function planMove(nodes: readonly LayerNode[], moving: readonly string[], target: LayerTarget): LayerPlan | null {
  const disp = displayList(nodes);
  const mv = new Set(moving);
  const movingRows = disp.filter((d) => mv.has(d.id));
  if (!movingRows.length) return null;
  const rest = disp.filter((d) => !mv.has(d.id));
  const groupSize = new Map<string, number>();
  for (const d of disp) if (d.g) groupSize.set(d.g, (groupSize.get(d.g) ?? 0) + 1);
  const movingPerGroup = new Map<string, number>();
  for (const d of movingRows) if (d.g) movingPerGroup.set(d.g, (movingPerGroup.get(d.g) ?? 0) + 1);
  const wholeGroup = (g: string | null) => !!g && movingPerGroup.get(g) === groupSize.get(g);

  let at: number;
  let joinG: string | null;
  if (target.key === LAYER_END) { at = rest.length; joinG = null; }
  else if (isGroupKey(target.key)) {
    const g = target.key.slice(2);
    const idx = rest.flatMap((d, i) => (d.g === g ? [i] : []));
    if (!idx.length) return null;   // ลากกลุ่มลงบนตัวเอง
    if (target.where === "inside") { at = idx[0]; joinG = g; }
    else if (target.where === "above") { at = idx[0]; joinG = null; }
    else { at = idx[idx.length - 1] + 1; joinG = null; }
  } else {
    const i = rest.findIndex((d) => d.id === target.key);
    if (i < 0) return null;   // วางบนชิ้นที่กำลังลากอยู่เอง
    at = target.where === "above" ? i : i + 1;
    joinG = rest[i].g;
  }
  at = safeAt(rest, at, joinG);
  const placed = movingRows.map((d) => ({ id: d.id, g: joinG ?? (wholeGroup(d.g) ? d.g : null) }));
  return finish(nodes, [...rest.slice(0, at), ...placed, ...rest.slice(at)]);
}

/** จัดกลุ่ม: ชิ้นที่เลือก (≥ 2) รวมเป็นกลุ่มใหม่ ไว้ตรงตำแหน่งชิ้นบนสุดที่เลือก (สมาชิกกลุ่มเดิมที่ถูกเลือก = ย้ายมากลุ่มใหม่) */
export function planGroup(nodes: readonly LayerNode[], ids: readonly string[], newGroupId: string): LayerPlan | null {
  const disp = displayList(nodes);
  const sel = new Set(ids);
  const moving = disp.filter((d) => sel.has(d.id));
  if (moving.length < 2) return null;
  const topIdx = disp.findIndex((d) => sel.has(d.id));
  const rest = disp.filter((d) => !sel.has(d.id));
  const at = safeAt(rest, disp.slice(0, topIdx).filter((d) => !sel.has(d.id)).length, null);
  return finish(nodes, [...rest.slice(0, at), ...moving.map((d) => ({ id: d.id, g: newGroupId })), ...rest.slice(at)]);
}

/** แยกกลุ่ม: กลุ่มที่มีชิ้นที่เลือกอยู่ = ยุบทั้งกลุ่ม (ลำดับเดิม) */
export function planUngroup(nodes: readonly LayerNode[], ids: readonly string[]): LayerPlan | null {
  const sel = new Set(ids);
  const groups = new Set(nodes.filter((n) => sel.has(n.id) && n.groupId).map((n) => n.groupId!));
  if (!groups.size) return null;
  return finish(nodes, displayList(nodes).map((d) => ({ id: d.id, g: d.g && groups.has(d.g) ? null : d.g })));
}

/**
 * ปุ่ม ▲▼ / เมนู บนสุด-ล่างสุด ของแถว (key = id ชิ้น หรือ groupKey)
 *   หัวกลุ่ม = ย้ายทั้งกลุ่มข้ามบล็อกข้างเคียง · ชิ้นนอกกลุ่ม = ข้ามกลุ่มข้างเคียงทั้งก้อน (ไม่เข้ากลุ่มโดยไม่ตั้งใจ)
 *   ชิ้นในกลุ่ม = เลื่อนในกลุ่ม · สุดขอบกลุ่มแล้วกด ▲/▼ อีก = ออกนอกกลุ่ม · บนสุด/ล่างสุด = ในกลุ่มของมัน
 */
export function planStep(nodes: readonly LayerNode[], key: string, dir: StepDir): LayerPlan | null {
  const disp = displayList(nodes);
  // บล็อกบน→ล่าง: กลุ่ม = 1 บล็อก · ชิ้นเดี่ยว = 1 บล็อก
  const blocks: D[][] = [];
  for (const d of disp) {
    const last = blocks[blocks.length - 1];
    if (d.g && last && last[0].g === d.g) last.push(d); else blocks.push([d]);
  }
  const flat = (bs: D[][]) => finish(nodes, bs.flat());
  const moveBlock = (b: number) => {
    const to = dir === "up" ? b - 1 : dir === "down" ? b + 1 : dir === "top" ? 0 : blocks.length - 1;
    if (to < 0 || to >= blocks.length || to === b) return null;
    const bs = [...blocks];
    const [blk] = bs.splice(b, 1);
    bs.splice(to, 0, blk);
    return flat(bs);
  };
  const g = groupIdOfKey(key);
  if (g) {
    const b = blocks.findIndex((blk) => blk[0].g === g);
    return b < 0 ? null : moveBlock(b);
  }
  const b = blocks.findIndex((blk) => blk.some((d) => d.id === key));
  if (b < 0) return null;
  const blk = blocks[b];
  if (!blk[0].g) return moveBlock(b);
  const m = blk.findIndex((d) => d.id === key);
  const members = [...blk];
  const [me] = members.splice(m, 1);
  const bs = [...blocks];
  if (dir === "top" || dir === "bottom") {
    if ((dir === "top" && m === 0) || (dir === "bottom" && m === blk.length - 1)) return null;
    members.splice(dir === "top" ? 0 : members.length, 0, me);
    bs[b] = members;
  } else if (dir === "up" && m === 0) { bs.splice(b, 1, [{ id: me.id, g: null }], members); }
  else if (dir === "down" && m === blk.length - 1) { bs.splice(b, 1, members, [{ id: me.id, g: null }]); }
  else { members.splice(dir === "up" ? m - 1 : m + 1, 0, me); bs[b] = members; }
  return flat(bs);
}

/** เอาแผนไปใช้กับข้อมูลจริงของหน้า (เรียงตาม order + เปลี่ยนกลุ่มตัวที่เปลี่ยน) */
export function applyLayerPlan<T>(items: readonly T[], idOf: (item: T) => string, groupOf: (item: T) => string | null | undefined, plan: LayerPlan, setGroup: (item: T, groupId: string | null) => T): T[] {
  const byId = new Map(items.map((it) => [idOf(it), it] as const));
  const out: T[] = [];
  const used = new Set<string>();
  for (const id of plan.order) {
    const it = byId.get(id);
    if (!it || used.has(id)) continue;
    used.add(id);
    const g = id in plan.groupOf ? plan.groupOf[id] : (groupOf(it) || null);
    out.push((groupOf(it) || null) === g ? it : setGroup(it, g));
  }
  for (const it of items) if (!used.has(idOf(it))) out.push(it);   // กันข้อมูลหาย (ไม่ควรเกิด)
  return out;
}

/** ปุ่มลัดของแผงชั้น (เจ้าของเลือกข้อ 4): Ctrl/⌘+G จัดกลุ่ม · Ctrl/⌘+Shift+G แยกกลุ่ม — key = shortcutKey(e) (แป้นไทยก็ได้) */
export function layerHotkey(e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey?: boolean }, key: string): "group" | "ungroup" | "clip" | null {
  if (!(e.ctrlKey || e.metaKey) || key !== "g") return null;
  if (e.altKey) return e.shiftKey ? null : "clip";   // Ctrl+Alt+G = ตัดตามชั้นล่าง (แบบ Photoshop · แผงที่เปิด clipLayers)
  return e.shiftKey ? "ungroup" : "group";
}

/** id กลุ่มใหม่ (สั้น · ไม่ชนกัน) */
export function newLayerGroupId(): string {
  return `g${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
}
