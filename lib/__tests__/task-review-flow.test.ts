import { describe, expect, it } from "vitest";
import { canReviewTask, cleanReviewFlow, detailsApproved, parseReviewCustomId, reviewCustomId, reviewOverdue, submitPath, progressStageFor, PROGRESS_STAGES, isProgressStage } from "@/lib/task-review-flow";
import { LISTING_SHOPS, SHOP_WAIVE_KEYS, waivedNote, listingDone, sellableTargets, shopCodeParts, listingShopItems, taskShops } from "@/lib/task-listing-check";
import { readinessFocusTarget } from "@/lib/task-readiness";

const U = "11111111-2222-3333-4444-555555555555";

describe("ส่งงาน / อนุมัติ (lib/task-review-flow)", () => {
  it("ค่าเริ่มต้น = Discord · เตือน 24 ชม. · ไม่ย้ายไปรอตรวจเอง", () => {
    expect(cleanReviewFlow(null)).toEqual({ channel: "discord", remind_hours: 24, auto_move: false });
    expect(cleanReviewFlow({ channel: "app", remind_hours: 6, auto_move: true })).toEqual({ channel: "app", remind_hours: 6, auto_move: true });
  });
  it("ทางส่งงานตามสถานะ", () => {
    expect(submitPath("in_progress")).toEqual(["need_review"]);
    expect(submitPath("revision")).toEqual(["in_progress", "need_review"]);
    expect(submitPath("need_review")).toBeNull();
    expect(submitPath("approved")).toBeNull();
  });
  it("ชุด ② ปลดล็อกหลังอนุมัติ", () => {
    expect(detailsApproved("approved")).toBe(true);
    expect(detailsApproved("done")).toBe(true);
    expect(detailsApproved("need_review")).toBe(false);
  });
  it("ห้ามอนุมัติงานตัวเอง · ต้องมีสิทธิ์ · ต้องเป็นผู้ตรวจที่ตั้งไว้", () => {
    expect(canReviewTask({ me: "a", hasApprovePerm: false, reviewerIds: [], assigneeIds: [] })).toMatchObject({ ok: false, reason: "no_perm" });
    expect(canReviewTask({ me: "a", hasApprovePerm: true, reviewerIds: ["a"], assigneeIds: ["a"] })).toMatchObject({ ok: false, reason: "own_work" });
    expect(canReviewTask({ me: "a", hasApprovePerm: true, reviewerIds: ["b"], assigneeIds: ["c"] })).toMatchObject({ ok: false, reason: "not_reviewer" });
    expect(canReviewTask({ me: "b", hasApprovePerm: true, reviewerIds: ["b", null], assigneeIds: ["c"] }).ok).toBe(true);
    expect(canReviewTask({ me: "h", hasApprovePerm: true, reviewerIds: [], assigneeIds: ["c"] }).ok).toBe(true);
  });
  it("รอนานเกินเวลา", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(reviewOverdue("2026-12-13T11:00:00Z", 24, now)).toBe(true);
    expect(reviewOverdue("2026-12-14T00:00:00Z", 24, now)).toBe(false);
    expect(reviewOverdue(null, 24, now)).toBe(false);
  });
  it("รหัสปุ่ม Discord", () => {
    expect(parseReviewCustomId(reviewCustomId("a", U))).toEqual({ act: "a", taskId: U });
    expect(parseReviewCustomId("trv:x:" + U)).toBeNull();
    expect(parseReviewCustomId("fc:a:" + U)).toBeNull();
  });
});

