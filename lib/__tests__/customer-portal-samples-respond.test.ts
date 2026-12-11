import { describe, expect, it } from "vitest";
import { assertCustomerSafe, type PortalCtx } from "@/lib/customer-portal";
import {
  canEditPortalComment, portalCommentBody, portalCommentDisplay, sampleStage, shareLinkState, SHARE_TOKEN_RE,
} from "@/lib/customer-portal/samples-shared";
import { samplesHandler } from "@/lib/customer-portal/samples-server";
import type { PortalAdmin } from "@/lib/customer-portal/types";

// พอร์ทัลลูกค้า · งานตัวอย่าง: คอมเมนต์ / อนุมัติ / ขอแก้ / ใบเสนอราคา (เจ้าของเลือก 2026-12-11)
const BRAND = "11111111-1111-1111-1111-111111111111";
const SHEET = "33333333-3333-3333-3333-333333333333";
const C_MINE = "44444444-4444-4444-4444-444444444444";
const C_TEAM = "55555555-5555-5555-5555-555555555555";
const C_OTHER = "66666666-6666-6666-6666-666666666666";

const ctx = (viewer = "customer"): PortalCtx => ({
  partnerId: "p1", shop: "ร้าน A", brandIds: [BRAND], brands: [{ id: BRAND, name: "Good Goods" }], viewer,
  sections: ["samples"], lineUserId: "U1", linkId: "l1", contactName: "คุณบี", actorId: null, actorName: "คุณบี",
} as unknown as PortalCtx);

