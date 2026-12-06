/**
 * 🖼 หาปกหนังสือ (ฝั่งเซิร์ฟเวอร์) — ใช้ร่วมกัน: ปุ่ม "หารูปปกให้" (find-cover) · โยนรูปให้ AI (lookup-cover) · บันทึกร่าง (drafts)
 *
 * ลำดับ: Google Books (ฟรี · ISBN → ชื่อไทย → ชื่อ EN/JP ที่ AI แปล) → ร้านหนังสือไทย (AI ค้นเว็บ · เสียเงิน ~0.5 บาท/เล่ม · ต้องขอเอง)
 *
 * ⚠️ บทเรียน "ปกมั่ว" (2026-08-16): ผลลัพธ์จากการค้นภายนอกต้องตรวจว่า "ตรงกับที่หา" ก่อนเสมอ
 *    ชื่อที่ได้ต้องมีชื่อที่เราหา + ถ้ามีเลขเล่มต้องเจอเลขนั้นแบบมีขอบเขต (กัน "1" แมตช์ "16") — ไม่ผ่าน = ไม่เอา
 * ทำไมต้องมีร้านไทย: คลัง Google แทบไม่มีการ์ตูนฉบับแปลไทย (วัด 2026-12-05: มีปก 10/244 เล่ม ทั้งหมดเป็นชุดเดียว)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { r2PutObject } from "@/lib/r2";
import { openAiKey } from "@/lib/ai-caption";
import { aiChat, aiWebSearch, type UseCtx } from "@/lib/paid-services-server";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_HTML = 1_500_000;
const OK_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const THAI = /[฀-๿]/;

export type CoverQuery = { title: string; series?: string; volume?: string; isbn?: string };
export type CoverHit = { url: string; matched: string; source: "google" | "shop" };
export type CoverImage = { buf: ArrayBuffer; contentType: string; ext: string };

/** ตัดทุกอย่างที่ไม่ใช่ตัวอักษร/ตัวเลข เพื่อเทียบชื่อแบบหลวม ๆ แต่ยังเชื่อถือได้ */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9฀-๿぀-ヿ一-鿿]/gi, "");

/** ชื่อที่ได้ต้อง "มีชื่อที่เราหา" อยู่จริง + ถ้าระบุเล่มต้องมีเลขเล่มนั้น (ไม่ใช่เลขที่บังเอิญคาบเกี่ยว) */
export function coverTitleAccepts(cand: string, expected: string[], volume: string): boolean {
  const c = norm(cand);
  if (!c) return false;
  const titleOk = expected.some((e) => { const n = norm(e); return n.length >= 3 && c.includes(n); });
  if (!titleOk) return false;
  const v = volume.trim().replace(/[^\d]/g, "");
  if (!v) return true;
  return new RegExp(`(^|[^0-9])${v}([^0-9]|$)`).test(cand);
}

/** ชื่อหลักที่ใช้ค้น: มีชุดใช้ชุด (ตัด "เล่ม N" ออก) ไม่มีก็ใช้ชื่อเรื่อง */
export function coverBaseName(q: CoverQuery): string {
  return (q.series ?? "").trim() || q.title.replace(/\s*(เล่ม|vol\.?|volume)\s*\d+(\.\d+)?\s*$/i, "").trim();
}

// ───────────────────────── Google Books (ฟรี)
type Volume = { volumeInfo?: { title?: string; subtitle?: string; imageLinks?: { thumbnail?: string; smallThumbnail?: string } } };

function pickMatch(items: Volume[], expected: string[], volume: string): Volume | null {
  for (const it of items) {
    const vi = it.volumeInfo;
    if (!vi?.imageLinks?.thumbnail && !vi?.imageLinks?.smallThumbnail) continue;
    if (coverTitleAccepts(`${vi?.title ?? ""} ${vi?.subtitle ?? ""}`.trim(), expected, volume)) return it;
  }
  return null;
}

const upgradeThumb = (url: string) =>
  url.replace(/^http:/, "https:").replace(/&zoom=\d+/, "&zoom=1").replace(/&edge=curl/, "");

