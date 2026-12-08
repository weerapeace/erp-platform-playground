/**
 * PayConfirm — ยืนยันการจ่ายเงินจากสลิป (สเปกการเงินข้อ 5) · กติกากลาง (ไม่แตะฐานข้อมูล ใช้ได้ทั้งหน้าจอและเซิร์ฟเวอร์)
 *
 * กติกาตัดยอด (Patty ยืนยัน · ข้อ 5.1):
 *   ตรงชัด = ยอดตรง + ชื่อตรง + มีรายการเดียวที่เข้าเงื่อนไข → ตัดเองได้ (เฉพาะเมื่อเปิดสวิตช์ "ตัดเองเมื่อตรงชัด")
 *   ไม่ตรง / ไม่ชัวร์ / ยอดเท่ากันหลายรายการ → ถามก่อนเสมอ
 *   ตัดแล้วยกเลิกได้ (คืนยอดผ่านทางยกเลิกของแต่ละแหล่ง) และแนบสลิปไว้กับรายการ
 *
 * ทะเบียนแหล่งที่ตัดยอดได้ = PAY_TARGETS — ตัดยอดจริงเรียก API "จ่ายแล้ว" ของแหล่งนั้น (lib/payconfirm-server.ts) ห้ามเขียนตัดยอดซ้ำ
 * ตาราง: payment_matches (หลักฐาน 1 ชิ้น/แถว) · company_bank_accounts (บัญชีบริษัท) — migration 202612081500
 */
import type { CashflowEvent, CashflowSource } from "@/lib/cashflow";

/** สถานะของสลิป 1 ใบ */
export type PayMatchStatus = "waiting" | "auto_done" | "confirmed" | "not_found" | "failed" | "hidden" | "handoff" | "undone" | "incoming";

/** 3 แท็บบนหัวหน้า (ข้อ 5.1 · ชื่อตามภาพดีไซน์ 12) — "หักไม่สำเร็จ" รวมใน รอคุณยืนยัน (ป้ายแดง) · "ตัดอัตโนมัติแล้ว" รวมที่คนกดยืนยันตัดด้วย */
export type PayTab = "waiting" | "done" | "not_found" | "incoming";
export const PAY_TABS: { key: PayTab; label: string; statuses: PayMatchStatus[] }[] = [
  { key: "waiting",   label: "รอคุณยืนยัน",     statuses: ["waiting", "failed"] },
  { key: "done",      label: "ตัดอัตโนมัติแล้ว", statuses: ["auto_done", "confirmed", "handoff"] },
  { key: "not_found", label: "หาคู่ไม่เจอ",      statuses: ["not_found"] },
  /** เฟส 2 ข้อ 5: เมลเงินเข้า เก็บไว้ดูแยก (ไม่จับคู่ ไม่ตัด) — ไว้ใช้กับหน้ารับชำระภายหลัง */
  { key: "incoming",  label: "เงินเข้า (จากเมล)", statuses: ["incoming"] },
];
export const tabOfStatus = (s: PayMatchStatus): PayTab | null => PAY_TABS.find((t) => t.statuses.includes(s))?.key ?? null;

export const PAY_STATUS_LABEL: Record<PayMatchStatus, { label: string; tone: "success" | "warning" | "danger" | "neutral" | "accent" }> = {
  waiting:   { label: "รอคุณยืนยัน",       tone: "warning" },
  auto_done: { label: "ตัดอัตโนมัติแล้ว",   tone: "success" },
  confirmed: { label: "ตัดยอดแล้ว",        tone: "success" },
  handoff:   { label: "แนบสลิปแล้ว รอกดที่หน้าต้นทาง", tone: "accent" },
  not_found: { label: "หาคู่ไม่เจอ",        tone: "neutral" },
  failed:    { label: "ตัดยอดไม่สำเร็จ",    tone: "danger" },
  hidden:    { label: "ไม่ใช่รายการบริษัท",  tone: "neutral" },
  undone:    { label: "ยกเลิกการตัดแล้ว",    tone: "neutral" },
  incoming:  { label: "เงินเข้า",            tone: "accent" },
};

