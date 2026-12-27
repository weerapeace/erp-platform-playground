/**
 * 🔁 เปลี่ยนสินค้าในออเดอร์ร้านออนไลน์ — กติกาล้วน (เจ้าของเลือกแบบ A 2026-12-25 · docs/order-swap.md)
 *
 * ไม่มีตารางของตัวเอง อ่านจากที่ทีมกรอกอยู่แล้ว (กรอกที่เดียว ขึ้นทุกหน้า):
 *   ก่อนส่ง = คำสั่งพิเศษ "เปลี่ยนสินค้า" (order_instructions.command_details) → ส่งตัวใหม่แทนตัวเดิม ตัวเดิมไม่ออกจากคลัง
 *   หลังส่ง = งานซ่อม/งานคืนที่มี replacement_sku → ตัวเดิมออกไปแล้ว (ไม่แก้ย้อนหลัง) + ตัวใหม่ออกอีก 1 ครั้งตอนส่งรอบใหม่
 * รายการที่ร้านส่งมา (platform_order_items) ไม่ถูกแก้เลย → ซิงก์จากร้านทับไม่ได้
 * ข้อมูลไม่ตรงกัน / ไม่รู้ว่าแทนบรรทัดไหน = ไม่เดา ไม่ตัดสต๊อก รอคนแก้
 */
export const SWAP_COMMANDS = ["เปลี่ยนสินค้า", "เปลี่ยนรุ่น", "เปลี่ยนสี"] as const;
export const SWAP_COMMAND = SWAP_COMMANDS[0];
/** หัวข้อ + วิธีแก้ของงานซ่อมที่เปิดจากการ์ดในออเดอร์ (ตัวเลือกเดิมในหน้าซ่อม-คืน) */
export const SWAP_CASE_TOPIC = "เปลี่ยนรุ่นสินค้า";

export type SwapPhase = "before" | "after";
export type SwapSource = "instruction" | "repair" | "return";
export type SwapItem = { id: string; sku_id: string | null; /** รหัสที่ร้านส่งมา */ shop_code: string | null; /** รหัส SKU ในระบบ */ sku_code: string | null; qty: number };
export type SwapRecord = {
  source: SwapSource; id: string; phase: SwapPhase;
  to_id: string | null; to_code: string;
  item_id: string | null; hint: string | null; qty: number | null;
  reason: string | null; by: string | null; at: string | null;
  /** แก้ใน ZORT/BigSeller แล้ว */ ext_done: boolean;
  /** ส่งตัวใหม่ออกไปแล้ว (เฉพาะหลังส่ง) */ shipped_at: string | null;
  /** ของเดิมกลับเข้าสต๊อกแล้ว (งานคืน) */ returned_at: string | null;
  trial: boolean;
};
export type OrderSwap = {
  key: string; phase: SwapPhase;
  item_id: string | null; from_id: string | null; from_code: string | null;
  to_id: string | null; to_code: string; qty: number;
  records: SwapRecord[];
  /** conflict = แต่ละที่บอกคนละตัว · no_line = ไม่รู้ว่าแทนบรรทัดไหน · no_sku = รหัสตัวใหม่ไม่มีในระบบ */
  problem: "conflict" | "no_line" | "no_sku" | null;
  /** เลือก SKU เดิม (ก่อนส่ง) = ไม่มีผลกับสต๊อก */ same: boolean;
  shipped_at: string | null; returned_at: string | null; ext_done: boolean;
};

const up = (s: string | null | undefined) => String(s ?? "").trim().toUpperCase();
const targetKey = (r: Pick<SwapRecord, "to_id" | "to_code">) => r.to_id ?? up(r.to_code);

