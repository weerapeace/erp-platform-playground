/**
 * บอทไลน์รับของเข้าออนไลน์ — กติกาล้วน (ไม่มี I/O) · ฝั่ง server = lib/online-receive-line-server.ts · คู่มือ docs/online-receive.md
 *   เจ้าของเลือก 2026-12-19: แบบ B · ยืนยัน 2 ครั้ง · ข้อเสนอ 1-5 + เปิดขายก่อนตรวจ QC (ข้อเสนอ 6)
 *   พนักงานพิมพ์ในกลุ่ม เช่น "TTM 131 สีดำ เข้า 50 ใบ" / "TTM131 ดำ เข้า49 เสีย1 ด้ายหลุด"
 *     ครั้งที่ 1 "ใช่ตัวนี้ไหม" (ไม่แน่ใจ = ให้เลือก 3 ตัวพร้อมรูป)
 *     ครั้งที่ 2 ไม่มีของเสีย = "เปิดขายเลยไหม" (ของยังอยู่ QC ตรวจทีหลังในเว็บ) · มีของเสีย = บันทึก QC + เปิดขายของดี
 *   พิมพ์ "ยกเลิก" ภายใน 10 นาที = ย้อนใบล่าสุดของตัวเอง
 */
import type { QcBad } from "@/lib/online-receive";

export const ONLINE_RECEIVE_LINE_SLOT = "online_receive";
export const ONLINE_RECEIVE_LINE_MINUTES = 10;
export const ONLINE_RECEIVE_LINE_FOLDER = "online-receive/line";

export type ParsedReceive = { query: string; mo_no: string | null; good: number; bad: QcBad[]; tokens: string[] };
export type LineCandidate = { mo_id: string; mo_no: string; code: string; name: string; waiting: number; image_key: string | null; sample?: boolean };
export type RankedCandidate = LineCandidate & { score: number; matched: number };

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const UNIT = "(?:ใบ|ชิ้น|ตัว|อัน|คู่|pcs?)?";
const normalize = (t: string) => t.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d))).replace(/\s+/g, " ").trim();
const squash = (t: string) => t.toLowerCase().replace(/[\s\-_/.]+/g, "");

/** พิมพ์ "ยกเลิก" = ย้อนใบล่าสุดของตัวเอง */
/** โหมดทดลอง (เจ้าของเลือก 2026-12-19 แบบ A): ขึ้นต้น "ทดลอง" / "test" = ไม่แตะสต็อก · คืนข้อความที่เหลือ */
export function splitTrial(raw: string): { trial: boolean; text: string } {
  const m = /^\s*(?:🧪\s*)?(?:ทดลอง|test)\s*[:：\-·]?\s*/i.exec(raw ?? "");
  return m ? { trial: true, text: (raw ?? "").slice(m[0].length) } : { trial: false, text: raw ?? "" };
}
export const TRIAL_BADGE = "🧪 ทดลอง — ไม่แตะสต็อกจริง";
/** เลขใบตัวอย่าง (ข้อเสนอ 1) */
export const sampleMoNo = (i: number) => `MO-ทดลอง-${String(i + 1).padStart(3, "0")}`;

export const isUndoText = (t: string) => /^(ยกเลิก|ย้อน|undo|cancel)$/i.test(normalize(t));

const UNIT_REQ = "(?:ใบ|ชิ้น|ตัว|อัน|คู่|pcs?)";
/** คำพูดนำที่ไม่ใช่ชื่อสินค้า (ตัดออกจากคำค้น) */
const FILLER = /(?:^|\s)(?:รับงาน|รับของ|รับเข้า|รับ|เข้า|ของ|งาน|จำนวน|ทั้งหมด|ค่ะ|คะ|ครับ|นะ|จ้า)(?=\s|$)/g;

/**
 * แยกข้อความพนักงาน → คำค้นสินค้า + จำนวนดี/เสีย · ไม่มีตัวเลขจำนวน = คืน null
 *   จำนวนดี: "เข้า 50" / "ดี 50" / "รับ 50" / "รับงาน 50" หรือ "50 ใบ" (เลข + หน่วย ที่ไม่ใช่ของเสีย) · แก้ 2026-12-19: "ทดลอง รับงาน TTM131 สีดำ 100 ใบ" เคยเงียบ
 */
