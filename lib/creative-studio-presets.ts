/**
 * 🎨 Creative Studio รอบ 7 — แม่แบบจากงานที่อนุมัติแล้ว (ใช้ซ้ำโดยไม่ใช้ AI)
 *   - ป้ายแม่แบบ: มาจากงานไหน · อนุมัติแล้วไหม · ใช้ไปกี่ครั้ง (นับแบบร่างที่ parent_id = แม่แบบ) · ไม่มีตารางใหม่
 *   - กรองตามสัดส่วน (1:1 · 9:16 · 4:5 …) · เรียง ใช้บ่อย / ล่าสุด / ชื่อ
 *   - fillFromProject: เปลี่ยน ชื่อ/รหัสสินค้า · ราคา · รูปสินค้า · โลโก้ ของงานต้นทาง → ของโปรเจกต์ใหม่ (เทียบค่าตรง ๆ ไม่เดา ไม่เรียก AI)
 * ฝั่งเซิร์ฟเวอร์ = lib/creative-studio-presets-server.ts · เทสต์ lib/__tests__/creative-studio-presets.test.ts
 */
import { newElId, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import type { StudioSize } from "@/lib/creative-studio";
import { PLACEHOLDER_LABELS, type StudioDraft } from "@/lib/creative-studio-drafts";
import { isLogoEl, pricesIn, withPriceMap, type CheckPrice } from "@/lib/creative-studio-check";
import { tr } from "@/lib/lang";

/** ของที่เติมได้ของโปรเจกต์หนึ่ง (ต้นทางของแม่แบบ หรือโปรเจกต์ที่กำลังทำ) */
export type FillData = {
  products: { code: string; name: string; image_key: string | null }[];
  prices: CheckPrice[];
  logoKey: string | null;
};
export type TemplateMeta = {
  uses: number;
  last_used_at: string | null;
  source: null | {
    draft_id: string; draft_name: string; approved: boolean;
    project_id: string | null; project_name: string | null;
    fill: FillData;
  };
};

// ── ป้าย / กรอง / เรียง ──
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** สัดส่วนอ่านง่าย 1080×1920 → "9:16" · สัดส่วนแปลก ๆ → ทศนิยม 1 ตำแหน่ง เช่น "3.2:1" */
export function ratioLabel(s: Pick<StudioSize, "w" | "h">): string {
  const g = gcd(s.w, s.h) || 1, a = s.w / g, b = s.h / g;
  if (a <= 32 && b <= 32) return `${a}:${b}`;
  return s.w >= s.h ? `${Math.round((s.w / s.h) * 10) / 10}:1` : `1:${Math.round((s.h / s.w) * 10) / 10}`;
}
/** ตัวกรองสัดส่วนจากแม่แบบที่มี (เรียงตามจำนวนแม่แบบ) */
export function ratioOptions(list: Pick<StudioDraft, "sizes">[]): string[] {
  const n = new Map<string, number>();
  for (const t of list) for (const r of new Set(t.sizes.map(ratioLabel))) n.set(r, (n.get(r) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r);
}
export type TemplateSort = "uses" | "recent" | "name";
export const TEMPLATE_SORTS: { key: TemplateSort; th: string; en: string }[] = [
  { key: "uses", th: "ใช้บ่อยสุด", en: "Most used" }, { key: "recent", th: "ล่าสุด", en: "Recent" }, { key: "name", th: "ชื่อ", en: "Name" },
];
export function sortTemplates<T extends Pick<StudioDraft, "id" | "name" | "updated_at" | "sizes">>(list: T[], meta: Record<string, TemplateMeta>, by: TemplateSort, ratio: string | null): T[] {
  const rows = ratio ? list.filter((t) => t.sizes.some((s) => ratioLabel(s) === ratio)) : [...list];
  const recent = (t: T) => meta[t.id]?.last_used_at ?? t.updated_at;
  return rows.sort((a, b) =>
    by === "name" ? a.name.localeCompare(b.name, "th")
      : by === "recent" ? recent(b).localeCompare(recent(a))
        : (meta[b.id]?.uses ?? 0) - (meta[a.id]?.uses ?? 0) || recent(b).localeCompare(recent(a)));
}

// ── เติมของโปรเจกต์ (ไม่ใช้ AI) ──
const keyOf = (src?: string) => (src?.startsWith("r2:") ? src.slice(3) : src ?? "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const uniq = (xs: (number | null)[]) => [...new Set(xs.filter((v): v is number => !!v && v > 0))].sort((a, b) => a - b);

/** คู่เปลี่ยนราคา: ราคาขาย ↔ ราคาขาย · ราคาก่อนลด ↔ ราคาก่อนลด (เรียงน้อย→มาก จับคู่ตามลำดับ) · ราคาในงานที่ไม่ตรงอะไรเลย = ไม่แตะ */
function priceMap(docs: Record<string, CardDoc>, from: FillData | null, to: FillData): Map<number, number> {
  const map = new Map<number, number>();
  const toList = uniq(to.prices.map((p) => p.list)), toFake = uniq(to.prices.map((p) => p.fake));
  if (!toList.length) return map;
  const inDoc = uniq(Object.values(docs).flatMap((d) => d.els.flatMap((e) => (e.kind === "text" && e.text ? pricesIn(e.text) : []))));
  if (!inDoc.length) return map;
  const pair = (olds: number[], news: number[]) => olds.forEach((o, i) => { if (inDoc.includes(o) && !map.has(o)) map.set(o, news[Math.min(i, news.length - 1)]); });
  if (from) {
    pair(uniq(from.prices.map((p) => p.list)), toList);
    if (toFake.length) pair(uniq(from.prices.map((p) => p.fake)), toFake);
  } else if (inDoc.length === 1) map.set(inDoc[0], toList[0]);   // ไม่รู้ต้นทาง: ราคาเดียวในงาน = ราคาขายตัวแรก
  else if (inDoc.length === 2 && toFake.length) { map.set(inDoc[0], toList[0]); map.set(inDoc[1], toFake[toFake.length - 1]); }   // 2 ราคา = ขาย + ก่อนลด
  for (const [o, n] of map) if (o === n) map.delete(o);
  return map;
}

export type FillResult = { docs: Record<string, CardDoc>; changes: string[] };

/**
 * แม่แบบ → ของโปรเจกต์นี้ · from = ของงานต้นทางแม่แบบ (null = ไม่รู้ เติมเท่าที่แน่ใจ)
 * ชื่อ/รหัส = แทนคำที่ตรงชื่อ/รหัสสินค้าต้นทาง · รูปสินค้า = รูปที่เป็นรูปปกสินค้าต้นทาง หรือกรอบ "วางรูปสินค้า"
 * โลโก้ = รูปโลโก้ (ไฟล์โลโก้แบรนด์ต้นทาง/ชื่อมี logo) → โลโก้แบรนด์ใหม่ · ราคา = priceMap
 */
export function fillFromProject(docs: Record<string, CardDoc>, sizes: Pick<StudioSize, "key">[], from: FillData | null, to: FillData): FillResult {
  const changes = new Set<string>();
  const main = to.products[0] ?? null;
  const cover = to.products.find((p) => p.image_key)?.image_key ?? null;
  // คำที่จะแทน: ชื่อยาวก่อน (กันแทนรหัสที่อยู่ในชื่อซ้อน)
  const swaps: [RegExp, string, string][] = [];
  if (from && main) {
    from.products.forEach((p, i) => {
      const n = to.products[Math.min(i, to.products.length - 1)];
      if (p.name && n.name && p.name !== n.name) swaps.push([new RegExp(escapeRe(p.name), "g"), n.name, tr("ชื่อสินค้า", "product name")]);
      if (p.code && n.code && p.code !== n.code) swaps.push([new RegExp(`(?<![\\w-])${escapeRe(p.code)}(?![\\w-])`, "g"), n.code, tr("รหัสสินค้า", "product code")]);
    });
    swaps.sort((a, b) => b[0].source.length - a[0].source.length);
  }
  const fromCovers = new Set((from?.products ?? []).map((p) => p.image_key).filter((k): k is string => !!k));
  const out: Record<string, CardDoc> = {};
  for (const s of sizes) {
    const doc = docs[s.key]; if (!doc) continue;
    const els: CardEl[] = [];
    // กรอบ "วางรูปสินค้า" = สี่เหลี่ยมจาง + ป้ายข้อความทับตำแหน่งเดียวกัน → แทนด้วยรูปจริงชิ้นเดียว
    const placeholderBoxes = cover ? doc.els.filter((e) => e.kind === "text" && (e.text ?? "").trim() === "วางรูปสินค้า") : [];
    const sameBox = (a: CardEl, b: CardEl) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
    for (const e of doc.els) {
      if (cover && placeholderBoxes.some((p) => p === e)) {
        els.push({ id: newElId(), kind: "image", x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rot, opacity: 1, src: `r2:${cover}`, fit: "cover" });
        changes.add(tr("รูปสินค้า", "product photo")); continue;
      }
      if (cover && e.kind === "shape" && placeholderBoxes.some((p) => sameBox(p, e))) continue;
      if (e.kind === "image") {
        if (to.logoKey && isLogoEl(e, from?.logoKey ?? null) && keyOf(e.src) !== to.logoKey && !e.vec) { els.push({ ...e, src: `r2:${to.logoKey}` }); changes.add("โลโก้"); continue; }
        if (cover && fromCovers.has(keyOf(e.src)) && keyOf(e.src) !== cover) { els.push({ ...e, src: `r2:${cover}` }); changes.add(tr("รูปสินค้า", "product photo")); continue; }
      }
      if (e.kind === "text" && e.text && swaps.length && !PLACEHOLDER_LABELS.has(e.text.trim())) {
        let t = e.text;
        for (const [re, rep, what] of swaps) { const n = t.replace(re, rep); if (n !== t) { t = n; changes.add(what); } }
        if (t !== e.text) { els.push({ ...e, text: t }); continue; }
      }
      els.push(e);
    }
    out[s.key] = { ...doc, els };
  }
  const pm = priceMap(out, from, to);
  const done = pm.size ? withPriceMap(out, pm) : out;
  if (pm.size) changes.add(tr("ราคา", "price"));
  return { docs: done, changes: [...changes] };
}

/** สรุปสั้น ๆ ไว้โชว์ในแจ้งผล */
export const fillSummary = (changes: string[]) => (changes.length ? tr(`เติม ${changes.join(" · ")} ของโปรเจกต์นี้ให้แล้ว`, `Filled in this project's ${changes.join(" · ")}`) : "");
