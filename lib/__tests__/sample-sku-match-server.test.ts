import { beforeEach, describe, expect, it, vi } from "vitest";

const VEC: Record<string, number[]> = { "cover-a": [1, 0, 0], "cover-b": [0, 1, 0], "p1": [1, 0.05, 0], "p2": [1, 0.9, 0], "p3": [0, 0, 1] };
let failOn = "";
vi.mock("@/lib/image-embed-server", () => ({
  IMAGE_EMBED_MODEL: "m", imageSearchReady: async () => true, toPgVector: (v: number[]) => JSON.stringify(v),
  embedR2Image: async (k: string) => { if (k === failOn) throw new Error("bad file"); return VEC[k]; },
}));
const audits: unknown[] = [];
vi.mock("@/lib/audit", () => ({ writeAudit: async (_a: unknown, x: unknown) => { audits.push(x); }, auditDiff: (a: unknown, b: unknown) => [a, b] }));

import { sampleAlbumMark } from "@/lib/sample-images";
import { confirmedNames, confirmedPhotosOf, matchBoard, rematch, scanMatches, setMatches } from "@/lib/sample-sku-match-server";

type R = Record<string, unknown>;
const id = (n: string) => `00000000-0000-4000-8000-${n.padStart(12, "0")}`;
const B1 = id("b1"), B2 = id("b2"), P1 = id("1"), P2 = id("2"), P3 = id("3"), PX = id("9"), SA = id("a"), SB = id("b"), SX = id("f");

