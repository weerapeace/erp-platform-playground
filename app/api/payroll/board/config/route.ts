/**
 * Payroll — ตั้งค่าหน้าตาผังพนักงาน (สีการ์ด / ระบายสีตามอะไร / หน้าการ์ด / ลำดับแผนก / ตำแหน่งกรอบบนแคนวาส)
 *
 * GET   /api/payroll/board/config → { config }
 * PATCH /api/payroll/board/config { color_by?, colors?, show_photo?, card_face?, dept_order?, canvas_pos? }
 *   ส่งมาเฉพาะช่องที่จะแก้ก็ได้ — ช่องที่ไม่ส่ง = คงค่าเดิม (กันสองคนแก้คนละเรื่องแล้วทับกัน)
 *
 * เก็บใน ui_config (key-value jsonb ของกลาง) key = payroll_board_card
 * เป็น "ค่าส่วนกลาง" — ตั้งครั้งเดียวทุกคนเห็นเหมือนกัน (เจ้าของเลือกไว้แบบนี้)
 * ต้องมีสิทธิ์ employees.edit ถึงจะแก้ได้ · ทุกครั้งที่แก้ลงประวัติ (audit) ว่าใครเปลี่ยนอะไร
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardPayroll } from "@/lib/payroll-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { cleanLayout, type CanvasPos } from "@/lib/payroll-board";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const KEY = "payroll_board_card";

/** ระบายสีการ์ดตามอะไรได้บ้าง — คีย์นี้ใช้ตรงกันทั้งฝั่งหน้าจอและ API */
const COLOR_BY = new Set(["contract_type", "employment_status", "department", "position"]);

export type BoardCardConfig = {
  color_by: string;
  colors: Record<string, string>;   // ค่าของหมวด (เช่น permanent) → hex
  show_photo: boolean;
  /** หน้าการ์ด: ตัวละครจิบิ หรือ รูปถ่าย (ค่าเริ่มต้น = ตัวละคร) */
  card_face: "chibi" | "photo";
  /** ลำดับแผนกในผัง (department_id · "__none__" = ยังไม่ระบุแผนก) — แผนกที่ไม่อยู่ในรายการต่อท้าย */
  dept_order: string[];
  /** ตำแหน่งกรอบแผนกบนมุมมองแคนวาส (พิกัดกระดาน) — แผนกที่ไม่มี = วางตามผังองค์กร */
  canvas_pos: CanvasPos;
};

const DEFAULTS: BoardCardConfig = {
  color_by: "contract_type",
  colors: {
    permanent: "#8b5cf6",          // ประจำ — ม่วง
    regular_external: "#f97316",   // ประจำ (นอกระบบ) — ส้ม
    daily: "#10b981",              // รายวัน — เขียว
    contractor: "#0ea5e9",         // ช่างเหมา — ฟ้า
    hourly: "#f59e0b",             // รายชั่วโมง — เหลือง
  },
  show_photo: true,
  card_face: "chibi",
  dept_order: [],
  canvas_pos: {},
};

const isHex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const cleanColors = (v: unknown) => {
  const out: Record<string, string> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, c] of Object.entries(v as Record<string, unknown>)) if (k.length <= 64 && isHex(c)) out[k] = String(c).toLowerCase();
  return out;
};

type Raw = Partial<Record<keyof BoardCardConfig, unknown>>;

/** ค่าที่เก็บอยู่ → ค่าที่ใช้งาน (กรองของแปลก · ยังไม่เติมสีเริ่มต้น) */
function normalize(saved: Raw): BoardCardConfig {
  const layout = cleanLayout(saved);
  return {
    color_by: COLOR_BY.has(String(saved.color_by)) ? String(saved.color_by) : DEFAULTS.color_by,
    colors: cleanColors(saved.colors),
    show_photo: saved.show_photo !== false,
    card_face: saved.card_face === "photo" ? "photo" : "chibi",
    dept_order: layout.dept_order,
    canvas_pos: layout.canvas_pos,
  };
}
const withDefaults = (c: BoardCardConfig): BoardCardConfig => ({ ...c, colors: { ...DEFAULTS.colors, ...c.colors } });

async function readSaved(): Promise<BoardCardConfig> {
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", KEY).maybeSingle();
  return normalize(((data as { value?: Record<string, unknown> } | null)?.value ?? {}) as Raw);
}

export async function GET(req: NextRequest) {
  const denied = await guardPayroll(req); if (denied) return denied;
  try {
    return NextResponse.json({ config: withDefaults(await readSaved()), defaults: DEFAULTS, error: null });
  } catch (e) {
    return NextResponse.json({ config: DEFAULTS, error: e instanceof Error ? e.message : "โหลดไม่ได้" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await guardPayroll(req, "employees.edit"); if (denied) return denied;
  let body: Raw;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  try {
    const before = await readSaved();
    // แก้เฉพาะช่องที่ส่งมา · กรองเฉพาะค่าที่ยอมรับได้ (กันเขียนอะไรแปลก ๆ ลง jsonb)
    const next = normalize({ ...before, ...body });
    const has = (k: keyof BoardCardConfig) => Object.prototype.hasOwnProperty.call(body, k);
    const value: BoardCardConfig = {
      color_by: has("color_by") ? next.color_by : before.color_by,
      colors: has("colors") ? next.colors : before.colors,
      show_photo: has("show_photo") ? next.show_photo : before.show_photo,
      card_face: has("card_face") ? next.card_face : before.card_face,
      dept_order: has("dept_order") ? next.dept_order : before.dept_order,
      canvas_pos: has("canvas_pos") ? next.canvas_pos : before.canvas_pos,
    };
    const admin = supabaseAdmin();
    const { error } = await admin.from("ui_config")
      .upsert({ key: KEY, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    await writeAuditFor(req, admin, {
      action: "payroll.board_config", entityType: "ui_config", entityId: KEY,
      metadata: { record_label: "ตั้งค่าผังพนักงาน", ...auditChangeMeta(before as unknown as Record<string, unknown>, value as unknown as Record<string, unknown>) },
    });
    return NextResponse.json({ config: withDefaults(value), error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" }, { status: 500 });
  }
}
