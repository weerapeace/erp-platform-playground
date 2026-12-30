import { describe, expect, it } from "vitest";
import { MATERIALS_3D, cleanFill, cleanLook3d, fillOf, hwMetalOf, type LayGroup, type LayPiece } from "@/lib/fabric-lay";
import { autoPlanName, colorAll, liningOf, matOf, materialAll, materialLabel, meshGroupKeys, nextPlanNo, plainRows, setStyle, withMaterial } from "@/lib/fabric-lay-materials";
import { look3dMat } from "@/lib/fabric-lay-3d";
import { surfaceScale } from "@/components/fabric-lay/surface-tex";

const piece = (id: string, name: string, part: LayPiece["part"], fill?: LayPiece["fill"]): LayPiece =>
  ({ id, name, part, count: 2, mirror: false, allow: 0, src: "rect", shape: { k: "rect", x: 0, y: 0, w: 10, h: 10 }, ...(fill ? { fill } : {}) });
const groups: LayGroup[] = [{ key: "main", name: "หนังหลัก", color: "#1f1f1f" }, { key: "lin", name: "ผ้าซับ", color: "#1f1f1f" }, { key: "none", name: "ไม่ได้ใช้", color: "#ffffff" }] as LayGroup[];
const pieces = [
  piece("front", "หน้า", "front"),
  piece("side", "ข้าง", "side", { kind: "group", group: "main" }),
  piece("strap", "สาย", "strap" as LayPiece["part"], { kind: "plain", color: "#aa0000" }),
];
const leather = withMaterial(null, "leather");

describe("วัสดุตรง ๆ", () => {
  it("แผนเก่า: ผิวเดิมยังอ่านได้", () => {
    expect(matOf({ finish: "glossy" })).toBe("leather");
    expect(matOf({ finish: "canvas" })).toBe("canvas");
    expect(matOf({ finish: "velvet" })).toBeNull();
    expect(matOf(undefined)).toBeNull();
    expect(materialLabel({ finish: "velvet" })).not.toBeNull();
    expect(materialLabel(undefined)).toBeNull();
  });
  it("ทุกวัสดุมีอย่างน้อย 2 ลาย · ลายผิดวัสดุ = ลายแรก · คงความสว่าง", () => {
    for (const m of MATERIALS_3D) expect(m.tex.length).toBeGreaterThanOrEqual(2);
    expect(withMaterial({ bright: 10, gloss: 90 }, "nylon", "ไม่มี")).toEqual({ mat: "nylon", tex: MATERIALS_3D.find((m) => m.key === "nylon")!.tex[0].key, bright: 10 });
  });
  it("ขนาดลาย: ไม่ตั้ง = ครึ่งของเดิม · จำค่าที่ตั้ง · เปลี่ยนวัสดุ = เริ่มใหม่", () => {
    expect(look3dMat(leather).scale).toBe(0.5);
    expect(look3dMat({ ...leather, scale: 120 }).scale).toBe(1.2);
    expect(cleanLook3d({ ...leather, scale: 80 })).toEqual({ ...leather, scale: 80 });
    expect(cleanLook3d({ ...leather, scale: 50 })).toEqual(leather);
    expect(cleanLook3d({ ...leather, scale: 9999 })?.scale).toBe(400);
    expect(cleanLook3d({ ...leather, scale: "x" })).toEqual(leather);
    expect(withMaterial({ ...leather, scale: 80 }, "leather", "leather-smooth").scale).toBe(80);
    expect(withMaterial({ ...leather, scale: 80 }, "canvas").scale).toBeUndefined();
    const all = materialAll({}, pieces, groups, new Set(), { ...leather, scale: 80 });
    expect(fillOf(all, pieces[2], groups)).toMatchObject({ look: { scale: 80 } });
  });
  it("บันทึกแล้ววัสดุไม่หาย (ทั้งกลุ่มและทีละชิ้น)", () => {
    expect(cleanLook3d(leather)).toEqual(leather);
    expect(cleanFill({ kind: "plain", color: "#aa0000", look: leather })).toMatchObject({ color: "#aa0000", look: leather });
  });
  it("แถว = กลุ่มที่ใช้ + ชิ้นสีเอง · ไม่รวมซับในและกลุ่มที่ไม่ได้ใช้", () => {
    const mesh = new Set(["lin"]);
    expect(plainRows({}, pieces, groups, mesh).map((r) => r.key)).toEqual(["g:main", "p:strap"]);
    expect(liningOf({}, pieces, groups, mesh)?.groups).toEqual(["lin"]);
    expect(liningOf({}, pieces, groups)).toBeNull();
  });
  it("ใช้กับทุกชิ้นสีพื้น: วัสดุเปลี่ยน สีเดิม ผ้าลาย/ซับในไม่โดน", () => {
    const mesh = new Set(["lin"]), bag = materialAll({}, pieces, groups, mesh, leather);
    expect(fillOf(bag, pieces[0], groups).kind).toBe("fabric");
    expect(fillOf(bag, pieces[1], groups)).toMatchObject({ color: "#1f1f1f", look: { mat: "leather" } });
    expect(fillOf(bag, pieces[2], groups)).toMatchObject({ color: "#aa0000", look: { mat: "leather" } });
    expect(bag.groups).not.toHaveProperty("lin");
  });
  it("สีเดียวทั้งใบ: วัสดุเดิมอยู่", () => {
    const a = materialAll({}, pieces, groups, new Set(), leather), b = colorAll(a, pieces, groups, new Set(), { color: "#00aa00" });
    for (const p of pieces.slice(1)) expect(fillOf(b, p, groups)).toMatchObject({ color: "#00aa00", look: { mat: "leather" } });
  });
  it("ตั้งสีซับในเฉพาะใบ ไม่แตะแบบตัด", () => {
    const b = setStyle({}, pieces, groups, { groups: ["lin"] }, { color: "#bb8844" });
    expect(b.groups?.lin?.color).toBe("#bb8844");
    expect(groups[1].color).toBe("#1f1f1f");
    expect(b.fills).toBeUndefined();
  });
  it("กลุ่มที่โมเดลใช้ รวมโมเดลตอนเปิด", () => {
    expect([...meshGroupKeys({ meshes: [{ fill: { kind: "group", group: "a" } }], open: { meshes: [{ fill: { kind: "group", group: "b" } }, {}] } })]).toEqual(["a", "b"]);
    expect(meshGroupKeys(null).size).toBe(0);
  });
});

describe("ชื่อแผน / เฉดอะไหล่ / ลายผิว", () => {
  it("แผน 1 > 2 > 3 ไม่ซ้ำเลขเดิม", () => {
    expect(nextPlanNo([])).toBe(1);
    expect(nextPlanNo(["แผน 1", "Plan 4", "แผน ผ้าส้ม", "แผน 9 ใบใหญ่", null])).toBe(5);
    expect(autoPlanName(["แผน 1"], "en")).toBe("Plan 2");
    expect(autoPlanName(["แผน 1"], undefined)).toBe("แผน 2");
  });
  it("เฉดทอง/เงิน + สีเงินของแผนเก่ารู้จัก", () => {
    expect(hwMetalOf("#EAD9A4")?.metal).toBe("gold");
    expect(hwMetalOf("#dfe3e7")?.metal).toBe("silver");
    expect(hwMetalOf("#123456")).toBeNull();
  });
  it("ลายผิวขนาดจริง: แผ่น 10 ซม. ลายซ้ำทุก 2 ซม. = 5 รอบ", () => {
    const [u, v] = surfaceScale([0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3], 2);
    expect(u).toBeCloseTo(5, 1); expect(v).toBeCloseTo(5, 1);
  });
});
