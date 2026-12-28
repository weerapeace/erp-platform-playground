/**
 * /api/content-calendar/piece-types — ประเภทชิ้นงานของแผน Mass (ใช้ร่วมทั้งทีม)
 * GET → { data } (รวมที่ลบไว้ · ฝั่งหน้าจอกรองเอง)
 * POST { action: "save", piece } | { action: "remove"|"restore", id } | { action: "reorder", ids }
 * ที่เก็บ = ui_config (lib/marketing/mass-pieces) · สิทธิ์: ดู tasks.view · แก้ tasks.edit · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { loadUiConfigList, postUiConfigList, type UiConfigListCfg } from "@/lib/ui-config-list-server";
import { PIECE_TYPES_KEY, PIECE_TYPE_RULES, normalizePieceTypes, type PieceType } from "@/lib/marketing/mass-pieces";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CFG: UiConfigListCfg<PieceType> = {
  ...PIECE_TYPE_RULES, key: PIECE_TYPES_KEY, entityType: "content_piece_type", normalize: normalizePieceTypes,
  strip: (x) => ({ platform: x.platform, name: x.name, name_en: x.name_en ?? null, kind: x.kind, ratios: x.ratios, regular: !!x.regular }),
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  return NextResponse.json({ data: await loadUiConfigList(CFG), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  return postUiConfigList(request, CFG, "piece");
}