/** บันทึกตอนไหน = ก่อนหรือหลังของออกจากร้าน · phase ที่จดไว้ตอนบันทึกมาก่อนเสมอ (ไม่เปลี่ยนตามสถานะทีหลัง) */
export function swapPhaseOf(saved: unknown, at: string | null, packedAt: string | null): SwapPhase {
  if (saved === "before" || saved === "after") return saved;
  const a = Date.parse(at ?? ""), p = Date.parse(packedAt ?? "");
  return Number.isFinite(a) && Number.isFinite(p) && a > p ? "after" : "before";
}
/** ตอนบันทึกใหม่: ร้านบอกส่งแล้ว = หลังส่ง · แพ็กแล้วแต่ยังไม่ส่ง = ก่อนส่ง (ยังเปิดกล่องเปลี่ยนได้) */
export const phaseNow = (o: { status: string }): SwapPhase => (o.status === "shipped" ? "after" : "before");

type SwapDetail = { sku_id?: string; sku_code?: string; item_id?: string; qty?: number; reason?: string; ext_done?: boolean; phase?: SwapPhase };
/**
 * ตอนบันทึกคำสั่งพิเศษ (ทุกทาง): ระบบประทับ "ก่อน/หลังส่ง" เอง ไม่เชื่อค่าจากหน้าจอ
 * ตัวใหม่ไม่เปลี่ยน = เก็บค่าที่จดไว้ · เลือกตัวอื่น = ประทับใหม่ + ล้างติ๊ก "แก้ในโปรแกรมสต๊อกแล้ว"
 * locked = ของส่งออกไปแล้ว ห้ามแก้/ลบการเปลี่ยนที่ทำไว้ก่อนส่ง (ของที่ออกไปแล้วเปลี่ยนย้อนหลังไม่ได้)
 */
export function stampSwapDetails<T extends SwapDetail>(next: Record<string, T>, before: Record<string, T> | null | undefined, now: SwapPhase, beforePhase: SwapPhase = now): { details: Record<string, T>; locked: boolean } {
  const out: Record<string, T> = { ...next };
  let locked = false;
  for (const c of SWAP_COMMANDS) {
    const b = before?.[c]?.sku_id ? before[c] : undefined, n = out[c];
    const changed = (b?.sku_id ?? null) !== (n?.sku_id || null);
    // ส่งแล้ว: เติมค่าที่ยังไม่เคยจดได้ (ชิ้นไหน/กี่ชิ้น) แต่แก้ค่าที่จดไว้แล้วไม่ได้
    const redo = !!b && !!n && ((n.item_id != null && b.item_id != null && n.item_id !== b.item_id) || (n.qty != null && b.qty != null && n.qty !== b.qty));
    if (b && (changed || redo) && (b.phase ?? beforePhase) === "before" && now === "after") locked = true;
    if (!n?.sku_id) continue;
    out[c] = b && !changed
      ? { ...n, phase: b.phase ?? beforePhase, item_id: n.item_id ?? b.item_id, qty: n.qty ?? b.qty, reason: n.reason ?? b.reason, ext_done: n.ext_done ?? b.ext_done }
      : { ...n, phase: now, ext_done: undefined };
  }
  return { details: out, locked };
}

/** งานซ่อม/คืนนี้นับเป็น "ส่งตัวใหม่ให้" ไหม (กติกาเดียวกับฟอร์มงานหลังขาย) */
export const caseSwaps = (c: { kind: string; status: string; resolution: string | null; return_type: string | null }): boolean =>
  c.status !== "cancelled" && (c.kind === "repair" ? !!c.resolution && c.resolution !== "ซ่อม" : c.kind === "return" && isExchangeReturn(c.return_type));
export const isExchangeReturn = (returnType: string | null | undefined): boolean => /เปลี่ยน/.test(String(returnType ?? ""));

function lineOf(r: SwapRecord, items: SwapItem[]): SwapItem | null {
  // ร้านส่งรายการมาใหม่ = id เปลี่ยน → หาจากรหัสต่อ
  const byId = r.item_id ? items.find((i) => i.id === r.item_id) : undefined;
  if (byId) return byId;
  const h = up(r.hint);
  const hit = h ? items.filter((i) => up(i.shop_code) === h || up(i.sku_code) === h) : [];
  if (hit.length) return hit[0];
  return items.length === 1 ? items[0] : null;
}

