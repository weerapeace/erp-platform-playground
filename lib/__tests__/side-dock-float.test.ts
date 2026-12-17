import { describe, it, expect, vi } from "vitest";
vi.mock("@/components/floating-panel", () => ({ FloatingPanel: () => null }));
vi.mock("@/components/icon", () => ({ Icon: () => null }));
vi.mock("@/components/split-handle", () => ({ SplitHandle: () => null }));
import { parseSideDock, dockDefaults, type SideDockDef } from "@/components/side-dock";

const defs: SideDockDef<"a" | "b" | "c">[] = [
  { id: "a", title: "A", icon: "x", defaultShown: true, defaultOpen: true },
  { id: "b", title: "B", icon: "x", defaultShown: true, defaultOpen: false },
  { id: "c", title: "C", icon: "x", defaultShown: true, defaultOpen: false },
];

describe("parseSideDock — แผงที่แยกออกมาลอย", () => {
  it("จำรายการแผงลอยไว้ (ตัดตัวซ้ำ/ตัวที่ไม่มีแล้ว)", () => {
    const l = parseSideDock(defs, { ...dockDefaults(defs), floating: ["b", "zz", "b", "a"] });
    expect(l.floating).toEqual(["b", "a"]);
  });
  it("ค่าเสีย/ไม่มี = ไม่มีแผงลอย", () => {
    expect(parseSideDock(defs, { ...dockDefaults(defs), floating: "b" }).floating).toBeUndefined();
    expect(parseSideDock(defs, { ...dockDefaults(defs), floating: ["zz"] }).floating).toBeUndefined();
    expect(parseSideDock(defs, dockDefaults(defs)).floating).toBeUndefined();
  });
});
