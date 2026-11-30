import { describe, expect, it } from "vitest";
import {
  ARRANGE_DONE_PS, ARRANGE_NEED_PS, arrangeBlockReason, arrangeDateLabel, arrangeFailureText, arrangedNotShipped, awaitingArrange, bkkDateOf,
  canArrangeNow, defaultAddressId, defaultChoice, groupKeyOf, labelPrintUrl, mergeDates, pickSlot, type ArrangeGroup,
} from "@/lib/ship-arrange";
import { shopeeShipOrderBody, shopeeShipParamsOf } from "@/lib/shopee";
import { shopeeShipBodyFor } from "@/app/api/shopee/ship-arrange";
import { labelNoteOf, labelNoteText } from "@/lib/shipping-label";

// 2026-12-01 09:00 เวลาไทย = 02:00 UTC
const NOW = Date.UTC(2026, 11, 1, 2, 0, 0);
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);

describe("ใครกดพร้อมส่งได้", () => {
  it("Shopee รอนัดส่ง = กดได้", () => {
    const r = { id: "1", source: "shopee_api", status: "new", platform_status: "READY_TO_SHIP" };
    expect(arrangeBlockReason(r)).toBeNull();
    expect(awaitingArrange(r)).toBe(true);
    expect(canArrangeNow(r)).toBe(true);
  });
  it("ออเดอร์จากเมล ห้ามเด็ดขาด", () => {
    expect(arrangeBlockReason({ id: "1", source: "email", status: "new", platform_status: null })).toMatch(/จากเมล/);
    expect(awaitingArrange({ id: "1", source: "email", status: "new", platform_status: "READY_TO_SHIP" })).toBe(false);
  });
  it("นัดแล้ว / ยกเลิก / ยังไม่จ่าย / ส่งแล้ว", () => {
    expect(arrangeBlockReason({ id: "1", source: "shopee_api", status: "packed", platform_status: "PROCESSED" })).toMatch(/นัดส่งแล้ว/);
    expect(arrangeBlockReason({ id: "1", source: "shopee_api", status: "cancelled", platform_status: "READY_TO_SHIP" })).toMatch(/ยกเลิก/);
    expect(arrangeBlockReason({ id: "1", source: "shopee_api", status: "new", platform_status: "UNPAID" })).toMatch(/ยังไม่ชำระ/);
    expect(arrangeBlockReason({ id: "1", source: "shopee_api", status: "shipped", platform_status: "SHIPPED" })).toMatch(/นัดส่งไม่ได้แล้ว/);
    expect(arrangedNotShipped({ id: "1", source: "shopee_api", status: "packed", platform_status: "PROCESSED" })).toBe(true);
  });
  it("Lazada เปิดแล้ว (แพ็ก/แพ็กแล้ว = รอนัดส่ง)", () => {
    const t = { id: "1", source: "lazada_api", status: "new", platform_status: "packed" };
    expect(arrangeBlockReason(t)).toBeNull();
    expect(awaitingArrange(t)).toBe(true);
    expect(canArrangeNow(t)).toBe(true);
    expect(awaitingArrange({ id: "1", source: "lazada_api", status: "new", platform_status: "pending" })).toBe(true);
  });
  it("ช่องทางของเราเอง → ใช้ปุ่มจัดส่ง", () => {
    expect(arrangeBlockReason({ id: "1", source: "manual", status: "new", platform_status: null })).toMatch(/จัดส่ง/);
  });
  it("โหมดทดลองทำตัวเหมือน Shopee", () => {
    expect(arrangeBlockReason({ id: "demo-1", source: "demo", status: "new", platform_status: "READY_TO_SHIP" })).toBeNull();
    expect(arrangeBlockReason({ id: "demo-2", source: "demo", status: "new", platform_status: null })).not.toBeNull();
  });
  it("สถานะในตัวกรองแท็บ", () => {
    expect(ARRANGE_NEED_PS).toEqual(expect.arrayContaining(["READY_TO_SHIP", "AWAITING_SHIPMENT", "pending", "packed"]));
    expect(ARRANGE_DONE_PS).toEqual(expect.arrayContaining(["PROCESSED", "RETRY_SHIP", "AWAITING_COLLECTION", "ready_to_ship"]));
  });
});

