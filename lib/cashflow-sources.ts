/**
 * ที่มาของเงินเข้า-ออก (กระแสเงินสด › ตั้งค่า) — ทะเบียนแหล่ง + ค่าที่ผู้ใช้เลือก "เข้า / ออก / ไม่นับ"
 *
 * ใช้ที่ไหน:
 *   - lib/cashflow-server.ts `loadCashflow()` เรียก `applySourceMap()` ตอนท้าย → หน้ากระแสเงินสด · กระดาน · cron เตือนเงินจะขาด
 *     ได้ยอดชุดเดียวกันหมด (ยอดทุกหน้าตรงกัน — สเปกการเงินข้อ 0.7)
 *   - components/cashflow/cash-sources-panel.tsx (หน้าตั้งค่า) · API /api/cashflow/sources (บันทึก)
 *
 * เก็บที่ไหน: china_app_settings (ที่เก็บค่าตั้งกลาง key/value) — ไม่มีตารางใหม่
 *   skey "cashflow_source_map"      → { [sourceId]: { dir, confirmed, by, at } }  ชุดเดียวทั้งกลุ่ม
 *   skey "cashflow_source_requests" → คำขอเพิ่มที่มาของเงิน (รอคนทำระบบ · ไม่นับยอด)
 *
 * กติกา:
 *   - แหล่งเดิม 9 แหล่ง + ค่าสมัครแอป (`legacy`) ยังไม่เคยเลือก = นับตามทิศปกติ (ขึ้นเว็บแล้วยอดไม่เปลี่ยน)
 *     ค่าสมัครแอป (Subscription) นับเป็นเงินออกเป็นค่าเริ่มต้น (สเปกการเงินข้อ 3 · เจ้าของเลือก 2026-12-08) — ใครเลือกไว้แล้วยังใช้ค่าที่เลือก
 *   - แหล่งใหม่ (ออเดอร์ร้านค้าต่อบริษัท · ที่จะเพิ่มทีหลัง) ยังไม่เลือก = ไม่นับ และขึ้นป้าย "ใหม่"
 *   - เลือกผิดทิศ (เช่น ใบซื้อ → เงินเข้า) = ไม่นับจนกว่าจะกดยืนยัน (`confirmed`) · ยืนยันแล้ว = กลับทิศรายการ
 *   - ไม่นับ = ตัดรายการของแหล่งนั้นทิ้งทั้งหมด
 *
 * pure (import แค่ชนิดข้อมูล) — ใช้ได้ทั้งเซิร์ฟเวอร์และหน้าเว็บ · เทสต์ lib/__tests__/cashflow-sources.test.ts
 */
import type { CashflowDirection, CashflowEvent } from "./cashflow";

export const SOURCE_MAP_KEY = "cashflow_source_map";
export const SOURCE_REQUESTS_KEY = "cashflow_source_requests";

export type SourceChoice = CashflowDirection | "off";

export type SourceDef = {
  /** รหัสแหล่ง — แหล่งที่ผูกเหตุการณ์ = ชื่อ CashflowSource · ก้อนร้านค้า = "shop_orders:<companyId>" */
  id: string;
  label: string;
  /** ทิศปกติ — ใช้ตรวจ "เลือกผิดทิศ" */
  normal: CashflowDirection;
  /** หน้าต้นทาง (ชื่อเป็นลิงก์) */
  href: string;
  /** หมายเหตุบรรทัดเดียว (กด "ดูต่อ") */
  note: string;
  /** แหล่งเดิมก่อนมีหน้านี้ → ยังไม่เลือก = นับตามปกติ · false = แหล่งใหม่ ยังไม่เลือก = ไม่นับ */
  legacy: boolean;
  /** ยังไม่มียอดในระบบ (รอข้อมูล) — เลือกไว้ล่วงหน้าได้ แต่ยังไม่มีรายการให้นับ */
  waiting?: boolean;
  /** ร้าน/ช่องทางในก้อน (ก้อนออเดอร์ร้านค้า) */
  members?: string[];
  /** ลำดับ "ตามระบบ" */
  order: number;
};

