/** /api/ai/mass-ideas: แบ่งกลุ่มถาม AI · ขอ prompt และอ่านคำตอบที่วาง = ไม่เรียก AI · สิทธิ์ · รหัสสินค้าที่แต่งขึ้นไม่ผูก */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ can: true, aiChat: vi.fn(), audit: vi.fn() }));
const rows: Record<string, unknown[]> = {
  brands: [{ name: "LM" }], erp_platforms: [{ code: "instagram", name_th: "Instagram", sort_order: 1 }],
  marketing_sku_overview: [{ parent_sku_id: "p1", code: "KC1", name_th: "กระเป๋า", label_id: null }], erp_creative_content: [{ title: "โพสต์เดิม" }],
};
const query = (table: string): unknown => {
  const data = rows[table] ?? [];
  const q: unknown = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => void) => ok({ data, error: null, count: data.length }) : k === "maybeSingle" || k === "single" ? async () => ({ data: data[0] ?? null, error: null }) : () => q) });
  return q;
};
vi.mock("@/lib/supabase-admin", () => ({ supabaseAdmin: () => ({ from: query, rpc: () => query("") }) }));
vi.mock("@/lib/supabase-auth-server", () => ({ supabaseFromRequest: () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1", email: null } } }) } }) }));
vi.mock("@/lib/api-auth", () => ({ guardApi: async () => null, apiCan: async () => h.can }));
vi.mock("@/lib/audit", () => ({ writeAudit: h.audit }));
vi.mock("@/lib/paid-services-server", () => ({ aiChat: h.aiChat }));
vi.mock("@/lib/marketing/brand-profile-server", () => ({ loadBrandProfile: async () => null, brandHighlights: async () => [] }));
vi.mock("@/lib/ai-caption", async (orig) => ({ ...(await orig<object>()), loadPromptRows: async () => [], productDetailModel: async () => "test" }));
import { POST } from "@/app/api/ai/mass-ideas/route";

const day = (n: number) => new Date(Date.now() + 7 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const asks = Array.from({ length: 14 }, (_, i) => ({ key: `s${i}`, date: day(i + 1), label: "Instagram อัลบั้มหลายรูป" }));
const post = async (x: object = {}) => {
  const r = await POST(new NextRequest("http://x/api/ai/mass-ideas", { method: "POST", body: JSON.stringify({ brand_id: "00000000-0000-4000-8000-000000000001", start: day(1), end: day(20), platforms: ["instagram"], pieces: { ig_album: { n: 5, unit: "week" } }, sources: [], asks, ...x }) }));
  return { status: r.status, json: await r.json() };
};
beforeEach(() => { h.can = true; h.audit.mockClear(); let n = 0; h.aiChat.mockReset().mockImplementation(async () => ({ ideas: Array.from({ length: 12 }, (_, i) => ({ i: i + 1, title: `เรื่อง ${n++}`, idea: "x", reason: "y", product: i ? "มั่ว9" : "kc1" })) })); });

describe("API หาไอเดียรายวัน", () => {
  it("14 โพสต์ = ถาม 2 กลุ่ม · ผูกเฉพาะรหัสจริง · มี audit", async () => {
    const { status, json } = await post();
    expect(status).toBe(200); expect(json.calls).toBe(2); expect(json.ideas).toHaveLength(14); expect(json.missing).toBe(0);
    expect(json.ideas[0].product).toEqual({ id: "p1", code: "KC1", name: "กระเป๋า" }); expect(json.ideas[1].product).toBeNull();
    expect(h.audit).toHaveBeenCalledTimes(1);
  });
  it("กลุ่มหนึ่งพัง = ได้อีกกลุ่ม พร้อมบอกที่ขาด", async () => {
    h.aiChat.mockRejectedValueOnce(new Error("หมดเวลา"));
    const { json } = await post(); expect(json.ideas).toHaveLength(2); expect(json.missing).toBe(12); expect(json.warnings[0]).toContain("หมดเวลา");
  });
  it("ขอ prompt / วางคำตอบ = ไม่เรียก AI แม้ไม่มีสิทธิ์ใช้ AI", async () => {
    h.can = false;
    const p = await post({ prompt_only: true }); expect(p.json.prompt).toContain("โพสต์เดิม"); expect(p.json.prompt).toContain("LM");
    const a = await post({ answer: '{"ideas":[{"i":2,"title":"วางมา"}]}' }); expect(a.json.ideas).toMatchObject([{ slot: "s1", title: "วางมา" }]);
    expect((await post({ answer: "อ่านไม่ออก" })).status).toBe(400);
    expect((await post()).status).toBe(401); expect(h.aiChat).not.toHaveBeenCalled();
  });
});
