import { afterEach, describe, expect, it, vi } from "vitest";
import { activePauses, creativeOwnsGroup, lineGroupRows, pauseUntil } from "@/lib/line-group-pause";

const C1 = "Caaaaaaaa1", C2 = "Cbbbbbbbb2", C3 = "Ccccccccc3";
const store = vi.hoisted(() => ({ sval: {} as unknown, fail: false }));
vi.mock("@/lib/supabase-admin", () => ({ supabaseAdmin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (store.fail ? { data: null, error: { message: "x" } } : { data: { sval: store.sval }, error: null }) }) }) }) }) }));
vi.mock("@/lib/paid-services-server", () => ({ serviceOn: async () => true, logServiceUse: async () => {} }));
import { linePush } from "@/lib/line-send";

afterEach(() => { vi.unstubAllGlobals(); store.fail = false; store.sval = {}; });

describe("พักแจ้งเตือนรายกลุ่ม", () => {
  const now = Date.parse("2027-01-01T20:00:00Z");   // 03:00 วันที่ 2 เวลาไทย
  it("พรุ่งนี้ 08:00 คิดตามวันไทย", () => {
    expect(pauseUntil("tomorrow", now)).toBe("2027-01-03T01:00:00.000Z");
    expect(pauseUntil("tomorrow", Date.parse("2027-01-01T05:00:00Z"))).toBe("2027-01-02T01:00:00.000Z");
    expect(pauseUntil("1h", now)).toBe("2027-01-01T21:00:00.000Z");
    expect(pauseUntil("manual", now)).toBeNull();
  });
  it("เลยเวลา = เปิดเอง · ไม่มีเวลา = ปิดต่อ · ข้อมูลเพี้ยน = ไม่ปิด", () => {
    const m = activePauses({ [C1]: { until: "2027-01-01T19:59:00Z" }, [C2]: { until: null }, [C3]: { until: "bad" }, U123456789: { until: null } }, now);
    expect(Object.keys(m)).toEqual([C2]);
    expect(activePauses(null)).toEqual({});
  });
  it("หลายช่องใช้กลุ่มเดียวกัน = แถวเดียว · ช่องว่างไม่ขึ้น", () => {
    const rows = lineGroupRows({ purchase_request: C1, purchase_capture: C1, creative: C2, transfers: "" }, C3);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.id === C1)?.slots).toEqual(["purchase_request", "purchase_capture"]);
    expect(rows.filter(creativeOwnsGroup).map((r) => r.id)).toEqual([C2]);
    expect(lineGroupRows({ creative: C2 }, C2).filter(creativeOwnsGroup)).toEqual([]);   // ใช้ร่วมกับกลุ่มหลัก = แอดมินเท่านั้น
  });
});

describe("ตัวส่งกลางเคารพสวิตช์กลุ่ม", () => {
  const send = (to: string, opts: { urgent?: boolean } = {}) => linePush({ token: "TK" }, { to, messages: [{ type: "text", text: "x" }], ...opts });
  const stub = () => { const fn = vi.fn(async () => new Response("", { status: 200 })); vi.stubGlobal("fetch", fn); return fn; };
  it("กลุ่มที่ปิด = ไม่เรียก LINE · กลุ่มอื่น/คนรายตัว/เรื่องความปลอดภัย ส่งปกติ", async () => {
    store.sval = { [C1]: { until: null } };
    const fn = stub();
    const r = await send(C1);
    expect(r).toMatchObject({ ok: false, status: 0, paused: true });
    expect(fn).not.toHaveBeenCalled();
    expect((await send(C2)).ok).toBe(true);
    expect((await send("U1234567890")).ok).toBe(true);
    expect((await send(C1, { urgent: true })).ok).toBe(true);
  });
  it("อ่านสวิตช์ไม่ได้ = ส่งตามปกติ", async () => {
    store.fail = true; stub();
    expect((await send(C1)).ok).toBe(true);
  });
});