export function parseReceiveText(raw: string): ParsedReceive | null {
  const text = normalize(raw);
  if (!text || text.length > 300) return null;
  const bad: QcBad[] = [];
  const badRe = new RegExp(`เสีย\\s*(\\d{1,5})\\s*${UNIT}\\s*([^\\d/,]*?)(?=$|\\s*(?:เสีย|/|,|เข้า|ดี\\s*\\d|\\d{1,5}\\s*${UNIT_REQ}))`, "gi");
  let rest = text;
  for (let m = badRe.exec(text); m; m = badRe.exec(text)) {
    const qty = Number(m[1]);
    const reason = m[2].replace(/^(เพราะ|สาเหตุ|:)\s*/, "").trim().slice(0, 80);
    if (qty > 0) bad.push({ reason: reason || "ไม่ระบุ", qty });
    rest = rest.replace(m[0], " ");
  }
  let good = 0;
  const kw = new RegExp(`(?:เข้า|ดี|รับ(?:งาน|ของ|เข้า)?)\\s*(\\d{1,5})\\s*${UNIT}`, "i").exec(rest);
  const unit = kw ? null : new RegExp(`(?:^|\\s)(\\d{1,5})\\s*${UNIT_REQ}(?=\\s|$)`, "i").exec(rest);
  const hit = kw ?? unit;
  if (hit) { good = Number(hit[1]); rest = rest.replace(hit[0], " "); }
  if (!good && !bad.length) return null;
  const moM = /MO-?\d{4}-?\d{3,6}/i.exec(text);
  const mo_no = moM ? moM[0].toUpperCase().replace(/^MO-?(\d{4})-?(\d+)$/, "MO-$1-$2") : null;
  const query = (moM ? rest.replace(moM[0], " ") : rest).replace(FILLER, " ").replace(/[/,:]+/g, " ").replace(/\s+/g, " ").trim();
  return { query, mo_no, good, bad, tokens: queryTokens(query) };
}

/** ข้อความที่ "น่าจะรับของ แต่ลืมใส่จำนวน" (มีรหัสสินค้า/เลขใบสั่งงาน + คำว่ารับ/เข้า) → คืนคำค้น ไม่ใช่ = null */
export function receiveWithoutQty(raw: string, trial = false): ParsedReceive | null {
  const text = normalize(raw);
  if (!text || text.length > 300 || parseReceiveText(text)) return null;
  const hasCode = /[A-Za-z]{1,6}\s*-?\s*\d{1,6}/.test(text);
  if (!hasCode || !(trial || /รับ|เข้า|ส่งคืน|QC/i.test(text))) return null;
  const moM = /MO-?\d{4}-?\d{3,6}/i.exec(text);
  const mo_no = moM ? moM[0].toUpperCase().replace(/^MO-?(\d{4})-?(\d+)$/, "MO-$1-$2") : null;
  const query = (moM ? text.replace(moM[0], " ") : text).replace(FILLER, " ").replace(/\s+/g, " ").trim();
  return { query, mo_no, good: 0, bad: [], tokens: queryTokens(query) };
}

/** รหัสผิด/ไม่มีในใบสั่งงาน: เดาตัวใกล้เคียง (ตัวอักษรรหัสเดียวกัน แล้วเลขใกล้กันก่อน) สูงสุด 3 */
export function suggestCandidates(p: ParsedReceive, cands: LineCandidate[]): LineCandidate[] {
  const codeTok = p.tokens.find((t) => /[a-z]/.test(t) && /\d/.test(t));
  if (!codeTok) return [];
  const letters = codeTok.replace(/[^a-z]/g, ""), digits = Number(codeTok.replace(/\D/g, "").slice(0, 6)) || 0;
  return cands.map((c) => {
    const m = /^([a-z]+)\s*-?\s*(\d+)/.exec(c.code.toLowerCase());
    if (!m) return null;
    const sameLetters = m[1] === letters ? 0 : m[1].startsWith(letters.slice(0, 2)) ? 1 : 9;
    if (sameLetters === 9) return null;
    return { c, d: sameLetters * 100000 + Math.abs(Number(m[2]) - digits) };
  }).filter((x): x is { c: LineCandidate; d: number } => !!x)
    .sort((a, b) => a.d - b.d || b.c.waiting - a.c.waiting)
    .filter((x, i, arr) => arr.findIndex((y) => y.c.mo_id === x.c.mo_id) === i)
    .slice(0, 3).map((x) => x.c);
}

/** คำค้น: รหัส (ตัวอักษร+เลขที่เว้นวรรคก็รวมกัน เช่น "TTM 131" → ttm131) · คำไทย (ตัด "สี" นำหน้า) */
export function queryTokens(query: string): string[] {
  const out: string[] = [];
  let rest = query;
  rest = rest.replace(/([A-Za-z]{1,6})\s*-?\s*(\d{1,6}[A-Za-z]{0,3})/g, (_, a: string, b: string) => { out.push(`${a}${b}`.toLowerCase()); return " "; });
  for (const w of rest.split(/[\s,/]+/)) {
    const t = w.replace(/^สี(?=.)/, "").trim().toLowerCase();
    if (t.length >= 2 || /\d/.test(t)) out.push(t);
  }
  return [...new Set(out.filter(Boolean))];
}

