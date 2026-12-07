/**
 * ร่างสูตรด้วย AI — ส่วนที่อ่านฐานข้อมูล (ค้นวัตถุดิบในคลัง · คำเรียกช่างที่อนุมัติ · สูตรฐาน)
 *   ใช้โดย /api/bom/ai-draft และเครื่องมือ MCP bom_draft — อ่านอย่างเดียว ไม่เขียนอะไร
 *   ค้นวัตถุดิบ: ตาราง skus_v2 แถวที่เปิดใช้ (ตัวเดียวกับ ComponentPicker/ /api/bom/components) · หน้าตาข้อมูล = mapBomComponentRow
 *   ⚠️ ไม่มีการเดารหัส: ตัวเลือกทุกตัวมาจากคลังจริง · หาไม่เจอ = ว่าง (หน้าจอให้เก็บเป็น "พิมพ์ชื่อเอง")
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { BOM_COMPONENT_SELECT, mapBomComponentRow } from "@/lib/bom-component-row";
import { loadSkuStock } from "@/lib/sku-stock";
import { BOM_ALIAS_KIND, matchAlias, normAlias, parseAliasNote, type BomAliasNote, type DraftOp } from "@/lib/bom-ai-draft";
import type { BomComponent } from "@/app/api/bom/components/route";

type Admin = SupabaseClient;

/** ตัวเลือกวัตถุดิบที่ส่งให้หน้าจอ — ราคา/สต็อก ส่งเฉพาะคนมีสิทธิ์ดูต้นทุน (เจ้าของเลือกข้อ 6) */
export type DraftCandidate = Omit<BomComponent, "standard_price"> & {
  standard_price?: number | null;
  stock?: number | null;
  /** มาจากคำเรียกช่างที่อนุมัติแล้ว */
  via_alias?: string | null;
};
export type DraftAlias = { id: string; name: string; note: BomAliasNote };

const clean = (t: string) => t.replace(/[%_()*,]/g, "").trim();

/** คำเรียกช่างที่อนุมัติแล้วทั้งหมด (ไม่เยอะ — โหลดครั้งเดียวต่อคำขอ) */
export async function loadApprovedAliases(admin: Admin): Promise<DraftAlias[]> {
  const { data } = await admin.from("free_text_names").select("id, name, note").eq("kind", BOM_ALIAS_KIND).eq("is_active", true).limit(2000);
  return ((data ?? []) as { id: string; name: string; note: string | null }[])
    .map((r) => ({ id: r.id, name: r.name, note: parseAliasNote(r.note) }))
    .filter((r): r is DraftAlias => !!r.note && r.note.status === "approved");
}

/**
 * ค้นวัตถุดิบด้วยคำค้นหลายคำ (ทุกคำต้องอยู่ในรหัสหรือชื่อ) → เรียงตัวที่ตรงที่สุดก่อน
 * ไม่เจอเลย → ลองทีละคำ (คำแรกก่อน) กันคำที่ AI แตกมาละเอียดเกิน
 */
export async function searchMaterials(admin: Admin, keywords: string[], limit = 6): Promise<BomComponent[]> {
  const toks = keywords.map(clean).filter(Boolean).slice(0, 4);
  if (!toks.length) return [];
  const run = async (ts: string[]) => {
    let q = admin.from("skus_v2").select(BOM_COMPONENT_SELECT).eq("is_active", true);
    for (const t of ts) q = q.or(`code.ilike.%${t}%,name_th.ilike.%${t}%`);
    const { data } = await q.limit(60);
    return ((data ?? []) as Record<string, unknown>[]).map(mapBomComponentRow);
  };
  let rows = await run(toks);
  if (!rows.length && toks.length > 1) for (const t of toks) { rows = await run([t]); if (rows.length) break; }
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ก-๙]/gi, "");
  const whole = norm(toks.join(""));
  const score = (c: BomComponent) => {
    const code = norm(c.code), name = norm(c.name);
    if (whole && code === whole) return 1e6;
    let s = 0;
    toks.map(norm).forEach((t) => { if (code.startsWith(t)) s += 200; else if (code.includes(t)) s += 120; if (name.includes(t)) s += 60; });
    return s - name.length / 100;   // ชื่อสั้นกว่า (ตรงกว่า) ขึ้นก่อนเมื่อคะแนนเท่ากัน
  };
  return rows.sort((a, b) => score(b) - score(a) || a.code.localeCompare(b.code)).slice(0, limit);
}

