/**
 * 🛒 ร้านที่ใช้หาปก (ป๊อป "เติมปกเอง" + ส่วนเสริม Chrome "หาทั้งชุด") — รายชื่อร้าน + ลำดับ + เปิด/ปิด
 *
 * ทำไมไม่ให้เซิร์ฟเวอร์ค้นร้านเอง: ร้านหลัก (นายอินทร์ ฯลฯ) โหลดผลค้นด้วยสคริปต์ในเบราว์เซอร์ · บางร้านบล็อกเมื่อเข้าถี่
 * (ลองแล้ว 2026-12-05) → ให้ผู้ใช้เปิดหน้าค้นในแท็บใหม่ (ชื่อเล่มใส่ให้แล้ว) แล้วลากรูป/วางลิงก์กลับมา
 *
 * ค่าตั้ง (2026-12-06 เจ้าของเลือก): เก็บในบัญชี (user_ui_prefs key "book_cover_shops" ผ่าน useUserPref) → ทุกเครื่องเหมือนกัน
 *   และส่วนเสริมอ่านค่าเดียวกัน (lib/book-cover-shops-server.ts) · เรียงตามที่ผู้ใช้ตั้ง (ไม่เรียงตามที่กดบ่อยแล้ว)
 *   off = ไม่ต้องหาร้านนี้ (ซ่อนปุ่ม · ส่วนเสริมข้าม) · ไม่ใช้ AI หาปก
 * คู่มือ: docs/book-library-import.md
 */

export type CoverShop = { id: string; label: string; /** ลิงก์ค้นหา · {q} = คำค้น */ url: string; /** true = ไม่ต้องหาร้านนี้ */ off?: boolean };
/** ค่าที่เก็บในบัญชี — seen = ร้านค่าเริ่มต้นที่เคยเห็นตอนบันทึก (ร้านที่เพิ่มทีหลังจะต่อท้ายให้ครั้งเดียว) */
export type CoverShopPref = { shops: CoverShop[]; seen: string[] };
export const COVER_SHOP_PREF_KEY = "book_cover_shops";

export const DEFAULT_COVER_SHOPS: CoverShop[] = [
  { id: "naiin", label: "นายอินทร์", url: "https://www.naiin.com/search-result?title={q}" },
  { id: "yaakz", label: "Yaakz (มังงะ)", url: "https://www.yaakz.com/search?q={q}" },
  { id: "seed", label: "SE-ED", url: "https://www.se-ed.com/search?keyword={q}" },
  { id: "meb", label: "MEB", url: "https://www.mebmarket.com/index.php?action=search_book&type=book_name&search={q}" },
  { id: "b2s", label: "B2S", url: "https://shop.b2s.co.th/search?q={q}" },
  { id: "gimg", label: "รูปภาพ Google", url: "https://www.google.com/search?tbm=isch&q={q}" },
];

/** ค่าเก่าในเครื่อง (ก่อนย้ายไปเก็บในบัญชี) — อ่านครั้งแรกเพื่อย้ายมา */
const SHOPS_KEY = "book-cover-shops:v1";
const USES_KEY = "book-cover-shop-uses:v1";
/** ร้านค่าเริ่มต้นที่เครื่องนี้เคยเห็นแล้ว — ร้านที่เพิ่มทีหลัง (เช่น Yaakz) จะต่อท้ายรายชื่อที่ผู้ใช้ตั้งเองให้ครั้งเดียว · ลบออกแล้วไม่เด้งกลับ */
const SEEN_KEY = "book-cover-shops-seen:v1";
const SEEN_BEFORE_V2 = ["naiin", "seed", "meb", "b2s", "gimg"];

/** คำค้นของเล่ม — ชุด+เล่ม ("กู้บัลลังก์มังกรแดง เล่ม 5") · ไม่ใช่ชุด = ชื่อเรื่อง */
export function coverSearchText(b: { title: string; series?: string | null; volume?: string | null }): string {
  const s = (b.series ?? "").trim(), v = (b.volume ?? "").trim();
  return s && v ? `${s} เล่ม ${v}` : b.title.trim() || s;
}

