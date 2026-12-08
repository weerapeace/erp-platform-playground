import { describe, expect, it } from "vitest";
import { cleanMailSettings, mailRange, mailQuery, bkkMidnightEpoch, bankOfSender, parseBankMail, mailLines, mailAiDirection, DEFAULT_MAIL_BANKS } from "../payconfirm-mail";

describe("PayConfirm เมล — ค่าตั้ง", () => {
  it("ค่าว่าง = ค่าเริ่มต้น (ปิดดึงอัตโนมัติ)", () => {
    const s = cleanMailSettings(null);
    expect(s.autoPull).toBe(false);
    expect(s.boxes).toEqual([]);
    expect(s.banks.map((b) => b.key)).toEqual(["kbank", "bbl"]);
  });
  it("กรองกล่อง/ผู้ส่งที่ไม่ใช่อีเมล + ตัดซ้ำ + ตัวเล็ก", () => {
    const s = cleanMailSettings({ boxes: ["A@x.com", "a@x.com", "junk"], banks: [{ key: "kbank", label: "กสิกร", from: ["KasikornBank.com", "bad value", "kplus@kasikornbank.com"] }], autoPull: true });
    expect(s.boxes).toEqual(["a@x.com"]);
    expect(s.banks[0].from).toEqual(["kasikornbank.com", "kplus@kasikornbank.com"]);
    expect(s.autoPull).toBe(true);
  });
});

describe("PayConfirm เมล — ช่วงเวลา", () => {
  const today = "2026-12-08";
  it("วันนี้ / 7 / 30 วัน", () => {
    expect(mailRange("today", today)).toEqual({ from: today, to: today });
    expect(mailRange("7d", today)).toEqual({ from: "2026-12-02", to: today });
    expect(mailRange("30d", today)).toEqual({ from: "2026-11-09", to: today });
  });
  it("เลือกเดือน: ทั้งเดือน · เดือนนี้ไม่เกินวันนี้", () => {
    expect(mailRange("month", today, { month: "2026-11" })).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(mailRange("month", today, { month: "2026-12" })).toEqual({ from: "2026-12-01", to: today });
    expect(mailRange("month", today, {})).toHaveProperty("error");
  });
  it("กำหนดเอง: ตรวจลำดับวัน + ไม่เกิน 3 เดือน", () => {
    expect(mailRange("custom", today, { from: "2026-12-05", to: "2026-12-01" })).toHaveProperty("error");
    expect(mailRange("custom", today, { from: "2026-01-01", to: "2026-12-01" })).toHaveProperty("error");
    expect(mailRange("custom", today, { from: "2026-12-01", to: "2026-12-05" })).toEqual({ from: "2026-12-01", to: "2026-12-05" });
  });
  it("คำค้น Gmail ใช้เที่ยงคืนเวลาไทย + รวมวันสุดท้าย", () => {
    const q = mailQuery(DEFAULT_MAIL_BANKS, { from: "2026-12-01", to: "2026-12-01" });
    expect(q).toBe(`from:(kasikornbank.com OR bangkokbank.com) after:${bkkMidnightEpoch("2026-12-01")} before:${bkkMidnightEpoch("2026-12-02")}`);
    expect(new Date(bkkMidnightEpoch("2026-12-01") * 1000).toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(mailQuery([{ key: "x", label: "x", from: [] }], { from: "2026-12-01", to: "2026-12-01" })).toBe("");
  });
  it("รู้ธนาคารจากผู้ส่ง", () => {
    expect(bankOfSender("K PLUS <KPLUS@kasikornbank.com>", DEFAULT_MAIL_BANKS)?.label).toBe("กสิกร");
    expect(bankOfSender("someone@gmail.com", DEFAULT_MAIL_BANKS)).toBeNull();
  });
});

describe("PayConfirm เมล — อ่านเมล (ตัวอ่านธรรมดา)", () => {
  it("เมลโอนเงินแบบป้าย : ค่า", () => {
    const r = parseBankMail({
      subject: "ผลการโอนเงิน",
      text: "เรียน ลูกค้า\nวันที่ทำรายการ: 08/12/2026 10:42\nจากบัญชี: xxx-x-x1234-x\nไปยัง: บจก. ผ้าไทย\nเลขที่บัญชีผู้รับ: xxx-x-x5678-x\nจำนวนเงิน (บาท): 12,500.00\nเลขที่อ้างอิง: 2026120810420001",
    });
    expect(r.direction).toBe("out");
    expect(r.amount).toBe(12500);
    expect(r.toName).toBe("บจก. ผ้าไทย");
    expect(r.toAccount).toBe("xxxxx5678x");
    expect(r.fromAccount).toBe("xxxxx1234x");
    expect(r.refNo).toBe("2026120810420001");
    expect(r.paidAt).toBe("2026-12-08T10:42:00+07:00");
  });
  it("เมลอังกฤษ + ค่าอยู่บรรทัดถัดไป (ตาราง HTML)", () => {
    const html = "<table><tr><td>Transfer to</td></tr><tr><td>Beneficiary Name</td><td>ACME CO., LTD.</td></tr><tr><td>Amount</td><td>THB 8,320.50</td></tr><tr><td>Reference No.</td><td>REF12345</td></tr></table>";
    const r = parseBankMail({ subject: "Fund Transfer Successful", text: "", html });
    expect(r.direction).toBe("out");
    expect(r.amount).toBe(8320.5);
    expect(r.toName).toBe("ACME CO., LTD.");
    expect(r.refNo).toBe("REF12345");
  });
  it("เมลเงินเข้า → direction in", () => {
    const r = parseBankMail({ subject: "แจ้งเงินเข้าบัญชี", text: "มีเงินเข้าบัญชี จำนวน 3,000.00 บาท" });
    expect(r.direction).toBe("in");
    expect(r.amount).toBe(3000);
  });
  it("ไม่มียอด → amount null (ให้ AI อ่านต่อ)", () => {
    const r = parseBankMail({ subject: "ข่าวสารจากธนาคาร", text: "โปรโมชั่นพิเศษสำหรับคุณ" });
    expect(r.amount).toBeNull();
  });
  it("ตัด tag HTML เป็นบรรทัด", () => {
    expect(mailLines("", "<p>A&nbsp;B</p><br><div>C</div>")).toEqual(["A B", "C"]);
  });
  it("ทิศทางจากผล AI", () => {
    expect(mailAiDirection({ direction: "IN" })).toBe("in");
    expect(mailAiDirection({ direction: "out" })).toBe("out");
    expect(mailAiDirection({ direction: "unknown" })).toBeNull();
    expect(mailAiDirection(null)).toBeNull();
  });
});
