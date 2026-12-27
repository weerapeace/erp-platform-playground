/**
 * 🔒 งานพิเศษของออเดอร์ฝั่งเซิร์ฟเวอร์ (คู่กับ lib/packing-special) — โหลดคำสั่งพิเศษ + การ์ด + สถานะติ๊ก จากที่เดียว
 * ใช้โดย /api/packing (เปิดออเดอร์ · คิว · ติ๊ก · ปลดล็อก · จบ/แก้บันทึก) · โหลดไม่ได้ = throw (ห้ามเดาว่าไม่มีงานพิเศษ)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { classifyNote } from "@/lib/gift-card-design";
import { noteGiftWants } from "@/lib/order-buyer-note";
import { instructionAddress, type CommandDetail } from "@/lib/order-ops";
import { packSpecialItems, type SpecialItem } from "@/lib/packing";
import { cleanPackClipConfig, PACK_CLIP_CONFIG_KEY } from "@/lib/packing-config";
import { cleanSpecialState, emptySpecialState, mergeSpecialStates, type SpecialState } from "@/lib/packing-special";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

const INS_COLS = "id, platform_order_id, order_no, commands, command_details, engrave, engrave_text, engrave_type, engrave_position, note, status, is_trial";
/** ช่องของ platform_orders ที่ต้องใช้ (หมายเหตุลูกค้า → ขอการ์ดไหม) */
export const SPECIAL_ORDER_COLS = "id, order_no, external_order_id, raw->>buyer_message, shopee_note:raw->shopee->>message_to_seller, ls_note:raw->line_shopping->>remarkBuyer, raw->>note";
export const orderBuyerNote = (o: Row): string | null => str(o.buyer_message) ?? str(o.shopee_note) ?? str(o.ls_note) ?? str(o.note);

export type OrderSpecial = {
  instructions: { id: string; commands: string[]; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; note: string | null; status: string; is_trial: boolean; address: string | null }[];
  gift_cards: { id: string; message: string | null; done: boolean }[];
  card_wanted: boolean;
  /** ลูกค้าขอห่ออย่างเดียว (ไม่ได้ขอการ์ด) → ป้ายหน้าแพ็กเป็น "ห่อ" */
  wrap_only: boolean;
  state: SpecialState;
};

const must = <T,>(r: { data: T[] | null; error: { message: string } | null }): T[] => { if (r.error) throw new Error(r.error.message); return r.data ?? []; };

/** งานพิเศษของหลายออเดอร์ — คำสั่งผูกด้วย id ออเดอร์ หรือเลขออเดอร์ · ไม่รวมบันทึกงานส่งของตามไป */
export async function loadOrdersSpecial(admin: Admin, orders: Row[]): Promise<Map<string, OrderSpecial>> {
  const out = new Map<string, OrderSpecial>();
  const noToId = new Map<string, string>();
  for (const o of orders) {
    const note = orderBuyerNote(o), wants = noteGiftWants(note);
    out.set(String(o.id), { instructions: [], gift_cards: [], card_wanted: classifyNote(note).card, wrap_only: wants.wrap && !wants.card, state: emptySpecialState() });
    for (const n of [str(o.order_no), str(o.external_order_id)]) if (n) noToId.set(n, String(o.id));
  }
  const ids = [...out.keys()], nos = [...noToId.keys()];
  const chunks = <T,>(a: T[]) => Array.from({ length: Math.ceil(a.length / 150) }, (_, i) => a.slice(i * 150, i * 150 + 150));
  const [byNo, byId, cards, sess] = await Promise.all([
    Promise.all(chunks(nos).map(async (p) => must<Row>(await admin.from("order_instructions").select(INS_COLS).in("order_no", p).is("deleted_at", null)))),
    Promise.all(chunks(ids).map(async (p) => must<Row>(await admin.from("order_instructions").select(INS_COLS).in("platform_order_id", p).is("deleted_at", null)))),
    Promise.all(chunks(ids).map(async (p) => must<Row>(await admin.from("order_gift_cards").select("id, platform_order_id, message, printed_at, hand_written_at").in("platform_order_id", p).is("deleted_at", null)))),
    Promise.all(chunks(ids).map(async (p) => must<Row>(await admin.from("packing_sessions").select("order_id, special:checks->special").in("order_id", p).is("followup_case_id", null).not("checks->special", "is", null)))),
  ]);
  const seen = new Set<string>();
  for (const r of [...byId.flat(), ...byNo.flat()]) {
    if (seen.has(String(r.id))) continue;
    seen.add(String(r.id));
    const oid = str(r.platform_order_id);
    const target = (oid ? out.get(oid) : undefined) ?? out.get(noToId.get(String(r.order_no ?? "")) ?? "");
    target?.instructions.push({
      id: String(r.id), commands: Array.isArray(r.commands) ? (r.commands as string[]) : [], engrave: r.engrave === true,
      engrave_text: str(r.engrave_text), engrave_type: str(r.engrave_type), engrave_position: str(r.engrave_position),
      note: str(r.note), status: String(r.status ?? "todo"), is_trial: r.is_trial === true,
      address: instructionAddress(r.command_details as Record<string, CommandDetail> | null),
    });
  }
  // ลำดับคงที่ทุกครั้งที่โหลด (การ์ด "งานพิเศษเสร็จ" ติ๊กตามลำดับ)
  for (const r of cards.flat()) out.get(String(r.platform_order_id))?.gift_cards.push({ id: String(r.id), message: str(r.message), done: !!(r.printed_at || r.hand_written_at) });
  for (const v of out.values()) { v.instructions.sort((a, b) => a.id.localeCompare(b.id)); v.gift_cards.sort((a, b) => a.id.localeCompare(b.id)); }
  const states = new Map<string, SpecialState[]>();
  for (const r of sess.flat()) { const k = String(r.order_id); (states.get(k) ?? states.set(k, []).get(k)!).push(cleanSpecialState(r.special)); }
  for (const [k, l] of states) { const v = out.get(k); if (v) v.state = mergeSpecialStates(l); }
  return out;
}

export async function loadOrderSpecial(admin: Admin, order: Row): Promise<OrderSpecial> {
  return (await loadOrdersSpecial(admin, [order])).get(String(order.id))!;
}
export async function loadOrderSpecialById(admin: Admin, orderId: string): Promise<OrderSpecial> {
  const { data, error } = await admin.from("platform_orders").select(SPECIAL_ORDER_COLS).eq("id", orderId).maybeSingle();
  if (error || !data) throw new Error(error?.message ?? "order not found");
  return loadOrderSpecial(admin, data as Row);
}
export const orderSpecialItems = (o: OrderSpecial, lang: "th" | "en" = "th"): SpecialItem[] => packSpecialItems(o.instructions, o.gift_cards, o.card_wanted, lang, o.wrap_only);

/** สวิตช์กลาง "ล็อกจนกว่างานพิเศษเสร็จ" (ตั้งค่าสถานีแพ็ค) — อ่านไม่ได้ = ถือว่าเปิด */
export async function loadSpecialLock(admin: Admin): Promise<boolean> {
  const { data } = await admin.from("ui_config").select("value").eq("key", PACK_CLIP_CONFIG_KEY).maybeSingle();
  return cleanPackClipConfig((data as { value?: unknown } | null)?.value).specialLock;
}