/** ลิงก์ค้นของร้าน · แม่แบบไม่มี {q} = ต่อท้ายคำค้น · ลิงก์ที่ไม่ใช่ http(s) = null (กันลิงก์แปลก ๆ) */
export function shopSearchUrl(shop: CoverShop, q: string): string | null {
  const t = shop.url.trim();
  if (!/^https?:\/\//i.test(t)) return null;
  const enc = encodeURIComponent(q);
  return t.includes("{q}") ? t.split("{q}").join(enc) : t + enc;
}

/** เรียงร้านตามที่กดบ่อย (เท่ากัน = ลำดับเดิม) */
export function sortShopsByUse(shops: CoverShop[], uses: Record<string, number>): CoverShop[] {
  return shops.map((s, i) => ({ s, i })).sort((a, b) => (uses[b.s.id] ?? 0) - (uses[a.s.id] ?? 0) || a.i - b.i).map((x) => x.s);
}

/** ตรวจ/ทำความสะอาดรายชื่อร้านที่ผู้ใช้ตั้ง (ตัดแถวพัง · ไม่เกิน 12 ร้าน) */
export function cleanShops(raw: unknown): CoverShop[] | null {
  if (!Array.isArray(raw)) return null;
  const out: CoverShop[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Record<string, unknown>;
    const label = String(o.label ?? "").trim().slice(0, 30);
    const url = String(o.url ?? "").trim().slice(0, 400);
    if (!label || !/^https?:\/\//i.test(url)) continue;
    out.push({ id: String(o.id ?? "").trim() || `c${out.length}${Date.now().toString(36)}`, label, url, ...(o.off === true ? { off: true } : {}) });
    if (out.length >= 12) break;
  }
  return out;
}

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* เครื่องไม่ให้เก็บ = ใช้ค่าเริ่มต้น */ } };

/** ต่อร้านค่าเริ่มต้นที่ยังไม่เคยเห็นท้ายรายชื่อที่ผู้ใช้ตั้งเอง (seen ว่าง = ตั้งไว้ก่อนมี Yaakz) · ลบออกแล้วไม่เด้งกลับ */
export function addNewDefaultShops(shops: CoverShop[], seen: unknown): CoverShop[] {
  const known = new Set(Array.isArray(seen) ? seen.map(String) : SEEN_BEFORE_V2);
  const have = new Set(shops.map((s) => s.id));
  const add = DEFAULT_COVER_SHOPS.filter((d) => !known.has(d.id) && !have.has(d.id));
  return add.length ? [...shops, ...add].slice(0, 12) : shops;
}

/** ตรวจค่าที่อ่านจากบัญชี (ผิดรูป = null) */
export function parseCoverShopPref(raw: unknown): CoverShopPref | null {
  const o = (raw ?? null) as { shops?: unknown; seen?: unknown } | null;
  if (!o || typeof o !== "object") return null;
  const shops = cleanShops(o.shops);
  if (!shops) return null;
  return { shops, seen: Array.isArray(o.seen) ? o.seen.map(String).slice(0, 50) : SEEN_BEFORE_V2 };
}

/** รายชื่อร้านที่ใช้จริง (ทุกร้าน ทั้งเปิด/ปิด ตามลำดับที่ตั้ง) · ยังไม่เคยตั้ง = ค่าเริ่มต้น */
export function resolveCoverShops(pref: CoverShopPref | null): CoverShop[] {
  if (!pref || !pref.shops.length) return DEFAULT_COVER_SHOPS;
  return addNewDefaultShops(pref.shops, pref.seen);
}
/** เฉพาะร้านที่เปิดไว้ ตามลำดับ */
export const enabledCoverShops = (shops: CoverShop[]): CoverShop[] => shops.filter((s) => !s.off);
/** ค่าที่จะบันทึกลงบัญชี */
export const coverShopPrefOf = (shops: CoverShop[]): CoverShopPref => ({ shops: cleanShops(shops) ?? [], seen: DEFAULT_COVER_SHOPS.map((s) => s.id) });

/** ค่าเก่าที่เคยตั้งไว้ในเครื่อง (ก่อน 2026-12-06) — null = ไม่มี */
export function loadLegacyLocalShops(): CoverShop[] | null {
  const c = cleanShops(read(SHOPS_KEY));
  return c && c.length ? addNewDefaultShops(c, read(SEEN_KEY)) : null;
}

/** ย้ายร้านขึ้น/ลง 1 ช่อง */
export function moveShop(shops: CoverShop[], i: number, dir: -1 | 1): CoverShop[] {
  const j = i + dir;
  if (i < 0 || j < 0 || i >= shops.length || j >= shops.length) return shops;
  const n = shops.slice();
  [n[i], n[j]] = [n[j], n[i]];
  return n;
}

export function loadShopUses(): Record<string, number> {
  const u = read(USES_KEY);
  return u && typeof u === "object" ? (u as Record<string, number>) : {};
}
export function bumpShopUse(id: string): Record<string, number> {
  const u = loadShopUses();
  u[id] = (u[id] ?? 0) + 1;
  write(USES_KEY, u);
  return u;
}
