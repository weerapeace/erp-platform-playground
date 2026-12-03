import { describe, expect, it } from "vitest";
import {
  attachSpot, cleanLibModel, cleanPlanData, defaultPlanData, followAttached, goodProblems, goodsOverlapIds, goodSlot, goodSpan, itemFromCatalog, itemFromLibModel, lightCfg, shelfLevels, signCfg, sideWidth,
  type Good,
} from "@/lib/shop-planner";

const bag: Good = { id: "b", pid: null, code: "A", name: "a", img: null, L: 30, H: 25, T: 10, face: "front", level: 0, x: 20 };

describe("shop-planner รอบ 4", () => {
  it("goodSpan คิดมุมหมุน/วางนอน", () => {
    expect(goodSpan(bag)).toEqual({ w: 30, d: 10 });
    expect(goodSpan({ ...bag, yaw: 90 })).toEqual({ w: 10, d: 30 });
    expect(goodSpan({ ...bag, face: "side" })).toEqual({ w: 10, d: 30 });   // ข้อมูลเก่า
    expect(goodSpan({ ...bag, lay: true })).toEqual({ w: 30, d: 25 });
    const r = goodSpan({ ...bag, yaw: 45 });
    expect(r.w).toBeCloseTo(28.3, 1);
  });
  it("วางคนละฝั่งไม่ชนกัน และฝั่งข้างใช้ความลึกเป็นความกว้าง", () => {
    const t = { ...itemFromCatalog("plinth-square", 100, 100), w: 100, d: 60 };
    expect(sideWidth(t, "left")).toBe(60);
    const goods: Good[] = [{ ...bag, x: 20 }];
    expect(goodSlot(t, goods, 0, 30, 3, "back")).toBe(18);
    expect(goodSlot(t, goods, 0, 30, 3, "front")).not.toBe(18);
    expect(goodProblems(t, { ...bag, side: "left", x: 50 })).toContain("ล้นขอบชั้น");
  });
  it("ระดับชั้นที่ตั้งเอง + ชิ้นมีโมเดลวางของได้", () => {
    const t = { ...itemFromCatalog("custom-model", 0, 0), h: 100, levels: [30, 0, 60] };
    const lv = shelfLevels(t);
    expect(lv.map((l) => l.y)).toEqual([0, 30, 60]);
    expect(lv[0].clear).toBe(27.5);
    expect(lv[2].label).toBe("บนสุด");
    expect(shelfLevels({ ...itemFromCatalog("custom-model", 0, 0), model: { ref: "x", name: "x" } })).toHaveLength(1);
  });
  it("ป้ายติดชั้น ย้าย/หมุนตามชิ้นแม่", () => {
    const host = { ...itemFromCatalog("wall-shelf-120", 100, 100), id: "h" };
    const sign0 = { ...itemFromCatalog("sign-shelf", 0, 0), id: "s" };
    const sign = { ...sign0, ...attachSpot(sign0, host), sign: { text: "NEW", bg: "#000000", fg: "#ffffff", attachTo: "h" } };
    expect(sign.y).toBeGreaterThan(host.y);
    const moved = { ...host, x: 150 };
    const out = followAttached([moved, sign], host, moved);
    expect(out[1].x).toBe(sign.x + 50);
    const turned = { ...host, rot: 90 };
    const out2 = followAttached([turned, sign], host, turned);
    expect(out2[1].rot).toBe(90);
    expect(out2[1].x).toBeLessThan(host.x);   // หน้าชิ้นหมุนไปทางซ้าย
  });
  it("cleanPlanData เก็บพื้น/ผนัง ไฟ ป้าย ระดับชั้น ฝั่ง/หมุน และตัดค่าเพี้ยน", () => {
    const p = defaultPlanData();
    const raw = {
      ...p,
      surfaces: { floor: { color: "#aaaaaa", tex: "sb:erp-files/f.jpg", tile: 9999 }, walls: { n: { color: "red" }, e: { color: "#ffffff" } } },
      items: [{ ...itemFromCatalog("downlight", 10, 10), light: { power: 9, kelvin: 3000 } },
        { ...itemFromCatalog("sign-hang", 10, 10), sign: { text: "x".repeat(100), bg: "nope", fg: "#000000", glow: true } },
        { ...itemFromCatalog("wall-shelf-120", 50, 50), levels: [10, 10, 50], modelColor: { color: "#123456", mode: "tint" }, goods: [{ ...bag, side: "back", yaw: 100, lay: true, sid: "s1" }] }],
    };
    const r = cleanPlanData(raw);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.surfaces?.floor?.tile).toBe(500);
    expect(r.data.surfaces?.walls?.n).toBeUndefined();
    expect(r.data.surfaces?.walls?.e?.color).toBe("#ffffff");
    expect(r.data.items[0].light?.power).toBe(3);
    expect(lightCfg(r.data.items[0])?.beam).toBe(50);
    expect(r.data.items[1].sign?.text).toHaveLength(60);
    expect(r.data.items[1].sign?.bg).toBe("#111111");
    expect(signCfg(r.data.items[1])?.glow).toBe(true);
    expect(r.data.items[2].levels).toEqual([10, 50]);
    expect(r.data.items[2].modelColor?.mode).toBe("tint");
    const g = r.data.items[2].goods![0];
    expect(g).toMatchObject({ side: "back", yaw: 105, face: "front", lay: true, sid: "s1" });
  });
  it("คลังโมเดล: ตรวจค่า + สร้างชิ้นจากคลัง", () => {
    expect(cleanLibModel({ name: "", model_ref: "x" }, false).ok).toBe(false);
    const c = cleanLibModel({ name: "ชั้นขาว", model_ref: "sb:erp-files/a.glb", w: 200, d: 100, h: 100, price: 9000 }, false);
    expect(c.ok).toBe(true);
    const it = itemFromLibModel({ name: "ชั้นขาว", model_ref: "sb:a", model_name: null, w: 200, d: 100, h: 100, color: null, model_color: null, levels: null, price: 9000 }, 5, 5);
    expect(it.cat).toBe("custom-model");
    expect(it.model?.ref).toBe("sb:a");
  });
});

