/** 📦 Box Studio — ตารางวัสดุ: GET (box_studio.view) · POST (สิทธิ์แก้ของทรัพยากร) · ดู _resource.ts */
import { NextRequest, NextResponse } from "next/server";
import { createHandler, listHandler } from "@/lib/crud-resource-api";
import { MATERIALS } from "./_resource";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> { return listHandler(MATERIALS, request); }
export async function POST(request: NextRequest): Promise<NextResponse> { return createHandler(MATERIALS, request); }
