/**
 * กติกากลาง "งานหลังขาย" — คำสั่งพิเศษออเดอร์ + ซ่อม/คืนสินค้า
 * (ย้ายมาจากแอปเก่า order-instruction-manager / repair-and-return · เจ้าของเลือก 2026-11-24)
 *
 * ไฟล์นี้ไม่แตะฐานข้อมูล — มีแค่รายการสถานะ เส้นทางสถานะ ป้าย และตัวช่วยตรวจค่า
 * ใช้ทั้งฝั่งหน้าเว็บและ API (ทะเบียน workflow: lib/workflow-registry.ts key "order-instruction" / "after-sales")
 */

import { tr } from "./lang";

/* ───────────── คำสั่งพิเศษออเดอร์ ───────────── */

export type InstructionStatus = "todo" | "done";

export const INSTRUCTION_STATUS: Record<InstructionStatus, { label: string; label_en: string; tone: "warning" | "success" }> = {
  todo: { label: "ยังไม่ทำ", label_en: "To do", tone: "warning" },
  done: { label: "เสร็จ", label_en: "Done", tone: "success" },
};

export const ENGRAVE_TYPES = ["พิมพ์จม", "ฟอยเงิน", "ฟอยทอง"] as const;
/** ตำแหน่งสลัก · แนวตั้ง/แนวนอน เพิ่ม 2026-12-13 (รุ่นอย่าง WK46 เลือกแนวตั้ง/แนวนอนแทนมุมขวา/ตรงกลาง) — แต่ละรุ่นโชว์เฉพาะที่เปิดไว้ (engravePositionsFor) */
export const ENGRAVE_POSITIONS = ["มุมขวา", "ตรงกลาง", "แนวตั้ง", "แนวนอน"] as const;
export type EngraveType = (typeof ENGRAVE_TYPES)[number];
export type EngravePosition = (typeof ENGRAVE_POSITIONS)[number];

export const ENGRAVE_TYPE_EN: Record<EngraveType, string> = { "พิมพ์จม": "Deboss", "ฟอยเงิน": "Silver Foil", "ฟอยทอง": "Gold Foil" };
export const ENGRAVE_POSITION_EN: Record<EngravePosition, string> = { "มุมขวา": "Right", "ตรงกลาง": "Center", "แนวตั้ง": "Vertical", "แนวนอน": "Horizontal" };
/** ลูกศรบอกทิศ (ใบสลัก/ปุ่ม) — แนวตั้ง ↕ · แนวนอน ↔ · ตำแหน่งอื่นไม่มี */
export const ENGRAVE_POSITION_ICON: Partial<Record<EngravePosition, string>> = { "แนวตั้ง": "arrows-vertical", "แนวนอน": "arrows-horizontal" };

/** ใบสลักชื่อรับได้สูงสุด 20 ตัว (2 แถว แถวละ 10) — เท่าแอปเก่า */
export const ENGRAVE_MAX_CHARS = 20;

/** แยกตัวอักษรแบบนับอีโมจิ/สระเป็นตัวเดียว (ใช้วาดช่องในใบสลักชื่อ) */
export function splitEngraveChars(name: string): string[] {
  const s = (name || "").trim();
  if (!s) return [];
  type Seg = { segment: string };
  const IntlAny = Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (t: string) => Iterable<Seg> } };
  if (IntlAny.Segmenter) {
    const seg = new IntlAny.Segmenter("en", { granularity: "grapheme" });
    return Array.from(seg.segment(s), (x) => x.segment).slice(0, ENGRAVE_MAX_CHARS);
  }
  return Array.from(s).slice(0, ENGRAVE_MAX_CHARS);
}

/** ฟอนต์เริ่มต้นของเครื่องสลัก (เพิ่มได้ในหน้าตั้งค่า · order_ops_options kind engrave_font) */
export const DEFAULT_ENGRAVE_FONT = "Times New Roman";

/** ตัวที่เครื่องสลักทำได้เสมอ: อังกฤษ A-Z a-z ตัวเลข 0-9 เว้นวรรค (ล็อกไว้) — ตัวพิเศษอื่นตั้งเพิ่มได้ */
const ENGRAVE_BASE_RE = /^[A-Za-z0-9 ]$/;

/** ตัวเทียบ: หัวใจทึบ ❤ ♥ ❤️ = ตัวเดียวกัน (เจ้าของเลือก 2026-12-25) · ใช้เทียบเท่านั้น ห้ามใช้แก้ชื่อที่บันทึก (ล็อกงานพิเศษตอนแพ็กผูกกับข้อความเดิม)
 *  หัวใจสี/หัวใจโปร่ง (🖤 🤍 ♡) = คนละตัว ยังต้องถามลูกค้า */
export function engraveCharKey(ch: string): string {
  const c = ch.replace(/[\uFE0E\uFE0F]/g, "");
  return c === "\u2764" ? "\u2665" : c;
}

/** ตัวนี้เครื่องสลักทำได้ไหม (A-Z a-z 0-9 เว้นวรรค + ตัวพิเศษที่ตั้งไว้) */
function engraveCharOk(ch: string, specials: readonly string[]): boolean {
  return ENGRAVE_BASE_RE.test(ch) || specials.some((s) => engraveCharKey(s) === engraveCharKey(ch));
}

/** ใส่ตัวพิเศษตรงเคอร์เซอร์ (แทนช่วงที่ลากเลือก) · ไม่รู้ตำแหน่ง = ต่อท้าย — คืนข้อความใหม่ + ตำแหน่งเคอร์เซอร์ */
export function insertEngraveChar(value: string, ch: string, sel: { start: number; end: number } | null): { text: string; pos: number } {
  const start = sel ? Math.min(sel.start, value.length) : value.length;
  const end = sel ? Math.min(Math.max(sel.end, start), value.length) : value.length;
  return { text: value.slice(0, start) + ch + value.slice(end), pos: start + ch.length };
}

/** วางตัวพิเศษหลายตัวในหน้าตั้งค่า ("_ - . ," หรือติดกัน) → ตัวที่ต้องเพิ่ม · ตัวที่ซ่อนอยู่ให้เปิดกลับ (id) · ตัวที่ข้าม (มีแล้ว/สลักได้อยู่แล้ว) */
export function planEngraveSpecials(text: string, rows: readonly { id: string; label: string; is_active: boolean }[]): { add: string[]; show: string[]; skip: string[] } {
  const add: string[] = [], show: string[] = [], skip: string[] = [];
  const seen = new Set<string>();
  for (const word of (text || "").split(/\s+/)) {
    for (let rest = word; rest;) {   // splitEngraveChars ตัดที่ 20 ตัว → วนจนหมด
      const part = splitEngraveChars(rest);
      if (!part.length) break;
      rest = rest.slice(part.join("").length);
      for (const ch of part) {
        const key = engraveCharKey(ch);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const same = rows.filter((r) => engraveCharKey(r.label) === key);
        if (ENGRAVE_BASE_RE.test(ch) || same.some((r) => r.is_active)) skip.push(ch);
        else if (same.length) show.push(same[0].id);
        else add.push(ch);
      }
    }
  }
  return { add, show, skip };
}

/** ตัวที่สลักไม่ได้ในชื่อนี้ (ไม่ซ้ำ ตามลำดับที่เจอ) — ว่าง = สลักได้ทุกตัว */
export function invalidEngraveChars(text: string, specials: readonly string[]): string[] {
  const bad: string[] = [];
  for (const ch of splitEngraveChars(text)) {
    if (engraveCharOk(ch, specials)) continue;
    if (!bad.includes(ch)) bad.push(ch);
  }
  return bad;
}

