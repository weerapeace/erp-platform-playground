import { describe, expect, it } from "vitest";
import type { LayPiece } from "@/lib/fabric-lay";
import { boxGeometry, boxLayout, clean3d, decimate, guessRot, matchMeshes, meshBaseName, meshCopies, meshPiece, normUv, packModel, turnUv, unitScale, unpackModel, MESH_FABRIC, isOwnMesh, meshFill, meshTwins, rematchByShape } from "@/lib/fabric-lay-3d";

const rect = (id: string, name: string, w: number, h: number, part: LayPiece["part"], count = 1): LayPiece =>
  ({ id, name, part, count, mirror: false, allow: 0, src: "rect", shape: { k: "rect", x: 0, y: 0, w, h } });

describe("กระเป๋า 3D — จับคู่ชิ้นจาก CLO3D", () => {
  const pieces = [rect("pf", "Front", 30, 25, "front", 2), rect("ps", "Side", 10, 25, "side", 2), rect("pb", "Bottom", 30, 10, "bottom")];

  it("ตัดท้ายชื่อที่ CLO ใส่มา", () => {
    expect(meshBaseName("Front_1")).toBe("Front");
    expect(meshBaseName("Front.001")).toBe("Front");
    expect(meshBaseName("Side_Mesh")).toBe("Side");
    expect(meshBaseName("Bottom (2)")).toBe("Bottom");
  });

  it("เดาหน่วยไฟล์จากพื้นที่ (เมตร → ×100)", () => {
    expect(unitScale(0.075, 750).scale).toBe(100);
    expect(unitScale(75000, 750).scale).toBe(0.1);
    expect(unitScale(750, 750)).toEqual({ scale: 1, diff: 0 });
  });

  it("ชื่อตรงก่อน · ไม่มีชื่อ = เดาจากพื้นที่ · ชิ้นตัด ×2 รับได้ 2 ชิ้น", () => {
    const r = matchMeshes([
      { name: "Front_1", area: 0.075 }, { name: "Front_2", area: 0.075 },
      { name: "Pattern_7", area: 0.025 }, { name: "Pattern_8", area: 0.025 }, { name: "Pattern_9", area: 0.03 },
    ], pieces);
    expect(r.scale).toBe(100);
    expect(r.meshes.map((m) => m.piece)).toEqual(["pf", "pf", "ps", "ps", "pb"]);
    expect(r.meshes[0].by).toBe("name");
    expect(r.meshes[2].by).toBe("area");
    expect(meshCopies(r.meshes)).toEqual([0, 1, 0, 1, 0]);
  });

  it("ขนาดต่างกันมาก = ไม่เดา", () => {
    const r = matchMeshes([{ name: "Front", area: 750 }, { name: "Pattern_1", area: 5 }], pieces);
    expect(r.meshes[1].piece).toBeUndefined();
  });

  it("หาชิ้นไซส์อื่นจากชื่อ", () => {
    expect(meshPiece({ piece: "zz", pname: "Side" }, pieces)?.id).toBe("ps");
    expect(meshPiece({ piece: "none" }, pieces)).toBeNull();
  });

  it("ตั้ง ↔ นอน = หมุน 90°", () => {
    expect(guessRot(10, 30, 30, 10)).toBe(1);
    expect(guessRot(30, 10, 30, 10)).toBe(0);
    expect(guessRot(10, 10, 12, 10)).toBe(0);
  });

  it("เก็บค่าในแบบตัด: ตัดค่าเสีย", () => {
    expect(clean3d({ file: "bad key!", scale: 100, meshes: [] })).toBeNull();
    const c = clean3d({ file: "fabric-lay/a.json", src: "bag.glb", bytes: 1000, scale: 100, diff: 3.14159, meshes: [{ name: "Front", area: 750, piece: "pf", rot: 1, flip: true, by: "name" }, { name: "x", area: 1, piece: "../hack", rot: 7 }] });
    expect(c?.diff).toBe(3.1);
    expect(c?.meshes[0]).toEqual({ name: "Front", area: 750, piece: "pf", rot: 1, flip: true, by: "name" });
    expect(c?.meshes[1]).toEqual({ name: "x", area: 1 });
  });
});

