import { describe, it, expect } from "vitest";
import {
  extractPermissionKey, looksLikePermissionDenied, resolvePagePermission, isPermissionKey,
  cleanPageUrl, cleanReason, permissionRequestLink, statusLabel,
} from "@/lib/permission-request";

describe("extractPermissionKey", () => {
  it("ดึงจากวงเล็บ", () => {
    expect(extractPermissionKey("คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ")).toBe("ai.caption");
    expect(extractPermissionKey("ต้องเข้าสู่ระบบและมีสิทธิ์ใช้งาน (products.cost.view)")).toBe("products.cost.view");
  });
  it("ข้ามวงเล็บที่ไม่ใช่ชื่อสิทธิ์", () => {
    expect(extractPermissionKey("ขอสิทธิ์จากผู้ดูแลระบบ (ศูนย์ AI ที่เสียเงิน)")).toBeNull();
    expect(extractPermissionKey("ไม่มีสิทธิ์ (แอดมิน) (order_ops.view)")).toBe("order_ops.view");
  });
  it("หาท้ายคำว่าสิทธิ์ได้", () => {
    expect(extractPermissionKey("ออกแบบแม่แบบการ์ดต้องมีสิทธิ์ order_ops.manage")).toBe("order_ops.manage");
  });
  it("ไม่เจอ = null ห้ามเดา", () => {
    expect(extractPermissionKey("กรุณาติดต่อผู้ดูแลระบบ")).toBeNull();
    expect(extractPermissionKey(undefined)).toBeNull();
    expect(extractPermissionKey("ไฟล์ (report.pdf) ใหญ่เกิน")).toBe("report.pdf"); // หน้าตาเหมือนชื่อสิทธิ์ → ต้องเช็ก looksLikePermissionDenied + ทะเบียนจริงอีกชั้น
  });
});

describe("looksLikePermissionDenied", () => {
  it("ต้องเป็น 401/403 และพูดเรื่องสิทธิ์", () => {
    expect(looksLikePermissionDenied(401, "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption)")).toBe(true);
    expect(looksLikePermissionDenied(403, "forbidden")).toBe(true);
    expect(looksLikePermissionDenied(400, "ไม่มีสิทธิ์ (ai.caption)")).toBe(false);
    expect(looksLikePermissionDenied(403, "ไฟล์ (report.pdf) ใหญ่เกิน")).toBe(false);
  });
});

describe("resolvePagePermission", () => {
  const menus = [
    { href: "/tasks", permission_key: "tasks.view" },
    { href: "/tasks/samples", permission_key: "tasks.samples" },
    { href: "/admin/mcp", permission_key: "ai_connect.manage" },
    { href: "/broken", permission_key: null },
  ];
  it("เลือกเมนูที่ลิงก์ยาวสุด", () => {
    expect(resolvePagePermission("/tasks/samples/abc", menus)).toBe("tasks.samples");
    expect(resolvePagePermission("/tasks/other", menus)).toBe("tasks.view");
    expect(resolvePagePermission("/admin/mcp?tab=who", menus)).toBe("ai_connect.manage");
  });
  it("ไม่ตรงคำนำหน้าบางส่วน และเมนูไม่มีสิทธิ์ = null", () => {
    expect(resolvePagePermission("/tasksx", menus)).toBeNull();
    expect(resolvePagePermission("/broken", menus)).toBeNull();
    expect(resolvePagePermission(null, menus)).toBeNull();
  });
});

describe("ตัวช่วยอื่น", () => {
  it("isPermissionKey", () => {
    expect(isPermissionKey("ai.caption")).toBe(true);
    expect(isPermissionKey("aicaption")).toBe(false);
    expect(isPermissionKey("a.b c")).toBe(false);
  });
  it("cleanPageUrl รับเฉพาะลิงก์ในระบบ", () => {
    expect(cleanPageUrl("/master/x?y=1")).toBe("/master/x?y=1");
    expect(cleanPageUrl("https://evil.com")).toBeNull();
  });
  it("cleanReason ตัดช่องว่าง/ยาวเกิน", () => {
    expect(cleanReason("  ")).toBeNull();
    expect(cleanReason("x".repeat(400))?.length).toBe(300);
  });
  it("ลิงก์กระดิ่ง + ป้ายสถานะ", () => {
    expect(permissionRequestLink("abc")).toBe("/admin/role-board?mode=requests&req=abc");
    const t = (th: string) => th;
    expect(statusLabel("approved", t)).toBe("อนุญาตแล้ว");
  });
});
