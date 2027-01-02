import { describe, expect, it } from "vitest";
import { DEFAULT_PLAN_PRESETS, autoPlanTitle, fallbackPlanTitle, matchPreset, normalizePlanPresets, cleanPreset } from "../content-plan-presets";

describe("content-plan-presets", () => {
  it("ยังไม่เคยบันทึก = ชุดเริ่มต้น 4 ชุด", () => {
    expect(normalizePlanPresets(null).map((p) => p.id)).toEqual(["video", "photo", "story", "live"]);
    expect(normalizePlanPresets({ items: [] })).toEqual([]);
  });
  it("ชื่ออัตโนมัติ แบบ A", () => {
    expect(autoPlanTitle("โปรโมทวิดีโอ", [])).toBe("โปรโมทวิดีโอ");
    expect(autoPlanTitle("โปรโมทวิดีโอ", [{ code: "SHB05", name: "กระเป๋า Harmony Duo" }])).toBe("โปรโมทวิดีโอ · SHB05 กระเป๋า Harmony Duo");
    expect(autoPlanTitle("โปรโมทวิดีโอ", [{ code: "SHB05", name: "กระเป๋า Harmony Duo" }, { code: "A", name: "a" }, { code: "B", name: "b" }])).toBe("โปรโมทวิดีโอ · SHB05 กระเป๋า Harmony Duo + อีก 2 รุ่น");
    expect(autoPlanTitle("Promo video", [{ code: "X", name: "X" }, { code: "Y", name: "y" }], "en")).toBe("Promo video · X + 1 more");
  });
  it("จับคู่ชุด — ข้ามช่องทางที่ปิดใช้", () => {
    const enabled = ["instagram", "tiktok", "facebook"];   // ไม่มี x
    expect(matchPreset(DEFAULT_PLAN_PRESETS, ["reel"], ["tiktok", "instagram", "facebook"], enabled)?.id).toBe("video");
    expect(matchPreset(DEFAULT_PLAN_PRESETS, ["reel"], ["tiktok"], enabled)).toBeNull();
    expect(matchPreset(DEFAULT_PLAN_PRESETS.map((p) => (p.id === "video" ? { ...p, deleted_at: "x" } : p)), ["reel"], ["tiktok", "instagram", "facebook"], enabled)).toBeNull();
  });
  it("ทำความสะอาด", () => {
    expect(cleanPreset({ id: "a", name: "" })).toBeNull();
    expect(cleanPreset({ id: "a", name: "n", time: "25:00", platforms: ["ok", "bad code!"] })).toMatchObject({ time: null, platforms: ["ok"] });
  });
});

describe("fallbackPlanTitle", () => {
  it("ประเภทโพสต์ + วันที่ · ไม่มีอะไรเลยก็ยังได้ชื่อ", () => {
    expect(fallbackPlanTitle("Reel", "2027-01-05")).toBe("Reel 05/01");
    expect(fallbackPlanTitle("", "")).toBe("คอนเทนต์");
    expect(fallbackPlanTitle("", "2027-01-05", "en")).toBe("Content 05/01");
  });
});