describe("ชุด ② ลงแพลตฟอร์ม (lib/task-listing-check)", () => {
  it("ร้านในงาน · LINE OA เก่า = LINE", () => {
    expect(taskShops(["shopee", "lazada", "tiktok", "line_oa", "facebook"])).toEqual(["shopee", "lazada", "tiktok", "line_shopping"]);
  });
  it("เพิ่มสี: บอก SKU ที่ยังไม่ขึ้นต่อร้าน", () => {
    const f = { parentId: "p1", parentCode: "MGN161", listed: { shopee: true, lazada: true }, skipped: {}, targets: ["MGN161-10L", "MGN161-10M"],
      skuShops: { "MGN161-10L": ["shopee" as const], "MGN161-10M": ["shopee" as const] } };
    const [sh, lz] = listingShopItems("add_color", ["shopee", "lazada"], [f]);
    expect(sh.state).toBe("ok");
    expect(lz.state).toBe("missing");
    expect(lz.detail).toContain("10L");
    expect(lz.missingSkus).toEqual(["MGN161-10L", "MGN161-10M"]);
  });
  it("แก้ไขสี: ผลเทียบเก่ากว่าวันแก้ = รอตรวจ · มีปัญหารูป = ขาด", () => {
    const base = { parentId: "p1", parentCode: "X", listed: { tiktok: true, shopee: true }, skipped: {}, editedAt: "2026-12-10T00:00:00Z" };
    const items = listingShopItems("edit_color", ["tiktok", "shopee"], [{ ...base, drift: { tiktok: { checkedAt: "2026-12-09T00:00:00Z", issues: [] }, shopee: { checkedAt: "2026-12-13T00:00:00Z", issues: ["images"] } } }]);
    expect(items[0].state).toBe("pending");
    expect(items[1].state).toBe("missing");
    expect(items[1].detail).toContain("รูป");
  });
  it("ข้ามร้านนี้ = ผ่าน", () => {
    const items = listingShopItems("new", ["lazada"], [{ parentId: "p", parentCode: "X", listed: {}, skipped: { lazada: true } }]);
    expect(items[0].state).toBe("skipped");
    expect(listingDone(items)).toBe(true);
  });
});

describe("กดข้อที่ขาด → ไปช่องที่ต้องกรอก (readinessFocusTarget)", () => {
  const parents = [{ id: "p1", skus: [{ code: "MGN161-10" }, { code: "MGN161-10L" }] }] as never;
  it("ราคา → แถว SKU ที่ยาวสุดที่ตรง", () => {
    expect(readinessFocusTarget({ key: "price", issues: ["MGN161-10L ยังไม่มีราคา"], parentIds: ["p1"] }, parents)).toMatchObject({ parentId: "p1", field: "child_skus_o2m", rowText: "MGN161-10L" });
  });
  it("ลงร้าน → แท็บร้าน", () => {
    expect(readinessFocusTarget({ key: "platform", issues: [], parentIds: ["p1"] }, parents)).toMatchObject({ parentId: "p1", tab: "platforms" });
  });
  it("ไม่มี Parent = กดไม่ได้", () => {
    expect(readinessFocusTarget({ key: "desc", issues: [], parentIds: [] }, [])).toBeNull();
  });
});

describe("เพิ่มสี: ดูจากตัวเลือกบนร้านจริง", () => {
  it("ตัวหลักที่มีไซซ์ → ใช้ไซซ์แทน · ไม่มีไซซ์ = ตัวเดิม", () => {
    const all = ["MGN407-01", "MGN407-01S", "MGN407-02", "MGN407-02S", "MGN407-02M", "LJRG02-01", "LJRG02-01/53", "KCPB014-02", "WK42-01", "WK42-01D"];
    expect(sellableTargets(["MGN407-02", "MGN407-02S", "MGN407-02M"], all)).toEqual(["MGN407-02S", "MGN407-02M"]);
    expect(sellableTargets(["LJRG02-01"], all)).toEqual(["LJRG02-01/53"]);
    expect(sellableTargets(["KCPB014-02", "WK42-01"], all)).toEqual(["KCPB014-02", "WK42-01D"]);
  });
  it("ชุดแถม A+B นับทั้งคู่", () => {
    expect(shopCodeParts("cvrb001-02+BSAC001-02")).toEqual(["CVRB001-02+BSAC001-02", "CVRB001-02", "BSAC001-02"]);
    expect(shopCodeParts(null)).toEqual([]);
  });
  it("บอกรหัสที่เจอ · ไซซ์ขาด 1 ตัว = ยังขาด", () => {
    const f = { parentId: "p", parentCode: "MGN407", listed: { shopee: true, lazada: true }, skipped: {}, targets: ["MGN407-02S", "MGN407-02M"], codesKnown: { shopee: true, lazada: true },
      skuShops: { "MGN407-02S": ["shopee" as const, "lazada" as const], "MGN407-02M": ["shopee" as const] } };
    const [sh, lz] = listingShopItems("add_color", ["shopee", "lazada"], [f]);
    expect(sh).toMatchObject({ state: "ok", foundSkus: ["MGN407-02S", "MGN407-02M"] });
    expect(lz).toMatchObject({ state: "missing", foundSkus: ["MGN407-02S"], missingSkus: ["MGN407-02M"] });
  });
  it("ลงแล้วแต่อ่านรหัสไม่ได้ = รอ ไม่ใช่ขาด", () => {
    const [x] = listingShopItems("add_color", ["lazada"], [{ parentId: "p", parentCode: "X", listed: { lazada: true }, skipped: {}, targets: ["X-01"], skuShops: {}, codesKnown: { lazada: false } }]);
    expect(x.state).toBe("pending");
  });
});

