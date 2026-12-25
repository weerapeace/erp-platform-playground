/**
 * 📦 ส่งของตามไป — ตัวช่วยฝั่งเซิร์ฟเวอร์ (กติกา lib/order-followup · API app/api/order-ops/followups · หน้าแพ็ค app/api/packing)
 * ตาราง after_sales_cases kind "followup" + packing_sessions.followup_case_id
 * ⚠️ ไม่สร้างออเดอร์ใหม่ในร้าน · ไม่แตะสถานะ/packed_at ของออเดอร์เดิม · ไม่ตัดสต๊อก (ของแถมใช้สวิตช์เดิม lib/gift-rules)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditDiff, writeAudit } from "@/lib/audit";
import { shipToLine } from "@/lib/order-ops-server";
import { cleanScanCode } from "@/lib/packing";
import {
  buildFollowupReport, cleanFollowupItems, followupQueueId, guessFollowupReason, isFollowupNo, missingFromSession, monthRangeBkk,
  FOLLOWUP_KIND, FOLLOWUP_NUMBER_KEY, type FollowupItem, type FollowupReport,
} from "@/lib/order-followup";
import type { PackGiftRow } from "@/lib/gift-rules";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
const ENTITY = "after_sales_cases";
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

export const FOLLOWUP_COLS = "id, case_no, kind, status, topic, detail, source, platform_order_id, order_no, platform, customer_name, customer_phone, shipping_address, followup_items, packing_session_id, reship_tracking_no, ship_back_method, reshipped_at, packed_at, closed_at, closed_by_name, note, is_trial, created_by_name, created_at, updated_at, deleted_at";

export type FollowupRow = {
  id: string; case_no: string | null; status: string; topic: string | null; detail: string | null; source: string | null;
  platform_order_id: string | null; order_no: string | null; platform: string | null; customer_name: string | null; customer_phone: string | null;
  shipping_address: string | null; items: FollowupItem[]; packing_session_id: string | null; reship_tracking_no: string | null; ship_back_method: string | null;
  reshipped_at: string | null; packed_at: string | null; closed_at: string | null; closed_by_name: string | null; note: string | null;
  created_by_name: string | null; created_at: string; updated_at: string | null; deleted_at: string | null;
};
export const toFollowupRow = (r: Row): FollowupRow => ({
  id: String(r.id), case_no: str(r.case_no), status: String(r.status ?? "open"), topic: str(r.topic), detail: str(r.detail), source: str(r.source),
  platform_order_id: str(r.platform_order_id), order_no: str(r.order_no), platform: str(r.platform), customer_name: str(r.customer_name), customer_phone: str(r.customer_phone),
  shipping_address: str(r.shipping_address), items: cleanFollowupItems(r.followup_items), packing_session_id: str(r.packing_session_id),
  reship_tracking_no: str(r.reship_tracking_no), ship_back_method: str(r.ship_back_method), reshipped_at: str(r.reshipped_at), packed_at: str(r.packed_at), closed_at: str(r.closed_at),
  closed_by_name: str(r.closed_by_name), note: str(r.note), created_by_name: str(r.created_by_name), created_at: String(r.created_at), updated_at: str(r.updated_at), deleted_at: str(r.deleted_at),
});

export async function followupById(admin: Admin, id: string): Promise<FollowupRow | null> {
  const { data } = await admin.from(ENTITY).select(FOLLOWUP_COLS).eq("id", id).eq("kind", FOLLOWUP_KIND).maybeSingle();
  return data ? toFollowupRow(data as Row) : null;
}

/** ข้อมูลออเดอร์เดิมที่งานส่งตามต้องใช้ (ชื่อ · เบอร์ · ที่อยู่ · ร้าน) */
export async function orderBasics(admin: Admin, orderId: string): Promise<{ id: string; order_no: string | null; platform: string | null; customer_name: string | null; customer_phone: string | null; address: string | null } | null> {
  const { data } = await admin.from("platform_orders").select("id, order_no, external_order_id, customer_name, platform_id, ship_to").eq("id", orderId).maybeSingle();
  const o = data as Row | null;
  if (!o) return null;
  const { data: p } = o.platform_id ? await admin.from("erp_platforms").select("code, name_th").eq("id", String(o.platform_id)).maybeSingle() : { data: null };
  const st = (o.ship_to && typeof o.ship_to === "object" ? o.ship_to : {}) as Row;
  return {
    id: String(o.id), order_no: str(o.order_no) ?? str(o.external_order_id), platform: str((p as Row | null)?.name_th) ?? str((p as Row | null)?.code),
    customer_name: str(o.customer_name) ?? str(st.name), customer_phone: str(st.phone), address: shipToLine(o.ship_to),
  };
}

