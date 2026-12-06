import { describe, it, expect } from "vitest";
import { decideAutoReview, autoReviewBadge, cleanAutoReviewSettings } from "@/lib/task-auto-review";

const ok = { done: 8, total: 8 };
describe("decideAutoReview", () => {
  it("moves in_progress at 8/8 (normal path)", () => expect(decideAutoReview({ enabled: true, status: "in_progress", readiness: ok, autoMovedAt: null })).toEqual({ action: "move", force: false }));
  it("moves backlog with force (no direct path)", () => expect(decideAutoReview({ enabled: true, status: "backlog", readiness: ok, autoMovedAt: null })).toEqual({ action: "move", force: true }));
  it("never moves when off", () => expect(decideAutoReview({ enabled: false, status: "in_progress", readiness: ok, autoMovedAt: null }).action).toBe("none"));
  it("never moves tasks without product", () => expect(decideAutoReview({ enabled: true, status: "in_progress", readiness: null, autoMovedAt: null }).action).toBe("none"));
  it("not ready = no move", () => expect(decideAutoReview({ enabled: true, status: "in_progress", readiness: { done: 7, total: 8 }, autoMovedAt: null }).action).toBe("none"));
  it("forward only (review/revision untouched)", () => {
    expect(decideAutoReview({ enabled: true, status: "need_review", readiness: ok, autoMovedAt: null }).action).toBe("none");
    expect(decideAutoReview({ enabled: true, status: "revision", readiness: ok, autoMovedAt: null }).action).toBe("none");
  });
  it("no repeat after someone moved it back", () => expect(decideAutoReview({ enabled: true, status: "in_progress", readiness: ok, autoMovedAt: "2026-12-06T00:00:00Z" }).action).toBe("none"));
});
describe("autoReviewBadge / settings", () => {
  it("badges", () => {
    expect(autoReviewBadge({ status: "in_progress", readiness_core_ok: true })).toBe("ready");
    expect(autoReviewBadge({ status: "need_review", readiness_core_ok: false })).toBe("dropped");
    expect(autoReviewBadge({ status: "need_review", readiness_core_ok: true })).toBeNull();
    expect(autoReviewBadge({ status: "in_progress", readiness_core_ok: null })).toBeNull();
  });
  it("default on", () => { expect(cleanAutoReviewSettings(null).enabled).toBe(true); expect(cleanAutoReviewSettings({ enabled: false }).enabled).toBe(false); });
});
