import { describe, expect, it } from "vitest";
import { pieceNameEn, piecesEn } from "@/lib/fabric-lay";
import { meshPiece } from "@/lib/fabric-lay-3d";
import { layErrorText } from "@/lib/fabric-lay-errors";
import { saltWithLen, codeLenOf, CODE_LEN, afterFailed, aiLeft, cleanGate, customerPattern, customerPrefix, cutPlanView, isCustomCodeShape, isImageBytes, keepOwnImages, isExpired, linkStatus, normalizeCode, pickLook, pickRandom, resolveExpiry } from "@/lib/fabric-lay-customer";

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

describe("ความปลอดภัยหน้าลูกค้า (2026-12-23)", () => {
  const me = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
  it("รูปในแผน: เก็บเฉพาะรูปของลิงก์นี้หรือที่มีอยู่แล้ว · ลิงก์นอก/ของคนอื่นตัดออก", () => {
    const mine = `${customerPrefix(me)}a.jpg`;
    const out = keepOwnImages([{ key: "b", snap3d: "https://evil.example/x.png", results: [{ key: "r1", image: mine }, { key: "r2", image: `${customerPrefix(other)}b.jpg` }, { key: "r3", image: "shop/old.jpg" }], print3d: { shots: [mine, "//evil/x"] }, fills: { p: { kind: "plain", color: "#111111", material: { id: "m", code: "c", name: "n", image: `${customerPrefix(me)}../x.jpg` } } } }], me, [{ results: [{ image: "shop/old.jpg" }] }]);
    expect(out).toEqual([{ key: "b", results: [{ key: "r1", image: mine }, { key: "r2" }, { key: "r3", image: "shop/old.jpg" }], print3d: { shots: [mine] }, fills: { p: { kind: "plain", color: "#111111", material: { id: "m", code: "c", name: "n" } } } }]);
    expect(keepOwnImages(undefined, me)).toBeUndefined();
  });
  it("แผนคนอื่นที่ตัดแล้ว: ส่งแค่รูปทรงกับตำแหน่ง", () => {
    const v = cutPlanView({ id: "x", bags: [{ key: "b", pattern_id: "p", label: "ของลูกค้า A", color: "#fff", snap3d: "k", fills: {} }], items: [{ id: "i", bag: "b", piece: "q", copy: 0, x: 1, y: 2, rot: 0, note: "ลับ" }] });
    expect(v.bags).toEqual([{ key: "b", pattern_id: "p", color: "#fff", label: "" }]);
    expect(JSON.stringify(v)).not.toMatch(/ลับ|snap3d|fills/);
  });
  it("แบบกระเป๋า: ไม่มีโน้ต/รหัสภายใน/ค่านำเข้า", () => {
    const p = { id: "p", code: "C1", name: "N", note: "x", parent_code: "P", defaults: { imports: { f: 1 }, groups: [1] }, pieces: [1] };
    expect(customerPattern(p)).toMatchObject({ name: "N", note: null, parent_code: null, defaults: { groups: [1] } });
    expect(customerPattern(p)).not.toHaveProperty("defaults.imports");
    expect(customerPattern(p, true)).toMatchObject({ name: "", code: "", defaults: {}, pieces: [1] });
  });
  it("ไฟล์ที่แปลงชื่อเป็นรูปไม่ผ่าน", () => {
    expect(isImageBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg")).toBe(true);
    expect(isImageBytes(new TextEncoder().encode("<html><script>"), "image/png")).toBe(false);
    expect(isImageBytes(new TextEncoder().encode("RIFF0000WEBPVP8 "), "image/webp")).toBe(true);
  });
  it("ข้อความผิดพลาดเป็นอังกฤษ", () => {
    expect(layErrorText("ไม่พบแผนนี้", "en")).toBe("Plan not found");
    expect(layErrorText("ใส่รหัสผิดหลายครั้ง ลองใหม่หลัง 14:05 น.", "en")).toContain("14:05");
    expect(layErrorText("ไม่พบแผนนี้", "th")).toBe("ไม่พบแผนนี้");
  });
});

describe("ชื่อชิ้นภาษาอังกฤษ", () => {
  it("แปลได้ครบคำ = อังกฤษ · ไม่รู้จัก = ชื่อเดิม", () => {
    expect(pieceNameEn("หูหิ้ว 1")).toBe("Handle 1");
    expect(pieceNameEn("ตัวกระเป๋า + ฝา (ชิ้นเดียว)")).toBe("Body + flap (one piece)");
    expect(pieceNameEn("ซับในด้านหลัง")).toBe("Lining back");
    expect(pieceNameEn("ลิ้นกุญแจพิเศษ")).toBe("ลิ้นกุญแจพิเศษ");
    expect(pieceNameEn("Front")).toBe("Front");
  });
  it("จับคู่กับโมเดลที่จำชื่อเดิมได้เหมือนก่อนแปล", () => {
    const [p] = piecesEn([{ id: "new", name: "ฝาปิด", part: "flap" } as never]);
    expect(p.name).toBe("Flap");
    expect(meshPiece({ piece: "old", pname: "ฝาปิด" }, [p])?.id).toBe("new");
  });
});

describe("ความยาวรหัส (ใส่ครบแล้วเข้าเอง)", () => {
  it("จดความยาวไว้กับ salt ทุกความยาว 4–12", () => {
    for (const c of ["ABCD", "123456", "SHOP88888888"]) expect(codeLenOf({ code_salt: saltWithLen("ab12", c), code_custom: true })).toBe(c.length);
  });
  it("รหัสเก่า: สุ่ม = 6 · ตั้งเอง = ไม่รู้", () => {
    expect(codeLenOf({ code_salt: "ab12", code_custom: false })).toBe(CODE_LEN);
    expect(codeLenOf({ code_salt: "ab12", code_custom: true })).toBeNull();
  });
});
