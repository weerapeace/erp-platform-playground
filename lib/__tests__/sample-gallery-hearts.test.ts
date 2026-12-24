import { beforeEach, describe, expect, it, vi } from "vitest";
/** หัวใจส่งเอง: แถวเดียวต่อเครื่อง · เตือนทีมไม่รัว · เอาหัวใจออกหมดได้ */
const CARD = "00000000-0000-4000-8000-00000000000a", CLIENT = "00000000-0000-4000-8000-0000000000c1", TOKEN = "t".repeat(32);
const db = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, bells: 0, saved: [] as Record<string, unknown>[] }));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn(async () => {}), auditDiff: () => ({}) }));
vi.mock("@/lib/notify-recipients", () => ({ ruleRecipients: async () => ({ source: "rule", ids: ["u1"] }) }));
vi.mock("@/lib/sample-gallery-db", () => ({ check: (e: unknown) => { if (e) throw e; }, albumRows: async () => [], albumPhotos: async () => new Map([[CARD, [{ id: "p1", r2_key: "k", status: "active", created_at: "", updated_at: null, sort_order: 1, width: 1, height: 1 }]]]) }));
vi.mock("@/lib/sample-sku-match-server", () => ({ confirmedNames: async () => new Map() }));
vi.mock("@/lib/sample-gallery", async (orig) => ({ ...(await orig<object>()), expandAlbums: () => [{ id: CARD, name: "x", created_at: "" }] }));
import { submitReply } from "@/lib/sample-gallery-server";

const admin = { from: (table: string) => {
  const q = {
    select: () => q, eq: () => q, match: () => q,
    maybeSingle: async () => ({ data: table === "sample_gallery_links" ? { id: "l1", token: TOKEN, title: "x", album_ids: [CARD], revoked_at: null } : db.row, error: null }),
    single: async () => ({ data: { id: "r1" }, error: null }),
    upsert: (v: Record<string, unknown>) => { db.saved.push(v); db.row = { ...db.row, ...v }; return q; },
    insert: async () => { db.bells++; return { error: null }; },
  };
  return q;
} } as unknown as Parameters<typeof submitReply>[0];
const like = (on = true) => submitReply(admin, TOKEN, { client: CLIENT, customer_name: "A", items: on ? [{ photo_id: "p1", liked: true }, { photo_id: "other", liked: true }] : [] });

describe("submitReply", () => {
  beforeEach(() => { db.row = null; db.bells = 0; db.saved = []; });
  it("กดหลายครั้ง = แถวเดิม เตือนครั้งเดียว · รูปนอกลิงก์ไม่รับ", async () => {
    expect(await like()).toEqual({ liked: 1, notes: 0 });
    await like();
    expect(db.saved.map((s) => s.client_key)).toEqual([CLIENT, CLIENT]);
    expect(db.bells).toBe(1);
  });
  it("พ้น 6 ชั่วโมงแล้วเตือนใหม่", async () => {
    await like(); db.row = { ...db.row, notified_at: new Date(Date.now() - 7 * 3600_000).toISOString() };
    await like();
    expect(db.bells).toBe(2);
  });
  it("เอาหัวใจออกหมด = บันทึกชุดว่าง ไม่เตือน · ไม่เคยกดเลย = ไม่บันทึก", async () => {
    await like(false); expect(db.saved).toHaveLength(0);
    await like(); await like(false);
    expect(db.saved.at(-1)?.items).toEqual([]); expect(db.bells).toBe(1);
  });
  it("ไม่มีรหัสเครื่อง = ไม่รับ", async () => { await expect(submitReply(admin, TOKEN, { items: [] })).rejects.toThrow(); });
});
