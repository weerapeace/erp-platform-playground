import { describe, expect, it } from "vitest";
import { clampMenuPosition, findShortcutItem, sortDangerLast, type CtxItemLike } from "@/lib/context-menu";

describe("clampMenuPosition", () => {
  it("วางตรงจุดที่คลิกเมื่อพอดีจอ", () => {
    expect(clampMenuPosition(100, 100, 200, 300, 1280, 800)).toEqual({ left: 100, top: 100 });
  });
  it("ล้นขวา = เปิดไปทางซ้ายของเมาส์", () => {
    expect(clampMenuPosition(1200, 100, 200, 300, 1280, 800)).toEqual({ left: 1000, top: 100 });
  });
  it("ล้นล่าง = ดันขึ้นให้พอดีจอ", () => {
    expect(clampMenuPosition(100, 700, 200, 300, 1280, 800)).toEqual({ left: 100, top: 492 });
  });
  it("เมนูสูงกว่าจอ = ชิดบน", () => {
    expect(clampMenuPosition(100, 50, 200, 900, 1280, 800).top).toBe(8);
  });
});

describe("findShortcutItem", () => {
  const items: CtxItemLike[] = [
    { key: "open", shortcut: "Enter" },
    { key: "status", shortcut: "S" },
    { type: "divider", key: "d" },
    { key: "off", shortcut: "X", disabled: true },
  ];
  it("ไม่สนตัวเล็กตัวใหญ่", () => { expect(findShortcutItem(items, "s")?.key).toBe("status"); });
  it("ปุ่ม Enter", () => { expect(findShortcutItem(items, "Enter")?.key).toBe("open"); });
  it("ข้ามคำสั่งที่ปิดใช้", () => { expect(findShortcutItem(items, "x")).toBeNull(); });
  it("ไม่เจอ = null", () => { expect(findShortcutItem(items, "q")).toBeNull(); });
});

describe("sortDangerLast", () => {
  const div = (key: string): CtxItemLike => ({ type: "divider", key });
  it("ย้ายคำสั่งอันตรายไปท้ายพร้อมเส้นคั่น", () => {
    const r = sortDangerLast<CtxItemLike>([{ key: "del", danger: true }, { key: "a" }, div("x"), { key: "b" }], div);
    expect(r.map((i) => i.key)).toEqual(["a", "x", "b", "__danger_divider", "del"]);
  });
  it("ตัดเส้นคั่นซ้ำและหัวท้าย", () => {
    const r = sortDangerLast<CtxItemLike>([div("1"), { key: "a" }, div("2"), div("3")], div);
    expect(r.map((i) => i.key)).toEqual(["a"]);
  });
});
