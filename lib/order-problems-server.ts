/**
 * ⚠️ เรื่องปัญหา (ออเดอร์ส่งผิด / สินค้ามีปัญหา) — ฝั่งเซิร์ฟเวอร์ (ใช้ที่ app/api/order-ops/problems + สถานีรับคืน)
 * อ่าน: platform_orders / platform_order_items (ไม่แก้) · chat_conversations / chat_messages (ข้อเสนอ 2 · อ่านอย่างเดียว)
 *       packing_sessions (ใครแพ็ก · ข้อเสนอ 7)
 * เขียน: after_sales_cases kind "problem" เท่านั้น (ที่ route) — ไม่แตะสต็อก ไม่สร้างออเดอร์ ไม่ส่งอะไรขึ้นร้าน
 * ต้องเรียกด้วย supabaseAdmin หลังตรวจสิทธิ์แล้ว
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanOrderNo } from "@/lib/order-ops";
import { lookupByOrderId, type ReturnLookup } from "@/lib/order-returns-server";
import { ordersForConversation, type ChatOrder } from "@/lib/chat/orders";
import type { ChatAttachment, ChatChannel } from "@/lib/chat/types";
import { AWAITS_RETURN, cleanProblemItems, type ProblemItem, type ProblemParentMap, type ProblemReportCase } from "@/lib/order-problems";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

export const PROBLEM_COLS = "id, kind, platform_order_id, order_no, platform, customer_name, customer_phone, status, problem_type, problem_items, detail, note, evidence, "
  + "return_tracking_no, reship_tracking_no, reshipped_at, received_at, received_by_name, chat_conversation_id, return_case_id, repair_case_id, source, created_at, updated_at, created_by_name, deleted_at";

export type ProblemRow = {
  id: string;
  platform_order_id: string | null;
  order_no: string;
  platform: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  status: string;
  problem_type: string | null;
  problem_items: ProblemItem[];
  detail: string | null;
  note: string | null;
  evidence: { photos?: string[]; chat_images?: string[] } | null;
  return_tracking_no: string | null;
  reship_tracking_no: string | null;
  reshipped_at: string | null;
  received_at: string | null;
  received_by_name: string | null;
  chat_conversation_id: string | null;
  return_case_id: string | null;
  repair_case_id: string | null;
  source: string | null;
  created_at: string;
  updated_at: string | null;
  created_by_name: string | null;
};

export function toProblemRow(r: Row): ProblemRow {
  return {
    id: String(r.id), platform_order_id: str(r.platform_order_id), order_no: String(r.order_no ?? "-"), platform: str(r.platform),
    customer_name: str(r.customer_name), customer_phone: str(r.customer_phone), status: String(r.status ?? "open"), problem_type: str(r.problem_type),
    problem_items: cleanProblemItems(r.problem_items), detail: str(r.detail), note: str(r.note),
    evidence: r.evidence && typeof r.evidence === "object" ? (r.evidence as ProblemRow["evidence"]) : null,
    return_tracking_no: str(r.return_tracking_no), reship_tracking_no: str(r.reship_tracking_no), reshipped_at: str(r.reshipped_at),
    received_at: str(r.received_at), received_by_name: str(r.received_by_name), chat_conversation_id: str(r.chat_conversation_id),
    return_case_id: str(r.return_case_id), repair_case_id: str(r.repair_case_id), source: str(r.source),
    created_at: String(r.created_at), updated_at: str(r.updated_at), created_by_name: str(r.created_by_name),
  };
}

export async function listProblems(admin: Admin): Promise<ProblemRow[]> {
  const { data, error } = await admin.from("after_sales_cases").select(PROBLEM_COLS).eq("kind", "problem").is("deleted_at", null)
    .order("created_at", { ascending: false }).limit(1000);
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map(toProblemRow);
}

export async function problemById(admin: Admin, id: string): Promise<Row | null> {
  const { data } = await admin.from("after_sales_cases").select(PROBLEM_COLS).eq("id", id).maybeSingle();
  return (data as unknown as Row | null) ?? null;
}

/** ค้นออเดอร์จากเลขที่แยกได้ (ลองทีละตัว: เลขออเดอร์ / เลขออเดอร์บนร้าน / เลขพัสดุ) */
export async function findOrderByCodes(admin: Admin, raw: string[]): Promise<{ hit: ReturnLookup | null; code: string | null }> {
  const codes = [...new Set(raw.map((c) => cleanOrderNo(c)).filter((c) => c && c.length >= 6))].slice(0, 8);
  if (!codes.length) return { hit: null, code: null };
  const v = [...new Set(codes.flatMap((c) => [c, c.toUpperCase()]))].map((x) => `"${x.replace(/"/g, "")}"`).join(",");
  const { data } = await admin.from("platform_orders").select("id, source, order_no, external_order_id, tracking_no")
    .or(`order_no.in.(${v}),external_order_id.in.(${v}),tracking_no.in.(${v})`).order("created_at", { ascending: false }).limit(20);
  const rows = (data ?? []) as Row[];
  for (const c of codes) {
    const U = c.toUpperCase();
    const match = rows.filter((r) => [r.order_no, r.external_order_id, r.tracking_no].some((x) => String(x ?? "").toUpperCase() === U));
    if (!match.length) continue;
    const o = match.find((r) => r.source !== "email") ?? match[0];
    return { hit: await lookupByOrderId(admin, String(o.id)), code: c };
  }
  return { hit: null, code: null };
}

