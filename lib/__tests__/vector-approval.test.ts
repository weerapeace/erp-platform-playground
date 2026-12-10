// ลิงก์อนุมัติลูกค้า: โทเคนเซ็น/ตรวจ · หมดอายุ · ปลอมไม่ได้ · รหัส
import { describe, it, expect } from "vitest";
import { hashPin, pinOk, signVectorApproval, verifyVectorApproval } from "@/lib/vector-editor/approval-server";
import { signApprovalToken } from "@/lib/approval-token";

const ID = "6f1b8e2a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
describe("vector approval token", () => {
  it("เซ็นแล้วตรวจผ่าน ได้รหัสลิงก์คืน", () => {
    const t = signVectorApproval(ID, new Date(Date.now() + 86400_000));
    expect(verifyVectorApproval(t)?.id).toBe(ID);
  });
  it("หมดอายุ / แก้โทเคน / โทเคนระบบอื่น → ไม่ผ่าน", () => {
    expect(verifyVectorApproval(signVectorApproval(ID, new Date(Date.now() - 1000)))).toBeNull();
    const t = signVectorApproval(ID, new Date(Date.now() + 86400_000));
    expect(verifyVectorApproval(t.slice(0, -2) + "xx")).toBeNull();
    expect(verifyVectorApproval(signApprovalToken(ID))).toBeNull();
    expect(verifyVectorApproval("")).toBeNull();
  });
  it("รหัสเปิดดู", () => {
    const h = hashPin("1234");
    expect(pinOk(h, "1234")).toBe(true); expect(pinOk(h, " 1234 ")).toBe(true);
    expect(pinOk(h, "9999")).toBe(false); expect(pinOk(h, undefined)).toBe(false);
    expect(pinOk(null, undefined)).toBe(true);
  });
});
