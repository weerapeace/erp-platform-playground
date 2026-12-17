import { describe, expect, it } from "vitest";
import { cleanFill, copyFillPattern, fillAt, levelFullness, rollScale } from "@/lib/warehouse-fill";

describe("ของเต็มชั้น", () => {
  it("ล้างค่า: ตัดระดับ/ช่องเกิน ชนิดแปลก สีผิด", () => {
    const f = cleanFill({ "1": { kind: "fabric", colors: ["#AABBCC", "red"] }, "9": { kind: "zip" }, "2:5": { kind: "zip" }, "2:1": { kind: "boom" }, x: { kind: "zip" } }, 3, 3);
    expect(f).toEqual({ "1": { kind: "fabric", colors: ["#aabbcc"] } });
    expect(cleanFill({}, 3, 3)).toBeNull();
    expect(cleanFill(null, 3, 3)).toBeNull();
  });
  it("ช่องที่ตั้งเองชนะทั้งระดับ", () => {
    const f = { "1": { kind: "fabric" as const }, "1:2": { kind: "zip" as const } };
    expect(fillAt(f, 1, 1)?.kind).toBe("fabric");
    expect(fillAt(f, 1, 2)?.kind).toBe("zip");
    expect(fillAt(f, 2, 1)).toBeNull();
  });
  it("ม้วนย่อตามสต๊อก + ใกล้หมด", () => {
    expect(rollScale({ kind: "fabric" }, 3)).toEqual({ k: 1, low: false });   // ไม่ผูก = เต็ม
    const s = { kind: "fabric" as const, sku_id: "a", full_m: 100, low_pct: 20 };
    expect(rollScale(s, 100).k).toBe(1);
    expect(rollScale(s, 10).low).toBe(true);
    expect(rollScale(s, 0).k).toBe(0.35);
    expect(rollScale(s, 50).low).toBe(false);
  });
  it("คัดลอกรูปแบบไม่เอาวัตถุดิบที่ผูก", () => {
    expect(copyFillPattern({ kind: "fabric", colors: ["#111111"], n: 4, sku_id: "x", full_m: 30 })).toEqual({ kind: "fabric", colors: ["#111111"], n: 4 });
  });
  it("ความเต็มต่อระดับนับของประดับ กล่อง และของวางตรง", () => {
    const r = { id: "r", levels: 2, bins: 4, fill: { "1:1": { kind: "zip" as const } } };
    expect(levelFullness(r, [{ rack_id: "r", level: 1, bin: 2 }], [{ rack_id: "r", level: 2, bin: 4 }, { rack_id: "z", level: 2, bin: 1 }])).toEqual([50, 25]);
  });
});