import { PROMPT_ANGLES, roomPrompt, shelfPrompt } from "@/lib/shop-planner";
describe("prompt หลายมุม", () => {
  it("แต่ละมุมได้คำสั่งกล้องต่างกัน และห้องบอกป้าย/ไฟ", () => {
    const shelf = { ...itemFromCatalog("wall-shelf-120", 50, 50), goods: [{ ...bag, side: "back" as const }] };
    const texts = PROMPT_ANGLES.map((a) => shelfPrompt(shelf, { angle: a.key }).en.split("\n")[0]);
    expect(new Set(texts).size).toBe(PROMPT_ANGLES.length);
    expect(shelfPrompt(shelf).en).toContain("back side");
    const p = defaultPlanData();
    p.items = [{ ...itemFromCatalog("sign-hang", 10, 10), sign: { text: "NEW IN", bg: "#000000", fg: "#ffffff" } }, itemFromCatalog("downlight", 20, 20)];
    const r = roomPrompt(p, { angle: "top" });
    expect(r).toContain("top-down");
    expect(r).toContain('"NEW IN"');
    expect(r).toContain("Lighting");
  });
});

import { levelSpan } from "@/lib/shop-planner";
describe("ชั้นขั้นบันได (ยาว/ลึก/ถอยจากหน้า)", () => {
  it("วางได้เฉพาะช่วงของชั้น · ฝั่งข้างใช้ความลึก", () => {
    const t = { ...itemFromCatalog("custom-model", 0, 0), w: 200, d: 100, h: 100, levels: [{ y: 45 }, { y: 70, x: 30, w: 140, d: 60, inset: 20 }] };
    const lv = shelfLevels(t);
    expect(levelSpan(t, lv[1], "front")).toEqual({ u0: 30, len: 140, depth: 60 });
    expect(levelSpan(t, lv[1], "back")).toEqual({ u0: 30, len: 140, depth: 60 });
    expect(levelSpan(t, lv[1], "left")).toEqual({ u0: 20, len: 60, depth: 140 });
    expect(levelSpan(t, lv[1], "right")).toEqual({ u0: 20, len: 60, depth: 140 });
    expect(goodSlot(t, [], 1, 30, 3, "front")).toBe(48);
    expect(goodProblems(t, { ...bag, level: 1, x: 10 })).toContain("ล้นขอบชั้น");
    const c = cleanPlanData({ ...defaultPlanData(), items: [t] });
    expect(c.ok && c.data.items[0].levels).toEqual([45, { y: 70, x: 30, w: 140, d: 60, inset: 20 }]);
  });
});

describe("ชั้นแขวน", () => {
  it("ระดับแบบแขวน = ราวแขวน ของห้อยลง", () => {
    const t = { ...itemFromCatalog("custom-model", 0, 0), w: 150, d: 50, h: 150, levels: [{ y: 150, hang: true }] };
    const lv = shelfLevels(t);
    expect(lv[0]).toMatchObject({ hang: true, label: "ราวแขวน" });
    expect(lv[0].clear).toBe(146);
    expect(goodProblems(t, { ...bag, level: 0, x: 40 })).toEqual([]);
    const c = cleanPlanData({ ...defaultPlanData(), items: [t] });
    expect(c.ok && c.data.items[0].levels).toEqual([{ y: 150, hang: true }]);
  });
});

describe("ความลึกของกระเป๋า", () => {
  it("ซ้อนคนละแถวไม่ทับ · ลึกเกินชั้นเตือน", () => {
    const t = { ...itemFromCatalog("custom-model", 0, 0), w: 100, d: 40, h: 100, levels: [{ y: 50 }] };
    const a = { ...bag, id: "a", level: 0, x: 30 }, b = { ...bag, id: "b", level: 0, x: 30, z: 15 };
    expect(goodsOverlapIds([a, b]).size).toBe(0);
    expect(goodsOverlapIds([a, { ...b, z: 5 }]).size).toBe(2);
    expect(goodProblems(t, { ...b, z: 35 })).toContain("ลึกเกินชั้น (40 ซม.)");
    const c = cleanPlanData({ ...defaultPlanData(), items: [{ ...t, goods: [b] }] });
    expect(c.ok && c.data.items[0].goods?.[0].z).toBe(15);
  });
});