/** ทะเบียนแหล่งที่ผูกกับรายการเงินใน loadCashflow — เพิ่มแหล่งใหม่ = เพิ่มที่นี่ (legacy:false → เด้งเป็น "ใหม่" เอง) */
export const BASE_SOURCES: SourceDef[] = [
  { id: "sales_order",    label: "ใบขาย / ค้างรับลูกค้า", normal: "in",  href: "/sales-orders",        legacy: true, order: 10,
    note: "ใบขายที่ยืนยันแล้วและยังไม่ได้รับเงิน · ใบที่ดึงเข้าใบวางบิลแล้วไม่นับซ้ำ" },
  { id: "billing_note",   label: "ใบวางบิล",              normal: "in",  href: "/billing-notes",       legacy: true, order: 20,
    note: "ใบวางบิลที่ยังไม่ได้รับเงิน ใช้วันครบกำหนดจริง" },
  { id: "purchase_order", label: "ใบซื้อ (PO) ร้านค้า",    normal: "out", href: "/purchasing/po-list",  legacy: true, order: 30,
    note: "ใบซื้อที่ยังไม่จ่าย · ใบหยวนคูณเรตบิลจีนล่าสุด" },
  { id: "china",          label: "บิลโอนเงินจีน",          normal: "out", href: "/app/china-pay",       legacy: true, order: 40,
    note: "บิลที่ยังไม่โอน ไม่รวมบิลยกเลิก" },
  { id: "payroll",        label: "เงินเดือน",              normal: "out", href: "/payroll/payments",    legacy: true, order: 50,
    note: "รอบที่อนุมัติแล้วยังไม่จ่าย + ประมาณการเดือนที่ยังไม่ได้ทำรอบ" },
  { id: "loan",           label: "งวดเงินกู้",             normal: "out", href: "/loan-installments",   legacy: true, order: 60,
    note: "งวดผ่อนที่ยังไม่ตัดยอด" },
  { id: "card",           label: "บัตร / หนี้อื่น",         normal: "out", href: "/debt-cards",          legacy: true, order: 70,
    note: "ยอดตามใบแจ้งยอดบัตร และหนี้อื่นที่ลงไว้" },
  { id: "od_interest",    label: "ดอกเบี้ย OD",            normal: "out", href: "/od-facilities",       legacy: true, order: 80,
    note: "ดอกเบี้ยประมาณรายเดือนของวงเงิน OD" },
  { id: "manual",         label: "รายจ่ายประจำ (ค่าเช่า น้ำไฟ ภาษี ประกันสังคม)", normal: "out", href: "/cashflow", legacy: true, order: 90,
    note: "รายการที่กรอกเองในส่วน \"รายจ่าย/รายรับประจำ\" ด้านบน · รายการรับประจำยังนับเป็นเงินเข้าตามที่กรอก" },
  { id: "subscription",   label: "ค่าสมัครแอป (Subscription)", normal: "out", href: "/subscriptions",   legacy: true, order: 100,
    note: "รอบต่ออายุถัดไปของรายการงานที่ใช้อยู่ (รายเดือน/รายปี) รวมตัวที่กำลังยกเลิก · ไม่รวมรายการส่วนตัวและซื้อขาด · เงินต่างประเทศคูณเรตของแอป Subscription" },
];

/** ร้านในก้อนออเดอร์ร้านค้า — ทั้ง หลุยส์ และ ISG ขายครบทุกช่องทาง (เจ้าของยืนยัน 2026-12-08 · สเปกข้อ 12.1) */
export const SHOP_CHANNELS = ["Shopee", "Lazada (LazMall)", "TikTok Shop", "LINE Shopping", "เว็บไซต์"];

/** ก้อน "ออเดอร์ร้านค้า" ต่อบริษัท — สร้างจากทะเบียนบริษัท (บริษัทใหม่ = ก้อนใหม่เด้งขึ้นเอง) */
export function shopOrderSources(companies: { id: string; name: string; code?: string }[]): SourceDef[] {
  return companies.map((c, i) => ({
    id: `shop_orders:${c.id}`,
    label: `ออเดอร์ร้านค้า · ${c.name}`,
    normal: "in" as const,
    href: "/master/channel-portal",
    legacy: false,
    waiting: true,
    members: SHOP_CHANNELS,
    order: 200 + i,
    note: "ยังไม่มียอดเงินเข้าตามรอบโอนของแต่ละแพลตฟอร์ม — เลือกไว้ก่อนได้ ยังไม่มีรายการให้นับ",
  }));
}

export type SourceMapEntry = { dir: SourceChoice; confirmed?: boolean; by?: string | null; at?: string | null };
export type SourceMap = Record<string, SourceMapEntry>;

export function cleanSourceMap(raw: unknown): SourceMap {
  const out: SourceMap = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object" || k.length > 120) continue;
    const r = v as Record<string, unknown>;
    if (r.dir !== "in" && r.dir !== "out" && r.dir !== "off") continue;
    out[k] = {
      dir: r.dir,
      confirmed: r.confirmed === true,
      by: typeof r.by === "string" ? r.by : null,
      at: typeof r.at === "string" ? r.at : null,
    };
  }
  return out;
}

