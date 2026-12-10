import { describe, expect, it } from "vitest";
import { appBarIcon, appBarLabel, barApps, cleanAppBarPrefs, effectivePins, filterApps, isPinned, movePin, togglePin } from "@/lib/app-bar";

const apps = [
  { key: "home", label: "หน้าหลัก", label_en: "Home" },
  { key: "sales", label: "ขาย", label_en: "Sales" },
  { key: "qc", label: "QC", label_en: null },
  { key: "payroll", label: "Payroll" },
];

describe("app-bar", () => {
  it("ยังไม่ตั้ง = ทุกแอปตามลำดับแอดมิน", () => {
    expect(barApps(apps, { pins: null }, "sales")).toEqual({ pinned: apps, temp: null });
  });

  it("แอปที่เปิดอยู่แต่ไม่ได้ปัก โผล่ชั่วคราว", () => {
    const r = barApps(apps, { pins: ["sales", "home"] }, "qc");
    expect(r.pinned.map((a) => a.key)).toEqual(["sales", "home"]);
    expect(r.temp?.key).toBe("qc");
  });

  it("ปักไว้แต่ไม่มีสิทธิ์ = ไม่โชว์ แต่ไม่หายจากค่า", () => {
    const p = { pins: ["secret", "home"] };
    expect(barApps(apps, p, null).pinned.map((a) => a.key)).toEqual(["home"]);
    expect(togglePin(apps, p, "sales").pins).toEqual(["secret", "home", "sales"]);
    expect(movePin(apps, { pins: ["secret", "home", "sales"] }, 1, 0).pins).toEqual(["sales", "home", "secret"]);
  });

  it("เอาออกจากค่าเริ่มต้น", () => {
    expect(togglePin(apps, { pins: null }, "qc").pins).toEqual(["home", "sales", "payroll"]);
    expect(isPinned(apps, { pins: null }, "qc")).toBe(true);
    expect(isPinned(apps, { pins: ["home"] }, "qc")).toBe(false);
  });

  it("เรียงลำดับ", () => {
    expect(movePin(apps, { pins: null }, 0, 2).pins).toEqual(["sales", "qc", "home", "payroll"]);
    const same = { pins: ["home"] };
    expect(movePin(apps, same, 0, 5)).toBe(same);
    expect(effectivePins(apps, { pins: ["x", "qc"] })).toEqual(["qc"]);
  });

  it("ล้างค่าที่อ่านมา", () => {
    expect(cleanAppBarPrefs(null)).toBeNull();
    expect(cleanAppBarPrefs({})).toEqual({ pins: null });
    expect(cleanAppBarPrefs({ pins: "x" })).toBeNull();
    expect(cleanAppBarPrefs({ pins: ["a", "a", 1, "", "b"] })).toEqual({ pins: ["a", "b"] });
  });

  it("ไอคอน: ของแอดมิน (i:) ชนะ · อีโมจิ/ว่าง = ค่าเริ่มต้นตามแอป", () => {
    expect(appBarIcon({ key: "sales", icon: "i:receipt-2#ff0000" })).toBe("i:receipt-2#ff0000");
    expect(appBarIcon({ key: "sales", icon: "🧾" })).toMatch(/^i:receipt#/);
    expect(appBarIcon({ key: "unknown", icon: null })).toMatch(/^i:apps#/);
  });

  it("ชื่อ 2 ภาษา + ค้นหา", () => {
    expect(appBarLabel(apps[1], "en")).toBe("Sales");
    expect(appBarLabel(apps[2], "en")).toBe("QC");
    expect(appBarLabel(apps[1], "th")).toBe("ขาย");
    expect(filterApps(apps, "sal").map((a) => a.key)).toEqual(["sales"]);
    expect(filterApps(apps, "ขาย").map((a) => a.key)).toEqual(["sales"]);
    expect(filterApps(apps, " ")).toHaveLength(4);
  });
});
