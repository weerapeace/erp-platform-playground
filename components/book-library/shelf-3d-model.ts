/**
 * ห้องหนังสือ → แบบจำลองให้เครื่องวาด 3D ของกลาง (components/warehouse-3d · ตัวเดียวกับคลัง 3D) — pure ไม่มี three
 *
 * วาด: พื้นห้อง · ตู้หนังสือเปิดหน้า (ข้าง/หลัง/หลังคา/แผ่นชั้น) + สันหนังสือเรียงในแต่ละชั้น (สีตามชุด)
 *      กล่อง (วางพื้น หรือบนชั้นของตู้) · ป้ายลอยเหนือตู้/กล่อง = ชื่อ + ชุดที่อยู่ข้างใน
 *      รอบ 2 (2026-12-06): ผนัง · ประตู · หน้าต่าง · เฟอร์นิเจอร์ (เตียง โต๊ะ โซฟา …) ไว้กะตำแหน่ง
 * รหัสที่กดได้ (pick): c:<ตู้> · c:<ตู้>:<ชั้น> · x:<กล่อง> · p:<ผนัง/ประตู/หน้าต่าง/เฟอร์นิเจอร์>  ·  ลากย้าย (โหมดจัดผัง) dragId = id
 * รอบ 3: ป้ายชื่อโชว์เฉพาะชิ้นที่เลือก/ที่ค้นเจอ (labels "focus") · ปุ่มเปิดทั้งหมด = labels "all"
 *        กล่องซ้อนบนกล่อง / บนหลังตู้ (ตำแหน่งจาก boxWorld) · ลากใบล่าง = ทั้งกองตาม (draggable.carry)
 * ป้ายส้ม (hits) = ที่ที่มีเรื่องที่ค้น (ข้อเสนอ 1) · handles = จุดจับยืด/หด/หมุน (เครื่องมือ "ปรับขนาด") · multi = เลือกหลายชิ้น
 */
import type { StageBox, StageHandles, StageLabel, StageModel, StagePlate } from "@/components/warehouse-3d/engine";
import { BOX_COLOR, CASE_COLOR, FURNITURE, WINDOW_SILL, booksAt, boxWorld, footprint, furnStyle, isPart, seriesOf, seriesTone, stackAbove, type BookPlace, type ShelfBook } from "@/lib/book-places";

/** ป้ายลอยที่รู้ว่าเป็นของชิ้นไหน (ไว้กรองตอนโหมด focus) */
type OwnedLabel = StageLabel & { owner: string };

