import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiFetch }));
import { dropPendingUserPref, fetchUserPref } from "@/lib/use-user-pref";

const reply = (status: number, body: unknown) => ({ status, json: async () => body });

describe("fetchUserPref (ถามค่าต่อคน — ใช้คำขอร่วมกัน)", () => {
  beforeEach(() => apiFetch.mockReset());

  it("หลายตัวถาม key เดียวกันพร้อมกัน = คำขอเดียว ได้ค่าเท่ากัน", async () => {
    apiFetch.mockResolvedValue(reply(200, { value: { v: { a: 1 } } }));
    const all = await Promise.all(Array.from({ length: 6 }, () => fetchUserPref("my_look")));
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(all.every((r) => JSON.stringify(r) === '{"status":200,"raw":{"a":1}}')).toBe(true);
  });
  it("คนละ key ไม่ปนกัน", async () => {
    apiFetch.mockImplementation(async (u: string) => reply(200, { value: { v: u } }));
    const [a, b] = await Promise.all([fetchUserPref("a"), fetchUserPref("b")]);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(a.raw).not.toBe(b.raw);
  });
  it("ตอบแล้วไม่จำค่าเก่า · 401 และเน็ตหลุดถามใหม่ได้", async () => {
    apiFetch.mockResolvedValueOnce(reply(401, {}));
    expect((await fetchUserPref("k")).status).toBe(401);
    apiFetch.mockRejectedValueOnce(new Error("offline"));
    await expect(fetchUserPref("k")).rejects.toThrow("offline");
    apiFetch.mockResolvedValueOnce(reply(200, { value: { v: 2 } }));
    expect((await fetchUserPref("k")).raw).toBe(2);
    expect(apiFetch).toHaveBeenCalledTimes(3);
  });
  it("บันทึกระหว่างที่คำขอค้าง → ตัวที่เปิดทีหลังไม่ได้ค่าเก่า", async () => {
    let done!: (v: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const old = fetchUserPref("k");
    dropPendingUserPref("k");
    apiFetch.mockResolvedValueOnce(reply(200, { value: { v: "new" } }));
    const fresh = fetchUserPref("k");
    done(reply(200, { value: { v: "old" } }));
    expect((await old).raw).toBe("old");
    expect((await fresh).raw).toBe("new");
  });
});
