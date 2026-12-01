import { describe, expect, it } from "vitest";
import { parseInvoiceFields } from "@/lib/parse-invoice";

describe("parseInvoiceFields — ยอดเงิน", () => {
  it("บิล Cloudflare: ไม่เอา 'First 1,000 included' / 'per 1,000,000' มาเป็นยอด (เคยอ่านเป็น $1,000)", () => {
    const text = "Invoice number IN 78434499 Date of issue September 8, 2026 Date due September 8, 2026 "
      + "Bill to Someone Bangkok 10160 Thailand $5.00 USD due September 8, 2026 Pay online "
      + "Description Qty Unit price Amount Dynamic Workers  First 1,000 are included) Aug 8 Sep 7, 2026 0 $0.00 "
      + "First 1,000 0 $0.00 $0.00 Flat fee for first 1,000 0 $0.00 Stream Basic Minutes of Video Viewed (in thousands) "
      + "Aug 8 Sep 7, 2026 0 $1.00 per 1,000 $0.00 Workers CPU ms (first 30M are included) 0 $0.02 per 1,000,000 $0.00 "
      + "Container Memory First 90,000 0 $0.00 Durable Objects $12.50 per 1,000,000 $0.00";
    const r = parseInvoiceFields(text);
    expect(r.amount).toBe(5);
    expect(r.currency).toBe("USD");
    expect(r.dateISO).toBe("2026-09-08");
  });

  it("ใบเสร็จแบบ Stripe '$20.00 paid on …' เอายอดที่จ่าย", () => {
    const r = parseInvoiceFields("Receipt from OpenAI $20.00 Paid November 7, 2026 Receipt number 1234-5678 ChatGPT Plus Qty 1 $20.00 Amount paid $20.00");
    expect(r.amount).toBe(20);
    expect(r.currency).toBe("USD");
  });

  it("มีทั้งยอดย่อยและยอดรวม → เอายอดรวม (มากกว่า)", () => {
    const r = parseInvoiceFields("Invoice date 2026-10-01 Subtotal 1,000.00 VAT 7% 70.00 Total 1,070.00 THB");
    expect(r.amount).toBe(1070);
    expect(r.currency).toBe("THB");
  });

  it("ใบเสร็จไทย 'ยอดรวม 1,069.00 บาท'", () => {
    const r = parseInvoiceFields("ใบกำกับภาษี วันที่ 5 ต.ค. 2569 รายการ Creative Cloud 999.07 ภาษีมูลค่าเพิ่ม 69.93 ยอดรวม 1,069.00 บาท");
    expect(r.amount).toBe(1069);
    expect(r.currency).toBe("THB");
    expect(r.dateISO).toBe("2026-10-05");
  });

  it("ตัวเลขมีคอมมาที่เป็นจำนวน (ไม่มีสกุลเงิน) ไม่ชนะยอดที่มี $", () => {
    const r = parseInvoiceFields("Usage 12,500 requests Amount 1,000,000 included Total $25.00");
    expect(r.amount).toBe(25);
  });

  it("ไม่มีตัวเลขเงินเลย → null", () => {
    expect(parseInvoiceFields("Thank you for your order").amount).toBeNull();
  });
});