describe("รอลงสินค้า (แบบ A · เจ้าของเลือก 2026-12-14)", () => {
  it("รายละเอียดครบ + ร้านยังไม่ครบ + ยังกำลังทำ = รอลงสินค้า", async () => {
    const { waitingListing } = await import("@/lib/task-review-flow");
    expect(waitingListing({ status: "in_progress", readiness_done: 8, readiness_total: 8, listing_done: 2, listing_total: 4 })).toEqual({ done: 2, total: 4 });
    expect(waitingListing({ status: "revision", readiness_done: 8, readiness_total: 8, listing_done: 0, listing_total: 3 })).toEqual({ done: 0, total: 3 });
  });
  it("ไม่ขึ้นป้าย: รายละเอียดยังไม่ครบ / ร้านครบ / ไม่เช็กร้าน / ส่งตรวจไปแล้ว", async () => {
    const { waitingListing } = await import("@/lib/task-review-flow");
    expect(waitingListing({ status: "in_progress", readiness_done: 7, readiness_total: 8, listing_done: 2, listing_total: 4 })).toBeNull();
    expect(waitingListing({ status: "in_progress", readiness_done: 8, readiness_total: 8, listing_done: 4, listing_total: 4 })).toBeNull();
    expect(waitingListing({ status: "in_progress", readiness_done: 8, readiness_total: 8, listing_done: null, listing_total: null })).toBeNull();
    expect(waitingListing({ status: "need_review", readiness_done: 8, readiness_total: 8, listing_done: 2, listing_total: 4 })).toBeNull();
  });
  it("ข้อความกันส่งตรวจบอกร้านที่ขาด 2 ภาษา", async () => {
    const { listingGateText } = await import("@/lib/task-review-flow");
    const m = listingGateText(["Lazada", "LINE"]);
    expect(m.th).toContain("Lazada, LINE");
    expect(m.en).toContain("Not listed yet: Lazada, LINE");
  });
});

describe("progressStageFor — กำลังทำ → รายละเอียดครบ → ลงร้านครบ (2026-12-16)", () => {
  const base = { status: "in_progress", coreOk: true as boolean | null, listing_done: 0, listing_total: 4, listing_at: "2026-12-16T00:00:00Z" as string | null };
  it("① ครบ ร้านยังไม่ครบ → รายละเอียดครบ", () => expect(progressStageFor(base)).toBe("details_done"));
  it("① ครบ ร้านครบ (ข้าม = ครบ) → ลงร้านครบ", () => expect(progressStageFor({ ...base, listing_done: 4 })).toBe("listing_done"));
  it("ไม่มีร้านให้ลง (เช็กแล้ว) → ลงร้านครบ", () => expect(progressStageFor({ ...base, listing_done: null as unknown as number, listing_total: null as unknown as number })).toBe("listing_done"));
  it("ยังไม่เคยเช็กร้าน → รายละเอียดครบ", () => expect(progressStageFor({ ...base, listing_total: null as unknown as number, listing_at: null })).toBe("details_done"));
  it("ยังไม่เคยเช็กร้าน + อยู่ลงร้านครบแล้ว → ไม่ถอย", () => expect(progressStageFor({ ...base, status: "listing_done", listing_total: null as unknown as number, listing_at: null })).toBeNull());
  it("ข้อ 2: ① ไม่ครบแล้ว → ถอยกลับกำลังทำ", () => {
    expect(progressStageFor({ ...base, status: "details_done", coreOk: false })).toBe("in_progress");
    expect(progressStageFor({ ...base, status: "listing_done", coreOk: null })).toBe("in_progress");
  });
  it("ข้อ 2: ร้านหลุด → ลงร้านครบ ถอยเป็น รายละเอียดครบ", () => expect(progressStageFor({ ...base, status: "listing_done", listing_done: 3 })).toBe("details_done"));
  it("ตรงอยู่แล้ว = ไม่เปลี่ยน", () => expect(progressStageFor({ ...base, status: "details_done" })).toBeNull());
  it("สถานะอื่น (รอคิว/ต้องแก้/รอตรวจ) ไม่แตะ", () => {
    for (const s of ["backlog", "ready", "revision", "need_review", "done"]) expect(progressStageFor({ ...base, status: s, listing_done: 4 })).toBeNull();
  });
  it("ส่งงานได้จากทั้ง 3 สถานะ + ป้ายรอลงสินค้ายังคิดได้", () => {
    for (const s of PROGRESS_STAGES) expect(submitPath(s)).toEqual(["need_review"]);
    expect(isProgressStage("details_done")).toBe(true);
    expect(isProgressStage("need_review")).toBe(false);
  });
});