/** จำนวนตัวอักษรที่จะสลัก — นับช่องว่างระหว่างคำด้วย (ไม่นับช่องว่างหัวท้าย) · นับตามตัวที่เห็น (♥ = 1 ตัว) */
export function engraveCharCount(text: string): number {
  return [...(text || "").trim().replace(/[\uFE0E\uFE0F]/g, "")].length;
}

/** ตรวจชื่อสลักก่อนบันทึก — คืนข้อความผิดพลาดภาษาคน หรือ null */
export function engraveTextError(text: string, specials: readonly string[]): string | null {
  const s = (text || "").trim();
  // ข้อความ 2 ภาษา: หน้าเว็บตามภาษาที่เลือก · ฝั่ง API = ไทย (tr ค่าเริ่มต้น)
  if (!s) return tr("กรุณาใส่ชื่อที่ต้องสลัก", "Please enter the name to engrave");
  if (splitEngraveChars(s).join("").length < s.length) return tr(`ชื่อยาวเกิน ${ENGRAVE_MAX_CHARS} ตัว`, `Name is longer than ${ENGRAVE_MAX_CHARS} characters`);
  const bad = invalidEngraveChars(s, specials);
  if (bad.length) { const list = bad.map((c) => `“${c}”`).join(" "); return tr(`เครื่องสลักทำไม่ได้: ${list} — ใช้ได้แค่ A-Z a-z 0-9 และตัวพิเศษที่ตั้งไว้`, `The machine can't engrave: ${list} — only A-Z a-z 0-9 and the special characters set up`); }
  return null;
}

/** ตรวจตอนบันทึก — ชื่อว่าง = บันทึกได้ (ลูกค้ายังไม่บอกชื่อ ใส่ทีหลัง) · บล็อกเฉพาะชื่อยาวเกิน
 *  (บั๊ก 2026-11-29: ชื่อว่างถูกนับเป็น "มีตัวที่สลักไม่ได้" → กดบันทึกคำสั่ง/การ์ดไม่ได้)
 *  ตัวที่เครื่องสลักทำไม่ได้ = บันทึกได้ (แบบ B · เจ้าของเลือก 2026-12-20) → ติดป้าย "รอลูกค้าตอบ" ห้ามพิมพ์ใบสลัก · ห้ามตัดเอง ต้องถามลูกค้า (engraveAskInfo) */
export function engraveSaveError(text: string, _specials?: readonly string[]): string | null {
  const s = (text || "").trim();
  if (!s) return null;
  if (splitEngraveChars(s).join("").length < s.length) return tr(`ชื่อยาวเกิน ${ENGRAVE_MAX_CHARS} ตัว`, `Name is longer than ${ENGRAVE_MAX_CHARS} characters`);
  return null;
}

/** ชื่อสลักนี้รอลูกค้าตอบไหม (มีตัวที่เครื่องทำไม่ได้) — ใช้ทั้งป้าย ตัวกรอง ใบสลัก */
export function engraveNeedsAsk(text: string | null | undefined, specials: readonly string[]): boolean {
  return invalidEngraveChars(String(text ?? "").trim(), specials).length > 0;
}

/** ตัวแทนที่หน้าตาใกล้กัน (ข้อเสนอ 6) — แนะนำให้กดเองเท่านั้น ไม่แทนอัตโนมัติ · ใช้ได้เมื่อตัวแทนเป็นตัวที่เครื่องทำได้ */
const ENGRAVE_LOOKALIKE: Record<string, string[]> = {
  "♥": ["♡", "❤"], "❤": ["♡", "♥"], "❤️": ["♡", "♥"], "🤍": ["♡", "♥"], "💕": ["♡", "♥"], "♡": ["♥"],
  "★": ["☆", "*"], "☆": ["★", "*"], "⭐": ["★", "☆"], "✨": ["★", "☆"],
  "’": ["'"], "‘": ["'"], "“": ['"'], "”": ['"'], "＆": ["&"], "。": ["."], "，": [","], "–": ["-"], "—": ["-"], "・": ["."], "·": ["."],
};

/** ข้อมูลสำหรับ "ทักลูกค้า" เมื่อชื่อมีตัวที่สลักไม่ได้
 *  bad = ตัวที่ทำไม่ได้ · removed = ชื่อถ้าตัดตัวนั้นออก (ว่าง = ไม่เหลืออะไร) · suggest = ชื่อถ้าแทนด้วยตัวที่ใกล้กัน (null = ไม่มีตัวแทน)
 *  ตัวอังกฤษ/ตัวเลขแบบเต็มความกว้าง (Ａ１) แนะนำเป็นตัวปกติให้ด้วย */
export function engraveAskInfo(text: string, specials: readonly string[]): { bad: string[]; removed: string; suggest: string | null } {
  const s = (text || "").trim();
  const bad = invalidEngraveChars(s, specials);
  if (!bad.length) return { bad, removed: s, suggest: null };
  const ok = (c: string) => engraveCharOk(c, specials);
  const chars = splitEngraveChars(s);
  const removed = chars.filter((c) => !bad.includes(c)).join("").replace(/\s+/g, " ").trim();
  let changed = false, complete = true;
  const sug = chars.map((c) => {
    if (!bad.includes(c)) return c;
    const wide = c.normalize("NFKC");
    const alt = [...(ENGRAVE_LOOKALIKE[c] ?? []), ...(wide !== c ? [wide] : [])].find((a) => [...a].every(ok));
    if (alt) { changed = true; return alt; }
    complete = false;
    return c;
  }).join("");
  return { bad, removed, suggest: changed && complete ? sug : null };
}

/** ข้อความทักลูกค้า (ข้อเสนอ 1) — ภาษาตามที่ส่ง ไม่ขึ้นกับภาษาหน้าจอ (ข้อความออกนอกระบบ) */
export function engraveAskMessage(text: string, specials: readonly string[], lang: "th" | "en"): string {
  const { bad, removed, suggest } = engraveAskInfo(text, specials);
  if (!bad.length) return "";
  const list = bad.map((c) => `“${c}”`).join(" ");
  const thai = bad.some((c) => /[\u0E00-\u0E7F]/.test(c));
  // บอกตัวที่ทำได้ไปเลย ลูกค้าเลือกใหม่ได้ในรอบเดียว (ข้อเสนอ 4 · 2026-12-25)
  const can = specials.join(" ");
  if (lang === "en") {
    const tail = can ? `\nSymbols we can engrave: ${can}` : "";
    return (thai
      ? `Hi! About the name to engrave “${text.trim()}”: our engraving machine can only do English letters A-Z, numbers 0-9 and a few symbols, so Thai can't be engraved. Could you send the name in English instead?`
      : `Hi! About the name to engrave “${text.trim()}”: our engraving machine can't do ${list}.${suggest ? ` We could engrave “${suggest}” instead,` : ""}${removed ? ` or just “${removed}” without it.` : ""} Which would you like?`) + tail;
  }
  const tail = can ? `\nสัญลักษณ์ที่ร้านสลักได้: ${can}` : "";
  return (thai
    ? `สวัสดีค่ะ ขอสอบถามเรื่องชื่อที่สลัก “${text.trim()}” นะคะ เครื่องสลักของร้านทำได้เฉพาะตัวอังกฤษ A-Z ตัวเลข 0-9 และสัญลักษณ์บางตัว สลักภาษาไทยไม่ได้ค่ะ รบกวนแจ้งชื่อเป็นภาษาอังกฤษแทนได้ไหมคะ`
    : `สวัสดีค่ะ ขอสอบถามเรื่องชื่อที่สลัก “${text.trim()}” นะคะ เครื่องสลักของร้านทำ ${list} ไม่ได้ค่ะ${suggest ? ` สลักเป็น “${suggest}” แทนได้ค่ะ` : ""}${removed ? `${suggest ? " หรือ" : " รบกวนเลือกว่า"}จะสลักเป็น “${removed}” อย่างเดียว` : ""} ลูกค้าสะดวกแบบไหนคะ`) + tail;
}

