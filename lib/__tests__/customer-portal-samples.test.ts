import { describe, expect, it } from "vitest";
import { assertCustomerSafe, type PortalCtx } from "@/lib/customer-portal";
import { SAMPLE_CLOSED_FALLBACK, sampleStage, sortSamples } from "@/lib/customer-portal/samples-shared";
import { samplesHandler } from "@/lib/customer-portal/samples-server";
import type { PortalAdmin } from "@/lib/customer-portal/types";

const BRAND = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const SHEET = "33333333-3333-3333-3333-333333333333";

const ctx = (brandIds = [BRAND]): PortalCtx => ({
  partnerId: "p1", shop: "ร้าน A", brandIds, brands: brandIds.map((id) => ({ id, name: "Good Goods" })), viewer: "customer",
  sections: ["samples"], lineUserId: "U1", linkId: "l1", contactName: null,
} as unknown as PortalCtx);

/** ตัวปลอม supabase: จดตัวกรองที่ถูกเรียก + คืนข้อมูลตามตาราง (กรอง in/eq/not-in เองแบบง่าย) */
function fakeAdmin(tables: Record<string, Array<Record<string, unknown>>>) {
  const calls: Array<{ table: string; select: string; filters: string[] }> = [];
  const from = (table: string) => {
    const rec = { table, select: "", filters: [] as string[] };
    calls.push(rec);
    let rows = [...(tables[table] ?? [])];
    const q = {
      select(cols: string) { rec.select = cols; return q; },
      eq(c: string, v: unknown) { rec.filters.push(`eq:${c}`); rows = rows.filter((r) => r[c] === v); return q; },
      in(c: string, vs: unknown[]) { rec.filters.push(`in:${c}`); rows = rows.filter((r) => vs.includes(r[c])); return q; },
      not(c: string, op: string, list: string) {
        rec.filters.push(`not:${c}`);
        const vals = list.replace(/[()"]/g, "").split(",");
        rows = rows.filter((r) => !vals.includes(String(r[c])));
        return q;
      },
      order() { return q; },
      limit() { return q; },
      maybeSingle() { return Promise.resolve({ data: rows[0] ?? null, error: null }); },
      then(res: (v: { data: unknown; error: null }) => unknown) { return Promise.resolve({ data: rows, error: null }).then(res); },
    };
    return q;
  };
  return { admin: { from } as unknown as PortalAdmin, calls };
}

const STATES = [
  { entity_type: "design_sheet", state_key: "sku_created", is_terminal: true },
  { entity_type: "design_sheet", state_key: "cancelled", is_terminal: true },
  { entity_type: "design_sheet", state_key: "state_8", is_terminal: true },
  { entity_type: "design_sheet", state_key: "state_9", is_terminal: true },
  { entity_type: "design_sheet", state_key: "design", is_terminal: false },
];
const sheet = (o: Record<string, unknown>) => ({
  id: SHEET, code: "DS-1", name: "งาน A", status: "design", brand_id: BRAND, is_active: true, appointment_date: null, updated_at: "2026-12-01",
  cost_extra: { x: 1 }, profit_splits: [1], note: "ภายใน", waiting_for: "รอหาผ้า", ...o,
});

describe("samples: status mapping", () => {
  it("maps internal statuses to customer words + steps", () => {
    expect(sampleStage("sent_customer")).toMatchObject({ label: "รอคุณตอบ", waiting_you: true, step: 3, tone: "warning" });
    expect(sampleStage("design")).toMatchObject({ step: 1, waiting_you: false });
    expect(sampleStage("approved")).toMatchObject({ step: 4, tone: "success" });
    expect(sampleStage("quoted").label).not.toMatch(/ราคา/);
    expect(sampleStage("brand_new_state")).toMatchObject({ label: "กำลังดำเนินการ", step: 2 });
  });
  it("closed fallback covers terminal states incl. state_8 / state_9", () => {
    for (const k of ["sku_created", "cancelled", "state_8", "state_9"]) expect(SAMPLE_CLOSED_FALLBACK).toContain(k);
  });
  it("sorts by appointment date then latest update", () => {
    const r = sortSamples([
      { id: "a", appointment_date: null, updated_at: "2026-12-02" },
      { id: "b", appointment_date: "2026-12-10", updated_at: "2026-11-01" },
      { id: "c", appointment_date: "2026-12-05", updated_at: "2026-11-01" },
      { id: "d", appointment_date: null, updated_at: "2026-12-03" },
    ]);
    expect(r.map((x) => x.id)).toEqual(["c", "b", "d", "a"]);
  });
});

describe("samples: handler", () => {
  it("list: only own brands, active, not closed · no internal fields", async () => {
    const { admin, calls } = fakeAdmin({
      erp_workflow_states: STATES,
      design_sheets: [
        sheet({}),
        sheet({ id: "x1", status: "state_8" }),
        sheet({ id: "x2", status: "cancelled" }),
        sheet({ id: "x3", brand_id: OTHER, status: "sent_customer" }),
        sheet({ id: "x4", is_active: false }),
      ],
      erp_playground_attachments: [{ entity_type: "design_sheet", entity_id: SHEET, public_url: "/api/r2-image?k=a", content_type: "image/jpeg" }],
    });
    const out = await samplesHandler(admin, ctx(), "list", {}) as { items: Array<Record<string, unknown>> };
    expect(out.items.map((i) => i.id)).toEqual([SHEET]);
    expect(out.items[0]).toMatchObject({ cover_url: "/api/r2-image?k=a", stage_label: "กำลังออกแบบ", brand_name: "Good Goods" });
    const sel = calls.find((c) => c.table === "design_sheets")!;
    expect(sel.filters).toEqual(expect.arrayContaining(["in:brand_id", "eq:is_active", "not:status"]));
    expect(sel.select).not.toMatch(/cost|profit|note|waiting|supplier|detail/);
    expect(() => assertCustomerSafe(out, "test")).not.toThrow();
    expect(JSON.stringify(out)).not.toMatch(/รอหาผ้า|ภายใน/);
  });

  it("list: shop without brand = empty + no_brand flag, no query", async () => {
    const { admin, calls } = fakeAdmin({});
    const out = await samplesHandler(admin, ctx([]), "list", {}) as { no_brand: boolean; items: unknown[] };
    expect(out).toMatchObject({ no_brand: true, items: [] });
    expect(calls).toHaveLength(0);
  });

  it("get: other brand's sheet or closed sheet is refused", async () => {
    const { admin } = fakeAdmin({ erp_workflow_states: STATES, design_sheets: [sheet({ brand_id: OTHER })] });
    await expect(samplesHandler(admin, ctx(), "get", { id: SHEET })).rejects.toThrow(/ไม่พบงานนี้/);
    const b = fakeAdmin({ erp_workflow_states: STATES, design_sheets: [sheet({ status: "sku_created" })] });
    await expect(samplesHandler(b.admin, ctx(), "get", { id: SHEET })).rejects.toThrow(/ไม่พบงานนี้/);
    await expect(samplesHandler(b.admin, ctx(), "get", { id: "not-a-uuid" })).rejects.toThrow(/ไม่พบงานนี้/);
  });

  it("get: returns only image attachments", async () => {
    const { admin } = fakeAdmin({
      erp_workflow_states: STATES, design_sheets: [sheet({ status: "sent_customer" })],
      erp_playground_attachments: [
        { entity_type: "design_sheet", entity_id: SHEET, public_url: "/api/r2-image?k=1", content_type: "image/png" },
        { entity_type: "design_sheet", entity_id: SHEET, public_url: "/api/r2-image?k=pdf", content_type: "application/pdf" },
      ],
    });
    const out = await samplesHandler(admin, ctx(), "get", { id: SHEET }) as { item: { images: string[]; waiting_you: boolean } };
    expect(out.item.images).toEqual(["/api/r2-image?k=1"]);
    expect(out.item.waiting_you).toBe(true);
    expect(() => assertCustomerSafe(out, "test")).not.toThrow();
  });

  it("unknown op is refused", async () => {
    const { admin } = fakeAdmin({});
    await expect(samplesHandler(admin, ctx(), "approve", {})).rejects.toThrow();
  });
});
