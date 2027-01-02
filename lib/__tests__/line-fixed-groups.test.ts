import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cfg: {} as Record<string, unknown>, push: vi.fn() }));
vi.mock("@/lib/supabase-admin", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/supabase-auth-server", () => ({ supabaseFromRequest: () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("@/lib/line-send", () => ({ loadLineConfig: async () => h.cfg, linePush: h.push, lineText: (text: string) => ({ type: "text", text }) }));
import { POST } from "@/app/api/china-pay/line-push/route";
import { connectionAlertLineTarget } from "@/lib/platform-connection-alerts";

const send = (body: unknown) => POST(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }) as unknown as Parameters<typeof POST>[0]);
beforeEach(() => { h.push.mockReset(); h.push.mockResolvedValue({ ok: true }); });

describe("แจ้งเตือน LINE ไม่โดดไปกลุ่มล่าสุดที่บอทเห็น", () => {
  it("แจ้งโอนเงิน → กลุ่มที่ตั้งไว้", async () => {
    h.cfg = { token: "t", group_id: "Clatest", groups: { transfers: "Cmoney" } };
    expect((await send({ text: "x", purpose: "transfer" })).status).toBe(200);
    expect(h.push.mock.calls[0][1]).toMatchObject({ to: "Cmoney", slot: "transfers" });
  });
  it("แจ้งโอนเงินแต่ไม่ได้ตั้งกลุ่ม = ไม่ส่ง + บอกว่ายังไม่ตั้ง", async () => {
    h.cfg = { token: "t", group_id: "Clatest", groups: { transfers: "" } };
    const r = await send({ text: "x", purpose: "transfer" });
    expect(r.status).toBe(503);
    expect((await r.json()).needConfig).toBe(true);
    expect(h.push).not.toHaveBeenCalled();
  });
  it("ปุ่มทดสอบระบุกลุ่มตรงยังส่งได้", async () => {
    h.cfg = { token: "t", groups: {} };
    expect((await send({ text: "x", to: "Ctest" })).status).toBe(200);
    expect(h.push.mock.calls[0][1]).toMatchObject({ to: "Ctest" });
  });
  it("สิทธิ์เชื่อมร้าน → ช่องของตัวเองเท่านั้น", () => {
    expect(connectionAlertLineTarget({ shop_connection: " Cshop " })).toBe("Cshop");
    expect(connectionAlertLineTarget({})).toBe("");
    expect(connectionAlertLineTarget(undefined)).toBe("");
  });
});
