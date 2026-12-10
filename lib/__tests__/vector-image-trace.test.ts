// แผงแปลงรูปในตัวแก้ไข: ค่าแบบงาน → ตั้งค่าตัวแปลง · อ่านค่าที่จำไว้ · ชั้นสีขาว · ตำแหน่งแผง
import { describe, it, expect } from "vitest";
import { TRACE_JOBS } from "@/lib/vector-editor/trace-color";
import { fitSide, isCustomized, panelPosNear, parseTraceValues, settingsFor, valuesForJob, whiteLayerIndexes } from "@/lib/vector-editor/image-trace";

describe("image trace panel values", () => {
  it("แบบงาน 6 แบบ ตรงกับหน้าแปลงรูป · ค่าเริ่ม = ค่าของแบบงาน", () => {
    expect(TRACE_JOBS.map((j) => j.key)).toEqual(["logo", "line", "multi", "photo", "stitch", "sign"]);
    const v = valuesForJob("line");
    expect(v).toEqual({ job: "line", colors: 1, detail: 4, dropWhite: true });
    expect(settingsFor(v).mode).toBe("mono");
    expect(isCustomized(v)).toBe(false);
  });
  it("ปรับจำนวนสี/ความละเอียด/พื้นขาว → ตั้งค่าตัวแปลงเปลี่ยนตาม (จำกัดช่วง)", () => {
    const s = settingsFor({ job: "logo", colors: 6, detail: 9, dropWhite: false });
    expect(s.mode).toBe("color"); expect(s.colors).toBe(6); expect(s.detail).toBe(5); expect(s.dropBg).toBe(false);
    expect(settingsFor({ job: "logo", colors: 1, detail: 3, dropWhite: true }).mode).toBe("mono");
    expect(isCustomized({ job: "logo", colors: 6, detail: 3, dropWhite: true })).toBe(true);
  });
  it("ค่าที่จำไว้ผิดรูป → null · ขาดบางช่อง → เติมจากแบบงาน", () => {
    expect(parseTraceValues(null)).toBeNull();
    expect(parseTraceValues({ job: "nope" })).toBeNull();
    expect(parseTraceValues({ job: "photo", colors: 40 })).toEqual({ ...valuesForJob("photo"), colors: 12 });
  });
  it("ชั้นสีขาว/เกือบขาว", () => {
    expect(whiteLayerIndexes([{ color: "#000000" }, { color: "#FFFFFF" }, { color: "#f2f4f0" }, { color: "#ffcc00" }])).toEqual([1, 2]);
  });
  it("ย่อรูปด้านยาวไม่เกิน 1600 · แผงลอยขวาก่อน ชิดจอ", () => {
    expect(fitSide(4000, 2000)).toEqual({ w: 1600, h: 800 });
    expect(fitSide(300, 200)).toEqual({ w: 300, h: 200 });
    expect(panelPosNear({ x: 100, y: 300 }, { w: 340, h: 560 }, { w: 1400, h: 900 })).toEqual({ x: 124, y: 240 });
    expect(panelPosNear({ x: 1300, y: 50 }, { w: 340, h: 560 }, { w: 1400, h: 900 })).toEqual({ x: 936, y: 8 });
  });
});
