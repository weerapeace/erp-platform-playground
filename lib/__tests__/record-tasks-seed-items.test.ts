import { describe, expect, it } from "vitest";
import { cleanDueDay, dueDayOf, dueDayToDb, normalizeSeedItems, summarizeTasks } from "@/lib/record-tasks";

describe("normalizeSeedItems — ข้อที่เลือกตอนสร้าง (มอบหมาย/ลิงก์/รายละเอียด/วันที่)", () => {
  it("รับทั้งข้อความล้วนและก้อน · ตัดซ้ำ/ว่าง · ลิงก์ผิดทิ้ง · วันผิดทิ้ง", () => {
    const out = normalizeSeedItems([
      "รอตัวอย่าง",
      { title: "ทำ Pattern", assigned_to: "u-1", assigned_name: "สมชาย", description: "  ทรงเดิม  ", due: "2026-12-13" },
      { title: "รอหาผ้า", links: ["shopee.co.th/x", "ไม่ใช่ลิงก์"], due: "13/12" },
      "รอตัวอย่าง", "", { title: "  " },
    ]);
    expect(out.map((x) => x.title)).toEqual(["รอตัวอย่าง", "ทำ Pattern", "รอหาผ้า"]);
    expect(out[1]).toMatchObject({ assigned_to: "u-1", assigned_name: "สมชาย", description: "ทรงเดิม", due: "2026-12-13" });
    expect(out[2].links).toEqual([{ url: "https://shopee.co.th/x" }]);
    expect(out[2].due).toBeNull();
  });
  it("ไม่ใช่ array = []", () => { expect(normalizeSeedItems(null)).toEqual([]); });
});

describe("วันที่ต้องเสร็จ — เก็บเที่ยงไทย อ่านกลับได้วันเดิม", () => {
  it("ไป-กลับ", () => {
    expect(dueDayOf(dueDayToDb("2026-12-31"))).toBe("2026-12-31");
    expect(dueDayOf("2026-12-31T05:00:00+00:00")).toBe("2026-12-31");
    expect(cleanDueDay("x")).toBeNull();
    expect(dueDayToDb(null)).toBeNull();
  });
});

describe("summarizeTasks — desc/due เฉพาะเมื่อมี", () => {
  it("ใส่ desc/due ตามลำดับข้อค้าง", () => {
    const s = summarizeTasks([
      { id: "a", title: "A", status: "open", description: "รายละเอียด", due_at: "2026-12-13T05:00:00+00:00" },
      { id: "b", title: "B", status: "resolved" },
      { id: "c", title: "C", status: "open" },
    ]);
    expect(s.desc).toEqual(["รายละเอียด", null]);
    expect(s.due).toEqual(["2026-12-13", null]);
    expect(summarizeTasks([{ title: "X", status: "open" }]).desc).toBeUndefined();
  });
});
