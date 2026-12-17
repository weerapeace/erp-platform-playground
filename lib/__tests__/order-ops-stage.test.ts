import { describe, expect, it } from "vitest";
import { countStages, filterNoteRows, noteRowGroup, instructionMissing, orderAwaitingPayment, orderClosedForOps, stageOf, stageText, INS_STAGES } from "../order-ops-stage";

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
    // ร้านแพ็ก/ส่งแล้ว = ไม่นับค้าง แม้มีคำสั่งค้าง (2026-12-16) · เสร็จแล้วยังเป็น "เสร็จ"
    expect(stageOf({ work: "todo", closed: true, print: { state: "todo" }, missing: [] })).toBeNull();
    expect(stageOf({ work: "done", closed: true, print: { state: "done" }, missing: [] })).toBe("done");
  });
  it("ร้านปิดงาน: ส่งแล้ว/ยกเลิกเสมอ · แพ็กแล้วเมื่อเปิดสวิตช์", () => {
    expect(orderClosedForOps("shipped", null, false)).toBe(true);
    expect(orderClosedForOps("cancelled", null, false)).toBe(true);
    expect(orderClosedForOps("packed", null, false)).toBe(false);
    expect(orderClosedForOps("packed", null, true)).toBe(false); // ร้านนัดขนส่งแล้ว แต่ยังไม่แพ็กจริง = ยังค้าง
    expect(orderClosedForOps("new", "2026-12-16T10:00:00Z", true)).toBe(true);
    expect(orderClosedForOps("new", "2026-12-16T10:00:00Z", false)).toBe(false);
    expect(orderClosedForOps("new", null, true)).toBe(false);
    expect(orderClosedForOps(null, null, true)).toBe(false);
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

describe("noteRowGroup — ป้ายกลุ่มตอนค้นทุกกลุ่ม", () => {
  const base = { work: "none", closed: false, status: "ready", ship_by_at: null, packed_at: null, note: null, special_wrap: [], kind: { card: false, engrave: true }, print: { state: "none" }, engrave: { needs_name: false }, instructions: [], stage: "waiting" as const, not_special: false };
  it("ค้าง / เสร็จ / ไม่ใช่งานพิเศษ", () => {
    expect(noteRowGroup(base)).toBe("open");
    expect(noteRowGroup({ ...base, work: "done", stage: "done" })).toBe("done");
    expect(noteRowGroup({ ...base, not_special: true })).toBe("hidden");
  });
  it("แพ็กจริงที่หน้าแพ็ก/ส่งแล้ว คำสั่งยังไม่ทำ = แพ็ก/ส่งแล้ว ยังไม่ปิดงาน · ยกเลิก = ปิดแล้ว", () => {
    expect(noteRowGroup({ ...base, work: "todo", closed: true, status: "packed", packed_at: "2026-12-17T03:00:00Z", stage: null, instructions: [{ status: "todo" }] })).toBe("packed_undone");
    expect(noteRowGroup({ ...base, work: "todo", closed: true, status: "shipped", stage: null, instructions: [{ status: "todo" }] })).toBe("packed_undone");
    // เคส 26121748SW25H1: ร้านขึ้น packed (นัดขนส่ง) แต่ยังไม่แพ็กจริง → ไม่ปิด = อยู่ในค้าง (2026-12-17)
    expect(orderClosedForOps("packed", null, true)).toBe(false);
    expect(noteRowGroup({ ...base, closed: true, status: "cancelled", stage: null })).toBe("closed");
  });
});

describe("orderAwaitingPayment — ออเดอร์รอจ่ายไม่ขึ้นหน้าคำสั่งพิเศษ", () => {
  it("ยังไม่จ่าย = ซ่อน · จ่ายแล้ว/ไม่รู้ = แสดง", () => {
    // เคส Lazada 1143257790336199: platform_status unpaid (2026-12-17)
    expect(orderAwaitingPayment("unpaid")).toBe(true);
    expect(orderAwaitingPayment("UNPAID")).toBe(true);
    expect(orderAwaitingPayment("LINE_UNPAID")).toBe(true);
    expect(orderAwaitingPayment("ON_HOLD")).toBe(false);
    expect(orderAwaitingPayment("READY_TO_SHIP")).toBe(false);
    expect(orderAwaitingPayment(null)).toBe(false);
  });
});