/** รวมทุกแหล่งของออเดอร์ใบเดียวเป็นรายการ "เปลี่ยนสินค้า" */
export function resolveOrderSwaps(items: SwapItem[], records: SwapRecord[]): OrderSwap[] {
  const out: OrderSwap[] = [];
  const groups = new Map<string, { line: SwapItem | null; phase: SwapPhase; recs: SwapRecord[] }>();
  for (const r of records) {
    if (!r.to_code.trim() && !r.to_id) continue;
    const line = lineOf(r, items);
    const k = `${r.phase}|${line?.id ?? `?${r.id}`}`;
    (groups.get(k) ?? groups.set(k, { line, phase: r.phase, recs: [] }).get(k)!).recs.push(r);
  }
  const make = (g: { line: SwapItem | null; phase: SwapPhase }, recs: SwapRecord[], qty: number, conflict: boolean): OrderSwap => {
    const main = recs[0];
    return {
      key: `${main.source}:${main.id}`, phase: g.phase, item_id: g.line?.id ?? null, from_id: g.line?.sku_id ?? null, from_code: g.line ? g.line.sku_code ?? g.line.shop_code : main.hint,
      to_id: main.to_id, to_code: main.to_code, qty, records: recs,
      problem: conflict ? "conflict" : !g.line ? "no_line" : !main.to_id ? "no_sku" : null,
      same: g.phase === "before" && !!main.to_id && main.to_id === g.line?.sku_id,
      shipped_at: recs.map((r) => r.shipped_at).find(Boolean) ?? null, returned_at: recs.map((r) => r.returned_at).find(Boolean) ?? null,
      ext_done: main.ext_done,
    };
  };
  const cap = (g: { line: SwapItem | null }, n: number) => Math.max(1, Math.min(g.line ? Math.max(1, g.line.qty) : n, n));
  for (const g of groups.values()) {
    if (g.phase === "before") {
      const full = Math.max(1, g.line?.qty ?? 1);
      const byTarget = new Map<string, SwapRecord[]>();
      for (const r of g.recs) (byTarget.get(targetKey(r)) ?? byTarget.set(targetKey(r), []).get(targetKey(r))!).push(r);
      const sums = [...byTarget.values()].map((rs) => ({ rs, qty: cap(g, rs.reduce((a, r) => a + (r.qty ?? full), 0)) }));
      // แต่ละชิ้นเปลี่ยนคนละตัวได้ (สั่ง 2 ชิ้น) · รวมเกินจำนวนที่สั่ง = ข้อมูลขัดกัน
      if (byTarget.size > 1 && sums.reduce((a, s) => a + s.qty, 0) > full) out.push(make(g, g.recs, full, true));
      else for (const s of sums) out.push(make(g, s.rs, s.qty, false));
      continue;
    }
    // หลังส่ง: งานซ่อม = ใบหลัก (แต่ละใบ = ส่งของออกหนึ่งรอบ) · งานคืน/คำสั่งพิเศษของบรรทัดเดียวกัน = เรื่องเดียวกัน ไม่นับซ้ำ
    const repairs = g.recs.filter((r) => r.source === "repair");
    const returns = g.recs.filter((r) => r.source === "return");
    const mains = repairs.length ? repairs : returns.length ? returns.slice(0, 1) : g.recs.slice(0, 1);
    const rest = g.recs.filter((r) => !mains.includes(r));
    const known = new Set(mains.map(targetKey));
    const clash = rest.filter((r) => !known.has(targetKey(r)));
    mains.forEach((m, i) => {
      const mine = rest.filter((r) => targetKey(r) === targetKey(m) || (i === 0 && clash.includes(r)));
      out.push(make(g, [m, ...mine], cap(g, m.qty ?? 1), clash.length > 0));
    });
  }
  // เปลี่ยนก่อนส่งแล้วมาเปลี่ยนอีกหลังส่ง: ของที่ลูกค้าถืออยู่ = ตัวที่ส่งจริงรอบแรก
  for (const s of out) {
    if (s.phase !== "after" || !s.item_id) continue;
    const prev = out.filter((b) => b.phase === "before" && !b.problem && !b.same && b.item_id === s.item_id);
    if (prev.length === 1) { s.from_id = prev[0].to_id; s.from_code = prev[0].to_code; }
  }
  return out;
}

