import { describe, it, expect } from "vitest";
import { packGate, packProblemLabel, packStatusLabel, manualReasonLabel, boxSizeText, MANUAL_REASONS } from "@/lib/packing";
import { perOrderText, hoursText, queueAge } from "@/lib/packing-summary";
import { clipMinLabel } from "@/lib/packing-config";
import { dueLabel } from "@/lib/packing-urgent";
import { packSoundInfo, PACK_SOUND_KEYS } from "@/lib/packing-sound";
import { reqLang, reqT } from "@/lib/lang-server";

// 🌐 โหมดอังกฤษแอปแพ็คกิ้ง (2026-12-06) — ไทยเป็นค่าเริ่มต้นเสมอ
describe("packing English mode", () => {
  it("ไม่ส่งภาษา = ไทยเหมือนเดิม", () => {
    expect(packGate({ status: "shipped" }).reasons[0]).toContain("ส่งไปแล้ว");
    expect(perOrderText(52)).toBe("52 วิ");
    expect(clipMinLabel(1.5)).toBe("1 นาที 30 วิ");
  });
  it("ห้ามแพ็ค = 2 ภาษาเสมอ ภาษาที่เลือกขึ้นก่อน", () => {
    const th = packGate({ status: "cancelled" }, "th");
    const en = packGate({ status: "cancelled" }, "en");
    expect(th.level).toBe("block");
    expect(th.reasons).toHaveLength(2);
    expect(th.reasons[0]).toContain("ห้ามแพ็ค");
    expect(en.reasons[0]).toContain("do not pack");
    expect(en.reasons[1]).toContain("ห้ามแพ็ค");
  });
  it("ข้อความเตือนเป็นอังกฤษ", () => {
    expect(packGate({ status: "shipped" }, "en").reasons[0]).toMatch(/already shipped/);
    expect(packProblemLabel("missing", "en")).toBe("Missing item");
    expect(packStatusLabel("voided", "en")).toBe("Pack cancelled");
    expect(boxSizeText({ name: "B", width_cm: 10, length_cm: 20, height_cm: 5 }, "en")).toBe("10×20×5 cm");
    expect(perOrderText(370, "en")).toBe("6:10 min");
    expect(hoursText(300, "en")).toBe("5 min");
    expect(clipMinLabel(1, "en")).toBe("1 min");
    expect(queueAge(new Date(Date.now() - 3 * 3600_000).toISOString(), Date.now(), "en")?.text).toBe("Waiting 3 h");
    expect(dueLabel(new Date(Date.now() - 1000).toISOString(), Date.now(), "en")?.text).toBe("Past ship time");
  });
  it("ทุกเหตุผลติ๊กมือ + ทุกเสียง มีคำแปล", () => {
    for (const r of MANUAL_REASONS) expect(manualReasonLabel(r, "en")).not.toMatch(/[฀-๿]/);
    for (const k of PACK_SOUND_KEYS) expect(packSoundInfo(k, "en").label).not.toMatch(/[฀-๿]/);
  });
  it("API อ่านภาษาจากคุกกี้ erp-lang", () => {
    const req = (cookie: string) => ({ headers: new Headers({ cookie }) });
    expect(reqLang(req("a=1; erp-lang=en"))).toBe("en");
    expect(reqLang(req("erp-lang=th"))).toBe("th");
    expect(reqLang(req(""))).toBe("th");
    expect(reqT(req("erp-lang=en"))("ไทย", "English")).toBe("English");
  });
});