const T = 0.02;        // ความหนาไม้
const BASE = 0.06;     // ฐานตู้
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16), f = (c: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("")}`;
};

export type ShelfSel = { kind: "case"; id: string; level: number } | { kind: "box"; id: string } | { kind: "part"; id: string } | null;

export function caseLevelH(p: BookPlace) { return (p.height - BASE - T) / Math.max(1, p.levels); }

/** ตัวช่วยวางกล่องย่อยในพิกัดของชิ้น (หมุนตาม rot ของชิ้น) */
function adder(p: BookPlace, out: StageBox[], base: Partial<StageBox>) {
  const W = p.width, D = p.depth;
  return (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra: Partial<StageBox> = {}) => {
    let x = lx, y = ly, w = lw, d = ld;
    if (p.rot === 1) { x = D - (ly + ld); y = lx; w = ld; d = lw; }
    else if (p.rot === 2) { x = W - (lx + lw); y = D - (ly + ld); }
    else if (p.rot === 3) { x = ly; y = W - (lx + lw); w = ld; d = lw; }
    out.push({ x: p.pos_x + x, y: p.pos_y + y, z: lz, w: Math.max(w, 0.005), d: Math.max(d, 0.005), h: Math.max(lh, 0.005), color, edges: false, ...base, ...extra });
  };
}

export function roomModel(room: BookPlace, places: BookPlace[], books: ShelfBook[], o: {
  editable: boolean; sel: ShelfSel; hits: Set<string>; multi?: string[]; handles?: boolean; boxSelect?: boolean;
  /** focus (ค่าเริ่ม · เจ้าของเลือกแบบ A) = ป้ายเฉพาะชิ้นที่เลือก/ค้นเจอ · all = ทุกชิ้น */
  labels?: "focus" | "all";
}): StageModel {
  const boxes: StageBox[] = [], plates: StagePlate[] = [], labels: OwnedLabel[] = [];
  const inRoom = places.filter((p) => p.is_active && p.parent_id === room.id && p.kind !== "room" && p.kind !== "box");
  const world = boxWorld(places);
  const act = places.filter((p) => p.is_active);
  // กล่องที่อยู่ในห้องนี้และลากได้: วางพื้น / บนกล่อง / บนหลังตู้ (ไล่ขึ้นไปถึงห้องนี้)
  const byId = new Map(act.map((p) => [p.id, p]));
  const inThisRoom = (p: BookPlace) => { let q: BookPlace | undefined = p; for (let i = 0; q && i < 12; i++) { if (q.id === room.id) return true; q = q.parent_id ? byId.get(q.parent_id) : undefined; } return false; };
  const floatBoxes = act.filter((p) => p.kind === "box" && world.has(p.id) && inThisRoom(p));
  plates.push({ x: 0, y: 0, z: 0, w: room.width, d: room.depth, color: "#E8E5DC", grid: true });
  // ผนังเตี้ยด้านหลัง/ซ้าย ให้รู้ขอบห้อง (ห้องที่วาดผนังเองแล้วก็ยังมี — บางมาก ไม่บัง)
  boxes.push({ x: -0.06, y: -0.06, z: 0, w: room.width + 0.12, d: 0.06, h: 0.5, color: "#F1EFE8", edges: true, fade: "n" });
  boxes.push({ x: -0.06, y: 0, z: 0, w: 0.06, d: room.depth, h: 0.5, color: "#F1EFE8", edges: true, fade: "w" });

  const draggables: StageModel["draggables"] = [];
  let handles: StageHandles | null = null;
  const single = !o.multi || o.multi.length < 2;
  for (const p of inRoom) {
    const { w, d } = footprint(p);
    const sel = (o.sel?.id === p.id) || !!o.multi?.includes(p.id);
    const hit = o.hits.has(p.id);
    if (p.kind === "case") drawCase(p, books, places, boxes, labels, o, sel, hit);
    else if (p.kind === "furniture") drawFurniture(p, boxes, labels, sel);
    else drawPart(p, boxes, sel);
    // ตู้: กล่องบนหลังตู้ (+ กองที่ซ้อนบนนั้น) ลากตามไปด้วย
    const carry = p.kind === "case" ? floatBoxes.filter((b) => b.parent_id === p.id).flatMap((b) => [b.id, ...stackAbove(b.id, act)]) : [];
    if (o.editable) draggables.push({ id: p.id, x: p.pos_x, y: p.pos_y, w, d, z: p.kind === "window" ? WINDOW_SILL + p.height : p.height, carry });
    if (o.editable && o.handles && single && o.sel?.id === p.id) {
      handles = { id: p.id, x: p.pos_x, y: p.pos_y, w, d, z: p.kind === "window" ? WINDOW_SILL : 0, h: p.height, edges: isPart(p.kind) ? (p.rot % 2 ? ["n", "s"] : ["e", "w"]) : ["n", "s", "e", "w"], rotate: true, min: 0.1 };
    }
  }
  for (const b of floatBoxes) {
    const r = world.get(b.id)!;
    const sel = (o.sel?.id === b.id) || !!o.multi?.includes(b.id);
    drawBox(b, r.x, r.y, r.z, r.w, r.d, b.height, books, boxes, labels, sel, o.hits.has(b.id), true);
    if (o.editable) draggables.push({ id: b.id, x: r.x, y: r.y, w: r.w, d: r.d, z: r.z + b.height, carry: stackAbove(b.id, act) });
    if (o.editable && o.handles && single && o.sel?.id === b.id && b.parent_id === room.id) handles = { id: b.id, x: r.x, y: r.y, w: r.w, d: r.d, z: 0, h: b.height, edges: ["n", "s", "e", "w"], rotate: true, min: 0.1 };
  }
  // ป้าย: โหมด focus = เฉพาะที่เลือก/ค้นเจอ (ป้ายไม่บังกัน · เจ้าของขอ 2026-12-06)
  const focus = new Set<string>([...(o.sel ? [o.sel.id] : []), ...(o.multi ?? []), ...o.hits]);
  const shown = (o.labels ?? "focus") === "all" ? labels : labels.filter((l) => focus.has(l.owner));
  return {
    viewKey: `room:${room.id}`, area: { w: room.width, d: room.depth, h: room.height },
    boxes, plates, labels: shown.map(({ owner: _o, ...l }) => l), draggables, editable: o.editable, snap: 0.05, boxSelect: !!o.boxSelect, handles,
    group: o.multi && o.multi.length > 1 ? o.multi : undefined,
  };
}

function drawCase(p: BookPlace, books: ShelfBook[], places: BookPlace[], out: StageBox[], labels: OwnedLabel[], o: { sel: ShelfSel; hits: Set<string> }, sel: boolean, hit: boolean) {
  const W = p.width, D = p.depth, H = p.height, c = p.color || CASE_COLOR, lvH = caseLevelH(p);
  const pick = `c:${p.id}`;
  const add = adder(p, out, { pick, dragId: p.id });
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
  for (const bx of places.filter((q) => q.is_active && q.kind === "box" && q.parent_id === p.id && q.parent_level !== 0)) {
    const lv = Math.min(p.levels, Math.max(1, bx.parent_level ?? p.levels));
    const z0 = BASE + lvH * (lv - 1) + 0.02, bw = Math.min(bx.width, innerW * 0.45), bd = Math.min(bx.depth, D - T * 2), bh = Math.min(bx.height, lvH - 0.04);
    const slot = places.filter((q) => q.is_active && q.kind === "box" && q.parent_id === p.id && q.parent_level !== 0 && Math.min(p.levels, Math.max(1, q.parent_level ?? p.levels)) === lv).findIndex((q) => q.id === bx.id);
    const lx = W - T - bw - 0.01 - slot * (bw + 0.01);
    // พิกัดหมุนตามตู้ · กล่องในช่องชั้นลากเองไม่ได้ (ย้ายผ่านแผง "ย้ายไป") — ลากตู้ = ตามไปด้วย
    add(lx, T + 0.005, z0, bw, bd, bh, bx.color || BOX_COLOR, { pick: `x:${bx.id}`, edges: true, outline: o.sel?.id === bx.id ? "sel" : o.hits.has(bx.id) ? "hit" : null });
    labels.push({ owner: bx.id, text: `กล่อง ${bx.name}`, x: p.pos_x + footprint(p).w / 2, y: p.pos_y + footprint(p).d / 2, z: z0 + bh + 0.05, size: 0.7 });
  }
  const ser = seriesOf(books.filter((b) => b.place_id === p.id));
  labels.push({ owner: p.id, text: `ตู้ ${p.name}`, x: p.pos_x + footprint(p).w / 2, y: p.pos_y + footprint(p).d / 2, z: H + 0.32, size: 1, bg: hit ? "#FAC775" : "#FFFFFF" });
  if (ser.length) labels.push({ owner: p.id, text: ser.slice(0, 2).map((s) => s.name).join(" · ") + (ser.length > 2 ? ` +${ser.length - 2}` : ""), x: p.pos_x + footprint(p).w / 2, y: p.pos_y + footprint(p).d / 2, z: H + 0.14, size: 0.8, color: "#5F5E5A" });
}

function drawBox(p: BookPlace, x: number, y: number, z: number, w: number, d: number, h: number, books: ShelfBook[], out: StageBox[], labels: OwnedLabel[], sel: boolean, hit: boolean, drag: boolean) {
  const c = p.color || BOX_COLOR;
  out.push({ x, y, z, w, d, h, color: c, edges: true, pick: `x:${p.id}`, dragId: drag ? p.id : undefined, outline: sel ? "sel" : hit ? "hit" : null });
  // เทปปิดกล่อง
  out.push({ x: x + w / 2 - 0.03, y, z: z + h, w: 0.06, d, h: 0.004, color: shade(c, -0.25), edges: false, pick: `x:${p.id}`, dragId: drag ? p.id : undefined });
  const n = books.filter((b) => b.place_id === p.id).length;
  labels.push({ owner: p.id, text: `กล่อง ${p.name}${n ? ` · ${n} เล่ม` : " · ว่าง"}`, x: x + w / 2, y: y + d / 2, z: z + h + 0.18, size: 0.85, bg: hit ? "#FAC775" : "#FFFFFF" });
}

/** ผนัง / ประตู / หน้าต่าง (ความยาวตาม width · หนาตาม depth) */
function drawPart(p: BookPlace, out: StageBox[], sel: boolean) {
  const add = adder(p, out, { pick: `p:${p.id}`, dragId: p.id });
  const W = p.width, D = p.depth, H = p.height, ol = sel ? "sel" as const : null;
  if (p.kind === "wall") { add(0, 0, 0, W, D, H, p.color || "#E9E6DF", { edges: true, outline: ol }); return; }
  if (p.kind === "door") {
    const c = p.color || "#A87C4F";
    add(0, 0, 0, 0.05, D, H, shade(c, -0.25), { edges: true }); add(W - 0.05, 0, 0, 0.05, D, H, shade(c, -0.25), { edges: true });
    add(0, 0, H - 0.05, W, D, 0.05, shade(c, -0.25), { edges: true });
    add(0.05, D * 0.3, 0, W - 0.1, D * 0.4, H - 0.05, c, { edges: true, outline: ol });
    add(W - 0.18, D * 0.3 - 0.03, H * 0.48, 0.08, D * 0.4 + 0.06, 0.03, "#D3D1C7");   // ลูกบิด
    return;
  }
  const c = p.color || "#5F5E5A", z0 = WINDOW_SILL;
  add(0, 0, z0, W, D, 0.05, c, { edges: true }); add(0, 0, z0 + H - 0.05, W, D, 0.05, c, { edges: true });
  add(0, 0, z0, 0.05, D, H, c, { edges: true }); add(W - 0.05, 0, z0, 0.05, D, H, c, { edges: true });
  add(W / 2 - 0.02, D * 0.4, z0, 0.04, D * 0.2, H, c);
  add(0.05, D * 0.45, z0 + 0.05, W - 0.1, D * 0.1, H - 0.1, "#B5D4F4", { opacity: 0.45, outline: ol });
}

/** เฟอร์นิเจอร์ไว้กะตำแหน่ง (รูปทรงง่าย ๆ ตามแบบ) */
function drawFurniture(p: BookPlace, out: StageBox[], labels: OwnedLabel[], sel: boolean) {
  const st = furnStyle(p.style), c = p.color || FURNITURE[st].color;
  const add = adder(p, out, { pick: `p:${p.id}`, dragId: p.id });
  const W = p.width, D = p.depth, H = p.height, ol = sel ? "sel" as const : null;
  const legs = (top: number, col: string) => { const l = 0.05; for (const [x, y] of [[0, 0], [W - l, 0], [0, D - l], [W - l, D - l]]) add(x, y, 0, l, l, top, col); };
  if (st === "bed") {
    add(0, 0, 0, W, D, H * 0.55, shade(c, -0.2), { edges: true });
    add(0.03, 0.12, H * 0.55, W - 0.06, D - 0.15, H * 0.45, "#FFFFFF", { edges: true, outline: ol });
    add(0, 0, 0, W, 0.08, Math.max(H + 0.45, 0.9), shade(c, -0.35), { edges: true });
    add(W * 0.1, 0.16, H, W * 0.8, 0.35, 0.1, "#F1EFE8");
  } else if (st === "desk" || st === "table") {
    add(0, 0, H - 0.04, W, D, 0.04, c, { edges: true, outline: ol }); legs(H - 0.04, shade(c, -0.3));
  } else if (st === "chair") {
    add(0, 0, 0.42, W, D, 0.05, c, { edges: true, outline: ol }); legs(0.42, shade(c, -0.3)); add(0, 0, 0.47, W, 0.05, Math.max(0.1, H - 0.47), c, { edges: true });
  } else if (st === "sofa") {
    add(0, 0, 0, W, D, 0.42, c, { edges: true, outline: ol }); add(0, 0, 0.42, W, 0.22, Math.max(0.1, H - 0.42), shade(c, -0.15), { edges: true });
    add(0, 0, 0.42, 0.16, D, 0.2, shade(c, -0.1), { edges: true }); add(W - 0.16, 0, 0.42, 0.16, D, 0.2, shade(c, -0.1), { edges: true });
  } else if (st === "tv") {
    add(0, 0, 0, W, D, H, shade(c, 0.3), { edges: true, outline: ol }); add(W * 0.1, D * 0.4, H, W * 0.8, 0.05, W * 0.45, "#2C2C2A", { edges: true });
  } else {
    add(0, 0, 0, W, D, H, c, { edges: true, outline: ol });
    if (st === "cabinet") add(W / 2 - 0.005, D - 0.002, 0.05, 0.01, 0.004, H - 0.1, shade(c, -0.4));
  }
  const f = footprint(p);
  labels.push({ owner: p.id, text: p.name || FURNITURE[st].label, x: p.pos_x + f.w / 2, y: p.pos_y + f.d / 2, z: Math.max(H, st === "bed" ? 0.95 : 0) + 0.12, size: 0.7, color: "#5F5E5A" });
}
