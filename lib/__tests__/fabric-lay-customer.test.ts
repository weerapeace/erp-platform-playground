import { describe, expect, it } from "vitest";
import { afterFailed, aiLeft, cleanGate, isCustomCodeShape, isExpired, linkStatus, normalizeCode, pickLook, pickRandom, resolveExpiry } from "@/lib/fabric-lay-customer";

const NOW = Date.UTC(2026, 11, 10, 8, 0);
describe("โหมดลูกค้า วางผ้า", () => {
  it("อายุรหัส: ปุ่มลัด / วันที่เอง / อดีต-เกิน 90 วัน = null", () => {
    expect(resolveExpiry("7d", NOW)).toBe(new Date(NOW + 7 * 86400e3).toISOString());
    expect(resolveExpiry("2026-12-20T11:00:00.000Z", NOW)).toBe("2026-12-20T11:00:00.000Z");
    expect(resolveExpiry("2026-12-01T00:00:00Z", NOW)).toBeNull();
    expect(resolveExpiry("2027-06-01T00:00:00Z", NOW)).toBeNull();
    expect(resolveExpiry("xx", NOW)).toBeNull();
  });
  it("รหัสตั้งเอง 4–12 ตัว อักษร/ตัวเลข", () => {
    expect(normalizeCode(" good-2026 ")).toBe("GOOD2026");
    expect(isCustomCodeShape("GOOD2026")).toBe(true);
    expect(isCustomCodeShape("AB")).toBe(false);
    expect(isCustomCodeShape("ก1234")).toBe(false);
  });
  it("ผิด 5 ครั้งล็อก", () => {
    expect(afterFailed(3, NOW)).toEqual({ failed_count: 4, locked_until: null });
    expect(afterFailed(4, NOW).locked_until).toBe(new Date(NOW + 15 * 60e3).toISOString());
    expect(isExpired(new Date(NOW - 1).toISOString(), NOW)).toBe(true);
  });
  it("สถานะลิงก์", () => {
    const base = { is_active: true, expires_at: new Date(NOW + 1e6).toISOString(), code_used_at: null, renew_requested_at: null, code_issued_at: "2026-12-09T00:00:00Z" };
    expect(linkStatus(base, NOW)).toBe("waiting");
    expect(linkStatus({ ...base, code_used_at: "x" }, NOW)).toBe("active");
    expect(linkStatus({ ...base, expires_at: new Date(NOW - 1).toISOString() }, NOW)).toBe("expired");
    expect(linkStatus({ ...base, renew_requested_at: "2026-12-10T00:00:00Z" }, NOW)).toBe("renew");
    expect(linkStatus({ ...base, is_active: false }, NOW)).toBe("off");
  });
  it("โควตา AI", () => {
    expect(aiLeft({ quota: 10, used: 3, todayAll: 0, dailyCap: 60 })).toEqual({ left: 7, reason: "ok" });
    expect(aiLeft({ quota: 10, used: 10, todayAll: 0, dailyCap: 60 }).reason).toBe("link");
    expect(aiLeft({ quota: 10, used: 1, todayAll: 60, dailyCap: 60 }).reason).toBe("daily");
    expect(aiLeft({ quota: 0, used: 0, todayAll: 0, dailyCap: 60 }).reason).toBe("off");
  });
});

describe("bangkokDayStartIso (เพดานรูป AI รายวัน · เวลาไทย)", () => {
  it("ก่อนเที่ยงคืนไทย = วันเดิม", async () => {
    const { bangkokDayStartIso } = await import("@/lib/fabric-lay-customer");
    expect(bangkokDayStartIso(Date.parse("2026-12-11T16:59:00Z"))).toBe("2026-12-10T17:00:00.000Z");
  });
  it("หลังเที่ยงคืนไทย = วันใหม่", async () => {
    const { bangkokDayStartIso } = await import("@/lib/fabric-lay-customer");
    expect(bangkokDayStartIso(Date.parse("2026-12-11T17:01:00Z"))).toBe("2026-12-11T17:00:00.000Z");
  });
});

describe("หน้าวิธีใช้ลูกค้า (cleanTour)", () => {
  it("ว่าง/ผิดรูป = ค่าเริ่ม 5 หน้า · หน้าไม่มีหัวข้อถูกทิ้ง · รูปเสียถูกล้าง", async () => {
    const { cleanTour, DEFAULT_TOUR } = await import("@/lib/fabric-lay-customer");
    expect(cleanTour(null)).toBe(DEFAULT_TOUR);
    expect(cleanTour([])).toBe(DEFAULT_TOUR);
    const r = cleanTour([{ id: "a", th: "หน้า 1", image: "fabric-lay/tour/a.jpg" }, { id: "b", th: "" }, { id: "a", th: "หน้า 2", image: "<bad>" }]);
    expect(r.map((p) => p.th)).toEqual(["หน้า 1", "หน้า 2"]);
    expect(r[0].image).toBe("fabric-lay/tour/a.jpg");
    expect(r[1].image).toBeNull();
    expect(r[1].id).not.toBe("a");
  });
});

describe("หน้าใส่รหัส: สุ่มแบบ + สุ่มผ้า", () => {
  it("สุ่มผ้าไม่ซ้ำ ไม่เกินที่มี ไม่แก้ของเดิม", () => {
    const src = [1, 2, 3, 4, 5];
    const got = pickRandom(src, 3);
    expect(new Set(got).size).toBe(3);
    expect(got.every((x) => src.includes(x))).toBe(true);
    expect(pickRandom([1, 2], 8)).toHaveLength(2);
    expect(src).toEqual([1, 2, 3, 4, 5]);
  });
  it("สุ่มได้ทั้ง 2 แบบ · ?look= เจาะแบบได้ · ค่าแปลก = สุ่ม", () => {
    expect(new Set([0, 0.99].map((r) => pickLook(null, null, () => r)))).toEqual(new Set(["row", "curtain"]));
    expect(pickLook("curtain", "curtain")).toBe("curtain");
    expect(["row", "curtain"]).toContain(pickLook("xx"));
    expect(pickLook(null, "curtain")).toBe("row");   // ไม่ซ้ำแบบเดิมสองครั้งติด
    expect(pickLook(null, "row")).toBe("curtain");
  });
  it("ค่าตั้งหน้าใส่รหัส: ผ้าที่ซ่อนเอาเฉพาะ id ที่ถูก ไม่ซ้ำ · แบบไม่รู้จัก = สลับ", () => {
    const id = "b1fc3a72-8100-4648-bdd4-d590706d94d1";
    expect(cleanGate({ look: "row", hidden_ids: [id, id, "x"] })).toEqual({ look: "row", hidden_ids: [id] });
    expect(cleanGate({ look: "zz", fabric_ids: [id] })).toEqual({ look: "mix", hidden_ids: [] });
    expect(cleanGate(null)).toEqual({ look: "mix", hidden_ids: [] });
  });
});
