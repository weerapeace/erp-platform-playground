import { describe, expect, it } from "vitest";
import { cleanUrgentConfig, dueLabel, isAlarmCarrier, PACKING_APP_KEY, URGENT_ALERT_DEFAULT, urgentAlertOn } from "@/lib/packing-urgent";
import { isPackSound, PACK_SOUND_INFO } from "@/lib/packing-sound";

describe("packing-urgent", () => {
  it("ค่าตั้งเริ่มต้น = เตือนเฉพาะแอปแพ็คกิ้ง ทุก 5 วิ", () => {
    expect(cleanUrgentConfig(null)).toEqual(URGENT_ALERT_DEFAULT);
    expect(urgentAlertOn(URGENT_ALERT_DEFAULT, PACKING_APP_KEY)).toBe(true);
    expect(urgentAlertOn(URGENT_ALERT_DEFAULT, "purchasing")).toBe(false);
    expect(urgentAlertOn(URGENT_ALERT_DEFAULT, null)).toBe(false);
  });
  it("ทำความสะอาดค่าที่อ่านมา", () => {
    const c = cleanUrgentConfig({ enabled: false, repeatSec: 7, appKeys: ["staff-rp4n", "BAD KEY", "inventory", "inventory", 3] });
    expect(c).toEqual({ enabled: false, repeatSec: 5, appKeys: ["staff-rp4n", "inventory"] });
    expect(urgentAlertOn(c, "staff-rp4n")).toBe(false);
    expect(cleanUrgentConfig({ repeatSec: 10 }).repeatSec).toBe(10);
  });
  it("เวลาที่เหลือก่อนต้องส่ง", () => {
    const now = Date.parse("2026-12-01T10:00:00Z");
    expect(dueLabel(null, now)).toBeNull();
    expect(dueLabel("2026-12-01T09:59:00Z", now)).toEqual({ text: "เลยเวลาส่งแล้ว", late: true });
    expect(dueLabel("2026-12-01T10:20:00Z", now)).toEqual({ text: "เหลือ 20 นาที", late: true });
    expect(dueLabel("2026-12-01T11:42:00Z", now)).toEqual({ text: "เหลือ 1:42 ชม.", late: false });
    expect(dueLabel("2026-12-03T11:00:00Z", now)?.text).toBe("เหลือ 2 วัน");
  });
  it("มีเสียง urgent ในชุดเสียงสถานีแพ็ค", () => {
    expect(isPackSound("urgent")).toBe(true);
    expect(PACK_SOUND_INFO.urgent.label).toBeTruthy();
  });
  it("เตือนเฉพาะ Instant (เจ้าของสั่ง 2026-12-01)", () => {
    expect(isAlarmCarrier("Instant Delivery - ส่งทันที (แพ็ก 2 ชั่วโมง)")).toBe(true);
    expect(isAlarmCarrier("Express Delivery (SPX)")).toBe(false);
    expect(isAlarmCarrier("Express Delivery - ส่งด่วน")).toBe(false);
    expect(isAlarmCarrier(null)).toBe(false);
  });
});
