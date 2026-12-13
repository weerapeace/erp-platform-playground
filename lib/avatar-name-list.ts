/**
 * รายชื่อชิ้นส่วนจาก ChatGPT → [{ th, en }] (pure · เทสต์ได้) — คู่กับ avatarMultiPrompt ใน lib/avatar-parts
 *   รับ "1. ผมบ็อบ | Bob cut" · "2) ผมหางม้า / Ponytail" · "- ผมหยิก<tab>Curly" · "**3.** ผมยาว – Long hair" · บรรทัดไม่มีเลข
 *   มีบรรทัดที่ขึ้นต้นด้วยเลข/ขีด = เอาเฉพาะบรรทัดพวกนั้น (ตัดคำเกริ่น/คำปิดของ ChatGPT ทิ้ง)
 *   fillNames: ใส่ชื่อลงรายการตามลำดับ (ชื่อที่ i → รายการที่ i) เติมเฉพาะช่องที่ยังว่าง
 */
export type PartName = { th: string; en: string };

const BULLET = /^\s*(?:\(?\d{1,3}\s*[.)\]:：-]\s*|[-*•·]\s+)/;
const THAI = /[\u0E00-\u0E7F]/;

function clean(s: string) {
  return s.replace(/[*_`"“”]+/g, "").replace(/\s+/g, " ").trim();
}

/** แยก "ไทย | อังกฤษ" — ตัวคั่น | · แท็บ · / · " - " · " – " · ":" (ตัวแรกที่เจอตามลำดับนี้) */
function splitPair(s: string): PartName {
  for (const sep of [/\s*\|\s*/, /\t+/, /\s*\/\s*/, /\s+[-–—]\s+/, /\s*:\s+/]) {
    const m = s.split(sep);
    if (m.length >= 2 && clean(m[0]) && clean(m.slice(1).join(" "))) {
      const a = clean(m[0]), b = clean(m.slice(1).join(" "));
      // สลับให้ถ้าไทยอยู่หลัง
      return !THAI.test(a) && THAI.test(b) ? { th: b, en: a } : { th: a, en: b };
    }
  }
  const one = clean(s);
  return THAI.test(one) ? { th: one, en: "" } : { th: "", en: one };
}

export function parseNameList(text: string): PartName[] {
  const lines = String(text ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/^\s*\*\*(\d)/, "$1").replace(/^(\s*\d{1,3}[.)])\*\*/, "$1"));
  const hasBullets = lines.some((l) => BULLET.test(l));
  const out: PartName[] = [];
  for (const raw of lines) {
    if (!raw.trim()) continue;
    if (hasBullets && !BULLET.test(raw)) continue;
    const body = raw.replace(BULLET, "");
    if (!hasBullets && /[:：]\s*$/.test(body)) continue;   // หัวข้อ เช่น "รายชื่อ:"
    const p = splitPair(body);
    if (!p.th && !p.en) continue;
    if (!/[\p{L}]/u.test(p.th + p.en)) continue;
    out.push({ th: p.th.slice(0, 60), en: p.en.slice(0, 60) });
  }
  return out;
}

/** เติมชื่อตามลำดับ เฉพาะช่องว่าง — คืนรายการใหม่ + จำนวนช่องที่เติม */
export function fillNames<T extends { nameTh: string; nameEn: string }>(items: T[], names: PartName[]): { items: T[]; filled: number } {
  let filled = 0;
  const next = items.map((it, i) => {
    const n = names[i]; if (!n) return it;
    const th = !it.nameTh.trim() && n.th ? n.th : it.nameTh;
    const en = !it.nameEn.trim() && n.en ? n.en : it.nameEn;
    if (th === it.nameTh && en === it.nameEn) return it;
    filled++;
    return { ...it, nameTh: th, nameEn: en };
  });
  return { items: next, filled };
}
