import { describe, expect, it } from "vitest";
import { listPrefix } from "@/components/text-format-bar/auto-list";

describe("พิมพ์แล้วเป็นรายการ", () => {
  it("ต้นบรรทัดเท่านั้น", () => {
    expect(listPrefix("- ")).toBe("ul"); expect(listPrefix("*\u00a0")).toBe("ul");
    expect(listPrefix("1. ")).toBe("ol"); expect(listPrefix("1) ")).toBe("ol");
    for (const s of ["-", "a - ", "2. ", "1.5 ", "11. ", "-- ", ""]) expect(listPrefix(s), s).toBeNull();
  });
});
