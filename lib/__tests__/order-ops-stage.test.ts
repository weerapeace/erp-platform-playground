import { describe, expect, it } from "vitest";
import { countStages, filterNoteRows, instructionMissing, stageOf, stageText, INS_STAGES } from "../order-ops-stage";

const box = (c: string) => (c.includes("การ์ด") ? "card" : c.includes("เปลี่ยน") ? "swap" : "none");

describe("order-ops-stage (สถานะคำสั่งพิเศษ 5 ขั้น)", () => {
  it("ขาดชื่อสลัก / ข้อความการ์ด / สินค้าที่จะเปลี่ยน", () => {
    expect(instructionMissing({ engrave: true, engrave_text: " " }, box)).toEqual(["ชื่อที่จะสลัก"]);
    expect(instructionMissing({ commands: ["การ์ดธรรมดา"], command_details: {} }, box)).toEqual(["ข้อความบนการ์ดธรรมดา"]);
    expect(instructionMissing({ commands: ["เปลี่ยนสินค้า"] }, box)).toEqual(["สินค้าที่จะเปลี่ยนสินค้า"]);
  });
  it("การ์ดสำเร็จรูป / มีการ์ดแล้ว / มีข้อความ = ไม่ขาด · เสร็จแล้ว = ไม่ขาด", () => {
    expect(instructionMissing({ commands: ["การ์ดธรรมดา"], command_details: { การ์ดธรรมดา: { ready: true } } }, box)).toEqual([]);
    expect(instructionMissing({ commands: ["การ์ดธรรมดา"], command_details: { การ์ดธรรมดา: { card_id: "x" } } }, box)).toEqual([]);
    expect(instructionMissing({ commands: ["การ์ดธรรมดา"], command_details: { การ์ดธรรมดา: { message: "HBD" } } }, box)).toEqual([]);
    expect(instructionMissing({ engrave: true, engrave_text: "", status: "done" }, box)).toEqual([]);
    expect(instructionMissing({ commands: ["ห่อ"] }, box)).toEqual([]);
  });
  it("ลำดับขั้น: เสร็จ > ไม่มีคำสั่ง > ขาด > รอพิมพ์ > รอของ", () => {
    expect(stageOf({ work: "done", print: { state: "todo" }, missing: ["x"] })).toBe("done");
    expect(stageOf({ work: "none", print: { state: "none" }, missing: [] })).toBe("waiting");
    expect(stageOf({ work: "none", closed: true, print: { state: "none" }, missing: [] })).toBeNull();
    expect(stageOf({ work: "todo", print: { state: "todo" }, missing: ["ชื่อที่จะสลัก"] })).toBe("incomplete");
    expect(stageOf({ work: "todo", print: { state: "todo" }, missing: [] })).toBe("print");
    expect(stageOf({ work: "todo", print: { state: "done" }, missing: [] })).toBe("wait");
  });
  it("ป้ายในตาราง + นับต่อขั้น", () => {
    expect(stageText("incomplete", ["ชื่อที่จะสลัก"])).toBe("กรอกไม่ครบ: ขาดชื่อที่จะสลัก");
    expect(stageText("incomplete", ["a", "b", "c"])).toBe("กรอกไม่ครบ: ขาดa, b +1");
    expect(stageText("print", [])).toBe("รอพิมพ์");
    const c = countStages([{ stage: "print" }, { stage: "print" }, { stage: "done" }, { stage: null }] as never);
    expect(Object.keys(c).sort()).toEqual([...INS_STAGES].sort());
  });
});

describe("filterNoteRows — คัดรายการงานพิเศษ (API + หน้าจอใช้ตัวเดียวกัน)", () => {
  const NOW = new Date("2026-12-15T10:00:00+07:00").getTime();
  const base = { work: "none", closed: false, status: "ready", ship_by_at: null, packed_at: null, note: "ขอการ์ด", special_wrap: [], kind: { card: true, engrave: false }, print: { state: "none" }, engrave: { needs_name: false }, instructions: [], stage: "waiting" as const, not_special: false };
  const rows = [
    { ...base, id: "a" },
    { ...base, id: "b", work: "todo", kind: { card: false, engrave: true }, stage: "print" as const, print: { state: "todo" } },
    { ...base, id: "c", not_special: true },
    { ...base, id: "d", ship_by_at: "2026-12-16T12:00:00+07:00" },
    { ...base, id: "e", closed: true, status: "shipped", stage: null },
    { ...base, id: "f", work: "done", stage: "done" as const, instructions: [{ status: "done", done_at: "2026-12-15T08:00:00+07:00" }] },
  ];
  const ids = (state: string, kind = "") => filterNoteRows(rows, state, kind, NOW).map((r) => r.id);
  it("ซ่อน 'ไม่ใช่งานพิเศษ' ทุกแท็บ ยกเว้นแท็บ hidden", () => {
    expect(ids("all")).not.toContain("c");
    expect(ids("hidden")).toEqual(["c"]);
  });
  it("สถานะ + ชนิด", () => {
    expect(ids("no_ins")).toEqual(["a", "d"]);
    expect(ids("open")).toEqual(["a", "b", "d"]);
    expect(ids("print")).toEqual(["b"]);
    expect(ids("all", "engrave")).toEqual(["b"]);
    expect(ids("open", "card")).toEqual(["a", "d"]);
    expect(ids("due_soon")).toEqual(["d"]);
    expect(ids("done_today")).toEqual(["f"]);
  });
});
