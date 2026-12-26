import { describe, expect, it } from "vitest";
import { buildKindSpec, countNoteRowsLocal, filterNoteRows, guessCommandIcon, rowCardKinds, rowKindCommands, OTHER_BUCKET } from "../order-ops-stage";
import { erpIconDef } from "../erp-icons";

// การ์ดชนิดงานตามคำสั่งที่ตั้งเอง (เจ้าของเลือกแบบ B 2026-12-17) — ตั้งชื่อคำสั่งตามข้อมูลจริงใน order_ops_options
const OPTS = [
  { kind: "instruction_command", label: "ห่อ", value: null, is_active: true, sort_order: 1 },
  { kind: "instruction_command", label: "การ์ดธรรมดา", value: null, is_active: true, sort_order: 2 },
  { kind: "instruction_command", label: "การ์ดพิเศษ", value: null, is_active: true, sort_order: 3 },
  { kind: "instruction_command", label: "แก้ไซส์เข็มขัด", value: "phrase", is_active: true, sort_order: 4 },
  { kind: "instruction_command", label: "ตัดชื่อออก", value: "none", is_active: true, sort_order: 5 },
  { kind: "instruction_command", label: "เปลี่ยนสินค้า", value: null, is_active: true, sort_order: 6 },
  { kind: "instruction_command", label: "อื่นๆ", value: null, is_active: true, sort_order: 7 },
  { kind: "instruction_command", label: "เลิกใช้แล้ว", value: null, is_active: false, sort_order: 8 },
  { kind: "repair_topic", label: "ซ่อมหัวเข็มขัด", value: null, is_active: true, sort_order: 1 },
];
const spec = buildKindSpec(OPTS);
const base = { work: "todo", closed: false, status: "ready", ship_by_at: null, packed_at: null, note: null, special_wrap: [], kind: { card: false, engrave: false }, print: { state: "none" }, engrave: { needs_name: false }, stage: "print" as const, not_special: false };
const ins = (...commands: string[]) => [{ status: "todo", commands }];
const rows = [
  { ...base, id: "wrap", kind: { card: true, engrave: false }, instructions: ins("ห่อ") },
  { ...base, id: "size", instructions: ins("แก้ไซส์เข็มขัด") },                       // เคสที่เจ้าของเจอ: ไม่มีหมายเหตุ ไม่ใช่แชท
  { ...base, id: "both", kind: { card: true, engrave: false }, instructions: ins("การ์ดพิเศษ", "ตัดชื่อออก") },
  { ...base, id: "legacy", instructions: ins("แนบข้อความพิเศษ") },                   // ชื่อเก่าไม่อยู่ในรายการ → อื่นๆ
  { ...base, id: "legacyCard", kind: { card: true, engrave: false }, instructions: ins("ห่อของขวัญ") }, // ของเก่าแบบห่อ → การ์ด/ห่ออื่น ๆ
  { ...base, id: "noteCard", kind: { card: true, engrave: false }, work: "none", stage: "waiting" as const, instructions: [] }, // การ์ดจากหมายเหตุ ยังไม่มีคำสั่ง
  { ...base, id: "engrave", kind: { card: false, engrave: true }, instructions: [{ status: "todo", commands: [] }] },
];
const ids = (kind: string) => filterNoteRows(rows, "all", kind, Date.now(), spec).map((r) => r.id);

