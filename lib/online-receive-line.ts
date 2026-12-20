/**
 * บอทไลน์รับของเข้าออนไลน์ — กติกาล้วน (ไม่มี I/O) · ฝั่ง server = lib/online-receive-line-server.ts · คู่มือ docs/online-receive.md
 *   เจ้าของเลือก 2026-12-19: แบบ B · ยืนยัน 2 ครั้ง · ข้อเสนอ 1-5 + เปิดขายก่อนตรวจ QC (ข้อเสนอ 6)
 *   พนักงานพิมพ์ในกลุ่ม เช่น "TTM 131 สีดำ เข้า 50 ใบ" / "TTM131 ดำ เข้า49 เสีย1 ด้ายหลุด"
 *     ครั้งที่ 1 "ใช่ตัวนี้ไหม" (ไม่แน่ใจ = ให้เลือก 3 ตัวพร้อมรูป)
 *     ครั้งที่ 2 ไม่มีของเสีย = "เปิดขายเลยไหม" (ของยังอยู่ QC ตรวจทีหลังในเว็บ) · มีของเสีย = บันทึก QC + เปิดขายของดี
 *   พิมพ์ "ยกเลิก" ภายใน 10 นาที = ย้อนใบล่าสุดของตัวเอง
 */
import type { QcBad } from "@/lib/online-receive";
import { ORL_DEFAULTS, ORL_DEFAULT_MSGS, fillMsg, orlEditWithin, type OrlSettings } from "@/lib/online-receive-line-settings";

export const ONLINE_RECEIVE_LINE_SLOT = "online_receive";
export const ONLINE_RECEIVE_LINE_MINUTES = 10;
export const ONLINE_RECEIVE_LINE_FOLDER = "online-receive/line";

export type ParsedReceive = { query: string; mo_no: string | null; good: number; bad: QcBad[]; tokens: string[] };
export type LineCandidate = { mo_id: string; mo_no: string; code: string; name: string; waiting: number; image_key: string | null; sample?: boolean };
export type RankedCandidate = LineCandidate & { score: number; matched: number };

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const normalize = (t: string) => t.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d))).replace(/\s+/g, " ").trim();
const squash = (t: string) => t.toLowerCase().replace(/[\s\-_/.]+/g, "");
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** คำหลายคำ → ทางเลือกใน regex (คำยาวก่อน กัน "รับ" กิน "รับงาน") */
const alt = (ws: string[]) => (ws.length ? `(?:${[...ws].sort((x, y) => y.length - x.length).map(esc).join("|")})` : "(?!)");

/** โหมดทดลอง: ขึ้นต้นคำทดลอง (ค่าเริ่ม "ทดลอง" / "test") = ไม่แตะสต็อก · คืนข้อความที่เหลือ */
export function splitTrial(raw: string, s: Pick<OrlSettings, "trial_words"> = ORL_DEFAULTS): { trial: boolean; text: string } {
  const m = new RegExp(`^\\s*(?:🧪\\s*)?${alt(s.trial_words)}\\s*[:：\\-·]?\\s*`, "i").exec(raw ?? "");
  if (m) return { trial: true, text: (raw ?? "").slice(m[0].length) };
  // คำทดลองไว้ท้ายก็ได้: "WK44 30 ทดลอง" (เจ้าของลองพิมพ์จริง 2026-12-19)
  const e = new RegExp(`\\s+(?:🧪\\s*)?${alt(s.trial_words)}\\s*$`, "i").exec(raw ?? "");
  return e ? { trial: true, text: (raw ?? "").slice(0, e.index) } : { trial: false, text: raw ?? "" };
}
/** คำเรียก (ถ้าเปิดบังคับ): ต้องขึ้นต้นคำเรียก + เว้นวรรค/เครื่องหมาย · คืนข้อความที่เหลือ · ไม่บังคับ = ผ่านเสมอ */
export function splitTrigger(raw: string, s: Pick<OrlSettings, "require_trigger" | "triggers">): { ok: boolean; text: string } {
  if (!s.require_trigger) return { ok: true, text: raw ?? "" };
  const m = new RegExp(`^\\s*${alt(s.triggers)}(?=\\s|[:：\\-·]|$)\\s*[:：\\-·]?\\s*`, "i").exec(raw ?? "");
  return m ? { ok: true, text: (raw ?? "").slice(m[0].length) } : { ok: false, text: raw ?? "" };
}
/** ตัดคำทดลอง + คำเรียก (สลับลำดับได้: "ทดลอง รับ …" / "รับ ทดลอง …") */
export function splitPrefixes(raw: string, s: OrlSettings): { trial: boolean; triggered: boolean; text: string } {
  let { trial, text } = splitTrial(raw, s);
  const tg = splitTrigger(text, s);
  text = tg.text;
  if (!trial) { const t2 = splitTrial(text, s); trial = t2.trial; text = t2.text; }
  return { trial, triggered: tg.ok, text };
}
export const TRIAL_BADGE = ORL_DEFAULT_MSGS.trial_badge;
/** เลขใบตัวอย่าง (ข้อเสนอ 1) */
export const sampleMoNo = (i: number) => `MO-ทดลอง-${String(i + 1).padStart(3, "0")}`;

