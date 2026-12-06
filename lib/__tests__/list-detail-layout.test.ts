import { describe, expect, it } from "vitest";
import { canListArrowNav, listSibling } from "@/lib/list-detail-nav";

const ev = (p: Partial<KeyboardEvent> & { target?: unknown } = {}) =>
  ({ altKey: false, ctrlKey: false, metaKey: false, defaultPrevented: false, target: null, ...p }) as unknown as KeyboardEvent;

describe("ListDetailLayout ↑↓", () => {
  it("รายการก่อนหน้า/ถัดไป", () => {
    const ids = ["a", "b", "c"];
    expect(listSibling(ids, "b", 1)).toBe("c");
    expect(listSibling(ids, "b", -1)).toBe("a");
    expect(listSibling(ids, "c", 1)).toBeNull();
    expect(listSibling(ids, "a", -1)).toBeNull();
    expect(listSibling(ids, null, 1)).toBe("a");      // ยังไม่เลือก ↓ = ตัวแรก
    expect(listSibling(ids, "zz", 1)).toBe("a");      // ตัวที่เลือกถูกกรองออก ↓ = ตัวแรก
    expect(listSibling([], "a", 1)).toBeNull();
  });
  it("ไม่เลื่อนเมื่อกด Ctrl/Alt · มีป๊อปเปิด · กดซ้ำไปแล้ว", () => {
    expect(canListArrowNav(ev(), false)).toBe(true);
    expect(canListArrowNav(ev({ ctrlKey: true }), false)).toBe(false);
    expect(canListArrowNav(ev({ altKey: true }), false)).toBe(false);
    expect(canListArrowNav(ev({ defaultPrevented: true }), false)).toBe(false);
    expect(canListArrowNav(ev(), true)).toBe(false);
  });
  it("ไม่เลื่อนตอนพิมพ์ในช่องกรอก", () => {
    const typing = { closest: (sel: string) => (sel.includes("textarea") ? {} : null) };
    expect(canListArrowNav(ev({ target: typing as unknown as EventTarget }), false)).toBe(false);
    const plain = { closest: () => null };
    expect(canListArrowNav(ev({ target: plain as unknown as EventTarget }), false)).toBe(true);
  });
});