/**
 * เดาชื่อสลัก/รูปแบบ/ตำแหน่ง จากหมายเหตุที่ลูกค้าเขียน (ให้คนกดรับเอง ไม่บันทึกอัตโนมัติ)
 * เช่น "สลักชื่อ Thaninnut ฟอยทอง ห่อของขวัญด้วยค่ะ" → { text: "Thaninnut", type: "ฟอยทอง" }
 */
export function guessEngraveFromNote(note: string | null | undefined): { text: string | null; type: EngraveType | null; position: EngravePosition | null } {
  const s = (note || "").trim();
  if (!s) return { text: null, type: null, position: null };
  const type: EngraveType | null = /ฟอยทอง|ฟอย\s*ทอง|สีทอง|gold/i.test(s) ? "ฟอยทอง"
    : /ฟอยเงิน|ฟอย\s*เงิน|สีเงิน|silver/i.test(s) ? "ฟอยเงิน"
    : /พิมพ์จม|ปั๊มจม|จม|deboss/i.test(s) ? "พิมพ์จม" : null;
  // แนวตั้ง/แนวนอน มาก่อน ("แนวตั้งตรงกลาง" = แนวตั้ง)
  const position: EngravePosition | null = /แนวตั้ง|แนว\s*ตั้ง|ตั้งตรง|vertical/i.test(s) ? "แนวตั้ง"
    : /แนวนอน|แนว\s*นอน|horizontal/i.test(s) ? "แนวนอน"
    : /ตรงกลาง|กลาง|center/i.test(s) ? "ตรงกลาง" : /มุมขวา|ขวา|right/i.test(s) ? "มุมขวา" : null;
  const skip = /^(gold|silver|deboss|center|right|left|vertical|horizontal|ok|thank|thanks|please|name)$/i;
  const kw = s.search(/ชื่อ|สลัก|name/i);
  // ลูกค้าใส่เครื่องหมายคำพูด = เอาตามนั้นทุกตัว
  const quoted = /["“”]([^"“”\n]{1,40})["“”]/.exec(s)?.[1]?.trim();
  if (quoted && splitEngraveChars(quoted).join("").length >= quoted.length) return { text: quoted, type, position };
  // ชุดคำที่มีตัวอังกฤษ — เก็บสัญลักษณ์/อีโมจิที่ติดมาด้วยทุกตัว ห้ามตัดเอง ("Mint♥" → "Mint♥" · เจ้าของสั่ง 2026-12-20: ต้องแจ้งลูกค้าก่อน)
  // ตัวคั่น = ภาษาไทย · ขึ้นบรรทัด · , ; : ( ) เครื่องหมายคำพูด · เว้นวรรคติดกัน 2 ช่อง
  // คำบอกแบบ/ตำแหน่ง/คำทั่วไปภาษาอังกฤษ = ตัวคั่น ("name Mint vertical" → Mint) · แทนด้วยช่องว่างยาวเท่าเดิม ตำแหน่งตัวอักษรไม่เลื่อน
  const masked = s.replace(/\b(gold|silver|deboss|center|right|left|vertical|horizontal|name|please)\b/gi, (w) => " ".repeat(Math.max(2, w.length)));
  const NAME_CH = "[^\\s\\u0E00-\\u0E7F,，;；:：()（）\"“”\\[\\]]";
  const runs = [...masked.matchAll(new RegExp(`${NAME_CH}+(?: ${NAME_CH}+)*`, "gu"))]
    .map((m) => ({ text: m[0].trim().replace(/^[-–—=>→:~.]+\s*/, "").replace(/\s*[-–—=<←:~]+$/, ""), at: m.index ?? 0 }))  // ลูกศร/ขีดนำหน้า ("สีดำ—> Nick❤️") ไม่ใช่ชื่อ
    .filter((r) => !skip.test(r.text) && /[A-Za-z]/.test(r.text) && splitEngraveChars(r.text).join("").length >= r.text.length);
  if (runs.length) {
    const after = kw >= 0 ? runs.find((r) => r.at > kw) : undefined;
    const best = after ?? runs.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    return { text: best.text, type, position };
  }
  // ไม่มีตัวอังกฤษ แต่บอก "ชื่อ/สลัก" แล้วตามด้วยคำไทย = ชื่อไทย (ข้อเสนอ 3) — ใส่ให้เห็น แล้วช่องจะเตือนว่าต้องถามลูกค้า
  const thai = /(?:สลัก|ชื่อ)\s*(?:ชื่อ)?\s*(?:คำว่า|ว่า)?\s*[:：]?\s*([\u0E00-\u0E7F]{2,20})/.exec(s)?.[1] ?? null;
  const NOT_NAME = /^(?:ชื่อ|สลัก|ด้วย|ให้|หน่อย|ค่ะ|คะ|ครับ|นะ|ฟรี|สี|ฟอย|ทอง|เงิน|พิมพ์|จม|ตรง|กลาง|มุม|ขวา|แนว|ตั้ง|นอน|บน|ล่าง|หน้า|หลัง|ที่|ตาม|แบบ|เป็น|ลูกค้า|ไว้|มา|ไป|ได้|ไหม|ภาษา|อังกฤษ|ไทย)/;
  if (thai && !NOT_NAME.test(thai)) return { text: thai, type, position };
  return { text: null, type, position };
}

/* ───────────── สลักหลายชิ้น (เจ้าของเลือก 2026-12-17 แบบ A + ข้อเสนอ 1-7) ─────────────
 * ออเดอร์ที่สั่งรุ่นเดียวกันหลายใบ / หลายรุ่นคละกัน → 1 ชิ้น = 1 ช่องชื่อ = 1 คำสั่ง (order_instructions.piece_no) */

