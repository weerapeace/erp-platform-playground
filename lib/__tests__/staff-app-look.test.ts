import { describe, it, expect } from "vitest";
import { badgeGrew, cleanColor, cleanHover, defaultItemColor, iconOnColor, itemColor, ITEM_COLORS } from "@/lib/staff-app-look";
import { appMenuLook, cleanDraft, draftFromMenus, planPublish } from "@/lib/staff-apps";

describe("staff-app-look", () => {
  it("สีประจำปุ่มคงที่ต่อเมนู และอยู่ในจานสี", () => {
    expect(defaultItemColor("abc")).toBe(defaultItemColor("abc"));
    expect(ITEM_COLORS).toContain(defaultItemColor("menu-123") as (typeof ITEM_COLORS)[number]);
  });
  it("ตั้งสีเอง ชนะสีประจำปุ่ม · สีผิดรูป = ใช้สีประจำปุ่ม", () => {
    expect(itemColor({ id: "x", color: "#FF0000" })).toBe("#ff0000");
    expect(itemColor({ id: "x", color: "red" })).toBe(defaultItemColor("x"));
    expect(cleanColor("#12345")).toBeUndefined();
  });
  it("ท่าขยับรับเฉพาะค่าที่มี", () => {
    expect(cleanHover("spin")).toBe("spin");
    expect(cleanHover("fly")).toBeUndefined();
  });
  it("ไอคอนบนกล่องสีตัดสีที่ฝังมาออก (ให้เป็นสีขาว)", () => {
    expect(iconOnColor("i:box#2563eb")).toBe("i:box");
    expect(iconOnColor("📦")).toBe("📦");
    expect(iconOnColor("a:u-abc")).toBe("a:u-abc");
    expect(iconOnColor(null)).toBeNull();
  });
  it("ป้ายเด้งเมื่อตัวเลขเพิ่มขึ้นเท่านั้น", () => {
    expect(badgeGrew(undefined, 3)).toBe(true);
    expect(badgeGrew(3, 5)).toBe(true);
    expect(badgeGrew(5, 5)).toBe(false);
    expect(badgeGrew(5, 2)).toBe(false);
    expect(badgeGrew(2, 0)).toBe(false);
  });
});

describe("หน้าตาปุ่ม ผ่านร่าง → เผยแพร่", () => {
  it("cleanDraft เก็บสี/ท่า/ไอคอน และตัดค่าผิด", () => {
    const d = cleanDraft({ label: "A", sections: [], menus: [{ menu_id: "m1", color: "#00AA00", hover: "wiggle", icon: "i:box" }, { menu_id: "m2", color: "x", hover: "fly" }] });
    expect(d.menus[0]).toMatchObject({ color: "#00aa00", hover: "wiggle", icon: "i:box" });
    expect(d.menus[1]).toEqual({ menu_id: "m2" });
  });
  it("เผยแพร่เขียนลง app_overrides แล้วอ่านกลับได้", () => {
    const d = cleanDraft({ label: "A", sections: [], menus: [{ menu_id: "m1", color: "#00aa00", hover: "spin" }] });
    const [p] = planPublish(d, [{ id: "m1", app_keys: [] }], "staff-x");
    const row = { id: "m1", label: "M", sort_order: 1, app_overrides: p.app_overrides };
    expect(appMenuLook(row, "staff-x")).toEqual({ color: "#00aa00", hover: "spin" });
    expect(draftFromMenus("B", [row], "staff-x").menus[0]).toMatchObject({ color: "#00aa00", hover: "spin" });
  });
});
