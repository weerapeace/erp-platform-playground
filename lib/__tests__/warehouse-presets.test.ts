import { describe, expect, it } from "vitest";
import { WH_PRESETS, presetToGroup } from "@/lib/warehouse-presets";
import { libraryEntries, itemsToShopPlan, planToGroup } from "@/lib/warehouse-library";
import { cleanPlanData } from "@/lib/shop-planner";
import { WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";
import { ITEM_DEF, type WhItemKind } from "@/lib/warehouse-layout";

const th = (a: string) => a, en = (_a: string, b: string) => b;

describe("ชุดสำเร็จรูป (รอบ 5 · ข้อเสนอ 7)", () => {
  it("ทุกชิ้นในทุกชุดอ้างของในคลังที่มีจริง · ชื่อไทย/อังกฤษไม่ซ้ำกัน", () => {
    for (const p of WH_PRESETS) {
      expect(p.th).not.toBe(p.en);
      for (const pc of p.pieces) expect(!!WH_CAT_BY_KEY[pc.k] || !!ITEM_DEF[pc.k as WhItemKind], `${p.key}: ${pc.k}`).toBe(true);
    }
  });
  it("ชุด → กลุ่ม: เริ่มที่ 0,0 · กรอบครอบทุกชิ้น · ชื่อตามภาษา · ของบนโต๊ะลอยเท่าความสูงโต๊ะ", () => {
    for (const p of WH_PRESETS) {
      const g = presetToGroup(p.key, th)!;
      expect(g.pieces.length).toBe(p.pieces.length);
      expect(Math.min(...g.pieces.map((x) => x.pos_x))).toBeCloseTo(0, 3);
      expect(Math.min(...g.pieces.map((x) => x.pos_y))).toBeCloseTo(0, 3);
      for (const x of g.pieces) { expect(x.pos_x + x.width).toBeLessThanOrEqual(g.w + 1e-6); expect(x.pos_y + x.depth).toBeLessThanOrEqual(g.d + 1e-6); }
      expect(g.src).toBe(`preset:${p.key}`);
    }
    const pc = presetToGroup("pc-set", en)!;
    expect(pc.label).toBe("Computer desk set (desk + chair + PC)");
    expect(pc.pieces.find((x) => x.ref === "it-desktop")?.elev).toBe(0.75);
    expect(pc.pieces.find((x) => x.kind === "chair")?.rot).toBe(2);
    const m8 = presetToGroup("meet8", th)!;
    expect(m8.pieces.filter((x) => x.ref === "chair-meeting").length).toBe(8);
    expect(presetToGroup("nope", th)).toBeNull();
  });
  it("อยู่ในคลังวัตถุ หมวดชุดสำเร็จรูป", () => {
    const e = libraryEntries().filter((x) => x.cat === "preset");
    expect(e.length).toBe(WH_PRESETS.length);
    expect(e[0].act).toEqual({ t: "preset", key: WH_PRESETS[0].key });
  });
});

describe("เปิดเป็นแผนร้าน (รอบ 5 · ข้อเสนอ 10)", () => {
  const items = [
    { kind: "shop" as const, label: "", ref: "gondola", pos_x: 10, pos_y: 5, width: 1.2, depth: 0.6, height: 1.4, elev: 0, rot: 0, color: null },
    { kind: "lamp_spot" as const, label: "", ref: null, pos_x: 11, pos_y: 6, width: 0.15, depth: 0.15, height: 0.15, elev: 2.6, rot: 0, color: null },
    { kind: "obj_table" as const, label: "", ref: "desk-l", pos_x: 12, pos_y: 5, width: 1.4, depth: 1.6, height: 0.75, elev: 0, rot: 1, color: "#AABBCC" },
    { kind: "model" as const, label: "โต๊ะของฉัน", ref: "models/x.glb", pos_x: 10, pos_y: 7, width: 1, depth: 1, height: 1, elev: 0, rot: 0, color: null },
  ];
  it("ผ่านตัวตรวจของแอปจัดร้าน · ห้อง = กรอบ + ขอบ 50 ซม. · รหัสคลังร้าน/ไฟคู่/กล่องทำเอง/โมเดล", () => {
    const d = itemsToShopPlan(items, th, (it) => (it.kind === "shop" ? 8500 : 0))!;
    const c = cleanPlanData(d);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.data.room.w).toBe(Math.round((13.4 - 10 + 1) * 100));
    expect(c.data.openWalls).toEqual(["n", "s", "e", "w"]);
    const [g, lamp, desk, model] = c.data.items;
    expect(g.cat).toBe("gondola"); expect(g.price).toBe(8500); expect(g.x).toBe(50 + 60); expect(g.y).toBe(50 + 30);
    expect(lamp.cat).toBe("spotlight"); expect(lamp.elev).toBe(260);
    expect(desk.cat).toBe("custom-box"); expect(desk.name).toBe("โต๊ะตัว L"); expect(desk.rot).toBe(90); expect(desk.w).toBe(160); expect(desk.d).toBe(140); expect(desk.color).toBe("#AABBCC");
    expect(model.model).toEqual({ ref: "models/x.glb", name: "โต๊ะของฉัน" });
  });
  it("ส่งไปแล้วดึงกลับเป็นกลุ่ม = ตำแหน่ง/ขนาดเดิม (เทียบกันภายในกลุ่ม)", () => {
    const d = itemsToShopPlan(items, th)!;
    const g = planToGroup({ id: "p", name: "x", data: d })!;
    const back = g.pieces.find((x) => x.ref === "gondola")!;
    expect(back.width).toBeCloseTo(1.2, 3); expect(back.pos_x).toBeCloseTo(0, 3);
    const desk = g.pieces.find((x) => x.label === "โต๊ะตัว L")!;
    expect(desk.width).toBeCloseTo(1.4, 3); expect(desk.depth).toBeCloseTo(1.6, 3); expect(desk.pos_x).toBeCloseTo(2, 3);
  });
  it("ไม่มีวัตถุ = null", () => { expect(itemsToShopPlan([], th)).toBeNull(); });
});
