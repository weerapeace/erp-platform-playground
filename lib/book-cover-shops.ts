/**
 * 🛒 ร้านที่ใช้ค้นปกเอง (ป๊อป "เติมปกเอง" ในคลังหนังสือ) — รายชื่อร้าน + ลิงก์ค้นหา + จำว่ากดร้านไหนบ่อย
 *
 * ทำไมไม่ให้เซิร์ฟเวอร์ค้นร้านเอง: ร้านหลัก (นายอินทร์ ฯลฯ) โหลดผลค้นด้วยสคริปต์ในเบราว์เซอร์ · บางร้านบล็อกเมื่อเข้าถี่
 * (ลองแล้ว 2026-12-05) → ให้ผู้ใช้เปิดหน้าค้นในแท็บใหม่ (ชื่อเล่มใส่ให้แล้ว) แล้วลากรูป/วางลิงก์กลับมา
 *
 * เก็บในเครื่องผู้ใช้ (localStorage) เหมือน lib/recent-picks — เป็นความชอบส่วนตัว ไม่ใช่ข้อมูลบริษัท
 * คู่มือ: docs/book-library-import.md
 */

export type CoverShop = { id: string; label: string; /** ลิงก์ค้นหา · {q} = คำค้น */ url: string };

export const DEFAULT_COVER_SHOPS: CoverShop[] = [
  { id: "naiin", label: "นายอินทร์", url: "https://www.naiin.com/search-result?title={q}" },
  { id: "yaakz", label: "Yaakz (มังงะ)", url: "https://www.yaakz.com/search?q={q}" },
  { id: "seed", label: "SE-ED", url: "https://www.se-ed.com/search?keyword={q}" },
  { id: "meb", label: "MEB", url: "https://www.mebmarket.com/index.php?action=search_book&type=book_name&search={q}" },
  { id: "b2s", label: "B2S", url: "https://shop.b2s.co.th/search?q={q}" },
  { id: "gimg", label: "รูปภาพ Google", url: "https://www.google.com/search?tbm=isch&q={q}" },
];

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
    out.push({ id: String(o.id ?? "").trim() || `c${out.length}${Date.now().toString(36)}`, label, url });
    if (out.length >= 12) break;
  }
  return out;
}

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* เครื่องไม่ให้เก็บ = ใช้ค่าเริ่มต้น */ } };

export function loadCoverShops(): CoverShop[] {
  const c = cleanShops(read(SHOPS_KEY));
  if (!c || !c.length) return DEFAULT_COVER_SHOPS;
  const merged = addNewDefaultShops(c, read(SEEN_KEY));
  if (merged.length !== c.length) saveCoverShops(merged);
  write(SEEN_KEY, DEFAULT_COVER_SHOPS.map((s) => s.id));
  return merged;
}

/** ต่อร้านค่าเริ่มต้นที่ยังไม่เคยเห็นท้ายรายชื่อที่ผู้ใช้ตั้งเอง (seen ว่าง = เครื่องที่ตั้งไว้ก่อนมี Yaakz) */
export function addNewDefaultShops(shops: CoverShop[], seen: unknown): CoverShop[] {
  const known = new Set(Array.isArray(seen) ? seen.map(String) : SEEN_BEFORE_V2);
  const have = new Set(shops.map((s) => s.id));
  const add = DEFAULT_COVER_SHOPS.filter((d) => !known.has(d.id) && !have.has(d.id));
  return add.length ? [...shops, ...add].slice(0, 12) : shops;
}
export function saveCoverShops(shops: CoverShop[]): void { write(SHOPS_KEY, shops); }
export function resetCoverShops(): void { try { localStorage.removeItem(SHOPS_KEY); } catch { /* ignore */ } }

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
