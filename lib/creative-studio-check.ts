// ============================================================
// 🎨 Creative Studio รอบ 6 — ตรวจก่อนส่งออก (กติกาบริสุทธิ์ ใช้ทั้งหน้าและเทสต์)
//   เจ้าของเลือก 2026-12-04 ข้อ 1–2: ตรวจ 5 ข้อ + ปุ่ม "แก้ให้" (ย้อนได้)
//   1 โลโก้แบรนด์ · 2 ฟอนต์นอกทะเบียน/ยังไม่ระบุสิทธิ์ · 3 ฟอนต์ห้ามใช้ขาย · 4 ราคาเก่า · 5 ข้อความตัวอย่างค้าง
//   ระดับ: block = ต้องแก้ก่อน (ส่งออก/ส่งตรวจไม่ได้) · warn = กดข้ามได้ (ใส่เหตุผล → audit) · ok = ผ่าน
//   ตรวจตอนกด PNG/JPG · Photoshop · ส่งตรวจ (draft-board guardChecks) + แถบผลตรวจสดเหนือผืนผ้าใบ
// ============================================================
import { newElId, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import { safeOf, studioSizeLabel, type StudioSize } from "@/lib/creative-studio";
import { ZONE_TYPES } from "@/lib/creative-studio-refs";
import { PLACEHOLDER_LABELS, unitSize } from "@/lib/creative-studio-drafts";
import { fontLicenseOf, type BrandFont } from "@/lib/creative-studio-type";
import { tr } from "@/lib/lang";

export type CheckLevel = "ok" | "warn" | "block";
export type CheckKey = "logo" | "font_unknown" | "font_blocked" | "price" | "sample";
/** ที่อยู่ของชิ้นที่มีปัญหา (กด "ไปที่ชิ้นนั้น") */
export type CheckSpot = { sizeKey: string; elId: string };
export type CheckFix =
  | { kind: "logo"; sizeKeys: string[] }
  | { kind: "price"; from: number; to: number }
  | { kind: "focus"; spot: CheckSpot };
export type CheckItem = { key: CheckKey; level: CheckLevel; label: string; detail?: string; fix?: CheckFix; fixLabel?: string; spots: CheckSpot[] };

export type CheckPrice = { code: string; list: number | null; fake: number | null };
export type CheckContext = {
  brandName: string | null;
  /** R2 key ของโลโก้แบรนด์ (brands.logo_url) · null = แบรนด์ยังไม่ตั้งโลโก้ */
  logoKey: string | null;
  /** ราคาปัจจุบันของ SKU ในสินค้าที่ผูกโปรเจกต์ · ว่าง = ไม่ได้ผูกสินค้า (ข้ามข้อราคา) */
  prices: CheckPrice[];
  fonts: Pick<BrandFont, "id" | "name" | "license">[];
};

export const CHECK_LABELS: Record<CheckKey, string> = {
  logo: "โลโก้แบรนด์", font_unknown: "ฟอนต์อยู่ในทะเบียน", font_blocked: "ฟอนต์ห้ามใช้ขาย", price: "ราคาตรงปัจจุบัน", sample: "ข้อความตัวอย่าง",
};

// ── ข้อความตัวอย่าง ──
const SAMPLE_TEXTS = new Set<string>([
  ...PLACEHOLDER_LABELS, ...ZONE_TYPES.map((z) => z.th),
  "พิมพ์ข้อความ", "ข้อความ", "ข้อความตัวอย่าง", "หัวข้อ", "ใส่ข้อความ", "Text", "Your text", "Headline", "Sample",
].map((s) => s.trim().toLowerCase()));
/** ข้อความนี้เป็นข้อความตัวอย่างที่ลืมเปลี่ยนไหม */
export function isSampleText(t: string): boolean {
  const s = t.trim().toLowerCase();
  return !!s && (SAMPLE_TEXTS.has(s) || /lorem ipsum|x{4,}|ตัวอย่างข้อความ/i.test(s));
}

// ── ราคา ──
const PRICE_RE = /(?:฿|thb\s?)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s?(?:บาท|฿|\.-|thb)/gi;
/** ตัวเลขราคาในข้อความ (มี ฿ / บาท / .- / THB กำกับ) */
export function pricesIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(PRICE_RE)) {
    const n = Number(String(m[1] ?? m[2]).replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) out.push(n);
  }
  return out;
}
const fmt = (n: number) => `฿${n.toLocaleString("en-US")}`;
/** ราคาปัจจุบันที่ใกล้ที่สุด (ราคาขาย list ก่อน) */
function nearestPrice(n: number, prices: CheckPrice[]): number | null {
  const list = [...new Set(prices.map((p) => p.list).filter((v): v is number => !!v && v > 0))];
  if (!list.length) return null;
  return list.reduce((best, v) => (Math.abs(v - n) < Math.abs(best - n) ? v : best), list[0]);
}

