/**
 * ห้องหนังสือ → แบบจำลองให้เครื่องวาด 3D ของกลาง (components/warehouse-3d · ตัวเดียวกับคลัง 3D) — pure ไม่มี three
 *
 * วาด: พื้นห้อง · ตู้หนังสือเปิดหน้า (ข้าง/หลัง/หลังคา/แผ่นชั้น) + สันหนังสือเรียงในแต่ละชั้น (สีตามชุด)
 *      กล่อง (วางพื้น หรือบนชั้นของตู้) · ป้ายลอยเหนือตู้/กล่อง = ชื่อ + ชุดที่อยู่ข้างใน
 * รหัสที่กดได้ (pick): c:<ตู้> · c:<ตู้>:<ชั้น> · x:<กล่อง>  ·  ลากย้าย (โหมดจัดผัง) dragId = id ของตู้/กล่อง
 * ป้ายส้ม (hits) = ที่ที่มีเรื่องที่ค้น (ข้อเสนอ 1)
 */
import type { StageBox, StageLabel, StageModel, StagePlate } from "@/components/warehouse-3d/engine";
import { BOX_COLOR, CASE_COLOR, booksAt, footprint, seriesOf, seriesTone, type BookPlace, type ShelfBook } from "@/lib/book-places";

const T = 0.02;        // ความหนาไม้
const BASE = 0.06;     // ฐานตู้
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), f = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("")}`;
};

export type ShelfSel = { kind: "case"; id: string; level: number } | { kind: "box"; id: string } | null;

export function caseLevelH(p: BookPlace) { return (p.height - BASE - T) / Math.max(1, p.levels); }

export function roomModel(room: BookPlace, places: BookPlace[], books: ShelfBook[], o: {
  editable: boolean; sel: ShelfSel; hits: Set<string>; multi?: string[];
}): StageModel {
  const boxes: StageBox[] = [], plates: StagePlate[] = [], labels: StageLabel[] = [];
  const inRoom = places.filter((p) => p.is_active && p.parent_id === room.id && p.kind !== "room");
  plates.push({ x: 0, y: 0, z: 0, w: room.width, d: room.depth, color: "#E8E5DC", grid: true });
  // ผนังเตี้ยด้านหลัง/ซ้าย ให้รู้ขอบห้อง
  boxes.push({ x: -0.06, y: -0.06, z: 0, w: room.width + 0.12, d: 0.06, h: 0.5, color: "#F1EFE8", edges: true, fade: "n" });
  boxes.push({ x: -0.06, y: 0, z: 0, w: 0.06, d: room.depth, h: 0.5, color: "#F1EFE8", edges: true, fade: "w" });

  const draggables: StageModel["draggables"] = [];
  for (const p of inRoom) {
    const { w, d } = footprint(p);
    const sel = (o.sel?.id === p.id) || !!o.multi?.includes(p.id);
    const hit = o.hits.has(p.id);
    if (p.kind === "case") drawCase(p, books, places, boxes, labels, o, sel, hit);
    else drawBox(p, p.pos_x, p.pos_y, 0, w, d, p.height, books, boxes, labels, sel, hit, true);
    if (o.editable) draggables.push({ id: p.id, x: p.pos_x, y: p.pos_y, w, d, z: p.kind === "case" ? p.height : p.height });
  }
  return {
    viewKey: `room:${room.id}`, area: { w: room.width, d: room.depth, h: room.height },
    boxes, plates, labels, draggables, editable: o.editable, snap: 0.1, boxSelect: false,
    group: o.multi && o.multi.length > 1 ? o.multi : undefined,
  };
}

function drawCase(p: BookPlace, books: ShelfBook[], places: BookPlace[], out: StageBox[], labels: StageLabel[], o: { sel: ShelfSel; hits: Set<string> }, sel: boolean, hit: boolean) {
  const W = p.width, D = p.depth, H = p.height, c = p.color || CASE_COLOR, lvH = caseLevelH(p);
  const pick = `c:${p.id}`;
  const add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra: Partial<StageBox> = {}) => {
    let x = lx, y = ly, w = lw, d = ld;
    if (p.rot === 1) { x = D - (ly + ld); y = lx; w = ld; d = lw; }
    else if (p.rot === 2) { x = W - (lx + lw); y = D - (ly + ld); }
    else if (p.rot === 3) { x = ly; y = W - (lx + lw); w = ld; d = lw; }
    out.push({ x: p.pos_x + x, y: p.pos_y + y, z: lz, w: Math.max(w, 0.005), d: Math.max(d, 0.005), h: Math.max(lh, 0.005), color, edges: false, pick, dragId: p.id, ...extra });
  };
  // โครงตู้
  add(0, 0, 0, W, T, H, shade(c, -0.1));
  add(0, 0, 0, T, D, H, c, { edges: true }); add(W - T, 0, 0, T, D, H, c, { edges: true });
  add(0, 0, H - T, W, D, T, c, { edges: true, outline: sel ? "sel" : hit ? "hit" : null }); add(0, 0, 0, W, D, BASE, shade(c, -0.3));
  for (let j = 1; j < p.levels; j++) add(T, T, BASE + lvH * j, W - T * 2, D - T * 2, 0.018, shade(c, 0.1), { edges: true });
  const innerW = W - T * 2;
  for (let lv = 1; lv <= p.levels; lv++) {
    const z0 = BASE + lvH * (lv - 1) + (lv > 1 ? 0.018 : 0);
    const list = booksAt(books, p.id, lv);
    const isSel = o.sel?.kind === "case" && o.sel.id === p.id && o.sel.level === lv;
    const lvHit = list.some((b) => o.hits.has(`b:${b.id}`));
    // ช่องกดได้ (มองไม่เห็น) — ทั้งชั้น
    add(T, T, z0, innerW, D - T * 2, lvH - 0.02, isSel ? "#185FA5" : "#BA7517", { opacity: isSel ? 0.18 : lvHit ? 0.22 : 0, pick: `${pick}:${lv}`, outline: isSel ? "sel" : lvHit ? "hit" : null });
    // สันหนังสือเรียงจากซ้าย (หนาเฉลี่ย 1.6 ซม. · เกินความกว้างชั้น = บีบให้พอดี)
    const n = list.length; if (!n) continue;
    const bw = Math.min(0.018, (innerW - 0.01) / n), bh = Math.min(lvH - 0.04, 0.19), bd = Math.min(D - T * 2 - 0.02, 0.13);
    list.forEach((b, i) => add(T + 0.005 + i * bw, D - T - bd - 0.01, z0, bw * 0.92, bd, bh * (0.92 + ((i * 7) % 5) * 0.02), seriesTone(b.series || b.title), { pick: `${pick}:${lv}`, opacity: o.hits.size && !o.hits.has(`b:${b.id}`) ? 0.45 : 1 }));
  }
  // กล่องที่วางบนชั้นของตู้นี้
  for (const bx of places.filter((q) => q.is_active && q.kind === "box" && q.parent_id === p.id)) {
    const lv = Math.min(p.levels, Math.max(1, bx.parent_level ?? p.levels));
    const z0 = BASE + lvH * (lv - 1) + 0.02, bw = Math.min(bx.width, innerW * 0.45), bd = Math.min(bx.depth, D - T * 2), bh = Math.min(bx.height, lvH - 0.04);
    const slot = places.filter((q) => q.is_active && q.kind === "box" && q.parent_id === p.id && (q.parent_level ?? p.levels) === lv).findIndex((q) => q.id === bx.id);
    const lx = W - T - bw - 0.01 - slot * (bw + 0.01);
    // พิกัดหมุนตามตู้ · กล่องบนชั้นลากไม่ได้ (ย้ายผ่านแผง "ย้ายไป")
    add(lx, T + 0.005, z0, bw, bd, bh, bx.color || BOX_COLOR, { pick: `x:${bx.id}`, dragId: undefined, edges: true, outline: o.sel?.id === bx.id ? "sel" : o.hits.has(bx.id) ? "hit" : null });
    labels.push({ text: `กล่อง ${bx.name}`, x: p.pos_x + footprint(p).w / 2, y: p.pos_y + footprint(p).d / 2, z: z0 + bh + 0.05, size: 0.7 });
  }
  const ser = seriesOf(books.filter((b) => b.place_id === p.id));
  labels.push({ text: `ตู้ ${p.name}`, x: p.pos_x + footprint(p).w / 2, y: p.pos_y + footprint(p).d / 2, z: H + 0.32, size: 1, bg: hit ? "#FAC775" : "#FFFFFF" });
  if (ser.length) labels.push({ text: ser.slice(0, 2).map((s) => s.name).join(" · ") + (ser.length > 2 ? ` +${ser.length - 2}` : ""), x: p.pos_x + footprint(p).w / 2, y: p.pos_y + footprint(p).d / 2, z: H + 0.14, size: 0.8, color: "#5F5E5A" });
}

function drawBox(p: BookPlace, x: number, y: number, z: number, w: number, d: number, h: number, books: ShelfBook[], out: StageBox[], labels: StageLabel[], sel: boolean, hit: boolean, drag: boolean) {
  const c = p.color || BOX_COLOR;
  out.push({ x, y, z, w, d, h, color: c, edges: true, pick: `x:${p.id}`, dragId: drag ? p.id : undefined, outline: sel ? "sel" : hit ? "hit" : null });
  // เทปปิดกล่อง
  out.push({ x: x + w / 2 - 0.03, y, z: z + h, w: 0.06, d, h: 0.004, color: shade(c, -0.25), edges: false, pick: `x:${p.id}`, dragId: drag ? p.id : undefined });
  const n = books.filter((b) => b.place_id === p.id).length;
  labels.push({ text: `กล่อง ${p.name}${n ? ` · ${n} เล่ม` : " · ว่าง"}`, x: x + w / 2, y: y + d / 2, z: z + h + 0.18, size: 0.85, bg: hit ? "#FAC775" : "#FFFFFF" });
}