/** เรียงใบสั่งงานที่น่าจะใช่ · confident = ตัวบนสุดชัดเจน (เจอคำค้นครบ + ชนะตัวที่ 2) */
export function rankCandidates(p: ParsedReceive, cands: LineCandidate[]): { list: RankedCandidate[]; confident: boolean } {
  const scored = cands.map((c) => {
    if (p.mo_no && c.mo_no.toUpperCase() === p.mo_no) return { ...c, score: 1000, matched: p.tokens.length };
    const code = squash(c.code), hay = squash(`${c.code} ${c.name}`);
    let score = 0, matched = 0;
    for (const t of p.tokens) {
      const k = squash(t);
      if (!k) continue;
      if (/[a-z]/.test(k) && /\d/.test(k)) { if (code.includes(k)) { score += code.startsWith(k) ? 15 : 10; matched++; } else if (hay.includes(k)) { score += 6; matched++; } }
      else if (hay.includes(k)) { score += /[a-z0-9]/.test(k) ? 2 : 3; matched++; }
    }
    return { ...c, score, matched };
  }).filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || b.waiting - a.waiting || a.mo_no.localeCompare(b.mo_no));
  const [top, second] = scored;
  const confident = !!top && (top.score >= 1000 || (top.matched === p.tokens.length && (!second || top.score > second.score)));
  return { list: scored.slice(0, 3), confident };
}

// ---------------------------------------------------------------- ปุ่ม (postback)

