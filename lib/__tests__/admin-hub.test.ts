import { describe, it, expect } from "vitest";
import { groupAdminMenus, searchAdminGroups, type HubMenu } from "@/lib/admin-hub";

const m = (href: string, label: string, section: string, sort = 10): HubMenu => ({ href, label, section, sort_order: sort, icon: null });

describe("หน้าแรกแอดมิน — จัดกลุ่ม", () => {
  const menus = [
    m("/admin", "หน้าแรกแอดมิน", "ผู้ใช้และสิทธิ์", 1),
    m("/admin/users", "ผู้ใช้ระบบ", "ผู้ใช้และสิทธิ์", 20),
    m("/admin/roles-permissions", "สิทธิ์", "ผู้ใช้และสิทธิ์", 10),
    m("/admin/field-registry", "Field Registry (legacy)", "ของเก่า (legacy)"),
    m("/admin/deploy", "ขึ้นเว็บ", "ระบบ"),
    m("/x", "ไม่มีหมวดในทะเบียน", "หมวดแปลก"),
  ];
  const secs = [{ name: "ระบบ", sort_order: 80 }, { name: "ผู้ใช้และสิทธิ์", sort_order: 10 }, { name: "ของเก่า (legacy)", sort_order: 5 }];
  const g = groupAdminMenus(menus, secs);
  it("เรียงกลุ่มตามทะเบียนหมวด · ไม่มีในทะเบียนต่อท้าย · ของเก่าท้ายสุด", () => {
    expect(g.map((x) => x.name)).toEqual(["ผู้ใช้และสิทธิ์", "ระบบ", "หมวดแปลก", "ของเก่า (legacy)"]);
    expect(g[3].legacy).toBe(true);
  });
  it("ตัดหน้าแรกแอดมินออก + เรียงในกลุ่มตามลำดับ", () => {
    expect(g[0].items.map((x) => x.href)).toEqual(["/admin/roles-permissions", "/admin/users"]);
  });
  it("ค้นได้ทั้งชื่อ ลิงก์ และชื่อกลุ่ม", () => {
    expect(searchAdminGroups(g, "deploy").flatMap((x) => x.items).map((x) => x.href)).toEqual(["/admin/deploy"]);
    expect(searchAdminGroups(g, "สิทธิ์").flatMap((x) => x.items).length).toBe(2);
    expect(searchAdminGroups(g, "ไม่มีคำนี้")).toEqual([]);
    expect(searchAdminGroups(g, "  ")).toBe(g);
  });
});
