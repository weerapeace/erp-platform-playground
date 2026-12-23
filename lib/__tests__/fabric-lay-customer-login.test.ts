import { describe, expect, it } from "vitest";
import { claimTry, issueCode, loginLink, type LinkRow } from "@/lib/fabric-lay-customer-server";

/** ฐานข้อมูลจำลอง 1 แถว: update มีเงื่อนไข = เปรียบเทียบแล้วเขียนทีเดียว (เหมือน Postgres) */
function fakeDb(row: Record<string, unknown>) {
  const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
  const from = (table: string) => {
    const where: [string, unknown][] = []; let patch: Record<string, unknown> | null = null;
    const run = async () => {
      await tick();
      if (table !== "fabric_lay_customer_links") return { data: null, error: null };
      const hit = where.every(([k, v]) => (row[k] ?? null) === v);
      if (hit && patch) Object.assign(row, patch);
      return { data: hit ? [{ ...row }] : [], error: null };
    };
    const one = async () => { const r = await run(); return { data: r.data?.[0] ?? null, error: null }; };
    const q = {
      select: () => q, insert: () => q, update: (p: Record<string, unknown>) => { patch = p; return q; },
      eq: (k: string, v: unknown) => { where.push([k, v]); return q; }, is: (k: string, v: unknown) => { where.push([k, v]); return q; },
      maybeSingle: one, single: one, then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no),
    };
    return q;
  };
  return { from } as never;
}
const base = () => ({ id: "11111111-1111-4111-8111-111111111111", slug: "abcdefghjk", label: "L", is_active: true, expires_at: new Date(Date.now() + 86400e3).toISOString(), session_ver: 1, failed_count: 0, locked_until: null as string | null, code_used_at: null as string | null, code_hash: null, code_salt: null });

describe("รหัสเข้าใช้งานของลูกค้า (ยิงพร้อมกัน)", () => {
  it("เดาพร้อมกัน 30 คำขอ = ลองได้ไม่เกิน 5 ครั้งแล้วล็อก", async () => {
    const row = base(), db = fakeDb(row);
    const r = await Promise.all(Array.from({ length: 30 }, () => claimTry(db, { ...base() } as LinkRow)));
    expect(r.filter(Boolean).length).toBeLessThanOrEqual(5);
    for (let i = 0; i < 6; i++) await claimTry(db, row as LinkRow);
    expect(row.locked_until).not.toBeNull();
  });
  it("รหัสเดียวกัน 2 เครื่องพร้อมกัน = เข้าได้เครื่องเดียว", async () => {
    process.env.CUSTOMER_PORTAL_SECRET ||= "test-only";
    const row = base(), db = fakeDb(row);
    const { code } = await issueCode(db, row.id, { code: "GOOD2026" }, { id: null, name: null });
    const r = await Promise.allSettled([1, 2].map(() => loginLink(db, row.slug, { code })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    await expect(loginLink(db, row.slug, { code })).rejects.toThrow(/ถูกใช้ไปแล้ว/);
  });
  it("รหัสถูกหลังผิดมาก่อน = เข้าได้และล้างตัวนับ", async () => {
    const row = base(), db = fakeDb(row);
    const { code } = await issueCode(db, row.id, { code: "GOOD2026" }, { id: null, name: null });
    await expect(loginLink(db, row.slug, { code: "WRONG1" })).rejects.toThrow();
    await loginLink(db, row.slug, { code });
    expect(row.failed_count).toBe(0);
  });
});