/** a=รับเท่าที่รอ (กรอกเกิน) · p=เลือกตัวที่ v · y=ใช่ตัวนี้ · n=ไม่ใช่ · x=ยกเลิก · o=เปิดขาย(ยังไม่ตรวจ/หรือ QC+ขาย) · c=ตรวจแล้วดีหมด+ขาย · k=รับเข้า QC อย่างเดียว · u=ย้อนใบ */
export type OrlOp = "a" | "p" | "y" | "n" | "x" | "o" | "c" | "k" | "u";
const OPS = new Set<OrlOp>(["a", "p", "y", "n", "x", "o", "c", "k", "u"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const orlData = (op: OrlOp, sid: string, v = "") => `orl:${op}:${sid}${v ? `:${v}` : ""}`;
export function parseOrlData(d: unknown): { op: OrlOp; sid: string; v: string } | null {
  const m = /^orl:([a-z]):([0-9a-f-]{36})(?::([0-9]{1,2}))?$/i.exec(String(d ?? ""));
  if (!m || !OPS.has(m[1] as OrlOp) || !UUID.test(m[2])) return null;
  return { op: m[1] as OrlOp, sid: m[2].toLowerCase(), v: m[3] ?? "" };
}

// ---------------------------------------------------------------- ข้อความตอบ

type Msg = Record<string, unknown>;
const qr = (items: { label: string; data: string; text: string }[]) => ({
  items: items.map((i) => ({ type: "action", action: { type: "postback", label: i.label.slice(0, 20), data: i.data, displayText: i.text.slice(0, 300) } })),
});
const txt = (text: string, extra: Msg = {}): Msg => ({ type: "text", text: text.slice(0, 2000), wrap: true, ...extra });
const badTotal = (b: QcBad[]) => b.reduce((s, x) => s + x.qty, 0);
export const qtyLine = (good: number, bad: QcBad[]) =>
  `ดี ${good}${bad.length ? ` · เสีย ${badTotal(bad)} (${bad.map((b) => `${b.reason} ${b.qty}`).join(", ")})` : ""}`;

function productBubble(c: LineCandidate, img: string | null, lines: string[], footer?: Msg): Msg {
  return {
    type: "bubble", size: "kilo",
    hero: img ? { type: "image", url: img, size: "full", aspectRatio: "1:1", aspectMode: "cover" }
      : { type: "box", layout: "vertical", height: "120px", backgroundColor: "#f1f5f9", justifyContent: "center", contents: [txt("ไม่มีรูป", { size: "xs", color: "#94a3b8", align: "center" })] },
    body: { type: "box", layout: "vertical", spacing: "xs", contents: [
      txt(c.code, { weight: "bold", size: "md" }),
      txt(c.name.slice(0, 80), { size: "sm", color: "#334155" }),
      txt(`${c.mo_no} · ช่างส่งคืนรอ QC ${c.waiting}`, { size: "xs", color: "#64748b" }),
      ...lines.map((l) => txt(l, { size: "sm", color: "#0f172a", margin: "sm" })),
    ] },
    ...(footer ? { footer } : {}),
  };
}

/** ครั้งที่ 1: ใช่ตัวนี้ไหม */
export function confirmItemMessage(sid: string, c: LineCandidate, p: { good: number; bad: QcBad[] }, img: string | null): Msg {
  return {
    type: "flex", altText: `ใช่ ${c.code} ไหม? ${qtyLine(p.good, p.bad)}`.slice(0, 400),
    contents: productBubble(c, img, ["ใช่ตัวนี้ไหม?", qtyLine(p.good, p.bad)]),
    quickReply: qr([
      { label: "✅ ใช่", data: orlData("y", sid), text: "ใช่" },
      { label: "❌ ไม่ใช่", data: orlData("n", sid), text: "ไม่ใช่" },
      { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
    ]),
  };
}

/** ไม่แน่ใจ: ให้เลือก (สูงสุด 3 ตัว พร้อมรูป) */
export function pickItemMessage(sid: string, list: LineCandidate[], img: (c: LineCandidate) => string | null, p: { good: number; bad: QcBad[] }): Msg {
  return {
    type: "flex", altText: `ตัวไหนครับ? ${list.map((c) => c.code).join(" / ")}`.slice(0, 400),
    contents: { type: "carousel", contents: list.map((c, i) => productBubble(c, img(c), [qtyLine(p.good, p.bad)], {
      type: "box", layout: "vertical", contents: [{ type: "button", style: "primary", height: "sm", color: "#ea580c", action: { type: "postback", label: "ตัวนี้", data: orlData("p", sid, String(i)), displayText: `ตัวนี้ ${c.code}` } }],
    })) },
    quickReply: qr([
      { label: "ไม่มีในนี้", data: orlData("n", sid), text: "ไม่มีในนี้" },
      { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
    ]),
  };
}

/** ครั้งที่ 2: เปิดขายเลยไหม (online = ยอดคลังออนไลน์ตอนนี้) */
export function askSaleMessage(sid: string, c: LineCandidate, p: { good: number; bad: QcBad[] }, online: number): Msg {
  if (p.bad.length) {
    return txt(`${c.code}: บันทึก QC ${qtyLine(p.good, p.bad)}\nแล้วเปิดขายของดี ${p.good} ชิ้นเลยไหม?\nคลังออนไลน์ ${online} → ${online + p.good}`, {
      quickReply: qr([
        { label: "✅ บันทึก+เปิดขาย", data: orlData("o", sid), text: "บันทึก QC + เปิดขาย" },
        { label: "รับเข้า QC อย่างเดียว", data: orlData("k", sid), text: "รับเข้า QC อย่างเดียว" },
        { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
      ]),
    });
  }
  return txt(`${c.code}: เปิดขาย ${p.good} ชิ้นเลยไหม?\n(ของยังอยู่ที่ QC — ตรวจทีหลังในเว็บ)\nคลังออนไลน์ ${online} → ${online + p.good}`, {
    quickReply: qr([
      { label: "✅ เปิดขายเลย", data: orlData("o", sid), text: "เปิดขายเลย" },
      { label: "ตรวจแล้ว ดีหมด", data: orlData("c", sid), text: "ตรวจ QC แล้ว ดีหมด เปิดขาย" },
      { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
    ]),
  });
}

/** กรอกเกินที่ช่างส่งคืนรอ QC → ให้เลือก "รับเท่าที่รอ" แทนการพิมพ์ใหม่ */
export function overQtyMessage(sid: string, c: LineCandidate, p: { good: number; bad: QcBad[] }): Msg {
  const maxGood = Math.max(0, c.waiting - badTotal(p.bad));
  return txt(`${c.code}: พิมพ์ ${qtyLine(p.good, p.bad)} แต่ช่างส่งคืนรอ QC แค่ ${c.waiting} ชิ้น\nรับเท่าที่รอ (ดี ${maxGood}${p.bad.length ? ` เสีย ${badTotal(p.bad)}` : ""}) ไหม? หรือพิมพ์ใหม่`, {
    quickReply: qr([
      ...(maxGood > 0 ? [{ label: `✅ รับ ${maxGood}`, data: orlData("a", sid), text: `รับเท่าที่รอ ${maxGood}` }] : []),
      { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
    ]),
  });
}

export const undoQuick = (sid: string) => qr([{ label: "↩️ ย้อนใบนี้", data: orlData("u", sid), text: "ย้อนใบนี้" }]);
