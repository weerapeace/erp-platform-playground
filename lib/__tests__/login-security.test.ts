import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cfg: {} as Record<string, unknown>, push: vi.fn() }));
vi.mock("@/lib/supabase-admin", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/line-send", () => ({ loadLineConfig: async () => h.cfg, linePush: h.push, lineText: (text: string) => ({ type: "text", text }) }));
import { loginTimeLabel, pushSecurityLine } from "@/lib/login-security";

const admin = {} as Parameters<typeof pushSecurityLine>[0];
beforeEach(() => { h.push.mockReset(); });

describe("เตือนเข้าระบบจากเครื่องใหม่", () => {
  it("เวลาเป็นเวลาไทยเสมอ แม้เซิร์ฟเวอร์เป็น UTC", () => {
    expect(loginTimeLabel(new Date("2027-01-02T02:39:00Z"))).toContain("09:39");
    expect(loginTimeLabel(new Date("2027-01-01T18:00:00Z"))).toMatch(/^2 .*01:00$/);   // ข้ามวัน
  });
  it("ส่งเข้ากลุ่มความปลอดภัยที่ตั้งไว้ ไม่ใช่กลุ่มล่าสุดที่บอทเห็น", async () => {
    h.cfg = { token: "t", group_id: "Clatest", groups: { security: "Csecurity" } };
    await pushSecurityLine(admin, "x");
    expect(h.push).toHaveBeenCalledTimes(1);
    expect(h.push.mock.calls[0][1]).toMatchObject({ to: "Csecurity", slot: "security" });
  });
  it("ไม่ได้ตั้งกลุ่ม = ไม่ส่ง (ไม่โดดไปกลุ่มล่าสุด)", async () => {
    h.cfg = { token: "t", group_id: "Clatest", groups: {} };
    await pushSecurityLine(admin, "x");
    expect(h.push).not.toHaveBeenCalled();
  });
});
