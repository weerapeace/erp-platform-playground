/**
 * 🧪 โหมดทดลองของสถานีแพ็ค (/packing) — กติกากลางแบบ pure · ไม่แตะฐานข้อมูล · docs/packing-station.md §14
 *
 * เจ้าของเลือก 2026-12-16 (widget + ข้อเสนอ 1-4): ซ้อมพนักงานใหม่ / ลองเครื่องยิง-กล้องตัวใหม่ / ลองฟีเจอร์ โดยข้อมูลจริงไม่เลอะ
 *   - ทุกคำขอที่ "เขียน" ของหน้าแพ็คผ่านด่านเดียว (components/packing-station/trial.ts packFetch) → มาที่ trialHandle() ที่นี่
 *     ตอบผลจำลองจากหน่วยความจำ (TrialState) แทนการส่งเข้าระบบ · คำขออ่าน (GET) ส่งต่อไปของจริงได้ แต่ปรับผลให้ตรงกับที่ซ้อมไป
 *   - ออเดอร์ตัวอย่าง 6 แบบ (buildTrialSamples) ยืมสินค้าจริงจากคิว → ยิงบาร์โค้ดบนของจริงได้ · id ขึ้นต้น TRIAL_ID_PREFIX
 *   - สรุปผลการซ้อม (trialSummary) โชว์ตอนกดออก · ไม่บันทึกที่ไหน
 * ⚠️ ห้าม import อะไรที่แตะ Supabase/เครือข่ายในไฟล์นี้ (เทสต์ lib/__tests__/packing-trial.test.ts)
 */
import { packGate, type BoxSize, type PackGate } from "@/lib/packing";
import { cleanSpecialState, emptySpecialState, markKeys, mergeSpecialStates, type SpecialState } from "@/lib/packing-special";

export const TRIAL_ID_PREFIX = "trial-";
/** เลขใบปะหน้าตัวอย่าง (Code128 · ไม่ชนรหัสจริง ไม่ขึ้นต้น *PK- ที่เป็นการ์ดคำสั่ง) */
export const TRIAL_CODE_PREFIX = "TRIAL-";
/** บาร์โค้ด "สินค้าผิด" สำหรับซ้อมยิงผิดชิ้น (ไม่ใช่สินค้า/ออเดอร์ไหน) */
export const TRIAL_WRONG_CODE = "TRIAL-WRONG";
/** sessionStorage: บอกป๊อปงานด่วนในกรอบนอก (คนละหน้าเว็บกับสถานี แต่แท็บเดียวกัน) ว่ากำลังซ้อม → รับทราบแค่ในเครื่อง */
export const TRIAL_FLAG_KEY = "erp.packing.trial";
/** localStorage: รายการใบปะหน้าตัวอย่างให้หน้าพิมพ์ (/print/packing-cards?trial=1) · ลบตอนออกจากโหมด */
export const TRIAL_LABELS_KEY = "erp.packing.trial.labels";
/** เก็บคลิปซ้อมในหน่วยความจำได้กี่คลิป (ข้อเสนอ 2 — กินแรม) */
export const TRIAL_CLIP_LIMIT = 10;

export const isTrialId = (id: unknown): boolean => typeof id === "string" && id.startsWith(TRIAL_ID_PREFIX);

type L = "th" | "en";
const T = (lang: L, th: string, en: string) => (lang === "en" ? en : th);

