/**
 * /api/content-calendar/job-types — ประเภทงาน (วัตถุประสงค์) ของแผนคอนเทนต์ (ใช้ร่วมทั้งทีม)
 * GET                         → { data: JobType[] }  (รวมที่ลบไว้)
 * GET ?new_in=<id,id,…>       → { data: string[] }   parent_sku_id ที่ติดป้ายการตลาด "NEW IN" (ใช้ติ๊กประเภท สินค้าใหม่ ให้เอง)
 * POST { action: "save", job_type } | { action: "remove"|"restore", id } | { action: "reorder", ids }
 * ที่เก็บ = ui_config JOB_TYPES_KEY (lib/content-job-types) · สิทธิ์: ดู tasks.view · แก้ tasks.edit · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadUiConfigList, postUiConfigList, type UiConfigListCfg } from "@/lib/ui-config-list-server";
import { JOB_TYPES_KEY, cleanJobType, isNewInLabel, newJobTypeId, normalizeJobTypes, type JobType } from "@/lib/content-job-types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CFG: UiConfigListCfg<JobType> = {
  key: JOB_TYPES_KEY, entityType: "content_job_type", noun: "ประเภทงาน",
  normalize: normalizeJobTypes, clean: cleanJobType, newId: (i) => newJobTypeId(typeof i.name_en === "string" ? i.name_en : null),
  strip: (x) => ({ name: x.name, name_en: x.name_en ?? null, group: x.group, color: x.color }),
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const newIn = new URL(request.url).searchParams.get("new_in");
  if (newIn != null) {
    const ids = newIn.split(",").map((s) => s.trim()).filter((s) => UUID.test(s)).slice(0, 50);
    if (!ids.length) return NextResponse.json({ data: [], error: null });
    const admin = supabaseAdmin();
    const { data: labels } = await admin.from("marketing_sku_labels").select("id, name, name_en").eq("kind", "status");
    const newInIds = (labels ?? []).filter((l) => isNewInLabel(l.name) || isNewInLabel(l.name_en)).map((l) => l.id);
    if (!newInIds.length) return NextResponse.json({ data: [], error: null });
    const { data } = await admin.from("marketing_skus").select("parent_sku_id").in("parent_sku_id", ids).in("label_id", newInIds);
    return NextResponse.json({ data: (data ?? []).map((r) => r.parent_sku_id), error: null });
  }
  return NextResponse.json({ data: await loadUiConfigList(CFG), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  return postUiConfigList(request, CFG, "job_type");
}
