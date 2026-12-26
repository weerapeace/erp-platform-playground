/**
 * สถานะงานคำสั่งพิเศษ 5 ขั้น (สเปก 6 ธ.ค. ข้อ 1.2 · เจ้าของตกลงแล้ว)
 *   1 รอสร้างคำสั่ง → 2 กรอกไม่ครบ → 3 รอพิมพ์ → 4 พิมพ์แล้ว รอของ/รอส่ง → 5 เสร็จ
 * ใช้ชุดเดียวทั้ง การ์ดสรุป · ป้ายในตาราง · ลิ้นชัก — ห้ามคิดสถานะเองในหน้าจอ
 * "ใกล้/เลยกำหนดส่ง" ไม่ใช่ขั้น → ป้ายแดงแยก (dueSoon ฝั่ง API)
 *
 * ไฟล์ล้วน (ไม่ยิง DB) — ฝั่ง API (/api/order-gift-cards view=notes) + ฝั่งหน้าจอ ใช้ร่วมกัน · เทสต์ lib/__tests__/order-ops-stage.test.ts
 */
import { commandBoxOf, engraveNeedsAsk, type CommandDetail } from "@/lib/order-ops";

/** ป้ายช่องที่ขาด: ชื่อสลักมีตัวที่เครื่องทำไม่ได้ → ต้องทักลูกค้าก่อน (แบบ B · 2026-12-20) */
export const ENGRAVE_ASK_MISSING = "ชื่อสลักรอลูกค้าตอบ";
import { shipsFromPlatformWh } from "@/lib/platform-warehouse";

export type InsStage = "waiting" | "incomplete" | "print" | "wait" | "done";
export const INS_STAGES: InsStage[] = ["waiting", "incomplete", "print", "wait", "done"];

/** ป้าย/สี/ไอคอนต่อขั้น — tone ตาม lib/tone (5 สีตามความหมาย) */
export const INS_STAGE_INFO: Record<InsStage, { no: number; label: string; label_en: string; short: string; short_en: string; tone: "neutral" | "warning" | "info" | "success"; icon: string; hint: string; hint_en: string }> = {
  waiting:    { no: 1, label: "รอสร้างคำสั่ง",        label_en: "Waiting for instruction", short: "รอสร้างคำสั่ง", short_en: "Waiting", tone: "neutral", icon: "i:plus",          hint: "ลูกค้าฝากงานไว้ ยังไม่มีคำสั่ง · ไม่นับที่แพ็ก/ส่งแล้ว/ยกเลิก", hint_en: "Customer left a request, no instruction yet · excludes packed/shipped/cancelled" },
  incomplete: { no: 2, label: "กรอกไม่ครบ",           label_en: "Incomplete", short: "กรอกไม่ครบ",   short_en: "Incomplete", tone: "warning", icon: "i:alert-triangle", hint: "มีคำสั่งแล้ว แต่ยังขาดข้อมูล เช่น ชื่อที่จะสลัก", hint_en: "Has an instruction but info is missing, e.g. the name to engrave" },
  print:      { no: 3, label: "รอพิมพ์",               label_en: "To print", short: "รอพิมพ์",       short_en: "To print", tone: "info",    icon: "i:printer",        hint: "ใบสลัก / การ์ด ยังพิมพ์ไม่ครบ", hint_en: "Engrave sheet / card not fully printed" },
  wait:       { no: 4, label: "พิมพ์แล้ว รอของ/รอส่ง", label_en: "Printed, awaiting goods/shipping", short: "รอของ/รอส่ง",   short_en: "Awaiting goods/ship", tone: "neutral", icon: "i:package",        hint: "พิมพ์ครบแล้ว (หรือไม่ต้องพิมพ์) รอทำงาน/รอส่ง", hint_en: "All printed (or no print needed), waiting for work/shipping" },
  done:       { no: 5, label: "เสร็จ",                 label_en: "Done", short: "เสร็จ",          short_en: "Done", tone: "success", icon: "i:check",          hint: "ทุกคำสั่งของออเดอร์นี้กดเสร็จแล้ว", hint_en: "Every instruction of this order is marked done" },
};