describe("วัน/รอบรับ (เวลาไทย)", () => {
  it("แปลงวันที่ตามเวลาไทย (23:30 UTC = วันถัดไปในไทย)", () => {
    expect(bkkDateOf(sec("2026-12-01T23:30:00Z"))).toBe("2026-12-02");
    expect(bkkDateOf(sec("2026-12-01T10:00:00Z"))).toBe("2026-12-01");
  });
  it("ป้ายวัน", () => {
    expect(arrangeDateLabel("2026-12-01", NOW)).toBe("วันนี้");
    expect(arrangeDateLabel("2026-12-02", NOW)).toBe("พรุ่งนี้");
    expect(arrangeDateLabel("2026-12-04", NOW)).toBe("ศ. 4 ธ.ค.");
  });
  const slots = [
    { id: "b", date: sec("2026-12-02T03:00:00Z"), recommended: false },
    { id: "a", date: sec("2026-12-01T03:00:00Z"), recommended: false },
    { id: "c", date: sec("2026-12-02T07:00:00Z"), recommended: true },
  ];
  it("เลือกรอบ: วันที่ขอ (แนะนำก่อน) → แนะนำ → เร็วสุด", () => {
    expect(pickSlot(slots, "2026-12-02")?.id).toBe("c");
    expect(pickSlot(slots, "2026-12-01")?.id).toBe("a");
    expect(pickSlot(slots, "")?.id).toBe("c");
    expect(pickSlot(slots.map((s) => ({ ...s, recommended: false })), null)?.id).toBe("a");
    expect(pickSlot([], "2026-12-01")).toBeNull();
  });
  it("รวมวันจากหลายออเดอร์", () => {
    expect(mergeDates([slots, [{ id: "x", date: sec("2026-12-03T03:00:00Z"), recommended: false }]], NOW)).toEqual([
      { date: "2026-12-01", label: "วันนี้", recommended: false },
      { date: "2026-12-02", label: "พรุ่งนี้", recommended: true },
      { date: "2026-12-03", label: "พฤ. 3 ธ.ค.", recommended: false },
    ]);
  });
});

describe("ค่าเริ่มของป๊อป (จำต่อร้าน)", () => {
  const addrs = [{ id: "9", text: "หน้าร้าน", flags: [] }, { id: "5", text: "โกดัง", flags: ["pickup_address"] }];
  const g: ArrangeGroup = { key: "shopee_api|b|p", source: "shopee_api", name: "Shopee", shop: null, order_ids: ["1"], error: null,
    methods: { pickup: { addresses: addrs, dates: [] }, dropoff: { branches: [{ id: "77", text: "สาขา" }] } } };
  it("ที่อยู่: จำไว้ → ป้าย pickup_address → อันแรก", () => {
    expect(defaultAddressId(addrs)).toBe("5");
    expect(defaultAddressId(addrs, "9")).toBe("9");
    expect(defaultAddressId(addrs, "gone")).toBe("5");
  });
  it("วิธีส่ง: จำไว้ → นัดรับ", () => {
    expect(defaultChoice(g)).toEqual({ method: "pickup", address_id: "5", date: "" });
    expect(defaultChoice(g, { method: "dropoff" })).toEqual({ method: "dropoff", branch_id: "77" });
    expect(defaultChoice({ ...g, methods: { pickup: null, dropoff: null } })).toBeNull();
    expect(defaultChoice({ ...g, methods: { ...g.methods, pickup: null } }, { method: "pickup" })?.method).toBe("dropoff");
  });
  it("กลุ่มร้าน + ลิงก์หน้าพิมพ์", () => {
    expect(groupKeyOf({ source: "shopee_api", brand_id: "b", platform_id: "p" })).toBe("shopee_api|b|p");
    expect(labelPrintUrl(["a", "b"])).toBe("/print/platform-orders?kind=label&ids=a%2Cb");
  });
});

