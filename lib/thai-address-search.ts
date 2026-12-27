/**
 * 📍 ค้นที่อยู่ไทย (ตำบล → อำเภอ → จังหวัด → รหัสไปรษณีย์) — ฝั่งเซิร์ฟเวอร์ (ข้อมูล ~200KB ไม่ส่งไปเบราว์เซอร์)
 *
 * ใช้ที่: /api/public/address/search (เว็บร้าน: พิมพ์ตำบล/รหัสไปรษณีย์แล้วเลือก อีก 3 ช่องเติมให้เอง — ลดที่อยู่ผิด/ของตีกลับ)
 * ข้อมูล: lib/data/thai-address-db.ts (thai-address-database ISC ← jquery.Thailand.js MIT) — ถอดรูปย่อครั้งเดียวแล้วจำไว้ในหน่วยความจำ
 * ⚠️ ข้อมูลชุดนี้อาจขาดตำบลที่ตั้งใหม่ไม่กี่แห่ง → เว็บยังให้พิมพ์เองได้เสมอ (ช่วยเลือก ไม่บังคับ)
 * (จัดรูปแบบที่อยู่บนเอกสาร = lib/thai-address.ts คนละเรื่อง)
 */
import { THAI_ADDRESS_DB } from "@/lib/data/thai-address-db";

export interface ThaiAddress {
  subdistrict: string;
  district: string;
  province: string;
  postal: string;
}

let cache: ThaiAddress[] | null = null;

/** ถอดรูปฐานข้อมูลย่อ (ตามวิธีของ jquery.Thailand.js preprocess) */
function expand(): ThaiAddress[] {
  if (cache) return cache;
  const raw = THAI_ADDRESS_DB;
  const lookup = raw.lookup ? raw.lookup.split("|") : [];
  const words = raw.words ? raw.words.split("|") : [];
  const useLookup = !!(raw.lookup && raw.words);
  const t = (text: unknown): string => {
    if (!useLookup) return String(text ?? "");
    const s = typeof text === "number" ? lookup[text] ?? "" : String(text ?? "");
    return s.replace(/[A-Z]/gi, (m) => {
      const ch = m.charCodeAt(0);
      return words[ch < 97 ? ch - 65 : 26 + ch - 97] ?? m;
    });
  };
  const out: ThaiAddress[] = [];
  for (const prov of raw.data as unknown[][]) {
    const i = prov.length === 3 ? 2 : 1;
    for (const amp of prov[i] as unknown[][]) {
      for (const dist of amp[i] as unknown[][]) {
        const zips = Array.isArray(dist[i]) ? (dist[i] as unknown[]) : [dist[i]];
        for (const z of zips) out.push({ subdistrict: t(dist[0]), district: t(amp[0]), province: t(prov[0]), postal: String(z ?? "") });
      }
    }
  }
  cache = out;
  return out;
}

const norm = (s: string) => s.replace(/\s+/g, "").replace(/^(ต\.|ตำบล|แขวง|อ\.|อำเภอ|เขต|จ\.|จังหวัด)/, "").toLowerCase();

/**
 * ค้นจากคำที่ลูกค้าพิมพ์ — ตัวเลข = รหัสไปรษณีย์ (ขึ้นต้น) · ตัวหนังสือ = ตำบล/อำเภอ/จังหวัด
 * เรียง: ตำบลขึ้นต้นด้วยคำค้น → อำเภอขึ้นต้น → จังหวัดขึ้นต้น → มีคำค้นอยู่ข้างใน
 * หลายคำ (เช่น "บางรัก กรุงเทพ") = ทุกคำต้องเจอในตำบล/อำเภอ/จังหวัด
 */
export function searchThaiAddress(q: string, limit = 10): ThaiAddress[] {
  const query = String(q ?? "").trim().slice(0, 60);
  if (!query) return [];
  const all = expand();
  const digits = query.replace(/\D/g, "");
  if (digits.length >= 2 && digits.length === query.replace(/\s/g, "").length) {
    return all.filter((a) => a.postal.startsWith(digits)).slice(0, limit);
  }
  const parts = query.split(/\s+/).map(norm).filter(Boolean);
  if (!parts.length) return [];
  const first = parts[0];
  const scored: { a: ThaiAddress; s: number }[] = [];
  for (const a of all) {
    const sub = norm(a.subdistrict);
    const dis = norm(a.district);
    const pro = norm(a.province);
    const hay = `${sub}|${dis}|${pro}|${a.postal}`;
    if (!parts.every((p) => hay.includes(p))) continue;
    const s = sub.startsWith(first) ? 0 : dis.startsWith(first) ? 1 : pro.startsWith(first) ? 2 : 3;
    scored.push({ a, s });
  }
  scored.sort((x, y) => x.s - y.s || x.a.subdistrict.length - y.a.subdistrict.length);
  return scored.slice(0, limit).map((x) => x.a);
}

