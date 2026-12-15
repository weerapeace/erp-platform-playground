/**
 * /api/content-calendar/plan-presets — ชุดสำเร็จรูป "ประเภท + ช่องทาง" ของป๊อปเพิ่มแผน (ใช้ร่วมทั้งทีม)
 * GET  → { data: PlanPreset[] }  (รวมที่ลบไว้ — deleted_at ไม่ว่าง · ฝั่งหน้าจอกรองเอง)
 * POST { action: "save", preset }          → เพิ่ม/แก้ 1 ชุด (id ว่าง = เพิ่มใหม่)
 * POST { action: "remove" | "restore", id } → ลบแบบเก็บไว้ก่อน / กู้คืน
 * POST { action: "reorder", ids: string[] } → เรียงใหม่ (ลากจัดลำดับ)
 * ที่เก็บ = ui_config PLAN_PRESETS_KEY · ตัวช่วยกลาง lib/ui-config-list-server · สิทธิ์: ดู tasks.view · แก้ tasks.edit · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { loadUiConfigList, postUiConfigList, type UiConfigListCfg } from "@/lib/ui-config-list-server";
import { PLAN_PRESETS_KEY, cleanPreset, newPresetId, normalizePlanPresets, type PlanPreset } from "@/lib/content-plan-presets";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CFG: UiConfigListCfg<PlanPreset> = {
  key: PLAN_PRESETS_KEY, entityType: "content_plan_preset", noun: "ชุด",
  normalize: normalizePlanPresets, clean: cleanPreset, newId: () => newPresetId(),
  validate: (p) => (!p.post_types.length && !p.platforms.length ? "เลือกประเภทหรือช่องทางอย่างน้อย 1 อย่าง" : null),
  strip: (p) => ({ name: p.name, name_en: p.name_en ?? null, post_types: p.post_types.join(","), platforms: p.platforms.join(","), time: p.time ?? null, job_type: p.job_type ?? null }),
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  return NextResponse.json({ data: await loadUiConfigList(CFG), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  return postUiConfigList(request, CFG, "preset");
}
