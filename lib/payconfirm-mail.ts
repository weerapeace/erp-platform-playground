/**
 * PayConfirm เฟส 2 — กติกาดึงเมลแจ้งโอนจากธนาคาร (pure · มีเทสต์ lib/__tests__/payconfirm-mail.test.ts)
 * เจ้าของเลือก 2026-12-08: ข้อ 1 ใช้การเชื่อม Gmail ของกลาง · 2 AI อ่านเมลเมื่อตัวอ่านธรรมดาไม่ได้ยอด
 *   · 3 ดึงอัตโนมัติทุก 30 นาที (สวิตช์ เริ่มปิด) · 5 เมลเงินเข้าเก็บแท็บแยก
 * ฝั่ง server (ดึงจริง/บันทึก) = lib/payconfirm-mail-server.ts
 */
import { normalizeName, parseSlipDatetime } from "./payconfirm";

export type MailBank = { key: string; label: string; from: string[] };
export type PayConfirmMailSettings = {
  /** กล่อง Gmail ที่เชื่อมไว้ (ตาราง gmail_connections) ที่ให้ดึงเมลแจ้งโอน */
  boxes: string[];
  /** ผู้ส่งของแต่ละธนาคาร (โดเมนหรืออีเมล) — ใช้สร้างคำค้น from:(...) */
  banks: MailBank[];
  /** ดึงเองทุก 30 นาที (ข้อ 3) — เริ่มปิด */
  autoPull: boolean;
};

export const DEFAULT_MAIL_BANKS: MailBank[] = [
  { key: "kbank", label: "กสิกร", from: ["kasikornbank.com"] },
  { key: "bbl", label: "กรุงเทพ", from: ["bangkokbank.com"] },
];
export const DEFAULT_MAIL_SETTINGS: PayConfirmMailSettings = { boxes: [], banks: DEFAULT_MAIL_BANKS, autoPull: false };

const isSender = (s: string) => /^[^\s@()"]+(@[^\s@()"]+)?\.[a-z]{2,}$/i.test(s) || /^[^\s@()"]+@[^\s@()"]+\.[a-z]{2,}$/i.test(s);

/** กันค่าพังจากฐานข้อมูล */
export function cleanMailSettings(v: unknown): PayConfirmMailSettings {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const boxes = Array.isArray(o.boxes) ? [...new Set(o.boxes.map((b) => String(b ?? "").trim().toLowerCase()).filter((b) => b.includes("@")))].slice(0, 10) : [];
  let banks: MailBank[] = DEFAULT_MAIL_BANKS;
  if (Array.isArray(o.banks)) {
    banks = o.banks.map((b) => {
      const r = b && typeof b === "object" ? (b as Record<string, unknown>) : {};
      const from = Array.isArray(r.from) ? [...new Set(r.from.map((f) => String(f ?? "").trim().toLowerCase()).filter(isSender))].slice(0, 10) : [];
      return { key: String(r.key ?? "").trim().slice(0, 20), label: String(r.label ?? "").trim().slice(0, 40), from };
    }).filter((b) => b.key && b.label).slice(0, 10);
  }
  return { boxes, banks, autoPull: o.autoPull === true };
}

// ── ช่วงเวลา (วันนี้ / 7 / 30 วัน / เลือกเดือน / กำหนดเอง) — เวลาไทย ─────────────────────────
export type MailRangePreset = "today" | "7d" | "30d" | "month" | "custom";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (iso: string, n: number) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n)).toISOString().slice(0, 10);

/** คืนช่วงวัน {from,to} (รวมทั้งสองวัน) หรือข้อความผิดพลาด */
export function mailRange(preset: MailRangePreset, today: string, opt: { month?: string; from?: string; to?: string } = {}): { from: string; to: string } | { error: string } {
  if (preset === "today") return { from: today, to: today };
  if (preset === "7d") return { from: addDays(today, -6), to: today };
  if (preset === "30d") return { from: addDays(today, -29), to: today };
  if (preset === "month") {
    const m = String(opt.month ?? "");
    if (!/^\d{4}-\d{2}$/.test(m)) return { error: "เลือกเดือนก่อน" };
    const last = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
    return { from: `${m}-01`, to: last < today ? last : today };
  }
  const from = String(opt.from ?? ""), to = String(opt.to ?? "");
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return { error: "เลือกวันเริ่มและวันสิ้นสุด" };
  if (from > to) return { error: "วันเริ่มต้องไม่หลังวันสิ้นสุด" };
  if (addDays(from, 92) < to) return { error: "ดึงได้ไม่เกิน 3 เดือนต่อครั้ง" };
  return { from, to };
}

