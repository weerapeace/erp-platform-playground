/**
 * 🎨 Creative Studio รอบ 7 — ข้อมูลประกอบแม่แบบ (ฝั่งเซิร์ฟเวอร์ · อ่านอย่างเดียว)
 *   ใช้กี่ครั้ง = แบบร่าง (kind=draft) ที่ parent_id = แม่แบบ · มาจากงานไหน = แม่แบบ.parent_id → แบบร่างต้นทาง → โปรเจกต์
 *   ของต้นทาง (ชื่อ/รหัส/รูปสินค้า · ราคา · โลโก้) ส่งไปให้ fillFromProject ฝั่งหน้าเว็บเทียบแทนค่า
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { STUDIO_TABLE } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE, type StudioDraft } from "@/lib/creative-studio-drafts";
import type { FillData, TemplateMeta } from "@/lib/creative-studio-presets";

type Row = Record<string, unknown>;
const ids = (xs: unknown[]) => [...new Set(xs.filter((x): x is string => typeof x === "string" && !!x))];
const logoOf = (v: unknown) => (typeof v === "string" && v && !/^https?:/i.test(v) ? v : null);

/** ของที่เติมได้ของหลายโปรเจกต์ (ชื่อ/รหัส/รูปปกสินค้าที่ผูก · ราคาจาก SKU ลูก · โลโก้แบรนด์) */
export async function loadFillData(admin: SupabaseClient, projectIds: string[]): Promise<Map<string, FillData>> {
  const out = new Map<string, FillData>();
  if (!projectIds.length) return out;
  const { data: ps } = await admin.from(STUDIO_TABLE).select("id, brand_id, parent_sku_ids").in("id", projectIds);
  const projects = (ps ?? []) as Row[];
  const parentIds = ids(projects.flatMap((p) => (Array.isArray(p.parent_sku_ids) ? p.parent_sku_ids : [])));
  const brandIds = ids(projects.map((p) => p.brand_id));
  const [{ data: parents }, { data: skus }, { data: brands }] = await Promise.all([
    parentIds.length ? admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key").in("id", parentIds) : Promise.resolve({ data: [] }),
    parentIds.length ? admin.from("skus_v2").select("code, parent_sku_id, list_price, fake_price").in("parent_sku_id", parentIds).not("is_active", "is", false).limit(2000) : Promise.resolve({ data: [] }),
    brandIds.length ? admin.from("brands").select("id, logo_url").in("id", brandIds) : Promise.resolve({ data: [] }),
  ]);
  const parentMap = new Map(((parents ?? []) as Row[]).map((p) => [p.id as string, p]));
  const logos = new Map(((brands ?? []) as Row[]).map((b) => [b.id as string, logoOf(b.logo_url)]));
  for (const p of projects) {
    const pids = Array.isArray(p.parent_sku_ids) ? (p.parent_sku_ids as string[]) : [];
    out.set(p.id as string, {
      products: pids.map((id) => parentMap.get(id)).filter((x): x is Row => !!x).map((x) => ({
        code: String(x.code ?? ""), name: String(x.name_th ?? x.code ?? ""), image_key: (x.cover_image_r2_key as string | null) ?? null,
      })),
      prices: ((skus ?? []) as Row[]).filter((s) => pids.includes(s.parent_sku_id as string)).map((s) => ({
        code: String(s.code ?? ""), list: Number(s.list_price) || null, fake: Number(s.fake_price) || null,
      })),
      logoKey: p.brand_id ? logos.get(p.brand_id as string) ?? null : null,
    });
  }
  return out;
}

/** ป้ายของแม่แบบแต่ละชิ้น: ใช้กี่ครั้ง · ใช้ล่าสุด · มาจากงานไหน (อนุมัติแล้วไหม) + ของต้นทางไว้เติม */
export async function loadTemplateMeta(admin: SupabaseClient, templates: StudioDraft[]): Promise<Record<string, TemplateMeta>> {
  const meta: Record<string, TemplateMeta> = {};
  if (!templates.length) return meta;
  const tplIds = templates.map((t) => t.id);
  const srcIds = ids(templates.map((t) => t.parent_id));
  const [{ data: used }, { data: srcs }] = await Promise.all([
    admin.from(STUDIO_DRAFTS_TABLE).select("parent_id, created_at").eq("kind", "draft").in("parent_id", tplIds).limit(5000),
    srcIds.length ? admin.from(STUDIO_DRAFTS_TABLE).select("id, name, status, project_id").in("id", srcIds) : Promise.resolve({ data: [] }),
  ]);
  const srcMap = new Map(((srcs ?? []) as Row[]).map((s) => [s.id as string, s]));
  const projIds = ids([...srcMap.values()].map((s) => s.project_id));
  const [{ data: projs }, fills] = await Promise.all([
    projIds.length ? admin.from(STUDIO_TABLE).select("id, name").in("id", projIds) : Promise.resolve({ data: [] }),
    loadFillData(admin, projIds),
  ]);
  const projName = new Map(((projs ?? []) as Row[]).map((p) => [p.id as string, String(p.name ?? "")]));
  for (const t of templates) {
    const rows = ((used ?? []) as Row[]).filter((u) => u.parent_id === t.id);
    const s = t.parent_id ? srcMap.get(t.parent_id) : undefined;
    const pid = (s?.project_id as string | null) ?? null;
    meta[t.id] = {
      uses: rows.length,
      last_used_at: rows.reduce<string | null>((m, r) => (!m || String(r.created_at) > m ? String(r.created_at) : m), null),
      source: s ? {
        draft_id: s.id as string, draft_name: String(s.name ?? ""), approved: s.status === "approved",
        project_id: pid, project_name: pid ? projName.get(pid) ?? null : null,
        fill: (pid && fills.get(pid)) || { products: [], prices: [], logoKey: null },
      } : null,
    };
  }
  return meta;
}
