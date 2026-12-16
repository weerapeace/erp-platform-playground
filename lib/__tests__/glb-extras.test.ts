import { describe, expect, it } from "vitest";
import { cleanExtras, mergeExtras, readGlbJson, writeGlb } from "@/lib/glb-writer";

const tri = () => new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);

describe("ข้อมูลกำกับ (glTF extras) ในไฟล์โมเดลที่อัปโหลด", () => {
  it("ล้างค่า: เก็บข้อความ/ตัวเลข/รายการ · ตัดฟังก์ชัน วัตถุโปรแกรม ค่าเสีย และคีย์ของตัวอ่านไฟล์", () => {
    class Obj3D { x = 1; }
    const c = cleanExtras({ code: "STRAP-01", qty: 2, ok: true, tags: ["หนัง", 3], fn: () => 1, obj: new Obj3D(), nan: NaN, gltfExtensions: { a: 1 }, nested: { mat: "PU" }, empty: {} });
    expect(c).toEqual({ code: "STRAP-01", qty: 2, ok: true, tags: ["หนัง", 3], nested: { mat: "PU" } });
    expect(cleanExtras({})).toBeUndefined();
    expect(cleanExtras(null)).toBeUndefined();
    expect(cleanExtras("x")).toBeUndefined();
    expect(cleanExtras({ big: "x".repeat(2000), more: Array.from({ length: 30 }, () => "y".repeat(2000)) })).toBeUndefined();   // ใหญ่เกิน 32 KB
  });
  it("รวมจากกลุ่มแม่ลงชิ้น: ตัวล่างทับตัวบน", () => {
    expect(mergeExtras([{ part: "body", mat: "PU" }, null, { mat: "หนังแท้" }])).toEqual({ part: "body", mat: "หนังแท้" });
    expect(mergeExtras([{}, undefined])).toBeUndefined();
  });
  it("เขียนลงไฟล์ .glb: ทั้งโมเดล → โหนดบนสุด · ชิ้น → โหนดชิ้น · วัสดุ → วัสดุ", () => {
    const bytes = writeGlb({
      name: "bag", images: [], extras: { sku: "BAG-1" },
      materials: [{ color: [1, 1, 1, 1], metallic: 0, roughness: 1, alphaMode: "OPAQUE", doubleSided: false, extras: { supplier: "A" } }],
      meshes: [
        { name: "strap", positions: tri(), material: 0, extras: { code: "STRAP-01", _path: "bag/top" } },
        { name: "body", positions: tri(), material: 0 },
      ],
    });
    const j = readGlbJson(bytes) as { nodes: { name: string; extras?: unknown }[]; materials: { extras?: unknown }[] };
    expect(j.nodes[0].extras).toEqual({ sku: "BAG-1" });
    expect(j.nodes[1]).toMatchObject({ name: "strap", extras: { code: "STRAP-01", _path: "bag/top" } });
    expect(j.nodes[2].extras).toBeUndefined();
    expect(j.materials[0].extras).toEqual({ supplier: "A" });
  });
  it("ไม่มีข้อมูลกำกับ = ไฟล์เหมือนเดิม (ไม่มีคีย์ extras)", () => {
    const bytes = writeGlb({ name: "m", images: [], materials: [], meshes: [{ name: "a", positions: tri(), material: -1 }] });
    expect(JSON.stringify(readGlbJson(bytes))).not.toContain("extras");
  });
});
