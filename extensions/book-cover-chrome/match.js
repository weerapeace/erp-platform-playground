/**
 * ตัวจับคู่ของส่วนเสริม (ไม่มีโค้ดเบราว์เซอร์ — เทสต์ได้ใน lib/__tests__/book-ext.test.ts)
 * กฎตรวจชื่อ = ตัวเดียวกับเซิร์ฟเวอร์ (lib/book-cover-search.ts coverTitleAccepts):
 *   ชื่อที่เจอต้องมีชื่อที่หา + ถ้าระบุเล่มต้องมีเลขเล่มนั้นแบบมีขอบเขต (1 ≠ 16)
 */

export const SHOPS = [
  { id: "naiin", label: "นายอินทร์", url: "https://www.naiin.com/search-result?title={q}" },
  { id: "seed", label: "SE-ED", url: "https://www.se-ed.com/search?keyword={q}" },
  { id: "meb", label: "MEB", url: "https://www.mebmarket.com/index.php?action=search_book&type=book_name&search={q}" },
];

export const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9฀-๿぀-ヿ一-鿿]/gi, "");

export function titleAccepts(cand, expected, volume) {
  const c = norm(cand);
  if (!c) return false;
  const ok = expected.some((e) => { const n = norm(e); return n.length >= 3 && c.includes(n); });
  if (!ok) return false;
  const v = String(volume ?? "").trim().replace(/[^\d]/g, "");
  if (!v) return true;
  return new RegExp(`(^|[^0-9])${v}([^0-9]|$)`).test(String(cand));
}

/** ชื่อหลักของเล่ม: ชุด หรือชื่อเรื่องที่ตัด "เล่ม N" ออก */
export const baseName = (b) => String(b.series ?? "").trim() || String(b.title ?? "").replace(/\s*(เล่ม|vol\.?|volume)\s*\d+(\.\d+)?\s*$/i, "").trim();
export const searchText = (b) => { const s = String(b.series ?? "").trim(), v = String(b.volume ?? "").trim(); return s && v ? `${s} เล่ม ${v}` : String(b.title ?? "").trim() || s; };
export const shopUrl = (shop, q) => shop.url.split("{q}").join(encodeURIComponent(q));
const volNum = (v) => { const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER; };

/**
 * ชื่อหน้าสินค้า → เล่มในคลังที่น่าจะใช่ (เรียงจากใช่ที่สุด · สูงสุด 8)
 * ชื่อชุดยาวกว่าได้ก่อน (กัน "ดาบ" ชนะ "ดาบพิฆาตอสูร") · เล่มที่ยังไม่มีปกได้ก่อน
 */
export function bestBooks(pageTitle, books) {
  const hits = [];
  for (const b of books) {
    const base = baseName(b);
    if (!titleAccepts(pageTitle, [base, b.title], b.volume)) continue;
    hits.push({ b, score: norm(base).length * 10 + (b.volume ? 5 : 0) + (b.has_cover ? 0 : 1) });
  }
  return hits.sort((x, y) => y.score - x.score).slice(0, 8).map((h) => h.b);
}

/** ผลค้นของร้าน [{title,img,href}] → ตัวที่ใช่ (ชื่อตรง + มีรูป https · ชื่อสั้นสุด = ฉบับปกติ ไม่ใช่ฉบับพิเศษ/นิยาย) */
export function pickResult(results, book) {
  const exp = [baseName(book), book.title].filter(Boolean);
  const ok = results.filter((r) => titleAccepts(r.title, exp, book.volume));
  ok.sort((a, b) => (b.img ? 1 : 0) - (a.img ? 1 : 0) || a.title.length - b.title.length);
  return ok[0] ?? null;
}

/** ชุดที่มีเล่มยังไม่มีปก → [{series, missing, total}] */
export function seriesWithMissing(books) {
  const m = new Map();
  for (const b of books) {
    const s = String(b.series ?? "").trim();
    if (!s) continue;
    const e = m.get(s) ?? { series: s, missing: 0, total: 0 };
    e.total++; if (!b.has_cover) e.missing++;
    m.set(s, e);
  }
  return [...m.values()].filter((e) => e.missing > 0).sort((a, b) => b.missing - a.missing || a.series.localeCompare(b.series, "th"));
}

export const missingInSeries = (books, series) =>
  books.filter((b) => String(b.series ?? "").trim() === series && !b.has_cover).sort((a, b) => volNum(a.volume) - volNum(b.volume));

/** รหัสจับคู่ "bookext1.<base64url JSON {u,t}>" → {base, token} | null (เหมือน lib/book-ext.ts decodePairCode) */
export function decodePair(code) {
  const c = String(code ?? "").trim();
  if (!c.startsWith("bookext1.")) return null;
  try {
    const s = c.slice(9);
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    const base = String(o.u ?? ""), token = String(o.t ?? "");
    if (!/^https?:\/\/[^/\s]+$/i.test(base) || !/^erp_ext_[A-Za-z0-9]{32}$/.test(token)) return null;
    if (base.startsWith("http://") && !/^http:\/\/localhost(:\d+)?$/i.test(base)) return null;
    return { base, token };
  } catch { return null; }
}
