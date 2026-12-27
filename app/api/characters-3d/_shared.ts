/** 🧍 ตัวละคร 3D — ของใช้ร่วมของ API /api/characters-3d/* */
import { NextResponse } from "next/server";
import { cleanLook } from "@/lib/characters-3d";

export const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LOOK_COLS = "id, character_key, name, look, thumb, version, created_by, updated_by, is_active, created_at, updated_at, deleted_at";
export const lookRow = (row: Record<string, unknown>) => ({ ...row, look: cleanLook(row.look) ?? {} });
