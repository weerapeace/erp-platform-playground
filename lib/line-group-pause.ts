/**
 * พักแจ้งเตือน LINE รายกลุ่ม (ของกลาง · pure ใช้ได้ทั้งหน้าจอและ server) — เจ้าของขอ 2027-01-01 แบบ A
 *   เก็บก้อนเดียวที่ china_app_settings skey LINE_GROUP_PAUSE_KEY = { "<group id จริง>": { until: ISO | null, at, by } }
 *   ผูกกับ "กลุ่มจริง" ไม่ใช่ช่อง (slot) → หลายช่องที่ใช้กลุ่มเดียวกัน ปิดครั้งเดียวเงียบทั้งกลุ่ม
 *   until = null → จนกว่าจะเปิดเอง · เลยเวลา until = เปิดเอง (ตัดสินตอนอ่าน ไม่ต้องมีตัวตั้งเวลา)
 *   แยกจาก line_config เพราะ webhook เขียนก้อนนั้นทับบ่อย (กันสวิตช์หาย)
 * ด่านจริงอยู่ที่ linePush (lib/line-send) ทุกข้อความเข้ากลุ่มผ่านที่นั่น · อ่าน/เขียน DB = lib/line-group-pause-server
 */
import { LINE_ALL_SLOTS, LINE_SLOTS, type LineSlotKey } from "@/lib/line-registry";

export const LINE_GROUP_PAUSE_KEY = "line_group_pause";

export type LineGroupPause = { until: string | null; at?: string; by?: string | null };
export type LineGroupPauseMap = Record<string, LineGroupPause>;
export type PauseMode = "1h" | "tomorrow" | "manual";

/** กลุ่ม/ห้อง LINE (ไม่ใช่คนรายตัว) */
export const isLineGroupId = (id: unknown): id is string => typeof id === "string" && /^[CR][0-9a-zA-Z]{6,}$/.test(id);

/** เหลือเฉพาะกลุ่มที่ "ยังพักอยู่ตอนนี้" (เลยเวลา/รูปแบบผิด = ตัดทิ้ง) */
export function activePauses(raw: unknown, now: number = Date.now()): LineGroupPauseMap {
  const out: LineGroupPauseMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isLineGroupId(id) || !v || typeof v !== "object") continue;
    const p = v as Record<string, unknown>;
    const until = typeof p.until === "string" ? p.until : null;
    if (until !== null && !(Date.parse(until) > now)) continue;
    out[id] = { until, at: typeof p.at === "string" ? p.at : undefined, by: typeof p.by === "string" ? p.by : null };
  }
  return out;
}

const BKK = 7 * 3600_000, DAY = 86400_000;
/** เวลาเปิดกลับตามตัวเลือก — "tomorrow" = 08:00 ของวันพรุ่งนี้เวลาไทย */
export function pauseUntil(mode: PauseMode, now: number = Date.now()): string | null {
  if (mode === "1h") return new Date(now + 3600_000).toISOString();
  if (mode === "tomorrow") return new Date((Math.floor((now + BKK) / DAY) + 1) * DAY + 8 * 3600_000 - BKK).toISOString();
  return null;
}

/** กลุ่มจริง 1 กลุ่ม + ช่อง (slot) ที่ใช้กลุ่มนี้ */
export type LineGroupRow = { id: string; slots: LineSlotKey[]; main: boolean };

/** รวมช่องที่ชี้กลุ่มเดียวกันเป็นแถวเดียว · กลุ่มหลักต่อท้าย (ถ้าไม่ซ้ำกับช่องไหน) */
export function lineGroupRows(groups: Record<string, string> | undefined, mainId: string | undefined): LineGroupRow[] {
  const by = new Map<string, LineGroupRow>();
  const put = (id: string) => { const r = by.get(id) ?? { id, slots: [], main: false }; by.set(id, r); return r; };
  for (const s of LINE_ALL_SLOTS) { const id = groups?.[s]?.trim(); if (isLineGroupId(id)) put(id).slots.push(s); }
  if (isLineGroupId(mainId)) put(mainId).main = true;
  return [...by.values()];
}

const CREATIVE_SLOTS: ReadonlySet<LineSlotKey> = new Set<LineSlotKey>(["creative", "design_intake", "design_idea"]);
/** หัวหน้าครีเอทีฟ (ไม่ใช่แอดมิน) ปิดได้เฉพาะกลุ่มที่ใช้กับงานครีเอทีฟล้วน */
export const creativeOwnsGroup = (r: LineGroupRow): boolean => !r.main && r.slots.length > 0 && r.slots.every((s) => CREATIVE_SLOTS.has(s));

const SLOT_EN: Record<LineSlotKey, string> = {
  production: "Production group", qc: "QC group", purchase_request: "Purchase request group", purchase_order: "Purchase order group",
  goods_receipt: "Goods receipt group", purchase_capture: "Order photo group", creative: "Creative group", design_intake: "Design hand-in group",
  design_idea: "Idea group", bills: "China bills group", transfers: "Transfers / rate group", webshop: "Web shop group", cats: "Cats group",
  online_receive: "Online receiving group", lay_customer: "Fabric layout customer group", problem_intake: "Order problem group",
  security: "Security alert group", shop_connection: "Shop connection alert group",
};
/** ชื่อช่องแบบสั้น (ตัดคำอธิบายในวงเล็บ) */
export const lineSlotName = (s: LineSlotKey): { th: string; en: string } => ({ th: LINE_SLOTS[s].label.replace(/\s*\(.*$/, ""), en: SLOT_EN[s] });
