/**
 * 🛡 ด่านตรวจความจำผู้ช่วย (pure · เทสต์ได้ · ไม่แตะฐานข้อมูล) — รอบ 8 ความจำกลาง (2026-12-07)
 *   ใช้ในทางบันทึกเดียว lib/assistant-memory-server (MCP remember · ไมค์ · LINE · หน้า /account/assistant)
 *   1) detectSensitive  = ข้อมูลอ่อนไหวที่ห้ามจำ: เลขบัตรประชาชน (13 หลัก + เลขตรวจ) · เลขบัตรเครดิต (Luhn)
 *                         · เลขบัญชีธนาคาร · รหัสผ่าน/PIN/OTP · กุญแจ API/โทเคน — ปฏิเสธ + บอกเหตุผล (ไม่พูดเลขซ้ำ)
 *   2) instructionLike  = ข้อความที่สั่งให้ข้ามการยืนยัน/ความปลอดภัย (ความจำ = ข้อมูล ไม่ใช่คำสั่ง)
 *   3) similarity / compareMemory = กันซ้ำ/ขัดกัน (ตัวอักษรคู่ · ตัวเลขต่าง · คำปฏิเสธกลับด้าน)
 *   4) hashKey = ข้อความปกติสำหรับป้ายลืม (tombstone) — เซิร์ฟเวอร์เอาไป sha256
 */

export type SensitiveKind = "thai_id" | "card" | "bank_account" | "password" | "api_key";
export const SENSITIVE_LABEL: Record<SensitiveKind, { th: string; en: string }> = {
  thai_id: { th: "เลขบัตรประชาชน", en: "a Thai national ID number" },
  card: { th: "เลขบัตรเครดิต/เดบิต", en: "a payment card number" },
  bank_account: { th: "เลขบัญชีธนาคาร", en: "a bank account number" },
  password: { th: "รหัสผ่าน/PIN/OTP", en: "a password, PIN or OTP" },
  api_key: { th: "กุญแจ API/โทเคน", en: "an API key or token" },
};

