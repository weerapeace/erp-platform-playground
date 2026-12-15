/**
 * 🏪✨ AI การตลาดของตัวแต่งหน้าร้าน — กติกาบริสุทธิ์ (เทสต์ได้ · ไม่ยิง AI เอง)
 * - scoreStorefrontCandidates: ให้คะแนนสินค้า 0-100 จากตัวเลขจริง (ขาย 30/14 วัน · ยอดบนร้าน · ป้ายสถานะการตลาด) — คะแนนคิดในโค้ด ไม่ให้ AI เดา
 * - parseStorefrontAiPlan: ตรวจคำตอบ AI — ชนิดบล็อกต้องมีในตาราง lib/storefront-blocks · รหัสสินค้าต้องอยู่ในรายการที่ส่งไป (ตัดของแต่งขึ้นทิ้ง)
 * - aiPlanToBlocks: แปลงร่างที่ผู้ใช้ติ๊กเป็นบล็อกจริง (ยังไม่บันทึก — ผู้ใช้ตรวจ/ย้อนกลับ Ctrl+Z ได้)
 * route: app/api/ai/storefront-plan · แผง: components/storefront-designer/ai-panel.tsx
 */
import { STOREFRONT_BLOCKS, blockDef, newBlock, type StorefrontBlock, type StorefrontProduct } from "@/lib/storefront-blocks";

export type StorefrontRole = "hero" | "new" | "bestseller" | "clearance" | "other";
export type StorefrontCandidate = {
  parent_sku_id: string; code: string; name: string; image_key: string | null;
  label: string | null; sold_30d: number; sold_14d: number; stock_shop: number | null; days_cover: number | null;
};
export type ScoredCandidate = StorefrontCandidate & { score: number; role: StorefrontRole; facts_th: string[]; facts_en: string[] };

/** ป้ายสถานะที่ไม่ควรขึ้นหน้าร้าน (หมด · ของแถม · ไม่ได้ขาย) */
const EXCLUDE = /out\s*of\s*stock|free|ของแถม|ไม่ใช่สินค้าสำหรับขาย/i;
export const roleOfLabel = (label: string | null): StorefrontRole | null =>
  !label ? null : /hero/i.test(label) ? "hero" : /new\s*in/i.test(label) ? "new" : /clearance|รอหมด/i.test(label) ? "clearance" : null;

export function scoreStorefrontCandidates(rows: StorefrontCandidate[]): ScoredCandidate[] {
  const ok = rows.filter((r) => r.code && !(r.label && EXCLUDE.test(r.label)));
  const maxSold = Math.max(1, ...ok.map((r) => r.sold_30d));
  return ok.map((r) => {
    const th: string[] = [], en: string[] = [];
    let s = 50 * (Math.log1p(Math.max(0, r.sold_30d)) / Math.log1p(maxSold));   // ยอดขาย 30 วัน (เทียบตัวขายดีสุดของแบรนด์)
    if (r.sold_30d > 0) {
      th.push(`ขาย 30 วัน ${r.sold_30d} ชิ้น`); en.push(`${r.sold_30d} sold in 30 days`);
      const pace = (r.sold_14d / 14) / (r.sold_30d / 30);          // > 1 = ช่วงหลังขายเร็วขึ้น
      if (pace >= 1.2) { s += 15; th.push("ช่วงนี้ขายเร็วขึ้น"); en.push("selling faster lately"); }
      else if (pace >= 0.9) s += 8;
    }
    const lr = roleOfLabel(r.label);
    if (lr === "hero") { s += 20; th.push("ป้าย Hero"); en.push("Hero label"); }
    if (lr === "new") { s += 20; th.push("สินค้าใหม่"); en.push("New in"); }
    if (r.stock_shop != null) {
      if (r.stock_shop <= 0) { s -= 30; th.push("ของบนร้านหมด"); en.push("out of stock on shops"); }
      else if (r.days_cover != null && r.days_cover <= 14) { s -= 15; th.push(`ของพอขายอีก ~${Math.round(r.days_cover)} วัน`); en.push(`~${Math.round(r.days_cover)} days of stock left`); }
      else { s += 10; th.push(`มีของบนร้าน ${r.stock_shop}`); en.push(`${r.stock_shop} in stock`); }
    }
    const slow = r.stock_shop != null && r.stock_shop >= 50 && (r.days_cover == null || r.days_cover >= 120);
    if (slow) { th.push("ของค้างเยอะ ควรระบาย"); en.push("high stock, slow seller"); }
    const role: StorefrontRole = lr ?? (r.sold_30d >= 30 ? "bestseller" : slow ? "clearance" : "other");
    return { ...r, score: Math.max(0, Math.min(100, Math.round(s))), role, facts_th: th, facts_en: en };
  }).sort((a, b) => b.score - a.score || b.sold_30d - a.sold_30d);
}