describe("กระเป๋า 3D — ไฟล์รูปทรง", () => {
  const pos = new Float32Array([0, 0, 0, 0.3, 0, 0, 0.3, 0.25, 0, 0, 0.25, 0]);
  const idx = new Uint32Array([0, 1, 2, 0, 2, 3]);

  it("UV 0–1 ในกรอบชิ้น (ไม่มี UV = ฉายลงระนาบ · ด้านบนของชิ้น = v 0)", () => {
    const n = normUv(pos, null);
    expect(n.w).toBeCloseTo(0.3);
    expect(n.uv[2 * 2 + 1]).toBeCloseTo(0);   // จุดบน (y สูงสุด) = v 0
    expect(n.uv[0 * 2 + 1]).toBeCloseTo(1);
  });

  it("เก็บ → อ่านกลับ ได้ตำแหน่ง ซม. ใกล้เดิม", () => {
    const n = normUv(pos, null);
    const back = unpackModel(JSON.parse(JSON.stringify(packModel([{ name: "Front", pos, uv: n.uv, idx, uvBox: [n.w, n.h] }], 100))));
    expect(back[0].pos[3]).toBeCloseTo(30, 2);
    expect(back[0].pos[7]).toBeCloseTo(25, 2);
    expect(Array.from(back[0].idx)).toEqual([0, 1, 2, 0, 2, 3]);
  });

  it("ลดจุด: จุดที่ชิดกันรวมเป็นจุดเดียว · สามเหลี่ยมแบนหายไป", () => {
    const p = new Float32Array([0, 0, 0, 0.01, 0, 0, 1, 0, 0, 0, 1, 0]);
    const d = decimate(p, new Float32Array(8), new Uint32Array([0, 1, 3, 1, 2, 3]), 0.5);
    expect(d.pos.length / 3).toBe(3);
    expect(d.idx.length).toBe(3);
  });

  it("หมุน/พลิก UV", () => {
    const uv = new Float32Array([0, 0]);
    expect(Array.from(turnUv(uv, 0, true))).toEqual([1, 0]);
    expect(Array.from(turnUv(uv, 2))).toEqual([1, 1]);
  });

  it("ทรงกล่องอัตโนมัติ: หน้า/หลัง/ข้าง×2/ก้น + หูหิ้ว 2 ข้าง", () => {
    const L = boxLayout([rect("pf", "Front", 30, 25, "front", 2), rect("ps", "Side", 10, 25, "side", 2), rect("pb", "Bottom", 30, 10, "bottom"), rect("ph", "Handle", 3, 40, "handle", 2)]);
    expect(L).not.toBeNull();
    expect(L!.w).toBeCloseTo(30); expect(L!.d).toBeCloseTo(10);
    const g = boxGeometry(L!);
    expect(g.map((x) => x.key)).toEqual(["front", "back", "left", "right", "bottom", "handle0", "handle1"]);
    expect(g.find((x) => x.key === "back")!.copy).toBe(1);
    expect(boxLayout([rect("ph", "Handle", 3, 40, "handle")])).toBeNull();
  });
});

