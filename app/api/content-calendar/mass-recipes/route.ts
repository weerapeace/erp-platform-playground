/**
 * /api/content-calendar/mass-recipes — สูตรจำนวนชิ้นงานของแผน Mass (ใช้ร่วมทั้งทีม)
 * GET → { data } (รวมที่ลบไว้ · ฝั่งหน้าจอกรองเอง)
 * POST { action: "save", recipe } | { action: "remove"|"restore", id } | { action: "reorder", ids }
 * ที่เก็บ = ui_config (lib/marketing/mass-pieces) · สิทธิ์: ดู tasks.view · แก้ tasks.edit · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { loadUiConfigList, postUiConfigList, type UiConfigListCfg } from "@/lib/ui-config-list-server";
import { MASS_RECIPES_KEY, RECIPE_RULES, normalizeRecipes, type MassRecipe } from "@/lib/marketing/mass-pieces";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CFG: UiConfigListCfg<MassRecipe> = {
  ...RECIPE_RULES, key: MASS_RECIPES_KEY, entityType: "content_mass_recipe", normalize: normalizeRecipes,
  strip: (x) => ({ name: x.name, name_en: x.name_en ?? null, share: x.share, links: (x.links ?? []).map((g) => g.join(" + ")).join(", "), pieces: Object.entries(x.pieces).map(([k, f]) => `${k}:${f.n}/${f.unit}`).join(", ") }),
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  return NextResponse.json({ data: await loadUiConfigList(CFG), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  return postUiConfigList(request, CFG, "recipe");
}