// ── โลโก้ ──
const keyOfSrc = (src?: string) => (src?.startsWith("r2:") ? src.slice(3) : src ?? "");
/** ชิ้นนี้เป็นโลโก้แบรนด์ไหม — ไฟล์โลโก้แบรนด์ หรือไฟล์ในคลังที่ชื่อมีคำว่า logo/โลโก้ (เช่น โลโก้สีขาว) */
export function isLogoEl(e: CardEl, logoKey: string | null): boolean {
  if (e.kind !== "image" || e.hidden) return false;
  const k = keyOfSrc(e.src), v = e.vec ?? "";
  if (logoKey && (k === logoKey || v === logoKey)) return true;
  return /logo|โลโก้/i.test(k) || /logo|โลโก้/i.test(v);
}

/** ตรวจทุกขนาดของแบบร่าง → 5 ข้อเสมอ (เรียงตาม CHECK_LABELS) */
export function runChecks(docs: Record<string, CardDoc>, sizes: StudioSize[], ctx: CheckContext): CheckItem[] {
  const list = sizes.map((s) => ({ s, doc: docs[s.key] })).filter((x) => !!x.doc);
  const labelOf = (key: string) => ((s) => (s ? studioSizeLabel(s) : key))(sizes.find((x) => x.key === key));
  const items: CheckItem[] = [];

  // 1 โลโก้
  const noLogo = list.filter(({ doc }) => !doc.els.some((e) => isLogoEl(e, ctx.logoKey))).map(({ s }) => s.key);
  if (!noLogo.length) items.push({ key: "logo", level: "ok", label: tr(`มีโลโก้${ctx.brandName ? ` ${ctx.brandName}` : ""}ครบทุกขนาด`, `${ctx.brandName ? `${ctx.brandName} logo` : "Logo"} is in every size`), spots: [] });
  else if (!ctx.logoKey) items.push({ key: "logo", level: "warn", label: ctx.brandName ? tr(`แบรนด์ ${ctx.brandName} ยังไม่ได้ตั้งโลโก้ในระบบ`, `${ctx.brandName} has no logo in the system yet`) : tr("โปรเจกต์นี้ยังไม่ได้เลือกแบรนด์", "This project has no brand yet"), detail: tr("ตรวจโลโก้เองก่อนส่ง · ตั้งโลโก้แบรนด์ได้ที่หน้าแบรนด์", "Check the logo yourself before sending · Brand logos are set on the Brands page"), spots: [] });
  else items.push({
    key: "logo", level: "block", label: tr(`ไม่มีโลโก้แบรนด์${noLogo.length < list.length ? ` (${noLogo.map(labelOf).join(", ")})` : ""}`, `No brand logo${noLogo.length < list.length ? ` (${noLogo.map(labelOf).join(", ")})` : ""}`),
    detail: tr("ใช้โลโก้ไฟล์อื่นได้ ถ้าชื่อไฟล์มีคำว่า logo หรือ โลโก้", "Another logo file works too if its file name contains \"logo\""), fix: { kind: "logo", sizeKeys: noLogo }, fixLabel: tr("ใส่โลโก้", "Add logo"), spots: [],
  });

  // 2–3 ฟอนต์ (ฟอนต์ฟรีในระบบ = ในทะเบียน ใช้ขายได้ · ฟอนต์อัปโหลด = ตามทะเบียน · ลบ/ไม่รู้จัก = นอกทะเบียน)
  const fontName = (f: string) => (f.startsWith("upload:") ? ctx.fonts.find((b) => b.id === f.slice(7))?.name ?? tr("ฟอนต์ที่ถูกลบ", "Deleted font") : f);
  const unknown = new Map<string, CheckSpot[]>(), blocked = new Map<string, CheckSpot[]>();
  for (const { s, doc } of list) for (const e of doc.els) {
    if (e.kind !== "text" || e.hidden || !e.style?.font) continue;
    const lic = fontLicenseOf(e.style.font, ctx.fonts);
    const bucket = lic === "no_commercial" ? blocked : lic === "unknown" ? unknown : null;
    if (bucket) bucket.set(fontName(e.style.font), [...(bucket.get(fontName(e.style.font)) ?? []), { sizeKey: s.key, elId: e.id }]);
  }
  const fontItem = (key: "font_unknown" | "font_blocked", m: Map<string, CheckSpot[]>, level: CheckLevel, okLabel: string, bad: string, detail: string) => {
    const spots = [...m.values()].flat();
    items.push(m.size
      ? { key, level, label: `${bad}: ${[...m.keys()].join(", ")}`, detail, fix: { kind: "focus", spot: spots[0] }, fixLabel: tr("ไปที่ชิ้นนั้น", "Go to item"), spots }
      : { key, level: "ok", label: okLabel, spots: [] });
  };
  fontItem("font_unknown", unknown, "warn", tr("ฟอนต์ทุกตัวอยู่ในทะเบียน", "All fonts are in the register"), tr("ฟอนต์นอกทะเบียน/ยังไม่ระบุสิทธิ์", "Fonts not in the register / no rights set"), tr("ระบุสิทธิ์ฟอนต์ได้ที่แท็บตัวหนังสือ → ทะเบียนฟอนต์", "Set font rights in the Lettering tab → Font register"));
  fontItem("font_blocked", blocked, "block", tr("ไม่มีฟอนต์ \"ห้ามใช้ขาย\"", "No fonts marked \"Not for commercial use\""), tr("ฟอนต์ห้ามใช้ขาย", "Fonts not for commercial use"), tr("เปลี่ยนเป็นฟอนต์ที่ใช้ขายได้ก่อนส่งออก", "Change to a font cleared for commercial use before exporting"));

  // 4 ราคาเก่า
  const valid = new Set(ctx.prices.flatMap((p) => [p.list, p.fake]).filter((v): v is number => !!v && v > 0));
  if (!ctx.prices.length) items.push({ key: "price", level: "ok", label: tr("ไม่ได้ผูกสินค้า — ไม่ได้เทียบราคา", "No product linked — prices not compared"), spots: [] });
  else {
    const wrong = new Map<number, CheckSpot[]>();
    for (const { s, doc } of list) for (const e of doc.els) {
      if (e.kind !== "text" || e.hidden) continue;
      for (const n of pricesIn(e.text ?? "")) if (!valid.has(n)) wrong.set(n, [...(wrong.get(n) ?? []), { sizeKey: s.key, elId: e.id }]);
    }
    if (!wrong.size) items.push({ key: "price", level: "ok", label: tr("ราคาตรงราคาปัจจุบัน", "Prices match the current price"), spots: [] });
    else {
      const [n, spots] = [...wrong.entries()][0];
      const to = nearestPrice(n, ctx.prices);
      const codes = ctx.prices.filter((p) => p.list === to).map((p) => p.code).slice(0, 2).join(", ");
      items.push({
        key: "price", level: "warn",
        label: tr(`ราคา ${[...wrong.keys()].map(fmt).join(", ")} ไม่ตรงราคาปัจจุบัน${to ? ` ${fmt(to)}${codes ? ` (${codes})` : ""}` : ""}`, `Price ${[...wrong.keys()].map(fmt).join(", ")} does not match the current price${to ? ` ${fmt(to)}${codes ? ` (${codes})` : ""}` : ""}`),
        detail: tr("ถ้าเป็นราคาโปรที่ตั้งใจ กดข้ามแล้วใส่เหตุผลได้", "If this is a planned promo price, press Skip and give a reason"),
        ...(to ? { fix: { kind: "price" as const, from: n, to }, fixLabel: tr(`แก้เป็น ${fmt(to)}`, `Change to ${fmt(to)}`) } : { fix: { kind: "focus" as const, spot: spots[0] }, fixLabel: tr("ไปที่ชิ้นนั้น", "Go to item") }),
        spots: [...wrong.values()].flat(),
      });
    }
  }

  // 5 ข้อความตัวอย่างค้าง
  const sample: CheckSpot[] = [];
  const words = new Set<string>();
  for (const { s, doc } of list) for (const e of doc.els) {
    if (e.kind === "text" && !e.hidden && isSampleText(e.text ?? "")) { sample.push({ sizeKey: s.key, elId: e.id }); words.add((e.text ?? "").trim()); }
  }
  items.push(sample.length
    ? { key: "sample", level: "block", label: tr(`ข้อความตัวอย่างค้าง: "${[...words].slice(0, 3).join("\", \"")}"`, `Sample text left in: "${[...words].slice(0, 3).join("\", \"")}"`), detail: tr("เปลี่ยนข้อความ หรือลบชิ้นนั้น (กรอบวางรูป: วางรูปแล้วลบป้าย)", "Change the text or delete the item (photo frames: place the photo, then delete the label)"), fix: { kind: "focus", spot: sample[0] }, fixLabel: tr("ไปที่ชิ้นนั้น", "Go to item"), spots: sample }
    : { key: "sample", level: "ok", label: tr("ไม่มีข้อความตัวอย่างค้าง", "No sample text left in"), spots: [] });
  return items;
}