/** เรื่องปัญหาที่ยังรอของจากลูกค้าของออเดอร์นี้ (สถานีรับคืน · ข้อเสนอ 4) */
export async function awaitingProblemForOrder(admin: Admin, orderId: string): Promise<Row | null> {
  const { data } = await admin.from("after_sales_cases").select(PROBLEM_COLS).eq("kind", "problem").eq("platform_order_id", orderId)
    .in("status", AWAITS_RETURN).is("deleted_at", null).order("created_at", { ascending: false }).limit(1);
  return ((data ?? []) as unknown as Row[])[0] ?? null;
}

/** ยิงเลขพัสดุที่ลูกค้าส่งกลับ → เรื่องปัญหา (เลขนี้ไม่อยู่ในออเดอร์ จึงต้องค้นจากเรื่อง) */
export async function problemByReturnTracking(admin: Admin, code: string): Promise<Row | null> {
  const c = cleanOrderNo(code);
  if (!c || c.length < 6) return null;
  const { data } = await admin.from("after_sales_cases").select(PROBLEM_COLS).eq("kind", "problem").in("return_tracking_no", [...new Set([c, c.toUpperCase()])])
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(1);
  return ((data ?? []) as unknown as Row[])[0] ?? null;
}

export type ChatContext = {
  conversation: { id: string; channel: ChatChannel; customer_name: string | null };
  text: string;                     // ข้อความจากลูกค้าล่าสุด (เก่า → ใหม่)
  images: string[];                 // รูปที่ลูกค้าส่ง (คีย์ R2 chat/…)
  orders: ChatOrder[];              // ออเดอร์ที่ระบบจับคู่ห้องนี้ได้
};

/** ข้อความ + รูปจากห้องแชท (ข้อเสนอ 2) — อ่านอย่างเดียว */
export async function chatContext(admin: Admin, convId: string): Promise<ChatContext | null> {
  const { data: c } = await admin.from("chat_conversations").select("id, channel, brand_id, customer_name").eq("id", convId).maybeSingle();
  const conv = c as { id: string; channel: ChatChannel; brand_id: string | null; customer_name: string | null } | null;
  if (!conv) return null;
  const { data: msgs } = await admin.from("chat_messages").select("direction, text, attachments, sent_at").eq("conversation_id", convId)
    .order("sent_at", { ascending: false }).limit(60);
  const list = ((msgs ?? []) as Row[]).reverse();
  const lists = list.map((m) => (Array.isArray(m.attachments) ? m.attachments : []) as ChatAttachment[]);
  const inbound = list.filter((m) => m.direction === "in");
  const text = inbound.map((m) => str(m.text)).filter(Boolean).slice(-15).join("\n");
  const images = inbound.flatMap((m) => ((Array.isArray(m.attachments) ? m.attachments : []) as ChatAttachment[]))
    .filter((a): a is Extract<ChatAttachment, { kind: "image" }> => a.kind === "image" && typeof a.key === "string" && a.key.startsWith("chat/"))
    .map((a) => a.key).slice(-12);
  const orders = await ordersForConversation(admin as Parameters<typeof ordersForConversation>[0], conv, lists).catch(() => [] as ChatOrder[]);
  return { conversation: { id: conv.id, channel: conv.channel, customer_name: conv.customer_name }, text, images, orders };
}

