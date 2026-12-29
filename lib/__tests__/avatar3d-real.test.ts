import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.mock("@/lib/r2", () => ({ r2HeadSize: async () => null, r2MoveToTrash: async () => null }));
import { A3D_KINDS, A3D_ID } from "@/lib/avatar3d";
import { REAL3D_KIT, REAL3D_NOW_ID, REAL3D_PART, REAL3D_PERM, real3dFileKey, real3dParts } from "@/lib/avatar3d-real";
import { canReal3d, listItems } from "@/lib/avatar3d-server";

const row = (id: string, kind: string) => ({ id, kind, name: null, data: { a: 1 }, rev: 1, bytes: 0, file_up: null, file_parts: null, deleted_at: null, updated_at: "2026-12-29" });
/** ฐานข้อมูลปลอม: ทุกคำสั่งต่อกันได้ จบที่ผลเดียว · จำตัวกรองไว้ตรวจ */
function db(result: unknown, seen: [string, unknown][] = []) {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "order", "is", "gt", "not", "delete"]) q[k] = () => q;
  q.eq = (c: string, v: unknown) => { seen.push([c, v]); return q; };
  q.maybeSingle = async () => result; q.then = (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok);
  return { from: () => q } as unknown as Parameters<typeof listItems>[0];
}

describe("โหมด 3D สมจริง", () => {
  it("เปิดเฉพาะคนที่มีแถว grant ของตัวเอง (ไม่มีแถว / revoke / อ่านไม่ได้ = ไม่เปิด)", async () => {
    const seen: [string, unknown][] = [];
    expect(await canReal3d(db({ data: { mode: "grant" }, error: null }, seen), "u1")).toBe(true);
    expect(seen).toEqual([["user_id", "u1"], ["permission_key", REAL3D_PERM]]);
    expect(await canReal3d(db({ data: null, error: null }), "u1")).toBe(false);
    expect(await canReal3d(db({ data: { mode: "revoke" }, error: null }), "u1")).toBe(false);
    expect(await canReal3d(db({ data: { mode: "grant" }, error: { code: "500" } }), "u1")).toBe(false);
  });
  it("ของโหมดนี้ไม่ปนกับตุ๊กตา 3D เดิม", async () => {
    const rows = { data: [row("look", "look"), row("abc", "slot"), row(REAL3D_NOW_ID, "real")], error: null };
    const old = await listItems(db(rows), "u1"), real = await listItems(db(rows), "u1", true);
    expect("items" in old && old.items.map((r) => r.id)).toEqual(["look", "abc"]);
    expect("items" in real && real.items.map((r) => r.id)).toEqual([REAL3D_NOW_ID]);
  });
  it("ทะเบียนไฟล์ครบ และฐานข้อมูลรับชนิดเดียวกับในโค้ด", () => {
    expect(REAL3D_KIT.version).toMatch(/^[0-9a-f]{12}$/); expect(real3dFileKey()).toContain(REAL3D_KIT.version);
    expect(real3dParts() * REAL3D_PART).toBeGreaterThanOrEqual(REAL3D_KIT.bytes); expect((real3dParts() - 1) * REAL3D_PART).toBeLessThan(REAL3D_KIT.bytes);
    expect(REAL3D_NOW_ID).toMatch(A3D_ID);
    const sql = readFileSync("supabase/migrations/202702290100_avatar3d_real.sql", "utf8"), list = /kind in \(([^)]+)\)/.exec(sql)![1].split(",").map((x) => x.trim().replace(/'/g, ""));
    expect(list).toEqual([...A3D_KINDS]);
  });
});