/** การเปลี่ยนก่อนส่งที่ใช้คิดของที่ออกจริงได้ */
export const activeBefore = (swaps: OrderSwap[] | undefined): OrderSwap[] => (swaps ?? []).filter((s) => s.phase === "before" && !s.problem && !s.same && !!s.to_id);

/**
 * แทนบรรทัดของออเดอร์ด้วยของที่ส่งจริง (ก่อนส่ง) — เปลี่ยนบางชิ้น = แยกเป็น 2 บรรทัด · ลำดับเดิม
 * read = อ่าน id/sku/จำนวนของบรรทัด (ไม่มี id = เทียบด้วย SKU เดิม) · make = สร้างบรรทัดใหม่
 */
export function applyBeforeSwaps<T>(lines: T[], swaps: OrderSwap[] | undefined, read: (l: T) => { id: string | null; sku_id: string | null; qty: number }, make: (l: T, qty: number, swap: OrderSwap | null) => T): T[] {
  const left = activeBefore(swaps).map((s) => ({ s, qty: s.qty }));
  if (!left.length) return lines;
  return lines.flatMap((l) => {
    const r = read(l);
    let remain = r.qty;
    const parts: T[] = [];
    for (const x of left) {
      if (x.qty <= 0 || remain <= 0) continue;
      if (r.id ? r.id !== x.s.item_id : !r.sku_id || r.sku_id !== x.s.from_id) continue;
      const q = Math.min(remain, x.qty);
      parts.push(make(l, q, x.s)); x.qty -= q; remain -= q;
    }
    if (!parts.length) return [l];
    return remain > 0 ? [make(l, remain, null), ...parts] : parts;
  });
}

export type SwapMove = { sku_id: string; qty: number };
/** ของที่ออกจากคลังออนไลน์เพราะส่งตัวใหม่ให้หลังการขาย (ต่อใบงาน) — ยังไม่ส่ง/ขัดกัน/ทดลอง = ไม่มี */
export function afterShipOut(s: OrderSwap): SwapMove[] {
  return s.phase === "after" && !s.problem && s.to_id && s.shipped_at && !s.records[0].trial ? [{ sku_id: s.to_id, qty: s.qty }] : [];
}
/** ต้องลงรายการอะไรเพิ่ม ให้ยอดในสมุดสต๊อกของใบงานนี้เท่ากับที่ควรเป็น (+ = ตัดเพิ่ม · − = คืน) — รันซ้ำกี่ครั้งก็ไม่ตัดซ้ำ */
export function reconcileOut(want: SwapMove[], postedOut: Map<string, number>): { sku_id: string; delta: number }[] {
  const w = new Map<string, number>();
  for (const x of want) w.set(x.sku_id, (w.get(x.sku_id) ?? 0) + x.qty);
  return [...new Set([...w.keys(), ...postedOut.keys()])].map((sku_id) => ({ sku_id, delta: (w.get(sku_id) ?? 0) - (postedOut.get(sku_id) ?? 0) })).filter((x) => x.delta !== 0);
}