/**
 * ทะเบียนแหล่งที่ PayConfirm จับคู่ได้ (เฟส 1 · เจ้าของเลือกข้อ 4-5)
 *   cut     = ตัดยอดจากหน้านี้ได้ (เรียก API จ่ายแล้วของแหล่ง) · false = แค่แนบสลิปแล้วพาไปกดที่หน้าต้นทาง
 *   undo    = ยกเลิกการตัดได้จากหน้านี้
 *   auto    = ตัดเองได้เมื่อตรงชัด
 *   fileEntity = ชนิดไฟล์แนบกลางที่แนบสลิปเข้าไป (ไม่มี = ไม่แนบ)
 * โอนจีน + Subscription = เฟสถัดไป (กรณีพิเศษ 5.5)
 */
export const PAY_TARGETS: Partial<Record<CashflowSource, { label: string; cut: boolean; undo: boolean; auto: boolean; fileEntity?: string; hint?: string }>> = {
  purchase_order: { label: "ร้านค้า / PO",       cut: true,  undo: true,  auto: true,  fileEntity: "purchase_orders_v2" },
  card:           { label: "บัตรเครดิต / หนี้อื่น", cut: true,  undo: true,  auto: true,  fileEntity: "debt_cards" },
  loan:           { label: "งวดเงินกู้",           cut: true,  undo: true,  auto: true,  fileEntity: "loan_payments" },
  manual:         { label: "ค่าใช้จ่ายประจำ",      cut: true,  undo: true,  auto: true },
  payroll:        { label: "เงินเดือน",            cut: false, undo: false, auto: false, fileEntity: "payment_batches",
                    hint: "แนบสลิปแล้ว ไปกด \"จ่ายแล้ว\" ที่หน้าเงินเดือน (การจ่ายเงินเดือนกระทบสลิปพนักงาน จึงไม่ตัดจากหน้านี้)" },
};
export const isPayTargetSource = (s: string): boolean => !!PAY_TARGETS[s as CashflowSource];

/** ผลอ่านสลิป (AI หรือคนแก้) */
export type SlipRead = {
  amount: number | null;
  toName: string;
  toAccount: string;
  paidAt: string | null;   // ISO
  refNo: string;
};

export type PayCandidate = {
  targetId: string;          // CashflowEvent.id เช่น po:<uuid>
  source: CashflowSource;
  ref: string;
  party: string;
  amount: number;
  date: string;
  href?: string;
  amountMatch: boolean;
  nameMatch: boolean;
  score: number;
};