/** คำสั่ง 1 ใบ (ตามที่เก็บใน order_instructions) — ช่องที่ใช้ตรวจว่ากรอกครบไหม */
export type StageIns = {
  engrave?: boolean | null;
  engrave_text?: string | null;
  commands?: string[] | null;
  command_details?: Record<string, CommandDetail> | null;
  status?: string | null;
};

/** ช่องที่ยังขาดของคำสั่ง 1 ใบ (ภาษาคน) — ตรวจแบบระวัง: เฉพาะช่องที่ขาดแล้วทำงานต่อไม่ได้จริง
 *  boxOf = ชนิดกล่องของคำสั่ง (ตั้งได้ที่ ตั้งค่า › จัดการคำสั่ง) · ไม่ส่ง = เดาจากชื่อ
 *  specials = ตัวพิเศษที่เครื่องสลักทำได้ · ส่งมา = ตรวจ "ชื่อสลักรอลูกค้าตอบ" ด้วย (ไม่ส่ง = ไม่ตรวจ) */
export function instructionMissing(ins: StageIns, boxOf?: (command: string) => string, specials?: readonly string[]): string[] {
  if (ins.status === "done") return [];
  const out: string[] = [];
  if (ins.engrave && !String(ins.engrave_text ?? "").trim()) out.push("ชื่อที่จะสลัก");
  else if (ins.engrave && specials && engraveNeedsAsk(ins.engrave_text, specials)) out.push(ENGRAVE_ASK_MISSING);
  for (const c of ins.commands ?? []) {
    const box = boxOf ? boxOf(c) : commandBoxOf(c);
    const d = ins.command_details?.[c] ?? {};
    if (box === "card" && !d.ready && !d.card_id && !String(d.message ?? "").trim()) out.push(`ข้อความบน${c}`);
    else if (box === "swap" && !d.sku_id && !String(d.sku_code ?? "").trim()) out.push(`สินค้าที่จะ${c}`);
  }
  return [...new Set(out)];
}

/** ร้านปิดงานออเดอร์นี้แล้ว = ไม่นับเป็นงานค้าง (เจ้าของเลือก 2026-12-16)
 *  ส่งแล้ว/ยกเลิก = ปิดเสมอ · แพ็กจริงที่หน้าแพ็กของเรา (packed_at) = ปิดเมื่อเปิดสวิตช์ · ร้านขึ้น packed (นัดขนส่งแล้ว) ยังไม่ปิด (2026-12-17)
 *  "ตัดงานค้างตั้งแต่แพ็กแล้ว" (ui_config order_ops_cut_at_packed · ยังไม่ตั้ง = เปิด) — กล่องปิดแล้ว งานพิเศษไม่ทันแล้ว ไม่ต้องเตือนต่อ
 *  whFlag = ใครส่ง (Shopee fulfillment_flag) — ส่งจากคลังแพลตฟอร์ม = ปิดเสมอ เราไม่ได้แพ็ค ทำงานพิเศษไม่ได้ (เจ้าของเลือก 2026-12-17) */
export function orderClosedForOps(status: string | null | undefined, packedAt: string | null | undefined, cutAtPacked: boolean, whFlag?: string | null): boolean {
  if (status === "shipped" || status === "cancelled") return true;
  if (shipsFromPlatformWh(whFlag)) return true;
  // ร้านขึ้น "packed" = นัดขนส่ง/พิมพ์ใบปะหน้าแล้ว ยังไม่ได้แพ็กจริง → ยังนับค้าง (เจ้าของแจ้ง 2026-12-17 ออเดอร์ยังไม่แพ็กหายจากค้าง)
  return cutAtPacked && !!packedAt;
}