let byPostal: Map<string, string> | null = null;
/**
 * รหัสไปรษณีย์ 5 หลัก → จังหวัด (รหัสที่คร่อม 2 จังหวัด = จังหวัดที่มีตำบลมากกว่า) · ไม่รู้จัก = null
 * ใช้ที่: lib/buyer-province-server (จังหวัดผู้ซื้อ เมื่อร้านปิดบังชื่อจังหวัดแต่ให้รหัสไปรษณีย์)
 */
export function provinceByPostal(postal: string | null | undefined): string | null {
  const p = String(postal ?? "").trim();
  if (!/^\d{5}$/.test(p)) return null;
  if (!byPostal) {
    const count = new Map<string, Map<string, number>>();
    for (const a of expand()) {
      const m = count.get(a.postal) ?? new Map<string, number>();
      m.set(a.province, (m.get(a.province) ?? 0) + 1);
      count.set(a.postal, m);
    }
    byPostal = new Map([...count].map(([z, m]) => [z, [...m].sort((x, y) => y[1] - x[1])[0][0]]));
  }
  return byPostal.get(p) ?? null;
}

/** จำนวนรายการทั้งหมด (ไว้เช็กว่าถอดรูปถูก) */
export const thaiAddressCount = () => expand().length;

type AddressParts = { address: string; subdistrict: string; district: string; province: string; postal: string };
/** ตัดคำที่แยกลงช่องแล้วออกจาก "บ้านเลขที่" (เฉพาะที่มีคำนำหน้า แขวง/เขต/ต./อ. — ชื่อถนนที่ซ้ำชื่อตำบลไม่โดน) */
function stripParts(text: string, a: ThaiAddress): string {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prov = a.province === "กรุงเทพมหานคร" ? "กรุงเทพมหานคร|กรุงเทพฯ|กรุงเทพ|กทม\\.?" : esc(a.province);
  return text
    .replace(new RegExp(`(ตำบล|แขวง|ต\\.)\\s*${esc(a.subdistrict)}(?=[\\s,]|$)`, "g"), " ")
    .replace(new RegExp(`(อำเภอ|เขต|อ\\.)\\s*${esc(a.district)}(?=[\\s,]|$)`, "g"), " ")
    .replace(new RegExp(`(^|[\\s,])${a.postal}(?=[\\s,]|$)`, "g"), " ")
    .replace(/[\s,]+$/, "")
    .replace(new RegExp(`(^|[\\s,])(จังหวัด|จ\\.)?\\s*(${prov})$`), " ")
    .replace(/[ \t]+/g, " ").replace(/[\s,]+$/, "").trim();
}
/**
 * ที่อยู่จากชีต (มักมาเป็นก้อนเดียว) → แยกตำบล/อำเภอ/จังหวัดจากรหัสไปรษณีย์ + ชื่อที่เจอในข้อความ
 * เดาเฉพาะที่ชัด: รหัสเดียวกันมีหลายตำบลและไม่เจอชื่อในข้อความ = เว้นว่างให้คนกรอก · ช่องที่กรอกมาแล้วไม่ทับ
 */
export function resolveThaiAddress(p: AddressParts): AddressParts {
  const inText = [...p.address.matchAll(/(?:^|[^\d])(\d{5})(?!\d)/g)].map((m) => m[1]).filter((z) => provinceByPostal(z)).pop();
  const postal = p.postal.replace(/\D/g, "") || inText || "";
  const pool = expand().filter((a) => a.postal === postal);
  if (!pool.length) return { ...p, postal };
  const hay = `${p.address} ${p.subdistrict} ${p.district} ${p.province}`.replace(/\s+/g, "");
  const tagged = (tags: string[], name: string) => tags.some((t) => hay.includes(t + name));
  const score = (a: ThaiAddress) =>
    (norm(p.subdistrict) === norm(a.subdistrict) ? 8 : tagged(["ตำบล", "แขวง", "ต."], a.subdistrict) ? 6 : 0)
    + (norm(p.district) === norm(a.district) ? 4 : tagged(["อำเภอ", "เขต", "อ."], a.district) ? 3 : hay.includes(a.district) ? 1 : 0);
  const ranked = pool.map((a) => ({ a, s: score(a) })).sort((x, y) => y.s - x.s);
  const top = ranked[0].s;
  const best = ranked.filter((x) => x.s === top).map((x) => x.a);
  const same = (f: keyof ThaiAddress) => (new Set(best.map((a) => a[f])).size === 1 ? best[0][f] : "");
  const subOk = pool.length === 1 || top >= 6;   // ตำบล: ต้องเจอชื่อจริง หรือรหัสนี้มีตำบลเดียว
  const hit: ThaiAddress = { subdistrict: subOk ? same("subdistrict") : "", district: same("district"), province: same("province") || provinceByPostal(postal) || "", postal };
  const out = { subdistrict: p.subdistrict || hit.subdistrict, district: p.district || hit.district, province: p.province || hit.province, postal };
  const clean = out.subdistrict && out.district ? stripParts(p.address, out) : p.address;
  return { ...out, address: clean.length >= 3 ? clean : p.address };
}