/** ตัดรายการส่ง AI: คะแนนสูงสุด + ของควรระบาย (กันได้แต่ตัวขายดีอย่างเดียว) */
export function pickForAi(scored: ScoredCandidate[], top = 30, clearance = 8): ScoredCandidate[] {
  const head = scored.slice(0, top);
  const seen = new Set(head.map((r) => r.parent_sku_id));
  const extra = scored.filter((r) => r.role === "clearance" && !seen.has(r.parent_sku_id)).slice(0, clearance);
  return [...head, ...extra];
}

// ── คำตอบ AI ──
export type AiPick = { code: string; role: StorefrontRole; reason_th: string; reason_en: string };
export type AiLayoutBlock = { kind: string; title_th: string; title_en: string; text_th: string; text_en: string; product_codes: string[]; why_th: string; why_en: string };
export type StorefrontAiPlan = { summary_th: string; summary_en: string; picks: AiPick[]; layout: AiLayoutBlock[] };

const s = (v: unknown, n = 300) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const ROLES: StorefrontRole[] = ["hero", "new", "bestseller", "clearance", "other"];

/** รายชื่อบล็อกที่ให้ AI เลือก (บรรทัดละบล็อก) */
export function blockCatalogLines(): string[] {
  return STOREFRONT_BLOCKS.map((b) => {
    const shops = (["shopee", "lazada", "tiktok"] as const).filter((p) => b.platforms[p]).join("/");
    const needs = [b.needs.images && `รูป${b.needs.images === "multi" ? "หลายรูป" : ""}`, b.needs.products && "สินค้า", b.needs.text && "ข้อความ", b.needs.video && "วิดีโอ"].filter(Boolean).join("+");
    return `- ${b.kind}: ${b.th} (${shops}${needs ? ` · ใช้ ${needs}` : ""}${b.smart ? " · ร้านเลือกสินค้าให้เอง" : ""})`;
  });
}

export function parseStorefrontAiPlan(out: Record<string, unknown>, allowedCodes: Iterable<string>): StorefrontAiPlan {
  const codes = new Map([...allowedCodes].map((c) => [c.toLowerCase(), c]));
  const fixCode = (v: unknown) => codes.get(s(v, 80).toLowerCase()) ?? null;
  const seen = new Set<string>();
  const picks: AiPick[] = (Array.isArray(out.picks) ? out.picks : []).slice(0, 20).flatMap((p) => {
    const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    const code = fixCode(o.code);
    if (!code || seen.has(code)) return [];
    seen.add(code);
    const role = ROLES.includes(o.role as StorefrontRole) ? (o.role as StorefrontRole) : "other";
    return [{ code, role, reason_th: s(o.reason_th), reason_en: s(o.reason_en) }];
  });
  const layout: AiLayoutBlock[] = (Array.isArray(out.layout) ? out.layout : []).slice(0, 15).flatMap((b) => {
    const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
    const kind = s(o.kind, 40);
    const def = blockDef(kind);
    if (!def) return [];
    const pc = (Array.isArray(o.product_codes) ? o.product_codes : []).map(fixCode).filter((c): c is string => !!c);
    return [{
      kind, title_th: s(o.title_th, 120), title_en: s(o.title_en, 120), text_th: def.needs.text ? s(o.text_th, 500) : "", text_en: def.needs.text ? s(o.text_en, 500) : "",
      product_codes: def.needs.products || def.smart ? [...new Set(pc)].slice(0, 12) : [], why_th: s(o.why_th), why_en: s(o.why_en),
    }];
  });
  return { summary_th: s(out.summary_th, 600), summary_en: s(out.summary_en, 600), picks, layout };
}

/** ร่างที่ติ๊ก → บล็อกจริง (รูปบล็อกสินค้า = รูปปกจาก ERP ผ่าน products[].image_key) */
export function aiPlanToBlocks(layout: AiLayoutBlock[], products: Map<string, StorefrontProduct>): StorefrontBlock[] {
  return layout.map((l) => ({
    ...newBlock(l.kind),
    title: l.title_th || undefined, title_en: l.title_en || undefined,
    text: l.text_th || undefined, text_en: l.text_en || undefined,
    products: l.product_codes.map((c) => products.get(c)).filter((p): p is StorefrontProduct => !!p),
  }));
}