/** สถานะร้านที่แปลว่า "ลูกค้ายังไม่จ่ายเงิน" (ออเดอร์รอจ่าย · ลูกค้ายังไม่ยืนยันซื้อ) — ไม่ใช่งานพิเศษ ห้ามขึ้นหน้าคำสั่งพิเศษ (เจ้าของแจ้ง 2026-12-17)
 *  Shopee/TikTok UNPAID · Lazada unpaid · LINE ยังไม่จ่าย/หมดเวลาจ่าย · เว็บยังไม่จ่าย/รอตรวจสลิป
 *  (TikTok ON_HOLD = จ่ายแล้ว แค่รอพ้นช่วงยกเลิก → ยังนับ) · จ่ายเมื่อไหร่ ซิงก์รอบถัดไปจะกลับมาในรายการเอง */
export const ORDER_AWAITING_PAYMENT_STATUSES = ["UNPAID", "unpaid", "LINE_UNPAID", "LINE_EXPIRED", "WEB_UNPAID", "WEB_VERIFYING"];
export const orderAwaitingPayment = (platformStatus: string | null | undefined): boolean =>
  !!platformStatus && ORDER_AWAITING_PAYMENT_STATUSES.includes(platformStatus);

/** ขั้นของ 1 แถว (ออเดอร์) — null = ไม่อยู่ในขั้นไหน (ร้านแพ็ก/ส่งแล้ว หรือยกเลิก และงานยังไม่เสร็จ → ไม่นับค้าง · ดูได้ที่ "แพ็ก/ส่งแล้ว ยังไม่ปิดงาน") */
export function stageOf(r: { work: "none" | "todo" | "done"; closed?: boolean; print: { state: string }; missing: string[] }): InsStage | null {
  if (r.work === "done") return "done";
  if (r.closed) return null;
  if (r.work === "none") return "waiting";
  if (r.missing.length) return "incomplete";
  if (r.print.state === "todo") return "print";
  return "wait";
}

/** ข้อความป้ายในตาราง เช่น "กรอกไม่ครบ: ขาดชื่อที่จะสลัก" */
export function stageText(stage: InsStage, missing: string[]): string {
  if (stage === "incomplete" && missing.length) return `กรอกไม่ครบ: ขาด${missing.slice(0, 2).join(", ")}${missing.length > 2 ? ` +${missing.length - 2}` : ""}`;
  return INS_STAGE_INFO[stage].label;
}

/** ตัวเลขการ์ดสรุป — นับต่อขั้น */
export function countStages(rows: { stage: InsStage | null }[]): Record<InsStage, number> {
  const c: Record<InsStage, number> = { waiting: 0, incomplete: 0, print: 0, wait: 0, done: 0 };
  for (const r of rows) if (r.stage) c[r.stage]++;
  return c;
}

// ───────────── คัดรายการงานพิเศษตามสถานะ/ชนิด (ใช้ร่วม API + หน้าจอ) ─────────────
// 2026-12-15: หน้า คำสั่งพิเศษ & การ์ด โหลดรายการทั้งก้อนครั้งเดียว แล้วคัดในเครื่องตอนกดการ์ด/แท็บ
// (เดิมกดทีไรคำนวณใหม่ทั้งก้อนที่เซิร์ฟเวอร์ ~1.8 วิ) — กฎอยู่ที่นี่ที่เดียว ห้ามเขียนซ้ำในหน้า

/** ช่องที่ตัวคัดต้องใช้ของแถว 1 แถว (ตรงกับแถวจาก /api/order-gift-cards view=notes) */
export type NoteFilterRow = {
  work: "none" | "todo" | "done" | string;
  closed?: boolean;
  status?: string | null;
  ship_by_at?: string | null;
  packed_at?: string | null;
  note?: string | null;
  special_wrap?: string[] | null;
  kind: { card: boolean; engrave: boolean; chat?: boolean };
  print: { state: string };
  /** ask = มีคำสั่งสลักที่ชื่อมีตัวที่เครื่องทำไม่ได้ (รอลูกค้าตอบ) */
  engrave: { needs_name: boolean; ask?: boolean };  // ask รวม "ข้อความลูกค้ามีตัวสลักไม่ได้ ยังไม่สร้างคำสั่ง" ด้วย (ข้อ 4 · 2026-12-22)
  instructions: { status?: string | null; done_at?: string | null; commands?: string[] | null }[];
  /** การ์ดที่เขียนไว้ของออเดอร์ (มี = งานการ์ดแน่ แม้ยังไม่มีคำสั่ง) */
  cards?: unknown[] | null;
  stage?: InsStage | null;
  not_special?: boolean;
};