/** หมายเหตุลูกค้ามีหลายชื่อไหม — "ใบ1 Tom ใบ2 Amy" · "1.Tom 2.Amy" · ขึ้นบรรทัด/คอมมา/ทับ · ได้ไม่ถึง 2 ชื่อ = [] (ให้คนกดรับเอง ไม่ใส่ให้อัตโนมัติ) */
export function guessEngraveNamesFromNote(note: string | null | undefined): string[] {
  const s = (note || "").trim();
  if (!s) return [];
  const marker = /(?:ใบ|ชิ้น|อัน|ตัว|เส้น|กระเป๋า|piece|no\.?|#)\s*(?:ที่\s*)?\d+\s*[:.)\-=]?|(?:^|\s)\d+\s*[.)]\s*/gi;
  let parts = s.split(marker).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) parts = s.split(/\r?\n|,|，|\/|;|\s+และ\s+|\s+กับ\s+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return [];
  const names = parts.map((p) => guessEngraveFromNote(p).text).filter((x): x is string => !!x);
  return names.length >= 2 ? names : [];
}

/** ตรวจชื่อสลักจาก "ข้อความลูกค้า" ก่อนสร้างคำสั่ง/ก่อนพิมพ์ (เจ้าของเลือกแบบ A + ข้อ 1-4 · 2026-12-22)
 *  เดาชื่อจากหมายเหตุ (หลายชิ้นก็เช็กทุกชื่อ) แล้วดูว่ามีตัวที่เครื่องสลักทำไม่ได้ไหม · ไม่ตัด/ไม่แก้ชื่อเอง
 *  saved = ชื่อสลักที่บันทึกในคำสั่งแล้ว · ทุกชื่อพิมพ์ได้ = fixed (ใช้ชื่อนี้แทนแล้ว เลิกเตือน)
 *  คืน null = ไม่มีปัญหา */
export function noteEngraveCheck(note: string | null | undefined, saved: readonly (string | null | undefined)[], specials: readonly string[]):
  { names: string[]; bad: string[]; suggest: string | null; fixed: string | null; msg: string; msg_en: string } | null {
  const multi = guessEngraveNamesFromNote(note);
  const names = (multi.length ? multi : [guessEngraveFromNote(note).text ?? ""]).map((x) => x.trim()).filter(Boolean);
  const badNames = names.filter((n) => invalidEngraveChars(n, specials).length > 0);
  if (!badNames.length) return null;
  const bad = [...new Set(badNames.flatMap((n) => invalidEngraveChars(n, specials)))];
  const sugs = badNames.map((n) => engraveAskInfo(n, specials).suggest);
  const suggest = sugs.every(Boolean) ? sugs.join(" / ") : null;
  const ok = saved.map((x) => String(x ?? "").trim()).filter(Boolean);
  const fixed = ok.length && ok.every((x) => invalidEngraveChars(x, specials).length === 0) ? ok.join(" / ") : null;
  const first = badNames[0];
  return { names: badNames, bad, suggest, fixed, msg: engraveAskMessage(first, specials, "th"), msg_en: engraveAskMessage(first, specials, "en") };
}

/** วางรายชื่อหลายบรรทัด (คัดจากแชท) → รายชื่อ · ตัดเลขข้อ/ขีดนำหน้า ("1. Tom" · "- Amy") · บรรทัดว่างทิ้ง */
export function splitPastedNames(text: string | null | undefined): string[] {
  return (text || "").split(/\r?\n|\t/)
    .map((x) => x.replace(/^\s*(?:[-*•]|\d+\s*[.)]|(?:ใบ|ชิ้น)\s*(?:ที่\s*)?\d+\s*[:.)\-=]?)\s*/, "").trim())
    .filter(Boolean);
}

export type EngraveSlot = { text: string; skip?: boolean };

/** เติมรายชื่อลงช่องที่ยังว่างตามลำดับ (ข้ามชิ้นที่ "ไม่สลัก") · left = ชื่อที่เหลือไม่มีช่องลง */
export function fillEmptyEngraveSlots<T extends EngraveSlot>(slots: readonly T[], names: readonly string[]): { slots: T[]; used: number; left: string[] } {
  const queue = [...names];
  let used = 0;
  const out = slots.map((s) => {
    if (s.skip || s.text.trim() || !queue.length) return s;
    used++;
    return { ...s, text: queue.shift() as string };
  });
  return { slots: out, used, left: queue };
}

/** นับความครบของชื่อสลัก — active = ชิ้นที่ต้องสลัก · named = ใส่ชื่อแล้ว · missing = ตำแหน่งชิ้นที่ยังว่าง */
export function engraveSlotProgress(slots: readonly EngraveSlot[]): { total: number; active: number; named: number; skipped: number; missing: number[] } {
  const missing: number[] = [];
  let active = 0, named = 0;
  slots.forEach((s, i) => {
    if (s.skip) return;
    active++;
    if (s.text.trim()) named++; else missing.push(i);
  });
  return { total: slots.length, active, named, skipped: slots.length - active, missing };
}

/** เลขชิ้นที่ยังว่างของ SKU หนึ่ง — ordered = ลูกค้าสั่งกี่ชิ้น · taken = เลขชิ้นที่มีคำสั่งแล้ว (null = ชิ้นที่ 1 ของใบเก่า) */
export function freePieceNumbers(ordered: number, taken: readonly (number | null | undefined)[]): number[] {
  const used = new Set(taken.map((n) => (n && n > 0 ? n : 1)));
  const out: number[] = [];
  for (let i = 1; i <= Math.max(0, ordered); i++) if (!used.has(i)) out.push(i);
  return out;
}

/** เลขชิ้นถัดไปเมื่อเพิ่มชิ้นเกินที่สั่ง (ข้อเสนอ 7) */
export function nextPieceNumber(used: readonly (number | null | undefined)[]): number {
  return used.reduce<number>((m, n) => Math.max(m, n && n > 0 ? n : 1), 0) + 1;
}

/**
 * รหัสท้าย SKU บอกรูปแบบ/ตำแหน่งสลัก เช่น WK45-05G/2 = ฟอยทอง · ตรงกลาง
 * ตัวอักษรก่อน "/" = รูปแบบ · ตัวเลขหลัง "/" = ตำแหน่ง
 * ค่าเริ่มต้นตรวจกับข้อมูลแอปเก่า 70 ออเดอร์ (2026-11-24): D=พิมพ์จม G=ฟอยทอง N=ฟอยเงิน · 1=มุมขวา 2=ตรงกลาง · 3=แนวตั้ง 4=แนวนอน (เพิ่ม 2026-12-13)
 * ตั้งเพิ่ม/แก้ได้ในหน้าตั้งค่าเครื่องสลัก (order_ops_options kind engrave_sku_type / engrave_sku_pos · label=รหัส value=ความหมาย)
 */
export const DEFAULT_ENGRAVE_SKU_TYPES: Record<string, EngraveType> = { D: "พิมพ์จม", G: "ฟอยทอง", N: "ฟอยเงิน" };
export const DEFAULT_ENGRAVE_SKU_POSITIONS: Record<string, EngravePosition> = { "1": "มุมขวา", "2": "ตรงกลาง", "3": "แนวตั้ง", "4": "แนวนอน" };

export type EngraveSkuDecoded = { type: EngraveType | null; position: EngravePosition | null; typeCode: string; posCode: string };

/** ถอดรหัสท้าย SKU → รูปแบบ/ตำแหน่ง (ไม่ใช่ SKU สลัก = null) */
export function decodeEngraveSku(
  sku: string | null | undefined,
  types: Record<string, string> = DEFAULT_ENGRAVE_SKU_TYPES,
  positions: Record<string, string> = DEFAULT_ENGRAVE_SKU_POSITIONS,
): EngraveSkuDecoded | null {
  const m = /([A-Z])\/(\d+)\s*$/i.exec((sku || "").trim());
  if (!m) return null;
  const typeCode = m[1].toUpperCase();
  const posCode = m[2];
  const t = types[typeCode];
  const p = positions[posCode];
  // ต้องรู้จักตัวอักษรรูปแบบ (D/G/N หรือที่ตั้งเพิ่ม) — รู้แค่ตัวเลขหลัง "/" ไม่พอ: MPU05-29M/3 = เข็มขัดไซส์ M หัวทรง 3 ไม่ใช่สลักแนวตั้ง (เจ้าของแจ้ง 2026-12-26)
  if (!t) return null;
  return {
    type: (ENGRAVE_TYPES as readonly string[]).includes(t ?? "") ? (t as EngraveType) : null,
    position: (ENGRAVE_POSITIONS as readonly string[]).includes(p ?? "") ? (p as EngravePosition) : null,
    typeCode,
    posCode,
  };
}

