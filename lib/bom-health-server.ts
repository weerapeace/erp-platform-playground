/**
 * 🩺 ตรวจสุขภาพ BOM ฝั่ง server — อ่าน view bom_health_issues + การยกเว้น (ใช้ร่วม: /api/bom/health · /api/parent-skus/[id]/health)
 * กติกา/ป้าย lib/bom-health (pure) · ⚠️ server เท่านั้น (ใช้ service-role client ที่ผู้เรียกส่งมา)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isBomHealthKind, type BomHealthIssue } from "@/lib/bom-health";

type Row = Record<string, unknown>;
type Admin = SupabaseClient;
const COLS = "issue_key, kind, severity, line_id, bom_code, bom_id, product_sku, product_name, parent_id, component_sku, component_name, qty, uom";

export async function readHealthRows(admin: Admin, scope: { bomCodes?: string[]; parentId?: string }): Promise<Row[]> {
  // รุ่นเดียว: บรรทัดของสูตรลูก (กรองด้วยรหัสสูตร) + สีที่ยังไม่มีสูตร (กรองด้วยรุ่น)
  if (scope.bomCodes || scope.parentId) {
    const parts: Row[] = [];
    if (scope.bomCodes?.length) {
      for (let i = 0; i < scope.bomCodes.length; i += 150) {
        const { data, error } = await admin.from("bom_health_issues").select(COLS).in("bom_code", scope.bomCodes.slice(i, i + 150)).limit(5000);
        if (error) throw new Error(error.message);
        parts.push(...((data ?? []) as Row[]));
      }
    }
    if (scope.parentId) {
      const { data, error } = await admin.from("bom_health_issues").select(COLS).eq("kind", "family_missing").eq("parent_id", scope.parentId).limit(1000);
      if (error) throw new Error(error.message);
      parts.push(...((data ?? []) as Row[]));
    }
    return parts;
  }
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("bom_health_issues").select(COLS).order("issue_key").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}


/** รหัสสูตรที่ใช้งานอยู่ของ SKU ลูกในรุ่น */
export async function parentBomScope(admin: Admin, parentId: string): Promise<{ bomCodes: string[]; parentId: string }> {
  const { data: kids } = await admin.from("skus_v2").select("code").eq("parent_sku_id", parentId);
  const codes = ((kids ?? []) as Row[]).map((k) => String(k.code ?? "")).filter(Boolean);
  let bomCodes: string[] = [];
  if (codes.length) {
    const { data: heads } = await admin.from("bom_headers").select("bom_code").in("product_sku", codes).not("is_active", "is", false);
    bomCodes = ((heads ?? []) as Row[]).map((h) => String(h.bom_code ?? "")).filter(Boolean);
  }
  return { bomCodes, parentId };
}

/** แถวจาก view → BomHealthIssue พร้อมสถานะยกเว้น */
export async function toIssues(admin: Admin, rows: Row[]): Promise<BomHealthIssue[]> {
  const keys = rows.map((r) => String(r.issue_key));
  const ignoreMap = new Map<string, { reason: string; by: string | null; at: string }>();
  for (let i = 0; i < keys.length; i += 300) {
    const { data } = await admin.from("bom_health_ignores").select("issue_key, reason, created_by_name, created_at").in("issue_key", keys.slice(i, i + 300));
    for (const g of ((data ?? []) as Row[])) ignoreMap.set(String(g.issue_key), { reason: String(g.reason ?? ""), by: (g.created_by_name as string) ?? null, at: String(g.created_at ?? "") });
  }
  return rows.filter((r) => isBomHealthKind(r.kind)).map((r) => ({
    issue_key: String(r.issue_key),
    kind: r.kind as BomHealthIssue["kind"],
    severity: r.severity === "error" ? "error" : "warning",
    line_id: (r.line_id as string) ?? null,
    bom_code: (r.bom_code as string) ?? null,
    bom_id: (r.bom_id as string) ?? null,
    product_sku: (r.product_sku as string) ?? null,
    product_name: (r.product_name as string) ?? null,
    parent_id: (r.parent_id as string) ?? null,
    component_sku: (r.component_sku as string) ?? null,
    component_name: (r.component_name as string) ?? null,
    qty: r.qty == null ? null : Number(r.qty),
    uom: (r.uom as string) ?? null,
    ignored: ignoreMap.get(String(r.issue_key)) ?? null,
  }));
}
