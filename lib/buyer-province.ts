/**
 * 📍 จังหวัดผู้ซื้อจากที่อยู่ที่ร้านส่งมา — pure (ใช้ได้ทั้งตัวดึงออเดอร์/หลังบ้าน/เทสต์ · ห้าม import "@/...") · เทสต์ lib/__tests__/buyer-province.test.ts
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-11-30 (รายงานลูกค้า แบบ A + ข้อ 1): เก็บ "ชื่อจังหวัด" อย่างเดียว ไม่เก็บชื่อ/เบอร์/ที่อยู่เต็ม
 *   ที่อยู่เต็มผ่านแค่หน่วยความจำตอนอ่าน แล้วทิ้ง · ผลลัพธ์ = ชื่อทางการภาษาไทย 77 จังหวัด (THAI_PROVINCES) หรือ null
 * ใช้ที่: lib/tiktok-shop (ตัวแปลงออเดอร์) · lib/lazada-orders · lib/buyer-province-server (ตัวเติมย้อนหลัง + รหัสไปรษณีย์)
 * ร้านปิดบังข้อความ (****) → อ่านไม่ออก = null → ตัวเติมย้อนหลังลองรหัสไปรษณีย์ต่อ
 */

/** 77 จังหวัด: [ชื่อไทยทางการ, ชื่ออังกฤษ, ...ชื่อเรียกอื่น] */
export const THAI_PROVINCES: readonly (readonly string[])[] = [
  ["กรุงเทพมหานคร", "Bangkok", "กรุงเทพ", "กรุงเทพฯ", "กทม", "Krung Thep", "Krung Thep Maha Nakhon", "Bangkok Metropolis"],
  ["กระบี่", "Krabi"], ["กาญจนบุรี", "Kanchanaburi"], ["กาฬสินธุ์", "Kalasin"], ["กำแพงเพชร", "Kamphaeng Phet"], ["ขอนแก่น", "Khon Kaen"],
  ["จันทบุรี", "Chanthaburi"], ["ฉะเชิงเทรา", "Chachoengsao"], ["ชลบุรี", "Chon Buri"], ["ชัยนาท", "Chai Nat"], ["ชัยภูมิ", "Chaiyaphum"],
  ["ชุมพร", "Chumphon"], ["เชียงราย", "Chiang Rai"], ["เชียงใหม่", "Chiang Mai"], ["ตรัง", "Trang"], ["ตราด", "Trat"], ["ตาก", "Tak"],
  ["นครนายก", "Nakhon Nayok"], ["นครปฐม", "Nakhon Pathom"], ["นครพนม", "Nakhon Phanom"], ["นครราชสีมา", "Nakhon Ratchasima", "โคราช", "Korat"],
  ["นครศรีธรรมราช", "Nakhon Si Thammarat"], ["นครสวรรค์", "Nakhon Sawan"], ["นนทบุรี", "Nonthaburi"], ["นราธิวาส", "Narathiwat"], ["น่าน", "Nan"],
  ["บึงกาฬ", "Bueng Kan", "Bueng Kal"], ["บุรีรัมย์", "Buri Ram"], ["ปทุมธานี", "Pathum Thani"], ["ประจวบคีรีขันธ์", "Prachuap Khiri Khan"],
  ["ปราจีนบุรี", "Prachin Buri"], ["ปัตตานี", "Pattani"], ["พระนครศรีอยุธยา", "Phra Nakhon Si Ayutthaya", "อยุธยา", "Ayutthaya"], ["พะเยา", "Phayao"],
  ["พังงา", "Phang Nga"], ["พัทลุง", "Phatthalung"], ["พิจิตร", "Phichit"], ["พิษณุโลก", "Phitsanulok"], ["เพชรบุรี", "Phetchaburi"],
  ["เพชรบูรณ์", "Phetchabun"], ["แพร่", "Phrae"], ["ภูเก็ต", "Phuket"], ["มหาสารคาม", "Maha Sarakham"], ["มุกดาหาร", "Mukdahan"],
  ["แม่ฮ่องสอน", "Mae Hong Son"], ["ยโสธร", "Yasothon"], ["ยะลา", "Yala"], ["ร้อยเอ็ด", "Roi Et"], ["ระนอง", "Ranong"], ["ระยอง", "Rayong"],
  ["ราชบุรี", "Ratchaburi"], ["ลพบุรี", "Lop Buri"], ["ลำปาง", "Lampang"], ["ลำพูน", "Lamphun"], ["เลย", "Loei"], ["ศรีสะเกษ", "Si Sa Ket", "Sisaket"],
  ["สกลนคร", "Sakon Nakhon"], ["สงขลา", "Songkhla"], ["สตูล", "Satun"], ["สมุทรปราการ", "Samut Prakan", "Samut Prakarn"], ["สมุทรสงคราม", "Samut Songkhram"],
  ["สมุทรสาคร", "Samut Sakhon"], ["สระแก้ว", "Sa Kaeo"], ["สระบุรี", "Saraburi"], ["สิงห์บุรี", "Sing Buri"], ["สุโขทัย", "Sukhothai"],
  ["สุพรรณบุรี", "Suphan Buri"], ["สุราษฎร์ธานี", "Surat Thani"], ["สุรินทร์", "Surin"], ["หนองคาย", "Nong Khai"], ["หนองบัวลำภู", "Nong Bua Lam Phu", "Nong Bua Lamphu"],
  ["อ่างทอง", "Ang Thong"], ["อำนาจเจริญ", "Amnat Charoen"], ["อุดรธานี", "Udon Thani"], ["อุตรดิตถ์", "Uttaradit"], ["อุทัยธานี", "Uthai Thani"],
  ["อุบลราชธานี", "Ubon Ratchathani"],
];

