/**
 * ตัวจับคู่ของส่วนเสริม (ไม่มีโค้ดเบราว์เซอร์ — เทสต์ได้ใน lib/__tests__/book-ext.test.ts)
 * กฎตรวจชื่อ = ตัวเดียวกับเซิร์ฟเวอร์ (lib/book-cover-search.ts coverTitleAccepts):
 *   ชื่อที่เจอต้องมีชื่อที่หา + ถ้าระบุเล่มต้องมีเลขเล่มนั้นแบบมีขอบเขต (1 ≠ 16)
 */

export const SHOPS = [
  { id: "naiin", label: "นายอินทร์", url: "https://www.naiin.com/search-result?title={q}" },
  { id: "yaakz", label: "Yaakz (มังงะ)", url: "https://www.yaakz.com/search?q={q}" },
  { id: "seed", label: "SE-ED", url: "https://www.se-ed.com/search?keyword={q}" },
  { id: "meb", label: "MEB", url: "https://www.mebmarket.com/index.php?action=search_book&type=book_name&search={q}" },
];

/**
 * ร้านที่เปิดให้หาทั้งชุด · shops = ที่ผู้ใช้ติ๊กไว้ (ไม่มี = ทุกร้าน) · known = ร้านที่มีตอนติ๊ก
 * ร้านที่เพิ่มทีหลัง (ไม่อยู่ใน known) เปิดให้เอง — เครื่องที่ติ๊กไว้ก่อน v1.2 ไม่มี known = ถือว่ารู้จักแค่ 3 ร้านเดิม
 */
export function enabledShopIds(shops, known) {
  if (!Array.isArray(shops)) return SHOPS.map((s) => s.id);
  const k = new Set(Array.isArray(known) ? known : ["naiin", "seed", "meb"]);
  return [...new Set([...shops, ...SHOPS.filter((s) => !k.has(s.id)).map((s) => s.id)])];
}

export const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9฀-๿぀-ヿ一-鿿]/gi, "");

export function titleAccepts(cand, expected, volume) {
  const c = norm(cand);
  if (!c) return false;
  const ok = expected.some((e) => { const n = norm(e); return n.length >= 3 && c.includes(n); });
  if (!ok) return false;
  const v = String(volume ?? "").trim().replace(/[^\d]/g, "");
  if (!v) return true;
  // ข้อความบอกเลขเล่มชัด ("เล่ม 7" · "Vol.7") = ต้องตรงเลขนั้น (กัน "เล่ม 7 … ราคา 95" ไปตรงเล่ม 95)
  const ex = explicitVol(cand);
  if (ex) return ex === String(Number(v));
  return new RegExp(`(^|[^0-9])${v}([^0-9]|$)`).test(arabic(cand));
}

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const arabic = (s) => String(s ?? "").replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));

/** เลขเล่มที่ข้อความบอกชัด ("เล่ม 7" · "Vol. 07" · "#7" · เลขไทย) → "7" | "" */
export function explicitVol(text) {
  const m = /(?:เล่ม(?:ที่)?|vol(?:ume)?\.?|#)\s*0*(\d{1,4})(?!\d)/i.exec(arabic(text));
  return m ? String(Number(m[1])) : "";
}

/**
 * ข้อความหลายแหล่ง (ชื่อรูป → ชื่อหน้าเว็บ → ผล AI …) → เล่มในคลังที่ตรง จากแหล่งแรกที่เจอ
 * texts = [{ from: "ชื่อรูป", text }] · คืน { books, from, text } (ไม่เจอ = books ว่าง)
 */
export function matchFromTexts(texts, books) {
  for (const t of texts) {
    const text = String(t?.text ?? "").trim();
    if (!text) continue;
    const hit = bestBooks(text, books);
    if (hit.length) return { books: hit, from: t.from, text };
  }
  return { books: [], from: "", text: "" };
}

/** ผล AI อ่านปก {title, series, volume} → ข้อความไว้จับคู่ */
export const aiText = (d) =>
  [d?.series && d?.volume ? `${d.series} เล่ม ${d.volume}` : "", d?.title ?? ""].filter(Boolean).join(" · ");

const unEsc = (s) => s.replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** HTML ในคลิปบอร์ด (คลิกขวา > คัดลอกรูปภาพ จากเว็บ) → { src, alt } ของรูปแรก */
export function htmlImg(html) {
  const tag = /<img\b[^>]*>/i.exec(String(html ?? ""))?.[0] ?? "";
  const attr = (n) => { const m = new RegExp(`\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag); return m ? unEsc(m[1] ?? m[2] ?? "") : ""; };
  return { src: attr("src"), alt: (attr("alt") || attr("title")).trim() };
}

/** ชื่อไฟล์รูป → ข้อความไว้จับคู่ (ชื่อทั่วไปอย่าง image.png / IMG_1234 / ภาพหน้าจอ = "") */
export function fileText(name) {
  const base = String(name ?? "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").trim();
  if (!base || /^(image|img|photo|screenshot|screen shot|ภาพหน้าจอ|unnamed|download|pxl|dsc|รูปภาพ)?[\s\d\-()]*$/i.test(base)) return "";
  return base;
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