/** เที่ยงคืนเวลาไทยของวันนั้น เป็นวินาที epoch (Gmail รับ after:/before: แบบ epoch) */
export const bkkMidnightEpoch = (iso: string) => Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 1000) - 7 * 3600;

/** คำค้น Gmail: เมลจากผู้ส่งของธนาคารที่เลือก ในช่วงวัน · คืน "" ถ้าไม่มีผู้ส่ง */
export function mailQuery(banks: MailBank[], range: { from: string; to: string }): string {
  const senders = [...new Set(banks.flatMap((b) => b.from))];
  if (!senders.length) return "";
  return `from:(${senders.join(" OR ")}) after:${bkkMidnightEpoch(range.from)} before:${bkkMidnightEpoch(addDays(range.to, 1))}`;
}

/** เมลนี้มาจากธนาคารไหน (ดูจากผู้ส่ง) */
export function bankOfSender(from: string, banks: MailBank[]): MailBank | null {
  const f = String(from ?? "").toLowerCase();
  return banks.find((b) => b.from.some((s) => f.includes(s))) ?? null;
}

// ── อ่านเมล (ตัวอ่านธรรมดา) ──────────────────────────────────────────────────
export type MailRead = {
  direction: "in" | "out" | null;
  amount: number | null;
  toName: string;
  toAccount: string;
  fromAccount: string;
  paidAt: string | null;
  refNo: string;
};

const IN_RE = /เงินเข้า|รับโอน|รับเงิน|ได้รับเงิน|เงินโอนเข้า|ฝากเงิน|deposit|incoming|received|credited|money in/i;
const OUT_RE = /โอนเงิน|เงินออก|ชำระ|จ่ายบิล|จ่ายเงิน|หักบัญชี|ถอนเงิน|transfer|payment|paid|debited|withdraw|bill pay/i;

function directionOf(text: string): "in" | "out" | null {
  const i = IN_RE.test(text), o = OUT_RE.test(text);
  if (i && !o) return "in";
  if (o && !i) return "out";
  return null;
}

/** แปลงเนื้อเมลเป็นบรรทัด (ตัด tag HTML) */
export function mailLines(text: string, html = ""): string[] {
  const src = text.trim() ? text : html.replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<\/t[dh]>/gi, " ").replace(/<[^>]+>/g, " ");
  return src.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const num = (s: string) => Number(s.replace(/,/g, ""));
/** ค่าที่อยู่หลังป้าย (บรรทัดเดียวกัน หรือบรรทัดถัดไปถ้าบรรทัดนี้มีแค่ป้าย) */
function after(lines: string[], label: RegExp): string {
  for (let i = 0; i < lines.length; i++) {
    const m = label.exec(lines[i]);
    if (!m) continue;
    const rest = lines[i].slice(m.index + m[0].length).replace(/^\s*[:：]\s*/, "").trim();
    if (rest) return rest;
    if (lines[i + 1]) return lines[i + 1];
  }
  return "";
}