describe("ข้อความผิดพลาดภาษาคน", () => {
  it("แปล error ของ Shopee", () => {
    expect(arrangeFailureText("logistics.error_param", "The order is being allocated, please wait until the allocate is completed.")).toMatch(/กำลังจัดขนส่ง/);
    expect(arrangeFailureText("logistics.error_cutoff_time", "Pickup time is not invalid.")).toMatch(/รอบรับ/);
    expect(arrangeFailureText("logistics.error_param", "Logistic status is not supported.")).toMatch(/นัดส่งไม่ได้แล้ว/);
    expect(arrangeFailureText("no_method")).toMatch(/เปลี่ยนวิธี/);
    expect(arrangeFailureText("weird", "อะไรสักอย่าง")).toBe("อะไรสักอย่าง");
  });
});

describe("Shopee: อ่านตัวเลือก + สร้างคำขอนัดส่ง", () => {
  const resp = {
    error: "", response: {
      info_needed: { dropoff: [], pickup: ["address_id", "pickup_time_id"] },
      dropoff: null,
      pickup: { address_list: [
        { address_id: 123, region: "TH", state: "สมุทรปราการ", city: "บางพลี", district: "", town: "", address: "99/9 ถ.ตัวอย่าง", zipcode: "10540", address_flag: ["default_address", "pickup_address"],
          time_slot_list: [{ date: sec("2026-12-01T03:00:00Z"), time_text: "", pickup_time_id: "t1", flags: [] }, { date: sec("2026-12-02T03:00:00Z"), time_text: "09:00-12:00", pickup_time_id: "t2", flags: ["recommended"] }] },
        { address_id: 234, address: "หน้าร้าน", address_flag: [], time_slot_list: null },
      ] },
    },
  };
  const p = shopeeShipParamsOf(resp);
  it("อ่านวิธีส่ง/ที่อยู่/รอบ", () => {
    expect(p.needs).toEqual({ pickup: ["address_id", "pickup_time_id"], dropoff: [], non_integrated: null });
    expect(p.pickup[0]).toMatchObject({ id: "123", text: "99/9 ถ.ตัวอย่าง บางพลี สมุทรปราการ 10540", flags: ["default_address", "pickup_address"] });
    expect(p.pickup[0].slots[1]).toEqual({ id: "t2", date: sec("2026-12-02T03:00:00Z"), text: "09:00-12:00", recommended: true });
    expect(p.pickup[1].slots).toEqual([]);
    expect(shopeeShipParamsOf({ response: { info_needed: {} } }).needs).toEqual({ pickup: null, dropoff: null, non_integrated: null });
  });
  it("นัดรับ: ใช้ที่อยู่ที่เลือก + รอบในวันที่เลือก", () => {
    const plan = shopeeShipBodyFor({ sn: "SN1", package_no: null }, p, { method: "pickup", address_id: "123", date: "2026-12-01" });
    expect(plan).toEqual({ body: { order_sn: "SN1", package_number: null, pickup: { address_id: 123, pickup_time_id: "t1" } }, slotText: null });
    const rec = shopeeShipBodyFor({ sn: "SN1", package_no: "PKG" }, p, { method: "pickup", date: "" });
    expect("body" in rec && rec.body.pickup).toEqual({ address_id: 123, pickup_time_id: "t2" });
    expect("body" in rec && shopeeShipOrderBody(rec.body)).toEqual({ order_sn: "SN1", package_number: "PKG", pickup: { address_id: 123, pickup_time_id: "t2" } });
  });
  it("ไปส่งเองได้แม้ไม่มีสาขา (dropoff ว่าง) · ช่องที่ต้องกรอกเอง = ทำไม่ได้", () => {
    const d = shopeeShipBodyFor({ sn: "SN1", package_no: null }, p, { method: "dropoff" });
    expect("body" in d && shopeeShipOrderBody(d.body)).toEqual({ order_sn: "SN1", dropoff: {} });
    expect(shopeeShipBodyFor({ sn: "SN1", package_no: null }, { ...p, needs: { ...p.needs, dropoff: null } }, { method: "dropoff" })).toEqual({ fail: "no_method" });
    expect(shopeeShipBodyFor({ sn: "SN1", package_no: null }, { ...p, needs: { ...p.needs, pickup: ["address_id", "tracking_number"] } }, { method: "pickup" })).toEqual({ fail: "needs_input" });
    expect(shopeeShipBodyFor({ sn: "SN1", package_no: null }, { ...p, needs: { ...p.needs, dropoff: ["branch_id"] }, dropoff: [] }, { method: "dropoff" })).toEqual({ fail: "no_branch" });
  });
});

