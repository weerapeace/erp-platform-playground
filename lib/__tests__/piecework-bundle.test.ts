import { describe, expect, it } from "vitest";
import { pwBundleState, pwMaskCard, pwNextBundleCodes, pwNormalizeCardUid, pwSplitBundles, PW_BUNDLE_MAX_COUNT } from "@/lib/piecework-bundle";
import { pwClassifyScan } from "@/lib/piecework-scan";

describe("pwSplitBundles", () => {
  it("แบ่งเท่า ๆ กัน", () => expect(pwSplitBundles(200, 50)).toEqual([50, 50, 50, 50]));
  it("เศษเป็นชุดสุดท้าย", () => expect(pwSplitBundles(210, 50)).toEqual([50, 50, 50, 50, 10]));
  it("ชุดละ 0 หรือมากกว่ารวม = ชุดเดียว", () => {
    expect(pwSplitBundles(30, 0)).toEqual([30]);
    expect(pwSplitBundles(30, 40)).toEqual([30]);
  });
  it("ทศนิยมไม่เพี้ยน", () => expect(pwSplitBundles(1.5, 0.5)).toEqual([0.5, 0.5, 0.5]));
  it("รวม 0 = ไม่มีชุด", () => expect(pwSplitBundles(0, 10)).toEqual([]));
  it("เกินเพดาน = ไม่แบ่ง", () => expect(pwSplitBundles(PW_BUNDLE_MAX_COUNT + 1, 1)).toEqual([]));
});

describe("pwNextBundleCodes", () => {
  it("ต่อจากเลขมากสุด", () => expect(pwNextBundleCodes(["PWB-0007", "PWB-0002", "X"], 2)).toEqual(["PWB-0008", "PWB-0009"]));
  it("เริ่มที่ 1", () => expect(pwNextBundleCodes([], 1)).toEqual(["PWB-0001"]));
});

describe("pwBundleState", () => {
  it("ไม่มีแถว = รอเบิก", () => expect(pwBundleState([])).toBe("open"));
  it("ถูกปัดตกหมด = กลับมารอเบิก", () => expect(pwBundleState([{ status: "rejected", is_active: false }])).toBe("open"));
  it("มีรอยืนยัน", () => expect(pwBundleState([{ status: "awaiting_confirm" }, { status: "pending" }])).toBe("awaiting"));
  it("ยืนยันแล้ว", () => expect(pwBundleState([{ status: "pending" }, { status: "done" }])).toBe("working"));
  it("รับคืนครบ", () => expect(pwBundleState([{ status: "done" }])).toBe("done"));
});

describe("pwNormalizeCardUid", () => {
  it("เลขบัตร 10 หลัก", () => expect(pwNormalizeCardUid(" 0012345678 ")).toBe("0012345678"));
  it("hex มีช่องว่าง/โคลอน", () => expect(pwNormalizeCardUid("04:a1 b2:c3")).toBe("04A1B2C3"));
  it("รหัสพนักงาน/ชุด/ใบงาน ไม่ใช่บัตร", () => {
    expect(pwNormalizeCardUid("ISG-019")).toBeNull();
    expect(pwNormalizeCardUid("PWB-0001")).toBeNull();
    expect(pwNormalizeCardUid("MO-2026-00012")).toBeNull();
  });
  it("ปิดบังเลข", () => expect(pwMaskCard("0012345678")).toBe("••••5678"));
});

describe("pwClassifyScan + ชุดงาน", () => {
  const ctx = { jobs: [{ id: "j1", code: "PJ-001" }], sets: [{ id: "s1", code: "PJS-001" }], people: [{ id: "p1", code: "ISG-019" }] };
  it("PWB- = ชุดงาน", () => expect(pwClassifyScan("pwb-0012", ctx)).toEqual({ kind: "bundle", code: "PWB-0012" }));
  it("ของเดิมยังเหมือนเดิม", () => {
    expect(pwClassifyScan("PJ-001", ctx).kind).toBe("job");
    expect(pwClassifyScan("PJS-001", ctx).kind).toBe("set");
    expect(pwClassifyScan("ISG-019", ctx).kind).toBe("person");
  });
});
