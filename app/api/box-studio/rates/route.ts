/** 💰 Box Studio — ตารางราคา: GET (สิทธิ์ box_studio.cost_view) · POST (box_studio.cost_edit) · ดู _resource.ts */
import { NextRequest, NextResponse } from "next/server";
import { createHandler, listHandler } from "@/lib/crud-resource-api";
import { RATES } from "./_resource";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> { return listHandler(RATES, request); }
export async function POST(request: NextRequest): Promise<NextResponse> { return createHandler(RATES, request); }