describe("หน้าโน้ตต่อท้ายใบปะหน้า", () => {
  it("ใส่เฉพาะใบหลายชิ้น / มีข้อความลูกค้า", () => {
    expect(labelNoteOf("A1", [{ sku: "BT01", name: "เข็มขัด", qty: 1 }], null)).toBeNull();
    expect(labelNoteOf("A1", [{ sku: "BT01", name: "เข็มขัด", qty: 1 }], "  ")).toBeNull();
    expect(labelNoteOf("A1", [{ sku: "BT01", name: "เข็มขัด", qty: 2 }], null)?.qty).toBe(2);
    expect(labelNoteOf("A1", [{ sku: "BT01", name: null, qty: 1 }], "ห่อของขวัญ")?.message).toBe("ห่อของขวัญ");
  });
  it("ข้อความในหน้าโน้ต", () => {
    const n = labelNoteOf("A1", [{ sku: "BT01", name: "เข็มขัด", qty: 1 }, { sku: "BCN32", name: null, qty: 2 }], "ขอการ์ด")!;
    expect(labelNoteText(n)).toEqual({ title: "ออเดอร์ A1 · 3 ชิ้น", lines: ["BT01  ×1  เข็มขัด", "BCN32  ×2"], message: "ขอการ์ด" });
  });
});

describe("TikTok: รอบรับ + คำขอนัดส่ง", () => {
  it("อ่านรอบรับ (TikTok สะกด avaliable)", async () => {
    const { ttsHandoverOf } = await import("@/lib/tiktok-shop");
    expect(ttsHandoverOf({ can_pickup: true, can_drop_off: false, drop_off_point_url: "", pickup_slots: [{ start_time: 100, end_time: 200, avaliable: true }, { start_time: 300, end_time: 400, avaliable: false }] }))
      .toEqual({ canPickup: true, canDropOff: false, dropOffUrl: null, slots: [{ start: 100, end: 200, available: true }, { start: 300, end: 400, available: false }] });
  });
  it("ไปส่งเอง / นัดรับไม่รู้รอบ / นัดรับเลือกวัน", async () => {
    const { tiktokShipBodyFor } = await import("@/app/api/tiktok-shop/ship-arrange");
    expect(tiktokShipBodyFor({ method: "dropoff" }, null)).toEqual({ body: { handover_method: "DROP_OFF" }, slot: null });
    expect(tiktokShipBodyFor({ method: "pickup", date: "" }, null)).toEqual({ body: { handover_method: "PICKUP" }, slot: null });
    const h = { canPickup: true, canDropOff: true, dropOffUrl: null, slots: [
      { start: sec("2026-12-01T03:00:00Z"), end: sec("2026-12-01T06:00:00Z"), available: true },
      { start: sec("2026-12-02T03:00:00Z"), end: sec("2026-12-02T06:00:00Z"), available: true },
      { start: sec("2026-12-03T03:00:00Z"), end: sec("2026-12-03T06:00:00Z"), available: false },
    ] };
    const r = tiktokShipBodyFor({ method: "pickup", date: "2026-12-02" }, h);
    expect(r.body).toEqual({ handover_method: "PICKUP", pickup_slot: { start_time: sec("2026-12-02T03:00:00Z"), end_time: sec("2026-12-02T06:00:00Z") } });
    expect(r.slot).toMatch(/10:00–13:00/);
    // วันที่รอบเต็ม (ไม่ว่าง) → ใช้รอบแรกที่ว่าง
    expect(tiktokShipBodyFor({ method: "pickup", date: "2026-12-03" }, h).body.pickup_slot?.start_time).toBe(sec("2026-12-01T03:00:00Z"));
  });
  it("TikTok เปิดแล้ว + แปล error", () => {
    expect(canArrangeNow({ id: "1", source: "tiktok_api", status: "new", platform_status: "AWAITING_SHIPMENT" })).toBe(true);
    expect(arrangeFailureText("11006021", "Package has been shipped")).toMatch(/ส่งไปแล้ว/);
    expect(arrangeFailureText("11021010", "invalid postal code")).toMatch(/ที่อยู่ลูกค้า/);
    expect(arrangeFailureText("105005", "access scope")).toMatch(/สิทธิ์จัดส่ง/);
    expect(arrangeBlockReason({ id: "1", source: "lazada_api", status: "new", platform_status: "pending" })).toBeNull();
    expect(arrangeBlockReason({ id: "1", source: "lazada_api", status: "packed", platform_status: "ready_to_ship" })).toMatch(/นัดส่งแล้ว/);
  });
});