/** เวลาเริ่มวันนี้ (เวลาไทย) เป็น ms */
export function startOfTodayTH(now = Date.now()): number {
  const d = new Date(now + 7 * 3600e3).toISOString().slice(0, 10);
  return new Date(`${d}T00:00:00+07:00`).getTime();
}

/** ตัวเช็กแถวชุดเดียว — ใช้ทั้งนับตัวเลขบนการ์ด และคัดรายการ */
export function noteRowChecks(now = Date.now()) {
  const startToday = startOfTodayTH(now);
  const endTomorrow = startToday + 2 * 86_400_000;
  const special = (r: NoteFilterRow) => r.kind.card || r.kind.engrave || (r.special_wrap?.length ?? 0) > 0 || r.instructions.length > 0;
  return {
    special,
    open: (r: NoteFilterRow) => !r.closed,
    /** ต้องส่งภายในพรุ่งนี้ (เวลาไทย) หรือเลยกำหนด */
    dueSoon: (r: NoteFilterRow) => !r.closed && r.work !== "done" && special(r) && !!r.ship_by_at && new Date(r.ship_by_at).getTime() < endTomorrow && r.status !== "shipped",
    /** แพ็ก/ส่งแล้วแต่งานพิเศษยังไม่เสร็จ — ไว้ไล่ดูย้อนหลัง (ตอนเปิดสวิตช์ตัดที่แพ็ก แถวพวกนี้ไม่นับในงานค้าง) */
    packedUndone: (r: NoteFilterRow) => (!!r.packed_at || r.status === "shipped") && r.work !== "done" && special(r) && r.status !== "cancelled",
    doneToday: (r: NoteFilterRow) => r.instructions.some((x) => x.status === "done" && new Date(String(x.done_at ?? 0)).getTime() >= startToday),
  };
}

/** แถวนี้อยู่ "กลุ่ม" ไหนของหน้า — ใช้โชว์ป้ายตอนค้นทุกกลุ่ม (เจ้าของเลือกแบบ B 2026-12-17)
 *  hidden = กดไม่ใช่งานพิเศษ · open = ค้าง (ขั้น 1-4) · done = เสร็จ · packed_undone = ร้านแพ็ก/ส่งแล้ว งานยังไม่ปิด · closed = ยกเลิก/ปิดแล้ว */
export type NoteRowGroup = "hidden" | "open" | "done" | "packed_undone" | "closed";
export function noteRowGroup(r: NoteFilterRow, now = Date.now()): NoteRowGroup {
  if (r.not_special) return "hidden";
  if (r.stage === "done" || r.work === "done") return "done";
  if (r.stage) return "open";
  return noteRowChecks(now).packedUndone(r) ? "packed_undone" : "closed";
}
export const NOTE_ROW_GROUP_LABEL: Record<NoteRowGroup, { th: string; en: string; cls: string }> = {
  open: { th: "ค้าง", en: "Open", cls: "bg-sky-50 text-sky-700" },
  done: { th: "เสร็จแล้ว", en: "Done", cls: "bg-emerald-50 text-emerald-700" },
  packed_undone: { th: "แพ็ก/ส่งแล้ว ยังไม่ปิดงาน", en: "Packed/shipped, not closed", cls: "bg-amber-50 text-amber-800" },
  hidden: { th: "ไม่ใช่งานพิเศษ", en: "Not special", cls: "bg-slate-100 text-slate-500" },
  closed: { th: "ปิดแล้ว", en: "Closed", cls: "bg-slate-100 text-slate-500" },
};

