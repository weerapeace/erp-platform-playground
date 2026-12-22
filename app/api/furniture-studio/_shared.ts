/** 🪑 Furniture Studio — ของใช้ร่วมของ API /api/furniture-studio/* */
import { NextResponse } from "next/server";
import { cleanDoc, type FurnDoc } from "@/lib/furniture-studio";

export const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DESIGN_COLS = "id, name, note, kind, doc, version, created_by, updated_by, is_active, created_at, updated_at, deleted_at";
const MAX_DOC_BYTES = 300_000;

/** ตรวจแบบที่ส่งมา (ขนาดไม่เกิน · ทำความสะอาดด้วยสูตรกลาง) */
export function readDoc(raw: unknown): { ok: true; doc: FurnDoc } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "แบบไม่ถูกต้อง" };
  if (JSON.stringify(raw).length > MAX_DOC_BYTES) return { ok: false, error: "แบบใหญ่เกินไป (แผ่นที่เพิ่มเองมากเกิน)" };
  return { ok: true, doc: cleanDoc(raw) };
}

/** แถวที่ส่งกลับหน้าจอ: doc ทำความสะอาดแล้วเสมอ */
export const designRow = (row: Record<string, unknown>) => ({ ...row, doc: cleanDoc(row.doc) });

/** ชื่อ/โน้ต/ถังขยะ — ตรวจและคืน patch (ไม่แตะ doc) */
export function cleanMeta(body: Record<string, unknown>, partial: boolean): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined || !partial) {
    const n = typeof body.name === "string" ? body.name.trim() : "";
    if (!n) return { ok: false, error: "ตั้งชื่อแบบก่อน" };
    patch.name = n.slice(0, 120);
  }
  if (body.note !== undefined) patch.note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 2000) : null;
  if (body.is_active !== undefined) patch.is_active = body.is_active === true;
  return { ok: true, patch };
}
