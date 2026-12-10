/**
 * พอร์ทัลลูกค้า — ส่วน "งานตัวอย่าง (Design Dashboard)" (หลังบ้าน) · หน้า app/a/portal/samples.tsx · กติกาแปลงสถานะ ./samples-shared.ts
 *   list = ใบงานออกแบบของแบรนด์ร้านนี้ที่ยังเปิดอยู่ (ไม่จบ/ไม่ยกเลิก) + รูปปก
 *   get  = รูปทั้งหมดของใบงาน 1 ใบ (เช็กว่าเป็นแบรนด์ของร้านนี้ + ยังเปิดอยู่)
 * อ่านอย่างเดียว · เลือกคอลัมน์เอง ไม่ส่ง cost / profit_splits / note / comment / ร้านผลิต / waiting_for (ข้อความภายใน)
 * รูป = ระบบแนบไฟล์กลาง erp_playground_attachments (entity design_sheet) · ปก = designSheetCoverMap (ของกลาง)
 */
import { PortalUserError } from "@/lib/customer-portal";
import { designSheetCoverMap } from "@/lib/design-sheet-covers";
import type { PortalAdmin, PortalHandler } from "./types";
import { SAMPLE_CLOSED_FALLBACK, sampleStage, sortSamples, type PortalSample, type PortalSampleDetail } from "./samples-shared";

const MAX_SHEETS = 300;
const MAX_IMAGES = 40;

type SheetRow = { id: string; code: string | null; name: string | null; status: string | null; brand_id: string | null; deadline: string | null; appointment_date: string | null; updated_at: string | null };

/** สถานะที่จบแล้วของใบงานออกแบบ — อ่านจากตั้งค่าสถานะ (เจ้าของแก้ได้) · อ่านไม่ได้ = ใช้ค่าสำรอง */
async function closedStatuses(admin: PortalAdmin): Promise<string[]> {
  const { data, error } = await admin.from("erp_workflow_states").select("state_key").eq("entity_type", "design_sheet").eq("is_terminal", true);
  const keys = (data ?? []).map((r) => String((r as { state_key: string }).state_key)).filter(Boolean);
  if (error || keys.length === 0) return [...SAMPLE_CLOSED_FALLBACK];
  return Array.from(new Set([...keys, "cancelled", "sku_created"]));
}

const SHEET_COLS = "id, code, name, status, brand_id, deadline, appointment_date, updated_at";

function toSample(r: SheetRow, brandName: Map<string, string>, cover: string | null): PortalSample {
  const st = sampleStage(r.status);
  return {
    id: String(r.id), code: r.code ?? "", name: r.name ?? "", brand_name: r.brand_id ? brandName.get(r.brand_id) ?? null : null,
    stage_label: st.label, tone: st.tone, step: st.step, waiting_you: st.waiting_you,
    // รวมวันนัดเข้า "วันส่งงาน / วันนัด" (deadline) 2026-12-10 · ใบเก่าที่มีแต่วันนัดยังโชว์
    appointment_date: r.deadline ?? r.appointment_date ?? null, cover_url: cover, updated_at: r.updated_at ?? null,
  };
}

const pgList = (xs: string[]) => `(${xs.map((x) => `"${x.replace(/"/g, "")}"`).join(",")})`;

export const samplesHandler: PortalHandler = async (admin, ctx, op, body) => {
  const brandName = new Map(ctx.brands.map((b) => [b.id, b.name]));

  if (op === "list") {
    if (ctx.brandIds.length === 0) return { ready: true, no_brand: true, items: [] as PortalSample[] };
    const closed = await closedStatuses(admin);
    const { data, error } = await admin.from("design_sheets").select(SHEET_COLS)
      .in("brand_id", ctx.brandIds).eq("is_active", true)
      .not("status", "in", pgList(closed))
      .order("updated_at", { ascending: false }).limit(MAX_SHEETS);
    if (error) throw new Error(`samples list: ${error.message}`);
    const rows = (data ?? []) as SheetRow[];
    const covers = await designSheetCoverMap(admin, rows.map((r) => String(r.id)));
    const items = sortSamples(rows.map((r) => toSample(r, brandName, covers.get(String(r.id)) ?? null)));
    return { ready: true, no_brand: false, items };
  }

  if (op === "get") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(id) || ctx.brandIds.length === 0) throw new PortalUserError("ไม่พบงานนี้");
    const closed = await closedStatuses(admin);
    const { data: row } = await admin.from("design_sheets").select(SHEET_COLS)
      .eq("id", id).in("brand_id", ctx.brandIds).eq("is_active", true).maybeSingle();
    const r = row as SheetRow | null;
    if (!r || closed.includes(String(r.status ?? ""))) throw new PortalUserError("ไม่พบงานนี้ หรืองานนี้ปิดไปแล้ว");
    const { data: atts } = await admin.from("erp_playground_attachments").select("public_url, content_type")
      .eq("entity_type", "design_sheet").eq("entity_id", id)
      .order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).order("created_at", { ascending: true })
      .limit(MAX_IMAGES * 2);
    const images = ((atts ?? []) as Array<{ public_url: string | null; content_type: string | null }>)
      .filter((a) => a.public_url && String(a.content_type ?? "").startsWith("image/"))
      .map((a) => String(a.public_url)).slice(0, MAX_IMAGES);
    const item: PortalSampleDetail = { ...toSample(r, brandName, images[0] ?? null), images };
    return { item };
  }

  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
