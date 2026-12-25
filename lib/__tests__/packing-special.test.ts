import { describe, it, expect } from "vitest";
import { parsePackCommand, PACK_COMMANDS, packSpecialItems, specialKindOf, specialSummary } from "@/lib/packing";
import { PACK_SOUND_KEYS, PACK_SOUND_INFO } from "@/lib/packing-sound";

// 🎁 งานพิเศษตอนแพ็ค (สเปก 6 ธ.ค. 2569 · เจ้าของเลือกแบบบล็อก + ข้อเสนอ 1,2,3,5)
describe("การ์ดรับทราบ + การ์ดไทย/อังกฤษ", () => {
  it("*PK-ACK = รับทราบ (ตัวเล็กก็ได้)", () => {
    expect(parsePackCommand("*PK-ACK")).toEqual({ kind: "ack" });
    expect(parsePackCommand(" *pk-ack ")).toEqual({ kind: "ack" });
    expect(parsePackCommand("PK-ACK")).toBeNull();
  });
  it("การ์ดทุกใบมีบรรทัดอังกฤษ และรหัสไม่ซ้ำกัน", () => {
    for (const c of PACK_COMMANDS) { expect(c.en.trim()).not.toBe(""); expect(parsePackCommand(c.code)).not.toBeNull(); }
    expect(new Set(PACK_COMMANDS.map((c) => c.code)).size).toBe(PACK_COMMANDS.length);
    expect(PACK_COMMANDS.find((c) => c.code === "*PK-ACK")?.en).toBe("Acknowledged");
  });
  it("มีเสียง 'งานพิเศษ' ในชุดเสียง (DB check ต้องมี key นี้ด้วย — migration 202701062300)", () => {
    expect(PACK_SOUND_KEYS).toContain("special");
    expect(PACK_SOUND_INFO.special.label).toBe("งานพิเศษ");
  });
});

describe("packSpecialItems — รวมงานพิเศษของออเดอร์", () => {
  it("ออเดอร์ธรรมดา = ไม่มีรายการ (ไม่ต้องรับทราบ)", () => {
    expect(packSpecialItems([], [], false)).toEqual([]);
  });
  it("สลักชื่อ + ห่อ + การ์ด รวมเป็นรายการเดียว · ทำแล้ว = ไม่ todo", () => {
    const items = packSpecialItems(
      [{ commands: ["ห่อ", "การ์ดธรรมดา"], engrave: true, engrave_text: "SOMCHAI", engrave_type: "เลเซอร์", engrave_position: "ด้านใน", note: "ห่อสีชมพู", status: "done" }],
      [{ message: "สุขสันต์วันเกิด", done: true }],
    );
    expect(items.map((i) => i.kind)).toEqual(["engrave", "wrap", "card", "other", "card"]);
    expect(items[0]).toMatchObject({ label: "สลักชื่อ", text: "SOMCHAI — เลเซอร์ · ด้านใน", todo: false });
    expect(items.every((i) => !i.todo)).toBe(true);
    expect(specialSummary(items)).toContain("สลัก SOMCHAI");
  });
  it("หน้าคำสั่งพิเศษยังไม่เสร็จ / การ์ดยังไม่พิมพ์ = todo (ข้อเสนอ 1)", () => {
    const items = packSpecialItems([{ commands: [], engrave: true, engrave_text: "ANN", status: "todo" }], [{ message: null, done: false }]);
    expect(items.filter((i) => i.todo)).toHaveLength(2);
  });
  it("ลูกค้าขอการ์ดในโน้ต แต่ยังไม่มีการ์ด = เตือน todo", () => {
    expect(packSpecialItems([], [], true)).toEqual([{ kind: "card", label: "ลูกค้าขอการ์ด/ห่อของขวัญ", text: "ยังไม่ได้เขียนการ์ด", todo: true, need: true, keys: ["card-wanted"] }]);
  });
  it("คำสั่งซ้ำจากหลายใบ = โชว์ครั้งเดียว", () => {
    const one = { commands: ["ห่อ"], engrave: false, engrave_text: null, status: "done" };
    expect(packSpecialItems([one, one])).toHaveLength(1);
  });
  it("ชนิดงานจากชื่อคำสั่งจริงในระบบ", () => {
    expect(specialKindOf("ห่อของขวัญ")).toBe("wrap");
    expect(specialKindOf("การ์ดพิเศษ")).toBe("card");
    expect(specialKindOf("แก้ไซส์เข็มขัด")).toBe("size");
    expect(specialKindOf("เปลี่ยนสินค้า")).toBe("other");
  });
});
