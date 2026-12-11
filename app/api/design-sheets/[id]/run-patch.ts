/**
 * ตัวแก้ใบงานออกแบบ (ย้ายจาก PATCH ./route.ts · 2026-12-03) — หน้าเว็บกับประตู Claude ใช้ตัวเดียวกัน · ด่านสิทธิ์หลัก (products.edit) อยู่ที่ผู้เรียก
 *   ใช้ที่: PATCH ./route.ts · lib/mcp/erp-design-sheet-tools-server (update_design_sheet)
 *   can(perm) = ตัวเช็กสิทธิ์ของผู้เรียก — ใช้เช็กสิทธิ์ดูต้นทุน (COST_PERM) ก่อนรับช่องต้นทุน
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import { writeAudit, auditSnapshot, auditChangeMeta } from "@/lib/audit";
import { cleanOrderQty } from "@/lib/design-cost-presets";
import { cleanNestUsage } from "@/lib/nest-usage";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { isValidDsStatus } from "../shared";
import { cleanExtra, type SnapExtra } from "@/lib/design-sheet-cost-snapshot";

type RunResult = { status: number; body: Record<string, unknown> };
const J = (body: Record<string, unknown>, init?: { status?: number }): RunResult => ({ status: init?.status ?? 200, body });

// field ที่แก้ได้ (whitelist)
type CostExtra = SnapExtra;   // {label, amount ต่อชิ้น} + แบบหารจำนวนสั่ง (mode/total/split_qty)
export type PatchBody = {
  name?: string; brand_id?: string | null; detail?: string | null; note?: string | null;
  status?: string; order_date?: string | null; deadline?: string | null; appointment_date?: string | null; drive_link?: string | null;
  is_active?: boolean; parent_sku_code?: string | null; parent_sku_codes?: string[];
  waiting_for?: string | null;    // ⏳ รออะไรอยู่ (พิมพ์เอง)
  cost_extra?: CostExtra[] | Record<string, CostExtra[]>;   // array (เดิม) หรือ object แยกตาม Parent (ข้อ 7)
  parent_sku_drafts?: string[];   // ข้อ 6: ร่าง Parent (ชื่อ ยังไม่มีรหัสจริง)
  cost_general_label?: string | null;   // ชื่อแท็บตีราคา "ทั่วไป" ที่ตั้งเอง (ว่าง = ทั่วไป)
  profit_splits?: Record<string, { name?: string; type?: string; value?: number; on?: boolean }[]>;   // แบ่งกำไรทั้งใบ (ต่อแท็บ Parent)
  order_qty?: Record<string, number> | null;   // จำนวนที่สั่งต่อแท็บตีราคา (แถบ "จำนวนที่สั่ง")
  nest_usage?: unknown;   // ใช้ต่อใบจากการวางบนผ้าจริง ต่อแท็บ ต่อวัสดุ (lib/nest-usage)
  /** ระบบเปลี่ยนให้เอง (ไม่ใช่คนกด) — จดในประวัติว่าระบบย้ายเพราะอะไร เช่น รูป SAMPLE เข้าใบงาน (ไม่บันทึกลงใบงาน) */
  auto_reason?: string;
};

// sanitize ค่าใช้จ่ายเพิ่ม 1 ชุด — คงแบบ "หารจำนวนสั่ง" (ค่าบล็อก) + คิด amount ต่อชิ้นใหม่ฝั่งเซิร์ฟเวอร์ (lib กลาง)
function cleanExtraArr(raw: unknown): CostExtra[] {
  return (Array.isArray(raw) ? raw : [])
    .map((c) => { const e = cleanExtra(c); return { ...e, label: e.label.slice(0, 200) }; })
    .filter((c) => c.label.trim() !== "" || c.amount !== 0 || (c.total ?? 0) !== 0);
}