/** ตัวปลอม supabase แบบง่าย: select/eq/in/not/gte/order/limit/maybeSingle/single + insert/update/delete (จดไว้) */
function fakeAdmin(tables: Record<string, Array<Record<string, unknown>>>) {
  const writes: Array<{ table: string; kind: string; row?: unknown }> = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let pendingInsert: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {
      select() { return q; },
      eq(c: string, v: unknown) { rows = rows.filter((r) => r[c] === v); return q; },
      in(c: string, vs: unknown[]) { rows = rows.filter((r) => vs.includes(r[c])); return q; },
      not(c: string, _op: string, list: string) { const vals = list.replace(/[()"]/g, "").split(","); rows = rows.filter((r) => !vals.includes(String(r[c]))); return q; },
      gte() { return q; }, order() { return q; }, limit() { return q; },
      insert(row: Record<string, unknown> | Record<string, unknown>[]) {
        writes.push({ table, kind: "insert", row });
        pendingInsert = Array.isArray(row) ? row[0] : { id: "new-id", ...row };
        return q;
      },
      update(row: unknown) { writes.push({ table, kind: "update", row }); return q; },
      delete() { writes.push({ table, kind: "delete" }); return q; },
      maybeSingle() { return Promise.resolve({ data: rows[0] ?? null, error: null }); },
      single() { return Promise.resolve({ data: pendingInsert ?? rows[0] ?? null, error: null }); },
      then(res: (v: { data: unknown; error: null; count: number }) => unknown) { return Promise.resolve({ data: rows, error: null, count: rows.length }).then(res); },
    };
    return q;
  };
  return { admin: { from } as unknown as PortalAdmin, writes };
}

const STATES = [{ entity_type: "design_sheet", state_key: "sku_created", is_terminal: true }];
const sheet = (o: Record<string, unknown> = {}) => ({
  id: SHEET, code: "DS-1", name: "งาน A", status: "sent_customer", brand_id: BRAND, is_active: true, deadline: null, appointment_date: null, updated_at: "2026-12-01", ...o,
});
const comments = [
  { id: C_TEAM, sheet_id: SHEET, comment_date: "2026-12-01", body: "ลูกค้าขอสีเข้ม", source: "staff", created_by: "u-staff", portal_partner_id: null, portal_author: null, portal_kind: null },
  { id: C_MINE, sheet_id: SHEET, comment_date: "2026-12-05", body: "ลูกค้าขอแก้: หูยาวขึ้น", source: "customer", portal_partner_id: "p1", portal_author: "คุณบี", portal_kind: "revise" },
  { id: C_OTHER, sheet_id: SHEET, comment_date: "2026-12-06", body: "ร้านอื่น", source: "customer", portal_partner_id: "p2", portal_author: "คุณซี", portal_kind: "comment" },
];

describe("samples respond: rules", () => {
  it("comment body adds approve/revise prefix and strips it for display", () => {
    expect(portalCommentBody("comment", "  สวยมาก ", false)).toBe("สวยมาก");
    expect(portalCommentBody("comment", "", false)).toBeNull();
    expect(portalCommentBody("comment", "", true)).toBe("(แนบรูป)");
    expect(portalCommentBody("approve", "", false)).toBe("ลูกค้าอนุมัติตัวอย่าง");
    expect(portalCommentBody("revise", "", false)).toBeNull();
    expect(portalCommentBody("revise", "หูยาวขึ้น", false)).toBe("ลูกค้าขอแก้: หูยาวขึ้น");
    expect(portalCommentDisplay("revise", "ลูกค้าขอแก้: หูยาวขึ้น")).toBe("หูยาวขึ้น");
    expect(portalCommentDisplay("approve", "ลูกค้าอนุมัติตัวอย่าง")).toBe("");
    expect(portalCommentDisplay(null, "(แนบรูป)")).toBe("");
    expect(portalCommentBody("comment", "x".repeat(5000), false)!.length).toBe(1000);
  });
  it("only own portal comments are editable", () => {
    expect(canEditPortalComment(comments[1], "p1")).toBe(true);
    expect(canEditPortalComment(comments[0], "p1")).toBe(false);
    expect(canEditPortalComment(comments[2], "p1")).toBe(false);
    expect(canEditPortalComment(comments[1], null)).toBe(false);
  });
  it("share link state + token shape", () => {
    const now = Date.parse("2026-12-11T00:00:00Z");
    expect(shareLinkState({ expires_at: "2027-01-01T00:00:00Z", revoked_at: null }, now)).toBe("active");
    expect(shareLinkState({ expires_at: "2026-12-01T00:00:00Z", revoked_at: null }, now)).toBe("expired");
    expect(shareLinkState({ expires_at: "2027-01-01T00:00:00Z", revoked_at: "2026-12-10" }, now)).toBe("revoked");
    expect(SHARE_TOKEN_RE.test("abc")).toBe(false);
    expect(SHARE_TOKEN_RE.test("a".repeat(32))).toBe(true);
  });
  it("stage has English label", () => {
    expect(sampleStage("sent_customer").label_en).toBe("Waiting for you");
    expect(sampleStage("whatever").label_en).toBe("In progress");
  });
});

describe("samples respond: handler", () => {
  const tables = () => ({
    erp_workflow_states: STATES, design_sheets: [sheet()], design_sheet_comments: comments,
    design_sheet_quotations: [{ design_sheet_id: SHEET, quotation_id: "q1" }, { design_sheet_id: SHEET, quotation_id: "q2" }, { design_sheet_id: SHEET, quotation_id: "q3" }],
    erp_playground_quotations: [
      { id: "q1", quote_number: "QT-1", status: "sent", customer_id: "p1", grand_total: 1000, quote_date: "2026-12-09" },
      { id: "q2", quote_number: "QT-2", status: "draft", customer_id: "p1", grand_total: 900 },
      { id: "q3", quote_number: "QT-3", status: "accepted", customer_id: "p9", grand_total: 800 },
    ],
  });

  it("get: comments without staff names + only sent quotes of this shop", async () => {
    const { admin } = fakeAdmin(tables());
    const out = await samplesHandler(admin, ctx(), "get", { id: SHEET }) as { item: Record<string, unknown> & { comments: Array<Record<string, unknown>>; quotes: Array<Record<string, unknown>> } };
    expect(out.item.quotes.map((q) => q.quote_number)).toEqual(["QT-1"]);
    expect(out.item.comments.map((c) => [c.who, c.name, c.mine])).toEqual([["team", null, false], ["customer", "คุณบี", true], ["customer", "คุณซี", false]]);
    expect(out.item.comments[1].body).toBe("หูยาวขึ้น");
    expect(out.item.can_respond).toBe(true);
    expect(() => assertCustomerSafe(out, "t")).not.toThrow();
    expect(JSON.stringify(out)).not.toMatch(/u-staff|portal_partner_id/);
  });

  it("get as staff preview = read only", async () => {
    const { admin } = fakeAdmin(tables());
    const out = await samplesHandler(admin, ctx("staff_preview"), "get", { id: SHEET }) as { item: { can_comment: boolean; can_respond: boolean } };
    expect(out.item).toMatchObject({ can_comment: false, can_respond: false });
  });

  it("add_comment: saves as customer comment with author + audit", async () => {
    const { admin, writes } = fakeAdmin({ ...tables(), erp_notification_rules: [] });
    await samplesHandler(admin, ctx(), "add_comment", { id: SHEET, kind: "approve", body: "" });
    const ins = writes.find((w) => w.table === "design_sheet_comments" && w.kind === "insert")!.row as Record<string, unknown>;
    expect(ins).toMatchObject({ source: "customer", portal_partner_id: "p1", portal_author: "คุณบี", portal_kind: "approve", body: "ลูกค้าอนุมัติตัวอย่าง", created_by: null });
    expect(writes.some((w) => w.table === "audit_logs")).toBe(true);
    // ไม่เปลี่ยนสถานะใบงานเอง
    expect(writes.some((w) => w.table === "design_sheets")).toBe(false);
  });

  it("add_comment: approve refused when not waiting for customer · empty revise refused", async () => {
    const a = fakeAdmin({ ...tables(), design_sheets: [sheet({ status: "design" })] });
    await expect(samplesHandler(a.admin, ctx(), "add_comment", { id: SHEET, kind: "approve" })).rejects.toThrow(/ยังไม่ถึงขั้น/);
    const b = fakeAdmin(tables());
    await expect(samplesHandler(b.admin, ctx(), "add_comment", { id: SHEET, kind: "revise", body: " " })).rejects.toThrow(/แก้ตรงไหน/);
  });

  it("edit/delete: someone else's comment refused", async () => {
    const { admin, writes } = fakeAdmin(tables());
    await expect(samplesHandler(admin, ctx(), "edit_comment", { comment_id: C_TEAM, body: "x" })).rejects.toThrow(/เฉพาะคอมเมนต์ที่คุณพิมพ์เอง/);
    await expect(samplesHandler(admin, ctx(), "delete_comment", { comment_id: C_OTHER })).rejects.toThrow(/เฉพาะคอมเมนต์ที่คุณพิมพ์เอง/);
    expect(writes.filter((w) => w.table === "design_sheet_comments")).toHaveLength(0);
  });

  it("view_quote: draft / unlinked quote refused", async () => {
    const { admin } = fakeAdmin(tables());
    await expect(samplesHandler(admin, ctx(), "view_quote", { id: SHEET, quote_id: "q2" })).rejects.toThrow(/ไม่พบใบเสนอราคา/);
    await expect(samplesHandler(admin, ctx(), "view_quote", { id: SHEET, quote_id: "q3" })).rejects.toThrow(/ไม่พบใบเสนอราคา/);
  });
});
