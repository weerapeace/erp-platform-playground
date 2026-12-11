import { describe, it, expect } from "vitest";
import { buildPileCards, mergePileCounts, parsePileDaily, parsePileOwners, pileDelta, previousPileDay, recordPileDay } from "@/lib/prod-home-piles";

describe("prod-home-piles", () => {
  const counts = mergePileCounts(
    { noso: 2, nomo: 0, qty: 3, nobrand: 1, broken: 0, shipped: 35, ok: 10, ignored: 4 },
    { overdue: 10, nobom: 28, dup: 180, stale_full: 5, stale_part: 1, stale_none: 138 },
    { nobom: 2 },
  );
  it("รวมตัวเลข + ไม่ต้องเตือนรวม 2 แหล่ง", () => {
    expect(counts?.["so:noso"]).toBe(2);
    expect(counts?.ignored).toBe(6);
    expect(counts?.["so:ignored" as never]).toBeUndefined();
    expect(mergePileCounts(null, {})).toBeNull();
  });
  it("ต้องจัดการ: เรียงแดง→ส้ม→เทา ซ่อน 0", () => {
    const { action, calm } = buildPileCards(counts);
    expect(action.map((c) => c.key)).toEqual(["iss:overdue", "so:qty", "so:noso", "iss:nobom", "iss:stale_full", "so:nobrand", "iss:dup", "iss:stale_none"]);
    expect(action.at(-1)?.tone).toBe("neutral");
    expect(calm.map((c) => c.key)).toEqual(["so:ok", "so:shipped", "ignored", "iss:stale_part"]);
  });
  it("กองของฉัน", () => {
    const owners = parsePileOwners({ "iss:dup": { id: "u1", name: "A" }, bogus: { id: "x" } });
    expect(Object.keys(owners)).toEqual(["iss:dup"]);
    expect(buildPileCards(counts, { owners, mineId: "u1" }).action.map((c) => c.key)).toEqual(["iss:dup"]);
  });
  it("ยอดรายวัน: เก็บ 14 วัน + วันก่อนหน้า", () => {
    let d = parsePileDaily(null);
    for (let i = 1; i <= 20; i++) d = recordPileDay(d, `2026-12-${String(i).padStart(2, "0")}`, { "so:qty": i });
    expect(Object.keys(d.days)).toHaveLength(14);
    expect(previousPileDay(d, "2026-12-20")?.counts["so:qty"]).toBe(19);
    expect(pileDelta(5, undefined)).toBeNull();
    expect(pileDelta(5, 7)).toBe(-2);
  });
});
