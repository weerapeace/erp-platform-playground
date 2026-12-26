import { describe, expect, it } from "vitest";
import { applyCurrentNames, partnerDocName, withCurrentCustomerNames } from "@/lib/so-customer-name";

const ID = "b0018bb4-a57a-4ea4-aab1-0eb3e5a287c3";
const names = new Map([[ID, "หจก. ทดสอบ (สำนักงานใหญ่)"]]);
const row = (p: object) => ({ status: "draft", customer_id: ID as string | null, customer_name: "หจก. ทดสอบ", ...p });

describe("ชื่อลูกค้าบนใบขาย", () => {
  it("ใบร่างใช้ชื่อล่าสุดจากทะเบียน", () => {
    expect(applyCurrentNames([row({})], names)[0].customer_name).toBe("หจก. ทดสอบ (สำนักงานใหญ่)");
  });
  it("ใบที่ยืนยัน/ยกเลิกแล้ว คงชื่อตอนออกใบ", () => {
    for (const status of ["confirmed", "shipped", "completed", "cancelled"]) {
      expect(applyCurrentNames([row({ status })], names)[0].customer_name).toBe("หจก. ทดสอบ");
    }
  });
  it("ชื่อที่พิมพ์เอง หรือไม่เจอในทะเบียน ใช้ชื่อเดิม", () => {
    expect(applyCurrentNames([row({ customer_id: null })], names)[0].customer_name).toBe("หจก. ทดสอบ");
    expect(applyCurrentNames([row({})], new Map())[0].customer_name).toBe("หจก. ทดสอบ");
    expect(applyCurrentNames([row({})], new Map([[ID, ""]]))[0].customer_name).toBe("หจก. ทดสอบ");
  });
  it("ลำดับชื่อ: ไทย → อังกฤษ → ชื่อเรียก", () => {
    expect(partnerDocName({ name_th: " ก ", name_en: "A" })).toBe("ก");
    expect(partnerDocName({ name_th: "", name_en: "A" })).toBe("A");
    expect(partnerDocName({ display_name: "B" })).toBe("B");
  });
  it("อ่านทะเบียนครั้งเดียวต่อชุด และไม่อ่านเลยถ้าไม่มีใบร่าง · อ่านไม่ได้ = ชื่อเดิม", async () => {
    let calls = 0;
    const db = (data: unknown) => ({ from: () => ({ select: () => ({ in: async () => { calls++; return { data }; } }) }) }) as never;
    const out = await withCurrentCustomerNames(db([{ id: ID, name_th: "ใหม่" }]), [row({}), row({}), row({ status: "confirmed" })]);
    expect(out.map((r) => r.customer_name)).toEqual(["ใหม่", "ใหม่", "หจก. ทดสอบ"]);
    expect(calls).toBe(1);
    await withCurrentCustomerNames(db([]), [row({ status: "confirmed" })]);
    expect(calls).toBe(1);
    expect((await withCurrentCustomerNames(db(null), [row({})]))[0].customer_name).toBe("หจก. ทดสอบ");
  });
});