describe("Lazada: แพ็ก → พร้อมส่ง", () => {
  it("วางแผนจากรายการสด", async () => {
    const { lazadaArrangePlan } = await import("@/app/api/lazada/ship-arrange");
    expect(lazadaArrangePlan([{ order_item_id: 1, status: "pending" }, { order_item_id: 2, status: "canceled" }])).toEqual({ step: "pack", itemIds: ["1"] });
    expect(lazadaArrangePlan([{ order_item_id: 1, status: "packed", package_id: "FP1" }, { order_item_id: 2, status: "packed", package_id: "FP1" }])).toEqual({ step: "rts", packageIds: ["FP1"] });
    expect(lazadaArrangePlan([{ order_item_id: 1, status: "canceled" }])).toMatchObject({ step: "none" });
    expect(lazadaArrangePlan([{ order_item_id: 1, status: "ready_to_ship", package_id: "FP1" }])).toMatchObject({ step: "none" });
  });
  it("อ่านผลแพ็ก/พร้อมส่ง (code 0 ระดับบน แต่รายชิ้นพลาดได้)", async () => {
    const { lazPackResultOf, lazRtsResultOf, lazPackReq } = await import("@/lib/lazada");
    const ok = lazPackResultOf({ code: "0", result: { success: "true", data: { pack_order_list: [{ order_id: "9", order_item_list: [{ order_item_id: "1", item_err_code: "0", msg: "success", package_id: "FP1", tracking_number: "TH1", shipment_provider: "Flash Express" }] }] } } });
    expect(ok).toMatchObject({ ok: true, error: null, items: [{ package_id: "FP1", tracking: "TH1", provider: "Flash Express" }] });
    const bad = lazPackResultOf({ code: "0", result: { success: "true", data: { pack_order_list: [{ order_item_list: [{ order_item_id: "1", item_err_code: "700026", msg: "item current status not allow to pack" }] }] } } });
    expect(bad).toMatchObject({ ok: false, error: "item current status not allow to pack" });
    expect(lazPackResultOf({ result: { success: "false", error_msg: "order not found" } })).toMatchObject({ ok: false, error: "order not found" });
    expect(lazRtsResultOf({ result: { success: "true", data: { packages: [{ package_id: "FP1", item_err_code: "0" }] } } })).toEqual({ ok: true, error: null });
    expect(lazRtsResultOf({ result: { success: "true", data: { packages: [{ package_id: "FP1", item_err_code: "600002", msg: "package already cancelled" }] } } }).ok).toBe(false);
    expect(JSON.parse(lazPackReq("9", ["1", "2"]))).toEqual({ pack_order_list: [{ order_item_list: ["1", "2"], order_id: "9" }], delivery_type: "dropship", shipping_allocate_type: "TFS" });
  });
  it("แปล error Lazada", () => {
    expect(arrangeFailureText("700026", "item current status not allow to pack")).toMatch(/นัดส่งไม่ได้แล้ว/);
    expect(arrangeFailureText("1003", "E1003_3PL_ALLOCATION_FAIL")).toMatch(/หาขนส่ง/);
  });
});
