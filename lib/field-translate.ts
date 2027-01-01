/**
 * แกนกลาง (pure · เทสต์ได้) ของปุ่ม "แปลจากไทย / แปลจากอังกฤษ" รายช่อง — ใช้ทั้งหน้าจอและ /api/ai/translate
 *   translationIssues = ตรวจว่ารหัสสินค้า ตัวเลข ชื่อแบรนด์ และจำนวนบรรทัดไม่หาย (ข้อ 2 ที่เจ้าของเลือก 2027-01-01)
 *   staleTranslation  = ต้นฉบับแก้แล้วแต่คำแปลยังเป็นของเดิม (จุดส้มบนปุ่มภาษา · ข้อ 3)
 * คู่มือ docs/field-translate.md
 */

/** ค่าที่แปลว่า "ยังว่าง" (ข้อมูลเก่านำเข้ามาแบบขีดไว้) */
export const PLACEHOLDER_TEXT: ReadonlySet<string> = new Set(["-", "--", "—", "–", "n/a", "N/A", "na", "NA", ".", "_"]);
export const isBlankText = (v: unknown): boolean => {
  const raw = String(v ?? "").trim();
  const s = /<img/i.test(raw) ? raw : raw.replace(/<\/?[a-z][^>]*>/gi, "").trim();   // กล่องจัดรูปแบบที่ลบหมดเหลือ "<p></p>" = ว่าง
  return !s || PLACEHOLDER_TEXT.has(s);
};

/** ยาวสุดต่อการแปล 1 ครั้ง (โหมดข้อความเดียว) */
export const TRANSLATE_MAX_CHARS = 8000;
export const hasThai = (s: string): boolean => /[\u0E00-\u0E7F]/.test(s);

export type TranslationIssue = { kind: "code" | "number" | "brand" | "lines"; items: string[] };

const CODE = /(?<![A-Za-z0-9])[A-Z]{2,}[A-Z0-9]*-?\d[A-Z0-9]*(?:-[A-Z0-9]+)*(?![A-Za-z0-9])/g;
const NUMBER = /\d+(?:[.,]\d+)*/g;
const arabic = (s: string) => s.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
/** 1,000 = 1000 (ตัวคั่นหลักพัน) */
const numKey = (s: string) => (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, "") : s);

/** ของใน a ที่ไม่มีใน b (นับจำนวนครั้งด้วย) */
function missing(a: string[], b: string[]): string[] {
  const left = new Map<string, number>();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  return a.filter((x) => { const n = left.get(x) ?? 0; if (n > 0) { left.set(x, n - 1); return false; } return true; });
}
const uniq = (xs: string[]) => [...new Set(xs)];
const hasWord = (text: string, word: string) =>
  new RegExp(`(?<![A-Za-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`, "i").test(text);

/** แบรนด์ที่อยู่ในข้อความนี้ (เฉพาะชื่อที่เป็นตัวอังกฤษ ≥ 3 ตัวอักษร) */
export const brandsIn = (text: string, brands: readonly string[]): string[] =>
  uniq(brands.map((b) => b.trim()).filter((b) => b.length >= 3 && !hasThai(b) && hasWord(text, b)));

/** สิ่งที่ต้องคงเดิมแต่หายไปจากคำแปล — ว่าง = ครบ */
export function translationIssues(src: string, out: string, brands: readonly string[] = []): TranslationIssue[] {
  const a = arabic(src.replace(/\r\n?/g, "\n").trim());
  const b = arabic(out.replace(/\r\n?/g, "\n").trim());
  const issues: TranslationIssue[] = [];
  const codes = missing(a.match(CODE) ?? [], b.match(CODE) ?? []);
  if (codes.length) issues.push({ kind: "code", items: uniq(codes) });
  const nums = missing((a.replace(CODE, " ").match(NUMBER) ?? []).map(numKey), (b.replace(CODE, " ").match(NUMBER) ?? []).map(numKey));
  if (nums.length) issues.push({ kind: "number", items: uniq(nums) });
  const br = brandsIn(a, brands).filter((x) => !hasWord(b, x));
  if (br.length) issues.push({ kind: "brand", items: br });
  const la = a.split("\n").length, lb = b.split("\n").length;
  if (la !== lb) issues.push({ kind: "lines", items: [String(la), String(lb)] });
  return issues;
}

/** ข้อความสั่งแก้รอบสอง (ส่งให้ AI เป็นภาษาอังกฤษ) */
export const issuesForAi = (issues: readonly TranslationIssue[]): string => issues.map((i) =>
  i.kind === "lines" ? `The source has ${i.items[0]} lines but your answer had ${i.items[1]}; keep exactly ${i.items[0]} lines, including blank ones.`
    : `These ${i.kind}s from the source were missing or changed: ${i.items.join(", ")}. Copy them exactly, as digits/letters.`).join(" ");

/** ข้อความเตือนให้คนอ่าน · t = ตัวแปลภาษาหน้าจอ */
export const issueText = (i: TranslationIssue, t: (th: string, en: string) => string): string =>
  i.kind === "code" ? t(`รหัสสินค้าไม่ตรง: ${i.items.join(", ")}`, `Product code differs: ${i.items.join(", ")}`)
    : i.kind === "number" ? t(`ตัวเลขไม่ตรง: ${i.items.join(", ")}`, `Number differs: ${i.items.join(", ")}`)
      : i.kind === "brand" ? t(`ชื่อแบรนด์หายไป: ${i.items.join(", ")}`, `Brand name missing: ${i.items.join(", ")}`)
        : t(`จำนวนบรรทัดไม่เท่ากัน (ต้นฉบับ ${i.items[0]} · คำแปล ${i.items[1]})`, `Line count differs (source ${i.items[0]}, translation ${i.items[1]})`);

export type TextPair = { src: string; dst: string };
/** ต้นฉบับเปลี่ยนไปจากตอนที่คำแปลนี้ถูกทำ และยังไม่มีใครแตะคำแปล · synced = คู่ล่าสุดที่แปล (ไม่มี = ค่าตอนเปิด) */
export function staleTranslation(now: TextPair, base: TextPair, synced?: TextPair | null): boolean {
  const ref = synced ?? base;
  const s = (v: string) => v.replace(/\r\n?/g, "\n").trim();
  return !isBlankText(now.src) && !isBlankText(now.dst) && !isBlankText(ref.src) && s(now.src) !== s(ref.src) && s(now.dst) === s(ref.dst);
}