/** ส่วนต่างต้นทุนหลังส่ง: ตัวใหม่ที่ส่งไปแล้ว (+) · ตัวเดิมที่กลับเข้าสต๊อกแล้ว (−) */
export function afterCostLines(swaps: OrderSwap[] | undefined): SwapMove[] {
  return (swaps ?? []).flatMap((s) => {
    if (s.phase !== "after" || s.problem) return [];
    return [...(s.to_id && s.shipped_at ? [{ sku_id: s.to_id, qty: s.qty }] : []), ...(s.from_id && s.returned_at ? [{ sku_id: s.from_id, qty: -s.qty }] : [])];
  });
}

export type ExternalStep = { code: string; delta: number; when: "now" | "ship" | "return" };
/** สิ่งที่ต้องไปแก้ในโปรแกรมสต๊อกภายนอก (ZORT/BigSeller ตัดตามรหัสที่ร้านส่งมา = ตัวเดิม) */
export function externalSteps(s: OrderSwap): ExternalStep[] {
  if (s.problem || s.same) return [];
  const from = s.from_code ?? "?";
  return s.phase === "before"
    ? [{ code: from, delta: s.qty, when: "now" }, { code: s.to_code, delta: -s.qty, when: "now" }]
    : [{ code: s.to_code, delta: -s.qty, when: "ship" }, { code: from, delta: s.qty, when: "return" }];
}

/**
 * ถามตอนบันทึก (2026-12-27): ถ้าใบนี้ (self) ใส่ตัวใหม่ตัวนี้ จะขัดกับใบไหน — ใช้กติกา "ข้อมูลขัดกัน" ชุดเดียวกับการ์ดในออเดอร์
 * สั่งหลายชิ้นแล้วเปลี่ยนคนละตัว / ซ่อมคนละรอบ = ไม่ขัด ไม่ถาม
 */
export function swapConflicts(items: SwapItem[], records: SwapRecord[], self: SwapRecord): SwapRecord[] {
  const others = records.filter((r) => !(r.source === self.source && r.id === self.id));
  const hit = resolveOrderSwaps(items, [self, ...others]).filter((s) => s.problem === "conflict" && s.records.includes(self));
  return [...new Set(hit.flatMap((s) => s.records))].filter((r) => r !== self && targetKey(r) !== targetKey(self));
}
/** ใบอื่นของสินค้าชิ้นเดียวกันใส่ตัวใหม่ไว้ตัวไหน (ยังไม่ส่ง) — บอกคนละตัว = ไม่เดา */
export function swapSuggestion(items: SwapItem[], records: SwapRecord[], self: SwapRecord): SwapRecord | null {
  const line = lineOf(self, items);
  if (!line) return null;
  const same = records.filter((r) => !(r.source === self.source && r.id === self.id) && r.phase === self.phase && !r.shipped_at && !!r.to_id && lineOf(r, items)?.id === line.id);
  return new Set(same.map(targetKey)).size === 1 ? same[0] : null;
}
/** แก้ใบนี้ให้ตรงได้ไหม — ส่งตัวใหม่ออกไปแล้ว / ตัดสต๊อกแล้ว = ไม่แตะ */
export const swapFixable = (r: Pick<SwapRecord, "phase" | "shipped_at">, now: SwapPhase, stockDeducted: boolean): boolean =>
  !r.shipped_at && (r.phase === "after" || (now === "before" && !stockDeducted));
/** ประวัติ (ใหม่ → เก่า) → ใครใส่รหัสนี้ เมื่อไหร่ */
export function swapPicker(code: string, logs: { at: string; meta: Record<string, unknown> }[]): { by: string | null; at: string } | null {
  const has = (v: unknown) => up(typeof v === "string" ? v : JSON.stringify(v ?? "")).includes(up(code));
  for (const l of logs) {
    const ch = (Array.isArray(l.meta.changes) ? l.meta.changes : []) as { field?: string; old?: unknown; new?: unknown }[];
    if (ch.some((c) => (c.field === "replacement_sku" || c.field === "command_details") && has(c.new) && !has(c.old))) return { by: typeof l.meta.actor === "string" ? l.meta.actor : null, at: l.at };
  }
  return null;
}
