import { describe, expect, it } from "vitest";
import { moveShortcut, parseShortcutSet, pickShortcutSet, resolveShortcuts, type ShortcutMenu } from "@/lib/shortcut-bar";

const menus: ShortcutMenu[] = [
  { href: "/a", label: "เมนู A", icon: "i:package", permission_key: null },
  { href: "/sales/orders", label: "ใบสั่งขาย", icon: null, permission_key: "so.view" },
];

describe("shortcut-bar", () => {
  it("parse: ตัด href ภายนอก/ซ้ำ/ผิดรูป", () => {
    const s = parseShortcutSet({ items: [{ href: "/a" }, { href: "/a" }, { href: "https://x" }, { href: "//evil" }, { nope: 1 }, { href: "/b", label: " ชื่อ " }] });
    expect(s?.items.map((i) => i.href)).toEqual(["/a", "/b"]);
    expect(s?.items[1].label).toBe("ชื่อ");
    expect(parseShortcutSet(null)).toBeNull();
  });

  it("ลำดับ: ของฉัน > ชุดกลาง > ค่าเริ่มต้น · ชุดกลางว่าง = ค่าเริ่มต้น", () => {
    const d = [{ href: "/d" }];
    expect(pickShortcutSet({ items: [{ href: "/m" }] }, { items: [{ href: "/t" }] }, d).source).toBe("mine");
    expect(pickShortcutSet(null, { items: [{ href: "/t" }] }, d).source).toBe("team");
    expect(pickShortcutSet(null, { items: [] }, d).source).toBe("default");
  });

  it("resolve: ไม่มีสิทธิ์ = ไม่โชว์ · หน้าไม่อยู่ในเมนูใช้ชื่อสำรอง · ชื่อที่ตั้งเองชนะ", () => {
    const can = (p: string) => p !== "so.view";
    const r = resolveShortcuts([{ href: "/a", label: "ตั้งเอง" }, { href: "/sales/orders" }, { href: "/x" }], menus, [{ href: "/x", label: "สำรอง", label_en: "Fallback" }], can);
    expect(r.map((x) => x.href)).toEqual(["/a", "/x"]);
    expect(r[0].name).toBe("ตั้งเอง");
    expect(r[0].iconValue).toBe("i:package");
    expect(r[1].name_en).toBe("Fallback");
    expect(r[1].inMenu).toBe(false);
  });

  it("ย้ายลำดับ", () => {
    const items = [{ href: "/1" }, { href: "/2" }, { href: "/3" }];
    expect(moveShortcut(items, 0, 2).map((i) => i.href)).toEqual(["/2", "/3", "/1"]);
    expect(moveShortcut(items, 5, 0)).toBe(items);
  });
});