export const isUndoText = (t: string, s: Pick<OrlSettings, "undo_words"> = ORL_DEFAULTS) =>
  new RegExp(`^${alt(s.undo_words)}$`, "i").test(normalize(t));

const fillerRe = (s: OrlSettings) => new RegExp(`(?:^|\\s)${alt([...s.filler_words, ...s.good_words])}(?=\\s|$)`, "gi");
const CODE_RE = /[A-Za-z]{1,6}\s*-?\s*\d{1,6}[A-Za-z]{0,3}(?:-\d{1,3})?/g;
/** ตอบแค่จำนวน (หลังบอทถาม "ลืมใส่จำนวน"): "30" / "เข้า 30" / "30 ใบ" / "เข้า29 เสีย1 ด้ายหลุด" · มีชื่อสินค้าปน = null */
export function parseQtyOnly(raw: string, s: OrlSettings = ORL_DEFAULTS): { good: number; bad: QcBad[] } | null {
  const text = normalize(raw);
  if (!text || text.length > 120) return null;
  const bare = new RegExp(`^(\\d{1,5})\\s*(?:${alt(s.units)})?$`, "i").exec(text.replace(fillerRe(s), " ").trim());
  if (bare) return Number(bare[1]) > 0 ? { good: Number(bare[1]), bad: [] } : null;
  const p = parseReceiveText(text, s);
  return p && !p.query && !p.mo_no ? { good: p.good, bad: p.bad } : null;
}
const moOf = (text: string) => {
  const moM = /MO-?\d{4}-?\d{3,6}/i.exec(text);
  return { moM, mo_no: moM ? moM[0].toUpperCase().replace(/^MO-?(\d{4})-?(\d+)$/, "MO-$1-$2") : null };
};

/**
 * แยกข้อความพนักงาน → คำค้นสินค้า + จำนวนดี/เสีย · ไม่มีตัวเลขจำนวน = คืน null
 *   จำนวนดี: "<คำของดี> 50" (เข้า/ดี/รับ/รับงาน…) หรือ "50 <หน่วย>" ที่ไม่ใช่ของเสีย · ของเสีย: "<คำของเสีย> 1 <สาเหตุ>" · คำทั้งหมดแก้ได้ในค่าตั้ง
 */