/** สถานะของแหล่ง ณ ตอนนี้ */
export type SourceState =
  | "counted"        // นับอยู่ (ตามทิศที่เลือก/ทิศปกติ)
  | "off"            // ผู้ใช้เลือกไม่นับ
  | "unchosen"       // แหล่งใหม่ ยังไม่เลือก = ไม่นับ
  | "wrong_pending"; // เลือกผิดทิศ รอยืนยัน = ไม่นับ

export type ResolvedSource = {
  /** ทิศที่เลือก (null = ยังไม่เคยเลือก) */
  choice: SourceChoice | null;
  /** ทิศที่นับจริง (null = ไม่นับ) */
  effective: CashflowDirection | null;
  state: SourceState;
  /** เลือกทิศตรงข้ามกับปกติ */
  wrongDir: boolean;
};

export function resolveSource(def: Pick<SourceDef, "normal" | "legacy">, entry: SourceMapEntry | undefined): ResolvedSource {
  if (!entry) {
    return def.legacy
      ? { choice: null, effective: def.normal, state: "counted", wrongDir: false }
      : { choice: null, effective: null, state: "unchosen", wrongDir: false };
  }
  if (entry.dir === "off") return { choice: "off", effective: null, state: "off", wrongDir: false };
  const wrongDir = entry.dir !== def.normal;
  if (wrongDir && !entry.confirmed) return { choice: entry.dir, effective: null, state: "wrong_pending", wrongDir };
  return { choice: entry.dir, effective: entry.dir, state: "counted", wrongDir };
}

/** แหล่งของรายการเงิน 1 รายการ (ตอนนี้ = ชื่อ source ตรง ๆ) */
export const eventSourceId = (e: Pick<CashflowEvent, "source">): string => e.source;

/**
 * กรอง/กลับทิศรายการตามที่เลือก
 *  - ไม่นับ / ยังไม่เลือก (แหล่งใหม่) / ผิดทิศรอยืนยัน → ตัดทิ้ง
 *  - ยืนยันทิศตรงข้ามปกติ → กลับทิศทุกรายการของแหล่งนั้น (รายการประจำที่เป็นรายรับก็กลับด้วย — ตั้งใจให้ตรงที่ผู้ใช้ยืนยัน)
 *  - แหล่งที่ไม่อยู่ในทะเบียน → ไม่นับ (กันรายการโผล่เงียบ ๆ ก่อนมีคนเลือก)
 */
export function applySourceMap(events: CashflowEvent[], defs: SourceDef[], map: SourceMap): CashflowEvent[] {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const out: CashflowEvent[] = [];
  for (const e of events) {
    const def = byId.get(eventSourceId(e));
    if (!def) continue;
    const r = resolveSource(def, map[def.id]);
    if (!r.effective) continue;
    out.push(r.effective === def.normal ? e : { ...e, direction: e.direction === "in" ? "out" : "in" });
  }
  return out;
}

/** แถวที่หน้าตั้งค่าใช้ — ยอดเป็นยอดดิบในช่วงที่โหลด (ก่อนกรอง) เพื่อให้เห็นว่า "ถ้านับ จะเป็นเท่าไร" */
export type SourceRow = SourceDef & ResolvedSource & {
  amount: number;
  count: number;
  /** ยอดต่อเดือนโดยประมาณ (เฉพาะแหล่งที่มี เช่น Subscription) */
  monthly?: number | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
};

export function buildSourceRows(
  defs: SourceDef[], map: SourceMap, rawEvents: CashflowEvent[], extra: Record<string, { monthly?: number | null }> = {},
): SourceRow[] {
  const sums = new Map<string, { amount: number; count: number }>();
  for (const e of rawEvents) {
    const id = eventSourceId(e);
    const cur = sums.get(id) ?? { amount: 0, count: 0 };
    cur.amount += e.amount; cur.count += 1;
    sums.set(id, cur);
  }
  return defs.map((d) => {
    const s = sums.get(d.id) ?? { amount: 0, count: 0 };
    const entry = map[d.id];
    return {
      ...d, ...resolveSource(d, entry), amount: Math.round(s.amount * 100) / 100, count: s.count,
      monthly: extra[d.id]?.monthly ?? null, updatedBy: entry?.by ?? null, updatedAt: entry?.at ?? null,
    };
  });
}

// ---------- เรียง 3 แบบ ----------
export type SourceSort = "system" | "type" | "name";
const TYPE_RANK: Record<string, number> = { in: 0, out: 1, off: 2 };