describe("ไม่ต้องอัปเดต (เฉพาะงานนี้) · ไม่ลงร้านนี้ (ทุกงาน)", () => {
  const at = "2027-01-02T03:04:00Z";
  const drift = { shopee: { checkedAt: "2027-01-01T00:00:00Z", issues: ["images", "description"] }, lazada: { checkedAt: "2027-01-01T00:00:00Z", issues: [] } };
  const f = { parentId: "p", parentCode: "MGN186", listed: { shopee: true, lazada: true, tiktok: true }, skipped: { line_shopping: true }, drift };
  const marks = { waived: { shopee: { by: "Gogo", at }, lazada: { by: "Gogo", at }, tiktok: { by: "Gogo", at }, line_shopping: { by: "Gogo", at } }, notSold: { line_shopping: { by: "Toey", at } } };
  it("กดผ่าน = นับว่าผ่าน ทั้งร้านที่ขาดและที่รอตรวจ · ยังจำผลจริงไว้", () => {
    const before = listingShopItems("edit_color", [...LISTING_SHOPS], [f]);
    expect(before.map((x) => x.state)).toEqual(["missing", "ok", "pending", "skipped"]);
    expect(listingDone(before)).toBe(false);
    const [sh, lz, tt, ln] = listingShopItems("edit_color", [...LISTING_SHOPS], [f], marks);
    expect(sh).toMatchObject({ state: "skipped", detail: "ไม่ต้องอัปเดต", was: "ยังไม่อัปเดตรูป + รายละเอียด", mark: { kind: "waived", by: "Gogo", at } });
    expect(tt.mark?.kind).toBe("waived");
    expect(lz).toMatchObject({ state: "ok" }); expect(lz.mark).toBeUndefined();          // ผ่านเองแล้ว = ไม่ใช่กดผ่าน
    expect(ln).toMatchObject({ detail: "ไม่ลงร้านนี้", mark: { kind: "not_sold", by: "Toey" } });   // ตั้งที่สินค้า ชนะของงาน
    expect(listingDone([sh, lz, tt, ln])).toBe(true);
  });
  it("บอกคนอนุมัติเฉพาะร้านที่กดผ่าน · งานใหม่/เพิ่มสีใช้คำว่า ผ่านเฉพาะงานนี้", () => {
    expect(waivedNote("edit_color", listingShopItems("edit_color", [...LISTING_SHOPS], [f], marks))?.th).toBe("ไม่ต้องอัปเดต: Shopee, TikTok (กดโดย Gogo)");
    expect(waivedNote("edit_color", listingShopItems("edit_color", [...LISTING_SHOPS], [f]))).toBeNull();
    const [x] = listingShopItems("new", ["lazada"], [{ parentId: "p", parentCode: "X", listed: {}, skipped: {} }], { waived: { lazada: { by: null, at } } });
    expect(x.detail).toBe("ผ่านเฉพาะงานนี้");
    expect(waivedNote("new", [x])?.en).toBe("Passed for this task: Lazada");
  });
  it("key ของร้านไม่ชนกับข้อชุด ①", async () => {
    const { READINESS_DEFS } = await import("@/lib/task-readiness");
    expect(READINESS_DEFS.some((d) => SHOP_WAIVE_KEYS.includes(d.key))).toBe(false);
  });
});