export const checkSummary = (items: CheckItem[]) => ({
  ok: items.filter((i) => i.level === "ok").length,
  warn: items.filter((i) => i.level === "warn"),
  block: items.filter((i) => i.level === "block"),
  total: items.length,
});

// ── แก้ให้ (ได้งานชุดใหม่ · ผู้เรียกเก็บของเดิมไว้ย้อน) ──

/** ใส่โลโก้ที่มุมขวาบนในเขตปลอดภัย กว้าง 18% ของด้านสั้น · ratio = กว้าง/สูงของไฟล์โลโก้ */
export function withLogo(doc: CardDoc, size: StudioSize, logoKey: string, ratio: number): CardDoc {
  const u = unitSize(size), safe = safeOf(size);
  const r = ratio > 0 && Number.isFinite(ratio) ? ratio : 1;
  const m = Math.min(u.w, u.h) * 0.05;
  let w = Math.min(u.w, u.h) * 0.18, h = w / r;
  if (h > u.h * 0.12) { h = u.h * 0.12; w = h * r; }
  const x = u.w - Math.max(m, safe.r * u.w) - w, y = Math.max(m, safe.t * u.h);
  const el: CardEl = { id: newElId(), kind: "image", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100, rot: 0, opacity: 1, src: `r2:${logoKey}`, fit: "contain" };
  return { ...doc, els: [...doc.els, el] };
}