// ── รูปข้อมูล (ล้อ /api/packing — ฝั่งหน้าจอ cast เป็น Lookup ของตัวเอง) ──
export type TrialItem = {
  id: string; name: string; shop_code: string | null; sku_code: string | null; color: string | null; qty: number; image_key: string | null;
  matched: boolean; level: "sku" | "parent" | "none"; box: string | null; codes: string[];
  packaging?: unknown[]; pack_set?: unknown; from_set?: string | null; from_set_name?: string | null; guessed?: unknown; guess_code?: string | null;
};
export type TrialOrder = {
  id: string; order_no: string | null; platform: string | null; platform_code: string | null; customer_name: string | null; status: string; platform_status: string | null;
  source?: string | null; ship_by_at: string | null; tracking_no: string | null; package_no: string | null; carrier: string | null; cod_amount: number;
  packed_at: string | null; packed_by_name: string | null; buyer_note: string | null; ordered_at?: string | null;
};
export type TrialInstruction = { id: string; commands: string[]; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; note: string | null; status: string; is_trial: boolean };
export type TrialLookup = {
  order: TrialOrder; items: TrialItem[]; box: BoxSize | null; missing_box: boolean; notes: { text: string; flags: string[]; parent: string }[];
  instructions?: TrialInstruction[]; gift_cards?: { id: string; message: string | null; done: boolean }[]; card_wanted?: boolean;
  /** 🔒 ติ๊กงานพิเศษ + สวิตช์ล็อก (lib/packing-special) */
  special_state?: SpecialState; special_lock?: boolean;
  gate: PackGate; scanned_code: string; sessions?: { id: string; status: string; packer_id: string | null; packer_name: string | null; started_at: string }[]; gifts?: unknown[];
  /** ป้ายสั้นบอกว่าแบบนี้ซ้อมอะไร (โชว์ในคิว/ใบปะหน้าตัวอย่าง) */
  trial_kind?: TrialKind; trial_hint?: string;
};
export type TrialKind = "normal" | "block" | "special" | "multi" | "wrong" | "nobox";

export type TrialSession = {
  id: string; order_id: string; order_no: string | null; status: "packing" | "done" | "problem" | "abandoned" | "voided";
  packer_id: string | null; packer_name: string | null; station: string | null; started_at: string; finished_at: string | null; duration_sec: number;
  box_used: string | null; box_suggested: string | null; problem: string | null; problem_note: string | null; has_clip: boolean; edited_at: string | null;
  ack_at: string | null; wrong_scans: number; over_scans: number; finish_method: string | null;
  special?: SpecialState;
};
export type TrialDefect = {
  id: string; case_no: string; status: string; sku: string | null; qty: number; defect_code: string | null; topic: string | null; found_at: string | null;
  order_no: string | null; platform_order_id: string | null; order_action: string | null; created_at: string; created_by_name: string | null; closed_at: string | null;
  note: string | null; images: string[]; deleted_at: string | null;
};
export type TrialState = {
  seq: number;
  me: { id: string | null; name: string };
  samples: TrialLookup[];
  sessions: TrialSession[];
  defects: TrialDefect[];
  /** ป๊อปงานด่วนที่กดรับทราบระหว่างซ้อม (เงียบแค่หน้านี้ ไม่บันทึก) */
  urgentAcks: string[];
  /** คำขอเขียนที่ถูกกันไว้ (ไว้ตรวจ/เทสต์ — นับว่าด่านทำงาน) */
  blocked: string[];
};

export function createTrialState(me: { id: string | null; name: string }, samples: TrialLookup[] = []): TrialState {
  return { seq: 0, me, samples, sessions: [], defects: [], urgentAcks: [], blocked: [] };
}
/** ปุ่ม "เริ่มใหม่" (ข้อเสนอ 1): ล้างผลการซ้อม เก็บออเดอร์ตัวอย่างไว้ */
export function resetTrialState(s: TrialState): TrialState { return createTrialState(s.me, s.samples); }

// ── ออเดอร์ตัวอย่าง (ข้อเสนอ 4: ยืมสินค้าจริงจากคิว ถ้าคิวว่างใช้สินค้าจำลอง) ──
const fakeItem = (n: number, name: string): TrialItem => ({
  id: `${TRIAL_ID_PREFIX}item-${n}`, name, shop_code: `TRIAL-SKU-${n}`, sku_code: `TRIAL-SKU-${n}`, color: null, qty: 1, image_key: null,
  matched: true, level: "sku", box: null, codes: [`TRIAL-SKU-${n}`],
});

/**
 * borrowed = สินค้าจากออเดอร์จริงในคิว (อ่านอย่างเดียว · ไม่ใช้ id ออเดอร์จริง) · boxes = ทะเบียนกล่องจริง
 * คืน 6 แบบ: ปกติ · ห้ามแพ็ค · งานพิเศษ · หลายชิ้น · ลองยิงผิด · ยังไม่ได้ตั้งกล่อง
 */