export function parseReceiveText(raw: string, s: OrlSettings = ORL_DEFAULTS): ParsedReceive | null {
  const text = normalize(raw);
  if (!text || text.length > 300) return null;
  const UNIT = `(?:${alt(s.units)})?`, UNIT_REQ = alt(s.units), GOOD = alt(s.good_words), BAD = alt(s.bad_words);
  const bad: QcBad[] = [];
  const badRe = new RegExp(`${BAD}\\s*(\\d{1,5})\\s*${UNIT}\\s*([^\\d/,]*?)(?=$|\\s*(?:${BAD}|/|,|${GOOD}\\s*\\d|\\d{1,5}\\s*${UNIT_REQ}))`, "gi");
  let rest = text;
  for (let m = badRe.exec(text); m; m = badRe.exec(text)) {
    const qty = Number(m[1]);
    const reason = m[2].replace(/^(เพราะ|สาเหตุ|:)\s*/, "").trim().slice(0, 80);
    if (qty > 0) bad.push({ reason: reason || "ไม่ระบุ", qty });
    rest = rest.replace(m[0], " ");
  }
  let good = 0;
  const kw = new RegExp(`${GOOD}\\s*(\\d{1,5})\\s*${UNIT}`, "i").exec(rest);
  const unit = kw || !s.units.length ? null : new RegExp(`(?:^|\\s)(\\d{1,5})\\s*${UNIT_REQ}(?=\\s|$)`, "i").exec(rest);
  const hit = kw ?? unit;
  if (hit) { good = Number(hit[1]); rest = rest.replace(hit[0], " "); }
  else if (s.bare_number && !bad.length) {
    // "WK44 30" → 30 = จำนวน (เลขโดด ๆ ที่ไม่ใช่ส่วนของรหัส/เลขใบ · ต้องมีรหัสในข้อความ กันแชตทั่วไป)
    const masked = rest.replace(/MO-?\d{4}-?\d{3,6}/gi, (m) => " ".repeat(m.length)).replace(CODE_RE, (m) => " ".repeat(m.length));
    if (masked !== rest) {
      const nums = [...masked.matchAll(/(?:^|\s)(\d{1,5})(?=\s|$)/g)];
      const m = nums[nums.length - 1];
      if (m && m.index != null) {
        const at = m.index + m[0].length - m[1].length;
        good = Number(m[1]); rest = rest.slice(0, at) + " " + rest.slice(at + m[1].length);
      }
    }
  }
  if (!good && !bad.length) return null;
  const { moM, mo_no } = moOf(text);
  const query = (moM ? rest.replace(moM[0], " ") : rest).replace(fillerRe(s), " ").replace(/[/,:]+/g, " ").replace(/\s+/g, " ").trim();
  return { query, mo_no, good, bad, tokens: queryTokens(query) };
}

/** ข้อความที่ "น่าจะรับของ แต่ลืมใส่จำนวน" (มีรหัสสินค้า/เลขใบ + คำของดี/ทดลอง/คำเรียก) → คืนคำค้น ไม่ใช่ = null */
export function receiveWithoutQty(raw: string, trial = false, s: OrlSettings = ORL_DEFAULTS, triggered = false): ParsedReceive | null {
  const text = normalize(raw);
  if (!text || text.length > 300 || parseReceiveText(text, s)) return null;
  const hasCode = /[A-Za-z]{1,6}\s*-?\s*\d{1,6}/.test(text);
  const intent = trial || (s.require_trigger && triggered) || new RegExp(`${alt(s.good_words)}|ส่งคืน|QC`, "i").test(text);
  if (!hasCode || !intent) return null;
  const { moM, mo_no } = moOf(text);
  const query = (moM ? text.replace(moM[0], " ") : text).replace(fillerRe(s), " ").replace(/\s+/g, " ").trim();
  return { query, mo_no, good: 0, bad: [], tokens: queryTokens(query) };
}

