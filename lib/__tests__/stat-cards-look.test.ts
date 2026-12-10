import { describe, expect, it } from "vitest";
import {
  moveStatCard, parseStatCardsLook, pickStatCardsLook, statCardBackground, teamStatCardsLook,
  toggleStatCard, visibleStatCardKeys, withTeamStatCardsLook,
} from "@/lib/stat-cards-look";

const ALL = ["all", "customer", "supplier", "china", "due"];

describe("stat-cards-look", () => {
  it("parse ตัดค่าผิดรูป", () => {
    expect(parseStatCardsLook(null)).toBeNull();
    expect(parseStatCardsLook([1])).toBeNull();
    expect(parseStatCardsLook({ visible: ["all", 3, "a b"], color: "red", bg: "x", photo: "" })).toEqual({ visible: ["all"] });
    expect(parseStatCardsLook({ color: "#AABBCC", bg: "dots" })).toEqual({ color: "#aabbcc", bg: "dots" });
  });

  it("ค่าตั้งต้น = ทุกใบยกเว้น defaultHidden · ใบแรกโชว์เสมอ", () => {
    expect(visibleStatCardKeys(ALL, {}, ["due", "all"])).toEqual(["all", "customer", "supplier", "china"]);
  });

  it("ค่าที่เลือกเรียงตามที่ตั้ง + การ์ดใหม่ต่อท้าย", () => {
    const look = { visible: ["all", "china", "customer"], known: ["all", "customer", "supplier", "china"] };
    expect(visibleStatCardKeys(ALL, look, ["due"])).toEqual(["all", "china", "customer"]);
    expect(visibleStatCardKeys([...ALL, "trash2"], look, ["due"])).toEqual(["all", "china", "customer", "trash2"]);
  });

  it("toggle / move", () => {
    let l = toggleStatCard(ALL, {}, "due", ["due"]);
    expect(visibleStatCardKeys(ALL, l, ["due"])).toEqual(["all", "customer", "supplier", "china", "due"]);
    l = toggleStatCard(ALL, l, "customer", ["due"]);
    expect(visibleStatCardKeys(ALL, l, ["due"])).toEqual(["all", "supplier", "china", "due"]);
    expect(toggleStatCard(ALL, l, "all")).toBe(l);
    l = moveStatCard(ALL, l, "due", -1, ["due"]);
    expect(visibleStatCardKeys(ALL, l, ["due"])).toEqual(["all", "supplier", "due", "china"]);
    expect(moveStatCard(ALL, l, "supplier", -1, ["due"])).toBe(l);   // ขึ้นไปแทนใบแรกไม่ได้
  });

  it("ค่าของฉัน > ทีม", () => {
    const team = withTeamStatCardsLook({ other: { bg: "dots" } }, "partners", { bg: "tint" });
    expect(team).toEqual({ other: { bg: "dots" }, partners: { bg: "tint" } });
    expect(pickStatCardsLook(null, teamStatCardsLook(team, "partners"))).toEqual({ bg: "tint" });
    expect(pickStatCardsLook({ bg: "none" }, { bg: "tint" })).toEqual({ bg: "none" });
    expect(withTeamStatCardsLook(team, "partners", null)).toEqual({ other: { bg: "dots" } });
  });

  it("พื้นหลัง", () => {
    expect(statCardBackground("none", "#4f46e5")).toBe("#ffffff");
    expect(statCardBackground("tint", "#4f46e5")).toBe("#4f46e512");
    expect(statCardBackground("photo", "#4f46e5", null)).toBe("#ffffff");
    expect(statCardBackground("photo", "#4f46e5", "/api/r2-image?key=a")).toContain('url("/api/r2-image?key=a")');
  });
});