export function buildTrialSamples(borrowed: TrialItem[], boxes: BoxSize[], now: number, lang: L = "th"): TrialLookup[] {
  const pool = borrowed.filter((i) => i.codes.length).map((i, n) => ({ ...i, id: `${TRIAL_ID_PREFIX}item-b${n}`, qty: 1 }));
  const fakes = [fakeItem(1, T(lang, "สินค้าตัวอย่าง A", "Sample item A")), fakeItem(2, T(lang, "สินค้าตัวอย่าง B", "Sample item B")), fakeItem(3, T(lang, "สินค้าตัวอย่าง C", "Sample item C"))];
  const take = (k: number): TrialItem => ({ ...(pool.length ? pool[k % pool.length] : fakes[k % fakes.length]) });
  const box = boxes[0] ?? null;
  const iso = (h: number) => new Date(now + h * 3600_000).toISOString();
  const mk = (n: number, kind: TrialKind, hint: string, items: TrialItem[], extra: Partial<TrialLookup> = {}, order: Partial<TrialOrder> = {}): TrialLookup => {
    const code = `${TRIAL_CODE_PREFIX}000${n}`;
    const o: TrialOrder = {
      id: `${TRIAL_ID_PREFIX}order-${n}`, order_no: code, platform: T(lang, "ตัวอย่าง", "Sample"), platform_code: null, customer_name: T(lang, "ลูกค้าตัวอย่าง", "Sample customer"),
      status: "ready", platform_status: null, source: null, ship_by_at: iso(6), tracking_no: code, package_no: null, carrier: T(lang, "ขนส่งตัวอย่าง", "Sample courier"),
      cod_amount: 0, packed_at: null, packed_by_name: null, buyer_note: null, ordered_at: iso(-3), ...order,
    };
    return {
      order: o, items: items.map((it, k) => ({ ...it, id: `${it.id}-o${n}-${k}`, box: it.box ?? box?.name ?? null })), box, missing_box: false, notes: [],
      instructions: [], gift_cards: [], card_wanted: false, special_lock: true, gate: packGate(o, lang), scanned_code: code, sessions: [], gifts: [],
      trial_kind: kind, trial_hint: hint, ...extra,
    };
  };
  const multiA = { ...take(0), qty: 2 };
  return [
    mk(1, "normal", T(lang, "ปกติ 1 ชิ้น", "Normal · 1 item"), [take(0)]),
    mk(2, "block", T(lang, "ห้ามแพ็ค (ยกเลิกแล้ว)", "Do not pack (cancelled)"), [take(1)], {}, { status: "cancelled" }),
    mk(3, "special", T(lang, "งานพิเศษ: สลักชื่อ + การ์ด", "Special: engraving + card"), [take(2)], {
      instructions: [{ id: `${TRIAL_ID_PREFIX}ins-3`, commands: ["การ์ดธรรมดา"], engrave: true, engrave_text: "Ploy", engrave_type: null, engrave_position: null, note: T(lang, "ตัวอย่าง: สลักชื่อด้านหน้า", "Sample: engrave on the front"), status: "todo", is_trial: false }],
      gift_cards: [{ id: `${TRIAL_ID_PREFIX}card-3`, message: T(lang, "สุขสันต์วันเกิด", "Happy birthday"), done: true }], card_wanted: true,
    }),
    mk(4, "multi", T(lang, "หลายชิ้น 3 รายการ", "Multi · 3 lines"), [multiA, take(1), take(2)]),
    mk(5, "wrong", T(lang, `ลองยิงผิดชิ้น (ยิง ${TRIAL_WRONG_CODE})`, `Try a wrong scan (scan ${TRIAL_WRONG_CODE})`), [take(1)]),
    mk(6, "nobox", T(lang, "ยังไม่ได้ตั้งกล่อง", "No box set yet"), [{ ...take(2), box: null }], { box: null, missing_box: true }),
  ].map((d) => (d.trial_kind === "nobox" ? { ...d, items: d.items.map((i) => ({ ...i, box: null })) } : d));
}