/** รหัสผิด/ไม่มีในใบสั่งงาน: เดาตัวใกล้เคียง (ตัวอักษรรหัสเดียวกัน แล้วเลขใกล้กันก่อน) */
export function suggestCandidates(p: ParsedReceive, cands: LineCandidate[], max = 3): LineCandidate[] {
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
    .slice(0, Math.max(1, max)).map((x) => x.c);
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
export function rankCandidates(p: ParsedReceive, cands: LineCandidate[], max = 3): { list: RankedCandidate[]; confident: boolean } {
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
  return { list: scored.slice(0, Math.max(1, max)), confident };
}

/** ค้นตัวจากคำพิมพ์อิสระ (หน้าเล็ก "เปลี่ยนรหัส" / คำพิมพ์ "ย้าย") — ไม่เจอตรง ๆ = เดาตัวใกล้เคียง */
export function findCandidates(q: string, cands: LineCandidate[], max = 6): { list: LineCandidate[]; confident: boolean } {
  const text = String(q ?? "").trim().slice(0, 80);
  const moM = /\bMO[-\w/]*\d[-\w/]*/i.exec(text);
  const query = (moM ? text.replace(moM[0], " ") : text).replace(/\s+/g, " ").trim();
  const p: ParsedReceive = { query, mo_no: moM ? moM[0].toUpperCase() : null, good: 0, bad: [], tokens: queryTokens(query) };
  if (!p.tokens.length && !p.mo_no) return { list: [], confident: false };
  const r = rankCandidates(p, cands, max);
  if (r.list.length) return { list: r.list.map(({ score: _s, matched: _m, ...c }) => c), confident: r.confident };
  return { list: suggestCandidates(p, cands, max), confident: false };
}

/** คำพิมพ์แก้ในกลุ่ม (เจ้าของเลือก 2026-12-20 ข้อ 6)
 *   "แก้ WK44 25" / "แก้ 25" (ใบล่าสุด) → ตั้งจำนวนรวมใหม่ · "ย้าย WK44 WK45" / "ย้าย WK45" (ใบล่าสุด) → ใส่รหัสผิด ย้ายไปตัวที่ถูก
 *   ต้องขึ้นต้นด้วยคำแก้/คำย้าย + มีรูปแบบครบ เท่านั้น (คุยทั่วไปที่มีคำว่า "แก้" ไม่นับ) */
export type OrlEditCommand = { kind: "set"; code: string | null; qty: number } | { kind: "move"; code: string | null; to: string };
export function parseEditText(raw: string, s: OrlSettings = ORL_DEFAULTS): OrlEditCommand | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  const startWith = (words: string[]) => [...words].sort((x, y) => y.length - x.length).find((w) => text.toLowerCase().startsWith(w.toLowerCase() + " "));
  const ew = startWith(s.edit_words);
  if (ew) {
    const rest = text.slice(ew.length).trim().replace(new RegExp(`\\s*${alt(s.units)}$`, "i"), "").replace(/^เป็น\s*/, "");
    const m = /^(?:(.+?)\s+(?:เป็น\s*)?)?(\d{1,5})$/.exec(rest);
    if (!m) return null;
    const qty = Number(m[2]);
    if (!(qty >= 1)) return null;
    return { kind: "set", code: m[1]?.trim() || null, qty };
  }
  const mw = startWith(s.move_words);
  if (mw) {
    const parts = text.slice(mw.length).trim().replace(/\s*(?:→|->|ไป(?:เป็น)?)\s*/g, " ").split(" ").filter(Boolean);
    if (!parts.length || parts.length > 4) return null;
    if (parts.length === 1) return { kind: "move", code: null, to: parts[0] };
    return { kind: "move", code: parts[0], to: parts.slice(1).join(" ") };
  }
  return null;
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
  `รับเข้า ${good}${bad.length ? ` · เสีย ${badTotal(bad)} (${bad.map((b) => `${b.reason} ${b.qty}`).join(", ")})` : ""}`;

/** การ์ดสินค้า: รูปเล็ก 72px ซ้าย + ข้อความขวา (เจ้าของขอ 2026-12-19 — รูปเต็มการ์ดใหญ่เกิน) */
function productBubble(c: LineCandidate, img: string | null, lines: string[], footer?: Msg): Msg {
  const thumb: Msg = img
    ? { type: "box", layout: "vertical", width: "72px", height: "72px", flex: 0, cornerRadius: "8px", contents: [{ type: "image", url: img, size: "full", aspectRatio: "1:1", aspectMode: "cover" }] }
    : { type: "box", layout: "vertical", width: "72px", height: "72px", flex: 0, cornerRadius: "8px", backgroundColor: "#f1f5f9", justifyContent: "center", contents: [txt("ไม่มีรูป", { size: "xxs", color: "#94a3b8", align: "center" })] };
  return {
    type: "bubble", size: "kilo",
    body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "12px", contents: [
      { type: "box", layout: "horizontal", spacing: "md", contents: [
        thumb,
        { type: "box", layout: "vertical", spacing: "xs", flex: 1, contents: [
          txt(c.code, { weight: "bold", size: "md" }),
          txt(c.name.slice(0, 80), { size: "xs", color: "#334155" }),
          txt(`${c.mo_no} · รอ QC ${c.waiting}`, { size: "xxs", color: "#64748b" }),
        ] },
      ] },
      ...lines.map((l) => txt(l, { size: "sm", color: "#0f172a" })),
    ] },
    ...(footer ? { footer } : {}),
  };
}