/** รหัสลูกของเรื่อง "สินค้ามีปัญหา" → รุ่น (Parent SKU) สำหรับรายงานรายรุ่น (ข้อเสนอ 11) */
export async function loadProblemParents(admin: Admin, cases: ProblemReportCase[]): Promise<ProblemParentMap> {
  const codes = [...new Set(cases.filter((c) => c.problem_type === "defect").flatMap((c) => c.items.map((i) => i.sku_code)).filter(Boolean) as string[])];
  const out: ProblemParentMap = new Map();
  if (!codes.length) return out;
  const pid = new Map<string, string>();
  for (let i = 0; i < codes.length; i += 200) {
    const { data } = await admin.from("skus_v2").select("code, parent_sku_id").in("code", codes.slice(i, i + 200));
    for (const r of (data ?? []) as Row[]) if (r.parent_sku_id) pid.set(String(r.code), String(r.parent_sku_id));
  }
  const ids = [...new Set(pid.values())];
  const meta = new Map<string, { code: string; name: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from("parent_skus_v2").select("id, code, name_th").in("id", ids.slice(i, i + 200));
    for (const r of (data ?? []) as Row[]) meta.set(String(r.id), { code: str(r.code) ?? "-", name: str(r.name_th) });
  }
  for (const [code, id] of pid) { const m = meta.get(id); if (m) out.set(code, { id, code: m.code, name: m.name }); }
  return out;
}

/** เรื่องปัญหาในช่วงวันที่ + คนแพ็ก (รายงานส่งผิดบ่อย · ข้อเสนอ 7) */
export async function loadProblemReportCases(admin: Admin, fromIso: string, toIso: string): Promise<ProblemReportCase[]> {
  const { data } = await admin.from("after_sales_cases").select("id, order_no, platform, problem_type, status, created_at, problem_items, platform_order_id")
    .eq("kind", "problem").is("deleted_at", null).gte("created_at", fromIso).lt("created_at", toIso).limit(3000);
  const rows = (data ?? []) as Row[];
  const orderIds = [...new Set(rows.map((r) => str(r.platform_order_id)).filter(Boolean) as string[])];
  const packs = new Map<string, { packer: string | null; at: string | null; clip: boolean }>();
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data: ps } = await admin.from("packing_sessions").select("order_id, packer_name, finished_at, clip, status")
      .in("order_id", orderIds.slice(i, i + 200)).not("finished_at", "is", null).not("status", "in", "(voided,abandoned)").order("finished_at", { ascending: true });
    for (const p of (ps ?? []) as Row[]) packs.set(String(p.order_id), { packer: str(p.packer_name), at: str(p.finished_at), clip: !!p.clip });   // ใหม่สุดทับ
  }
  return rows.map((r) => {
    const pk = r.platform_order_id ? packs.get(String(r.platform_order_id)) : undefined;
    return {
      id: String(r.id), order_no: String(r.order_no ?? "-"), platform: str(r.platform), problem_type: str(r.problem_type), status: String(r.status),
      created_at: String(r.created_at), items: cleanProblemItems(r.problem_items), packer: pk?.packer ?? null, packed_at: pk?.at ?? null, has_clip: !!pk?.clip,
    };
  });
}