describe("แสง 3D", () => {
  it("kelvinRgb: อุ่น = แดงมากกว่าน้ำเงิน · เย็น = น้ำเงินเต็ม", async () => {
    const { kelvinRgb } = await import("@/lib/fabric-lay-3d");
    const w = kelvinRgb(3000), c = kelvinRgb(9000), n = kelvinRgb(6500);
    expect(w[0]).toBe(1); expect(w[2]).toBeLessThan(0.7);
    expect(c[2]).toBe(1); expect(c[0]).toBeLessThan(0.9);
    expect(Math.min(...n)).toBeGreaterThan(0.95);
  });
  it("cleanLight: ค่าเพี้ยน → ค่าตั้งต้น · ทิศเกินวง → ดึงกลับ", async () => {
    const { cleanLight, DEFAULT_LIGHT } = await import("@/lib/fabric-lay-3d");
    expect(cleanLight(null)).toEqual(DEFAULT_LIGHT);
    const l = cleanLight({ dx: 1, dy: 1, power: 9, kelvin: 100, bg: "x", preset: "warm" });
    expect(Math.hypot(l.dx, l.dy)).toBeCloseTo(1); expect(l.power).toBe(2); expect(l.kelvin).toBe(2700); expect(l.bg).toBe("grey"); expect(l.preset).toBe("warm");
  });
});

describe("กระเป๋า 3D — จับคู่ใหม่จากรูปทรง", () => {
  it("เดาจากพื้นที่ + สัดส่วน · เก็บที่คนเลือกไว้ · ชิ้นเล็กแยกได้", async () => {
    const { rematchByShape, tinyMeshes } = await import("@/lib/fabric-lay-3d");
    const pieces = [rect("pf", "หน้า", 40, 30, "front", 2), rect("ph", "หู", 60, 4, "handle", 2), rect("pb", "ก้น", 40, 12, "bottom")];
    const meshes = [
      { name: "m0", area: 1210 }, { name: "m1", area: 240, piece: "ph", by: "user" as const },
      { name: "m4", area: 3 }, { name: "m2", area: 245 }, { name: "m3", area: 470 },
    ];
    const r = rematchByShape(meshes, [40 / 30, 1.3, 1, 15, 3.3], pieces);
    expect(r.meshes[0].piece).toBe("pf");
    expect(r.meshes[1].piece).toBe("ph");       // คนเลือกเอง = ไม่แตะ
    expect(r.meshes[3].piece).toBe("ph");
    expect(r.meshes[4].piece).toBe("pb");
    expect(r.meshes[2].piece).toBeUndefined();  // เล็กเกิน ไม่เดา
    expect(tinyMeshes(r.meshes)).toEqual([2]);
  });
});

describe("กระเป๋า 3D — ชั้นคู่ของ CLO (ผิวนอก/ผิวใน/ขอบ)", () => {
  it("ผิวในกับขอบ ตามชั้นที่จับคู่แล้ว · ชิ้นอื่นไม่ตาม", async () => {
    const { meshTwins } = await import("@/lib/fabric-lay-3d");
    const m = [
      { area: 2265, piece: "back" }, { area: 2253 }, { area: 4.5 },
      { area: 2265, piece: "front" }, { area: 2253 }, { area: 4.4 },
      { area: 131 }, { area: 132 }, { area: 13 },
    ];
    expect(meshTwins(m)).toEqual([null, 0, 0, null, 3, 3, null, null, null]);
  });
});

describe("กระเป๋า 3D — ผิวคู่ของ CLO (ผ้าผืนเดียว 2 ด้าน)", () => {
  it("จับทั้งคู่ = โชว์ด้านที่หัน · ตัวหนึ่งไม่จับ/ไม่ใช่ผ้า = ซ่อนตัวนั้น · ไม่ใช่คู่ = ปกติ", async () => {
    const { meshSides } = await import("@/lib/fabric-lay-3d");
    const m = [
      { area: 2265, piece: "front" }, { area: 2253, piece: "bottom" }, { area: 4.4 },
      { area: 4835, piece: "none" }, { area: 4811, piece: "bottom" }, { area: 5.6 },
      { area: 2265, piece: "back" }, { area: 2253 }, { area: 4 },
      { area: 131 }, { area: 132 }, { area: 13 },
    ];
    expect(meshSides(m)).toEqual(["front", "front", null, "hide", null, null, null, "hide", null, null, null, null]);
  });
});

