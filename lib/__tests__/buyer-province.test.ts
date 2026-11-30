import { describe, expect, it } from "vitest";
import { THAI_PROVINCES, addressShape, lazadaProvinceOf, postalOf, provinceFromText, provinceInLongText, shopeeProvinceOf, tiktokProvinceOf } from "@/lib/buyer-province";
import { provinceByPostal, searchThaiAddress } from "@/lib/thai-address-search";
import { lazOrderToPlatformOrder } from "@/lib/lazada-orders";
import { ttsOrderToPlatformOrder } from "@/lib/tiktok-shop";

describe("รายชื่อจังหวัด", () => {
  it("มี 77 จังหวัด ไม่ซ้ำ", () => {
    expect(THAI_PROVINCES.length).toBe(77);
    expect(new Set(THAI_PROVINCES.map((p) => p[0])).size).toBe(77);
  });
  it("ชื่อจังหวัดในฐานที่อยู่ไทย (รหัสไปรษณีย์) ตรงกับรายชื่อของเราทุกตัว", () => {
    const ours = new Set(THAI_PROVINCES.map((p) => p[0]));
    const seen = new Set<string>();
    for (const d of "123456789".split("")) for (const a of searchThaiAddress(d, 100_000)) seen.add(a.province);
    expect(seen.size).toBe(77);
    for (const p of seen) expect(ours.has(p), p).toBe(true);
  });
});

describe("provinceFromText", () => {
  it("ชื่อไทย/อังกฤษ/คำนำหน้า/ชื่อเรียก", () => {
    expect(provinceFromText("กรุงเทพมหานคร")).toBe("กรุงเทพมหานคร");
    expect(provinceFromText("กทม.")).toBe("กรุงเทพมหานคร");
    expect(provinceFromText("Bangkok")).toBe("กรุงเทพมหานคร");
    expect(provinceFromText("จ.ชลบุรี")).toBe("ชลบุรี");
    expect(provinceFromText("จังหวัด เชียงใหม่")).toBe("เชียงใหม่");
    expect(provinceFromText("Chonburi")).toBe("ชลบุรี");
    expect(provinceFromText("Chon Buri")).toBe("ชลบุรี");
    expect(provinceFromText("Ayutthaya")).toBe("พระนครศรีอยุธยา");
    expect(provinceFromText("Nakhon Ratchasima Province")).toBe("นครราชสีมา");
  });
  it("ปิดบัง/ไม่ใช่จังหวัด = null", () => {
    expect(provinceFromText("****")).toBeNull();
    expect(provinceFromText("ช***ี")).toBeNull();
    expect(provinceFromText("บางรัก")).toBeNull();
    expect(provinceFromText("")).toBeNull();
    expect(provinceFromText(null)).toBeNull();
  });
});

describe("provinceInLongText", () => {
  it("หาจังหวัดในที่อยู่เต็ม เอาตัวท้าย", () => {
    expect(provinceInLongText("99/1 ถ.สุขุมวิท ต.บ้านสวน อ.เมืองชลบุรี จ.ชลบุรี 20000")).toBe("ชลบุรี");
    expect(provinceInLongText("12 แขวงคลองตัน เขตคลองเตย กรุงเทพมหานคร 10110")).toBe("กรุงเทพมหานคร");
  });
  it("ไม่หลงชื่อถนน/ซอยที่มีชื่อจังหวัดอยู่ข้างใน", () => {
    expect(provinceInLongText("ซอยตากสิน 12 แขวงบุคคโล เขตธนบุรี กรุงเทพมหานคร 10600")).toBe("กรุงเทพมหานคร");
    expect(provinceInLongText("ถนนเลยทะเล 5")).toBeNull();
  });
});

