import { describe, it, expect } from "vitest";
import { subStatusOf, passStatusGroup, subsOfGroup } from "../content-status-groups";

const real = (status: string, platforms: string[], postStatus: Record<string, string> = {}, failed = false) =>
  ({ planKind: "real" as const, status, platforms, postStatus, failed });

describe("subStatusOf", () => {
  it("plan cards keep their kind", () => {
    expect(subStatusOf({ planKind: "overdue", status: "draft", platforms: [], postStatus: {} })).toBe("overdue");
  });
  it("posted = ticked on every platform even when status stays draft", () => {
    expect(subStatusOf(real("draft", ["facebook", "instagram"], { facebook: "posted", instagram: "posted" }))).toBe("posted");
  });
  it("partial = some platforms posted", () => {
    expect(subStatusOf(real("draft", ["facebook", "instagram"], { facebook: "posted" }))).toBe("partial");
  });
  it("skip counts as done", () => {
    expect(subStatusOf(real("draft", ["facebook", "shopee"], { facebook: "posted", shopee: "skip" }))).toBe("posted");
  });
  it("failed / scheduled / ready / draft / cancelled", () => {
    expect(subStatusOf(real("ready", ["facebook"], {}, true))).toBe("failed");
    expect(subStatusOf(real("draft", ["facebook"], { facebook: "scheduled" }))).toBe("scheduled");
    expect(subStatusOf(real("ready", ["facebook"]))).toBe("ready");
    expect(subStatusOf(real("draft", []))).toBe("draft");
    expect(subStatusOf(real("cancelled", ["facebook"], { facebook: "posted" }))).toBe("cancelled");
  });
});

describe("passStatusGroup", () => {
  it("active = not scheduled and not fully posted", () => {
    expect(passStatusGroup("partial", "active", [], false)).toBe(true);
    expect(passStatusGroup("scheduled", "active", [], false)).toBe(false);
    expect(passStatusGroup("posted", "active", [], false)).toBe(false);
  });
  it("all hides cancelled unless asked", () => {
    expect(passStatusGroup("cancelled", "all", [], false)).toBe(false);
    expect(passStatusGroup("cancelled", "all", [], true)).toBe(true);
    expect(passStatusGroup("posted", "all", [], false)).toBe(true);
  });
  it("picked subs win", () => {
    expect(passStatusGroup("draft", "active", ["plan"], false)).toBe(false);
    expect(passStatusGroup("plan", "active", ["plan"], false)).toBe(true);
  });
  it("active group lists no finished subs", () => {
    expect(subsOfGroup("active")).not.toContain("posted");
    expect(subsOfGroup("all")).toContain("cancelled");
  });
});