/** หาออเดอร์ตัวอย่างจากรหัสที่ยิง / id */
export function findTrialSample(s: TrialState, q: { code?: string | null; orderId?: string | null }): TrialLookup | null {
  if (q.orderId) return s.samples.find((x) => x.order.id === q.orderId) ?? null;
  const c = String(q.code ?? "").trim().toUpperCase();
  if (!c) return null;
  return s.samples.find((x) => [x.order.order_no, x.order.tracking_no].some((v) => v && v.toUpperCase() === c)) ?? null;
}

/** แพ็คไปแล้วในโหมดซ้อมหรือยัง → ใส่ "แพ็คไปแล้ว" ให้ด่านตรวจก่อนแพ็คเหมือนของจริง */
export function withTrialPacked(s: TrialState, d: TrialLookup, lang: L = "th"): TrialLookup {
  const done = s.sessions.filter((x) => x.order_id === d.order.id && x.status === "done").sort((a, b) => String(b.finished_at).localeCompare(String(a.finished_at)))[0];
  const order = done ? { ...d.order, packed_at: done.finished_at, packed_by_name: done.packer_name } : { ...d.order, packed_at: isTrialId(d.order.id) ? null : d.order.packed_at };
  const gate = done || isTrialId(d.order.id) ? packGate(order, lang) : d.gate;
  return { ...d, order, gate, special_state: trialSpecial(s, d.order.id, d.special_state) };
}

/** 🔒 ติ๊กงานพิเศษตอนซ้อม = ของจริงที่อ่านมา + ที่ติ๊กในโหมดซ้อม (ไม่บันทึกจริง) */
function trialSpecial(s: TrialState, orderId: string, base?: SpecialState): SpecialState {
  return mergeSpecialStates([cleanSpecialState(base), ...s.sessions.filter((x) => x.order_id === orderId && x.special).map((x) => x.special!)]);
}

// ── ตัวตอบคำขอ ──
export type TrialRequest = { method: string; path: string; params: URLSearchParams; body: Record<string, unknown> | null };
export type TrialReply =
  | { kind: "reply"; status: number; json: Record<string, unknown> }
  /** ส่งต่อไปอ่านของจริง แล้วปรับผล (after) ก่อนคืนให้หน้าจอ */
  | { kind: "pass"; after?: (json: Record<string, unknown>, status: number) => Record<string, unknown> };

const ok = (json: Record<string, unknown>, status = 200): TrialReply => ({ kind: "reply", status, json: { error: null, ...json } });
const fail = (status: number, error: string): TrialReply => ({ kind: "reply", status, json: { error, trial: true } });
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** ทางที่หน้าแพ็คเรียก แล้วโหมดทดลองต้องดูแล (นอกนั้นที่เป็นการเขียน = กันไว้ทั้งหมด) */
export const TRIAL_PATHS = ["/api/packing", "/api/packing/defects", "/api/packing/urgent", "/api/platform-orders/arrange"] as const;

/**
 * หัวใจของโหมดทดลอง — แก้ state ในที่ (mutate) แล้วคืนคำตอบ
 * กฎเหล็ก: คำขอที่ไม่ใช่ GET ไม่มีทางหลุดไปของจริง (ไม่รู้จัก = ตอบ 409 "โหมดทดลองไม่บันทึก")
 */
