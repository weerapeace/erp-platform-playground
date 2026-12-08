import { describe, it, expect } from "vitest";
import { matchSlip, namesMatch, parseSlipDatetime, slipFingerprint, parseManualTarget, parseSlipAiText, guessFromAccount, tabOfStatus, bankAccountLabel } from "@/lib/payconfirm";
import type { CashflowEvent } from "@/lib/cashflow";

const ev = (id: string, source: CashflowEvent["source"], party: string, amount: number, extra: Partial<CashflowEvent> = {}): CashflowEvent => ({
  id, source, party, amount, date: "2026-12-10", direction: "out", certainty: "actual", ref: id.toUpperCase(), dateConfident: true, ...extra,
});

const slip = (amount: number | null, toName: string) => ({ amount, toName, toAccount: "", paidAt: null, refNo: "" });

describe("matchSlip — กติกาข้อ 5.1", () => {
  it("ตรงชัด: ยอดตรง + ชื่อตรง + ใบเดียว → auto", () => {
    const r = matchSlip(slip(18450, "บจก. ผ้าสยาม เท็กซ์"), [ev("po:1", "purchase_order", "ผ้าสยาม", 18450), ev("po:2", "purchase_order", "ร้านอื่น", 9000)]);
    expect(r.decision).toBe("auto");
    expect(r.suggested?.targetId).toBe("po:1");
  });
  it("ยอดเท่ากันสองใบ ชื่อตรงทั้งคู่ → ถาม ไม่เลือกให้", () => {
    const r = matchSlip(slip(18450, "ผ้าสยาม"), [ev("po:1", "purchase_order", "ผ้าสยาม", 18450), ev("po:2", "purchase_order", "ผ้าสยาม", 18450)]);
    expect(r.decision).toBe("ask");
    expect(r.suggested).toBeNull();
  });
  it("ยอดเท่ากันสองใบ ชื่อตรงใบเดียว → ถาม แต่เลือกให้", () => {
    const r = matchSlip(slip(5000, "ผ้าสยาม"), [ev("po:1", "purchase_order", "ผ้าสยาม", 5000), ev("card:1", "card", "KBank", 5000)]);
    expect(r.decision).toBe("ask");
    expect(r.suggested?.targetId).toBe("po:1");
  });
  it("ยอดตรงแต่ชื่อไม่ตรง → ถาม", () => {
    expect(matchSlip(slip(5000, "นายสมชาย"), [ev("po:1", "purchase_order", "ผ้าสยาม", 5000)]).decision).toBe("ask");
  });
  it("เงินเดือนตรงชัดก็ต้องถาม (ไม่ตัดเอง)", () => {
    const r = matchSlip(slip(120000, "เงินเดือน"), [ev("pay:1", "payroll", "เงินเดือน (สิ้นเดือน)", 120000)]);
    expect(r.decision).toBe("ask");
  });
  it("ไม่นับประมาณการเงินเดือน / เงินเข้า / แหล่งนอกทะเบียน", () => {
    const r = matchSlip(slip(1000, "x"), [
      ev("pay-est:2026-12:end:none", "payroll", "เงินเดือน", 1000),
      ev("so:1", "sales_order", "ลูกค้า", 1000, { direction: "in" }),
      ev("china:1", "china", "ร้านจีน", 1000),
    ]);
    expect(r.decision).toBe("not_found");
  });
  it("อ่านยอดไม่ได้ → หาคู่ไม่เจอ", () => {
    expect(matchSlip(slip(null, "ผ้าสยาม"), [ev("po:1", "purchase_order", "ผ้าสยาม", 1)]).decision).toBe("not_found");
  });
});

describe("namesMatch", () => {
  it("ชื่อย่อ/คำนำหน้า", () => {
    expect(namesMatch("MR SOMCHAI JAIDEE", "Somchai Jaidee")).toBe(true);
    expect(namesMatch("บริษัท หลุยส์ มอนตินี่ จำกัด", "หลุยส์ มอนตินี่")).toBe(true);
    expect(namesMatch("นาย ก", "ผ้าสยาม")).toBe(false);
  });
});

describe("parseSlipDatetime", () => {
  it("ไทยย่อ ปี 2 หลัก", () => expect(parseSlipDatetime("8 ธ.ค. 69 14:32")).toBe("2026-12-08T14:32:00+07:00"));
  it("dd/mm/พ.ศ.", () => expect(parseSlipDatetime("08/12/2569 09:05")).toBe("2026-12-08T09:05:00+07:00"));
  it("ISO", () => expect(parseSlipDatetime("2026-12-08 10:00")).toBe("2026-12-08T10:00:00+07:00"));
  it("อ่านไม่ได้", () => expect(parseSlipDatetime("ไม่มี")).toBeNull());
});

describe("ตัวช่วยอื่น", () => {
  it("fingerprint", () => {
    expect(slipFingerprint({ amount: 100, paidAt: "2026-12-08T14:32:00+07:00", refNo: "ab 12" })).toBe("100.00|2026-12-08T14:32|AB12");
    expect(slipFingerprint({ amount: 100, paidAt: null, refNo: "" })).toBeNull();
  });
  it("manual target", () => {
    expect(parseManualTarget("manual:11111111-2222-3333-4444-555555555555:2026-12")).toEqual({ itemId: "11111111-2222-3333-4444-555555555555", period: "2026-12" });
    expect(parseManualTarget("po:1")).toBeNull();
  });
  it("parseSlipAiText", () => {
    const r = parseSlipAiText('ok {"amount":"1,250.50","name":"ผ้าสยาม","datetime":"8 ธ.ค. 69 14:32","ref":"X1","from_account":"xxx-x-x1234-x"}');
    expect(r.amount).toBe(1250.5);
    expect(r.paidAt).toBe("2026-12-08T14:32:00+07:00");
    expect(guessFromAccount(r.fromAccount, [{ id: "a", account_no: "123-4-51234-0" }, { id: "b", account_no: "999" }])).toBe(null);
    expect(guessFromAccount("xxx1234", [{ id: "a", account_no: "123-4-51234" }])).toBe("a");
  });
  it("แท็บ + ป้ายบัญชี", () => {
    expect(tabOfStatus("failed")).toBe("waiting");
    expect(tabOfStatus("hidden")).toBeNull();
    expect(bankAccountLabel({ account_no: "123-4-51234", bank_name: "ธนาคารกสิกรไทย (Kasikornbank)", company_code: "LM" })).toBe("LM · กสิกรไทย xxx-1234");
  });
});