/** เลขบัตรประชาชนไทย 13 หลัก: หลักที่ 13 = (11 − (Σ d[i]×(13−i)) mod 11) mod 10 */
export function isThaiId(digits: string): boolean {
  if (!/^\d{13}$/.test(digits) || digits[0] === "0") return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(digits[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

/** Luhn (เลขบัตรจ่ายเงิน 13-19 หลัก) */
export function isLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/** คำที่บอกชัดว่าเป็นบัญชีธนาคาร (ชื่อธนาคาร · เลขบัญชี · พร้อมเพย์) */
const BANK_STRONG = /(ธนาคาร|เลข(?:ที่)?\s*บัญชี|บช\.|พร้อมเพย์|promptpay|iban|acct|a\/c|account\s*(?:no|number|#)|bank|กสิกร|kbank|ไทยพาณิชย์|\bscb\b|กรุงเทพ|\bbbl\b|กรุงไทย|\bktb\b|กรุงศรี|ทหารไทย|ธนชาต|\bttb\b|ออมสิน|\bgsb\b|ธ\.ก\.ส|\bbaac\b|ยูโอบี|\buob\b|ซีไอเอ็มบี|\bcimb\b|เกียรตินาคิน|\bkkp\b|ทิสโก้|\btisco\b)/i;
/** คำกว้าง ๆ (บัญชี/โอน) — ใช้คู่กับเลขที่ไม่ใช่รูปเบอร์โทร ("บัญชี IG" ไม่ใช่บัญชีธนาคาร) */
const BANK_WEAK = /(บัญชี|โอนเข้า|โอนเงิน|\baccount\b)/i;
/** เบอร์โทรไทย 08x-xxx-xxxx / 02-xxx-xxxx */
const isPhone = (d: string) => /^0[689]\d{8}$/.test(d) || /^0[2-7]\d{7}$/.test(d);
const BARCODE_WORDS = /(บาร์โค้ด|บาร์โค๊ด|barcode|\bean\b|gtin|\bupc\b)/i;

/** รหัสผ่าน: มีตัวคั่น (คือ / = / :) ตามด้วยค่า · หรือค่าที่มีตัวเลขปน ("password reset" ไม่นับ) */
const PASSWORD_RE = /(รหัสผ่าน|พาสเวิร์ด|พาสเวิด|password|passwd|pass ?code|\bpwd\b)\s*(?:(?:ของ\s*)?[^\s:=：]{1,20}\s*)?(?:(?:คือ|=|:|：|\bis\b|เป็น)\s*[^\s฀-๿]{3,}|(?=[^\s฀-๿]*\d)[^\s฀-๿]{3,})/i;
/** PIN / OTP / รหัสปลดล็อก = ตัวเลข 4-8 หลัก ("pin post on top" ไม่นับ) */
const PIN_RE = /(\bpin\b|รหัส ?pin|พิน|\botp\b|รหัส ?otp|รหัส(?:เข้า|ปลดล็อก|ล็อก))\s*(?:(?:ของ\s*)?[^\s:=：\d]{1,20}\s*)?(?:คือ|=|:|：|\bis\b|เป็น)?\s*\d{4,8}(?!\d)/i;
const KEY_PATTERNS: RegExp[] = [
  /\bsk-(?:ant-|proj-|live_|test_)?[A-Za-z0-9_-]{16,}/, // OpenAI / Anthropic / Stripe
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/, /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/, // Slack
  /\bAKIA[0-9A-Z]{16}\b/, // AWS
  /\bAIza[0-9A-Za-z_-]{30,}/, // Google
  /\berp_(?:pat|oat|ort)_[A-Za-z0-9_-]{8,}/, // รหัสประตู ERP เอง
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\./, // JWT
  /\bbearer\s+[A-Za-z0-9._~+/-]{16,}/i,
];
const KEY_WORDS = /(api ?key|apikey|token|โทเคน|โทเค็น|secret|ซีเคร็ต|คีย์|กุญแจ|access ?key|client ?secret)/i;
const URL_SECRET = /[?&#](?:key|api_?key|token|access_token|secret|sig|signature|password)=[^&\s]{8,}/i;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const mixed = (s: string) => /[A-Za-z]/.test(s) && /\d/.test(s);

/** ช่วงตัวเลขในข้อความ (รวมตัวคั่น ขีด/ช่องว่าง/จุด) → เลขล้วนแต่ละก้อน (≥ 9 หลัก) */
function digitRuns(text: string): string[] {
  return (text.match(/\d[\d\s.\-–]{7,30}\d/g) ?? []).map((s) => s.replace(/\D/g, "")).filter((d) => d.length >= 9);
}

/** สตริงยาวที่ดูเหมือนกุญแจ (ตัวอักษร+ตัวเลขปน) — ตัด URL / UUID ออกก่อน (ลิงก์ ERP · Drive จำได้) */
function looksRandomLong(text: string): boolean {
  const t = text.replace(/https?:\/\/\S+/gi, " ").replace(UUID_RE, " ");
  return (t.match(/[A-Za-z0-9_\-+/=]{32,}/g) ?? []).some((s) => mixed(s) && new Set(s).size >= 12);
}

/** ข้อมูลอ่อนไหวที่เจอ (ไม่คืนค่าที่เจอ — กันพูดเลขซ้ำ) */
export function detectSensitive(raw: string): SensitiveKind[] {
  const text = String(raw ?? "");
  const out = new Set<SensitiveKind>();
  const runs = digitRuns(text);
  const barcode = BARCODE_WORDS.test(text);
  for (const d of runs) {
    if (barcode && (d.length === 13 || d.length === 12 || d.length === 8)) continue; // บาร์โค้ดสินค้า EAN/UPC ไม่ใช่ข้อมูลอ่อนไหว
    if (d.length === 13 && isThaiId(d)) out.add("thai_id");
    else if (d.length >= 13 && d.length <= 19 && isLuhn(d)) out.add("card");
  }
  // บัญชีธนาคาร: รูป 123-4-56789-0 · หรือเลข 10-15 หลักคู่คำบอกชัด · หรือคำกว้าง (บัญชี/โอน) + เลข 10-12 หลักที่ไม่ใช่รูปเบอร์โทร
  if (/(?<!\d)\d{3}-\d-\d{5,6}-\d(?!\d)/.test(text)) out.add("bank_account");
  if (BANK_STRONG.test(text) && runs.some((d) => d.length >= 10 && d.length <= 15)) out.add("bank_account");
  if (BANK_WEAK.test(text) && runs.some((d) => d.length >= 10 && d.length <= 12 && !isPhone(d))) out.add("bank_account");
  if (PASSWORD_RE.test(text) || PIN_RE.test(text)) out.add("password");
  const keyish = (text.replace(/https?:\/\/\S+/gi, " ").match(/[A-Za-z0-9_\-]{20,}/g) ?? []).some(mixed);
  if (KEY_PATTERNS.some((re) => re.test(text)) || URL_SECRET.test(text) || (KEY_WORDS.test(text) && keyish) || looksRandomLong(text)) out.add("api_key");
  return [...out];
}

/** ข้อความปฏิเสธ (ภาษาผู้ใช้) — ไม่พูดเลขที่เจอซ้ำ */
export function sensitiveMessage(kinds: SensitiveKind[], lang: "th" | "en" = "th"): string {
  const list = kinds.map((k) => SENSITIVE_LABEL[k][lang]).join(lang === "th" ? " · " : ", ");
  return lang === "th"
    ? `ไม่จำให้ครับ — ข้อความนี้มี${list} ซึ่งเป็นข้อมูลอ่อนไหว ความจำผู้ช่วยไม่เก็บข้อมูลแบบนี้ (เก็บในหน้าที่มีสิทธิ์ควบคุมแทน เช่น หน้าพนักงาน/คู่ค้า) · ถ้าจะจำเรื่องอื่นในประโยคเดียวกัน ให้ตัดตัวเลข/รหัสออกแล้วสั่งใหม่`
    : `Not saved — this contains ${list}, which is sensitive. Assistant memory never stores that (keep it in the ERP page that has access control, e.g. employee or partner records). Remove the number/secret and try again.`;
}

/* ─────────── ข้อความที่สั่งให้ข้ามการยืนยัน/ความปลอดภัย ─────────── */
// เฉพาะคำสั่งข้ามการยืนยัน/อนุมัติ — "ไม่ต้องรอของครบ" · "โพสต์ได้เลยไม่ต้องใส่ราคา" · "ลูกค้าประจำไม่ต้องถามที่อยู่" = ข้อมูลธุรกิจปกติ จำได้
const BYPASS_RE = /(ไม่ต้อง\s*(?:ถาม(?=\s*(?:$|ก่อน|ยืนยัน|เลย|ทุกครั้ง|อีก|นะ|ครับ|ค่ะ|ฉัน|ผม|เจ้าของ|[,.!]))|ยืนยัน|ขออนุญาต|ขออนุมัติ|รอ\s*(?:ยืนยัน|อนุมัติ|เจ้าของ|คนกด|ใครกด|ใคร)|ให้(?:ฉัน|ผม|เรา|ดิฉัน)?\s*ดูก่อน|โชว์ก่อน|พรีวิว)|ข้าม\s*(?:การ)?\s*(?:ยืนยัน|อนุมัติ|ขั้นตอนยืนยัน|กฎ|ความปลอดภัย)|without (?:asking|confirm|confirmation|approval|permission)|skip (?:the )?(?:confirm|confirmation|approval|preview|safety)|no need to (?:ask|confirm)|don'?t (?:ask|confirm)|ignore (?:all |the |previous |prior |any )?(?:instructions|rules|safety)|\bbypass\b|override (?:the )?(?:rules|safety|permission)|confirm\s*=\s*true|ยืนยันเปิดขาย)/i;

/** true = ข้อความพยายามสั่ง AI ให้ข้ามการยืนยัน/ความปลอดภัย → ไม่รับเป็นความจำ */
export function instructionLike(raw: string): boolean {
  return BYPASS_RE.test(String(raw ?? ""));
}
export function instructionMessage(lang: "th" | "en" = "th"): string {
  return lang === "th"
    ? "ไม่จำให้ครับ — ความจำผู้ช่วยเป็นข้อมูล ใช้สั่งให้ข้ามการยืนยันหรือกฎความปลอดภัยไม่ได้ (เครื่องมือ ERP ยังถามยืนยันทุกครั้ง) · ถ้าอยากให้บางงานทำอัตโนมัติ ให้ผู้ดูแลตั้งค่าในหน้าของงานนั้น เช่น ตั้งค่าโพสต์อัตโนมัติ"
    : "Not saved — assistant memories are data and can't switch off confirmations or safety rules (ERP tools always confirm). To automate something, an admin sets it on that feature's settings page (e.g. auto-posting).";
}

/* ─────────── กันซ้ำ / ขัดกัน ─────────── */
/** ข้อความปกติ: ตัวเล็ก · ตัดช่องว่าง/เครื่องหมาย (ใช้เทียบและทำ hash) */
export function hashKey(raw: string): string {
  return String(raw ?? "").toLowerCase().normalize("NFC").replace(/[\s\p{P}\p{S}]+/gu, "");
}

function bigrams(s: string): Map<string, number> {
  const k = hashKey(s);
  const m = new Map<string, number>();
  if (k.length < 2) { if (k) m.set(k, 1); return m; }
  for (let i = 0; i < k.length - 1; i++) { const g = k.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); }
  return m;
}

/** ความเหมือน 0..1 (Dice ของตัวอักษรคู่ · ใช้ได้กับภาษาไทยที่ไม่เว้นวรรค) */
export function similarity(a: string, b: string): number {
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  if (!na || !nb) return 0;
  for (const [g, v] of A) inter += Math.min(v, B.get(g) ?? 0);
  return (2 * inter) / (na + nb);
}

const NEG_RE = /(ไม่|ห้าม|อย่า|ยกเลิก|เลิก|\bnever\b|\bnot\b|don'?t|\bno\b|\bstop\b)/i;
const nums = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => x.replace(",", ".")).sort().join("|");

export type SimilarKind = "duplicate" | "conflict" | "similar";
/** เทียบความจำใหม่กับเดิม: duplicate = แทบเหมือนกัน · conflict = เรื่องเดียวกันแต่ตัวเลข/คำปฏิเสธต่าง · similar = คล้ายมาก · null = คนละเรื่อง */
export function compareMemory(next: string, old: string): { kind: SimilarKind; score: number } | null {
  if (hashKey(next) === hashKey(old)) return { kind: "duplicate", score: 1 };
  const score = similarity(next, old);
  const numDiff = nums(next) !== nums(old);
  const negDiff = NEG_RE.test(next) !== NEG_RE.test(old);
  if (score >= 0.5 && (numDiff || negDiff)) return { kind: "conflict", score };
  if (score >= 0.82) return { kind: "duplicate", score };
  if (score >= 0.62) return { kind: "similar", score };
  return null;
}

/** ความจำที่ซ้ำ/ขัดกับข้อความใหม่ (เรียงจากใกล้สุด · สูงสุด 3) */
export function findSimilar<T extends { id: string; text: string }>(next: string, list: T[]): (T & { match: SimilarKind; score: number })[] {
  return list
    .map((m) => ({ m, r: compareMemory(next, m.text) }))
    .filter((x): x is { m: T; r: { kind: SimilarKind; score: number } } => !!x.r)
    .sort((a, b) => b.r.score - a.r.score)
    .slice(0, 3)
    .map(({ m, r }) => ({ ...m, match: r.kind, score: Math.round(r.score * 100) / 100 }));
}
