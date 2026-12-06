/**
 * 🔎 เติมข้อมูลชุดหนังสือแบบฟรี (ไม่ใช้ AI) — ส่วนที่ไม่ต้องต่อเน็ต (เทสต์ได้)
 *   ① หน้าสินค้าร้าน (นายอินทร์ ฯลฯ) → ข้อมูลฝังในหน้า (JSON-LD): ผู้แต่ง · สำนักพิมพ์ · ราคา · ISBN · ชื่ออังกฤษ (ในคำอธิบาย)
 *   ② AniList (ฐานข้อมูลมังงะ ฟรี ไม่ต้องสมัคร) ค้นด้วยชื่ออังกฤษ → จำนวนเล่ม · จบหรือยัง · หมวด · ผู้แต่ง
 *   หมวดแปลไทยด้วยตารางคำในตัว (ไม่ใช้ AI)
 * ฝั่งต่อเน็ต: lib/book-series-lookup-server.ts · ใช้ที่: ฟอร์มเพิ่มทั้งชุด · หน้าดูหนังสือ (เติมชุดเดิม) · ส่วนเสริม Chrome
 */

export type SeriesInfo = {
  title_en: string;
  author: string;
  category: string;
  publisher: string;
  price: number | null;
  /** ราคาที่ได้เป็นราคาอีบุ๊ก (เช็กก่อนใช้) */
  price_ebook: boolean;
  total_volumes: number | null;
  series_status: "" | "ongoing" | "ended";
};
export type SeriesField = keyof Omit<SeriesInfo, "price_ebook">;
/** ค่าที่ได้ + มาจากไหน (ไว้โชว์ใต้ช่อง) */
export type SeriesLookup = { info: SeriesInfo; from: Partial<Record<SeriesField, string>>; found: { shop: boolean; anilist: boolean }; page_title: string };

export const EMPTY_INFO: SeriesInfo = { title_en: "", author: "", category: "", publisher: "", price: null, price_ebook: false, total_volumes: null, series_status: "" };

const GENRE_TH: Record<string, string> = {
  Action: "แอ็กชัน", Adventure: "ผจญภัย", Comedy: "ตลก", Drama: "ดราม่า", Ecchi: "อีจิ", Fantasy: "แฟนตาซี",
  Horror: "สยองขวัญ", "Mahou Shoujo": "สาวน้อยเวทมนตร์", Mecha: "หุ่นยนต์", Music: "ดนตรี", Mystery: "สืบสวน",
  Psychological: "จิตวิทยา", Romance: "โรแมนซ์", "Sci-Fi": "ไซไฟ", "Slice of Life": "ชีวิตประจำวัน", Sports: "กีฬา",
  Supernatural: "เหนือธรรมชาติ", Thriller: "ระทึกขวัญ",
};
/** หมวดอังกฤษ → ไทย (ไม่รู้จัก = ตัดทิ้ง · สูงสุด 3) */
export function genresTh(genres: string[]): string {
  return [...new Set(genres.map((g) => GENRE_TH[g]).filter(Boolean))].slice(0, 3).join(", ");
}

const clean = (s: unknown, n = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const nameOf = (v: unknown): string => {
  if (Array.isArray(v)) return v.map(nameOf).filter(Boolean).join(", ");
  if (v && typeof v === "object") return clean((v as { name?: unknown }).name);
  return clean(v);
};

/** ข้อมูลฝังในหน้า (<script type="application/ld+json">) → ชิ้นที่เป็นสินค้า/หนังสือ */
export function readJsonLd(html: string): { name: string; author: string; publisher: string; price: number | null; isbn: string; category: string } | null {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let j: unknown;
    try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const list = (Array.isArray(j) ? j : (j as { "@graph"?: unknown[] })?.["@graph"] ?? [j]) as Record<string, unknown>[];
    for (const o of list) {
      const t = String(o?.["@type"] ?? "");
      if (!/Product|Book/i.test(t)) continue;
      const offers = (Array.isArray(o.offers) ? o.offers[0] : o.offers) as Record<string, unknown> | undefined;
      const rawPrice = offers?.price ?? o.price;
      const price = rawPrice == null || rawPrice === "" ? null : Number(String(rawPrice).replace(/[^\d.]/g, ""));
      return {
        name: clean(o.name), author: nameOf(o.author), publisher: nameOf(o.publisher ?? o.brand),
        price: price != null && Number.isFinite(price) && price > 0 ? price : null,
        isbn: clean(o.isbn ?? o.gtin13 ?? o.sku, 20), category: clean(o.category),
      };
    }
  }
  return null;
}

const NOT_TITLE = /^(e-?books?|e-?book|ebook|pdf|epub|vol\.?|isbn|new|set|box ?set)$/i;
/**
 * ชื่ออังกฤษจากคำอธิบายหน้าสินค้า ("… การ์ตูน My Wife Is Wagatsuma-san เล่ม 6 …") — เอาข้อความอังกฤษช่วงยาวสุด
 * ที่ไม่ใช่ชื่อผู้แต่ง/คำทั่วไป · ไม่เจอ = ""
 */
export function englishTitleFrom(text: string, exclude: string[] = []): string {
  const ex = exclude.map((e) => e.toLowerCase().trim()).filter(Boolean);
  const runs = (text.match(/[A-Za-z][A-Za-z0-9'’:!?&.,\- ]*[A-Za-z0-9!?]/g) ?? [])
    .map((r) => r.replace(/\s*(vol\.?|volume)\s*\d*$/i, "").trim())
    .filter((r) => r.split(/\s+/).length >= 2 && !NOT_TITLE.test(r) && !ex.some((e) => r.toLowerCase() === e || e.includes(r.toLowerCase())));
  return runs.sort((a, b) => b.length - a.length)[0] ?? "";
}

/** รวมผลสองแหล่ง — ร้านไทยก่อนสำหรับผู้แต่ง/ราคา/สำนักพิมพ์ · AniList สำหรับจำนวนเล่ม/สถานะ/หมวด · ชื่ออังกฤษเอา AniList (สะกดทางการ) ถ้ามี */
export function mergeSeriesInfo(
  shop: { title_en?: string; author?: string; publisher?: string; price?: number | null; ebook?: boolean } | null,
  ani: { title_en?: string; author?: string; genres?: string[]; volumes?: number | null; status?: string } | null,
): { info: SeriesInfo; from: SeriesLookup["from"] } {
  const info: SeriesInfo = { ...EMPTY_INFO };
  const from: SeriesLookup["from"] = {};
  const set = <K extends SeriesField>(k: K, v: SeriesInfo[K] | undefined | null, src: string) => {
    if (v == null || v === "" || (info[k] != null && info[k] !== "" )) return;
    (info as Record<string, unknown>)[k] = v; from[k] = src;
  };
  set("title_en", ani?.title_en, "AniList");
  set("title_en", shop?.title_en, "ร้าน");
  set("author", shop?.author, "ร้าน");
  set("author", ani?.author, "AniList");
  set("publisher", shop?.publisher, "ร้าน");
  set("price", shop?.price ?? null, "ร้าน");
  info.price_ebook = !!(shop?.ebook && info.price != null);
  set("total_volumes", ani?.volumes ?? null, "AniList");
  const st = ani?.status === "FINISHED" ? "ended" : ani?.status === "RELEASING" || ani?.status === "HIATUS" ? "ongoing" : "";
  set("series_status", st as SeriesInfo["series_status"], "AniList");
  set("category", genresTh(ani?.genres ?? []), "AniList");
  return { info, from };
}