export function trialHandle(s: TrialState, req: TrialRequest, now: number, lang: L = "th"): TrialReply {
  const method = req.method.toUpperCase();
  const p = req.params;
  const b = req.body ?? {};
  const nowIso = new Date(now).toISOString();
  const id = (kind: string) => `${TRIAL_ID_PREFIX}${kind}-${++s.seq}`;
  const blocked = () => { s.blocked.push(`${method} ${req.path}${b.action ? ` ${String(b.action)}` : ""}`); return fail(409, T(lang, "โหมดทดลอง — ส่วนนี้ไม่บันทึกจริง (ออกจากโหมดก่อนถ้าจะตั้งค่า/บันทึกจริง)", "Trial mode — this isn't saved for real (exit trial mode to change settings or save)")); };

  if (method === "GET" || method === "HEAD") {
    if (req.path === "/api/packing") {
      if (p.get("today") === "1") {
        const sessions = s.sessions.filter((x) => ["done", "problem", "voided"].includes(x.status)).sort((a, c) => c.started_at.localeCompare(a.started_at))
          .map((x) => ({ ...x, pics: [], ordered_at: null, can_edit: true }));
        return ok({ sessions, me: { id: s.me.id, manager: false } });
      }
      const code = p.get("code");
      const orderId = p.get("order_id");
      if (code || orderId) {
        const sample = findTrialSample(s, { code, orderId });
        if (sample) return ok({ ...withTrialPacked(s, sample, lang), scanned_code: code ?? sample.scanned_code } as unknown as Record<string, unknown>);
        if (orderId && isTrialId(orderId)) return fail(404, T(lang, "ไม่พบออเดอร์ตัวอย่าง", "Sample order not found"));
        return { kind: "pass", after: (j, status) => (status === 200 && j.order ? withTrialPacked(s, j as unknown as TrialLookup, lang) as unknown as Record<string, unknown> : j) };
      }
      if (p.get("queue") === "1") {
        return {
          kind: "pass", after: (j) => {
            const packed = new Set(s.sessions.filter((x) => x.status === "done" || x.status === "problem").map((x) => x.order_id));
            const real = Array.isArray(j.queue) ? (j.queue as { id: string }[]).filter((r) => !packed.has(r.id)) : [];
            const samples = s.samples.filter((d) => !packed.has(d.order.id)).map((d) => trialQueueRow(d));
            return { ...j, queue: [...samples, ...real] };
          },
        };
      }
      return { kind: "pass" };
    }
    if (req.path === "/api/packing/defects") {
      if (p.get("codes") === "1") return { kind: "pass" };
      const live = s.defects.filter((d) => !d.deleted_at);
      const open = live.filter((d) => d.status !== "closed");
      const stats = { open: open.length, pending: open.filter((d) => d.status === "pending").length, repairing: 0, factory: 0, closed_today: live.length - open.length, overdue: 0 };
      if (p.get("stats") === "1") return ok({ stats });
      const oid = p.get("order_id");
      if (oid) return ok({ cases: live.filter((d) => d.platform_order_id === oid) });
      const cid = p.get("id");
      if (cid) { const c = s.defects.find((d) => d.id === cid); return c ? ok({ case: c, session: null }) : fail(404, T(lang, "ไม่พบเคส", "Case not found")); }
      return ok({ rows: p.get("trash") === "1" ? s.defects.filter((d) => d.deleted_at) : live, stats });
    }
    if (req.path === "/api/packing/urgent") {
      return { kind: "pass", after: (j) => (Array.isArray(j.orders) ? { ...j, orders: (j.orders as { id: string }[]).filter((o) => !s.urgentAcks.includes(o.id)) } : j) };
    }
    return { kind: "pass" };
  }

  // ── คำขอเขียน: ตอบจากหน่วยความจำเท่านั้น ──
  if (req.path === "/api/packing" && method === "POST") {
    const action = str(b.action);
    if (action === "start") {
      const orderId = str(b.order_id);
      if (!orderId) return fail(400, T(lang, "ไม่ได้ระบุออเดอร์", "No order given"));
      for (const x of s.sessions) if (x.order_id === orderId && x.status === "packing") x.status = "abandoned";
      const sample = findTrialSample(s, { orderId });
      const sess: TrialSession = {
        id: id("s"), order_id: orderId, order_no: sample?.order.order_no ?? str(b.order_no) ?? str(b.scanned_code), status: "packing",
        packer_id: s.me.id, packer_name: s.me.name, station: str(b.station), started_at: nowIso, finished_at: null, duration_sec: 0,
        box_used: null, box_suggested: null, problem: null, problem_note: null, has_clip: false, edited_at: null, ack_at: null, wrong_scans: 0, over_scans: 0, finish_method: null,
      };
      s.sessions.push(sess);
      return ok({ session: { id: sess.id, order_id: orderId, status: "packing", started_at: nowIso } });
    }
    const sess = s.sessions.find((x) => x.id === str(b.session_id));
    if (!sess) return fail(404, T(lang, "ไม่พบบันทึกนี้ (โหมดทดลอง)", "Record not found (trial mode)"));
    if (action === "finish") {
      if (sess.status !== "packing") return fail(409, T(lang, "บันทึกนี้จบไปแล้ว", "This record is already finished"));
      const status = str(b.status);
      if (status !== "done" && status !== "problem" && status !== "abandoned") return fail(400, T(lang, "สถานะไม่ถูกต้อง", "Invalid status"));
      const checks = (b.checks ?? {}) as { wrong_scans?: unknown[]; over_scans?: number };
      Object.assign(sess, {
        status, finished_at: nowIso, duration_sec: Math.max(0, Math.round((now - new Date(sess.started_at).getTime()) / 1000)),
        box_used: str(b.box_used), box_suggested: str(b.box_suggested), problem: status === "problem" ? str(b.problem) : null, problem_note: str(b.problem_note),
        has_clip: !!b.clip, wrong_scans: Array.isArray(checks.wrong_scans) ? checks.wrong_scans.length : 0, over_scans: Number(checks.over_scans) || 0, finish_method: str(b.finish_method),
      });
      return ok({ ok: true });
    }
    if (action === "special_tick" || action === "special_unlock") {
      if (sess.status !== "packing") return fail(409, T(lang, "บันทึกนี้จบไปแล้ว", "This record is already finished"));
      const on = b.on !== false;
      const keys = Array.isArray(b.keys) ? (b.keys as unknown[]).map(String) : [];
      const add: SpecialState = action === "special_tick"
        ? { marks: markKeys(keys, on, nowIso, s.me.name), unlock: null }
        : { marks: {}, unlock: { on, at: nowIso, by: s.me.name, reason: str(b.reason), keys } };
      sess.special = mergeSpecialStates([sess.special ?? emptySpecialState(), add]);
      return ok({ ok: true, special_state: trialSpecial(s, sess.order_id, cleanSpecialState(b.base)) });
    }
    if (action === "ack") { if (!sess.ack_at) sess.ack_at = nowIso; return ok({ ok: true }); }
    if (action === "reopen") {
      if (sess.status === "packing") return fail(409, T(lang, "บันทึกนี้ยังแพ็คอยู่", "This record is still being packed"));
      sess.status = "voided"; sess.edited_at = nowIso;
      return ok({ order_id: sess.order_id });
    }
    if (action === "edit") {
      if (sess.status === "packing") return fail(403, T(lang, "บันทึกนี้ยังแพ็คอยู่ — จบก่อนค่อยแก้", "This record is still being packed — finish it first"));
      const st = str(b.status);
      if (st && !["done", "problem", "voided"].includes(st)) return fail(400, T(lang, "สถานะไม่ถูกต้อง", "Invalid status"));
      if (st) sess.status = st as TrialSession["status"];
      if ("box_used" in b) sess.box_used = str(b.box_used);
      if (sess.status === "problem") { sess.problem = str(b.problem) ?? sess.problem; sess.problem_note = typeof b.problem_note === "string" ? b.problem_note : sess.problem_note; }
      else { sess.problem = null; }
      sess.edited_at = nowIso;
      return ok({ ok: true });
    }
    return blocked();
  }

  if (req.path === "/api/packing/defects" && method === "POST") {
    const action = str(b.action);
    if (action === "create") {
      const sku = str(b.sku);
      if (!sku) return fail(400, T(lang, "ยังไม่ได้ยิงสินค้าที่เสีย", "No defective item scanned yet"));
      const orderId = str(b.platform_order_id);
      const sample = orderId ? findTrialSample(s, { orderId }) : null;
      const sess = orderId ? s.sessions.find((x) => x.order_id === orderId) : null;
      const c: TrialDefect = {
        id: id("d"), case_no: `TRIAL-D${s.seq}`, status: "pending", sku, qty: Math.max(1, Number(b.qty) || 1), defect_code: str(b.defect_code), topic: null,
        found_at: str(b.found_at), order_no: sample?.order.order_no ?? sess?.order_no ?? null, platform_order_id: orderId, order_action: null,
        created_at: nowIso, created_by_name: s.me.name, closed_at: null, note: str(b.note), images: Array.isArray(b.images) ? (b.images as string[]) : [], deleted_at: null,
      };
      s.defects.push(c);
      return ok({ case: c });
    }
    const c = s.defects.find((d) => d.id === str(b.id));
    if (!c) return fail(404, T(lang, "ไม่พบเคส (โหมดทดลอง)", "Case not found (trial mode)"));
    if (action === "delete") { c.deleted_at = nowIso; return ok({ case: c }); }
    if (action === "order_action") { c.order_action = str(b.order_action); return ok({ case: c }); }
    return blocked();
  }

  if (req.path === "/api/packing/urgent" && method === "POST") {
    const ids = Array.isArray(b.ids) ? (b.ids as unknown[]).map(String) : [];
    if (str(b.action) === "ack") s.urgentAcks = [...new Set([...s.urgentAcks, ...ids])];
    else if (str(b.action) === "unack") s.urgentAcks = s.urgentAcks.filter((x) => !ids.includes(x));
    else return blocked();
    return ok({ ok: true, by: s.me.name, trial: true });
  }

  return blocked();
}