describe("กระเป๋า 3D — ชิ้นซ้าย/ขวาเท่ากันที่เรียงติดกัน ไม่ใช่ผิวใน (Kelly 20 · 2026-12-23)", () => {
  it("อยู่คนละที่ = โชว์ทั้งสองชิ้น · อยู่ที่เดียวกัน = ผิวคู่เหมือนเดิม", async () => {
    const { meshSides, meshTwins, pairByPlace } = await import("@/lib/fabric-lay-3d");
    const at = (x: number) => ({ pos: [x, 0, 0, x, 10, 0, x, 0, 8] });
    const pair = pairByPlace([at(-10), at(10), at(30), at(30.1)]);
    const both = [{ area: 80, piece: "l" }, { area: 80, piece: "r" }, { area: 50, piece: "a" }, { area: 50, piece: "b" }];
    expect(meshSides(both, pair)).toEqual([null, null, "front", "front"]);
    const one = [{ area: 80, piece: "l" }, { area: 80 }, { area: 50, piece: "a" }, { area: 50 }];
    expect(meshTwins(one, pair)).toEqual([null, null, null, 2]);
    expect(meshSides(one, pair)).toEqual([null, null, null, "hide"]);
  });
});

describe("กระเป๋า 3D — ผิวไหนหันออก", () => {
  it("outwardShare: สามเหลี่ยมหันออกจากจุดกลาง = 1 · หันเข้า = 0", async () => {
    const { outwardShare } = await import("@/lib/fabric-lay-3d");
    const pos = [0, 0, 1, 1, 0, 1, 0, 1, 1];
    expect(outwardShare(pos, [0, 1, 2], [0, 0, 0])).toBe(1);
    expect(outwardShare(pos, [0, 2, 1], [0, 0, 0])).toBe(0);
  });
});

describe("แก้ 2026-12-17: หน่วยตอนยังไม่มีชิ้นแบบ · ชั้นตาม CLO ไม่แย่งชิ้น · ชิ้นโค้ง 2 จุด", () => {
  it("เดาหน่วยจากขนาดกระเป๋า (ม. / ซม. / มม.)", async () => {
    const { unitFromSpan } = await import("@/lib/fabric-lay-3d");
    expect(unitFromSpan(0.42)).toBe(100);
    expect(unitFromSpan(42)).toBe(1);
    expect(unitFromSpan(12)).toBe(1);
    expect(unitFromSpan(420)).toBe(0.1);
  });
  it("ยังไม่มีชิ้นแบบ + ไฟล์ ซม. = หน่วย 1 (เดิมเดา 100 พื้นที่เกิน 10,000 เท่า)", () => {
    expect(matchMeshes([{ name: "Cloth_mesh", area: 1395 }], [], 47).scale).toBe(1);
    expect(matchMeshes([{ name: "Cloth_mesh", area: 0.1395 }], [], 0.47).scale).toBe(100);
  });
  it("ชั้นตามของ CLO (ผิวใน + ขอบหนา) ไม่ถูกเดาเป็นชิ้นแบบ", async () => {
    const { layerFollowers } = await import("@/lib/fabric-lay-3d");
    const ms = [{ area: 1395 }, { area: 1391 }, { area: 8 }, { area: 58 }, { area: 57 }, { area: 1 }];
    expect(layerFollowers(ms)).toEqual([false, true, true, false, true, true]);
    expect(layerFollowers([{ area: 100 }, { area: 300 }, { area: 50 }])).toEqual([false, false, false]);
    const sq = (s: number) => ({ k: "rect" as const, x: 0, y: 0, w: s, h: s });
    const pieces = [
      { id: "big", name: "แผงหน้า", shape: sq(37.35), holes: [], count: 1, allow: 0 },
      { id: "tiny", name: "ชิ้นเล็ก", shape: sq(2.83), holes: [], count: 1, allow: 0 },
    ] as unknown as Parameters<typeof matchMeshes>[1];
    const r = matchMeshes([{ name: "Cloth_mesh", area: 1395 }, { name: "Cloth_mesh_1", area: 1391 }, { name: "Cloth_mesh_2", area: 8 }], pieces, 42);
    expect(r.meshes.map((m) => m.piece ?? null)).toEqual(["big", null, null]);
  });
  it("ชิ้นโค้ง 2 จุดจาก PDF ผ่าน · เส้นตรง 2 จุดไม่ผ่าน", async () => {
    const { cleanShape } = await import("@/lib/pattern-shape");
    expect(cleanShape({ k: "path", nodes: [{ x: 9.811, y: 8.088 }, { x: 0, y: 0, ix: 9.951, iy: 0.65 }] })).not.toBeNull();
    expect(cleanShape({ k: "path", nodes: [{ x: 9.811, y: 8.088 }, { x: 0, y: 0 }] })).toBeNull();
  });
});