/* ───────────── สินค้าสลักชื่อในออเดอร์ (เจ้าของเลือก widget รอบ 2 แบบ B · 2026-11-25) ─────────────
 * รู้ได้ 3 ทาง: รหัสท้าย SKU (decodeEngraveSku) · รุ่นสินค้าตั้ง "สินค้าสลักชื่อ" (parent_skus_v2.engrave_mode) · หมายเหตุลูกค้า (classifyNote)
 *   optional = สลักได้ ไม่บังคับ → นับเป็นงานสลักเมื่อมีรหัสท้าย/หมายเหตุเท่านั้น · ไม่เตือน
 *   required = ต้องสลักทุกชิ้น → นับเป็นงานสลักเสมอ · เตือนเมื่อไม่มีหมายเหตุ
 */
export type EngraveMode = "none" | "optional" | "required";
export const ENGRAVE_MODE_LABEL: Record<EngraveMode, string> = { none: "ไม่ใช่สินค้าสลักชื่อ", optional: "สลักได้ ไม่บังคับ", required: "ต้องสลักทุกชิ้น" };
export const ENGRAVE_MODE_LABEL_EN: Record<EngraveMode, string> = { none: "Not an engraving product", optional: "Engraving optional", required: "Engrave every piece" };
export const isEngraveMode = (v: unknown): v is EngraveMode => v === "none" || v === "optional" || v === "required";

export type EngraveSource = "sku_code" | "required" | "note";
export const ENGRAVE_SOURCE_LABEL: Record<EngraveSource, string> = { sku_code: "รหัสท้าย SKU", required: "รุ่นต้องสลักทุกชิ้น", note: "หมายเหตุลูกค้า" };
export const ENGRAVE_SOURCE_LABEL_EN: Record<EngraveSource, string> = { sku_code: "SKU suffix code", required: "Model requires engraving", note: "Customer note" };

export type EngraveItemIn = { sku_code: string | null; name?: string | null; qty?: number | null; parent_id?: string | null; parent_code?: string | null };
export type EngraveItemOut = { sku_code: string | null; name: string | null; qty: number; parent_id: string | null; parent_code: string | null; mode: EngraveMode | null; decoded: EngraveSkuDecoded | null; engrave: boolean };

/** ส่งไปแล้ว/ยกเลิกแล้ว = ไม่ต้องเตือนให้ทักลูกค้า (สถานะกลาง lib/platform-order-status) */
export const ENGRAVE_NO_WARN_STATUSES = ["shipped", "cancelled"] as const;

/**
 * ตัดสินว่าออเดอร์นี้เป็นงานสลักชื่อไหม + ต้องเตือน "ลูกค้าไม่บอกชื่อ" ไหม
 * modes = รุ่นสินค้า (parent id) → engrave_mode · noteEngrave = classifyNote(note).engrave
 */
export function engraveOfOrder(input: {
  items: EngraveItemIn[];
  modes: Record<string, EngraveMode | null | undefined>;
  note: string | null | undefined;
  noteEngrave: boolean;
  status?: string | null;
  maps?: { types: Record<string, string>; positions: Record<string, string> };
}): { engrave: boolean; sources: EngraveSource[]; items: EngraveItemOut[]; needsName: boolean; hasOptional: boolean } {
  const hasNote = !!(input.note ?? "").trim();
  const noteSays = hasNote && input.noteEngrave;
  const sources = new Set<EngraveSource>();
  let hasOptional = false;
  const items: EngraveItemOut[] = input.items.map((it) => {
    const decoded = decodeEngraveSku(it.sku_code, input.maps?.types, input.maps?.positions);
    const raw = it.parent_id ? input.modes[it.parent_id] : null;
    const mode = isEngraveMode(raw) ? raw : null;
    if (decoded) sources.add("sku_code");
    if (mode === "required") sources.add("required");
    if (mode === "optional") hasOptional = true;
    return {
      sku_code: it.sku_code ?? null, name: it.name ?? null, qty: Math.max(1, Number(it.qty) || 1),
      parent_id: it.parent_id ?? null, parent_code: it.parent_code ?? null, mode, decoded,
      engrave: !!decoded || mode === "required" || (mode === "optional" && noteSays),
    };
  });
  if (noteSays) sources.add("note");
  const engrave = sources.size > 0;
  const mustHaveName = sources.has("sku_code") || sources.has("required");
  const done = (ENGRAVE_NO_WARN_STATUSES as readonly string[]).includes(String(input.status ?? ""));
  return { engrave, sources: [...sources], items, needsName: engrave && mustHaveName && !hasNote && !done, hasOptional };
}

/** สร้างตารางรหัสจากตัวเลือกที่ตั้งไว้ (ไม่มีเลย = ใช้ค่าเริ่มต้น) */
export function engraveSkuMaps(options: { kind: string; label: string; value?: string | null; is_active: boolean }[]): { types: Record<string, string>; positions: Record<string, string> } {
  const pick = (kind: string) => {
    const rows = options.filter((o) => o.kind === kind && o.is_active && o.value);
    return rows.length ? Object.fromEntries(rows.map((o) => [o.label.trim().toUpperCase(), String(o.value)])) : null;
  };
  return { types: pick("engrave_sku_type") ?? { ...DEFAULT_ENGRAVE_SKU_TYPES }, positions: pick("engrave_sku_pos") ?? { ...DEFAULT_ENGRAVE_SKU_POSITIONS } };
}

/** คำสั่งเริ่มต้น (ตั้งค่าเพิ่ม/แก้/ปิดได้ในหน้า) — ชุดเดียวกับแอปเก่า */
export const DEFAULT_INSTRUCTION_COMMANDS = [
  "ห่อ",
  "การ์ดธรรมดา",
  "การ์ดพิเศษ",
  "แก้ไซส์เข็มขัด",
  "ตัดชื่อออก",
  "เปลี่ยนสินค้า",
  "อื่นๆ",
];

/* ───────────── กล่องตั้งค่าต่อคำสั่ง (เจ้าของเลือก widget 2026-11-25 ข้อ 2) ─────────────
 * ทะเบียนชนิดกล่องที่เดียว — คำสั่งใหม่เลือกชนิดกล่องได้ (order_ops_options.value ของ instruction_command) · ว่าง = เดาจากชื่อ
 *   choice = เลือกจากรายการ (ตัวเลือก kind command_choice · value "<คำสั่ง>" หรือ "<คำสั่ง>|<กลุ่ม>" เช่น ห่อ|กระดาษ)
 *   card = ข้อความการ์ด + ไปตัวเขียนการ์ด · swap = เปลี่ยนสินค้า (SkuPicker กลาง) · text = ช่องข้อความ · none = ไม่มีกล่อง
 * ค่าที่กรอกเก็บที่ order_instructions.command_details { "<คำสั่ง>": CommandDetail }
 */