export function sortSourceRows(rows: SourceRow[], sort: SourceSort): SourceRow[] {
  const a = [...rows];
  if (sort === "name") return a.sort((x, y) => x.label.localeCompare(y.label, "th"));
  if (sort === "type") {
    // เข้า → ออก → ไม่นับ → ยังไม่เลือก (ใช้ทิศที่เลือก ถ้ายังไม่เลือกแต่นับตามปกติ ใช้ทิศปกติ)
    const rank = (r: SourceRow) => r.state === "unchosen" ? 3 : TYPE_RANK[r.choice ?? r.effective ?? "off"] ?? 3;
    return a.sort((x, y) => rank(x) - rank(y) || x.order - y.order);
  }
  // ตามระบบ: ยังไม่เลือก/รอยืนยัน เด้งขึ้นก่อน แล้วตามลำดับทะเบียน
  const top = (r: SourceRow) => (r.state === "unchosen" || r.state === "wrong_pending" ? 0 : 1);
  return a.sort((x, y) => top(x) - top(y) || x.order - y.order);
}

// ---------- คำขอเพิ่มที่มาของเงิน ----------
export type SourceRequest = {
  id: string;
  name: string;
  dir: CashflowDirection;
  note: string;
  by: string | null;
  at: string;
  status: "pending" | "cancelled";
};

export function cleanSourceRequests(raw: unknown): SourceRequest[] {
  if (!Array.isArray(raw)) return [];
  const out: SourceRequest[] = [];
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const name = String(r.name ?? "").trim().slice(0, 200);
    if (!name || typeof r.id !== "string") continue;
    out.push({
      id: r.id, name,
      dir: r.dir === "in" ? "in" : "out",
      note: String(r.note ?? "").slice(0, 1000),
      by: typeof r.by === "string" ? r.by : null,
      at: typeof r.at === "string" ? r.at : "",
      status: r.status === "cancelled" ? "cancelled" : "pending",
    });
  }
  return out.slice(-300);
}

/** ข้อความ MD ส่งให้คนทำระบบ */
export function sourceRequestMarkdown(r: Pick<SourceRequest, "name" | "dir" | "note">, by?: string | null): string {
  return [
    "## คำขอเพิ่มที่มาของเงิน (กระแสเงินสด › ตั้งค่า › ที่มาของเงินเข้า-ออก)",
    "",
    `- ชื่อ: ${r.name}`,
    `- นับเป็น: ${r.dir === "in" ? "เงินเข้า" : "เงินออก"}`,
    `- หมายเหตุ: ${r.note?.trim() || "-"}`,
    ...(by ? [`- ผู้ขอ: ${by}`] : []),
    "",
    "สิ่งที่ต้องทำ: เพิ่มแหล่งใน `lib/cashflow-sources.ts` (BASE_SOURCES · legacy:false) + ดึงรายการใน `lib/cashflow-server.ts` `loadCashflow()`",
  ].join("\n");
}

export const SOURCE_STATE_LABEL: Record<SourceState, string> = {
  counted: "นับอยู่",
  off: "ไม่นับ",
  unchosen: "ใหม่ · ยังไม่เลือก = ไม่นับ",
  wrong_pending: "ผิดทิศ · รอยืนยัน",
};
export const CHOICE_LABEL: Record<SourceChoice, string> = { in: "เข้า", out: "ออก", off: "ไม่นับ" };

// ---------- Subscription → รอบต่ออายุ ----------
/**
 * วันต่ออายุที่ตกในช่วง [from, to] (YYYY-MM-DD · UTC ล้วน กันเวลาไทยร่นวัน)
 * รายเดือน = วันเดียวกับวันตัดบัตรทุกเดือน (เดือนสั้นใช้วันสุดท้าย) · รายปี = วัน/เดือนเดียวกันทุกปี · อื่น ๆ = ไม่มี
 */
export function renewalDatesBetween(billingDate: string | null | undefined, cycle: string, from: string, to: string): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(billingDate ?? "");
  if (!m || from > to) return [];
  const anchorDay = Number(m[3]);
  const anchorMonth = Number(m[2]) - 1;
  const iso = (y: number, mi: number) => {
    const dim = new Date(Date.UTC(y, mi + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, mi, Math.min(anchorDay, dim))).toISOString().slice(0, 10);
  };
  const fy = Number(from.slice(0, 4)), fm = Number(from.slice(5, 7)) - 1;
  const ty = Number(to.slice(0, 4)), tm = Number(to.slice(5, 7)) - 1;
  const out: string[] = [];
  if (cycle === "monthly") {
    for (let y = fy, mi = fm; y < ty || (y === ty && mi <= tm); mi === 11 ? (y++, mi = 0) : mi++) {
      const d = iso(y, mi);
      if (d >= from && d <= to) out.push(d);
    }
  } else if (cycle === "yearly") {
    for (let y = fy; y <= ty; y++) {
      const d = iso(y, anchorMonth);
      if (d >= from && d <= to) out.push(d);
    }
  }
  return out;
}
