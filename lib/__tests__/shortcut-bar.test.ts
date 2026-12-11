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

// ไอคอนฉากขยับ (a:sc-*) — ค่าเริ่มต้นในโค้ด/ไอคอนของเมนู ไม่นับว่าผู้ใช้ตั้งเอง (บั๊ก 2026-12-11: ทั้ง 9 ปุ่มได้แค่ท่าเด้ง)
import { PRODUCTION_SHORTCUTS, SHORTCUT_SCENES } from "@/lib/shortcut-scopes";
import { shortcutSceneIcon } from "@/lib/shortcut-bar";
describe("shortcut scene icons", () => {
  const all = () => true;
  it("default set → every production shortcut gets its scene in its own colour", () => {
    const r = resolveShortcuts(PRODUCTION_SHORTCUTS, [], PRODUCTION_SHORTCUTS, all);
    expect(r).toHaveLength(9);
    expect(r.map((x) => shortcutSceneIcon(x, SHORTCUT_SCENES))).toEqual(r.map((x) => `a:${SHORTCUT_SCENES[x.href]}${x.iconValue!.slice(x.iconValue!.indexOf("#"))}`));
    expect(shortcutSceneIcon(r[0], SHORTCUT_SCENES)).toBe("a:sc-board#2563eb");
  });
  it("menu icon_url / menu icon does not block the scene", () => {
    const menus: ShortcutMenu[] = [{ href: "/master/work-board", label: "บอร์ด", icon: "i:clipboard", icon_url: "https://x/y.png" } as ShortcutMenu];
    const r = resolveShortcuts([{ href: "/master/work-board" }], menus, PRODUCTION_SHORTCUTS, all);
    expect(shortcutSceneIcon(r[0], SHORTCUT_SCENES)?.startsWith("a:sc-board")).toBe(true);
  });
  it("saved set with same icon as default = still scene · different icon = user's own (bounce)", () => {
    const same = resolveShortcuts([{ href: "/sales/orders", icon: "i:receipt#0891b2" }], [], PRODUCTION_SHORTCUTS, all);
    expect(shortcutSceneIcon(same[0], SHORTCUT_SCENES)).toBe("a:sc-receipt#0891b2");
    const own = resolveShortcuts([{ href: "/sales/orders", icon: "i:star#ff0000" }], [], PRODUCTION_SHORTCUTS, all);
    expect(own[0].customIcon).toBe(true);
    expect(shortcutSceneIcon(own[0], SHORTCUT_SCENES)).toBeNull();
  });
  it("menu without a scene → null", () => {
    const r = resolveShortcuts([{ href: "/somewhere", label: "x" }], [], [], all);
    expect(shortcutSceneIcon(r[0], SHORTCUT_SCENES)).toBeNull();
  });
});
