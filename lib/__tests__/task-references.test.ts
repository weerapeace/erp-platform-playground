import { describe, it, expect } from "vitest";
import { appendReferenceEmbed, setReferenceMark, taskReferences } from "@/lib/task-references";

const scene = () => ({
  elements: [
    { id: "f1", type: "frame", name: "Reference", x: 0, y: 0, width: 600, height: 400 },
    { id: "v1", type: "embeddable", link: "https://www.tiktok.com/@a/video/123", frameId: "f1", x: 10, y: 10, width: 300, height: 500, version: 3 },
    { id: "v2", type: "embeddable", link: "https://www.pinterest.com/pin/456/", x: 700, y: 10, width: 300, height: 400 },
    { id: "gone", type: "embeddable", link: "https://youtu.be/x", isDeleted: true, x: 0, y: 0 },
    { id: "t1", type: "text", text: "hello", x: 0, y: 600, width: 100, height: 20 },
  ],
  files: {},
});

describe("Reference ของงาน", () => {
  it("รายการ = คลิปบนกระดาน (ข้ามที่ลบแล้ว) · ยังไม่ติ๊ก", () => {
    const r = taskReferences(scene());
    expect(r.total).toBe(2);
    expect(r.done).toBe(0);
    expect(r.albums[0].label).toBe("Reference");
  });
  it("ติ๊ก → เก็บที่ตัวคลิป + bump version · ยกเลิก → เอาออก", () => {
    const s1 = setReferenceMark(scene(), "v1", { by: "Ai", at: "2026-11-30T10:00:00Z" })!;
    const v1 = (s1.elements as Record<string, unknown>[]).find((e) => e.id === "v1")!;
    expect((v1.customData as Record<string, unknown>).refDone).toBeTruthy();
    expect(v1.version).toBe(4);
    expect(taskReferences(s1).done).toBe(1);
    const s2 = setReferenceMark(s1, "v1", null)!;
    expect(taskReferences(s2).done).toBe(0);
  });
  it("ติ๊กชิ้นที่ไม่มี = null", () => { expect(setReferenceMark(scene(), "nope", null)).toBeNull(); });
  it("เพิ่มลิงก์ = วางใต้ของเดิม", () => {
    const { scene: s, id } = appendReferenceEmbed(scene(), { link: "https://youtu.be/abc", width: 560, height: 315 }, 1000);
    const el = (s.elements as Record<string, unknown>[]).find((e) => e.id === id)!;
    expect(el.type).toBe("embeddable");
    expect(el.y).toBe(660);
    expect(taskReferences(s).total).toBe(3);
  });
  it("กระดานว่าง/ยังไม่มี → วางที่ 0,0", () => {
    const { scene: s } = appendReferenceEmbed(null, { link: "https://youtu.be/abc", width: 560, height: 315 });
    expect((s.elements as Record<string, unknown>[])[0]).toMatchObject({ x: 0, y: 0 });
  });
});
