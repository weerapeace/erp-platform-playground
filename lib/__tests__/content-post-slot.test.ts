import { describe, expect, it } from "vitest";
import { clashesAt, dowKey, pickPostSlot, recTimesForDay, storyChipOf, takenFromRows, type SlotRow } from "@/lib/content-post-slot";

const recs = [{ time: "10:00" }, { time: "12:00", note: "พักเที่ยง" }, { time: "19:00" }];
const tk = (time: string, id = time) => ({ id, time });

describe("content-post-slot", () => {
  it("dowKey ไม่ขึ้นกับโซนเวลา", () => {
    expect(dowKey("2026-12-18")).toBe("5");   // ศุกร์
    expect(dowKey("2026-12-20T09:00")).toBe("0");
  });
  it("recTimesForDay เรียงเวลา + ตัดซ้ำ/ผิดรูปแบบ", () => {
    const r = recTimesForDay({ "5": [{ time: "19:00" }, { time: "10:00" }, { time: "10:00" }, { time: "25:00" }] }, "2026-12-18");
    expect(r.map((x) => x.time)).toEqual(["10:00", "19:00"]);
  });
  it("เลือกเวลาว่างแรก", () => {
    expect(pickPostSlot(recs, []).time).toBe("10:00");
    const p = pickPostSlot(recs, [tk("10:00"), tk("12:00")]);
    expect(p).toMatchObject({ time: "19:00", clash: false });
    expect(p.states[0].takenBy).toHaveLength(1);
    expect(p.states[1].note).toBe("พักเที่ยง");
  });
  it("เต็มทุกช่อง → เวลาสุดท้าย + เตือนชน", () => {
    const p = pickPostSlot(recs, [tk("10:00"), tk("12:00"), tk("19:00", "x")]);
    expect(p).toMatchObject({ time: "19:00", clash: true });
    expect(p.clashWith.map((x) => x.id)).toEqual(["x"]);
  });
  it("ไม่มีเวลาแนะนำ → ค่าสำรอง (และเตือนถ้าชน)", () => {
    expect(pickPostSlot([], [], "10:00")).toMatchObject({ time: "10:00", clash: false });
    expect(pickPostSlot([], [tk("10:00")], "10:00")).toMatchObject({ time: "10:00", clash: true });
    expect(pickPostSlot([], [], null).time).toBeNull();
  });
  it("clashesAt", () => {
    expect(clashesAt([tk("10:00")], "10:00")).toHaveLength(1);
    expect(clashesAt([tk("10:00")], "")).toHaveLength(0);
  });
  it("storyChipOf อ่านเฉพาะ FB/IG + เวลาถูกรูปแบบ", () => {
    expect(storyChipOf({ story_settings: { platforms: ["facebook", "tiktok"], at: "2026-12-18T19:00:00" } })).toEqual({ platforms: ["facebook"], at: "2026-12-18T19:00" });
    expect(storyChipOf({ story_settings: null })).toEqual({ platforms: [], at: null });
  });
  it("takenFromRows แยกโพสต์ฟีด / Story · ข้ามตัวเอง ยกเลิก และวันอื่น", () => {
    const rows: SlotRow[] = [
      { id: "a", scheduled_at: "2026-12-18T10:00:00", status: "draft", brand_label: "LM" },
      { id: "b", scheduled_at: "2026-12-18T12:00:00", status: "cancelled" },
      { id: "c", scheduled_at: "2026-12-19T10:00:00" },
      { id: "me", scheduled_at: "2026-12-18T15:00:00" },
      { id: "s", scheduled_at: "2026-12-18T09:00:00", platform_formats: { instagram: "story" } },
      { id: "chip", scheduled_at: "2026-12-18T19:00:00", story_settings: { platforms: ["instagram"], at: "2026-12-18T20:00" } },
    ];
    expect(takenFromRows(rows, "2026-12-18", "post", "me").map((x) => `${x.id}@${x.time}`)).toEqual(["a@10:00", "chip@19:00"]);
    expect(takenFromRows(rows, "2026-12-18", "story", "me").map((x) => `${x.id}@${x.time}`)).toEqual(["s@09:00", "chip@20:00"]);
  });
});

describe("storyPlatformsFromPlan", () => {
  it("อ่านจากประเภทการลง + รูปแบบ story", async () => {
    const { storyPlatformsFromPlan } = await import("@/lib/content-post-slot");
    expect(storyPlatformsFromPlan({ placements: ["story:instagram", "feed:facebook"] })).toEqual(["instagram"]);
    expect(storyPlatformsFromPlan({ platform_formats: { facebook: "story", tiktok: "story" } })).toEqual(["facebook"]);
    expect(storyPlatformsFromPlan({})).toEqual([]);
  });
});
