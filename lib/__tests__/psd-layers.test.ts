import { describe, expect, it } from "vitest";
import {
  alphaBounds, canvasBlend, defaultTicks, fitLong, guessBackground, hasPixels, hiddenByParent, isPsdFile, layoutToCard, nodeBounds,
  opacity01, psdUnits, toNodes, type AgLayerLike,
} from "@/lib/psd-layers";

// ต้นไม้ตัวอย่างแบบ ag-psd (children เรียงล่าง → บน) · canvas: true = มีรูป
const TREE: AgLayerLike[] = [
  { name: "พื้นกระดาษ", left: 0, top: 0, right: 1000, bottom: 700, canvas: true },
  { name: "ลายจุด", hidden: true, left: 0, top: 0, right: 1000, bottom: 700, canvas: true },
  { name: "ลูกโป่ง", children: [
    { name: "แดง", left: 40, top: 60, right: 120, bottom: 200, canvas: true },
    { name: "ฟ้า", left: 100, top: 40, right: 180, bottom: 180, canvas: true },
    { name: "ปรับสี" },   // เลเยอร์ปรับสี = ไม่มีรูป
  ] },
  { name: "กลุ่มปิดตา", hidden: true, children: [{ name: "ดาว", left: 500, top: 500, right: 540, bottom: 540, canvas: true }] },
  { name: "Happy Birthday", left: 300, top: 50, right: 700, bottom: 150, canvas: true, text: {} },
];

describe("psd-layers", () => {
  const nodes = toNodes(TREE);

  it("รู้จักไฟล์ .psd", () => {
    expect(isPsdFile({ name: "card.PSD" })).toBe(true);
    expect(isPsdFile({ name: "x.png", type: "image/vnd.adobe.photoshop" })).toBe(true);
    expect(isPsdFile({ name: "card.ai" })).toBe(false);
  });

  it("แปลงต้นไม้: id ตามตำแหน่ง · ชนิด · ตัวอักษร", () => {
    expect(nodes.map((n) => n.id)).toEqual(["0", "1", "2", "3", "4"]);
    expect(nodes[2].kind).toBe("group");
    expect(nodes[2].children[2].kind).toBe("empty");
    expect(nodes[4].text).toBe(true);
    expect(nodes[2].children[1].id).toBe("2.1");
  });

  it("กรอบกลุ่ม = รวมลูกที่เห็น · กลุ่มซ่อน = ไม่มีรูป", () => {
    expect(nodeBounds(nodes[2])).toEqual({ left: 40, top: 40, w: 140, h: 160 });
    expect(hasPixels(nodes[3])).toBe(false);
    expect(hasPixels(nodes[2])).toBe(true);
  });

  it("รายการชิ้น: บน → ล่าง · กลุ่มรวมเป็นชิ้นเดียวโดยปริยาย · แยกแล้วลูกเยื้องเข้าไป · ไม่มีเลเยอร์ปรับสี", () => {
    const merged = psdUnits(nodes, new Set());
    expect(merged.map((u) => u.name)).toEqual(["Happy Birthday", "กลุ่มปิดตา", "ลูกโป่ง", "ลายจุด", "พื้นกระดาษ"]);
    expect(merged.find((u) => u.id === "2")?.merged).toBe(true);
    const split = psdUnits(nodes, new Set(["2"]));
    expect(split.map((u) => `${u.depth}:${u.name}`)).toEqual(["0:Happy Birthday", "0:กลุ่มปิดตา", "0:ลูกโป่ง", "1:ฟ้า", "1:แดง", "0:ลายจุด", "0:พื้นกระดาษ"]);
    expect(split.find((u) => u.id === "2")?.merged).toBe(false);
  });

  it("ติ๊กเริ่มต้น = ที่มองเห็น (ซ่อน / อยู่ในกลุ่มที่ซ่อน = ไม่ติ๊ก) · หัวกลุ่มที่แยกแล้วไม่นับ", () => {
    const u1 = psdUnits(nodes, new Set());
    expect([...defaultTicks(u1, (id) => hiddenByParent(nodes, id))].sort()).toEqual(["0", "2", "4"]);
    const u2 = psdUnits(nodes, new Set(["2", "3"]));
    expect([...defaultTicks(u2, (id) => hiddenByParent(nodes, id))].sort()).toEqual(["0", "2.0", "2.1", "4"]);
    expect(hiddenByParent(nodes, "3.0")).toBe(true);
    expect(hiddenByParent(nodes, "2.0")).toBe(false);
  });

  it("เดาพื้น = เลเยอร์ล่างสุดที่เห็นและคลุมเกือบเต็มแผ่น", () => {
    expect(guessBackground(nodes, 1000, 700)).toBe("0");
    expect(guessBackground(toNodes([TREE[4]]), 1000, 700)).toBeNull();
  });

  it("วางลงการ์ด: ย่อทั้งแผ่นพอดีการ์ด คงสัดส่วน วางกลาง", () => {
    // PSD 1480×1050 px → การ์ด 148×105 มม. = 10 px ต่อ มม.
    const p = layoutToCard({ w: 1480, h: 1050, items: [{ assetId: "a", left: 100, top: 200, w: 300, h: 150 }] }, 148, 105);
    expect(p[0]).toEqual({ assetId: "a", x: 10, y: 20, w: 30, h: 15 });
    // PSD จัตุรัส บนการ์ดแนวนอน → เว้นซ้ายขวาเท่ากัน
    const q = layoutToCard({ w: 1000, h: 1000, items: [{ assetId: "b", left: 0, top: 0, w: 1000, h: 1000 }] }, 148, 105);
    expect(q[0]).toEqual({ assetId: "b", x: 21.5, y: 0, w: 105, h: 105 });
  });

  it("ตัวช่วย: โหมดผสม · ความทึบ · ตัดขอบใส · ย่อด้านยาว", () => {
    expect(canvasBlend("multiply")).toBe("multiply");
    expect(canvasBlend("color dodge")).toBe("color-dodge");
    expect(canvasBlend("pass through")).toBe("source-over");
    expect(opacity01(0.5)).toBe(0.5);
    expect(opacity01(255)).toBe(1);
    expect(opacity01(undefined)).toBe(1);
    const w = 4, h = 3, d = new Uint8ClampedArray(w * h * 4);
    d[(1 * w + 2) * 4 + 3] = 255; d[(2 * w + 1) * 4 + 3] = 10;
    expect(alphaBounds(d, w, h)).toEqual({ x: 1, y: 1, w: 2, h: 2 });
    expect(alphaBounds(new Uint8ClampedArray(16), 2, 2)).toBeNull();
    expect(fitLong(4000, 2000, 2048)).toEqual({ w: 2048, h: 1024, k: 0.512 });
    expect(fitLong(500, 300, 2048).k).toBe(1);
  });
});