describe("แต่ละร้าน", () => {
  it("Shopee: state ก่อน · ปิดบังแล้วยังได้รหัสไปรษณีย์", () => {
    expect(shopeeProvinceOf({ name: "ก***", phone: "******78", state: "นนทบุรี", city: "บางบัวทอง", zipcode: "11110" })).toEqual({ province: "นนทบุรี", postal: "11110" });
    expect(shopeeProvinceOf({ state: "****", full_address: "****", zipcode: "50200" })).toEqual({ province: null, postal: "50200" });
    expect(shopeeProvinceOf(null)).toEqual({ province: null, postal: null });
  });
  it("Lazada: address3 / city", () => {
    expect(lazadaProvinceOf({ address1: "1/2 ม.3", address3: "Phuket", address4: "Kathu", post_code: "83120" })).toEqual({ province: "ภูเก็ต", postal: "83120" });
    expect(lazadaProvinceOf({ address1: "x", city: "ขอนแก่น/ Khon Kaen", post_code: "40000" }).postal).toBe("40000");
  });
  it("TikTok: district_info ระดับ Province", () => {
    const addr = { postal_code: "10500", district_info: [
      { address_level_name: "Country", address_level: "L0", address_name: "Thailand" },
      { address_level_name: "Province", address_level: "L1", address_name: "Bangkok" },
      { address_level_name: "District", address_level: "L2", address_name: "Bang Rak" },
    ] };
    expect(tiktokProvinceOf(addr)).toEqual({ province: "กรุงเทพมหานคร", postal: "10500" });
  });
  it("รหัสไปรษณีย์ → จังหวัด", () => {
    expect(provinceByPostal("10500")).toBe("กรุงเทพมหานคร");
    expect(provinceByPostal("50200")).toBe("เชียงใหม่");
    expect(provinceByPostal("99999")).toBeNull();
    expect(provinceByPostal("abc")).toBeNull();
    expect(postalOf("****", "ต.ในเมือง 40000")).toBe("40000");
  });
  it("รูปข้อมูล = ชื่อช่องเท่านั้น ไม่มีค่า", () => {
    const shape = addressShape({ name: "สมชาย", phone: "******12", state: "", zipcode: "10110" });
    expect(shape).toEqual(["name", "phone(ปิดบัง)", "state(ว่าง)", "zipcode"]);
    expect(shape.join(" ")).not.toContain("สมชาย");
  });
});

describe("ตัวแปลงออเดอร์เก็บแค่จังหวัด", () => {
  it("Lazada: ใส่ buyer_province เมื่ออ่านออก · ไม่เก็บที่อยู่", () => {
    const m = lazOrderToPlatformOrder({ order_id: 1, order_number: "1", statuses: ["pending"], price: "100.00", created_at: "2026-11-20 10:00:00 +0700", customer_first_name: "ส***", address_shipping: { phone: "0812345678", address1: "บ้านเลขที่ 9", address3: "Rayong", post_code: "21000" } }, []);
    expect(m?.head.buyer_province).toBe("ระยอง");
    expect(JSON.stringify(m)).not.toContain("0812345678");
    expect(JSON.stringify(m)).not.toContain("บ้านเลขที่ 9");
  });
  it("Lazada: อ่านไม่ออก = ไม่มีช่องนี้ (ไม่ทับค่าเดิม)", () => {
    const m = lazOrderToPlatformOrder({ order_id: 2, statuses: ["pending"], price: "1", created_at: "2026-11-20 10:00:00 +0700" }, []);
    expect(m && "buyer_province" in m.head).toBe(false);
  });
  it("TikTok: ใส่ buyer_province จาก district_info", () => {
    const m = ttsOrderToPlatformOrder({ id: "577", status: "AWAITING_SHIPMENT", create_time: 1764000000, payment: { total_amount: "100" }, recipient_address: { name: "a***b", phone_number: "(+66)8****1", full_address: "x", district_info: [{ address_level_name: "Province", address_name: "Chiang Mai" }] }, line_items: [] }, () => "new");
    expect(m?.head.buyer_province).toBe("เชียงใหม่");
    expect(JSON.stringify(m)).not.toContain("8****1");
  });
});