export type CommandBox = "choice" | "card" | "swap" | "phrase" | "text" | "none";
export const COMMAND_BOX_LABEL: Record<CommandBox, string> = { choice: "เลือกจากรายการ", card: "การ์ด (ข้อความ + แม่แบบ)", swap: "เปลี่ยนสินค้า (เลือก SKU)", phrase: "ข้อความลัด (ใส่ตัวเลข)", text: "ช่องข้อความ", none: "ไม่มีกล่อง" };
export const isCommandBox = (v: unknown): v is CommandBox => typeof v === "string" && v in COMMAND_BOX_LABEL;
export function guessCommandBox(label: string): CommandBox {
  const s = label.trim();
  if (/ตัดชื่อ/.test(s)) return "none";
  if (/เปลี่ยนสินค้า|เปลี่ยนรุ่น|เปลี่ยนสี/.test(s)) return "swap";
  if (/แก้ไซส์|แก้ไซซ์|ตัดสาย/.test(s)) return "phrase";
  if (/ห่อ|การ์ดแทรก|สติ[กิ๊]?เกอร์/.test(s)) return "choice";
  if (/การ์ด/.test(s)) return "card";
  return "text";
}
export const commandBoxOf = (label: string, value?: string | null): CommandBox => (isCommandBox(value) ? value : guessCommandBox(label));
/** คำอธิบายสั้นใต้ชื่อคำสั่ง (คำสั่งที่ไม่ต้องกรอกอะไร) */
export function commandHint(label: string): string | null {
  if (/ตัดชื่อ/.test(label)) return tr("ตัดรายการสินค้าบนใบปะหน้า ไม่ให้โชว์ว่าซื้ออะไร — ไม่ต้องกรอก · เด้งเตือนตอนแพ็ก", "Hide the item list on the shipping label so it doesn't show what was bought — nothing to fill in · a reminder pops up when packing");
  return null;
}

/* ข้อความลัด (kind command_phrase) — "{n}" = ช่องตัวเลข · "{u}" = เลือกหน่วย (นิ้ว/ซม.) */
export const PHRASE_UNITS = ["นิ้ว", "ซม."] as const;
export type PhraseValues = { n?: string; u?: string };
export const phraseNeeds = (tpl: string) => ({ n: tpl.includes("{n}"), u: tpl.includes("{u}") });
/** แม่แบบ + ค่าที่กรอก → ข้อความจริง เช่น "ตัดสายให้สั้นลง 2 นิ้ว" (ยังไม่กรอก = เว้น "x") */
export function fillPhrase(tpl: string, v: PhraseValues): string {
  const n = String(v.n ?? "").trim().replace(/[^\d.,/]/g, "").slice(0, 8);
  const u = (PHRASE_UNITS as readonly string[]).includes(String(v.u)) ? String(v.u) : PHRASE_UNITS[0];
  return tpl.replace(/\{n\}/g, n || "x").replace(/\{u\}/g, u).replace(/\s+/g, " ").trim();
}
/** ข้อความลัดของคำสั่ง (เปิดใช้ + ที่เลือกไว้) */
export function phrasesOf(options: { kind: string; label: string; value?: string | null; is_active: boolean }[], command: string): string[] {
  return options.filter((o) => o.kind === "command_phrase" && (o.value ?? "").trim() === command && o.is_active).map((o) => o.label);
}

/** ห่อพิเศษ: ออเดอร์มีสินค้าที่รหัสขึ้นต้นด้วยรหัสที่ตั้งไว้ (kind special_wrap เช่น GIFT01) → คืนรหัสที่ตรง */
export function specialWrapCodes(itemCodes: (string | null | undefined)[], wrapCodes: string[]): string[] {
  const keys = wrapCodes.map((c) => c.trim().toUpperCase()).filter(Boolean);
  const out = new Set<string>();
  for (const raw of itemCodes) {
    const c = String(raw ?? "").trim().toUpperCase();
    const k = keys.find((x) => c === x || c.startsWith(`${x}-`) || c.startsWith(x));
    if (k) out.add(String(raw).trim());
  }
  return [...out];
}

export type CommandDetail = { choice?: Record<string, string>; text?: string; sku_id?: string; sku_code?: string; message?: string; card_id?: string; template_id?: string; /** การ์ดสำเร็จรูป (ข้อความพิมพ์มาในตัว ไม่มีช่องกรอก) */ ready?: boolean; /** ส่งไปที่อยู่อื่น (ไม่ใช่ใบปะหน้า) — คำสั่ง "อื่นๆ" เปิดปุ่ม "ใส่ที่อยู่ส่ง" · โชว์ในใบสลัก/หน้าแพ็ค/ตาราง (เจ้าของเลือกแบบ A 2026-12-18) */ address?: string;
  /** 🔁 เปลี่ยนสินค้า (lib/order-swap): บรรทัดที่แทน · กี่ชิ้น · เหตุผล · แก้ใน ZORT/BigSeller แล้ว · ก่อน/หลังส่ง (ระบบประทับเอง) */
  item_id?: string; qty?: number; reason?: string; ext_done?: boolean; phase?: "before" | "after" };

/** คำสั่งนี้มีปุ่ม "ใส่ที่อยู่ส่ง" ไหม — เฉพาะคำสั่ง "อื่นๆ" (แบบ A) */
export const commandTakesAddress = (command: string): boolean => /^อื่น/.test(String(command ?? "").trim());
/** ที่อยู่ส่งที่ใส่ไว้ในคำสั่ง (ตัวแรกที่มี) · ไม่มี = null */
export function instructionAddress(details: Record<string, CommandDetail> | null | undefined): string | null {
  for (const d of Object.values(details ?? {})) { const a = typeof d?.address === "string" ? d.address.trim() : ""; if (a) return a; }
  return null;
}

/** ตัวเลือกของคำสั่ง แยกกลุ่ม (ห่อ › กระดาษ / ริบบิ้น) — กลุ่มว่าง = "แบบ" */
export function choiceGroups(options: { kind: string; label: string; value?: string | null; is_active: boolean }[], command: string, keep: Record<string, string> = {}): { group: string; items: string[] }[] {
  const map = new Map<string, string[]>();
  for (const o of options) {
    if (o.kind !== "command_choice") continue;
    const [cmd, grp] = String(o.value ?? "").split("|");
    if ((cmd ?? "").trim() !== command) continue;
    const g = (grp ?? "").trim() || "แบบ";
    if (!o.is_active && keep[g] !== o.label) continue;
    map.set(g, [...(map.get(g) ?? []), o.label]);
  }
  return [...map.entries()].map(([group, items]) => ({ group, items }));
}

const str300 = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 300) : undefined);
/** ความยาวข้อความการ์ดสูงสุด (เท่ากับ CARD_TEXT_MAX ใน lib/gift-card-design — มีเทสต์คุม) */
export const CARD_MESSAGE_MAX = 600;
/** ทำความสะอาดค่ากล่อง — เก็บเฉพาะคำสั่งที่เลือกอยู่ */
export function cleanCommandDetails(raw: unknown, commands: string[]): Record<string, CommandDetail> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, CommandDetail> = {};
  for (const c of commands.slice(0, 20)) {
    const d = (r[c] && typeof r[c] === "object" ? r[c] : null) as Record<string, unknown> | null;
    if (!d) continue;
    const x: CommandDetail = {};
    if (d.choice && typeof d.choice === "object") {
      const ch: Record<string, string> = {};
      for (const [k, v] of Object.entries(d.choice as Record<string, unknown>).slice(0, 6)) { const s = str300(v); if (s) ch[k.slice(0, 40)] = s; }
      if (Object.keys(ch).length) x.choice = ch;
    }
    for (const k of ["text", "sku_id", "sku_code", "card_id", "template_id", "item_id", "reason"] as const) { const s = str300(d[k]); if (s) x[k] = s; }
    // ข้อความการ์ด: ยาวเท่าที่การ์ดรับได้ (เดิมตัดที่ 300 → เปิดใบเดิมแล้วบันทึกซ้ำ = ข้อความท้ายการ์ดหาย)
    if (typeof d.message === "string" && d.message.trim()) x.message = d.message.trim().slice(0, CARD_MESSAGE_MAX);
    // การ์ดสำเร็จรูป: ต้องจำไว้ ไม่งั้นเปิดกลับมาเป็น "ใส่ข้อความ" ว่าง ๆ
    if (d.ready === true) x.ready = true;
    if (d.ext_done === true) x.ext_done = true;
    if (d.phase === "before" || d.phase === "after") x.phase = d.phase;
    if (typeof d.qty === "number" && Number.isInteger(d.qty) && d.qty >= 1 && d.qty <= 999) x.qty = d.qty;
    if (typeof d.address === "string" && d.address.trim()) x.address = d.address.trim().slice(0, 500);
    if (Object.keys(x).length) out[c] = x;
  }
  return out;
}

