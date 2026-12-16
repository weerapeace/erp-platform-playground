import { describe, it, expect } from "vitest";
import { vibratePattern, queueUrgency, urgentFirst, queueCounts } from "@/lib/packing-phone";
import { PACK_SOUND_KEYS } from "@/lib/packing-sound";

describe("packing-phone", () => {
  it("ทุกเสียงมีแบบสั่น · ถูกสั้นกว่าผิด", () => {
    for (const k of PACK_SOUND_KEYS) expect(vibratePattern(k)).not.toBeNull();
    expect(vibratePattern("ok")).toBe(35);
    expect(vibratePattern("error")).toEqual([200, 80, 200]);
    expect(vibratePattern("done")).toEqual([40, 60, 40]);
  });

  it("ความด่วน: Instant ชนะเลยกำหนด", () => {
    expect(queueUrgency(true, "later")).toBe("instant");
    expect(queueUrgency(false, "late")).toBe("late");
    expect(queueUrgency(false, "today")).toBe("today");
    expect(queueUrgency(false, "tomorrow")).toBeNull();
  });

  it("เรียงด่วนก่อน และคงลำดับเดิมในกลุ่ม", () => {
    const rows = [
      { id: "a", u: null }, { id: "b", u: "today" }, { id: "c", u: "late" },
      { id: "d", u: "instant" }, { id: "e", u: "late" }, { id: "f", u: null },
    ] as const;
    expect(urgentFirst([...rows], (r) => r.u).map((r) => r.id)).toEqual(["d", "c", "e", "b", "a", "f"]);
  });

  it("ตัวเลขสรุป: ด่วน = Instant + เลยกำหนด", () => {
    expect(queueCounts(["instant", "late", "today", null])).toEqual({ total: 4, urgent: 2 });
    expect(queueCounts([])).toEqual({ total: 0, urgent: 0 });
  });
});