/** เทียบแบบหลวม: ตัดช่องว่าง/ขีด/จุด, ตัวพิมพ์เล็ก, คำนำหน้า "จังหวัด"/"จ." */
const key = (s: string) => s.trim().replace(/^(จังหวัด|จ\.)\s*/, "").replace(/(province|changwat)$/i, "").replace(/[\s\-–.,'’()ฯ]/g, "").toLowerCase();

const ALIAS = (() => {
  const m = new Map<string, string>();
  for (const [th, ...rest] of THAI_PROVINCES) for (const n of [th, ...rest]) m.set(key(n), th);
  return m;
})();

/** ข้อความ 1 ช่อง (เช่น "จ.ชลบุรี" / "Chonburi" / "Bangkok") → ชื่อจังหวัดทางการ · ไม่ใช่จังหวัด/ถูกปิดบัง = null */
export function provinceFromText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > 60 || s.includes("*")) return null;
  return ALIAS.get(key(s)) ?? null;
}

/** ชื่อจังหวัดไทยที่ "อยู่ในข้อความยาว" (เช่นที่อยู่เต็ม) — เอาตัวที่อยู่ท้ายสุด (ที่อยู่ไทยเขียนจังหวัดก่อนรหัสไปรษณีย์) */
export function provinceInLongText(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const s = ` ${v.replace(/\s+/g, " ")} `;
  let best: { th: string; at: number } | null = null;
  for (const [th, ...rest] of THAI_PROVINCES) {
    for (const name of [th, ...rest]) {
      // ต้องเป็น "คำแยก" (หน้าเป็นช่องว่าง/จุลภาค/จ./จังหวัด · หลังเป็นช่องว่าง/จุลภาค/ตัวเลข) — กัน "ซอยตากสิน" = ตาก
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?:[\\s,]|จ\\.|จังหวัด)(${esc})(?=[\\s,\\d])`, "gi");
      for (let m = re.exec(s); m; m = re.exec(s)) {
        const end = m.index + m[0].length;
        if (!best || end > best.at) best = { th, at: end };
      }
    }
  }
  return best?.th ?? null;
}

/** รหัสไปรษณีย์ 5 หลักตัวแรกในค่าที่ให้ (ข้ามค่าที่ถูกปิดบัง) */
export function postalOf(...vals: unknown[]): string | null {
  for (const v of vals) {
    const m = typeof v === "string" || typeof v === "number" ? String(v).match(/\b(\d{5})\b/) : null;
    if (m) return m[1];
  }
  return null;
}

type Obj = Record<string, unknown>;
const objOf = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null);

export type ProvinceGuess = { province: string | null; postal: string | null };

/**
 * Shopee get_order_detail › recipient_address { name, phone, town, district, city, state, region, zipcode, full_address }
 * จังหวัด = state (ไทย) · สำรอง city / ข้อความเต็ม · รหัสไปรษณีย์ = zipcode
 */
export function shopeeProvinceOf(addr: unknown): ProvinceGuess {
  const a = objOf(addr);
  if (!a) return { province: null, postal: null };
  return {
    province: provinceFromText(a.state) ?? provinceFromText(a.city) ?? provinceInLongText(a.full_address),
    postal: postalOf(a.zipcode, a.full_address),
  };
}

/**
 * Lazada /orders/get › address_shipping { first_name, phone, address1..address5, city, post_code, country }
 * ประเทศไทย: จังหวัดมักอยู่ address3 (ร้านแต่ละแบบใส่ต่างกัน) → ลองทุกช่องสั้น แล้วค่อยข้อความยาว
 */
export function lazadaProvinceOf(addr: unknown): ProvinceGuess {
  const a = objOf(addr);
  if (!a) return { province: null, postal: null };
  const short = ["address3", "city", "address4", "address2", "address5"].map((k) => provinceFromText(a[k])).find(Boolean) ?? null;
  return {
    province: short ?? provinceInLongText([a.address1, a.address2, a.address3, a.address4, a.address5, a.city].filter((x) => typeof x === "string").join(" ")),
    postal: postalOf(a.post_code, a.postcode),
  };
}

/**
 * TikTok › recipient_address { postal_code, full_address, district_info[{ address_level_name, address_level, address_name }] }
 * จังหวัด = district_info ระดับ Province (L1) · สำรอง ทุกระดับ / ข้อความเต็ม
 */
export function tiktokProvinceOf(addr: unknown): ProvinceGuess {
  const a = objOf(addr);
  if (!a) return { province: null, postal: null };
  const levels = (Array.isArray(a.district_info) ? a.district_info : []).map(objOf).filter((x): x is Obj => !!x);
  const prov = levels.find((l) => /province|^l1$/i.test(String(l.address_level_name ?? "")) || String(l.address_level ?? "").toUpperCase() === "L1");
  const province = provinceFromText(prov?.address_name)
    ?? levels.map((l) => provinceFromText(l.address_name)).find(Boolean)
    ?? provinceInLongText(a.full_address);
  return { province: province ?? null, postal: postalOf(a.postal_code, a.zipcode, a.full_address) };
}

/** ชื่อช่องของที่อยู่ (ไม่มีค่า) — ไว้จดว่าร้านส่งรูปข้อมูลแบบไหนมา (ตรวจหลังขึ้นเว็บ · ไม่เก็บข้อมูลส่วนตัว) */
export function addressShape(addr: unknown): string[] {
  const a = objOf(addr);
  if (!a) return [];
  return Object.keys(a).map((k) => {
    const v = a[k];
    const filled = v != null && String(typeof v === "object" ? JSON.stringify(v) : v).replace(/[\s*[\]{}"]/g, "") !== "";
    const masked = typeof v === "string" && v.includes("*");
    return `${k}${masked ? "(ปิดบัง)" : filled ? "" : "(ว่าง)"}`;
  }).sort();
}
