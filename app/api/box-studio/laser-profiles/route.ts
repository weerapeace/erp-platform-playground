/** 📦 Box Studio — ค่าเครื่องตัดเลเซอร์: GET (box_studio.view) · POST (box_studio.edit) · ดู _resource.ts */
import { NextRequest, NextResponse } from "next/server";
import { createHandler, listHandler } from "@/lib/crud-resource-api";
import { LASER_PROFILES } from "./_resource";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> { return listHandler(LASER_PROFILES, request); }
export async function POST(request: NextRequest): Promise<NextResponse> { return createHandler(LASER_PROFILES, request); }