async function googleSearch(key: string, q: string): Promise<Volume[]> {
  // 40 = เพดานของ Google Books (ชุดยาว ผลชื่อคล้ายกันหมด เล่มที่หามักอยู่อันดับ 20+)
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}`
    + `&maxResults=40&printType=books&country=TH&key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Books: ${(j?.error?.message as string) || `HTTP ${res.status}`}`);
  return (j.items ?? []) as Volume[];
}

/** ชื่อการ์ตูน/หนังสือไทย → ชื่อต้นฉบับอังกฤษ/ญี่ปุ่น (คลัง Google มีฉบับ EN/JP มากกว่า) */
async function translateTitle(thai: string, ctx?: UseCtx): Promise<string[]> {
  if (!openAiKey()) return [];
  try {
    const out = await aiChat("ai.book_library",
      "คุณรู้จักชื่อการ์ตูน/นิยาย/หนังสือฉบับแปลไทยกับชื่อต้นฉบับ ตอบ JSON เท่านั้น "
      + '{"en":"<ชื่อภาษาอังกฤษที่ใช้ตีพิมพ์จริง>","ja":"<ชื่อต้นฉบับญี่ปุ่นถ้าเป็นการ์ตูน/นิยายญี่ปุ่น>"} '
      + "ถ้าไม่รู้จักเรื่องนี้จริง ๆ ให้ตอบค่าว่างทั้งคู่ ห้ามเดามั่ว",
      [{ type: "text", text: thai }], 120, undefined, ctx,
    );
    return [String((out as { en?: string }).en ?? ""), String((out as { ja?: string }).ja ?? "")]
      .map((s) => s.trim()).filter((s) => s.length >= 2);
  } catch { return []; }
}

export const googleBooksKey = () => (process.env.GOOGLE_BOOKS_API_KEY ?? "").trim();

/** หาปกจาก Google Books · ไม่มีกุญแจ = throw ข้อความบอกวิธีตั้ง · ไม่เจอ = null */
export async function findGoogleCover(q: CoverQuery, ctx?: UseCtx): Promise<CoverHit | null> {
  const key = googleBooksKey();
  if (!key) throw new Error("ยังไม่ได้ตั้งกุญแจ Google Books (GOOGLE_BOOKS_API_KEY) — ดูวิธีตั้งใน docs/book-library-import.md");
  const volume = String(q.volume ?? "").trim();
  const isbn = String(q.isbn ?? "").replace(/[^0-9Xx]/g, "");
  const base = coverBaseName(q);
  let expected: string[] = [base, q.title].filter(Boolean);
  let hit: Volume | null = null;

  if (isbn.length >= 10) hit = pickMatch(await googleSearch(key, `isbn:${isbn}`), expected, "");
  const tryTitle = async (name: string): Promise<Volume | null> => {
    const queries = volume
      ? [`intitle:"${name}" ${volume}`, `intitle:"${name} ${volume}"`, `intitle:"${name}" intitle:"vol ${volume}"`]
      : [`intitle:"${name}"`];
    for (const qq of queries) {
      const m = pickMatch(await googleSearch(key, qq), expected, volume);
      if (m) return m;
    }
    return null;
  };
  if (!hit && base) hit = await tryTitle(base);
  if (!hit && THAI.test(base)) {
    const alts = await translateTitle(base, ctx);
    expected = [...expected, ...alts];
    for (const alt of alts) { hit = await tryTitle(alt); if (hit) break; }
  }
  const link = hit?.volumeInfo?.imageLinks?.thumbnail ?? hit?.volumeInfo?.imageLinks?.smallThumbnail;
  if (!hit || !link) return null;
  return { url: upgradeThumb(link), matched: String(hit.volumeInfo?.title ?? ""), source: "google" };
}

// ───────────────────────── ร้านหนังสือไทย (AI ค้นเว็บ · เสียเงิน)
/** ลิงก์ภายนอกที่ยอมให้เซิร์ฟเวอร์ไปดึง: https เท่านั้น · ห้ามชี้เครื่องภายใน (กันใช้เซิร์ฟเวอร์เราไปเจาะระบบภายใน) */
export function safeExternalUrl(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localhost")) return null;
  if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return null;   // IP ตรง ๆ (v4/v6) ไม่เอา
  return u;
}

export async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal, redirect: "follow" }); }
  finally { clearTimeout(t); }
}

export const meta = (html: string, prop: string): string => {
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  return (re1.exec(html)?.[1] ?? re2.exec(html)?.[1] ?? "").trim();
};
export const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** เปิดหน้าสินค้า → ชื่อหน้า + รูปหลัก (og:image) */
async function readProductPage(url: string): Promise<{ title: string; image: string } | null> {
  const u = safeExternalUrl(url);
  if (!u) return null;
  try {
    const res = await fetchWithTimeout(u.toString(), 8000, { headers: { "User-Agent": "Mozilla/5.0 (book-library cover lookup)", Accept: "text/html" } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
    const html = (await res.text()).slice(0, MAX_HTML);
    const title = decode(meta(html, "og:title") || (/<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1] ?? ""));
    const img = decode(meta(html, "og:image") || meta(html, "twitter:image"));
    if (!title || !img) return null;
    const abs = new URL(img, u).toString();
    return safeExternalUrl(abs) ? { title, image: abs } : null;
  } catch { return null; }
}

/**
 * หาปกฉบับไทยจากร้านหนังสือออนไลน์ — AI ค้นเว็บหาหน้าสินค้า → เปิดหน้าเอง → ตรวจชื่อ+เลขเล่ม → ใช้ og:image
 * (ไม่เชื่อลิงก์รูปที่ AI บอกตรง ๆ — ต้องมาจากหน้าที่ชื่อตรงเท่านั้น)
 */
export async function findShopCover(q: CoverQuery, ctx?: UseCtx): Promise<CoverHit | null> {
  const base = coverBaseName(q);
  const volume = String(q.volume ?? "").trim();
  if (!base) return null;
  const want = volume ? `${base} เล่ม ${volume}` : (q.title || base);
  const { text, citations } = await aiWebSearch("ai.book_cover_web",
    "คุณช่วยหาหน้าสินค้าหนังสือฉบับภาษาไทยในร้านหนังสือออนไลน์ของไทย ตอบ JSON เท่านั้น",
    [
      `หาหน้าสินค้าของหนังสือ "${want}" (ฉบับภาษาไทย) ในร้านหนังสือออนไลน์ไทย เช่น naiin.com, yaakz.com (มังงะ), se-ed.com, b2s.co.th, เว็บสำนักพิมพ์`,
      volume ? `ต้องเป็นเล่ม ${volume} เท่านั้น ไม่ใช่เล่มอื่นหรือบ็อกซ์เซ็ต` : "",
      'ตอบ {"urls":["ลิงก์หน้าสินค้า (ไม่ใช่หน้าค้นหา) เรียงจากตรงที่สุด สูงสุด 3 ลิงก์"]} · หาไม่เจอตอบ {"urls":[]} ห้ามแต่งลิงก์',
    ].filter(Boolean).join("\n"),
    400, undefined, ctx,
  );
  let urls: string[] = [];
  try {
    const m = /\{[\s\S]*\}/.exec(text);
    const j = m ? JSON.parse(m[0]) as { urls?: unknown } : {};
    if (Array.isArray(j.urls)) urls = j.urls.map((x) => String(x));
  } catch { /* ใช้ลิงก์อ้างอิงแทน */ }
  const cand = [...new Set([...urls, ...citations.map((c) => c.url)])].filter((u) => safeExternalUrl(u)).slice(0, 5);
  const expected = [base, q.title].filter(Boolean);
  for (const url of cand) {
    const page = await readProductPage(url);
    if (page && coverTitleAccepts(page.title, expected, volume)) return { url: page.image, matched: page.title, source: "shop" };
  }
  return null;
}

/**
 * ลิงก์ที่ผู้ใช้วางเอง (ป๊อป "เติมปกเอง") → รูปปก
 * - ลิงก์รูปตรง ๆ (ลากรูปจากเว็บร้านมาวาง) → ใช้ลิงก์นั้น · ไม่มีชื่อหน้าให้ตรวจ
 * - ลิงก์หน้าสินค้า → og:image + ชื่อหน้า (ผู้เรียกเอาไปเทียบชื่อเล่ม — ไม่ตรงยังใช้ได้ แต่ต้องเตือน)
 * อ่านไม่ได้ / ไม่ใช่ https ภายนอก = null
 */
export async function readCoverLink(url: string): Promise<{ image: string; pageTitle: string | null } | null> {
  const u = safeExternalUrl(url);
  if (!u) return null;
  try {
    const res = await fetchWithTimeout(u.toString(), 8000, { headers: { "User-Agent": "Mozilla/5.0 (book-library cover lookup)", Accept: "text/html,image/*" } });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (OK_TYPES.has(ct)) {
      // อ่านทิ้งให้จบ (ไม่ตัดกลางทาง — บน Vercel การยกเลิกกลางคันเคยทำให้ค้าง)
      await res.arrayBuffer();
      return { image: res.url || u.toString(), pageTitle: null };
    }
    if (!ct.includes("html")) return null;
    const html = (await res.text()).slice(0, MAX_HTML);
    const title = decode(meta(html, "og:title") || (/<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1] ?? "")).trim();
    const img = decode(meta(html, "og:image") || meta(html, "twitter:image"));
    if (!img) return null;
    const abs = new URL(img, res.url || u).toString();
    return safeExternalUrl(abs) ? { image: abs, pageTitle: title || null } : null;
  } catch { return null; }
}

// ───────────────────────── ดึงรูป + เก็บลง R2
/** ดึงรูปปกจากลิงก์ (ตรวจชนิด/ขนาด) · ใช้ไม่ได้ = null */
export async function fetchCoverImage(url: string): Promise<CoverImage | null> {
  const u = safeExternalUrl(url);
  if (!u) return null;
  try {
    const res = await fetchWithTimeout(u.toString(), 10000, { headers: { "User-Agent": "Mozilla/5.0 (book-library cover lookup)" } });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!OK_TYPES.has(contentType)) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 500 || buf.byteLength > MAX_BYTES) return null;
    return { buf, contentType, ext: extOf(contentType) };
  } catch { return null; }
}

const extOf = (ct: string) => (ct === "image/png" ? "png" : ct === "image/webp" ? "webp" : ct === "image/gif" ? "gif" : "jpg");

/** รูปที่หน้าจอตัดมาเอง (data:image/jpeg;base64,...) → รูป · ใช้ไม่ได้ = null */
export function decodeCoverDataUrl(dataUrl: string): CoverImage | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!m) return null;
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.byteLength < 500 || bytes.byteLength > MAX_BYTES) return null;
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return { buf, contentType: m[1], ext: extOf(m[1]) };
}

/** เก็บรูปลง R2 (book-covers/<id>/<เวลา>) — คืน key · ไม่แตะตาราง (ผู้เรียกอัปเดตเอง พร้อม audit) */
export async function putCover(id: string, img: CoverImage): Promise<string> {
  const key = `book-covers/${id}/${Date.now()}.${img.ext}`;
  await r2PutObject(key, img.buf, img.contentType);
  return key;
}

/** เล่มในคลัง → คำค้นปก */
export async function coverQueryOf(admin: SupabaseClient, id: string): Promise<CoverQuery | null> {
  const { data } = await admin.from("book_library").select("title, series, volume, isbn").eq("id", id).maybeSingle();
  if (!data) return null;
  const r = data as { title?: string; series?: string; volume?: string; isbn?: string };
  return { title: String(r.title ?? ""), series: String(r.series ?? ""), volume: String(r.volume ?? ""), isbn: String(r.isbn ?? "") };
}
