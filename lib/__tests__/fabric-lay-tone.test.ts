import { describe, expect, it } from "vitest";
import { fabricTone } from "@/lib/fabric-lay";

describe("fabricTone", () => {
  it("แยกโทนจากสีเฉลี่ย", () => {
    expect(fabricTone("#c0262d")).toBe("red");
    expect(fabricTone("#e48aa8")).toBe("red");
    expect(fabricTone("#7c4a1e")).toBe("orange");
    expect(fabricTone("#e8c21c")).toBe("yellow");
    expect(fabricTone("#3c8a3a")).toBe("green");
    expect(fabricTone("#1f4fa0")).toBe("blue");
    expect(fabricTone("#6b3f8f")).toBe("purple");
    expect(fabricTone("#efe3c8")).toBe("light");
    expect(fabricTone("#8a8a8a")).toBe("light");
    expect(fabricTone("#1f1f1f")).toBe("dark");
  });
  it("ค่าแปลก = null", () => { expect(fabricTone(null)).toBeNull(); expect(fabricTone("red")).toBeNull(); });
});
