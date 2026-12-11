import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { writeGlb, readGlbJson } from "@/lib/glb-writer";
import { cleanModel3d, guessCategory, prettyName, sizeToCm, usesFromPlans, M3D_CATEGORIES } from "@/lib/models3d";
import { STORAGE_CATEGORY_PERMISSIONS, categoryViewPermissions } from "@/lib/storage-policy";

const cube = () => ({
  name: "box", material: 0,
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
  indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
});

describe("คลังโมเดล 3D กลาง — ตัวเขียน .glb", () => {
  it("เขียนหัวไฟล์ + JSON + ข้อมูล ถูกรูปแบบ glTF 2.0", () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const bytes = writeGlb({ name: "Tree 01", meshes: [cube()], materials: [{ color: [0.2, 0.6, 0.2, 1], metallic: 0, roughness: 0.9, map: 0, alphaMode: "MASK", alphaCutoff: 0.4, doubleSided: true }], images: [{ bytes: png, mime: "image/png" }] });
    expect(bytes.byteLength % 4).toBe(0);
    const j = readGlbJson(bytes) as Record<string, any>;
    expect(j.asset.version).toBe("2.0");
    expect(j.nodes[0].name).toBe("Tree 01");
    expect(j.meshes[0].primitives[0].attributes).toMatchObject({ POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 });
    expect(j.accessors[0]).toMatchObject({ min: [0, 0, 0], max: [1, 1, 0], count: 4 });
    expect(j.materials[0]).toMatchObject({ alphaMode: "MASK", alphaCutoff: 0.4, doubleSided: true });
    expect(j.images[0].mimeType).toBe("image/png");
    const dv = new DataView(bytes.buffer);
    expect(dv.getUint32(8, true)).toBe(bytes.byteLength);
  });
  it("ไฟล์ที่เขียนเปิดด้วยตัวอ่านจริงของ three r128 ได้ (ขนาด/จำนวนหน้า ถูก)", async () => {
    const ctx: Record<string, unknown> = { console, TextDecoder, setTimeout, Promise, self: {}, window: {}, navigator: { userAgent: "node" } };
    ctx.self = ctx; ctx.window = ctx;
    runInNewContext(readFileSync(join(process.cwd(), "public/vendor/three-r128.min.js"), "utf8").replace(/^/, "var exports=undefined,module=undefined,define=undefined;"), ctx);
    const T = (ctx as any).THREE;
    runInNewContext(readFileSync(join(process.cwd(), "public/vendor/three-r128-gltfloader.js"), "utf8"), ctx);
    const bytes = writeGlb({ name: "Rock", meshes: [cube(), { ...cube(), name: "b", positions: cube().positions.map((v, i) => (i % 3 === 1 ? v + 2 : v)) }], materials: [{ color: [0.5, 0.5, 0.5, 1], metallic: 0, roughness: 1, alphaMode: "OPAQUE", doubleSided: false }], images: [] });
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf: any = await new Promise((res, rej) => new T.GLTFLoader().parse(ab, "", res, rej));
    const s = new T.Vector3(); new T.Box3().setFromObject(gltf.scene).getSize(s);
    expect([s.x, s.y, s.z]).toEqual([1, 3, 0]);
    let meshes = 0; gltf.scene.traverse((o: any) => { if (o.isMesh) meshes++; });
    expect(meshes).toBe(2);
  });
});

describe("คลังโมเดล 3D กลาง — กติกา", () => {
  it("เดาหมวดจากชื่อชิ้น", () => {
    expect(guessCategory("Tree_Big_01")).toBe("plant");
    expect(guessCategory("Bush 3")).toBe("plant");
    expect(guessCategory("Rock_02")).toBe("landscape");
    expect(guessCategory("garment rack")).toBe("shop");
    expect(guessCategory("Office chair")).toBe("furniture");
    expect(guessCategory("forklift")).toBe("equipment");
    expect(guessCategory("Woman")).toBe("character");
    expect(M3D_CATEGORIES).toHaveLength(6);
  });
  it("ชื่อ + ขนาด (เมตร → ซม.)", () => {
    expect(prettyName("Tree_Big-01.glb", "x")).toBe("Tree Big 01");
    expect(prettyName("", "fallback")).toBe("fallback");
    expect(sizeToCm({ x: 1.2, y: 3.5, z: 0.8 })).toEqual({ w: 120, d: 80, h: 350 });
    expect(sizeToCm({ x: 120, y: 350, z: 80 })).toEqual({ w: 120, d: 80, h: 350 });
  });
  it("ตรวจข้อมูลก่อนบันทึก: ชื่อ/ไฟล์ต้องมี · หมวดผิด = เฟอร์ฯ · ราคาเฉพาะคนมีสิทธิ์", () => {
    expect(cleanModel3d({ name: "", model_ref: "sb:erp-files/models3d/a.glb" }, false).ok).toBe(false);
    expect(cleanModel3d({ name: "a", model_ref: "http://x" }, false).ok).toBe(false);
    expect(cleanModel3d({ name: "a", model_ref: "sb:erp-files/../x.glb" }, false).ok).toBe(false);
    const c = cleanModel3d({ name: " ต้นไม้ ", model_ref: "sb:erp-files/models3d/a.glb", category: "zzz", w: 0, price: 999 }, false);
    expect(c.ok && c.patch).toMatchObject({ name: "ต้นไม้", category: "furniture", w: 1 });
    expect(c.ok && "price" in c.patch).toBe(false);
    const p = cleanModel3d({ price: 999, wind: true, set_id: "nope" }, true, true);
    expect(p.ok && p.patch).toEqual({ price: 999, wind: true, set_id: null });
  });
  it("หาที่ใช้จากแผนร้าน", () => {
    const refs = new Set(["sb:erp-files/shop_models/a.glb"]);
    const m = usesFromPlans([{ id: "p1", name: "สาขา 1", data: { items: [{ model: { ref: "sb:erp-files/shop_models/a.glb" } }, { model: { ref: "sb:erp-files/shop_models/a.glb" } }, {}] } }, { id: "p2", name: "x", data: null }], refs);
    expect(m.get("sb:erp-files/shop_models/a.glb")).toEqual([{ kind: "shop_plan", id: "p1", label: "สาขา 1", href: "/misc/shop-planner?plan=p1" }]);
  });
  it("สิทธิ์ไฟล์: คนดูคลังโมเดลเปิดไฟล์โมเดลเดิมของแอปจัดร้านได้ด้วย", () => {
    expect(categoryViewPermissions("models3d")).toEqual(["models3d.view", "shop_planner.view"]);
    expect(categoryViewPermissions("shop_models")).toContain("models3d.view");
    expect(STORAGE_CATEGORY_PERMISSIONS.models3d.upload).toBe("models3d.upload");
  });
});