// ───────────── ชนิดงานตาม "คำสั่ง" ที่ตั้งเอง (เจ้าของเลือกแบบ B 2026-12-17 + ข้อ 1-5) ─────────────
//   เดิมการ์ดชนิดงานมีแค่ 4 แบบตายตัว → คำสั่งที่เพิ่มเองใน "จัดการคำสั่ง" (แก้ไซส์เข็มขัด · ตัดชื่อออก …) ไม่มีที่อยู่ — 90 วันมี 30 ออเดอร์อยู่แค่ "ทุกชนิด"
//   ตอนนี้: คำสั่งแบบการ์ด/ห่อ = การ์ดละ 1 คำสั่ง (แยก ห่อ · การ์ดธรรมดา · การ์ดพิเศษ) · คำสั่งอื่น = การ์ด "คำสั่งอื่น" + ชิปเลือกทีละคำสั่ง
//   เพิ่ม/ซ่อนคำสั่งใน "จัดการคำสั่ง" = การ์ด/ชิปเปลี่ยนตามเอง · ชื่อคำสั่งที่ไม่อยู่ในรายการแล้ว (ของเก่า/ซ่อนไว้) = นับรวม "อื่นๆ" (แบบการ์ด = "การ์ด/ห่ออื่น ๆ")
//   2026-12-26: ช่อง "การ์ด / ห่ออื่น ๆ" (c:*) เอาออกจากหน้าแล้ว — งานพวกนี้นับเข้า ห่อ/การ์ดธรรมดา (rowCardKinds) · การ์ดไม่ผูกออเดอร์ย้ายไปปุ่ม "ออกแบบการ์ด"
//   ค่า kind: "c:<คำสั่ง>" · "c:*" (งานการ์ดที่ไม่ตรงคำสั่งการ์ดที่มี — จากหมายเหตุ/ของเก่า) · "cmd" (มีคำสั่งอื่นใดก็ได้) · "cmd:<คำสั่ง>" · ค่าเดิม card/engrave/chat/other ยังใช้ได้
export type KindCommandOption = { kind?: string; label: string; label_en?: string | null; value?: string | null; is_active?: boolean; sort_order?: number; extra?: { icon?: string } | null };
export type KindSpec = { card: KindCommandOption[]; other: KindCommandOption[]; /** ชื่อคำสั่งที่รับของเก่า ("อื่นๆ" ถ้ามี · ไม่มี = OTHER_BUCKET) */ otherBucket: string };
export const CARD_OTHER = "*";
export const OTHER_BUCKET = "__other";
/** คำสั่งนี้เป็นงานการ์ด/ห่อไหม — กติกาเดียวกับ API (/api/order-gift-cards hasCardWork) */
export const isCardCommand = (label: string, value?: string | null): boolean => commandBoxOf(label, value ?? null) === "card" || /ห่อ/.test(label);
/** ตัวเลือก instruction_command → ชุดการ์ด/ชิป (เฉพาะที่เปิดใช้ · เรียงตาม sort_order) */
export function buildKindSpec(options: KindCommandOption[]): KindSpec {
  const act = options.filter((o) => (o.kind == null || o.kind === "instruction_command") && o.is_active !== false && o.label.trim())
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const card = act.filter((o) => isCardCommand(o.label, o.value));
  const other = act.filter((o) => !isCardCommand(o.label, o.value));
  return { card, other, otherBucket: other.find((o) => /^อื่น/.test(o.label.trim()))?.label ?? OTHER_BUCKET };
}
/** คำสั่งของแถว แยกเป็นชุดการ์ด / ชุดอื่น (ชื่อที่ไม่อยู่ในรายการ → otherBucket · แบบการ์ด → ไม่นับในชุดการ์ด = ไปอยู่ c:*) */
export function rowKindCommands(r: Pick<NoteFilterRow, "instructions">, spec: KindSpec): { card: Set<string>; other: Set<string> } {
  const cardL = new Set(spec.card.map((o) => o.label));
  const otherL = new Set(spec.other.map((o) => o.label));
  const card = new Set<string>(), other = new Set<string>();
  for (const ins of r.instructions) for (const c of ins.commands ?? []) {
    if (cardL.has(c)) card.add(c);
    else if (otherL.has(c)) other.add(c);
    else if (!isCardCommand(c)) other.add(spec.otherBucket);
  }
  return { card, other };
}
/** หมายเหตุลูกค้าพูดถึงการ์ด / ห่อไหม — ใช้ทั้งป้ายในตารางและตัวนับชนิดงาน */
export const NOTE_CARD_RE = /การ์ด|card|อวยพร|ข้อความ(?:แนบ|ถึง)|วันเกิด|birthday|hbd|ครบรอบ|anniversary|valentine|วาเลนไทน์|ขอบคุณ(?:แม่|พ่อ)|congrat|ยินดี(?:ด้วย|กับ)|รับปริญญา|graduat/i;
export const NOTE_WRAP_RE = /ห่อ|ริบบิ้น|ribbon|wrap/i;
/** งานการ์ด/ห่อที่ไม่ตรงคำสั่งที่มี (ลูกค้าขอแต่ยังไม่สร้างคำสั่ง · ชื่อคำสั่งเก่า) → นับเข้าการ์ดคำสั่งที่ใกล้ที่สุด (เจ้าของเลือก 2026-12-26 ข้อ 3)
 *  พูดถึงห่อ = "ห่อ" · พูดถึงการ์ด หรือไม่ชัด = "การ์ดธรรมดา" · พูดถึงทั้งคู่ = ทั้งสองช่อง — งานการ์ดทุกแถวต้องอยู่อย่างน้อย 1 ช่อง ไม่ตกหล่น */