describe("ชนิดงานตามคำสั่งที่ตั้งเอง", () => {
  it("แยกคำสั่งการ์ด/ห่อ กับคำสั่งอื่น · เฉพาะที่เปิดใช้ · เรียงตามลำดับ", () => {
    expect(spec.card.map((o) => o.label)).toEqual(["ห่อ", "การ์ดธรรมดา", "การ์ดพิเศษ"]);
    expect(spec.other.map((o) => o.label)).toEqual(["แก้ไซส์เข็มขัด", "ตัดชื่อออก", "เปลี่ยนสินค้า", "อื่นๆ"]);
    expect(spec.otherBucket).toBe("อื่นๆ");
    expect(buildKindSpec(OPTS.filter((o) => o.label !== "อื่นๆ")).otherBucket).toBe(OTHER_BUCKET);
  });
  it("แถวที่มีแต่คำสั่งที่ตั้งเอง ต้องหาเจอในการ์ด 'คำสั่งอื่น' + ชิปของคำสั่งนั้น", () => {
    expect(ids("cmd")).toEqual(["size", "both", "legacy"]);
    expect(ids("cmd:แก้ไซส์เข็มขัด")).toEqual(["size"]);
    expect(ids("cmd:ตัดชื่อออก")).toEqual(["both"]);
    expect(ids("cmd:อื่นๆ")).toEqual(["legacy"]);
  });
  it("การ์ด/ห่อแยกรายคำสั่ง · งานการ์ดที่ยังไม่มีคำสั่งเข้า ห่อ/การ์ดธรรมดา ไม่ตกหล่น (2026-12-26)", () => {
    expect(ids("c:ห่อ")).toEqual(["wrap", "legacyCard"]);
    expect(ids("c:การ์ดธรรมดา")).toEqual(["noteCard"]);
    expect(ids("c:การ์ดพิเศษ")).toEqual(["both"]);
    expect(ids("c:*")).toEqual(["legacyCard", "noteCard"]);
    expect(ids("card")).toEqual(["wrap", "both", "legacyCard", "noteCard"]); // ลิงก์เก่า ?kind=card ยังได้ครบ
  });
  it("ตัวเลขการ์ดตรงกับที่กรองได้", () => {
    const c = countNoteRowsLocal(rows, "all", Date.now(), spec);
    expect(c["kind_cmd"]).toBe(3);
    expect(c["kind_cmd:แก้ไซส์เข็มขัด"]).toBe(1);
    expect(c["kind_cmd:เปลี่ยนสินค้า"]).toBe(0);
    expect(c["kind_cmd:อื่นๆ"]).toBe(1);
    expect(c["kind_c:ห่อ"]).toBe(2);
    expect(c["kind_c:การ์ดธรรมดา"]).toBe(1);
    expect(c["kind_c:*"]).toBe(2);
  });
  it("หมายเหตุพูดถึงห่อ/การ์ด → เข้าช่องที่ตรง · พูดทั้งคู่ = ทั้งสองช่อง · ไม่ชัด = การ์ดธรรมดา", () => {
    const k = (note: string | null, extra: Record<string, unknown> = {}) => [...rowCardKinds({ note, kind: { card: true, engrave: false }, instructions: [], special_wrap: [], ...extra }, spec)];
    expect(k("ช่วยห่อให้ด้วย")).toEqual(["ห่อ"]);
    expect(k("เขียนการ์ดวันเกิด")).toEqual(["การ์ดธรรมดา"]);
    expect(k("ห่อ + การ์ด")).toEqual(["ห่อ", "การ์ดธรรมดา"]);
    expect(k("เป็นของขวัญ")).toEqual(["การ์ดธรรมดา"]);
    expect(k(null, { special_wrap: ["GIFT01"] })).toEqual(["ห่อ"]);
    expect(k(null, { cards: [{}] })).toEqual(["การ์ดธรรมดา"]);
    expect(k("การ์ด", { kind: { card: false, engrave: false } })).toEqual([]);
    expect([...rowCardKinds({ note: "การ์ด", kind: { card: true, engrave: false }, instructions: [] }, buildKindSpec([]))]).toEqual([]);
  });
  it("ไม่ส่งชุดคำสั่ง = ชื่อทั้งหมดไปกอง 'อื่น' (ไม่พัง)", () => {
    expect(rowKindCommands({ instructions: ins("แก้ไซส์เข็มขัด") }, buildKindSpec([])).other.has(OTHER_BUCKET)).toBe(true);
  });
  it("ไอคอนที่เดาจากชื่อมีอยู่จริงในทะเบียนไอคอน", () => {
    for (const l of [...OPTS.map((o) => o.label), OTHER_BUCKET, "อะไรก็ได้"]) expect(erpIconDef(guessCommandIcon(l)), l).not.toBeNull();
  });
});
