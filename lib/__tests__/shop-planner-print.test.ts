import { describe, expect, it } from "vitest";
import { defaultPlanData, itemFromCatalog, type PlanData } from "@/lib/shop-planner";
import { buildShopPlanPrint, furnitureRows, goodsRows, planSvg, shopPlanExcelSheets, shopPlanPrintDefaults } from "@/lib/shop-planner-print";

function plan(): PlanData {
  const p = defaultPlanData();
  const a = itemFromCatalog("wall-shelf-120", 100, 50);
  const b = itemFromCatalog("wall-shelf-120", 300, 50);
  const g = { id: "g1", pid: "p1", code: "KCPB018", name: "กระเป๋า <หนัง>", img: "x/a.png", L: 30, H: 25, T: 12, face: "front" as const, level: 0, x: 20 };
  a.goods = [g, { ...g, id: "g2", x: 55 }];
  b.goods = [{ ...g, id: "g3", est: true }];
  p.items = [a, b];
  p.openWalls = ["e"];
  return p;
}

describe("shop-planner-print", () => {
  it("planSvg วาดชิ้น + ป้ายจำนวนกระเป๋า + ข้ามผนังที่เอาออก + escape", () => {
    const svg = planSvg(plan(), { widthPx: 1000 });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="1000"');
    expect(svg).toContain("stroke-dasharray=\"10 8\"");   // ผนังขวาที่เอาออก = เส้นประ
    expect(svg).toContain(">2</text>");
  });
  it("รวมแถวเฟอร์นิเจอร์ และกระเป๋าตามรุ่นพร้อมที่วาง", () => {
    const p = plan();
    const f = furnitureRows(p);
    expect(f).toHaveLength(1);
    expect(f[0].qty).toBe(2);
    const g = goodsRows(p);
    expect(g).toHaveLength(1);
    expect(g[0].qty).toBe(3);
    expect(g[0].est).toBe(true);
    expect(g[0].places[0].qty).toBe(3);   // ชื่อชิ้นเหมือนกัน รวมเป็นที่เดียว
  });
  it("ใบพิมพ์มีภาพผัง/3D/ตารางกระเป๋าตามที่เลือก และ escape ชื่อ", () => {
    const base = { data: plan(), name: "สาขา A", settings: shopPlanPrintDefaults(), printedAt: "02/12/2569", origin: "https://x" };
    const full = buildShopPlanPrint({ ...base, show2d: true, img3d: "data:image/jpeg;base64,AAA", showGoods: true });
    expect(full.html).toContain("<svg");
    expect(full.html).toContain("data:image/jpeg;base64,AAA");
    expect(full.html).toContain("KCPB018");
    expect(full.html).toContain("กระเป๋า &lt;หนัง&gt;");
    expect(full.groupCounts).toHaveLength(2);
    const bare = buildShopPlanPrint({ ...base, show2d: false, img3d: null, showGoods: false });
    expect(bare.html).not.toContain("<figure");
    expect(bare.html).not.toContain("KCPB018");
  });
  it("Excel 2 แผ่น: ทีละชิ้น / ทีละใบ", () => {
    const [f, g] = shopPlanExcelSheets(plan());
    expect(f.rows).toHaveLength(2);
    expect(g.rows).toHaveLength(3);
    expect(g.rows[2].est).toBe("ใช่");
  });
});