describe("แก้ 2026-12-17 รอบ 2: ไฟล์ CLO ที่มีด้ายเย็บเยอะ", () => {
  it("ชื่อด้ายเย็บ / ก้อนรองทรง = ไม่ใช่ชิ้นผ้า · ชิ้นผ้าปกติผ่าน", async () => {
    const { NOT_CLOTH } = await import("@/components/fabric-lay/bag3d-build");
    expect(NOT_CLOTH.test("Topstitch_1938623 BakedInstancedTrim_5770495")).toBe(true);
    expect(NOT_CLOTH.test("Obj_Avatar_Shape 3D_Shape_01")).toBe(true);
    expect(NOT_CLOTH.test("Cloth_mesh_3 Cloth")).toBe(false);
  });
});

describe("แก้ 2026-12-17 รอบ 3: ขอบหูหิ้ว/สาย 3.5–6%", () => {
  it("ไฟล์ B-50 จริง = ไฟล์ CLO · ผิวในทุกชิ้นเป็นชั้นตาม", async () => {
    const { layerFollowers } = await import("@/lib/fabric-lay-3d");
    const A = [603.8, 602.4, 9.5, 1710.2, 1703.6, 6.4, 1351, 1343.9, 11.5, 1928.2, 1919.6, 2.3, 915.4, 914, 11.9, 912.5, 911.3, 11.8, 157.6, 131.6, 23, 37.8, 28.6, 5.9, 37.9, 28.9, 5.9, 38.2, 28.9, 5.9, 38, 28.8, 5.9, 267.6, 262, 9.5, 305.1, 299.8, 12.3, 94.1, 93.7, 5.6, 104.1, 103.6, 5.9, 138];
    const f = layerFollowers(A.map((area) => ({ area })));
    for (const i of [1, 4, 7, 10, 13, 16, 34, 37, 40, 43]) expect(f[i]).toBe(true);
    for (const i of [0, 3, 6, 9, 12, 15]) expect(f[i]).toBe(false);
  });
});

describe("กระเป๋า 3D — ผ้าที่ไม่มีชิ้นแบบตัด (2026-12-17)", () => {
  const pieces = [rect("pf", "Front", 30, 25, "front", 2)];
  it("เก็บค่า fabric + ผ้าที่เลือก · ผ้าลาย = ไม่ต้องเก็บ", () => {
    const c = clean3d({ file: "fabric-lay/a.json", scale: 1, meshes: [
      { name: "a", area: 10, piece: MESH_FABRIC, fill: { kind: "group", group: "g1" } },
      { name: "b", area: 10, piece: MESH_FABRIC, fill: { kind: "fabric" } },
      { name: "c", area: 10, piece: "pf", fill: { kind: "plain", color: "#ff0000" } },
    ] })!;
    expect(c.meshes[0]).toMatchObject({ piece: "fabric", fill: { kind: "group", group: "g1" } });
    expect(c.meshes[1].fill).toBeUndefined();
    expect(meshFill(c.meshes[1])).toEqual({ kind: "fabric" });
    expect(c.meshes[2].fill).toBeUndefined();
  });
  it("ไม่ผูกชิ้นแบบตัด · ไม่นับเป็นสำเนาชิ้น · จับคู่อัตโนมัติไม่ทับ", () => {
    const ms = [{ name: "a", area: 750, piece: MESH_FABRIC, by: "user" as const }, { name: "b", area: 750 }];
    expect(meshPiece(ms[0], pieces)).toBeNull();
    expect(isOwnMesh(ms[0])).toBe(true);
    expect(meshCopies([{ piece: MESH_FABRIC }, { piece: "pf" }, { piece: "pf" }])).toEqual([0, 0, 1]);
    const r = rematchByShape(ms, [1.2, 1.2], pieces);
    expect(r.meshes[0].piece).toBe(MESH_FABRIC);
  });
  it("ผิวในที่ติดกับชิ้นผ้าไม่มีชิ้น = ตามชิ้นหลัก", () => {
    expect(meshTwins([{ piece: MESH_FABRIC, area: 100 }, { area: 99 }])).toEqual([null, 0]);
  });
});