export type MatchDecision = {
  decision: "auto" | "ask" | "not_found";
  /** รายการที่ระบบเลือกให้ (ติดป้าย "ระบบเลือกให้") — ไม่มี = ให้คนเลือก */
  suggested: PayCandidate | null;
  candidates: PayCandidate[];
  confidence: number;
  reason: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** ยอดเท่ากันไหม (ทนเศษสตางค์ 1 สตางค์) */
export const sameAmount = (a: number, b: number): boolean => Math.abs(round2(a) - round2(b)) < 0.011;

/** ตัดคำนำหน้า/คำทั่วไปออก เพื่อเทียบชื่อปลายทางในสลิปกับชื่อเจ้าหนี้ */
const NAME_NOISE = /(บริษัท|บจก\.?|หจก\.?|ห้างหุ้นส่วนจำกัด|จำกัด|\(มหาชน\)|มหาชน|ธนาคาร|ธ\.|นาย|นางสาว|นาง|น\.ส\.|mr\.?|mrs\.?|ms\.?|co\.?,?|ltd\.?|limited|company|public|plc|สาขา\S*)/gi;
export function normalizeName(s: string): string {
  return String(s ?? "").toLowerCase().replace(NAME_NOISE, " ").replace(/[^0-9a-z฀-๿]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * ชื่อตรงกันไหม — ชื่อในสลิปมักถูกตัด/ย่อ เช่น "บจก. ผ้าสยาม เท็กซ์..." หรือ "MR SOMCHAI J"
 * ตรง = ชื่อหนึ่งอยู่ในอีกชื่อ (ยาว ≥ 3 ตัว) หรือคำยาว ≥ 3 ตัวตรงกันอย่างน้อยหนึ่งคำที่ไม่ใช่คำทั่วไป
 */
export function namesMatch(slipName: string, party: string): boolean {
  const a = normalizeName(slipName), b = normalizeName(party);
  if (a.length < 3 || b.length < 3) return false;
  const ac = a.replace(/\s/g, ""), bc = b.replace(/\s/g, "");
  if (ac.includes(bc) || bc.includes(ac)) return true;
  const wa = a.split(" ").filter((w) => w.length >= 3);
  const wb = new Set(b.split(" ").filter((w) => w.length >= 3));
  return wa.some((w) => wb.has(w) || [...wb].some((x) => x.length >= 4 && w.length >= 4 && (x.startsWith(w) || w.startsWith(x))));
}

/** รายการต้องจ่ายที่ PayConfirm จับคู่ได้ (เงินออก + อยู่ในทะเบียน + ไม่ใช่ประมาณการเงินเดือน) */
export function payableEvents(events: CashflowEvent[]): CashflowEvent[] {
  return events.filter((e) => e.direction === "out" && isPayTargetSource(e.source) && !e.id.startsWith("pay-est:") && e.amount > 0);
}

/**
 * จับคู่สลิปกับรายการต้องจ่าย (กติกาข้อ 5.1)
 *   ตรงชัด (auto) = ยอดตรง + ชื่อตรง + มีรายการเดียว + แหล่งนั้นตัดเองได้
 *   ask = มีอย่างน้อยหนึ่งรายการยอดตรงหรือชื่อตรง (ยอดใกล้) แต่ไม่ชัด
 *   not_found = ไม่มีอะไรใกล้เลย / อ่านยอดไม่ได้
 */
export function matchSlip(slip: SlipRead, events: CashflowEvent[], opts: { limit?: number } = {}): MatchDecision {
  const limit = opts.limit ?? 8;
  const amt = slip.amount != null && slip.amount > 0 ? slip.amount : null;
  const pool = payableEvents(events);
  const scored: PayCandidate[] = pool.map((e) => {
    const amountMatch = amt != null && sameAmount(amt, e.amount);
    const nameMatch = !!slip.toName && (namesMatch(slip.toName, e.party) || namesMatch(slip.toName, e.ref));
    const diff = amt != null ? Math.abs(amt - e.amount) / Math.max(e.amount, 1) : 1;
    const closeAmount = diff <= 0.05;
    const score = (amountMatch ? 0.6 : closeAmount ? 0.25 : 0) + (nameMatch ? 0.4 : 0);
    return { targetId: e.id, source: e.source, ref: e.ref, party: e.party, amount: e.amount, date: e.date, href: e.href, amountMatch, nameMatch, score: round2(score) };
  }).filter((c) => c.score > 0)
    .sort((x, y) => y.score - x.score || Math.abs(x.amount - (amt ?? 0)) - Math.abs(y.amount - (amt ?? 0)) || x.date.localeCompare(y.date));

  const candidates = scored.slice(0, limit);
  if (amt == null) return { decision: "not_found", suggested: null, candidates, confidence: 0, reason: "อ่านยอดเงินในสลิปไม่ได้ — กรอกยอดเองแล้วระบบจะหาคู่ให้" };

  const amountHits = scored.filter((c) => c.amountMatch);
  const exact = amountHits.filter((c) => c.nameMatch);

  if (exact.length === 1 && amountHits.length === 1) {
    const c = exact[0];
    const canAuto = !!PAY_TARGETS[c.source]?.auto;
    return {
      decision: canAuto ? "auto" : "ask", suggested: c, candidates, confidence: 1,
      reason: canAuto ? "ยอดตรง + ชื่อตรง + มีรายการเดียว" : `ยอดและชื่อตรง แต่${PAY_TARGETS[c.source]?.label ?? "รายการนี้"}ต้องยืนยันเอง`,
    };
  }
  if (exact.length > 1) return { decision: "ask", suggested: null, candidates, confidence: 0.6, reason: `ยอดและชื่อตรง ${exact.length} รายการ — เลือกรายการที่จ่าย` };
  if (exact.length === 1) return { decision: "ask", suggested: exact[0], candidates, confidence: 0.8, reason: `ยอดเท่ากัน ${amountHits.length} รายการ (ชื่อตรง 1) — ยืนยันก่อนตัด` };
  if (amountHits.length === 1) return { decision: "ask", suggested: amountHits[0], candidates, confidence: 0.6, reason: "ยอดตรง แต่ชื่อปลายทางไม่ตรงกับเจ้าหนี้" };
  if (amountHits.length > 1) return { decision: "ask", suggested: null, candidates, confidence: 0.4, reason: `ยอดเท่ากัน ${amountHits.length} รายการ — เลือกรายการที่จ่าย` };
  if (candidates.length) return { decision: "ask", suggested: null, candidates, confidence: 0.2, reason: "ไม่มีรายการยอดตรง — มีรายการใกล้เคียงให้เลือก" };
  return { decision: "not_found", suggested: null, candidates, confidence: 0, reason: "ไม่พบรายการต้องจ่ายที่ยอดหรือชื่อใกล้เคียง" };
}

/** ลายนิ้วมือกันสลิปซ้ำ (เจ้าของเลือกข้อ 3) — ยอด + เวลาโอน (ถึงนาที) + เลขอ้างอิง · ข้อมูลไม่พอ = null (ไม่กัน) */
export function slipFingerprint(s: { amount: number | null; paidAt: string | null; refNo: string }): string | null {
  if (s.amount == null || !(s.amount > 0)) return null;
  const ref = String(s.refNo ?? "").replace(/\s/g, "").toUpperCase();
  const t = s.paidAt ? s.paidAt.slice(0, 16) : "";
  if (!ref && !t) return null;
  return `${round2(s.amount).toFixed(2)}|${t}|${ref}`;
}

/** แยก id ของรายการประจำ "manual:<itemId>:<period>" */
export function parseManualTarget(id: string): { itemId: string; period: string } | null {
  const m = /^manual:([0-9a-f-]{36}):(.+)$/i.exec(id);
  return m ? { itemId: m[1], period: m[2] } : null;
}

/**
 * แปลงวันเวลาในสลิปเป็น ISO (เวลาไทย) — รองรับ "8 ธ.ค. 69 14:32", "08/12/2569 14:32", "2026-12-08 14:32"
 * ปี พ.ศ. (> 2400) / พ.ศ. 2 หลัก (60-99) แปลงเป็น ค.ศ. · อ่านไม่ได้ = null
 */
const TH_MONTHS = ["ม.ค", "ก.พ", "มี.ค", "เม.ย", "พ.ค", "มิ.ย", "ก.ค", "ส.ค", "ก.ย", "ต.ค", "พ.ย", "ธ.ค"];
const EN_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function parseSlipDatetime(text: string): string | null {
  const s = String(text ?? "").trim();
  if (!s) return null;
  let d: number | null = null, mo: number | null = null, y: number | null = null;
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  const dmy = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s);
  if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; }
  else if (dmy) { d = +dmy[1]; mo = +dmy[2]; y = +dmy[3]; }
  else {
    const low = s.toLowerCase().replace(/\s+/g, " ");
    const thIdx = TH_MONTHS.findIndex((m) => low.includes(m));
    const enIdx = EN_MONTHS.findIndex((m) => low.includes(m));
    const idx = thIdx >= 0 ? thIdx : enIdx;
    const nums = (low.replace(/\d{1,2}:\d{2}(:\d{2})?/g, " ").match(/\d+/g) ?? []).map(Number);
    if (idx >= 0 && nums.length >= 2) { mo = idx + 1; d = nums[0]; y = nums[1]; }
  }
  if (d == null || mo == null || y == null) return null;
  if (y > 2400) y -= 543;
  else if (y < 100) y = y >= 60 ? 2500 + y - 543 : 2000 + y;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const tm = /(\d{1,2}):(\d{2})/.exec(s);
  const hh = tm ? Math.min(23, +tm[1]) : 0, mm = tm ? Math.min(59, +tm[2]) : 0;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${y}-${pad(mo)}-${pad(d)}T${pad(hh)}:${pad(mm)}:00+07:00`;
}

/** prompt อ่านสลิป (ของกลาง — ใช้ที่ PayConfirm · แอปโอนเงินจีนมีของตัวเอง) */
export const SLIP_READ_PROMPT = "นี่คือสลิปโอนเงิน อ่านข้อมูลแล้วตอบกลับเป็น JSON อย่างเดียว รูปแบบ {\"amount\": <จำนวนเงินที่โอนเป็นตัวเลข>, \"account\": \"<เลขบัญชีผู้รับ ตัวเลขล้วนเท่าที่เห็น>\", \"name\": \"<ชื่อผู้รับเงิน>\", \"bank\": \"<ชื่อธนาคารผู้โอน>\", \"to_bank\": \"<ชื่อธนาคารผู้รับ>\", \"from_account\": \"<เลขบัญชีผู้โอน ตัวเลขล้วนเท่าที่เห็น>\", \"datetime\": \"<วันที่และเวลาที่โอน>\", \"ref\": \"<เลขที่รายการ/เลขอ้างอิง>\"} ถ้าหาค่าไหนไม่เจอให้ใส่ค่าว่าง ห้ามมีข้อความอื่นนอก JSON";

/** แปลงข้อความตอบของ AI เป็นผลอ่านสลิป */
export function parseSlipAiText(raw: string): SlipRead & { fromBank: string; toBank: string; fromAccount: string } {
  let j: Record<string, unknown> | null = null;
  const m = String(raw ?? "").match(/\{[\s\S]*\}/);
  if (m) { try { j = JSON.parse(m[0]); } catch { j = null; } }
  const str = (k: string) => (j ? String(j[k] ?? "").trim() : "");
  const amtRaw = j?.amount;
  const amt = amtRaw != null && amtRaw !== "" ? Number(String(amtRaw).replace(/[^0-9.]/g, "")) : NaN;
  return {
    amount: Number.isFinite(amt) && amt > 0 ? round2(amt) : null,
    toName: str("name"),
    toAccount: str("account").replace(/[^0-9xX]/g, ""),
    paidAt: parseSlipDatetime(str("datetime")),
    refNo: str("ref").slice(0, 60),
    fromBank: str("bank"),
    toBank: str("to_bank"),
    fromAccount: str("from_account").replace(/[^0-9xX]/g, ""),
  };
}

/** หาบัญชีบริษัทต้นทางจากเลขท้ายในสลิป (สลิปมักโชว์ xxx-x-x1234-x) — ตรงบัญชีเดียวเท่านั้น */
export function guessFromAccount(fromAccount: string, accounts: { id: string; account_no: string }[]): string | null {
  const digits = String(fromAccount ?? "").replace(/[^0-9]/g, "");
  if (digits.length < 3) return null;
  const tail = digits.slice(-4);
  const hits = accounts.filter((a) => String(a.account_no ?? "").replace(/[^0-9]/g, "").endsWith(tail));
  return hits.length === 1 ? hits[0].id : null;
}

/** ค่าตั้ง PayConfirm (china_app_settings skey payconfirm_settings) */
export const PAYCONFIRM_SETTINGS_KEY = "payconfirm_settings";
export type PayConfirmSettings = { autoCut: boolean };
export const DEFAULT_PAYCONFIRM_SETTINGS: PayConfirmSettings = { autoCut: false };   // เจ้าของเลือกข้อ 2: เริ่มปิด = ทุกใบถามก่อน
export function cleanPayConfirmSettings(raw: unknown): PayConfirmSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { autoCut: typeof r.autoCut === "boolean" ? r.autoCut : DEFAULT_PAYCONFIRM_SETTINGS.autoCut };
}

/** ป้ายบัญชีบริษัท "LM · กสิกร xxx-1234" */
export function bankAccountLabel(a: { account_no?: string | null; nickname?: string | null; bank_name?: string | null; company_code?: string | null }): string {
  const tail = String(a.account_no ?? "").replace(/[^0-9]/g, "").slice(-4);
  const bank = String(a.bank_name ?? "").replace(/^ธนาคาร/, "").replace(/\s*\(.*\)\s*$/, "").trim();
  const co = a.company_code === "LOUIS" ? "LM" : a.company_code || "";   // ป้ายสั้นตามสเปก (LM / ISG)
  const parts = [co, [bank, tail ? `xxx-${tail}` : ""].filter(Boolean).join(" ")].filter(Boolean);
  return parts.join(" · ") + (a.nickname ? ` (${a.nickname})` : "");
}

/**
 * เตือนล่วงหน้า "เงินในบัญชีจะไม่พอวันตัด" (ข้อ 5.5) — คิดจากข้อมูลจริงเท่านั้น ไม่เดา
 *   ยอดเงินของบัญชี = แถวยอดเงินตั้งต้นในกระแสเงินสด (cashflow_opening_balances) ที่ผูกกับบัญชีนี้ (bank_account_id)
 *   งวดหักอัตโนมัติ = รายการต้องจ่ายในกระแสเงินสด (ตัวคิดเดียวกับ /cashflow) ของหนี้ที่ตั้ง "หักจากบัญชี" (debit_account_id)
 *   ไล่ตามวัน: ยอดคงเหลือ − งวดก่อนหน้า (ตั้งแต่วันที่ของยอดตั้งต้น) → ถ้าเหลือน้อยกว่างวดนี้ = เตือน
 *   ไม่มียอดตั้งต้นที่ผูกบัญชี / ไม่มีหนี้ที่ตั้งบัญชีหัก = ไม่เตือน (ไม่สร้างตัวเลขเอง)
 *   หมายเหตุ: รายจ่ายอื่นที่ไม่ได้ผูกบัญชีไม่ถูกหัก → ยอด "คาดว่าเหลือ" อาจสูงกว่าจริง
 */
export type DebitWatchDebit = { accountId: string; date: string; amount: number; label: string };
export type DebitWatchBalance = { bankAccountId: string | null; amount: number; asOf: string };
export type DebitWarning = { accountId: string; accountLabel: string; date: string; need: number; expected: number; label: string };

export function computeDebitWarnings(o: {
  accounts: { id: string; label: string }[];
  balances: DebitWatchBalance[];
  debits: DebitWatchDebit[];
  today: string;
  horizonDays?: number;
}): DebitWarning[] {
  const horizon = o.horizonDays ?? 30;
  const end = new Date(Date.parse(`${o.today}T00:00:00Z`) + horizon * 86400_000).toISOString().slice(0, 10);
  const out: DebitWarning[] = [];
  for (const acc of o.accounts) {
    const bals = o.balances.filter((b) => b.bankAccountId === acc.id);
    if (!bals.length) continue;
    const asOf = bals.reduce((m, b) => (b.asOf > m ? b.asOf : m), "");
    let running = round2(bals.reduce((s, b) => s + (Number(b.amount) || 0), 0));
    const list = o.debits.filter((d) => d.accountId === acc.id && d.amount > 0 && d.date >= asOf).sort((a, b) => a.date.localeCompare(b.date));
    for (const d of list) {
      if (d.date > end) break;
      if (d.date >= o.today && running < d.amount) {
        out.push({ accountId: acc.id, accountLabel: acc.label, date: d.date, need: round2(d.amount), expected: round2(running), label: d.label });
      }
      running = round2(running - d.amount);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** สมาชิกกลุ่มรับสลิป (ข้อ 5.3) — ใช้เสนอบัญชีต้นทาง: คนที่อัปโหลด/ส่งสลิป ใช้บัญชีไหนบ้าง */
export type SlipGroupMember = { id: string; name: string; role: string; user_email: string | null; note: string; sort_order: number; is_active: boolean; account_ids: string[] };

/** บัญชีที่ควรถาม "จ่ายจากบัญชีนี้ใช่ไหม" — ผู้ส่งตรงกับสมาชิก (อีเมลผู้ใช้) → บัญชีที่ติ๊กไว้ (เฉพาะที่ยังใช้งาน) */
export function suggestFromAccounts(sender: string | null | undefined, members: SlipGroupMember[], activeAccountIds: string[]): { member: SlipGroupMember | null; accountIds: string[] } {
  const s = String(sender ?? "").trim().toLowerCase();
  if (!s) return { member: null, accountIds: [] };
  const m = members.find((x) => x.is_active && x.user_email && x.user_email.trim().toLowerCase() === s) ?? null;
  if (!m) return { member: null, accountIds: [] };
  const live = new Set(activeAccountIds);
  return { member: m, accountIds: m.account_ids.filter((id) => live.has(id)) };
}
