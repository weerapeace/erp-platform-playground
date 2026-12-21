/** 📦 Box Studio — ตารางวัสดุรายแถว: GET / PATCH / DELETE (ลบเก็บไว้ก่อน · ?hard=1 ลบถาวร) · ดู ../_resource.ts */
import { NextRequest, NextResponse } from "next/server";
import { deleteHandler, getHandler, patchHandler } from "@/lib/crud-resource-api";
import { MATERIALS } from "../_resource";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };
export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> { const { id } = await ctx.params; return getHandler(MATERIALS, request, id); }
export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> { const { id } = await ctx.params; return patchHandler(MATERIALS, request, id); }
export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> { const { id } = await ctx.params; return deleteHandler(MATERIALS, request, id); }
