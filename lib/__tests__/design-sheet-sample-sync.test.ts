import { describe, expect, it } from "vitest";
import { alreadyAttached, assetsToSync, cleanAutoOff, cleanSampleLink, shouldAutoMove, unseenCount } from "../design-sheet-sample-sync";

const photos = [{ id: "a1", r2_key: "k1" }, { id: "a2", r2_key: "k2" }, { id: "a3", r2_key: "k3" }];

describe("design-sheet-sample-sync", () => {
  it("cleanSampleLink: ค่าเสีย = ว่าง · ตัดซ้ำ", () => {
    expect(cleanSampleLink(null)).toEqual({ album_ids: [], synced: [], first_synced_at: null });
    const l = cleanSampleLink({ album_ids: ["x", "x", 3], synced: [{ id: "a1", at: "t" }, { id: "a1", at: "u" }, {}], first_synced_at: "f" });
    expect(l).toEqual({ album_ids: ["x"], synced: [{ id: "a1", at: "t" }], first_synced_at: "f" });
  });
  it("assetsToSync: ข้ามที่เคยซิงค์ + ที่อยู่ในไฟล์แนบแล้ว (เทียบไฟล์จริง)", () => {
    expect(assetsToSync(photos, { synced: [{ id: "a1", at: "t" }] }, ["k2"]).map((a) => a.id)).toEqual(["a3"]);
  });
  it("รูปที่ผู้ใช้เอาออกจากใบงานเอง ไม่ซิงค์กลับ", () => {
    expect(assetsToSync(photos, { synced: [{ id: "a1", at: "t" }, { id: "a2", at: "t" }, { id: "a3", at: "t" }] }, [])).toEqual([]);
  });
  it("alreadyAttached: รูปที่แนบเองก่อนผูก", () => {
    expect(alreadyAttached(photos, { synced: [] }, ["k3"]).map((a) => a.id)).toEqual(["a3"]);
  });
  it("shouldAutoMove: ครั้งแรก + ออกแบบ/ทำตัวอย่าง + ไม่ใช่แบรนด์เรา + สวิตช์เปิด", () => {
    const base = { added: 2, firstSyncedAt: null, status: "design", ownBrand: false, brandAutoOff: false };
    expect(shouldAutoMove(base)).toBe(true);
    expect(shouldAutoMove({ ...base, status: "revising" })).toBe(true);
    expect(shouldAutoMove({ ...base, status: "sent_customer" })).toBe(false);
    expect(shouldAutoMove({ ...base, ownBrand: true })).toBe(false);
    expect(shouldAutoMove({ ...base, brandAutoOff: true })).toBe(false);
    expect(shouldAutoMove({ ...base, firstSyncedAt: "x" })).toBe(false);
    expect(shouldAutoMove({ ...base, added: 0 })).toBe(false);
  });
  it("unseenCount", () => {
    const s = [{ id: "1", at: "2026-12-01" }, { id: "2", at: "2026-12-05" }];
    expect(unseenCount(s, null)).toBe(2);
    expect(unseenCount(s, "2026-12-03")).toBe(1);
  });
  it("cleanAutoOff", () => {
    expect([...cleanAutoOff({ b1: true, b2: false, "": true })]).toEqual(["b1"]);
  });
});