/** หาออเดอร์จากเลขที่พิมพ์/ยิง — เลขออเดอร์ · เลขพัสดุ · เลขแพ็กเกจ · เลขพัสดุขนส่งของเรา (แบบเดียวกับหน้าแพ็ค) */
export async function findOrdersByCode(admin: Admin, raw: string): Promise<Row[]> {
  const code = cleanScanCode(raw);
  if (!code || code.length < 4) return [];
  const variants = [...new Set([code, code.toUpperCase()])].map((c) => c.replace(/"/g, ""));
  const cols = "id, order_no, external_order_id, customer_name, status, platform_id, tracking_no, package_no, packed_at, source, ordered_at, created_at";
  const ors = variants.flatMap((c) => [`order_no.eq."${c}"`, `external_order_id.eq."${c}"`, `tracking_no.eq."${c}"`, `package_no.eq."${c}"`]).join(",");
  const { data } = await admin.from("platform_orders").select(cols).or(ors).order("created_at", { ascending: false }).limit(5);
  let rows = (data ?? []) as Row[];
  if (!rows.length) {
    const { data: s } = await admin.from("platform_orders").select(cols).in("shipping->>trackingCode", variants).limit(5);
    rows = (s ?? []) as Row[];
  }
  return rows.filter((r) => r.source !== "email").concat(rows.filter((r) => r.source === "email")).slice(0, 3);
}

/* ───────────── ประวัติแพ็ค (ข้อเสนอ 1) ───────────── */

export type PackHistoryLine = { id: string; code: string | null; name: string | null; qty: number; scanned: number; manual: number; reason: string | null };
export type PackHistorySession = {
  id: string; status: string; packer_name: string | null; station: string | null; started_at: string; finished_at: string | null; duration_sec: number;
  box_used: string | null; problem: string | null; problem_note: string | null; finish_method: string | null;
  clip: { local_id: string | null; duration_sec: number; size: number } | null;
  lines: PackHistoryLine[]; gifts: PackGiftRow[]; wrong_scans: string[]; special_ack_at: string | null; special_ack_by: string | null;
  followup_case_id: string | null; edited_at: string | null;
};
export type PackHistoryOrder = {
  id: string; order_no: string | null; platform: string | null; customer_name: string | null; status: string | null; tracking_no: string | null; packed_at: string | null; ordered_at: string | null;
  items: { id: string; code: string | null; name: string | null; qty: number; sku_id: string | null }[];
  sessions: PackHistorySession[];
  followups: { id: string; case_no: string | null; status: string; topic: string | null; created_at: string }[];
  /** ของที่ขาดจากบันทึกแพ็คเสร็จล่าสุด (ใช้เติมงานส่งตาม) */
  missing: FollowupItem[]; missing_reason: string; last_session_id: string | null;
};

export async function packHistory(admin: Admin, code: string): Promise<PackHistoryOrder[]> {
  const orders = await findOrdersByCode(admin, code);
  if (!orders.length) return [];
  const ids = orders.map((o) => String(o.id));
  const [{ data: items }, { data: sess }, { data: fus }, { data: plats }] = await Promise.all([
    admin.from("platform_order_items").select("id, order_id, sku_code, name, qty, matched_sku_id").in("order_id", ids),
    admin.from("packing_sessions").select("id, order_id, status, packer_name, station, started_at, finished_at, duration_sec, box_used, problem, problem_note, finish_method, clip, checks, gifts, special_ack_at, special_ack_by_name, followup_case_id, edited_at")
      .in("order_id", ids).neq("status", "abandoned").order("started_at", { ascending: false }).limit(50),
    admin.from(ENTITY).select("id, case_no, status, topic, created_at, platform_order_id").eq("kind", FOLLOWUP_KIND).in("platform_order_id", ids).is("deleted_at", null).order("created_at", { ascending: false }),
    admin.from("erp_platforms").select("id, code, name_th"),
  ]);
  const plat = new Map(((plats ?? []) as Row[]).map((p) => [String(p.id), str(p.name_th) ?? str(p.code)]));
  return orders.map((o) => {
    const oid = String(o.id);
    const its = ((items ?? []) as Row[]).filter((i) => String(i.order_id) === oid).map((i) => ({ id: String(i.id), code: str(i.sku_code), name: str(i.name), qty: Math.max(1, Math.round(Number(i.qty) || 1)), sku_id: str(i.matched_sku_id) }));
    const byId = new Map(its.map((i) => [i.id, i]));
    const sessions: PackHistorySession[] = ((sess ?? []) as Row[]).filter((s) => String(s.order_id) === oid).map((s) => {
      const ch = (s.checks && typeof s.checks === "object" ? s.checks : {}) as Row;
      const clip = s.clip && typeof s.clip === "object" ? (s.clip as Row) : null;
      return {
        id: String(s.id), status: String(s.status), packer_name: str(s.packer_name), station: str(s.station), started_at: String(s.started_at), finished_at: str(s.finished_at),
        duration_sec: Number(s.duration_sec) || 0, box_used: str(s.box_used), problem: str(s.problem), problem_note: str(s.problem_note), finish_method: str(s.finish_method),
        clip: clip ? { local_id: str(clip.local_id), duration_sec: Number(clip.duration_sec) || 0, size: Number(clip.size) || 0 } : null,
        lines: (Array.isArray(ch.lines) ? (ch.lines as Row[]) : []).map((l) => {
          const it = byId.get(String(l.id)) ?? byId.get(String(l.id ?? "").split(":")[0]);
          return { id: String(l.id ?? ""), code: it?.code ?? null, name: it?.name ?? null, qty: Number(l.qty) || 0, scanned: Number(l.scanned) || 0, manual: Number(l.manual) || 0, reason: str(l.reason) };
        }),
        gifts: (Array.isArray(s.gifts) ? s.gifts : []) as PackGiftRow[],
        wrong_scans: Array.isArray(ch.wrong_scans) ? (ch.wrong_scans as unknown[]).map(String) : [],
        special_ack_at: str(s.special_ack_at), special_ack_by: str(s.special_ack_by_name), followup_case_id: str(s.followup_case_id), edited_at: str(s.edited_at),
      };
    });
    const last = sessions.find((s) => s.status === "done" && !s.followup_case_id) ?? null;
    const missing = last ? missingFromSession({ gifts: last.gifts, checks: { lines: last.lines.map((l) => ({ id: l.id, qty: l.qty, scanned: l.scanned, manual: l.manual })) } }, its.map((i) => ({ id: i.id, sku_id: i.sku_id, code: i.code, name: i.name }))) : [];
    return {
      id: oid, order_no: str(o.order_no) ?? str(o.external_order_id), platform: o.platform_id ? plat.get(String(o.platform_id)) ?? null : null,
      customer_name: str(o.customer_name), status: str(o.status), tracking_no: str(o.tracking_no), packed_at: str(o.packed_at), ordered_at: str(o.ordered_at) ?? str(o.created_at),
      items: its, sessions,
      followups: ((fus ?? []) as Row[]).filter((f) => String(f.platform_order_id) === oid).map((f) => ({ id: String(f.id), case_no: str(f.case_no), status: String(f.status), topic: str(f.topic), created_at: String(f.created_at) })),
      missing, missing_reason: last ? guessFollowupReason({ gifts: last.gifts }, missing) : "other", last_session_id: last?.id ?? null,
    };
  });
}

/* ───────────── สร้างงาน ───────────── */

export type CreateFollowupInput = {
  platform_order_id: string | null; order_no?: string | null; items: FollowupItem[]; topic: string; detail?: string | null;
  shipping_address?: string | null; customer_name?: string | null; customer_phone?: string | null;
  packing_session_id?: string | null; source: "manual" | "packing"; status?: "open" | "waiting_pack";
};

export async function createFollowup(admin: Admin, input: CreateFollowupInput, me: { id: string | null; name: string | null }): Promise<{ row: FollowupRow | null; error: string | null }> {
  const o = input.platform_order_id ? await orderBasics(admin, input.platform_order_id) : null;
  const { data: no } = await admin.rpc("erp_next_number", { p_key: FOLLOWUP_NUMBER_KEY });
  const row: Row = {
    kind: FOLLOWUP_KIND, status: input.status ?? "open", case_no: str(no), topic: input.topic, detail: input.detail ?? null, source: input.source,
    platform_order_id: o?.id ?? null, order_no: o?.order_no ?? input.order_no ?? null, platform: o?.platform ?? null,
    customer_name: input.customer_name ?? o?.customer_name ?? null, customer_phone: input.customer_phone ?? o?.customer_phone ?? null,
    shipping_address: input.shipping_address ?? o?.address ?? null,
    sku: input.items[0]?.code || null, qty: Math.max(1, input.items.reduce((n, i) => n + i.qty, 0)),
    followup_items: input.items, packing_session_id: input.packing_session_id ?? null,
    created_by: me.id, created_by_name: me.name,
  };
  const { data, error } = await admin.from(ENTITY).insert(row).select(FOLLOWUP_COLS).single();
  if (error || !data) return { row: null, error: error?.message ?? "insert failed" };
  const r = toFollowupRow(data as Row);
  await writeAudit(admin, {
    action: "create", entityType: ENTITY, entityId: r.id, actorId: me.id, actorName: me.name,
    metadata: { what: "ส่งของตามไป", code: r.case_no, order_no: r.order_no, source: input.source, changes: auditDiff({}, { status: r.status, topic: r.topic, items: r.items.map((i) => `${i.code || i.name}×${i.qty}`).join(", ") }) },
  });
  return { row: r, error: null };
}

/**
 * ข้อเสนอ 5: แพ็คเสร็จแต่กด "ข้าม (ของหมด)" ของแถม → เปิดงานส่งตามรอไว้ให้เอง (สถานะ "เปิดงาน" ให้คนตรวจก่อนเข้าคิว)
 * ทำซ้ำได้ (มีงานของบันทึกแพ็คนี้แล้ว = ไม่สร้างใหม่) · พลาด = จดใน log ไม่ขวางการแพ็ค
 */
export async function autoFollowupFromSession(admin: Admin, sessionId: string, me: { id: string | null; name: string | null }): Promise<string | null> {
  const { data: ex } = await admin.from(ENTITY).select("id").eq("kind", FOLLOWUP_KIND).eq("packing_session_id", sessionId).is("deleted_at", null).limit(1);
  if ((ex ?? []).length) return String((ex as Row[])[0].id);
  const { data: s } = await admin.from("packing_sessions").select("id, order_id, gifts, checks, followup_case_id").eq("id", sessionId).maybeSingle();
  const sess = s as Row | null;
  if (!sess || sess.followup_case_id) return null;
  const gifts = (Array.isArray(sess.gifts) ? sess.gifts : []) as PackGiftRow[];
  // เปิดเองเฉพาะของแถมที่ข้าม (สินค้าไม่ครบหน้าแพ็คบังคับยิงครบก่อนจบอยู่แล้ว)
  const items = missingFromSession({ gifts });
  if (!items.length) return null;
  const { row } = await createFollowup(admin, {
    platform_order_id: String(sess.order_id), items, topic: guessFollowupReason({ gifts }, items), source: "packing", packing_session_id: sessionId,
    detail: "เปิดเองจากหน้าแพ็ค — กด \"ข้าม (ของหมด)\" ของแถม",
  }, me);
  return row?.id ?? null;
}

/* ───────────── หน้าแพ็ค (ข้อเสนอ 3) ───────────── */

/** งานที่รอแพ็ค → แถวในคิว /packing (components/packing-station/queue QueueRow + followup) */
export async function followupQueueRows(admin: Admin) {
  const { data } = await admin.from(ENTITY).select(FOLLOWUP_COLS).eq("kind", FOLLOWUP_KIND).eq("status", "waiting_pack").is("deleted_at", null).order("created_at", { ascending: true }).limit(100);
  const rows = ((data ?? []) as Row[]).map(toFollowupRow);
  if (!rows.length) return [];
  const caseIds = rows.map((r) => r.id);
  const { data: locks } = await admin.from("packing_sessions").select("followup_case_id, packer_id, packer_name, station, started_at").eq("status", "packing").in("followup_case_id", caseIds)
    .gte("started_at", new Date(Date.now() - 30 * 60_000).toISOString());
  const lockBy = new Map(((locks ?? []) as Row[]).map((l) => [String(l.followup_case_id), l]));
  return rows.map((r) => {
    const lk = lockBy.get(r.id);
    return {
      id: followupQueueId(r.id), order_no: r.order_no, platform: r.platform, platform_code: null, tracking_no: null, package_no: null, ship_by_at: null, platform_status: null, cod: false,
      qty: r.items.reduce((n, i) => n + i.qty, 0), items: r.items.slice(0, 4).map((i) => ({ code: i.code || null, name: i.name || null, qty: i.qty })),
      ordered_at: r.created_at, carrier: null, box: null, special: null, gift: null,
      pics: r.items.slice(0, 8).map((i) => ({ image_key: i.image_key ?? null, code: i.code || null, name: i.name || null, color: null, qty: i.qty, from_set: null })),
      lock: lk ? { packer_id: str(lk.packer_id), packer_name: str(lk.packer_name), station: str(lk.station), started_at: String(lk.started_at) } : null,
      followup: { id: r.id, case_no: r.case_no, topic: r.topic },
    };
  });
}

/** เปิดงานส่งตามที่หน้าแพ็ค → ข้อมูลรูปแบบเดียวกับการค้นออเดอร์ (order = ออเดอร์เดิม · items = ของที่ต้องส่งตาม · ไม่มีของแถม/งานพิเศษ) */
export async function followupPackLookup(admin: Admin, ref: { id?: string | null; caseNo?: string | null }, t: (th: string, en: string) => string) {
  let q = admin.from(ENTITY).select(FOLLOWUP_COLS).eq("kind", FOLLOWUP_KIND).is("deleted_at", null);
  q = ref.id ? q.eq("id", ref.id) : q.ilike("case_no", String(ref.caseNo ?? "").trim());
  const { data } = await q.maybeSingle();
  if (!data) return { status: 404, body: { error: t("ไม่พบงานส่งของเพิ่มนี้", "Follow-up shipment not found"), not_found: true } };
  const r = toFollowupRow(data as Row);
  const [{ data: o }, { data: sess }] = await Promise.all([
    r.platform_order_id ? admin.from("platform_orders").select("id, order_no, external_order_id, customer_name, status, platform_status, source, ship_by_at, ordered_at, created_at, tracking_no, package_no, carrier").eq("id", r.platform_order_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("packing_sessions").select("id, status, packer_id, packer_name, started_at, finished_at, duration_sec, box_used, problem").eq("followup_case_id", r.id).order("started_at", { ascending: false }).limit(5),
  ]);
  const ord = o as Row | null;
  if (!ord) return { status: 409, body: { error: t("งานนี้ไม่ได้ผูกออเดอร์ในระบบ — แพ็คที่หน้าแพ็คไม่ได้ (เปิดงานแล้วเลือกออเดอร์ก่อน)", "This job isn't linked to an order — can't pack it here (open the job and pick the order first)") } };
  const skuIds = [...new Set(r.items.map((i) => i.sku_id).filter((x): x is string => !!x))];
  const { data: skus } = skuIds.length ? await admin.from("skus_v2").select("id, code, barcode, color_th, color, cover_image_r2_key, parent_sku_id").in("id", skuIds) : { data: [] };
  const sk = new Map(((skus ?? []) as Row[]).map((x) => [String(x.id), x]));
  const gate = r.status === "waiting_pack" || r.status === "packed" || r.status === "open"
    ? { level: r.status === "waiting_pack" ? "ok" : "warn", reasons: r.status === "waiting_pack" ? [] : [r.status === "packed" ? t("งานส่งตามนี้แพ็คไปแล้ว — แพ็คซ้ำ?", "This follow-up was already packed — pack again?") : t("งานส่งตามนี้ยังไม่กด \"ส่งเข้าคิวแพ็ค\" — แพ็คเลย?", "This follow-up isn't in the packing queue yet — pack anyway?")] }
    : { level: "block", reasons: [t(`งานส่งตามนี้ ${r.status === "cancelled" ? "ยกเลิกแล้ว" : "ส่งไปแล้ว"} — ไม่ต้องแพ็ค`, `This follow-up is ${r.status === "cancelled" ? "cancelled" : "already shipped"} — no packing needed`)] };
  return {
    status: 200,
    body: {
      order: {
        id: String(ord.id), order_no: str(ord.order_no) ?? str(ord.external_order_id), platform: r.platform, platform_code: null,
        customer_name: r.customer_name ?? str(ord.customer_name), status: String(ord.status ?? ""), platform_status: str(ord.platform_status), source: str(ord.source),
        ship_by_at: null, ordered_at: str(ord.ordered_at) ?? str(ord.created_at), tracking_no: r.reship_tracking_no, package_no: r.case_no, carrier: null,
        cod_amount: 0, packed_at: r.packed_at, packed_by_name: null, buyer_note: r.detail,
      },
      items: r.items.map((i, k) => {
        const s = i.sku_id ? sk.get(i.sku_id) : undefined;
        const codes = [...new Set([str(s?.barcode), str(s?.code), i.code || null].filter((x): x is string => !!x))];
        return {
          id: `fu${k}`, name: i.name || i.code, shop_code: null, sku_code: str(s?.code) ?? (i.code || null), color: str(s?.color_th) ?? str(s?.color), qty: i.qty,
          image_key: str(s?.cover_image_r2_key) ?? i.image_key ?? null, matched: !!s, level: s ? "sku" : "none", guessed: null, guess_code: null, box: null, codes, packaging: [], pack_set: null,
          from_set: null, from_set_name: null,
        };
      }),
      box: null, missing_box: false, notes: [], instructions: [], gift_cards: [], card_wanted: false, gifts: [],
      gate, sessions: sess ?? [], scanned_code: r.case_no ?? "",
      followup: { id: r.id, case_no: r.case_no, topic: r.topic, status: r.status, address: r.shipping_address },
      error: null,
    },
  };
}

/**
 * บันทึกแพ็คงานส่งตามเปลี่ยน (จบ / ย้อน / แก้สถานะ) → สถานะงาน
 *   แพ็คเสร็จ (done) = "แพ็คแล้ว รอเลขพัสดุ" · ย้อน/ยกเลิกบันทึก = กลับ "รอแพ็ค" (เฉพาะงานที่ยังไม่ส่ง)
 */
export async function syncFollowupFromPack(admin: Admin, caseId: string, done: boolean, me: { id: string | null; name: string | null }, sessionId: string): Promise<void> {
  const r = await followupById(admin, caseId);
  if (!r) return;
  const now = new Date().toISOString();
  let patch: Row | null = null;
  if (done && (r.status === "waiting_pack" || r.status === "open")) patch = { status: "packed", packed_at: now };
  else if (!done && r.status === "packed") patch = { status: "waiting_pack", packed_at: null };
  if (!patch) return;
  await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", caseId);
  await writeAudit(admin, {
    action: done ? "followup.packed" : "followup.unpacked", entityType: ENTITY, entityId: caseId, actorId: me.id, actorName: me.name,
    metadata: { code: r.case_no, session_id: sessionId, changes: auditDiff({ status: r.status, packed_at: r.packed_at }, patch) },
  });
}

/* ───────────── สรุปรายเดือน (ข้อเสนอ 4) ───────────── */

export async function loadFollowupReport(admin: Admin, month: string | null): Promise<{ month: string; report: FollowupReport }> {
  const range = monthRangeBkk(month);
  const { data } = await admin.from(ENTITY).select("id, status, topic, source, followup_items, packing_session_id, platform_order_id, created_at")
    .eq("kind", FOLLOWUP_KIND).is("deleted_at", null).gte("created_at", range.from).lt("created_at", range.to).limit(2000);
  const rows = (data ?? []) as Row[];
  // คนแพ็คออเดอร์เดิม: บันทึกแพ็คที่ผูกไว้ (งานที่เปิดเอง) ไม่มี = บันทึกแพ็คเสร็จล่าสุดของออเดอร์เดิม
  const sessIds = [...new Set(rows.map((r) => str(r.packing_session_id)).filter((x): x is string => !!x))];
  const orderIds = [...new Set(rows.filter((r) => !r.packing_session_id && r.platform_order_id).map((r) => String(r.platform_order_id)))];
  const packerBySess = new Map<string, string | null>(), packerByOrder = new Map<string, string | null>();
  for (let i = 0; i < sessIds.length; i += 200) {
    const { data: s } = await admin.from("packing_sessions").select("id, packer_name").in("id", sessIds.slice(i, i + 200));
    for (const x of (s ?? []) as Row[]) packerBySess.set(String(x.id), str(x.packer_name));
  }
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data: s } = await admin.from("packing_sessions").select("order_id, packer_name, finished_at").eq("status", "done").is("followup_case_id", null).in("order_id", orderIds.slice(i, i + 200)).order("finished_at", { ascending: false });
    for (const x of (s ?? []) as Row[]) if (!packerByOrder.has(String(x.order_id))) packerByOrder.set(String(x.order_id), str(x.packer_name));
  }
  const report = buildFollowupReport(rows.map((r) => ({
    status: String(r.status), topic: str(r.topic), source: str(r.source), items: cleanFollowupItems(r.followup_items), created_at: String(r.created_at),
    packer: r.packing_session_id ? packerBySess.get(String(r.packing_session_id)) ?? null : r.platform_order_id ? packerByOrder.get(String(r.platform_order_id)) ?? null : null,
  })));
  return { month: range.month, report };
}

export { isFollowupNo };
