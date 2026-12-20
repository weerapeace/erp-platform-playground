/** 📦 ของของฉัน — กติกาค่า + ค้นหา + หาจากชื่อ (lib/stuff.ts) */
import { describe, expect, it } from "vitest";
import { cleanStuffBody, countBy, matchByName, searchStuff, stuffLink, stuffName, type StuffData, type StuffItem } from "@/lib/stuff";
import { parseUndoSteps } from "@/lib/stuff-server";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const base = { owner_id: ID(99), is_active: true, created_at: "2026-12-20T00:00:00Z", updated_at: "2026-12-20T00:00:00Z", deleted_at: null };
const item = (n: number, name: string, extra: Partial<StuffItem> = {}): StuffItem => ({ ...base, id: ID(n), name, name_en: null, box_id: null, status_id: null, qty: 1, note: null, photo_keys: [], ai_guess: null, ...extra });
const data: StuffData = {
  boxes: [{ ...base, id: ID(10), name: "กล่อง A", name_en: "Box A", note: null, photo_r2_key: null, sort_order: 0 }],
  statuses: [{ ...base, id: ID(20), name: "เสีย", name_en: "Broken", color: "rose", sort_order: 0 }],
  items: [
    item(1, "สายไฟ PC", { name_en: "PC power cable", box_id: ID(10) }),
    item(2, "ฮับ USB 4 ช่อง", { status_id: ID(20) }),
    item(3, "ที่ชาร์จ USB-C 65W", { box_id: ID(10) }),
  ],
};

describe("cleanStuffBody", () => {
  it("เพิ่มของต้องมีชื่อ · ตัดช่องว่าง · ตัดช่องที่ไม่รู้จัก", () => {
    expect(cleanStuffBody("items", { qty: 2 }, false)).toEqual({ ok: false, error: "ต้องกรอกชื่อของ" });
    const r = cleanStuffBody("items", { name: "  สายไฟ   PC ", owner_id: "hack", qty: "3" }, false);
    expect(r).toEqual({ ok: true, patch: { name: "สายไฟ PC", qty: 3 } });
  });
  it("จำนวนต้องเป็นจำนวนเต็ม ≥ 0 · กล่องต้องเป็น uuid · รูปไม่เกิน 12", () => {
    expect(cleanStuffBody("items", { qty: -1 }, true).ok).toBe(false);
    expect(cleanStuffBody("items", { qty: 1.5 }, true).ok).toBe(false);
    expect(cleanStuffBody("items", { box_id: "กล่อง A" }, true).ok).toBe(false);
    expect(cleanStuffBody("items", { box_id: null }, true)).toEqual({ ok: true, patch: { box_id: null } });
    expect(cleanStuffBody("items", { photo_keys: Array.from({ length: 13 }, (_, i) => `k${i}`) }, true).ok).toBe(false);
  });
  it("สีสถานะต้องอยู่ในชุด · แก้แต่ไม่มีช่อง = ผิด", () => {
    expect(cleanStuffBody("statuses", { name: "รอซ่อม", color: "Rose" }, false)).toEqual({ ok: true, patch: { name: "รอซ่อม", color: "rose" } });
    expect(cleanStuffBody("statuses", { name: "x", color: "gold" }, false).ok).toBe(false);
    expect(cleanStuffBody("boxes", {}, true).ok).toBe(false);
  });
});

describe("ค้นหา / หาจากชื่อ", () => {
  it("ทุกคำต้องเจอ ไม่สนลำดับ · ค้นชื่อกล่อง/สถานะได้", () => {
    expect(searchStuff(data, "pc สายไฟ").map((i) => i.id)).toEqual([ID(1)]);
    expect(searchStuff(data, "กล่อง a").map((i) => i.id).sort()).toEqual([ID(1), ID(3)]);
    expect(searchStuff(data, "broken").map((i) => i.id)).toEqual([ID(2)]);
    expect(searchStuff(data, "").length).toBe(3);
  });
  it("ชื่อตรงชนะ 'มีคำนี้' · id ตรงได้ตัวเดียว · ไม่เจอ = ว่าง", () => {
    expect(matchByName(data.items, "usb").length).toBe(2);
    expect(matchByName(data.items, "สายไฟ pc").map((i) => i.id)).toEqual([ID(1)]);
    expect(matchByName(data.items, ID(3)).map((i) => i.id)).toEqual([ID(3)]);
    expect(matchByName(data.boxes, "box a").length).toBe(1);
    expect(matchByName(data.items, "เมาส์")).toEqual([]);
  });
  it("นับของต่อกล่อง · ชื่อตามภาษา · ลิงก์มุมมอง", () => {
    expect(countBy(data.items, "box_id").get(ID(10))).toBe(2);
    expect(stuffName(data.boxes[0], "en")).toBe("Box A");
    expect(stuffName(data.items[1], "en")).toBe("ฮับ USB 4 ช่อง");
    expect(stuffLink({ view: "box", box: ID(10) })).toBe(`/misc/stuff?view=box&box=${ID(10)}`);
    expect(stuffLink()).toBe("/misc/stuff");
  });
});

describe("ขั้นย้อนกลับจาก audit", () => {
  it("รับเฉพาะชนิด/รหัสที่ถูก · before ว่าง = เพิ่งสร้าง", () => {
    expect(parseUndoSteps([{ kind: "items", id: ID(1), before: null }, { kind: "cats", id: ID(2) }, { kind: "boxes", id: "x" }, null, { kind: "boxes", id: ID(10), before: { name: "เดิม" } }]))
      .toEqual([{ kind: "items", id: ID(1), before: null }, { kind: "boxes", id: ID(10), before: { name: "เดิม" } }]);
    expect(parseUndoSteps("nope")).toEqual([]);
  });
});