/** แบบลิงก์หน้าเล็ก: การ์ดเล็กใบเดียว + ปุ่ม "จัดการ ›" (เปิดหน้าเล็กในไลน์ · เลือกตัว/แก้จำนวน/บันทึกที่นั่น) */
export function linkCardMessage(url: string, list: LineCandidate[], p: { good: number; bad: QcBad[] }, img: string | null, trial: boolean, s: OrlSettings = ORL_DEFAULTS): Msg {
  const c = list.length === 1 ? list[0] : null;
  const head = c ? c.code : `เลือกในหน้าจัดการ (${list.length} ตัว)`;
  const sub = c ? `${c.mo_no} · รอ QC ${c.waiting}` : list.slice(0, 3).map((x) => x.code).join(" / ");
  const qty = p.good || p.bad.length ? qtyLine(p.good, p.bad) : "ยังไม่ใส่จำนวน";
  const thumb: Msg = img
    ? { type: "box", layout: "vertical", width: "44px", height: "44px", flex: 0, cornerRadius: "6px", contents: [{ type: "image", url: img, size: "full", aspectRatio: "1:1", aspectMode: "cover" }] }
    : { type: "box", layout: "vertical", width: "44px", height: "44px", flex: 0, cornerRadius: "6px", backgroundColor: "#f1f5f9", contents: [] };
  return {
    type: "flex", altText: `${trial ? "(ทดลอง) " : ""}${head} · ${qty} — กดจัดการ`.slice(0, 400),
    contents: {
      type: "bubble", size: "kilo",
      body: { type: "box", layout: "vertical", spacing: "sm", paddingAll: "10px", contents: [
        { type: "box", layout: "horizontal", spacing: "md", contents: [
          thumb,
          { type: "box", layout: "vertical", flex: 1, contents: [
            txt(`${trial ? "🧪 " : ""}${head}`, { weight: "bold", size: "sm" }),
            txt(qty, { size: "xs", color: "#0f172a" }),
            txt(sub, { size: "xxs", color: "#64748b" }),
          ] },
        ] },
        { type: "button", style: "secondary", height: "sm", action: { type: "uri", label: "จัดการ ›", uri: url } },
      ] },
    },
  };
}