/** ฐานข้อมูลจำลองเท่าที่โค้ดนี้ใช้ */
class Query implements PromiseLike<{ data: R[] | null; error: { code: string; message: string } | null }> {
  private tests: ((r: R) => boolean)[] = []; private write: ((rows: R[]) => void) | null = null; private from = 0; private to = 1e9;
  constructor(private db: Record<string, R[]>, private table: string) {}
  select() { return this; } order() { return this; }
  eq(c: string, v: unknown) { this.tests.push((r) => r[c] === v); return this; }
  neq(c: string, v: unknown) { this.tests.push((r) => r[c] !== v); return this; }
  in(c: string, v: unknown[]) { this.tests.push((r) => v.includes(r[c])); return this; }
  is(c: string, v: unknown) { this.tests.push((r) => (r[c] ?? null) === v); return this; }
  not(c: string, _o: string, v: unknown) { this.tests.push((r) => (r[c] ?? null) !== v); return this; }
  like(c: string, v: string) { this.tests.push((r) => String(r[c] ?? "").startsWith(v.replace(/%$/, ""))); return this; }
  limit() { return this; } range(a: number, b: number) { this.from = a; this.to = b; return this; }
  update(v: R) { this.write = (rows) => rows.forEach((r) => Object.assign(r, v)); return this; }
  upsert(v: R | R[], o: { onConflict: string; ignoreDuplicates?: boolean }) {
    const keys = o.onConflict.split(","), t = (this.db[this.table] ??= []);
    for (const x of Array.isArray(v) ? v : [v]) { const old = t.find((r) => keys.every((k) => r[k] === x[k])); if (!old) t.push({ status: "none", ...x }); else if (!o.ignoreDuplicates) Object.assign(old, x); }
    this.tests.push(() => false); return this;
  }
  then<A, Z>(ok?: ((v: { data: R[] | null; error: { code: string; message: string } | null }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => Z | PromiseLike<Z>) | null) {
    const t = this.db[this.table];
    const res = t ? { data: t.filter((r) => this.tests.every((f) => f(r))), error: null } : { data: null, error: { code: "PGRST205", message: "no table" } };
    if (res.data && this.write) this.write(res.data);
    return Promise.resolve({ ...res, data: res.data ? structuredClone(res.data.slice(this.from, this.to + 1)) : null }).then(ok, no);
  }
}
let db: Record<string, R[]>;
const admin = { from: (t: string) => new Query(db, t) } as unknown as Parameters<typeof matchBoard>[0];
const M = "sample_photo_sku_matches", who = { id: null, name: "ทีม" }, S = { brand_id: B1, album_ids: [] }, ctx = {};
const row = (a: string) => db[M].find((r) => r.asset_id === a);
const all = async () => { for (let i = 0; i < 6; i++) { const r = await scanMatches(admin, S, ctx, who); if (!r.todo.photos && !r.todo.covers) return r; } throw new Error("scan ไม่จบ"); };

beforeEach(() => {
  failOn = ""; audits.length = 0;
  const album = (i: string, b: string) => ({ id: i, name: i, description: sampleAlbumMark(b, null), display_name: null, created_at: "2026-01-01", sort_order: null, deleted_at: null });
  const asset = (i: string, k: string) => ({ id: i, r2_key: k, width: 1, height: 1, created_at: "2026-01-01", updated_at: null, status: "active" });
  const sku = (i: string, code: string, p: string, cover: string | null) => ({ id: i, code, name_th: `กระเป๋า ${code}`, name_en: null, color_th: null, material_group_id: null, cover_image_r2_key: cover, parent_sku_id: p, is_active: true });
  db = {
    asset_collections: [album(id("c1"), B1), album(id("c2"), B1), album(id("c3"), B2)],
    asset_collection_map: [[P1, "c1"], [P2, "c1"], [P1, "c2"], [P3, "c2"], [PX, "c3"]].map(([a, c]) => ({ asset_id: a, collection_id: id(c), sort_order: null })),
    assets: [asset(P1, "p1"), asset(P2, "p2"), asset(P3, "p3"), asset(PX, "px")],
    parent_skus_v2: [{ id: id("d1"), code: "CTL1", name_th: "รุ่น 1", brand_id: B1 }, { id: id("d2"), code: "ZZZ1", name_th: "ของคนอื่น", brand_id: B2 }],
    skus_v2: [sku(SA, "CTL1-01", id("d1"), "cover-a"), sku(SB, "CTL1-02", id("d1"), "cover-b"), sku(SX, "ZZZ1-01", id("d2"), "cover-x")],
    sku_image_embeddings: [], [M]: [],
  };
});

describe("sample sku match server", () => {
  it("อ่านรูปปกก่อน แล้วค่อยรูปตัวอย่าง · รูปซ้ำอัลบั้มอ่านครั้งเดียว · อ่านแล้วไม่อ่านซ้ำ", async () => {
    const first = await scanMatches(admin, S, ctx, who);
    expect([first.covers, first.photos, first.todo.photos]).toEqual([2, 0, 3]);
    expect((await scanMatches(admin, S, ctx, who)).photos).toBe(3);
    expect(row(P1)).toMatchObject({ status: "suggested", sku_id: SA, strength: "sure" });
    expect(row(P2)).toMatchObject({ status: "none" });
    expect(row(P3)).toMatchObject({ status: "none", sku_id: null });
    expect((await matchBoard(admin, S, ctx)).todo).toEqual({ photos: 0, covers: 0 });
    expect(db.sku_image_embeddings.map((e) => e.sku_id)).not.toContain(SX);
  });
  it("รูปที่อ่านไม่ได้ ข้ามได้ ไม่วนไม่จบ", async () => {
    failOn = "p3";
    await scanMatches(admin, S, ctx, who);
    const r = await scanMatches(admin, S, ctx, who);
    expect([r.failed_ids, r.todo.photos]).toEqual([[P3], 0]);
    expect((await scanMatches(admin, { ...S, skip: r.failed_ids }, ctx, who)).todo.photos).toBe(0);
  });
  it("ลูกค้าเห็นชื่อเฉพาะที่ยืนยัน · ย้อนกลับได้เหมือนเดิม · ลงประวัติ", async () => {
    await all();
    expect((await confirmedNames(admin, [P1, P2])).size).toBe(0);
    const { before } = await setMatches(admin, { ...S, items: [{ asset_id: P1, status: "confirmed", sku_id: SA }, { asset_id: P2, status: "confirmed", sku_id: SA }] }, who);
    const names = await confirmedNames(admin, [P1, P2]);
    expect(names.get(P1)).toEqual({ sku_id: SA, name: "กระเป๋า", name_en: null });
    expect((await confirmedPhotosOf(admin, "sku", SA)).map((p) => p.id).sort()).toEqual([P1, P2]);
    expect(await confirmedPhotosOf(admin, "parent", id("d1"))).toHaveLength(2);
    expect(await confirmedPhotosOf(admin, "sku", SB)).toEqual([]);
    await setMatches(admin, { ...S, items: before }, who);
    expect([row(P1)?.status, row(P1)?.sku_id, row(P2)?.status, row(P2)?.sku_id]).toEqual(["suggested", SA, "none", null]);
    expect(audits).toHaveLength(2);
  });
  it("ระบบไม่ทับที่คนตัดสินแล้ว · SKU ใหม่เทียบซ้ำได้โดยไม่อ่านรูปใหม่", async () => {
    await all();
    await setMatches(admin, { ...S, items: [{ asset_id: P1, status: "rejected" }] }, who);
    db.skus_v2.push({ ...db.skus_v2[0], id: id("e"), code: "CTL1-03", cover_image_r2_key: "p3" });
    await all();
    await rematch(admin, S);
    expect(row(P1)?.status).toBe("rejected");
    expect(row(P3)).toMatchObject({ status: "suggested", sku_id: id("e"), strength: "sure" });
    expect((row(P3)?.embedding as number[]).length).toBe(3);
  });
  it("จับคู่ข้ามแบรนด์ไม่ได้ ทั้งรูปและ SKU", async () => {
    await expect(setMatches(admin, { ...S, items: [{ asset_id: P1, status: "confirmed", sku_id: SX }] }, who)).rejects.toThrow("แบรนด์อื่น");
    await expect(setMatches(admin, { ...S, items: [{ asset_id: PX, status: "confirmed", sku_id: SA }] }, who)).rejects.toThrow("ย้ายหรือลบ");
    expect(db[M]).toHaveLength(0);
  });
  it("ยังไม่มีตาราง: หน้าลูกค้าและหน้าสินค้าไม่พัง · หน้าจับคู่บอกตรง ๆ", async () => {
    delete db[M];
    expect((await confirmedNames(admin, [P1])).size).toBe(0);
    expect(await confirmedPhotosOf(admin, "sku", SA)).toEqual([]);
    await expect(matchBoard(admin, S, ctx)).rejects.toThrow("ยังไม่เปิดใช้");
  });
});
