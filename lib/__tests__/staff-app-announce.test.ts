import { describe, it, expect } from "vitest";
import {
  ackSummary, announcementActive, announcementVisibleTo, bangkokDay, cleanAnnouncement, cleanRecur, expiryForDays, popupDue, quickDaysOf, recurToday,
} from "@/lib/staff-app-extras";

describe("ประกาศหลายแบบ (รอบ 4)", () => {
  it("cleanAnnouncement: ค่าเริ่มต้น = แถบ ครั้งเดียว เด้ง (ประกาศเดิมไม่เปลี่ยน)", () => {
    const c = cleanAnnouncement({ title: "x" });
    expect(c.ok && c.value).toMatchObject({ display: "bar", repeat: "once", pop_anim: "bounce", audience: null, image_key: null, recur: null });
  });
  it("แบบกดรับทราบ บังคับ repeat = once · ค่าผิดถูกตัด", () => {
    const c = cleanAnnouncement({ title: "x", display: "ack", repeat: "open", pop_anim: "fly", audience: { roles: ["staff"] } });
    expect(c.ok && c.value).toMatchObject({ display: "ack", repeat: "once", pop_anim: "bounce", audience: { roles: ["staff"] } });
    const p = cleanAnnouncement({ title: "x", display: "popup", repeat: "day", pop_anim: "shake" });
    expect(p.ok && p.value).toMatchObject({ display: "popup", repeat: "day", pop_anim: "shake" });
  });
  it("วนซ้ำ: ล้างค่า + เทียบวันตามเวลาไทย", () => {
    expect(cleanRecur({ dow: [9, 1, 1, 3] })).toEqual({ dow: [1, 3] });
    expect(cleanRecur({ dom: [0, 15, 32] })).toEqual({ dom: [15] });
    expect(cleanRecur({})).toBeNull();
    // 2026-12-20 18:00 UTC = 21 ธ.ค. 01:00 เวลาไทย (วันจันทร์)
    const mon = new Date("2026-12-20T18:00:00Z");
    expect(bangkokDay(mon)).toMatchObject({ dow: 1, dom: 21, ymd: "2026-12-21" });
    expect(recurToday({ dow: [1] }, mon)).toBe(true);
    expect(recurToday({ dow: [0] }, mon)).toBe(false);
    expect(recurToday({ dom: [21] }, mon)).toBe(true);
    expect(announcementActive({ deleted_at: null, starts_at: null, expires_at: null, recur: { dow: [0] } }, mon)).toBe(false);
  });
  it("ปุ่มแสดงกี่วัน: หมดอายุ 23:59 ของวันสุดท้าย + ไฮไลต์ปุ่มที่ตรง", () => {
    const from = new Date(2026, 11, 17, 9, 30);
    expect(expiryForDays(1, from)).toBe("2026-12-17T23:59");
    expect(expiryForDays(3, from)).toBe("2026-12-19T23:59");
    expect(expiryForDays(30, from)).toBe("2027-01-15T23:59");
    expect(quickDaysOf("2026-12-23T23:59", from)).toBe(7);
    expect(quickDaysOf("", from)).toBe(0);
    expect(quickDaysOf("2026-12-20T10:00", from)).toBeNull();
  });
  it("ป๊อปเด้งซ้ำตามที่ตั้ง", () => {
    expect(popupDue("once", null, "2026-12-17", false)).toBe(true);
    expect(popupDue("once", "2026-12-10", "2026-12-17", false)).toBe(false);
    expect(popupDue("day", "2026-12-16", "2026-12-17", false)).toBe(true);
    expect(popupDue("day", "2026-12-17", "2026-12-17", false)).toBe(false);
    expect(popupDue("open", "2026-12-17", "2026-12-17", false)).toBe(true);
    expect(popupDue("open", null, "2026-12-17", true)).toBe(false);
  });
  it("ใครเห็นประกาศ = กฎเดียวกับเมนู", () => {
    expect(announcementVisibleTo({ audience: null }, { id: "u1", role: "staff" })).toBe(true);
    expect(announcementVisibleTo({ audience: { roles: ["manager"] } }, { id: "u1", role: "staff" })).toBe(false);
    expect(announcementVisibleTo({ audience: { roles: ["manager"], users: ["u1"] } }, { id: "u1", role: "staff" })).toBe(true);
  });
  it("สรุปรับทราบ: แยกแล้ว/ยัง + คนนอกรายชื่อที่กดแล้วนับว่ารับทราบ", () => {
    const s = ackSummary(
      [{ id: "a", name: "ก", role: "staff" }, { id: "b", name: "ข", role: "staff" }],
      [{ user_id: "a", user_name: "ก", acked_at: "2026-12-17T01:00:00Z" }, { user_id: "z", user_name: "แอดมิน", acked_at: "2026-12-17T02:00:00Z" }],
    );
    expect(s.pending.map((p) => p.id)).toEqual(["b"]);
    expect(s.done.map((p) => p.id)).toEqual(["z", "a"]);
  });
});
