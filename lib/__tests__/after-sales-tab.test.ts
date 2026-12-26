import { beforeEach, describe, expect, it, vi } from "vitest";
import { canShipFromTab, REPAIR_TAB_ACTIVE, REPAIR_TAB_GROUPS, repairTabKinds, repairTabStatuses, shipNotClosed } from "../after-sales-tab";
import { REPAIR_STATUS } from "../order-ops";
import { FOLLOWUP_STATUSES } from "../order-followup";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ row: {} as Record<string, unknown>, audits: [] as Record<string, unknown>[], filters: [] as unknown[][] }));
vi.mock("@/lib/api-auth", () => ({ guardApi: async () => null }));
vi.mock("@/lib/order-ops-server", async (orig) => ({ ...(await orig<typeof import("../order-ops-server")>()), whoAmI: async () => ({ id: null, name: "ผู้ทดสอบ" }) }));
vi.mock("@/lib/audit", async (orig) => ({ ...(await orig<typeof import("../audit")>()), writeAudit: async (_a: unknown, x: Row) => { db.audits.push(x); }, writeAuditMany: async () => {} }));
vi.mock("@/lib/supabase-admin", () => ({
  supabaseAdmin: () => ({
    from: () => {
      let change: Row | null = null;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "is", "not", "order", "range", "in", "eq", "neq", "or", "delete"]) q[m] = (...a: unknown[]) => { db.filters.push([m, ...a]); return q; };
      q.update = (p: Row) => { change = p; return q; };
      q.maybeSingle = async () => { if (change) Object.assign(db.row, change); return { data: { ...db.row }, error: null }; };
      q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ ...db.row }], count: 1, error: null }).then(ok);
      return q;
    },
  }),
}));
import { POST } from "../../app/api/order-ops/followups/route";
import { DELETE, GET } from "../../app/api/order-ops/route";

const id = "00000000-0000-0000-0000-000000000001";
const move = async (body: Row) => (await POST(new Request("http://x/api", { method: "POST", body: JSON.stringify({ action: "move", id, ...body }) }))).status;

describe("แท็บซ่อมรวม 2 ประเภท", () => {
  it("ทุกสถานะ (ยกเว้นยกเลิก) อยู่ในการ์ดเดียวพอดี ไม่มีงานหาย", () => {
    const all = Object.values(REPAIR_TAB_GROUPS).flat();
    expect(new Set(all).size).toBe(all.length);
    for (const s of [...Object.keys(REPAIR_STATUS), ...FOLLOWUP_STATUSES].filter((x) => x !== "cancelled")) expect(all).toContain(s);
    expect(REPAIR_TAB_ACTIVE).toContain("waiting_pack");
    expect(repairTabStatuses("all")).toBeNull();
    expect(repairTabStatuses("active")).toEqual(REPAIR_TAB_ACTIVE);
  });
  it("ส่งจากตารางได้: งานซ่อมทุกขั้นที่ยังไม่จบ · ส่งของเพิ่มเฉพาะที่เข้าคิวแพ็ก", () => {
    expect([["repair", "ready_to_ship"], ["repair", "repairing"], ["repair", "waiting_customer"], ["repair", "remake"], ["followup", "packed"], ["followup", "waiting_pack"]].every(([k, s]) => canShipFromTab(k, s))).toBe(true);
    expect([["repair", "cancelled"], ["repair", "shipped_back"], ["followup", "open"], ["followup", "shipped"]].some(([k, s]) => canShipFromTab(k, s))).toBe(false);
  });
});

describe("ป้ายเตือน ลงวันส่งแล้วแต่ยังไม่ปิด", () => {
  const r = { kind: "repair", status: "repairing", return_date: "2026-12-26" };
  it("เตือนเฉพาะงานซ่อมที่ยังไม่จบ และวันส่งไม่ใช่อนาคต", () => {
    expect(shipNotClosed(r, "2026-12-26")).toBe("date");
    expect(shipNotClosed(r, "2026-12-25")).toBeNull();
    expect(shipNotClosed({ ...r, return_date: null, reship_tracking_no: "TH0123456" }, "2026-12-26")).toBe("tracking");
    for (const x of [{ ...r, status: "shipped_back" }, { ...r, status: "cancelled" }, { ...r, kind: "return" }, { ...r, return_date: null }]) expect(shipNotClosed(x, "2026-12-26")).toBeNull();
  });
});

describe("API", () => {
  beforeEach(() => { db.audits = []; db.filters = []; db.row = { id, kind: "followup", status: "packed", case_no: "FU-202612-0001", order_no: "A1", followup_items: [], reship_tracking_no: null, ship_back_method: null, created_at: "2026-12-25" }; });
  it("ส่งของเพิ่ม: ไม่มีเลข/เลขมั่ว = ไม่ผ่าน · มีเลขหรือเลือกวิธีส่ง = ผ่าน", async () => {
    expect(await move({ status: "shipped" })).toBe(400);
    expect(await move({ status: "shipped", tracking_no: "-" })).toBe(400);
    expect(db.row.status).toBe("packed");
    expect(await move({ status: "shipped", tracking_no: "th 0123456789" })).toBe(200);
    expect(db.row).toMatchObject({ status: "shipped", reship_tracking_no: "TH0123456789", ship_back_method: null });
    expect(JSON.stringify(db.audits)).toContain("reship_tracking_no");
    expect(await move({ status: "shipped", tracking_no: "", ship_back_method: "" })).toBe(400);
    expect(await move({ status: "packed", tracking_no: "", ship_back_method: "" })).toBe(200);
    expect(db.row).toMatchObject({ status: "packed", reship_tracking_no: null, reshipped_at: null });
    expect(await move({ status: "shipped", ship_back_method: "pickup" })).toBe(200);
    expect(db.row.ship_back_method).toBe("pickup");
  });
  it("รายการ: type=all ดึง 2 ประเภทพร้อมข้อมูลงานส่งของเพิ่ม · ไม่ส่ง type = งานซ่อมอย่างเดียว", async () => {
    const j = await (await GET(new Request("http://x/api?t=cases&kind=repair&type=all")))!.json();
    expect(db.filters).toContainEqual(["in", "kind", repairTabKinds("all")]);
    expect(j.rows[0].followup.case_no).toBe("FU-202612-0001");
    expect(j.summary).toHaveProperty("active_followup");
    expect(j.summary).toHaveProperty("shipped_today");
    db.filters = [];
    await GET(new Request("http://x/api?t=cases&kind=repair&type=all&status=shipped_back&shipped_today=1"));
    expect(db.filters.filter((f) => f[0] === "or" && /^shipped_back_at\.gte\..*Z,reshipped_at\.gte\./.test(String(f[1])))).toHaveLength(2);   // รายการ + การ์ดตัวเลข
    db.filters = [];
    await GET(new Request("http://x/api?t=cases&kind=repair"));
    expect(db.filters).toContainEqual(["eq", "kind", "repair"]);
  });
  it("ลบถาวรไม่แตะงานส่งของเพิ่ม (กันรอบแพ็คหลุดไปเป็นของออเดอร์เดิม)", async () => {
    await DELETE(new Request("http://x/api", { method: "DELETE", body: JSON.stringify({ t: "cases", ids: [id], hard: true }) }));
    expect(db.filters).toContainEqual(["neq", "kind", "followup"]);
  });
});
