// หลอดดูดสี — สีที่ "เห็นจริง" (ไฟล์ Goat-Keyring .ai: รูปถ่ายในกลุ่มตัดขอบ เดิมดูดได้ #000000)
import { describe, it, expect } from "vitest";
import { eyedropSource, imagePixelAt, paintColor, pixelHex, EYEDROP_MIN_ALPHA } from "@/lib/vector-editor/eyedrop";

const noGrad = () => null;

describe("หลอดดูดสี", () => {
  it("รูปในกลุ่มตัดขอบ = ใช้สีพิกเซล ไม่ใช่ค่า fill เริ่ม (ดำ) ของ <image>", () => {
    // style ที่ scene.resolvedStyle คืนให้ <image> ใน <g clip-path> — ไม่มีใครตั้ง fill = ค่าเริ่ม SVG #000
    const src = eyedropSource("image", { fill: "#000", stroke: "none", "clip-path": "url(#c1)" }, noGrad);
    expect(src).toEqual({ mode: "pixel" });
  });

  it("พิกเซลรูปพวงกุญแจแดง → #d0202a · พิกเซลใส = ทะลุ (null)", () => {
    expect(pixelHex([208, 32, 42, 255])).toBe("#d0202a");
    expect(pixelHex([208, 32, 42, EYEDROP_MIN_ALPHA - 1])).toBeNull();
  });

  it("จุดบนรูป → พิกเซลในไฟล์รูป · นอกกรอบรูป = null", () => {
    const img = { x: 10, y: 20, w: 100, h: 50 };
    expect(imagePixelAt([10, 20], img, { w: 400, h: 200 })).toEqual([0, 0]);
    expect(imagePixelAt([60, 45], img, { w: 400, h: 200 })).toEqual([200, 100]);
    expect(imagePixelAt([109.999, 69.999], img, { w: 400, h: 200 })).toEqual([399, 199]);
    expect(imagePixelAt([5, 45], img, { w: 400, h: 200 })).toBeNull();
    expect(imagePixelAt([110, 45], img, { w: 400, h: 200 })).toBeNull();
  });

  it("สีพื้นสืบทอดจากกลุ่ม (style ที่คำนวณแล้ว) · currentColor · ไม่มีสี", () => {
    // <g fill="red"><rect/></g> → resolvedStyle ของ rect มี fill = red จากกลุ่ม
    expect(eyedropSource("path", { fill: "red", stroke: "none" }, noGrad)).toEqual({ mode: "vector", fill: "#ff0000", stroke: null });
    // <g style="color:#00a"><path fill="currentColor" stroke="currentColor"/></g>
    expect(eyedropSource("path", { fill: "currentColor", stroke: "currentColor", color: "#00a" }, noGrad)).toEqual({ mode: "vector", fill: "#0000aa", stroke: "#0000aa" });
    expect(paintColor("none", null, noGrad)).toBeNull();
  });

  it("ไล่สี = สีจุดแรก · ไม่พบไล่สี = ใช้สีสำรองหลัง url()", () => {
    const stops = (id: string) => (id === "g1" ? "#12AB34" : null);
    expect(paintColor("url(#g1)", null, stops)).toBe("#12ab34");
    expect(paintColor("url('#missing') #333", null, stops)).toBe("#333333");
    expect(paintColor("url(#missing)", null, stops)).toBeNull();
  });
});
