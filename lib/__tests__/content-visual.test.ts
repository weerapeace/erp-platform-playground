import { describe, expect, it } from "vitest";
import { igGrid, igSheetHtml, swapDates, swapLock, visualOf, type VisualEntry } from "@/lib/content-visual";

const e = (p: Partial<VisualEntry> = {}): VisualEntry => ({
  id: "a", kind: "content", title: "โพสต์", dateKey: "2027-01-05", time: "10:00", status: "draft", brand_id: null, thumb: null, platforms: ["instagram"],
  imageKeys: [], platformImages: {}, fileCount: 0, postStatus: {}, formats: {}, isStory: false, ...p,
});

describe("รูปที่ใช้แทนโพสต์", () => {
  it("รูปจริงมาก่อนอ้างอิงเสมอ และใช้รูปที่เลือกแยกช่องทางก่อน", () => {
    expect(visualOf(e({ imageKeys: ["r1"], refKeys: ["x"] }))).toEqual({ kind: "real", key: "r1" });
    expect(visualOf(e({ imageKeys: ["r1"], platformImages: { instagram: ["ig"] } }), "instagram")).toEqual({ kind: "real", key: "ig" });
    expect(visualOf(e({ imageKeys: ["r1"], platformImages: { instagram: [] } }), "instagram").key).toBe("r1");
  });
  it("ไม่มีรูปจริง → อ้างอิง → ลิงก์ → ปกงาน · ข้ามไฟล์วิดีโอ", () => {
    expect(visualOf(e({ imageKeys: ["a.mp4"], refKeys: ["x"], thumb: "t" }))).toEqual({ kind: "ref", key: "x" });
    expect(visualOf(e({ refUrl: "https://pin.it/1", thumb: "t" })).kind).toBe("link");
    expect(visualOf(e({ thumb: "t" })).kind).toBe("task");
    expect(visualOf(e()).kind).toBe("none");
  });
});

describe("หน้า Instagram", () => {
  it("ใหม่สุดก่อน ลงแล้วต่อท้าย ตัดสตอรี่/ยกเลิก/ช่องทางอื่น", () => {
    const list = igGrid([
      e({ id: "old", dateKey: "2026-12-01", postStatus: { instagram: "posted" } }), e({ id: "new", dateKey: "2027-01-09" }), e({ id: "mid" }),
      e({ id: "late", dateKey: "2026-11-01" }), e({ id: "fb", platforms: ["facebook"] }), e({ id: "st", formats: { instagram: "story" } }),
      e({ id: "x", status: "cancelled" }), e({ id: "rec", planKind: "recurring" }), e({ id: "no", dateKey: null }),
    ]);
    expect(list.map((x) => x.id)).toEqual(["new", "mid", "late", "old"]);
  });
  it("สตอรี่บน Facebook แต่ Instagram เป็นโพสต์ปกติ ยังอยู่", () => {
    expect(igGrid([e({ isStory: true, formats: { facebook: "story" } })])).toHaveLength(1);
  });
  it("ลงแล้วหรือตั้งเวลาอัตโนมัติไว้ สลับไม่ได้", () => {
    expect(swapLock(e({ postStatus: { facebook: "posted" } }))).toBe("posted");
    expect(swapLock(e({ postStatus: { instagram: "scheduled" } }))).toBe("scheduled");
    expect(swapLock(e())).toBeNull();
  });
  it("สลับวันเวลาทั้งคู่ และบอกค่าเดิมไว้ย้อนกลับ", () => {
    const rows = [{ id: "a", scheduled_at: "2027-01-05T10:00" }, { id: "b", scheduled_at: "2027-01-08T19:00" }, { id: "c", scheduled_at: null }];
    expect(swapDates(rows, "a", "b")).toEqual([{ id: "a", from: "2027-01-05T10:00", to: "2027-01-08T19:00" }, { id: "b", from: "2027-01-08T19:00", to: "2027-01-05T10:00" }]);
    expect(swapDates(rows, "a", "c")).toBeNull();
    expect(swapDates(rows, "a", "a")).toBeNull();
  });
  it("รูปรวมกันโค้ดแทรกจากชื่อโพสต์", () => {
    const html = igSheetHtml({ name: "A<b>", logo: null, sub: "" }, [{ src: null, title: "<script>", date: "5", tag: "อ้างอิง" }]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("dashed");
  });
});