/** เปลี่ยนราคา from → to ทุกข้อความทุกขนาด (คงรูปแบบ ฿ / บาท / .- เดิม) */
export function withPrice(docs: Record<string, CardDoc>, from: number, to: number): Record<string, CardDoc> {
  return withPriceMap(docs, new Map([[from, to]]));
}
/** เปลี่ยนหลายราคาพร้อมกัน (ไม่ไล่ทีละคู่ — กันราคาใหม่ชนราคาเก่าอีกตัว) */
export function withPriceMap(docs: Record<string, CardDoc>, map: Map<number, number>): Record<string, CardDoc> {
  const out: Record<string, CardDoc> = {};
  for (const [k, doc] of Object.entries(docs)) {
    out[k] = {
      ...doc, els: doc.els.map((e) => {
        if (e.kind !== "text" || !e.text) return e;
        const next = e.text.replace(PRICE_RE, (all, a?: string, b?: string) => {
          const raw = a ?? b ?? "";
          const to = map.get(Number(raw.replace(/,/g, "")));
          if (to === undefined) return all;
          const rep = raw.includes(",") ? to.toLocaleString("en-US") : String(to);
          return all.replace(raw, rep);
        });
        return next === e.text ? e : { ...e, text: next };
      }),
    };
  }
  return out;
}

