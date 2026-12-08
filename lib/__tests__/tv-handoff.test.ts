import { describe, expect, it } from "vitest";
import { cleanHandoff, handoffHeader, handoffSpec, stripHandoff, TV_HO_MAX_COLORS, TV_HO_MAX_REFS } from "@/lib/tv-handoff";
import { addPage, cleanLayout, duplicatePage, type TvWidget } from "@/lib/tv-dashboard";

const IMG = "data:image/jpeg;base64,AAAA";

describe("แท็บส่งต่อ (ho) — cleanHandoff", () => {
  it("ว่างทั้งหมด = ไม่เก็บ", () => {
    expect(cleanHandoff(undefined)).toBeUndefined();
    expect(cleanHandoff({ table: "  ", refresh: "ทุก 1 นาที", refs: [], colors: [] })).toBeUndefined();
  });
  it("เก็บข้อความ + รีเฟรช (ค่าเริ่ม ทุก 1 นาที ไม่ต้องเก็บ) · ค่าแปลกตัดทิ้ง", () => {
    expect(cleanHandoff({ table: "manufacturing_orders", filter: "ยังไม่เสร็จ", refresh: "ทุก 5 นาที", note: "n", style: "s", junk: 1 }))
      .toEqual({ table: "manufacturing_orders", filter: "ยังไม่เสร็จ", refresh: "ทุก 5 นาที", note: "n", style: "s" });
    expect(cleanHandoff({ table: "x", refresh: "ทุกวัน" })).toEqual({ table: "x" });
  });
  it(`สี: hex เท่านั้น ไม่ซ้ำ สูงสุด ${TV_HO_MAX_COLORS}`, () => {
    const ho = cleanHandoff({ colors: ["#2563EB", "#2563eb", "red", "#111111", "#222222", "#333333", "#444444", "#555555", "#666666"] });
    expect(ho?.colors).toEqual(["#2563eb", "#111111", "#222222", "#333333", "#444444", "#555555"]);
  });
  it(`รูปอ้างอิง: dataURL รูปเท่านั้น สูงสุด ${TV_HO_MAX_REFS} · ลิงก์ภายนอก/ไฟล์ใหญ่ตัดทิ้ง`, () => {
    const refs = [1, 2, 3, 4, 5].map((i) => ({ name: `r${i}.jpg`, src: IMG }));
    expect(cleanHandoff({ refs })?.refs).toHaveLength(TV_HO_MAX_REFS);
    expect(cleanHandoff({ refs: [{ name: "x", src: "https://evil.example/x.png" }] })).toBeUndefined();
    expect(cleanHandoff({ refs: [{ name: "x", src: `data:image/jpeg;base64,${"A".repeat(90_000)}` }] })).toBeUndefined();
  });
});

describe("ho อยู่ใน layout (ร่าง/เวอร์ชัน) แต่ไม่ไปถึงทีวี", () => {
  const w = { id: "a", type: "kpi", x: 0, y: 0, w: 3, h: 2, ho: { table: "mo", colors: ["#2563eb"], refs: [{ name: "r.jpg", src: IMG }] } };
  it("cleanLayout เก็บ ho", () => {
    expect(cleanLayout({ widgets: [w] }).widgets[0].ho).toEqual({ table: "mo", colors: ["#2563eb"], refs: [{ name: "r.jpg", src: IMG }] });
  });
  it("stripHandoff ตัด ho ออก (ไม่แก้ก้อนเดิม) · ไม่มี ho = คืนตัวเดิม", () => {
    const l = cleanLayout({ widgets: [w, { id: "b", type: "clock", x: 4, y: 0, w: 3, h: 2 }] });
    const s = stripHandoff(l);
    expect(s.widgets.every((x) => x.ho === undefined)).toBe(true);
    expect(JSON.stringify(s)).not.toContain("base64");
    expect(l.widgets[0].ho).toBeDefined();
    expect(stripHandoff(s)).toBe(s);
  });
  it("ทำสำเนาหน้า = ho ติดไปกับกล่องสำเนา", () => {
    const l = addPage(cleanLayout({ widgets: [w] }))!;
    const d = duplicatePage(l, 0)!;
    expect(d.widgets.filter((x) => x.ho?.table === "mo")).toHaveLength(2);
  });
});

describe("ข้อความคัดลอก (Markdown)", () => {
  const w: TvWidget = { id: "a", type: "kpi", x: 2, y: 1, w: 3, h: 2, title: "งานเลยกำหนด", pg: 1, bg: "#ffffff", ho: { table: "manufacturing_orders", refs: [{ name: "ref.png", src: IMG }], colors: ["#dc2626"] } };
  it("มีตำแหน่ง/หน้า แหล่งข้อมูล ตาราง สี รูป ค่าหน้าตา + หัวกติกาโปรเจกต์", () => {
    const t = handoffHeader() + handoffSpec(w, { deptLabel: "ผลิต", kindLabel: "ตัวเลข (KPI)", sourceLabel: "ใบสั่งผลิต (MO) ที่กำลังทำ", usesData: true, pageName: "กราฟและคิว" });
    expect(t).toContain("ห้ามแก้ค่ากลาง");
    expect(t).toContain('## กล่อง "งานเลยกำหนด" (ตัวเลข (KPI)) · จอแผนกผลิต');
    expect(t).toContain("x=2 y=1 กว้าง 3 สูง 2 ช่อง · หน้าที่ 2 (กราฟและคิว)");
    expect(t).toContain("แหล่งข้อมูล: ใบสั่งผลิต (MO) ที่กำลังทำ");
    expect(t).toContain("ตาราง/ฟิลด์ในระบบ: manufacturing_orders");
    expect(t).toContain("รีเฟรช: ทุก 1 นาที");
    expect(t).toContain("สีธีมที่อยากได้: #dc2626");
    expect(t).toContain("ref.png (แนบรูปจริงในแชทเอง)");
    expect(t).toContain("bg=#ffffff");
    expect(t).not.toContain("base64");
  });
  it("กล่องที่ไม่ใช้ข้อมูล / ยังไม่เลือก", () => {
    expect(handoffSpec({ id: "c", type: "clock", x: 0, y: 0, w: 2, h: 2 }, { deptLabel: "QC", kindLabel: "นาฬิกา", sourceLabel: null, usesData: false })).toContain("แหล่งข้อมูล: ไม่ใช้ข้อมูลจากระบบ");
    expect(handoffSpec({ id: "c", type: "list", x: 0, y: 0, w: 4, h: 4 }, { deptLabel: "QC", kindLabel: "ตาราง", sourceLabel: null, usesData: true })).toContain("แหล่งข้อมูล: (ยังไม่ได้เลือก)");
  });
});