export async function runDesignSheetPatch(id: string, body: PatchBody, user: { id: string; email?: string | null } | null, can: (perm: string) => boolean | Promise<boolean>): Promise<RunResult> {
  // คนไม่มีสิทธิ์ดูต้นทุนได้ค่าว่างไป → ห้ามบันทึกฟิลด์ต้นทุนกลับมา (กันเขียนทับของจริงด้วยค่าว่าง)
  if ((body.cost_extra !== undefined || body.profit_splits !== undefined) && !(await can(COST_PERM))) {
    delete body.cost_extra; delete body.profit_splits;
  }

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = (body.name ?? "").trim();
    if (!name) return J({ error: "กรุณาใส่ชื่องาน" }, { status: 400 });
    patch.name = name;
  }
  if (body.brand_id !== undefined)   patch.brand_id = body.brand_id || null;
  if (body.detail !== undefined)     patch.detail = body.detail ?? null;
  if (body.note !== undefined)       patch.note = body.note ?? null;
  if (body.order_date !== undefined) patch.order_date = body.order_date || null;
  if (body.deadline !== undefined)   patch.deadline = body.deadline || null;
  if (body.appointment_date !== undefined) patch.appointment_date = body.appointment_date || null;
  if (body.drive_link !== undefined) patch.drive_link = body.drive_link?.trim() || null;
  if (body.waiting_for !== undefined) patch.waiting_for = String(body.waiting_for ?? "").trim().slice(0, 300) || null;
  if (body.is_active !== undefined)  patch.is_active = !!body.is_active;
  if (body.cost_general_label !== undefined) patch.cost_general_label = String(body.cost_general_label ?? "").trim().slice(0, 120) || null;
  if (body.cost_extra !== undefined) {
    // ค่าใช้จ่ายเพิ่ม — array (เดิม) เก็บเป็น array · object (แยก Parent) เก็บเป็น object {parentKey: [...]}
    if (Array.isArray(body.cost_extra)) {
      patch.cost_extra = cleanExtraArr(body.cost_extra);
    } else if (body.cost_extra && typeof body.cost_extra === "object") {
      const out: Record<string, CostExtra[]> = {};
      for (const [k, v] of Object.entries(body.cost_extra)) { const arr = cleanExtraArr(v); if (arr.length) out[k] = arr; }
      patch.cost_extra = out;
    }
  }
  if (body.nest_usage !== undefined) { const nu = cleanNestUsage(body.nest_usage); patch.nest_usage = Object.keys(nu).length ? nu : null; }
  if (body.order_qty !== undefined) { const oq = cleanOrderQty(body.order_qty); patch.order_qty = Object.keys(oq).length ? oq : null; }
  if (body.status !== undefined) patch.status = body.status;   // ตรวจกับ workflow ด้านล่าง (หลังมี admin)
  const admin = supabaseAdmin();

  // 🔀 ใบที่ถูกรวมเข้าใบอื่นแล้ว: ห้ามกู้จากถังขยะตรง ๆ (ของย้ายไปใบหลักแล้ว) → ใช้ "ย้อนการรวม" (lib/design-sheet-merge-server)
  if (patch.is_active === true) {
    const { data: mr } = await admin.from("design_sheets").select("merged_into_id").eq("id", id).maybeSingle();
    if (mr?.merged_into_id) return J({ error: "ใบนี้ถูกรวมเข้าใบอื่นแล้ว — เปิดใบนี้แล้วกด \"ย้อนการรวม\" แทนการกู้คืน" }, { status: 409 });
  }

  // สถานะต้องอยู่ในรายการของระบบ Workflow กลาง (เพิ่ม/ลบสถานะได้ที่ /admin/workflows)
  if (patch.status !== undefined && !(await isValidDsStatus(admin, String(patch.status)))) {
    return J({ error: "สถานะไม่ถูกต้อง — เช็ครายการสถานะที่ Admin · Workflows" }, { status: 400 });
  }

  // เฟส 5: ตั้ง Parent SKU (หลายรหัสได้) — รหัส "ที่เพิ่งเพิ่มใหม่" ห้ามซ้ำกับสินค้าที่มีอยู่แล้ว
  // แต่รหัสที่ใบนี้ถือไว้อยู่แล้วต้องบันทึกซ้ำได้ ไม่งั้นพอสร้าง SKU จากใบงานเสร็จ (Parent เกิดจริงในระบบ)
  // จะแก้ใบงานนั้นไม่ได้อีกเลย — เจอจริง: ใบที่ตั้งรหัสไว้ 1/1 ใบ บันทึกไม่ผ่าน
  if (body.parent_sku_codes !== undefined || body.parent_sku_code !== undefined) {
    const raw = Array.isArray(body.parent_sku_codes)
      ? body.parent_sku_codes
      : (body.parent_sku_code ? [body.parent_sku_code] : []);
    const codes: string[] = [];
    for (const c of raw) {
      const code = String(c ?? "").trim().toUpperCase();
      if (code && !codes.includes(code)) codes.push(code);
    }
    if (codes.length) {
      const { data: curRow } = await admin.from("design_sheets").select("parent_sku_codes").eq("id", id).maybeSingle();
      const already = new Set((Array.isArray(curRow?.parent_sku_codes) ? (curRow!.parent_sku_codes as unknown[]) : [])
        .map((c) => String(c ?? "").trim().toUpperCase()).filter(Boolean));
      const added = codes.filter((c) => !already.has(c));
      if (added.length) {
        const { data: dup } = await admin.from("parent_skus_v2").select("code").in("code", added);
        const taken = (dup ?? []).map((d) => String((d as { code: string }).code).toUpperCase());
        if (taken.length) {
          return J({ error: `รหัส ${taken.join(", ")} มีอยู่ในระบบแล้ว — ห้ามตั้งซ้ำ` }, { status: 400 });
        }
      }
    }
    patch.parent_sku_codes = codes;
    patch.parent_sku_code = codes[0] ?? null;   // เก็บตัวแรกไว้ด้วย (backward compat)
  }

  // แบ่งกำไรทั้งใบ (ต่อแท็บ Parent) — { "<parent_code|>": [{name,type:pct|amt,value,on}] }
  if (body.profit_splits !== undefined) {
    const out: Record<string, { name: string; type: "pct" | "amt"; value: number; on: boolean }[]> = {};
    for (const [k, arr] of Object.entries(body.profit_splits ?? {})) {
      const list = (Array.isArray(arr) ? arr : []).slice(0, 20).map((s) => ({
        name: String(s?.name ?? "").slice(0, 120),
        type: (s?.type === "amt" ? "amt" : "pct") as "pct" | "amt",
        value: Number(s?.value) || 0,
        on: s?.on !== false,
      })).filter((s) => s.name || s.value);
      if (list.length) out[String(k).slice(0, 120)] = list;
    }
    patch.profit_splits = out;
  }

  // ข้อ 6: ร่าง Parent (ชื่อล้วน) — ไม่เช็คซ้ำในระบบ (ยังไม่ใช่รหัสจริง) แค่ sanitize + dedupe
  if (body.parent_sku_drafts !== undefined) {
    const drafts: string[] = [];
    for (const d of Array.isArray(body.parent_sku_drafts) ? body.parent_sku_drafts : []) {
      const s = String(d ?? "").trim().slice(0, 200);
      if (s && !drafts.includes(s)) drafts.push(s);
    }
    patch.parent_sku_drafts = drafts;
  }

  if (Object.keys(patch).length === 0) return J({ error: "ไม่มีข้อมูลให้แก้" }, { status: 400 });
  patch.updated_at = new Date().toISOString();
  const before = await auditSnapshot(admin, "design_sheets", id);   // ค่าเดิม ไว้จดประวัติ "จากอะไรเป็นอะไร"
  const { data: row, error } = await admin.from("design_sheets").update(patch).eq("id", id).select("id, code").single();
  if (error) return J({ error: friendlyDbError(error.message) }, { status: 400 });

  await writeAudit(admin, {
    action: body.is_active === true ? "restore" : "update", entityType: "design_sheet", entityId: id,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    // ค่าใช้จ่ายเพิ่ม/แบ่งกำไร = ตัวเลขต้นทุน → จดแค่ว่า "แก้รายละเอียด" (ไม่เก็บตัวเลขในประวัติ · ดูได้ที่เวอร์ชันตีราคา)
    metadata: {
      code: row.code, name: (patch.name as string | undefined) ?? (before?.name as string | undefined) ?? null,
      ...auditChangeMeta(before, patch, { opaque: ["cost_extra", "profit_splits"] }),
      ...(body.auto_reason ? { auto: true, auto_reason: String(body.auto_reason).slice(0, 200) } : {}),
    },
  });
  return J({ id: row.id, error: null });
}
