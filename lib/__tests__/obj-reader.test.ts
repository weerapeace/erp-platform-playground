import { describe, expect, it } from "vitest";
import { baseName, parseMtl, parseObj } from "@/lib/obj-reader";

const OBJ = `# ชุดทดสอบ
mtllib pack.mtl
v 0 0 0
v 1 0 0
v 1 1 0
v 0 1 0
vt 0 0
vt 1 0
vt 1 1
vt 0 1
vn 0 0 1
o Tree_01
usemtl leaf
f 1/1/1 2/2/1 3/3/1 4/4/1
usemtl bark
f -4/1/1 -3/2/1 -2/3/1
o Rock_02
g Rock_02
f 1 2 3
f 1 99 3
`;

describe("ตัวอ่าน .obj (คลังโมเดล 3D)", () => {
  const r = parseObj(OBJ);
  it("แยกชิ้นตาม o และแบ่งกลุ่มตามวัสดุ", () => {
    expect(r.mtllibs).toEqual(["pack.mtl"]);
    expect(r.objects.map((o) => o.name)).toEqual(["Tree_01", "Rock_02"]);
    expect(r.objects[0].groups.map((g) => g.material)).toEqual(["leaf", "bark"]);
  });
  it("สี่เหลี่ยม → 2 สามเหลี่ยม · ดัชนีติดลบอ้างจากท้าย", () => {
    const leaf = r.objects[0].groups[0];
    expect(leaf.positions.length).toBe(2 * 3 * 3);
    expect(leaf.uvs!.length).toBe(2 * 3 * 2);
    expect(leaf.normals!.length).toBe(2 * 3 * 3);
    expect(Array.from(r.objects[0].groups[1].positions.slice(0, 3))).toEqual([0, 0, 0]);
  });
  it("หน้าที่อ้างจุดไม่มีจริงถูกข้าม · ไม่มี vn/vt = null", () => {
    const rock = r.objects[1].groups[0];
    expect(rock.positions.length).toBe(9);
    expect(rock.normals).toBeNull();
    expect(rock.uvs).toBeNull();
  });
  it("อ่าน .mtl: สี ความทึบ รูป (ตัดตัวเลือก -bm)", () => {
    const m = parseMtl("newmtl leaf\nKd 0.1 0.5 0.2\nd 0.5\nmap_Kd textures\\leaf 4k.png\nmap_Bump -bm 1.0 leaf_n.png\nnewmtl bark\nKd 0.4");
    expect(m.leaf.color).toEqual([0.1, 0.5, 0.2]);
    expect(m.leaf.opacity).toBe(0.5);
    expect(m.leaf.map).toBe("textures/leaf 4k.png");
    expect(m.leaf.normalMap).toBe("leaf_n.png");
    expect(m.bark.color).toEqual([0.4, 0.4, 0.4]);
    expect(baseName("textures/Leaf%204k.PNG")).toBe("leaf 4k.png");
  });
});
