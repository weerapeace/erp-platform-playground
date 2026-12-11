import { describe, expect, it } from "vitest";
import { mergeSectionOrder } from "@/lib/section-order";

describe("mergeSectionOrder", () => {
  const ids = ["shortcuts", "cal", "status", "table"];
  it("no saved order = default", () => expect(mergeSectionOrder([], ids)).toEqual(ids));
  it("keeps saved order", () => expect(mergeSectionOrder(["table", "status", "cal", "shortcuts"], ids)).toEqual(["table", "status", "cal", "shortcuts"]));
  it("drops removed sections and inserts new ones after their default predecessor", () =>
    expect(mergeSectionOrder(["cal", "shortcuts", "action", "calm", "table"], ids)).toEqual(["cal", "status", "shortcuts", "table"]));
  it("new first section goes to the top", () => expect(mergeSectionOrder(["table", "cal"], ids)).toEqual(["shortcuts", "table", "cal", "status"]));
  it("ignores duplicates", () => expect(mergeSectionOrder(["cal", "cal", "table"], ids)).toEqual(["shortcuts", "cal", "status", "table"]));
});