/** อ่านเมลแจ้งโอนแบบไม่ใช้ AI — ได้ยอดเงิน = ใช้ได้ · ไม่ได้ยอด = ส่งให้ AI อ่านต่อ (ข้อ 2) */
export function parseBankMail(m: { subject: string; text: string; html?: string }): MailRead {
  const lines = mailLines(m.text, m.html ?? "");
  const all = lines.join("\n");
  const direction = directionOf(m.subject) ?? directionOf(all);

  let amount: number | null = null;
  const amtLabel = /(?:จำนวนเงิน|ยอดเงิน|ยอดโอน|ยอดชำระ|amount)\s*(?:\(\s*(?:บาท|THB)\s*\))?\s*[:：]?\s*(?:THB|฿|บาท)?\s*([\d,]+\.\d{2})/i.exec(all);
  const amtUnit = /([\d,]+\.\d{2})\s*(?:บาท|THB|baht)/i.exec(all) ?? /(?:THB|฿)\s*([\d,]+\.\d{2})/i.exec(all);
  const amtHit = amtLabel ?? amtUnit;
  if (amtHit) { const n = num(amtHit[1]); if (n > 0) amount = n; }

  const toName = after(lines, /(?:ชื่อบัญชีผู้รับ(?:เงิน)?|ชื่อผู้รับ(?:เงิน)?|ผู้รับเงิน|ผู้รับ|โอนให้|ไปยัง|to account name|beneficiary name|to name|payee)/i).replace(/\s*(?:เลขที่บัญชี|บัญชี|account).*$/i, "").slice(0, 80);
  const accRe = /(?:เลขที่บัญชีผู้รับ|บัญชีผู้รับ|to account(?: no\.?)?|beneficiary account)\s*[:：]?\s*([xX*\d][xX*\d\- ]{5,})/i.exec(all);
  const fromRe = /(?:จากบัญชี|บัญชีผู้โอน|from account(?: no\.?)?)\s*[:：]?\s*([xX*\d][xX*\d\- ]{5,})/i.exec(all);
  const refRe = /(?:เลขที่อ้างอิง|รหัสอ้างอิง|เลขที่รายการ|reference(?: no\.?| number)?|ref\.? ?no\.?|transaction (?:no\.?|id))\s*[:：]?\s*([A-Za-z0-9][A-Za-z0-9\-]{3,})/i.exec(all);
  const dateLine = after(lines, /(?:วันที่(?:และเวลา)?(?:ทำรายการ|โอน)?|date(?:\/time)?|transaction date)/i);

  return {
    direction, amount,
    toName: normalizeName(toName) ? toName.trim() : "",
    toAccount: accRe ? accRe[1].replace(/[\s-]/g, "") : "",
    fromAccount: fromRe ? fromRe[1].replace(/[\s-]/g, "") : "",
    paidAt: dateLine ? parseSlipDatetime(dateLine) : null,
    refNo: refRe ? refRe[1] : "",
  };
}

/** คำสั่งให้ AI อ่านเมล (ข้อ 2) — ตอบ JSON รูปแบบเดียวกับตัวอ่านสลิป + direction */
export const MAIL_READ_SYSTEM = "คุณอ่านอีเมลแจ้งผลการทำรายการจากธนาคารไทย ตอบกลับเป็น JSON อย่างเดียว รูปแบบ {\"direction\": \"out|in|unknown\" (out = เงินออกจากบัญชีเรา เช่น โอน/ชำระ/หักบัญชี · in = เงินเข้าบัญชีเรา), \"amount\": <จำนวนเงินเป็นตัวเลข>, \"name\": \"<ชื่อผู้รับเงิน>\", \"account\": \"<เลขบัญชีผู้รับ>\", \"from_account\": \"<เลขบัญชีผู้โอน>\", \"bank\": \"<ธนาคารผู้โอน>\", \"to_bank\": \"<ธนาคารผู้รับ>\", \"datetime\": \"<วันเวลาที่ทำรายการ>\", \"ref\": \"<เลขอ้างอิง>\"} ถ้าไม่ใช่เมลแจ้งการโอน/ชำระเงิน ให้ amount เป็น null · หาค่าไหนไม่เจอใส่ค่าว่าง";

export function mailAiDirection(j: Record<string, unknown> | null): "in" | "out" | null {
  const d = String(j?.direction ?? "").toLowerCase();
  return d === "in" ? "in" : d === "out" ? "out" : null;
}

/** ย่อเนื้อเมลไว้ดูในแผงขวา + ส่งให้ AI (ไม่เกิน n ตัวอักษร) */
export function mailBodyText(text: string, html: string, n = 3000): string {
  return mailLines(text, html).join("\n").slice(0, n);
}