export function rowCardKinds(r: Pick<NoteFilterRow, "instructions" | "kind" | "note" | "special_wrap" | "cards">, spec: KindSpec): Set<string> {
  const { card } = rowKindCommands(r, spec);
  if (card.size || !r.kind.card || !spec.card.length) return card;
  const isWrap = (l: string) => /ห่อ/.test(l);
  const cmds = r.instructions.flatMap((i) => i.commands ?? []);
  const wrap = cmds.some(isWrap) || !!r.special_wrap?.length || NOTE_WRAP_RE.test(r.note ?? "");
  const wantCard = cmds.some((c) => /การ์ด/.test(c) && !isWrap(c)) || !!r.cards?.length || NOTE_CARD_RE.test(r.note ?? "");
  const wrapOpt = spec.card.find((o) => isWrap(o.label));
  const plainOpt = spec.card.find((o) => /การ์ด/.test(o.label) && !/พิเศษ/.test(o.label) && !isWrap(o.label)) ?? spec.card.find((o) => !isWrap(o.label)) ?? spec.card[0];
  if (wrap && wrapOpt) card.add(wrapOpt.label);
  if (wantCard || !card.size) card.add(plainOpt.label);
  return card;
}
const EMPTY_SPEC: KindSpec = { card: [], other: [], otherBucket: OTHER_BUCKET };
function matchKindCommand(r: NoteFilterRow, kind: string, spec: KindSpec): boolean {
  const k = rowKindCommands(r, spec);
  if (kind === "cmd") return k.other.size > 0;
  if (kind.startsWith("cmd:")) return k.other.has(kind.slice(4));
  const label = kind.slice(2);
  return label === CARD_OTHER ? r.kind.card && k.card.size === 0 : rowCardKinds(r, spec).has(label);
}
/** ไอคอนเดาจากชื่อคำสั่ง (ไม่ได้เลือกไอคอนไว้ใน "จัดการคำสั่ง") — ชื่อไอคอนต้องมีใน lib/erp-icons (เทสต์เช็ก) */
export function guessCommandIcon(label: string): string {
  const s = label.trim();
  if (/ห่อ/.test(s)) return "gift";
  if (/การ์ดพิเศษ|พิเศษ/.test(s)) return "sparkles";
  if (/การ์ด/.test(s)) return "mail";
  if (/ไซส์|ไซซ์|ตัดสาย|ความยาว/.test(s)) return "ruler";
  if (/ตัดชื่อ|ซ่อน/.test(s)) return "eye-off";
  if (/เปลี่ยน/.test(s)) return "arrows-exchange";
  if (/^อื่น/.test(s) || s === OTHER_BUCKET) return "dots-vertical";
  return "tag";
}