describe("วัสดุ 3D ของกลุ่มวัสดุ / อะไหล่ (2026-12-18)", () => {
  it("ไม่ตั้ง = ค่าเดิม", async () => {
    const { look3dMat, DEFAULT_MAT } = await import("@/lib/fabric-lay-3d");
    expect(look3dMat(undefined)).toEqual(DEFAULT_MAT);
  });
  it("ผิวหนังเงา เงากว่าแคนวาส · ตั้งความเงาเองชนะผิว · ความสว่าง = คูณสี", async () => {
    const { look3dMat } = await import("@/lib/fabric-lay-3d");
    expect(look3dMat({ finish: "glossy" }).rough).toBeLessThan(look3dMat({ finish: "canvas" }).rough);
    expect(look3dMat({ finish: "canvas", gloss: 100 }).rough).toBeCloseTo(0.15);
    expect(look3dMat({ bright: 30 }).bright).toBeCloseTo(1.3);
  });
  it("อะไหล่: เงา = โลหะลื่น · รมดำ = เข้มลง", async () => {
    const { hwMat } = await import("@/lib/fabric-lay-3d");
    expect(hwMat(undefined).metal).toBe(1);
    expect(hwMat("antique").bright).toBeLessThan(1);
  });
  it("ค่าที่บันทึกถูกกรอง (เกินช่วง / ผิวแปลก)", async () => {
    const { cleanLook3d, cleanHardware, cleanGroupOverrides } = await import("@/lib/fabric-lay");
    expect(cleanLook3d({ finish: "x", bright: 99, gloss: -5 })).toEqual({ bright: 50, gloss: 0 });
    expect(cleanLook3d({})).toBeUndefined();
    expect(cleanHardware({ color: "#C0C4C8", th: "เงิน", en: "silver", finish: "antique" })?.finish).toBe("antique");
    expect(cleanHardware({ color: "#c0c4c8", finish: "gold" })?.finish).toBeUndefined();
    expect(cleanGroupOverrides({ g1: { color: "#111111", look: { finish: "velvet" } } })?.g1.look).toEqual({ finish: "velvet" });
  });
});

describe("มุม 3D ในใบตัด (bag.print3d · 2026-12-18)", () => {
  it("เก็บรูปได้ไม่เกิน 6 · กรองค่าแปลก · ไม่มีรูป = ไม่เก็บ", async () => {
    const { cleanPrint3d } = await import("@/lib/fabric-lay");
    expect(cleanPrint3d({ shots: ["a.jpg", "", "b c", "c.jpg"], size: "l", noShape: true })).toEqual({ shots: ["a.jpg", "c.jpg"], size: "l", noShape: true });
    expect(cleanPrint3d({ shots: Array.from({ length: 9 }, (_, i) => `k${i}.jpg`) })?.shots).toHaveLength(6);
    expect(cleanPrint3d({ shots: [], size: "l" })).toBeUndefined();
    expect(cleanPrint3d({ shots: ["a.jpg"], size: "x", noShape: "yes" })).toEqual({ shots: ["a.jpg"] });
  });
});