/** วัตถุดิบตามรหัส (ตรงตัว · ไม่สนตัวพิมพ์) — ใช้ตรวจรหัสที่ส่งมาจาก MCP/คำเรียก ว่ามีอยู่จริง */
export async function materialsByCode(admin: Admin, codes: string[]): Promise<Map<string, BomComponent>> {
  const out = new Map<string, BomComponent>();
  const list = [...new Set(codes.map((c) => c.trim()).filter(Boolean))].slice(0, 100);
  if (!list.length) return out;
  const { data } = await admin.from("skus_v2").select(BOM_COMPONENT_SELECT).in("code", list);
  for (const r of (data ?? []) as Record<string, unknown>[]) { const c = mapBomComponentRow(r); out.set(c.code.toLowerCase(), c); }
  return out;
}

/** ตัวเลือกของแต่ละข้อ — คำเรียกที่อนุมัติขึ้นก่อน แล้วตามด้วยผลค้น · ตัดราคา/สต็อกตามสิทธิ์ */
export async function candidatesForOps(admin: Admin, ops: DraftOp[], opts: { canCost: boolean; aliases?: DraftAlias[] }): Promise<DraftCandidate[][]> {
  const aliases = opts.aliases ?? await loadApprovedAliases(admin);
  const lists = await Promise.all(ops.map(async (op) => {
    if (op.action === "remove" || (op.action === "change" && !op.name && !op.keywords.length)) return [] as DraftCandidate[];
    const hit = matchAlias(op.name || op.raw, aliases) ?? matchAlias(op.raw, aliases);
    const found: DraftCandidate[] = (await searchMaterials(admin, op.keywords.length ? op.keywords : [op.name])).map((c) => ({ ...c }));
    if (hit) {
      const { data } = await admin.from("skus_v2").select(BOM_COMPONENT_SELECT).eq("id", hit.note.sku_id).limit(1);
      const row = ((data ?? []) as Record<string, unknown>[])[0];
      if (row) {
        const c = mapBomComponentRow(row);
        return [{ ...c, via_alias: hit.name }, ...found.filter((f) => f.id !== c.id)].slice(0, 6);
      }
    }
    return found;
  }));
  const stock = opts.canCost ? await loadSkuStock(admin, lists.flat().map((c) => c.id)).catch(() => new Map()) : new Map();
  return lists.map((l) => l.map((c) => {
    if (!opts.canCost) { const { standard_price: _p, ...rest } = c; void _p; return rest; }
    return { ...c, stock: stock.get(c.id)?.onHand ?? null };
  }));
}

/** สูตรฐาน "เอาสูตร X มาเป็นฐาน" — สูตรหลัก (is_default) ไม่งั้นเวอร์ชันล่าสุด · คืนบรรทัดเต็ม (รูปเดียวกับ GET /api/bom/[id]) */
export async function loadBaseBom(admin: Admin, productSku: string): Promise<{ id: string; bom_code: string; version: string | null; product_sku: string; product_name: string | null; lines: Record<string, unknown>[] } | null> {
  const sku = productSku.trim();
  if (!sku) return null;
  const { data: heads } = await admin.from("bom_headers").select("id, bom_code, version, is_default, product_sku, product_name")
    .ilike("product_sku", sku.replace(/[%_]/g, "")).eq("is_active", true).order("version", { ascending: false }).limit(20);
  const list = (heads ?? []) as { id: string; bom_code: string; version: string | null; is_default: boolean | null; product_sku: string; product_name: string | null }[];
  const h = list.find((x) => x.is_default) ?? list[0];
  if (!h) return null;
  const { data: lines } = await admin.from("bom_lines").select("*").eq("bom_code", h.bom_code).eq("is_active", true).order("sequence", { ascending: true, nullsFirst: false }).limit(300);
  return { id: h.id, bom_code: h.bom_code, version: h.version, product_sku: h.product_sku, product_name: h.product_name, lines: (lines ?? []) as Record<string, unknown>[] };
}

export { normAlias };