/** คัดแถวตามสถานะงาน (state) + ชนิด (kind) · state=hidden = เฉพาะที่กด "ไม่ใช่งานพิเศษ" · อื่น ๆ ไม่รวมแถวพวกนั้น
 *  ลำดับแถวคงตามที่ส่งเข้ามา · spec = ชุดคำสั่งจาก "จัดการคำสั่ง" (ใช้กับ kind c:/cmd) */
export function filterNoteRows<T extends NoteFilterRow>(rows: T[], state: string, kind: string, now = Date.now(), spec: KindSpec = EMPTY_SPEC): T[] {
  const c = noteRowChecks(now);
  let out = state === "hidden" ? rows.filter((r) => r.not_special) : rows.filter((r) => !r.not_special);
  if (state === "no_ins") out = out.filter((r) => r.work === "none" && c.open(r));
  else if (state === "ins_todo") out = out.filter((r) => r.work === "todo");
  else if (state === "engrave_missing") out = out.filter((r) => r.engrave.needs_name);
  else if (state === "engrave_ask") out = out.filter((r) => !!r.engrave.ask);
  else if (state === "print_todo") out = out.filter((r) => r.print.state === "todo" && c.open(r));
  else if (state === "done_today") out = out.filter(c.doneToday);
  else if (state === "due_soon") out = out.filter(c.dueSoon);
  else if (state === "packed_undone") out = out.filter(c.packedUndone);
  else if (state === "open") out = out.filter((r) => !!r.stage && r.stage !== "done");
  else if ((INS_STAGES as string[]).includes(state)) out = out.filter((r) => r.stage === state);
  if (kind === "card") out = out.filter((r) => r.kind.card);
  else if (kind === "engrave") out = out.filter((r) => r.kind.engrave);
  else if (kind === "chat") out = out.filter((r) => r.kind.chat);
  else if (kind === "other") out = out.filter((r) => r.note && !r.kind.card && !r.kind.engrave);
  else if (kind === "cmd" || kind.startsWith("cmd:") || kind.startsWith("c:")) out = out.filter((r) => matchKindCommand(r, kind, spec));
  return out;
}

// ───────────── กรองช่วงวันที่ + นับตัวเลขในเครื่อง (เจ้าของเลือก 2026-12-17 ข้อ 1,3,5) ─────────────
/** กรองตาม "วันสั่ง" หรือ "กำหนดส่ง" */
export type NoteDateField = "ordered" | "ship";
/** ISO → "YYYY-MM-DD" ตามเวลาไทย */
export function ymdTH(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? new Date(t + 7 * 3600e3).toISOString().slice(0, 10) : null;
}
/** คัดแถวตามช่วงวันที่ (รวมวันต้น-วันท้าย · เวลาไทย) · ไม่มีช่วง = ทุกแถว · ช่องวันว่าง (เช่น ไม่มีกำหนดส่ง) = ไม่ผ่าน */
export function filterNoteRowsByDate<T extends { ordered_at?: string | null; ship_by_at?: string | null }>(rows: T[], range: { from?: string | null; to?: string | null } | null, field: NoteDateField): T[] {
  if (!range || (!range.from && !range.to)) return rows;
  return rows.filter((r) => {
    const d = ymdTH(field === "ship" ? r.ship_by_at : r.ordered_at);
    if (!d) return false;
    return (!range.from || d >= range.from) && (!range.to || d <= range.to);
  });
}
/** ต้องโหลดย้อนกี่วันให้ครอบช่วงที่เลือก (API รับ 7-365) · กำหนดส่ง = เผื่อวันสั่งก่อนหน้า 45 วัน */
export function noteDaysForRange(range: { from?: string | null } | null, field: NoteDateField, now = Date.now()): number {
  if (!range?.from) return 90;
  const from = new Date(`${range.from}T00:00:00+07:00`).getTime();
  const back = Math.ceil((startOfTodayTH(now) - from) / 86_400_000) + 1 + (field === "ship" ? 45 : 0);
  return Math.min(365, Math.max(7, back));
}
/** ตัวเลขบนการ์ดทั้งหมด คิดจากแถวที่เห็นอยู่ (หลังกรองวันที่)
 *  การ์ดชนิดงาน (สลักชื่อ · การ์ด · คำสั่งอื่น …) นับ "งานที่ยังค้างทั้งหมด" (ขั้น 1-4) ไม่ขึ้นกับขั้นที่เลือก (เจ้าของเลือก 2026-12-18 — เดิมนับเฉพาะขั้นที่เลือก ทำให้ดูเหมือนออเดอร์สลักไม่ถูกนับ)
 *  state ยังรับไว้เพื่อไม่ให้ที่เรียกเดิมพัง */