/** ครั้งที่ 1: ใช่ตัวนี้ไหม */
export function confirmItemMessage(sid: string, c: LineCandidate, p: { good: number; bad: QcBad[] }, img: string | null, s: OrlSettings = ORL_DEFAULTS): Msg {
  return {
    type: "flex", altText: `${s.msgs.confirm_q} ${c.code} ${qtyLine(p.good, p.bad)}`.slice(0, 400),
    contents: productBubble(c, img, [s.msgs.confirm_q, qtyLine(p.good, p.bad)]),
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
    type: "flex", altText: `ตัวไหนคะ? ${list.map((c) => c.code).join(" / ")}`.slice(0, 400),
    contents: { type: "carousel", contents: list.map((c, i) => productBubble(c, img(c), [qtyLine(p.good, p.bad)], {
      type: "box", layout: "vertical", contents: [{ type: "button", style: "primary", height: "sm", color: "#ea580c", action: { type: "postback", label: "ตัวนี้", data: orlData("p", sid, String(i)), displayText: `ตัวนี้ ${c.code}` } }],
    })) },
    quickReply: qr([
      { label: "ไม่มีในนี้", data: orlData("n", sid), text: "ไม่มีในนี้" },
      { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
    ]),
  };
}

/** ครั้งที่ 2: เปิดขายเลยไหม (online = ยอดคลังออนไลน์ตอนนี้) · ปุ่มหลักตามค่าตั้ง default_sale */
export function askSaleMessage(sid: string, c: LineCandidate, p: { good: number; bad: QcBad[] }, online: number, s: OrlSettings = ORL_DEFAULTS): Msg {
  const vars = { รหัส: c.code, ดี: p.good, จำนวน: qtyLine(p.good, p.bad), ออนไลน์ก่อน: online, ออนไลน์หลัง: online + p.good };
  if (p.bad.length) {
    return txt(fillMsg(s.msgs.ask_sale_bad, vars), {
      quickReply: qr([
        { label: "✅ บันทึก+เปิดขาย", data: orlData("o", sid), text: "บันทึก QC + เปิดขาย" },
        { label: "รับเข้า QC อย่างเดียว", data: orlData("k", sid), text: "รับเข้า QC อย่างเดียว" },
        { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
      ]),
    });
  }
  const presale = { label: "✅ เปิดขายเลย", data: orlData("o", sid), text: "เปิดขายเลย" };
  const checked = { label: s.default_sale === "checked" ? "✅ ตรวจแล้ว ดีหมด" : "ตรวจแล้ว ดีหมด", data: orlData("c", sid), text: "ตรวจ QC แล้ว ดีหมด เปิดขาย" };
  return txt(fillMsg(s.msgs.ask_sale, vars), {
    quickReply: qr([...(s.default_sale === "checked" ? [checked, { ...presale, label: "เปิดขาย ตรวจทีหลัง" }] : [presale, checked]), { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" }]),
  });
}

/** กรอกเกินที่ช่างส่งคืนรอ QC → ปุ่ม "รับเท่าที่รอ" (ปิดปุ่มในค่าตั้ง = ให้พิมพ์ใหม่) */
export function overQtyMessage(sid: string, c: LineCandidate, p: { good: number; bad: QcBad[] }, s: OrlSettings = ORL_DEFAULTS): Msg {
  const maxGood = Math.max(0, c.waiting - badTotal(p.bad));
  const text = fillMsg(s.msgs.over, { รหัส: c.code, จำนวน: qtyLine(p.good, p.bad), รอ: c.waiting, รับได้: maxGood });
  return txt(text, {
    quickReply: qr([
      ...(s.over_button && maxGood > 0 ? [{ label: `✅ รับ ${maxGood}`, data: orlData("a", sid), text: `รับเท่าที่รอ ${maxGood}` }] : []),
      { label: "ยกเลิก", data: orlData("x", sid), text: "ยกเลิก" },
    ]),
  });
}

/** "ยกเลิก" แล้วมีหลายใบในเวลายกเลิก → ให้เลือกใบที่จะย้อน (ข้อเสนอ 4 · 2026-12-20) · items = ใบล่าสุดก่อน ไม่เกิน 13 */
export function undoPickMessage(items: { sid: string; label: string }[], s: OrlSettings = ORL_DEFAULTS): Msg {
  return txt(fillMsg(s.msgs.undo_pick, { นาที: s.undo_minutes, ภายใน: orlEditWithin(s) }), {
    quickReply: qr(items.slice(0, 13).map((i) => ({ label: `↩️ ${i.label}`, data: orlData("u", i.sid), text: `ย้อน ${i.label}` }))),
  });
}

export const undoQuick = (sid: string) => qr([{ label: "↩️ ย้อนใบนี้", data: orlData("u", sid), text: "ย้อนใบนี้" }]);

// ---------------------------------------------------------------- ลองพิมพ์ (แท็บในหน้าตั้งค่า · ไม่ส่งไลน์ ไม่บันทึก)

export type OrlTestLine = { tone: "ok" | "warn" | "info" | "stop"; th: string; en: string };
/** จำลองว่าบอทจะคิดยังไงกับข้อความนี้ ตามค่าตั้ง s (ยังไม่บันทึกก็ลองได้) · cands = ใบสั่งงานที่รอ QC (+ใบตัวอย่างถ้าทดลอง) */
export function analyzeText(raw: string, s: OrlSettings, cands: LineCandidate[]): { lines: OrlTestLine[]; reply: string | null } {
  const lines: OrlTestLine[] = [];
  // ลองพิมพ์: ขึ้นต้น "@ชื่อ" = จำลองว่าแท็กบอท
  const at = /^\s*@\S+\s*/.exec(raw);
  const sp = splitPrefixes(at ? raw.slice(at[0].length) : raw, s);
  const { trial, text } = sp;
  const byMention = !sp.triggered && !!at && s.mention_trigger;
  const triggered = sp.triggered || byMention;
  if (at) lines.push(s.mention_trigger ? { tone: "ok", th: "แท็กบอท — ตัดชื่อออกก่อนอ่าน", en: "Bot tagged — name removed before reading" } : { tone: "info", th: "แท็กบอท (ไม่นับเป็นคำเรียก — ปิดไว้)", en: "Bot tagged (not counted as trigger — off)" });
  if (s.require_trigger && !triggered) {
    lines.push({ tone: "stop", th: `ไม่ขึ้นต้นคำเรียก (${s.triggers.join(" / ")})${s.mention_trigger ? " และไม่ได้แท็กบอท" : ""} → บอทไม่ตอบ`, en: "No trigger word or tag → bot stays silent" });
    return { lines, reply: null };
  }
  if (s.require_trigger && !byMention) lines.push({ tone: "ok", th: "มีคำเรียก", en: "Trigger word found" });
  if (trial) lines.push({ tone: "info", th: "โหมดทดลอง — ไม่แตะสต็อก", en: "Trial mode — no stock change" });
  if (isUndoText(text, s)) {
    lines.push({ tone: "info", th: `คำยกเลิก → ย้อนใบล่าสุดของคนพิมพ์ (ภายใน ${s.undo_minutes} นาที)`, en: `Undo word → undo the sender's last receipt (within ${s.undo_minutes} min)` });
    return { lines, reply: null };
  }
  const pool = trial ? cands : cands.filter((c) => !c.sample);
  const p = parseReceiveText(text, s);
  if (!p) {
    const nq = receiveWithoutQty(text, trial, s, triggered);
    if (nq && s.ask_qty) {
      const { list, confident } = rankCandidates(nq, pool, s.suggest_max);
      const hint = confident && list[0] ? `\n${fillMsg(s.msgs.found_hint, { รหัส: list[0].code, ใบสั่งงาน: list[0].mo_no, รอ: list[0].waiting })}` : "";
      lines.push({ tone: "warn", th: "ลืมใส่จำนวน → ถามจำนวน (ตอบแค่ตัวเลขได้ แล้วบอทถามยืนยันต่อ)", en: "Missing quantity → asks; reply with just a number, then the bot confirms" });
      return { lines, reply: fillMsg(s.msgs.no_qty, { คำค้น: nq.query || "TTM131 ดำ", ทดลอง: trial ? `${s.trial_words[0]} ` : "" }) + hint };
    }
    if (trial) { lines.push({ tone: "warn", th: "อ่านไม่ออก → บอกรูปแบบ", en: "Can't read → shows the format" }); return { lines, reply: s.msgs.trial_help }; }
    lines.push({ tone: "stop", th: nq ? "ลืมจำนวน แต่ปิด “บอกให้ใส่” ไว้ → ไม่ตอบ" : "ไม่ใช่ข้อความรับของ (ไม่มีรหัส+จำนวน) → ไม่ตอบ", en: nq ? "Missing quantity, reminder off → silent" : "Not a receiving message → silent" });
    return { lines, reply: null };
  }
  lines.push({ tone: "ok", th: `ค้น: ${p.tokens.join(", ") || "-"}${p.mo_no ? ` · ${p.mo_no}` : ""} · ${qtyLine(p.good, p.bad)}`, en: `Search: ${p.tokens.join(", ") || "-"} · good ${p.good}` });
  let { list, confident } = rankCandidates(p, pool, s.suggest_max);
  if (!list.length) {
    const near = s.suggest_near ? suggestCandidates(p, pool, s.suggest_max) : [];
    if (!near.length) {
      lines.push({ tone: "stop", th: "ไม่เจอในใบสั่งงานที่รอ QC", en: "Not found among orders waiting for QC" });
      return { lines, reply: fillMsg(s.msgs.not_found, { คำค้น: p.query, จำนวนใบ: pool.length }) };
    }
    lines.push({ tone: "warn", th: `ไม่เจอตรง ๆ → เสนอ ${near.map((c) => c.code).join(", ")}`, en: `No exact match → suggests ${near.map((c) => c.code).join(", ")}` });
    return { lines, reply: fillMsg(s.msgs.pick_guess, { คำค้น: p.query }) };
  }
  if (!confident) {
    lines.push({ tone: "info", th: `ไม่แน่ใจ → ให้เลือก ${list.map((c) => `${c.code} (${c.mo_no})`).join(", ")}`, en: `Unsure → pick from ${list.map((c) => c.code).join(", ")}` });
    return { lines, reply: null };
  }
  const c = list[0];
  lines.push({ tone: "ok", th: `เจอ ${c.code} · ${c.mo_no} · รอ QC ${c.waiting}`, en: `Found ${c.code} · ${c.mo_no} · waiting ${c.waiting}` });
  if (p.good + badTotal(p.bad) > c.waiting) {
    lines.push({ tone: "warn", th: s.over_button ? "เกินที่รอ → ปุ่ม “รับเท่าที่รอ”" : "เกินที่รอ → ให้พิมพ์ใหม่", en: s.over_button ? "Over → “receive what's waiting” button" : "Over → asks to retype" });
    return { lines, reply: fillMsg(s.msgs.over, { รหัส: c.code, จำนวน: qtyLine(p.good, p.bad), รอ: c.waiting, รับได้: Math.max(0, c.waiting - badTotal(p.bad)) }) };
  }
  lines.push(s.confirm_item ? { tone: "info", th: `ถาม “${s.msgs.confirm_q}”`, en: "Asks to confirm the item" } : { tone: "info", th: "ข้ามถามใช่ตัวนี้ไหม", en: "Skips item confirmation" });
  lines.push(s.ask_sale ? { tone: "info", th: "แล้วถามเปิดขายเลยไหม", en: "Then asks to sell" } : { tone: "info", th: `บันทึกเลย (${p.bad.length ? "QC + เปิดขาย" : s.default_sale === "checked" ? "ตรวจแล้ว ดีหมด" : "เปิดขาย ตรวจทีหลัง"})`, en: "Saves right away" });
  lines.push({ tone: "info", th: "ตอนจริงเช็กผูกไลน์ + สิทธิ์ก่อน", en: "Live: checks LINE link + permission first" });
  return { lines, reply: s.confirm_item ? `${s.msgs.confirm_q} ${c.code}` : null };
}
