import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanTrackingNo, repairShipError, trackingNoError } from "../order-ops";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], audits: [] as Record<string, unknown>[] }));
vi.mock("@/lib/api-auth", () => ({ guardApi: async () => null }));
vi.mock("@/lib/order-ops-server", async (orig) => ({ ...(await orig<typeof import("../order-ops-server")>()), whoAmI: async () => ({ id: null, name: "ผู้ทดสอบ" }), findPlatformOrder: async () => null }));
vi.mock("@/lib/audit", async (orig) => ({ ...(await orig<typeof import("../audit")>()), writeAudit: async (_a: unknown, x: Row) => { db.audits.push(x); }, writeAuditMany: async (_a: unknown, x: Row[]) => { db.audits.push(...x); } }));
vi.mock("@/lib/supabase-admin", () => ({
  supabaseAdmin: () => ({
    from: () => {
      let hit: Row[] = db.rows; let change: Row | null = null;
      const q: Record<string, unknown> = {
        select: () => q, is: () => q,
        in: (c: string, v: unknown[]) => { hit = hit.filter((r) => v.includes(r[c])); return q; },
        eq: (c: string, v: unknown) => { hit = hit.filter((r) => r[c] === v); return q; },
        update: (p: Row) => { change = p; return q; },
        insert: (p: Row) => { const r = { id: "new", ...p }; db.rows.push(r); hit = [r]; return q; },
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({ data: hit[0], error: null }),
        then: (ok: (v: unknown) => unknown) => { if (change) hit.forEach((r) => Object.assign(r, change)); return Promise.resolve({ data: hit.map((r) => ({ ...r })), error: null }).then(ok); },
      };
      return q;
    },
  }),
}));
import { PATCH, POST } from "../../app/api/order-ops/route";

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const call = async (fn: typeof PATCH, body: Row) => { const r = await fn(new Request("http://x/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", ...body }) })); return { status: r!.status, json: (await r!.json()) as Row }; };

describe("กติกาเลขพัสดุส่งคืนงานซ่อม", () => {
  it("ล้างช่องว่าง + ตัวใหญ่ · กันค่ามั่ว", () => {
    expect(cleanTrackingNo(" th 0123 ")).toBe("TH0123");
    for (const x of ["-", "ไม่มี", "ABCDEF", "123"]) expect(trackingNoError(x)).not.toBeNull();
    for (const x of ["TH0123456789A", "SPXTH01234567", "", null]) expect(trackingNoError(x)).toBeNull();
  });
  it("งานเก่าส่งคืนแล้วไม่มีเลข แก้ต่อได้ · มีเลขแล้วห้ามลบ", () => {
    expect(repairShipError({ status: "shipped_back" }, { status: "shipped_back" })).toBeNull();
    expect(repairShipError({ status: "shipped_back", reship_tracking_no: "TH012345" }, { status: "shipped_back" })).not.toBeNull();
  });
});

describe("API /api/order-ops บังคับเลขพัสดุทุกทาง", () => {
  beforeEach(() => {
    db.audits = [];
    db.rows = [1, 2].map((n) => ({ id: id(n), kind: "repair", status: "ready_to_ship", order_no: `R${n}`, reship_tracking_no: null, ship_back_method: null }));
  });
  it("แก้ทีละงาน: ไม่มีเลข = ไม่ผ่าน และไม่บันทึก", async () => {
    const r = await call(PATCH, { id: id(1), patch: { status: "shipped_back" } });
    expect(r.status).toBe(400); expect(r.json.error_en).toBeTruthy(); expect(db.rows[0].status).toBe("ready_to_ship");
  });
  it("แก้ทีละงาน: มีเลข = ผ่าน + ลงประวัติ · ย้อนกลับได้", async () => {
    expect((await call(PATCH, { id: id(1), patch: { status: "shipped_back", reship_tracking_no: "th0123456789" } })).status).toBe(200);
    expect(db.rows[0]).toMatchObject({ status: "shipped_back", reship_tracking_no: "TH0123456789" });
    expect(JSON.stringify(db.audits)).toContain("reship_tracking_no");
    expect((await call(PATCH, { id: id(1), patch: { status: "ready_to_ship", reship_tracking_no: null, ship_back_method: null } })).status).toBe(200);
    expect(db.rows[0]).toMatchObject({ status: "ready_to_ship", reship_tracking_no: null });
  });
  it("ส่งแล้วจากกำลังซ่อมได้เลย · วันว่าง = วันนี้ · ย้อนกลับขั้นเดิมได้", async () => {
    db.rows[0].status = "repairing"; db.rows[0].return_date = null;
    expect((await call(PATCH, { id: id(1), patch: { status: "shipped_back" } })).status).toBe(400);
    expect((await call(PATCH, { id: id(1), patch: { status: "shipped_back", reship_tracking_no: "TH0123456789" } })).status).toBe(200);
    expect(db.rows[0].return_date).toBe(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10));
    expect(db.rows[0].shipped_back_at).toBeTruthy();
    expect((await call(PATCH, { id: id(1), patch: { status: "repairing", reship_tracking_no: null, return_date: null } })).status).toBe(200);
    expect(db.rows[0]).toMatchObject({ status: "repairing", return_date: null, shipped_back_at: null });
  });
  it("หลายงาน: วันส่งคนละวันต่องาน", async () => {
    const x = (d: string) => ({ reship_tracking_no: "TH0123456789", return_date: d });
    await call(PATCH, { ids: [id(1), id(2)], patch: { status: "shipped_back" }, per_id: { [id(1)]: x("2026-12-24"), [id(2)]: x("2026-12-25") } });
    expect(db.rows.map((r) => r.return_date)).toEqual(["2026-12-24", "2026-12-25"]);
  });
  it("ลูกค้ามารับเอง = ผ่าน · เหตุผลมั่ว = ไม่ผ่าน", async () => {
    expect((await call(PATCH, { id: id(1), patch: { status: "shipped_back", ship_back_method: "pickup" } })).status).toBe(200);
    expect((await call(PATCH, { id: id(2), patch: { status: "shipped_back", ship_back_method: "อื่น" } })).status).toBe(400);
  });
  it("หลายงาน: ผ่านเฉพาะงานที่มีเลข", async () => {
    const r = await call(PATCH, { ids: [id(1), id(2)], patch: { status: "shipped_back" }, per_id: { [id(1)]: { reship_tracking_no: "TH0123456789" } } });
    expect(r.json.updated).toBe(1);
    expect(db.rows.map((x) => x.status)).toEqual(["shipped_back", "ready_to_ship"]);
  });
  it("สร้างงานใหม่เป็นส่งคืนแล้วเลย ต้องมีเลข", async () => {
    const b = { kind: "repair", order_no: "R9", topic: "x", status: "shipped_back" };
    expect((await call(POST, b)).status).toBe(400);
    expect((await call(POST, { ...b, reship_tracking_no: "TH0123456789" })).status).toBe(200);
  });
  it("ของคืน (เปลี่ยน/คืน) ไม่โดนบังคับ", async () => {
    db.rows[0] = { ...db.rows[0], kind: "return", status: "checked" };
    expect((await call(PATCH, { id: id(1), patch: { status: "closed" } })).status).toBe(200);
  });
});