export function countNoteRowsLocal<T extends NoteFilterRow>(rows: T[], state: string, now = Date.now(), spec: KindSpec = EMPTY_SPEC) {
  const c = noteRowChecks(now);
  const live = rows.filter((r) => !r.not_special);
  void state;
  const inState = filterNoteRows(rows, "open", "", now);
  // ชนิดงานตามคำสั่ง (kind_c:<คำสั่ง> · kind_c:* · kind_cmd · kind_cmd:<คำสั่ง>)
  const cmdCounts: Record<string, number> = { "kind_c:*": 0, kind_cmd: 0 };
  for (const o of spec.card) cmdCounts[`kind_c:${o.label}`] = 0;
  for (const o of spec.other) cmdCounts[`kind_cmd:${o.label}`] = 0;
  cmdCounts[`kind_cmd:${spec.otherBucket}`] = cmdCounts[`kind_cmd:${spec.otherBucket}`] ?? 0;
  for (const r of inState) {
    const k = rowKindCommands(r, spec);
    for (const l of rowCardKinds(r, spec)) cmdCounts[`kind_c:${l}`] = (cmdCounts[`kind_c:${l}`] ?? 0) + 1;
    if (r.kind.card && k.card.size === 0) cmdCounts["kind_c:*"] += 1;
    if (k.other.size) cmdCounts.kind_cmd += 1;
    for (const l of k.other) cmdCounts[`kind_cmd:${l}`] = (cmdCounts[`kind_cmd:${l}`] ?? 0) + 1;
  }
  return {
    ...cmdCounts,
    ...Object.fromEntries(Object.entries(countStages(live as { stage: InsStage | null }[])).map(([k, v]) => [`stage_${k}`, v])),
    open: live.filter((r) => r.stage && r.stage !== "done").length,
    no_ins: live.filter((r) => r.work === "none" && c.open(r)).length,
    ins_todo: live.filter((r) => r.work === "todo").length,
    print_todo: live.filter((r) => r.print.state === "todo" && c.open(r)).length,
    engrave_missing: live.filter((r) => r.engrave.needs_name).length,
    engrave_ask: live.filter((r) => !!r.engrave.ask).length,
    due_soon: live.filter(c.dueSoon).length,
    packed_undone: live.filter(c.packedUndone).length,
    done_today: live.filter(c.doneToday).length,
    all: live.length,
    hidden: rows.length - live.length,
    kind_all: inState.length,
    kind_card: inState.filter((r) => r.kind.card).length,
    kind_engrave: inState.filter((r) => r.kind.engrave).length,
    kind_chat: inState.filter((r) => r.kind.chat).length,
    kind_other: inState.filter((r) => r.note && !r.kind.card && !r.kind.engrave).length,
  } as Record<string, number>;
}
