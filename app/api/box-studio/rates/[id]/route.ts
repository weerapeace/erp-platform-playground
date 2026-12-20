/** 💰 Box Studio — ราคารายแถว: GET / PATCH / DELETE (ลบเก็บไว้ก่อน · ?hard=1 ลบถาวร) · ดู ../_resource.ts */
import { NextRequest, NextResponse } from "next/server";
import { deleteHandler, getHandler, patchHandler } from "@/lib/crud-resource-api";
import { RATES } from "../_resource";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };
export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> { const { id } = await ctx.params; return getHandler(RATES, request, id); }
export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> { const { id } = await ctx.params; return patchHandler(RATES, request, id); }
export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> { const { id } = await ctx.params; return deleteHandler(RATES, request, id); }