/** ข้อความสั้นของคำสั่ง 1 ข้อ (ชิปในตาราง/ใบงาน) เช่น "ห่อ: คราฟท์ · แดง" · "เปลี่ยนสินค้า → WK41-03" */
export function commandSummary(command: string, d: CommandDetail | null | undefined): string {
  if (!d) return command;
  const parts: string[] = [];
  if (d.choice) parts.push(Object.values(d.choice).join(" · "));
  if (d.sku_code) return `${command} → ${d.sku_code}`;
  if (d.message) parts.push(`"${d.message.slice(0, 30)}${d.message.length > 30 ? "…" : ""}"`);
  if (d.text) parts.push(d.text.slice(0, 40) + (d.text.length > 40 ? "…" : ""));
  return parts.length ? `${command}: ${parts.join(" · ")}` : command;
}

/** แอปเก่าเก็บคำสั่งรวมเป็นข้อความเดียว เช่น "ห่อ + การ์ดธรรมดา" → แยกเป็นรายการ */
export function splitLegacyCommand(cmd: string | null | undefined): string[] {
  const s = (cmd || "").trim();
  if (!s || s === "-") return [];
  return s.split("+").map((x) => x.trim()).filter(Boolean);
}

/* ───────────── งานซ่อม / ของคืน ───────────── */

export type CaseKind = "repair" | "return";

export type RepairStatus = "waiting_customer" | "repairing" | "remake" | "ready_to_ship" | "shipped_back" | "cancelled";
export type ReturnStatus = "waiting" | "received" | "checked" | "closed" | "cancelled";
export type CaseStatus = RepairStatus | ReturnStatus;

type Tone = "neutral" | "accent" | "warning" | "success" | "danger";
type CaseStatusInfo = { label: string; label_en: string; tone: Tone };

export const REPAIR_STATUS: Record<RepairStatus, CaseStatusInfo> = {
  waiting_customer: { label: "รอของลูกค้าส่งกลับ", label_en: "Waiting for customer's item", tone: "warning" },
  repairing: { label: "กำลังซ่อม", label_en: "Repairing", tone: "accent" },
  remake: { label: "รอผลิตใหม่", label_en: "Being remade", tone: "accent" },
  ready_to_ship: { label: "รอแพ็กส่งกลับ", label_en: "Ready to ship back", tone: "accent" },
  shipped_back: { label: "ส่งคืนลูกค้าแล้ว", label_en: "Sent back", tone: "success" },
  cancelled: { label: "ยกเลิก", label_en: "Cancelled", tone: "danger" },
};

export const RETURN_STATUS: Record<ReturnStatus, CaseStatusInfo> = {
  waiting: { label: "รอของกลับ", label_en: "Waiting for return", tone: "warning" },   // หน้ารับคืน /order-ops/returns (2026-11-29) — ของยังไม่ถึงร้าน
  received: { label: "รอตรวจของ", label_en: "To inspect", tone: "warning" },
  checked: { label: "ตรวจแล้ว", label_en: "Inspected", tone: "accent" },
  closed: { label: "ปิดงาน", label_en: "Closed", tone: "success" },
  cancelled: { label: "ยกเลิก", label_en: "Cancelled", tone: "danger" },
};

/** เส้นทางสถานะที่อนุญาต (ย้อนกลับได้ทุกขั้นที่ยังไม่ปิด — กันกดพลาดแล้วติด)
 *  งานซ่อม: ส่งคืนได้จากทุกขั้นที่ยังไม่จบ (เจ้าของเลือก 2026-12-26 · ยังต้องมีเลขพัสดุ/วิธีส่ง) และย้อนกลับขั้นเดิมได้ */
const REPAIR_FLOW: Record<RepairStatus, RepairStatus[]> = {
  waiting_customer: ["repairing", "remake", "ready_to_ship", "shipped_back", "cancelled"],
  repairing: ["waiting_customer", "remake", "ready_to_ship", "shipped_back", "cancelled"],
  remake: ["repairing", "ready_to_ship", "shipped_back", "cancelled"],
  ready_to_ship: ["repairing", "remake", "shipped_back", "cancelled"],
  shipped_back: ["ready_to_ship", "repairing", "remake", "waiting_customer"],
  cancelled: ["waiting_customer"],
};

const RETURN_FLOW: Record<ReturnStatus, ReturnStatus[]> = {
  waiting: ["received", "checked", "closed", "cancelled"],
  received: ["waiting", "checked", "closed", "cancelled"],
  checked: ["received", "closed", "cancelled"],
  closed: ["checked"],
  cancelled: ["received", "waiting"],
};

export function caseStatusList(kind: CaseKind): CaseStatus[] {
  return kind === "repair" ? (Object.keys(REPAIR_STATUS) as RepairStatus[]) : (Object.keys(RETURN_STATUS) as ReturnStatus[]);
}

export function caseStatusInfo(kind: CaseKind, status: string): CaseStatusInfo {
  const map = (kind === "repair" ? REPAIR_STATUS : RETURN_STATUS) as Record<string, CaseStatusInfo>;
  return map[status] ?? { label: status || "-", label_en: status || "-", tone: "neutral" };
}

export function defaultCaseStatus(kind: CaseKind): CaseStatus {
  return kind === "repair" ? "waiting_customer" : "received";
}

export function isValidCaseStatus(kind: CaseKind, status: string): boolean {
  return (caseStatusList(kind) as string[]).includes(status);
}

/** เปลี่ยนสถานะได้ไหม (สถานะเดิม = ไม่เปลี่ยน ถือว่าได้) */
export function canMoveCase(kind: CaseKind, from: string, to: string): boolean {
  if (from === to) return true;
  const flow = (kind === "repair" ? REPAIR_FLOW : RETURN_FLOW) as Record<string, string[]>;
  return (flow[from] ?? []).includes(to);
}

export function nextCaseStatuses(kind: CaseKind, from: string): CaseStatus[] {
  const flow = (kind === "repair" ? REPAIR_FLOW : RETURN_FLOW) as Record<string, CaseStatus[]>;
  return flow[from] ?? [];
}

/* ── เลขพัสดุส่งคืนงานซ่อม (เจ้าของเลือก 2026-12-25): ไม่มีเลข = เปลี่ยนเป็น "ส่งคืนลูกค้าแล้ว" ไม่ได้ ── */

export type RepairShipMethod = "pickup" | "messenger";
/** ส่งคืนโดยไม่มีเลขพัสดุได้เฉพาะ 2 แบบนี้ (ช่อง ship_back_method) */
export const REPAIR_SHIP_METHODS: { key: RepairShipMethod; label: string; label_en: string }[] = [
  { key: "pickup", label: "ลูกค้ามารับเอง", label_en: "Customer pickup" },
  { key: "messenger", label: "แมสเซนเจอร์", label_en: "Messenger" },
];
export const isRepairShipMethod = (v: unknown): v is RepairShipMethod => REPAIR_SHIP_METHODS.some((m) => m.key === v);