/** ออเดอร์ตัวอย่าง → แถวในคิวรอแพ็ค (components/packing-station/queue QueueRow) */
export function trialQueueRow(d: TrialLookup) {
  return {
    id: d.order.id, order_no: d.order.order_no, platform: d.trial_hint ?? d.order.platform, platform_code: null,
    tracking_no: d.order.tracking_no, package_no: null, ship_by_at: d.order.ship_by_at, platform_status: d.order.platform_status, cod: false,
    qty: d.items.reduce((n, i) => n + i.qty, 0), items: d.items.map((i) => ({ code: i.sku_code ?? i.shop_code, name: i.name, qty: i.qty })), box: d.box?.name ?? null,
    lock: null, ordered_at: d.order.ordered_at ?? null, carrier: d.order.carrier, pics: [],
    special: d.trial_kind === "special" ? { engrave: true, todo: true, left: 2 } : null, gift: null,
  };
}

/** ใบปะหน้าตัวอย่างสำหรับพิมพ์ (ข้อเสนอ 4) */
export type TrialLabel = { code: string; hint: string; items: { code: string; name: string; qty: number }[] };
export function trialLabels(samples: TrialLookup[]): TrialLabel[] {
  return samples.map((d) => ({
    code: d.order.tracking_no ?? d.order.order_no ?? d.order.id, hint: d.trial_hint ?? "",
    items: d.items.map((i) => ({ code: i.codes[0] ?? i.sku_code ?? "", name: i.name, qty: i.qty })).filter((i) => i.code),
  }));
}

