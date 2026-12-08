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

import { computeDebitWarnings, suggestFromAccounts } from "@/lib/payconfirm";

describe("computeDebitWarnings — เตือนล่วงหน้าเงินไม่พอวันตัด (ข้อ 5.5)", () => {
  const accounts = [{ id: "a1", label: "LM · กสิกร xxx-1234" }, { id: "a2", label: "ISG · กรุงเทพ xxx-9999" }];
  it("ไม่มียอดตั้งต้นที่ผูกบัญชี = ไม่เตือน", () => {
    expect(computeDebitWarnings({ accounts, balances: [{ bankAccountId: null, amount: 10, asOf: "2026-12-01" }], debits: [{ accountId: "a1", date: "2026-12-09", amount: 50000, label: "UOB" }], today: "2026-12-08" })).toEqual([]);
  });
  it("หักงวดก่อนหน้าแล้วเหลือไม่พอ = เตือนพร้อมยอดที่ต้องมี/คาดว่าเหลือ", () => {
    const w = computeDebitWarnings({
      accounts, today: "2026-12-08",
      balances: [{ bankAccountId: "a1", amount: 100000, asOf: "2026-12-01" }],
      debits: [{ accountId: "a1", date: "2026-12-05", amount: 59000, label: "งวดก่อน" }, { accountId: "a1", date: "2026-12-09", amount: 64445, label: "UOB" }, { accountId: "a2", date: "2026-12-09", amount: 1, label: "x" }],
    });
    expect(w).toEqual([{ accountId: "a1", accountLabel: "LM · กสิกร xxx-1234", date: "2026-12-09", need: 64445, expected: 41000, label: "UOB" }]);
  });
  it("เงินพอ / งวดเกินช่วงที่ดู = ไม่เตือน", () => {
    expect(computeDebitWarnings({ accounts, today: "2026-12-08", balances: [{ bankAccountId: "a1", amount: 100000, asOf: "2026-12-01" }],
      debits: [{ accountId: "a1", date: "2026-12-09", amount: 5000, label: "A" }, { accountId: "a1", date: "2027-03-01", amount: 999999, label: "B" }] })).toEqual([]);
  });
});

describe("suggestFromAccounts — เสนอบัญชีต้นทางจากสมาชิกกลุ่ม", () => {
  const m = { id: "m1", name: "นิด", role: "บัญชี", user_email: "Nid@x.com", note: "", sort_order: 0, is_active: true, account_ids: ["a1", "a9"] };
  it("ผู้ส่งตรงอีเมลสมาชิก → บัญชีที่ยังใช้งาน", () => {
    expect(suggestFromAccounts("nid@x.com", [m], ["a1"])).toEqual({ member: m, accountIds: ["a1"] });
  });
  it("ไม่รู้ผู้ส่ง / สมาชิกถูกลบ → ไม่เสนอ", () => {
    expect(suggestFromAccounts(null, [m], ["a1"]).accountIds).toEqual([]);
    expect(suggestFromAccounts("nid@x.com", [{ ...m, is_active: false }], ["a1"]).member).toBeNull();
  });
});