type ShipFields = { status?: unknown; reship_tracking_no?: unknown; ship_back_method?: unknown };
type BiText = { th: string; en: string };

/** ตัดช่องว่าง + ตัวใหญ่ · ว่าง = null */
export function cleanTrackingNo(v: unknown): string | null {
  return String(v ?? "").replace(/\s+/g, "").toUpperCase() || null;
}
/** เลขพัสดุหน้าตาผิด (กันพิมพ์ - หรือ "ไม่มี" ให้ผ่าน) · ว่าง = ไม่ตรวจ */
export function trackingNoError(v: unknown): BiText | null {
  const c = cleanTrackingNo(v);
  if (!c || (/^[A-Z0-9][A-Z0-9-]{5,39}$/.test(c) && c.replace(/\D/g, "").length >= 3)) return null;
  return { th: "เลขพัสดุไม่ถูกต้อง — ใช้ตัวอังกฤษ/ตัวเลข 6 ตัวขึ้นไป", en: "That tracking number doesn't look right. Use 6 or more letters and digits." };
}
export const hasShipProof = (r: ShipFields): boolean => !!cleanTrackingNo(r.reship_tracking_no) || isRepairShipMethod(r.ship_back_method);

/**
 * ตรวจก่อนบันทึกงานซ่อม (after = ค่าหลังแก้ ครบทั้ง 3 ช่อง) — ใช้ทั้งหน้าจอและ API
 * งานเก่าที่ส่งคืนไปแล้วโดยไม่มีเลข แก้ช่องอื่นต่อได้ · แต่ถ้ามีเลขอยู่แล้วห้ามลบทิ้งทั้งที่ยังเป็น "ส่งคืนแล้ว"
 */
export function repairShipError(before: ShipFields | null, after: ShipFields): BiText | null {
  const bad = cleanTrackingNo(after.reship_tracking_no) !== cleanTrackingNo(before?.reship_tracking_no) ? trackingNoError(after.reship_tracking_no) : null;
  if (bad) return bad;
  if (after.status !== "shipped_back" || hasShipProof(after)) return null;
  if (before?.status === "shipped_back" && !hasShipProof(before)) return null;
  return { th: "ใส่เลขพัสดุที่ส่งกลับก่อน (หรือเลือก ลูกค้ามารับเอง / แมสเซนเจอร์)", en: "Enter the return tracking number first (or choose customer pickup / messenger)" };
}

/** งานที่ยังค้าง (ใช้นับการ์ดตัวเลข) */
export function isCaseOpen(kind: CaseKind, status: string): boolean {
  return kind === "repair" ? !["shipped_back", "cancelled"].includes(status) : !["closed", "cancelled"].includes(status);
}

/** หัวข้อซ่อมเริ่มต้น (ตั้งค่าเพิ่ม/แก้ได้) — ชุดเดียวกับแอปเก่า */
export const DEFAULT_REPAIR_TOPICS = [
  "มีตำหนิ",
  "ขาด/ชำรุด",
  "เปลี่ยนรุ่นสินค้า",
  "ปัญหาสาย",
  "ขนาด: สั้นไป",
  "ขนาด: ยาวไป",
  "เปลี่ยนไซส์",
  "หัวเข็มขัดพัง",
  "ส่งผิดสี",
  "ส่งผิดรุ่น",
  "หนัง / PU ลอก / เสื่อม",
  "ซิป / อะไหล่",
  "ของหาย",
  "ของไม่ครบ",
  "อื่น ๆ",
];

/** วิธีแก้ปัญหา (แอปเก่าเอาไปปนกับสถานะ — แยกออกมาเป็นช่องของตัวเอง) */
export const REPAIR_RESOLUTIONS = ["ซ่อม", "เปลี่ยนสินค้าชิ้นใหม่", "เปลี่ยนรุ่นสินค้า", "เปลี่ยนไซส์", "ส่งสินค้าเพิ่ม", "ผลิตใหม่"] as const;

/** แปลงสถานะซ่อมของแอปเก่า → สถานะ + วิธีแก้ ใน ERP (ใช้ตอนนำเข้าข้อมูลเก่า) */
export function mapLegacyRepairStatus(old: string | null | undefined, packed?: boolean): { status: RepairStatus; resolution: string | null } {
  const s = (old || "").trim();
  switch (s) {
    case "รอของลูกค้าส่งกลับ": return { status: "waiting_customer", resolution: null };
    case "กำลังซ่อม": return { status: "repairing", resolution: "ซ่อม" };
    case "ซ่อมเสร็จแล้ว": return { status: "ready_to_ship", resolution: "ซ่อม" };
    case "เปลี่ยนสินค้าชิ้นใหม่": return { status: packed ? "ready_to_ship" : "repairing", resolution: "เปลี่ยนสินค้าชิ้นใหม่" };
    case "เปลี่ยนรุ่นสินค้า": return { status: packed ? "ready_to_ship" : "repairing", resolution: "เปลี่ยนรุ่นสินค้า" };
    case "เปลี่ยนไซส์": return { status: packed ? "ready_to_ship" : "repairing", resolution: "เปลี่ยนไซส์" };
    case "ส่งสินค้าเพิ่ม": return { status: packed ? "ready_to_ship" : "repairing", resolution: "ส่งสินค้าเพิ่ม" };
    case "รอผลิตใหม่": return { status: "remake", resolution: "ผลิตใหม่" };
    case "ส่งคืนแล้ว": return { status: "shipped_back", resolution: null };
    default: return { status: "waiting_customer", resolution: null };
  }
}

/** แปลงสถานะของคืนของแอปเก่า */
export function mapLegacyReturnStatus(old: string | null | undefined, checked?: boolean): ReturnStatus {
  const s = (old || "").trim();
  if (s === "ปิดงาน" || s === "ส่งคืนแล้ว") return "closed";
  return checked ? "checked" : "received";
}

/* ───────────── ตัวช่วยทั่วไป ───────────── */

/** ทำความสะอาดเลขออเดอร์ที่พิมพ์/สแกนมา (ตัดช่องว่าง + ข้อความต่อท้าย) */
export function cleanOrderNo(raw: string | null | undefined): string {
  return (raw || "").trim().split(/\s+/)[0] ?? "";
}

/** ช่องเงินที่พิมพ์มา → ตัวเลข (ว่าง = null · ติดลบไม่ได้) */
export function parseMoney(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/[, ฿]/g, ""));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

/** ไอคอนของปุ่มคำสั่ง (ป๊อปคำสั่งพิเศษ 2 คอลัมน์ · เจ้าของเลือก 2026-11-25 รอบ 5) — ดูจากชื่อคำสั่ง · ไม่ตรงอะไร = ป้าย */
export function commandIconOf(label: string): string {
  const s = label.trim();
  if (/สลัก/.test(s)) return "signature";
  if (/การ์ด.*พิเศษ|พิเศษ.*การ์ด/.test(s)) return "sparkles";
  if (/การ์ด/.test(s)) return "gift-card";
  if (/ห่อ/.test(s)) return "gift";
  if (/ไซส์|ไซซ์|เข็มขัด|ยาว|สั้น/.test(s)) return "ruler";
  if (/ตัด/.test(s)) return "scissors";
  if (/เปลี่ยน|สลับ/.test(s)) return "arrows-exchange";
  if (/สติ๊?ก/.test(s)) return "sticker";
  if (/อื่น/.test(s)) return "dots-vertical";
  return "tag";
}