// ── สรุปผลการซ้อม (ข้อเสนอ 3) ──
export type TrialSummary = { orders: number; done: number; problem: number; closed: number; wrongScans: number; overScans: number; avgSec: number | null; defects: number; acks: number; blocked: number };
export function trialSummary(s: TrialState): TrialSummary {
  const fin = s.sessions.filter((x) => x.status !== "packing");
  const done = fin.filter((x) => x.status === "done");
  const avg = done.length ? Math.round(done.reduce((n, x) => n + x.duration_sec, 0) / done.length) : null;
  return {
    orders: new Set(fin.filter((x) => x.status !== "abandoned").map((x) => x.order_id)).size,
    done: done.length, problem: fin.filter((x) => x.status === "problem").length, closed: fin.filter((x) => x.status === "abandoned").length,
    wrongScans: fin.reduce((n, x) => n + x.wrong_scans, 0), overScans: fin.reduce((n, x) => n + x.over_scans, 0), avgSec: avg,
    defects: s.defects.filter((d) => !d.deleted_at).length, acks: s.sessions.filter((x) => x.ack_at).length, blocked: s.blocked.length,
  };
}
/** "แพ็คแล้ว" ในโหมดซ้อม (ตัวเลขบนแถบม่วง/แท็บมือถือ) */
export const trialPackedCount = (s: TrialState): number => s.sessions.filter((x) => x.status === "done" || x.status === "problem").length;
